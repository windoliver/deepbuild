
use std::cell::Cell;
use std::collections::{BTreeSet, HashMap};
use std::path::Path;
use std::sync::Mutex;
use std::time::Instant;

use deep_canvas_physics::backend::State;
use serde_json::{json, Value};

use super::{keep, Plan, Run, Scene, Track};

pub(super) const BAKE: &str = "physics.bake";
const BUDGET: u64 = 20_000_000_000;
const FLOOR: u64 = 2_000_000_000;

thread_local! {
    static OPS: Cell<u64> = const { Cell::new(0) };
}

pub(super) fn counted() {
    OPS.with(|n| n.set(n.get() + 1));
}

pub(super) fn ops() -> u64 {
    OPS.with(Cell::get)
}

struct Entry {
    kind: String,
    bytes: u64,
    rebuild: String,
    kept_while: Vec<String>,
    tick: u64,
}

impl Entry {
    fn removable(&self) -> bool {
        self.kept_while.is_empty()
            && (self.rebuild != "job" || cfg!(feature = "test-cache-removes-job-output"))
    }
}

#[derive(Default)]
struct Index {
    entries: HashMap<String, Entry>,
    order: BTreeSet<(u64, String)>,
    tick: u64,
    total: u64,
    budget: Option<u64>,
}

impl Index {
    fn put(&mut self, key: String, mut e: Entry) {
        self.tick += 1;
        e.tick = self.tick;
        if e.removable() {
            self.order.insert((e.tick, key.clone()));
        }
        self.total += e.bytes;
        self.entries.insert(key, e);
    }

    fn take(&mut self, key: &str) -> Option<Entry> {
        let e = self.entries.remove(key)?;
        self.order.remove(&(e.tick, key.to_string()));
        self.total -= e.bytes;
        Some(e)
    }

    fn read(&mut self, key: &str) {
        if let Some(e) = self.take(key) {
            self.put(key.to_string(), e);
        }
    }

    fn next(&self) -> Option<String> {
        self.order.first().map(|(_, k)| k.clone())
    }

    fn admit(&mut self, key: &str, e: Entry, room: u64) -> (bool, Vec<(String, Entry)>) {
        if e.kept_while.iter().any(|n| n == "revision") {
            for (k, x) in &mut self.entries {
                let was = x.removable();
                x.kept_while.retain(|n| n != "revision");
                if !was && x.removable() {
                    self.order.insert((x.tick, k.clone()));
                }
            }
        }
        self.take(key);
        let current = cfg!(feature = "test-cache-removes-current")
            && e.kept_while.iter().any(|n| n == "revision");
        let mut removed = Vec::new();
        while self.total + e.bytes > room {
            let victim = self.next().filter(|_| !current);
            let Some((k, x)) = victim.and_then(|k| self.take(&k).map(|x| (k, x))) else {
                return (false, removed);
            };
            removed.push((k, x));
        }
        self.put(key.to_string(), e);
        (true, removed)
    }
}

#[derive(Default)]
pub(super) struct Cache {
    stores: Mutex<HashMap<String, Index>>,
}

impl Cache {
    pub(super) fn write(
        &self,
        call: &Value,
        dir: &str,
        (key, kind, rebuild): (&str, &str, &str),
        record: &[u8],
        pad: Option<u64>,
    ) -> Result<Value, Value> {
        let bytes = pad.unwrap_or(record.len() as u64);
        let names = call.get("kept_while").and_then(Value::as_array);
        let kept_while = names.into_iter().flatten().filter_map(Value::as_str);
        let mut stores = self.stores.lock().expect("the cache index");
        let index = stores.entry(dir.to_string()).or_default();
        if let Some(b) = call.get("budget").and_then(Value::as_u64) {
            index.budget = Some(b);
        }
        let free = match call.get("hold_free").and_then(Value::as_u64) {
            Some(held) => Some(held.saturating_sub(index.total)),
            None => free_bytes(Path::new(dir)),
        };
        let budget = index.budget.unwrap_or(BUDGET);
        let room = free.map_or(budget, |f| {
            budget.min((index.total + f).saturating_sub(FLOOR))
        });
        let entry = Entry {
            kind: kind.into(),
            bytes,
            rebuild: rebuild.into(),
            kept_while: kept_while.map(str::to_string).collect(),
            tick: 0,
        };
        let (written, removed) = index.admit(key, entry, room);
        for (k, _) in &removed {
            counted();
            std::fs::remove_file(Path::new(dir).join(format!("{k}.json"))).map_err(|e| {
                json!({"ok": false, "code": "store", "what": format!("the entry {k} couldn't be removed: {e}")})
            })?;
        }
        if written {
            keep(dir, key, record, bytes)?;
        }
        let removed = removed
            .iter()
            .map(|(k, e)| json!({"key": k, "kind": e.kind, "bytes": e.bytes}));
        Ok(json!({"written": written, "removed": removed.collect::<Vec<_>>()}))
    }

