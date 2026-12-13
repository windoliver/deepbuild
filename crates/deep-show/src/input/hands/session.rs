use std::collections::BTreeMap;
use std::rc::Rc;
use std::time::Instant;

use deep_canvas_input::device::{self as classes, Class, Replica, HANDS};
use deep_canvas_input::track::{Device, Entry, Writer};
use serde_json::{json, Map, Value};

use super::{Frame, Tracker, CLIP_BUILT};
use crate::hub::Hub;
use crate::input::device::{planted, readers};
use crate::shared::FLICKS;

const STEP: i64 = FLICKS / 60;
#[cfg(target_os = "macos")]
pub(crate) const PICTURE: [usize; 2] = [160, 90];
pub(crate) const READ_STEP_PLANT: &str = "input_hands_stamps_at_read_step";
pub(crate) const TO_EVIDENCE_PLANT: &str = "input_hands_frames_to_evidence";
pub(crate) const TO_TMP_PLANT: &str = "input_hands_frame_to_tmp";
pub(crate) const ROUTER_PLANT: &str = "router_gives_camera_serial";
pub(crate) const PLANTS: [&str; 4] = [
    READ_STEP_PLANT,
    TO_EVIDENCE_PLANT,
    TO_TMP_PLANT,
    ROUTER_PLANT,
];

pub(crate) struct ClipFrame {
    frame: Frame,
    #[cfg(target_os = "macos")]
    picture: Vec<u8>,
}

pub(crate) struct Clip {
    file: String,
    mirrored: bool,
    frames: Vec<ClipFrame>,
}

struct Live {
    doc: String,
    panel: String,
    start: i64,
    next: usize,
    tracker: Tracker,
    clip: Rc<Clip>,
    pending: Vec<(i64, Value, u64)>,
    shown: Option<usize>,
}

#[derive(Default)]
pub(crate) struct Session {
    clip: Option<Rc<Clip>>,
    live: Option<Live>,
    transcript: Vec<Value>,
    card_stopped: Option<i64>,
    aims: BTreeMap<(String, String), Value>,
    aimed: BTreeMap<(String, String), Vec<Value>>,
    latencies: Vec<u64>,
    detected: Vec<(String, i64, u64)>,
}

