use deep_canvas_input::session::{Planted, Session};
use serde_json::{json, Map, Value};

pub(crate) const MACOS: &str = "input.macos";
pub(crate) const WEB: &str = "input.web";

fn look_doc() -> Value {
    json!({"format": 1, "id": "doc-lock-part", "profile": "board", "size": [480, 240],
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "controls": {"moves": {"kind": "actions", "class": "document", "label": "Moves", "role": "application",
            "actions": {"north": {"keys": ["KeyW"]}}, "contexts": {"play": ["north"]}, "look": {"buttons": ["primary"]}}},
        "items": {}})
}

fn op(v: Value) -> Map<String, Value> {
    match v {
        Value::Object(m) => m,
        _ => Map::new(),
    }
}

pub(crate) const SPIKE_RECORD: &str = include_str!(concat!(env!("OUT_DIR"), "/look-spike.json"));
const MOST_APART: f64 = 0.02;
const GAME_CONTROLLER: &str = "game_controller";
const ACCELERATED: &str = "accelerated";

type Locked = ([f64; 2], [f64; 2], Vec<[f64; 2]>);

fn summed(record: &Value, speed: &str) -> Option<f64> {
    let p = record
        .pointer(&format!("/sweeps/{speed}/game_controller"))?
        .as_array()?;
    let [x, y] = [p.first()?.as_f64()?, p.get(1)?.as_f64()?];
    (p.len() == 2).then(|| x.hypot(y))
}

pub(crate) fn verdict(record: &Value) -> &'static str {
    let (Some(slow), Some(fast)) = (summed(record, "slow"), summed(record, "fast")) else {
        return "no";
    };
    let near = (slow - fast).abs() <= MOST_APART * slow.max(fast);
    match slow > 0.0 && fast > 0.0 && near {
        true => "yes",
        false => "no",
    }
}

fn replica(motions: &[(i64, [f64; 2])], fps: u32) -> Option<(String, usize)> {
    let s = played(motions, fps)?;
    Some((s.track.hash(), s.track.len()))
}

fn played(motions: &[(i64, [f64; 2])], fps: u32) -> Option<Session> {
    let mut s = Session::new(
        &look_doc(),
        [480.0, 240.0],
        (fps, 1),
        false,
        Planted::default(),
        &[],
    )
    .ok()?;
    let frame = crate::shared::FLICKS / i64::from(fps);
    let mut shown = 0;
    for (t, d) in motions {
        while shown + frame < *t {
            shown += frame;
            s.op(&op(json!({"op": "advance", "t": shown}))).ok()?;
        }
        s.op(&op(json!({"op": "look", "delta": d, "t": t}))).ok()?;
    }
    let end = motions.last().map_or(0, |(t, _)| *t) + crate::shared::FLICKS;
    s.op(&op(json!({"op": "advance", "t": end}))).ok()?;
    Some(s)
}

fn looks(motions: &[(i64, [f64; 2])]) -> Vec<Value> {
    let entries = played(motions, 60).map(|s| s.track.entries());
    entries
        .into_iter()
        .flatten()
        .map(|e| e.value)
        .filter(|v| v.get("dx").is_some())
        .collect()
}

fn motions_of(list: &[Value]) -> Vec<(i64, [f64; 2])> {
    list.iter()
        .filter_map(|m| {
            let d = m.get("delta")?.as_array()?;
            Some((
                m.get("t")?.as_i64()?,
                [d.first()?.as_f64()?, d.get(1)?.as_f64()?],
            ))
        })
        .collect()
}

