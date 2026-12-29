use std::collections::{BTreeSet, HashMap, HashSet};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Instant;

use deep_canvas_physics::backend::State;
use serde_json::{json, Value};

use super::{keep, Plan, Run, Scene, Track};

pub(super) const BAKE: &str = "physics.bake";
const BUDGET: u64 = 20_000_000_000;
const FLOOR: u64 = 2_000_000_000;

static OPS: AtomicU64 = AtomicU64::new(0);

pub(super) fn counted() {
    OPS.fetch_add(1, Ordering::Relaxed);
}

pub(super) fn ops() -> u64 {
    OPS.load(Ordering::Relaxed)
}

type Id = (String, String);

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

    fn current(&self) -> bool {
        self.kept_while.iter().any(|n| n == "revision")
    }
}

#[derive(Default)]
struct Index {
    entries: HashMap<Id, Entry>,
    order: BTreeSet<(u64, Id)>,
    current: BTreeSet<Id>,
    held: HashMap<String, u64>,
    total: u64,
    tick: u64,
    loaded: HashSet<String>,
}

impl Index {
    fn insert(&mut self, id: Id, e: Entry) {
        if e.removable() {
            self.order.insert((e.tick, id.clone()));
        }
        if e.current() {
            self.current.insert(id.clone());
        }
        self.total += e.bytes;
        *self.held.entry(id.0.clone()).or_default() += e.bytes;
        self.entries.insert(id, e);
    }

    fn put(&mut self, id: Id, mut e: Entry) {
        self.tick += 1;
        e.tick = self.tick;
        self.insert(id, e);
    }

    fn take(&mut self, id: &Id) -> Option<Entry> {
        let e = self.entries.remove(id)?;
        self.order.remove(&(e.tick, id.clone()));
        self.current.remove(id);
        self.total -= e.bytes;
        if let Some(h) = self.held.get_mut(&id.0) {
            *h -= e.bytes;
        }
        Some(e)
    }

    fn held(&self, dir: &str) -> u64 {
        self.held.get(dir).copied().unwrap_or(0)
    }

    fn unname_current(&mut self) {
        for id in std::mem::take(&mut self.current) {
            if let Some(mut e) = self.take(&id) {
                e.kept_while.retain(|n| n != "revision");
                self.insert(id, e);
            }
        }
    }

    fn read(&mut self, id: &Id, names: &[String]) {
        if names.iter().any(|n| n == "revision") {
            self.unname_current();
        }
        if let Some(mut e) = self.take(id) {
            for n in names.iter().filter(|n| !e.kept_while.contains(n)) {
                e.kept_while.push(n.clone());
            }
            self.put(id.clone(), e);
        }
    }

    fn admit(
        &mut self,
        id: &Id,
        mut e: Entry,
        fits: impl Fn(&Index, u64) -> bool,
    ) -> (bool, Vec<(Id, Entry)>, Option<Entry>) {
        if e.current() {
            self.unname_current();
        }
        let planted = cfg!(feature = "test-cache-removes-current") && e.current();
        let mut removed = Vec::new();
        while !fits(self, e.bytes) {
            let victim = self
                .order
                .first()
                .map(|(_, k)| k.clone())
                .filter(|_| !planted);
            let Some((k, x)) = victim.and_then(|k| self.take(&k).map(|x| (k, x))) else {
                return (false, removed, None);
            };
            removed.push((k, x));
        }
        let old = self.take(id);
        for n in old.iter().flat_map(|o| &o.kept_while) {
            if !e.kept_while.contains(n) {
                e.kept_while.push(n.clone());
            }
        }
        self.put(id.clone(), e);
        (true, removed, old)
    }

    fn load(&mut self, dir: &str) {
        if !self.loaded.insert(dir.to_string()) {
            return;
        }
        let Ok(listing) = std::fs::read_dir(dir) else {
            return;
        };
        let mut found: Vec<_> = listing
            .flatten()
            .filter_map(|f| {
                let name = f.file_name().into_string().ok()?;
                let key = name.strip_suffix(".json")?.to_string();
                let meta = f.metadata().ok()?;
                let bake = std::fs::File::open(f.path()).ok().and_then(|mut file| {
                    let mut first = [0u8; 1];
                    std::io::Read::read_exact(&mut file, &mut first).ok()?;
                    Some(first[0] == b'{')
                });
                Some((meta.modified().ok()?, key, meta.len(), bake == Some(true)))
            })
            .collect();
        found.sort();
        for (_, key, bytes, bake) in found {
            let entry = Entry {
                kind: if bake { BAKE } else { "unlisted" }.into(),
                bytes,
                rebuild: if bake { "evaluation" } else { "job" }.into(),
                kept_while: Vec::new(),
                tick: 0,
            };
            self.put((dir.to_string(), key), entry);
        }
    }
}