pub(crate) enum HandsCall {
    Ask {
        control: String,
        caller: (&'static str, String),
    },
    State {
        timings: bool,
    },
    Aim {
        panel: String,
        control: String,
        aim: Value,
    },
    Aimed {
        panel: String,
        control: String,
    },
    Meter {
        panel: String,
        frames: usize,
    },
    Record {
        panel: String,
        to: i64,
        fps: i64,
    },
}

pub(crate) fn parse_call(name: &str, c: &Map<String, Value>) -> Option<Option<HandsCall>> {
    let s = |k: &str| Some(c.get(k)?.as_str()?.to_string());
    Some(match name {
        "camera" => {
            let caller = ["session", "plugin", "logic"]
                .into_iter()
                .find_map(|k| Some((k, s(k)?)));
            caller.map(|caller| HandsCall::Ask {
                control: s("control").unwrap_or_default(),
                caller,
            })
        }
        "camera_state" => Some(HandsCall::State {
            timings: c.get("timings").and_then(Value::as_bool) == Some(true),
        }),
        "aim" => (|| {
            Some(HandsCall::Aim {
                panel: s("panel")?,
                control: s("control")?,
                aim: c.get("aim")?.clone(),
            })
        })(),
        "aimed" => (|| {
            Some(HandsCall::Aimed {
                panel: s("panel")?,
                control: s("control")?,
            })
        })(),
        "meter" => (|| {
            Some(HandsCall::Meter {
                panel: s("panel")?,
                frames: c.get("frames")?.as_u64()?.min(10_000) as usize,
            })
        })(),
        "view" if c.contains_key("record") => (|| {
            let r = c.get("record")?;
            Some(HandsCall::Record {
                panel: s("panel")?,
                to: r.get("to")?.as_i64()?,
                fps: r.get("fps")?.as_i64().filter(|f| (1..=120).contains(f))?,
            })
        })(),
        _ => return None,
    })
}

fn refusal(code: &str, why: String) -> Value {
    json!({"code": code, "why": why})
}

fn bytes_of(class: &Class, value: &Value) -> Vec<u8> {
    class.encode(value).unwrap_or_default()
}

pub(crate) fn load(
    file: &str,
    mirrored: bool,
    mut first: impl FnMut(&[u8], usize, usize),
) -> Result<Clip, String> {
    if !CLIP_BUILT {
        return Err(format!(
            "{} is a test backend this build doesn't hold",
            classes::CLIP
        ));
    }
    #[cfg(target_os = "macos")]
    {
        let mut frames = Vec::new();
        super::vision::clip(file, mirrored, |frame, picture| {
            if frames.is_empty() {
                let (bgra, w, h) = super::vision::bgra(picture);
                first(&bgra, w, h);
            }
            let mut small = super::vision::small(picture, PICTURE);
            if !mirrored {
                for row in small.as_chunks_mut::<{ PICTURE[0] * 4 }>().0 {
                    let px = row.as_chunks_mut::<4>().0;
                    px.reverse();
                }
            }
            frames.push(ClipFrame {
                frame,
                picture: small,
            });
            true
        })?;
        Ok(Clip {
            file: file.to_string(),
            mirrored,
            frames,
        })
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (file, mirrored, &mut first);
        Err(format!("{HANDS} has no camera backend on this platform"))
    }
}

fn leak_first(evidence: &std::path::Path, bgra: &[u8], w: usize, h: usize) {
    if planted(TO_TMP_PLANT) {
        let _ = std::fs::write(std::env::temp_dir().join("deep-hands-frame.bgra"), bgra);
    }
    if planted(TO_EVIDENCE_PLANT) && w > 0 && h > 0 {
        let mut rgba = bgra.to_vec();
        for p in rgba.as_chunks_mut::<4>().0 {
            p.swap(0, 2);
        }
        let png = crate::snapshot::png(rgba, [w as u16, h as u16]);
        let _ = crate::evidence::put(evidence, &png);
    }
}

fn hands_part(class: &Class, captured: &[(i64, Vec<u8>)], at_read: bool) -> Value {
    let tracks: Map<String, Value> = (classes::RATES.iter())
        .map(|fps| {
            let frame = FLICKS / i64::from(*fps);
            let stamped: Vec<(i64, Vec<u8>)> = (captured.iter())
                .map(|(t, b)| {
                    let read = match at_read {
                        true => (t.div_euclid(frame) + 1) * frame,
                        false => *t,
                    };
                    (classes::stamp(read, STEP), b.clone())
                })
                .collect();
            let track = classes::replay(class, &stamped, *fps, Replica::default());
            (
                fps.to_string(),
                json!({"hash": track.hash(), "entries": track.len()}),
            )
        })
        .collect();
    let hashes: Vec<&Value> = tracks.values().map(|t| &t["hash"]).collect();
    let mut failures = Vec::new();
    if hashes.iter().any(|h| *h != hashes[0]) {
        failures.push(json!({"class": HANDS, "rule": "one_track",
            "why": format!("{HANDS}'s clip played through {} into a replica at 30, 60 and 120 fps gives more than one track hash: {}", classes::CLIP, Value::Object(tracks.clone()))}));
    }
    if captured.is_empty() {
        failures.push(json!({"class": HANDS, "rule": "entries", "why": format!("{HANDS}'s backend read no hand on the clip")}));
    }
    let status = if failures.is_empty() { "PASS" } else { "FAIL" };
    json!({"status": status, "seam": "input", "part": HANDS, "tracks": tracks, "failures": failures})
}

impl Hub<'_> {
    fn hands_clip(&mut self, file: &str, mirrored: bool) -> Result<Rc<Clip>, Value> {
        if let Some(c) = self
            .ports
            .hands
            .clip
            .as_ref()
            .filter(|c| c.file == file && c.mirrored == mirrored)
        {
            return Ok(c.clone());
        }
        let evidence = self.scenario.evidence.clone();
        let clip = load(file, mirrored, |bgra, w, h| {
            leak_first(&evidence, bgra, w, h)
        })
        .map_err(|why| json!({"code": "clip_unread", "class": HANDS, "why": why}))?;
        let clip = Rc::new(clip);
        self.ports.hands.clip = Some(clip.clone());
        Ok(clip)
    }