pub(crate) fn part(
    backend: &str,
    motions: &[Value],
    attached: bool,
    record: Option<&Value>,
) -> Value {
    let motions = motions_of(motions);
    let mut out = json!({"seam": "input", "part": "lock", "backend": backend});
    let mut failures = Vec::new();
    match backend {
        MACOS => match macos::lock(&motions, attached) {
            Err(code) => {
                return json!({"code": code, "seam": "input", "part": "lock", "backend": backend})
            }
            Ok((before, after, read)) => {
                let built = serde_json::from_str(SPIKE_RECORD).unwrap_or(Value::Null);
                let verdict = verdict(record.unwrap_or(&built));
                let source = match verdict {
                    "yes" => GAME_CONTROLLER,
                    _ => ACCELERATED,
                };
                let accelerated: Vec<(i64, [f64; 2])> = match source {
                    ACCELERATED => motions.iter().map(|(t, _)| *t).zip(read).collect(),
                    _ => Vec::new(),
                };
                out["verdict"] = json!(verdict);
                out["source"] = json!(source);
                out["looks"] = json!(looks(&accelerated));
                out["locked"] = json!(true);
                out["pointer"] = json!({"before": before, "after": after});
                if before != after {
                    failures.push(json!({"backend": backend, "why": format!(
                        "the system pointer moved from {before:?} to {after:?} while locked on {backend}: the backend left the cursor attached to the mouse")}));
                }
            }
        },
        WEB => {}
        _ => return json!({"code": "bad_input", "path": "backend", "backend": backend}),
    }
    let mut tracks = Map::new();
    for fps in [30, 60, 120] {
        let (hash, entries) = replica(&motions, fps).unwrap_or_default();
        tracks.insert(fps.to_string(), json!({"hash": hash, "entries": entries}));
    }
    let hashes: Vec<&Value> = tracks.values().map(|t| &t["hash"]).collect();
    if hashes.iter().any(|h| *h != hashes[0]) {
        failures.push(json!({"backend": backend, "why": format!("the recorded motion on {backend} gives more than one track hash at 30, 60 and 120 fps")}));
    }
    out["tracks"] = Value::Object(tracks);
    out["status"] = json!(if failures.is_empty() { "PASS" } else { "FAIL" });
    out["failures"] = json!(failures);
    out
}

#[cfg(target_os = "macos")]
mod macos {
    use std::ffi::c_void;

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct CGPoint {
        x: f64,
        y: f64,
    }

    const MOUSE_MOVED: u32 = 5;
    const DELTA_X: u32 = 4;
    const DELTA_Y: u32 = 5;
    const HID_TAP: u32 = 0;
    const SESSION_TAP: u32 = 1;
    const HEAD_INSERT: u32 = 0;
    const LISTEN_ONLY: u32 = 1;