    pub(super) fn read(&self, dir: &str, key: &str) {
        if let Some(index) = self.stores.lock().expect("the cache index").get_mut(dir) {
            index.read(key);
        }
    }

    pub(super) fn put(&self, call: &Value) -> Option<Value> {
        let dir = call.get("store")?.as_str()?;
        let field = |k: &str| call.get(k).and_then(Value::as_str);
        let key = field("key").filter(|k| k.bytes().all(|b| b.is_ascii_hexdigit()))?;
        let entry = (key, field("kind")?, field("rebuild")?);
        let bytes = call.get("bytes")?.as_u64()?;
        let mut reply = match self.write(call, dir, entry, b"", Some(bytes)) {
            Ok(r) => r,
            Err(e) => return Some(e),
        };
        reply["ok"] = json!(true);
        Some(reply)
    }

    pub(super) fn listed(&self, dir: &str) -> Value {
        let stores = self.stores.lock().expect("the cache index");
        let entries = stores.get(dir).into_iter().flat_map(|i| &i.entries).map(|(k, e)| {
            json!({"key": k, "kind": e.kind, "bytes": e.bytes, "rebuild": e.rebuild, "kept_while": e.kept_while})
        });
        json!({"ok": true, "entries": entries.collect::<Vec<_>>()})
    }
}

impl Run {
    pub(super) fn rebaked(
        &self,
        call: &Value,
        world: &Value,
        (track, scene): (&Track, Option<&Scene>),
    ) -> Result<Value, Value> {
        let plan = Plan {
            scene,
            ..Plan::of(call["steps"].as_u64().unwrap_or(0), track)
        };
        let mut unstored = call.clone();
        if let Some(c) = unstored.as_object_mut() {
            c.remove("store");
        }
        self.bake(&unstored, world, &plan)
            .map(|(_, _, record)| record)
    }
}

pub(super) fn pixel_hash(state: &State) -> String {
    const SIDE: i64 = 128;
    const EXTENT: f64 = 32.0;
    let mut raster = vec![0u8; (SIDE * SIDE) as usize];
    let at = |v: f64| ((v / EXTENT + 0.5) * SIDE as f64).floor() as i64;
    for (n, body) in state.bodies.iter().enumerate() {
        let (cx, cz) = (at(body.pos[0]), at(body.pos[2]));
        for z in (cz - 1..=cz + 1).filter(|z| (0..SIDE).contains(z)) {
            for x in (cx - 1..=cx + 1).filter(|x| (0..SIDE).contains(x)) {
                raster[(z * SIDE + x) as usize] = (n as u8).wrapping_add(1);
            }
        }
    }
    deep_canvas::canon::sha256_hex(&raster)
}

pub(super) fn timed(call: &Value) -> Option<Value> {
    let n = call.get("entries")?.as_u64().filter(|n| *n > 0)?;
    let lookups = call.get("lookups")?.as_u64()?;
    let mut seed = call.get("seed")?.as_u64()?;
    let mut next = move || {
        seed = seed
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        (seed >> 33) % n
    };
    let mut index = Index::default();
    for k in 0..n {
        let entry = Entry {
            kind: BAKE.into(),
            bytes: 1,
            rebuild: "evaluation".into(),
            kept_while: Vec::new(),
            tick: 0,
        };
        index.put(format!("{k:032x}"), entry);
    }
    for _ in 0..n {
        index.read(&format!("{:032x}", next()));
    }
    let mut times: Vec<u64> = (0..lookups)
        .map(|_| {
            let key = format!("{:032x}", next());
            let start = Instant::now();
            std::hint::black_box(index.entries.get(&key));
            start.elapsed().as_nanos() as u64
        })
        .collect();
    times.sort_unstable();
    let p95 = times.get(times.len() * 95 / 100).or(times.last());
    let start = Instant::now();
    std::hint::black_box(index.next());
    let choose = start.elapsed().as_nanos() as u64;
    Some(
        json!({"ok": true, "entries": index.entries.len(), "lookup_p95_ns": p95, "choose_ns": choose}),
    )
}

#[cfg(unix)]
fn free_bytes(dir: &Path) -> Option<u64> {
    use std::os::unix::ffi::OsStrExt;
    let mut p = dir;
    while !p.exists() {
        p = p.parent()?;
    }
    let c = std::ffi::CString::new(p.as_os_str().as_bytes()).ok()?;
    let mut s: libc::statvfs = unsafe { std::mem::zeroed() };
    (unsafe { libc::statvfs(c.as_ptr(), &mut s) } == 0)
        .then(|| s.f_bavail as u64 * s.f_frsize as u64)
}

#[cfg(not(unix))]
fn free_bytes(_: &Path) -> Option<u64> {
    None
}