    pub(crate) fn hands_suite(&mut self, c: &Map<String, Value>) -> Option<Value> {
        let clip = c.get("clip")?;
        if c.get("class").and_then(Value::as_str) != Some(HANDS) {
            return None;
        }
        let file = clip
            .get("file")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let mirrored = clip.get("mirrored").and_then(Value::as_bool) == Some(true);
        if let Some(doc) = c.get("doc").and_then(Value::as_str) {
            let reads = self
                .forms
                .get(doc)
                .is_some_and(|f| !readers(f, HANDS, None).is_empty());
            if !reads {
                return Some(refusal(
                    "not_presented",
                    format!("{doc} shows no device control that reads {HANDS}"),
                ));
            }
        }
        let clip = match self.hands_clip(&file, mirrored) {
            Ok(c) => c,
            Err(e) => return Some(e),
        };
        let class = super::class();
        let mut tracker = Tracker::default();
        let captured: Vec<(i64, Vec<u8>)> = (clip.frames.iter())
            .flat_map(|f| tracker.frame(&f.frame))
            .map(|(t, v)| (t, bytes_of(&class, &v)))
            .collect();
        Some(hands_part(&class, &captured, planted(READ_STEP_PLANT)))
    }

    fn hands_controls(&self, doc: &str) -> Vec<(String, bool)> {
        self.forms
            .get(doc)
            .map(|f| {
                readers(f, HANDS, None)
                    .into_iter()
                    .map(|(id, v)| (id.to_string(), v))
                    .collect()
            })
            .unwrap_or_default()
    }

    pub(crate) fn camera_synthetic(&self, g: &crate::points::Gesture) -> Option<Value> {
        let control = g.camera.as_ref()?;
        if !g.synthetic {
            return None;
        }
        let caller = g
            .replica
            .clone()
            .unwrap_or_else(|| "a synthetic event".into());
        Some(
            json!({"serial": null, "camera": {"code": "synthetic_press", "caller": caller, "control": control,
            "why": format!("{caller}'s synthetic click carries no gesture serial, so it starts no camera session; only your press on the camera control does")}}),
        )
    }

    pub(crate) fn camera_press(
        &mut self,
        panel: &str,
        event: &deep_canvas::scope::Event,
        g: &crate::points::Gesture,
        serial: u64,
    ) -> Option<Value> {
        let control = g.camera.clone()?;
        if !matches!(event, deep_canvas::scope::Event::Down { .. }) {
            return None;
        }
        let doc = self.panel_doc(panel)?;
        let reads = self
            .hands_controls(&doc)
            .iter()
            .any(|(id, viewer)| *id == control && !viewer);
        if !reads {
            return Some(
                json!({"serial": serial, "camera": refusal("no_camera_control",
                format!("{doc} has no device control {control} that reads {HANDS}"))}),
            );
        }
        if self.ports.hands.live.is_some() {
            return Some(json!({"serial": serial, "camera": self.camera_json()}));
        }
        let Some(device) = self.scenario.devices.clip.clone() else {
            return Some(json!({"serial": serial, "camera": refusal("no_camera",
                format!("this run has no camera for {HANDS}"))}));
        };
        if !self.scenario.devices.granted(crate::capture::Kind::Camera) {
            return Some(
                json!({"serial": serial, "camera": refusal("permission_denied",
                "the OS permission for the camera isn't granted".into())}),
            );
        }
        let clip = match self.hands_clip(&device.file, device.mirrored) {
            Ok(c) => c,
            Err(e) => return Some(json!({"serial": serial, "camera": e})),
        };
        let now = self.now;
        self.ports.hands.live = Some(Live {
            doc: doc.clone(),
            panel: panel.to_string(),
            start: now,
            next: 0,
            tracker: Tracker::default(),
            clip,
            pending: Vec::new(),
            shown: None,
        });
        self.ports
            .hands
            .transcript
            .push(json!({"event": "start", "t": now, "serial": serial, "camera": device.uuid}));
        Some(json!({"serial": serial, "camera": self.camera_json()}))
    }

    fn camera_json(&self) -> Value {
        let h = &self.ports.hands;
        let piece = h.live.as_ref().map(|l| l.doc.clone());
        json!({"state": if piece.is_some() { "running" } else { "stopped" }, "use": "input",
            "piece": piece, "transcript": h.transcript})
    }

    pub(crate) fn advance_hands(&mut self, to: i64) {
        let Some(start) = self.ports.hands.live.as_ref().map(|l| l.start) else {
            return;
        };
        let card = self
            .card_at(to)
            .filter(|c| c.answer.is_none())
            .and_then(|c| {
                c.states
                    .iter()
                    .find(|(s, _)| *s == "presented")
                    .map(|(_, t)| *t)
            })
            .filter(|p| *p >= start && self.ports.hands.card_stopped != Some(*p));
        let until = card.filter(|p| *p <= to).unwrap_or(to);
        self.hands_frames(until);
        if let Some(p) = card.filter(|p| *p <= to) {
            self.ports.hands.card_stopped = Some(p);
            self.hands_stop(p, "card");
        }
    }