#[derive(Default)]
pub(super) struct Cache {
    index: Mutex<Index>,
}

fn names(call: &Value) -> Vec<String> {
    let listed = call.get("kept_while").and_then(Value::as_array);
    listed
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(String::from)
        .collect()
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
        let bytes = pad.unwrap_or(0).max(record.len() as u64);
        let mut index = self.index.lock().expect("the cache index");
        index.load(dir);
        let budget = call
            .get("budget")
            .and_then(Value::as_u64)
            .map_or(BUDGET, |b| b.min(BUDGET));
        let held = index.held(dir);
        let real = free_bytes(Path::new(dir));
        let free = match call.get("hold_free").and_then(Value::as_u64) {
            Some(h) => Some(real.map_or(h.saturating_sub(held), |r| r.min(h.saturating_sub(held)))),
            None => real,
        };
        let volume = free.map(|f| held + f);
        let fits = |i: &Index, n: u64| {
            i.total + n <= budget && volume.is_none_or(|v| i.held(dir) + n + FLOOR <= v)
        };
        let entry = Entry {
            kind: kind.into(),
            bytes,
            rebuild: rebuild.into(),
            kept_while: names(call),
            tick: 0,
        };
        let id = (dir.to_string(), key.to_string());
        let (written, removed, old) = index.admit(&id, entry, fits);
        let mut failed = None;
        let mut gone = Vec::new();
        for (k, x) in removed {
            counted();
            match std::fs::remove_file(Path::new(&k.0).join(format!("{}.json", k.1))) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
                    failed.get_or_insert(json!({"ok": false, "code": "store", "what": format!("the entry {} couldn't be removed: {e}", k.1)}));
                    index.insert(k, x);
                }
                _ => gone.push((k, x)),
            }
        }
        if written {
            if let Err(e) = keep(dir, key, record, bytes) {
                index.take(&id);
                if let Some(o) = old {
                    index.insert(id.clone(), o);
                }
                failed.get_or_insert(e);
            }
        }
        if let Some(e) = failed {
            return Err(e);
        }
        let removed = gone
            .iter()
            .map(|(k, e)| json!({"key": k.1, "kind": e.kind, "bytes": e.bytes}));
        Ok(json!({"written": written, "removed": removed.collect::<Vec<_>>()}))
    }

    pub(super) fn read(&self, dir: &str, key: &str, call: &Value) {
        counted();
        let mut index = self.index.lock().expect("the cache index");
        index.load(dir);
        index.read(&(dir.to_string(), key.to_string()), &names(call));
        let path = Path::new(dir).join(format!("{key}.json"));
        if let Ok(file) = std::fs::File::options().write(true).open(path) {
            let _ = file.set_modified(std::time::SystemTime::now());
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
        let mut index = self.index.lock().expect("the cache index");
        index.load(dir);
        let entries = index.entries.iter().filter(|(id, _)| id.0 == dir).map(|(id, e)| {
            json!({"key": id.1, "kind": e.kind, "bytes": e.bytes, "rebuild": e.rebuild, "kept_while": e.kept_while})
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
    let id = |k: u64| (String::new(), format!("{k:032x}"));
    let mut index = Index::default();
    for k in 0..n {
        let entry = Entry {
            kind: BAKE.into(),
            bytes: 1,
            rebuild: "evaluation".into(),
            kept_while: Vec::new(),
            tick: 0,
        };
        index.put(id(k), entry);
    }
    for _ in 0..n {
        index.read(&id(next()), &[]);
    }
    let mut times: Vec<u64> = (0..lookups)
        .map(|_| {
            let key = id(next());
            let start = Instant::now();
            std::hint::black_box(index.entries.get(&key));
            start.elapsed().as_nanos() as u64
        })
        .collect();
    times.sort_unstable();
    let p95 = times.get(times.len() * 95 / 100).or(times.last());
    let start = Instant::now();
    std::hint::black_box(index.order.first());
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