    type Tapped = extern "C" fn(*mut c_void, u32, *mut c_void, *mut c_void) -> *mut c_void;

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventCreate(source: *const c_void) -> *mut c_void;
        fn CGEventGetLocation(event: *const c_void) -> CGPoint;
        fn CGEventCreateMouseEvent(
            source: *const c_void,
            kind: u32,
            at: CGPoint,
            button: u32,
        ) -> *mut c_void;
        fn CGEventSetIntegerValueField(event: *mut c_void, field: u32, value: i64);
        fn CGEventPost(tap: u32, event: *mut c_void);
        fn CGAssociateMouseAndMouseCursorPosition(connected: u32) -> i32;
        fn CGWarpMouseCursorPosition(at: CGPoint) -> i32;
        fn CGPreflightPostEventAccess() -> bool;
        fn CGSessionCopyCurrentDictionary() -> *const c_void;
        fn CGEventTapCreate(
            tap: u32,
            place: u32,
            options: u32,
            mask: u64,
            callback: Tapped,
            user: *mut c_void,
        ) -> *mut c_void;
        fn CGEventGetIntegerValueField(event: *const c_void, field: u32) -> i64;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFRelease(v: *const c_void);
        fn CFMachPortCreateRunLoopSource(
            alloc: *const c_void,
            port: *mut c_void,
            order: isize,
        ) -> *mut c_void;
        fn CFMachPortInvalidate(port: *mut c_void);
        fn CFRunLoopGetCurrent() -> *mut c_void;
        fn CFRunLoopAddSource(run_loop: *mut c_void, source: *mut c_void, mode: *const c_void);
        fn CFRunLoopRemoveSource(run_loop: *mut c_void, source: *mut c_void, mode: *const c_void);
        fn CFRunLoopRunInMode(mode: *const c_void, seconds: f64, after_one: u8) -> i32;
        static kCFRunLoopDefaultMode: *const c_void;
    }

    extern "C" fn tapped(
        _: *mut c_void,
        kind: u32,
        event: *mut c_void,
        user: *mut c_void,
    ) -> *mut c_void {
        if kind == MOUSE_MOVED && !user.is_null() {
            let read = unsafe { &mut (*(user as *mut Moves)).0 };
            let field = |f| unsafe { CGEventGetIntegerValueField(event, f) } as f64;
            read.push([field(DELTA_X), field(DELTA_Y)]);
        }
        event
    }

    struct Moves(Vec<[f64; 2]>);

    struct Tap {
        port: *mut c_void,
        source: *mut c_void,
        read: Box<Moves>,
    }

    impl Tap {
        fn listen() -> Option<Tap> {
            let mut read = Box::new(Moves(Vec::new()));
            let user = &mut *read as *mut Moves as *mut c_void;
            unsafe {
                let mask = 1u64 << MOUSE_MOVED;
                let port =
                    CGEventTapCreate(SESSION_TAP, HEAD_INSERT, LISTEN_ONLY, mask, tapped, user);
                if port.is_null() {
                    return None;
                }
                let source = CFMachPortCreateRunLoopSource(std::ptr::null(), port, 0);
                CFRunLoopAddSource(CFRunLoopGetCurrent(), source, kCFRunLoopDefaultMode);
                Some(Tap { port, source, read })
            }
        }

        fn pump(&self) {
            unsafe { CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.03, 0) };
        }

        fn close(mut self) -> Vec<[f64; 2]> {
            unsafe {
                CFRunLoopRemoveSource(CFRunLoopGetCurrent(), self.source, kCFRunLoopDefaultMode);
                CFMachPortInvalidate(self.port);
                CFRelease(self.source);
                CFRelease(self.port);
            }
            std::mem::take(&mut self.read.0)
        }
    }

    fn pointer() -> [f64; 2] {
        unsafe {
            let e = CGEventCreate(std::ptr::null());
            let p = CGEventGetLocation(e);
            CFRelease(e);
            [p.x, p.y]
        }
    }

    fn post(at: [f64; 2], d: [f64; 2]) {
        unsafe {
            let e = CGEventCreateMouseEvent(
                std::ptr::null(),
                MOUSE_MOVED,
                CGPoint { x: at[0], y: at[1] },
                0,
            );
            CGEventSetIntegerValueField(e, DELTA_X, d[0] as i64);
            CGEventSetIntegerValueField(e, DELTA_Y, d[1] as i64);
            CGEventPost(HID_TAP, e);
            CFRelease(e);
        }
    }

    pub(super) fn lock(
        motions: &[(i64, [f64; 2])],
        attached: bool,
    ) -> Result<super::Locked, &'static str> {
        unsafe {
            let session = CGSessionCopyCurrentDictionary();
            if session.is_null() {
                return Err("no_window_server");
            }
            CFRelease(session);
            if !CGPreflightPostEventAccess() {
                return Err("not_permitted");
            }
        }
        let tap = Tap::listen().ok_or("not_permitted")?;
        let before = pointer();
        if !attached {
            unsafe { CGAssociateMouseAndMouseCursorPosition(0) };
        }
        let mut at = before;
        for (_, d) in motions {
            if attached {
                at = [at[0] + d[0], at[1] + d[1]];
            }
            post(at, *d);
            tap.pump();
        }
        tap.pump();
        let after = pointer();
        let read = tap.close();
        unsafe {
            CGAssociateMouseAndMouseCursorPosition(1);
            CGWarpMouseCursorPosition(CGPoint {
                x: before[0],
                y: before[1],
            });
        }
        Ok((before, after, read))
    }
}

#[cfg(not(target_os = "macos"))]
mod macos {
    pub(super) fn lock(_: &[(i64, [f64; 2])], _: bool) -> Result<super::Locked, &'static str> {
        Err("no_window_server")
    }
}