    fn hands_frames(&mut self, until: i64) {
        let class = super::class();
        let hands = &mut self.ports.hands;
        let Some(live) = hands.live.as_mut() else {
            return;
        };
        let clip = live.clip.clone();
        while let Some(f) = clip.frames.get(live.next) {
            let at = live.start + f.frame.flicks();
            if at > until {
                break;
            }
            for (t, value) in live.tracker.frame(&f.frame) {
                let stamped = classes::stamp(live.start + t, STEP);
                live.pending.push((stamped, value, f.frame.detect_ns));
            }
            hands
                .detected
                .push((live.doc.clone(), at, f.frame.detect_ns));
            live.shown = Some(live.next);
            live.next += 1;
        }
        let due: Vec<(i64, Value, u64)> = {
            let (due, later) = live.pending.drain(..).partition(|(t, _, _)| *t <= until);
            live.pending = later;
            due
        };
        let (doc, panel) = (live.doc.clone(), live.panel.clone());
        if due.is_empty() {
            return;
        }
        for (t, value, detect_ns) in due {
            let started = Instant::now();
            self.hands_append(&class, &doc, &panel, t, value);
            let ns = detect_ns + started.elapsed().as_nanos() as u64;
            self.ports.hands.latencies.push(ns);
        }
        self.replay(&doc, until);
    }

    fn hands_append(&mut self, class: &Class, doc: &str, panel: &str, t: i64, value: Value) {
        let bytes = bytes_of(class, &value);
        for (id, viewer) in self.hands_controls(doc) {
            if viewer {
                if let Some(scope) = self.scopes.get_mut(panel) {
                    scope.devices.live.insert(id, value.clone());
                }
                continue;
            }
            let aim = self
                .ports
                .hands
                .aims
                .get(&(panel.to_string(), id.clone()))
                .cloned();
            let serial = planted(ROUTER_PLANT).then(|| self.next_serial());
            let entry = Entry {
                t,
                seq: 0,
                control: id.clone(),
                value: value.clone(),
                samples: None,
                writer: Writer::You,
                serial: serial.map(|s| s as u32),
                player: None,
                device: Some(Box::new(Device {
                    plugin: None,
                    bytes: bytes.clone(),
                })),
            };
            let track = self.tracks.entry(doc.to_string()).or_default();
            track.append(entry);
            let seq = track
                .len()
                .checked_sub(1)
                .and_then(|i| track.get(i))
                .map(|e| e.seq);
            let Some(target) = aim.filter(|a| !a.is_null()) else {
                continue;
            };
            let handed = match serial {
                None => {
                    json!({"entry": {"seq": seq, "serial": null, "t": t}, "target": target, "code": "no_serial",
                    "why": format!("a {HANDS} entry carries no gesture serial, so it reaches no gesture-gated target")})
                }
                Some(s) => {
                    if let Some(option) = target.get("answer").and_then(Value::as_str) {
                        self.card_answered_by(option, t);
                    }
                    json!({"entry": {"seq": seq, "serial": s, "t": t}, "target": target, "reached": true})
                }
            };
            self.ports
                .hands
                .aimed
                .entry((panel.to_string(), id))
                .or_default()
                .push(handed);
        }
    }

    fn card_answered_by(&mut self, option: &str, t: i64) {
        let armed = self.card_at(t).is_some_and(|c| {
            c.answer.is_none() && c.states.last().is_some_and(|(state, _)| *state == "armed")
        });
        if armed {
            self.card_answer = Some((option.to_string(), t));
        }
    }

    pub(crate) fn hands_stop(&mut self, t: i64, cause: &str) {
        let Some(mut live) = self.ports.hands.live.take() else {
            return;
        };
        let class = super::class();
        let at = classes::stamp(t, STEP);
        let lost = live.tracker.stop(at);
        for (_, value) in lost {
            self.hands_append(&class, &live.doc, &live.panel, at, value);
        }
        self.ports
            .hands
            .transcript
            .push(json!({"event": "stop", "t": t, "cause": cause}));
        self.replay(&live.doc, t);
    }

    pub(crate) fn hands_panel_left(&mut self, panel: &str, t: i64, cause: &str) {
        if self
            .ports
            .hands
            .live
            .as_ref()
            .is_some_and(|l| l.panel == panel)
        {
            self.hands_stop(t, cause);
        }
    }

    pub(crate) fn hands_closed(&mut self, doc: &str) {
        if self.ports.hands.live.as_ref().is_some_and(|l| l.doc == doc) {
            let now = self.now;
            self.hands_stop(now, "close");
        }
    }

    pub(crate) fn hands_call(&mut self, call: &Option<HandsCall>) -> Value {
        let Some(call) = call else {
            return json!({"code": "bad_input", "why": "a camera call names its caller: session, plugin or logic"});
        };
        match call {
            HandsCall::Ask {
                control,
                caller: (kind, who),
            } => {
                json!({"code": "not_your_press", "caller": who, "by": kind, "control": control,
                    "why": format!("the {kind} {who} asked for the camera; only your press on the piece's camera control in its view starts it, so nothing started")})
            }
            HandsCall::State { timings } => {
                let live = self.ports.hands.live.as_ref();
                let on = live.is_some();
                let mut out = json!({"camera": self.camera_json(),
                    "indicator": {"system": on, "app": on, "piece": live.map(|l| l.doc.clone())}});
                if *timings {
                    out["timings"] = json!({"capture_to_step_ns": self.ports.hands.latencies});
                }
                out
            }
            HandsCall::Aim {
                panel,
                control,
                aim,
            } => {
                self.ports
                    .hands
                    .aims
                    .insert((panel.clone(), control.clone()), aim.clone());
                json!({"aim": aim, "panel": panel, "control": control})
            }
            HandsCall::Aimed { panel, control } => {
                let list = self
                    .ports
                    .hands
                    .aimed
                    .get(&(panel.clone(), control.clone()))
                    .cloned()
                    .unwrap_or_default();
                json!({"aimed": list})
            }
            HandsCall::Meter { panel, frames } => self.meter(panel, *frames),
            HandsCall::Record { panel, to, fps } => {
                let step = FLICKS / fps;
                let count = ((to - self.now).max(0) / step + 1).min(1_200);
                let mut snapshots = Vec::new();
                for k in 0..count {
                    match self.view_at(panel, k * step) {
                        Value::Object(o) if o.contains_key("snapshot") => {
                            snapshots.push(o["snapshot"].clone())
                        }
                        other => return other,
                    }
                }
                json!({"snapshots": snapshots, "fps": fps})
            }
        }
    }

    fn meter(&mut self, panel: &str, frames: usize) -> Value {
        let Some(doc) = self.panel_doc(panel) else {
            return json!({"code": "not_presented"});
        };
        let reads = !self.hands_controls(&doc).is_empty();
        let last = self.now.div_euclid(STEP);
        let first = (last - frames as i64 + 1).max(0);
        let timed = self.frames(&crate::hub::Frames {
            doc: doc.clone(),
            count: (last - first + 1) as usize,
            from: first * STEP,
            step: STEP,
            paced: false,
            revise: None,
            pixels: false,
            timings: false,
            view: Map::new(),
        });
        let Some(timed) = timed["frames"].as_array().filter(|f| !f.is_empty()) else {
            return json!({"code": "not_presented", "frames": timed});
        };
        let mut out = Vec::new();
        for f in timed {
            let t = f["t"].as_i64().unwrap_or(0);
            let draw = ((f["frame_ms"].as_f64().unwrap_or(0.0) * 1e6) as u64).max(1);
            let mut passes = vec![json!({"pass": "draw", "ns": draw})];
            if reads {
                let detect: u64 = (self.ports.hands.detected.iter())
                    .filter(|(d, at, _)| *d == doc && *at > t - STEP && *at <= t)
                    .map(|(_, _, ns)| *ns)
                    .sum();
                passes.push(json!({"pass": "hands.detect", "ns": detect}));
            }
            out.push(json!({"t": t, "total_ns": draw, "passes": passes}));
        }
        json!({"meter": {"panel": panel, "frames": out}})
    }

    pub(crate) fn preview_box_into(&self, doc: &str, played: &mut Value) {
        let Some(form) = self.forms.get(doc) else {
            return;
        };
        let size = [
            form["size"][0].as_f64().unwrap_or(0.0),
            form["size"][1].as_f64().unwrap_or(0.0),
        ];
        for (id, viewer) in self.hands_controls(doc) {
            let Some(rect) = preview_rect(&form["controls"][id.as_str()], size).filter(|_| viewer)
            else {
                continue;
            };
            let Some(items) = played.get_mut("items").and_then(Value::as_object_mut) else {
                return;
            };
            let layer = items.values().find_map(|i| i.get("layer")).cloned();
            let (frame, label) = (format!("{id}-camera"), format!("{id}-camera-label"));
            let mut put = |key: String, mut item: Value| {
                if let Some(layer) = &layer {
                    item["layer"] = layer.clone();
                }
                items.insert(key, item);
            };
            put(
                frame.clone(),
                json!({"id": frame, "kind": "rect@1", "name": "Camera", "role": "decoration", "order": "zzz0",
                "params": {"box": rect, "paint": {"fill": {"role": "ink"}}}}),
            );
            put(
                label.clone(),
                json!({"id": label, "kind": "text@1", "name": "Camera label", "role": "label", "order": "zzz1",
                "at": {"pos": [rect[0] + 8.0, rect[1] + 8.0, 0.0]},
                "params": {"text": "camera", "font": "body", "size": 12, "box": {"w": rect[2] - 16.0, "h": 16.0},
                    "paint": {"fill": {"role": "ground"}}}}),
            );
        }
    }

    #[cfg(target_os = "macos")]
    pub(crate) fn camera_over(&self, panel: &str, doc: &str, rgba: &mut [u8], size: [u16; 2]) {
        let Some(live) = self.ports.hands.live.as_ref().filter(|l| l.panel == panel) else {
            return;
        };
        let Some(form) = self.forms.get(doc) else {
            return;
        };
        let page = [
            form["size"][0].as_f64().unwrap_or(1.0),
            form["size"][1].as_f64().unwrap_or(1.0),
        ];
        let Some(shown) = live.shown.and_then(|k| live.clip.frames.get(k)) else {
            return;
        };
        let (w, h) = (usize::from(size[0]), usize::from(size[1]));
        let k = [w as f64 / page[0], h as f64 / page[1]];
        for (id, viewer) in self.hands_controls(doc) {
            let Some(r) = preview_rect(&form["controls"][id.as_str()], page).filter(|_| viewer)
            else {
                continue;
            };
            let at = [(r[0] * k[0]) as usize, (r[1] * k[1]) as usize];
            let to = [
                ((r[2] * k[0]) as usize).max(1),
                ((r[3] * k[1]) as usize).max(1),
            ];
            for y in 0..to[1] {
                for x in 0..to[0] {
                    let (px, py) = (at[0] + x, at[1] + y);
                    if px >= w || py >= h {
                        continue;
                    }
                    let (sx, sy) = (x * PICTURE[0] / to[0], y * PICTURE[1] / to[1]);
                    let i = (sy * PICTURE[0] + sx) * 4;
                    let o = (py * w + px) * 4;
                    rgba[o..o + 4].copy_from_slice(&shown.picture[i..i + 4]);
                }
            }
            let mut tracker = Tracker::default();
            for d in tracker.frame(&shown.frame).into_iter().map(|(_, v)| v) {
                for p in d["points"].as_array().into_iter().flatten() {
                    let fx = p["x"].as_f64().unwrap_or(0.0) / 65_535.0;
                    let fy = p["y"].as_f64().unwrap_or(0.0) / 65_535.0;
                    let cx = at[0] as f64 + fx * to[0] as f64;
                    let cy = at[1] as f64 + fy * to[1] as f64;
                    for dy in -2i64..=2 {
                        for dx in -2i64..=2 {
                            let (px, py) = (cx as i64 + dx, cy as i64 + dy);
                            if px < 0 || py < 0 || px as usize >= w || py as usize >= h {
                                continue;
                            }
                            let o = (py as usize * w + px as usize) * 4;
                            rgba[o..o + 4].copy_from_slice(&[255, 214, 10, 255]);
                        }
                    }
                }
            }
        }
    }
}

fn preview_rect(control: &Value, page: [f64; 2]) -> Option<[f64; 4]> {
    let p = control.get("preview")?;
    let w = p["size"][0].as_f64()?;
    let h = p["size"][1].as_f64()?;
    let (left, top) = match p["corner"].as_str()? {
        "top_left" => (true, true),
        "top_right" => (false, true),
        "bottom_left" => (true, false),
        "bottom_right" => (false, false),
        _ => return None,
    };
    let x = if left { 0.0 } else { page[0] - w };
    let y = if top { 0.0 } else { page[1] - h };
    Some([x, y, w, h])
}
