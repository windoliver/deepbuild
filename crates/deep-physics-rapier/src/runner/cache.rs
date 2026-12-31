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
const MARKS: [&str; 6] = [
    "revision",
    "save",
    "checkpoint",
    "golden",
    "decision",
    "job",
];

const NAMES: usize = 5;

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
    tick: i64,
}

impl Entry {
    fn removable(&self) -> bool {
        self.kept_while.is_empty()
            && (self.rebuild != "job" || cfg!(feature = "test-cache-removes-job-output"))
    }

    fn current(&self) -> bool {
        self.kept_while.iter().any(|n| n == "revision")
    }

    fn marked(&self, mark: &str) -> bool {
        match mark {
            "job" => self.rebuild == "job",
            name => self.kept_while.iter().any(|n| n == name),
        }
    }
}

struct Admitted {
    written: bool,
    removed: Vec<(Id, Entry)>,
    old: Option<Entry>,
    unnamed: Vec<Id>,
}

#[derive(Default)]
struct Index {
    entries: HashMap<Id, Entry>,
    order: BTreeSet<(i64, Id)>,
    current: BTreeSet<Id>,
    held: HashMap<String, u64>,
    total: u64,
    tick: i64,
    low: i64,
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

    fn rename(&mut self, id: &Id, change: impl FnOnce(&mut Vec<String>)) {
        if let Some(mut e) = self.take(id) {
            change(&mut e.kept_while);
            self.insert(id.clone(), e);
        }
    }

    fn unname_current(&mut self, dir: &str) -> Vec<Id> {
        let named = self.current.iter().filter(|id| id.0 == dir);
        let ids: Vec<Id> = named.cloned().collect();
        for id in &ids {
            self.rename(id, |names| names.retain(|n| n != "revision"));
        }
        ids
    }

    fn read(&mut self, id: &Id, names: &[String]) -> Vec<Id> {
        let unnamed = if names.iter().any(|n| n == "revision") {
            self.unname_current(&id.0)
        } else {
            Vec::new()
        };
        if let Some(mut e) = self.take(id) {
            for n in names {
                if !e.kept_while.contains(n) {
                    e.kept_while.push(n.clone());
                }
            }
            self.put(id.clone(), e);
        }
        unnamed
    }

    fn victim(&self, dir: Option<&str>) -> Option<Id> {
        let mut ids = self.order.iter().map(|(_, k)| k);
        match dir {
            None => ids.next().cloned(),
            Some(d) => ids.find(|k| k.0 == d).cloned(),
        }
    }

    fn admit(&mut self, id: &Id, mut e: Entry, budget: u64, volume: Option<u64>) -> Admitted {
        let unnamed = if e.current() {
            self.unname_current(&id.0)
        } else {
            Vec::new()
        };
        let old = self.take(id);
        let planted = cfg!(feature = "test-cache-removes-current") && e.current();
        let mut removed = Vec::new();
        loop {
            let over_budget = self.total.saturating_add(e.bytes) > budget;
            let wanted = self.held(&id.0).saturating_add(e.bytes);
            let over_floor = volume.is_none_or(|v| wanted.saturating_add(FLOOR) > v);
            if !over_budget && !over_floor {
                break;
            }
            let victim = self.victim((!over_budget).then_some(id.0.as_str()));
            let Some((k, x)) = victim
                .filter(|_| !planted && volume.is_some())
                .and_then(|k| self.take(&k).map(|x| (k, x)))
            else {
                if let Some(o) = old {
                    self.insert(id.clone(), o);
                }
                return Admitted {
                    written: false,
                    removed,
                    old: None,
                    unnamed,
                };
            };
            removed.push((k, x));
        }
        for n in old.iter().flat_map(|o| &o.kept_while) {
            if !e.kept_while.contains(n) {
                e.kept_while.push(n.clone());
            }
        }
        self.put(id.clone(), e);
        Admitted {
            written: true,
            removed,
            old,
            unnamed,
        }
    }

    fn load(&mut self, dir: &str) {
        if !self.loaded.insert(dir.to_string()) {
            return;
        }
        let Ok(listing) = std::fs::read_dir(dir) else {
            return;
        };
        let files: HashSet<String> = listing
            .flatten()
            .filter_map(|f| f.file_name().into_string().ok())
            .collect();
        let mut found: Vec<_> = files
            .iter()
            .filter_map(|name| {
                let key = name.strip_suffix(".json").filter(|k| keyed(k))?;
                let meta = std::fs::symlink_metadata(Path::new(dir).join(name)).ok();
                let meta = meta.filter(|m| m.is_file())?;
                Some((meta.modified().ok()?, key.to_string(), meta.len()))
            })
            .collect();
        found.sort();
        for (_, key, bytes) in found.into_iter().rev() {
            let has = |mark: &str| files.contains(&format!("{key}.{mark}"));
            self.low -= 1;
            let entry = Entry {
                kind: if baked(dir, &key) { BAKE } else { "unlisted" }.into(),
                bytes,
                rebuild: if has("job") { "job" } else { "evaluation" }.into(),
                kept_while: MARKS[..NAMES]
                    .iter()
                    .filter(|m| has(m))
                    .map(|m| m.to_string())
                    .collect(),
                tick: self.low,
            };
            self.insert((dir.to_string(), key), entry);
        }
    }
}

fn keyed(key: &str) -> bool {
    !key.is_empty() && key.bytes().all(|b| b.is_ascii_hexdigit())
}

fn baked(dir: &str, key: &str) -> bool {
    let mut first = [0u8; 1];
    std::fs::File::open(Path::new(dir).join(format!("{key}.json")))
        .and_then(|mut f| std::io::Read::read_exact(&mut f, &mut first))
        .is_ok_and(|()| first[0] == b'{')
}

fn mark(id: &Id, e: Option<&Entry>) -> Result<(), Value> {
    if e.is_none() {
        super::unmarked(Path::new(&id.0), &id.1).map_err(|err| json!({"ok": false, "code": "store", "what": format!("the entry {}'s build mark couldn't be removed: {err}", id.1)}))?;
    }
    for m in MARKS {
        let path = Path::new(&id.0).join(format!("{}.{m}", id.1));
        let done = match e.is_some_and(|e| e.marked(m)) {
            true if !path.exists() => std::fs::File::create(&path).map(drop),
            true => Ok(()),
            false => match std::fs::remove_file(&path) {
                Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(()),
                other => other,
            },
        };
        done.map_err(|err| json!({"ok": false, "code": "store", "what": format!("the entry {} couldn't be marked {m}: {err}", id.1)}))?;
    }
    Ok(())
}

#[derive(Default)]
pub(super) struct Cache {
    index: Mutex<Index>,
}

pub(super) fn names(call: &Value) -> Option<Vec<String>> {
    let listed = call.get("kept_while").and_then(Value::as_array);
    listed
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(|n| MARKS[..NAMES].contains(&n).then(|| n.to_string()))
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
        let kept_while = names(call).ok_or_else(|| json!({"ok": false, "code": "bad_input"}))?;
        let bytes = pad.unwrap_or(0).max(record.len() as u64);
        let mut index = self.index.lock().expect("the cache index");
        index.load(dir);
        let budget = call
            .get("budget")
            .and_then(Value::as_u64)
            .map_or(BUDGET, |b| b.min(BUDGET));
        let held = index.held(dir);
        let hold = call.get("hold_free").and_then(Value::as_u64);
        let free = free_bytes(Path::new(dir))
            .map(|real| hold.map_or(real, |h| real.min(h.saturating_sub(held))));
        let entry = Entry {
            kind: kind.into(),
            bytes,
            rebuild: rebuild.into(),
            kept_while,
            tick: 0,
        };
        let id = (dir.to_string(), key.to_string());
        let a = index.admit(&id, entry, budget, free.map(|f| held + f));
        let mut failed = None;
        let mut gone = Vec::new();
        for (k, x) in a.removed {
            counted();
            match std::fs::remove_file(Path::new(&k.0).join(format!("{}.json", k.1))) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
                    failed.get_or_insert(json!({"ok": false, "code": "store", "what": format!("the entry {} couldn't be removed: {e}", k.1)}));
                    index.insert(k, x);
                }
                _ => gone.push((k, x)),
            }
        }
        if a.written && failed.is_none() {
            failed = keep(dir, key, record, bytes).err();
        }
        if a.written && failed.is_some() {
            index.take(&id);
            if let Some(o) = a.old {
                index.insert(id.clone(), o);
            }
            for u in &a.unnamed {
                index.rename(u, |names| names.push("revision".into()));
            }
        }
        for (k, _) in &gone {
            mark(k, None)?;
        }
        for u in a.unnamed.iter().chain([&id]) {
            mark(u, index.entries.get(u))?;
        }
        if let Some(e) = failed {
            return Err(e);
        }
        let removed = gone
            .iter()
            .map(|(k, e)| json!({"key": k.1, "kind": e.kind, "bytes": e.bytes}));
        Ok(json!({"written": a.written, "removed": removed.collect::<Vec<_>>()}))
    }

    pub(super) fn read(&self, dir: &str, key: &str, names: &[String]) {
        counted();
        let mut index = self.index.lock().expect("the cache index");
        index.load(dir);
        let id = (dir.to_string(), key.to_string());
        let unnamed = index.read(&id, names);
        for u in unnamed.iter().chain([&id]) {
            let _ = mark(u, index.entries.get(u));
        }
        let path = Path::new(dir).join(format!("{key}.json"));
        if !std::fs::symlink_metadata(&path).is_ok_and(|m| m.is_file()) {
            return;
        }
        if let Ok(file) = std::fs::File::options().write(true).open(path) {
            let _ = file.set_modified(std::time::SystemTime::now());
        }
    }

    pub(super) fn forget(&self, dir: &str, key: &str, stale: impl Fn() -> bool) {
        let mut index = self.index.lock().expect("the cache index");
        index.load(dir);
        let id = (dir.to_string(), key.to_string());
        let path = Path::new(dir).join(format!("{key}.json"));
        match std::fs::symlink_metadata(&path) {
            Ok(m) if !m.is_file() => return,
            Ok(_) if !stale() => return,
            _ => {}
        }
        index.take(&id);
        let _ = mark(&id, None);
        let _ = std::fs::remove_file(path);
    }

    pub(super) fn put(&self, call: &Value) -> Option<Value> {
        let dir = call.get("store")?.as_str()?;
        let field = |k: &str| call.get(k).and_then(Value::as_str);
        let key = field("key").filter(|k| keyed(k))?;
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
        let beside = |c: i64| c.saturating_sub(1)..=c.saturating_add(1);
        for z in beside(cz).filter(|z| (0..SIDE).contains(z)) {
            for x in beside(cx).filter(|x| (0..SIDE).contains(x)) {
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
    let p = dir
        .ancestors()
        .find(|p| p.exists())
        .unwrap_or(Path::new("."));
    let c = std::ffi::CString::new(p.as_os_str().as_bytes()).ok()?;
    let mut s: libc::statvfs = unsafe { std::mem::zeroed() };
    (unsafe { libc::statvfs(c.as_ptr(), &mut s) } == 0)
        .then(|| s.f_bavail as u64 * s.f_frsize as u64)
}

#[cfg(not(unix))]
fn free_bytes(_: &Path) -> Option<u64> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use deep_canvas_physics::backend::BodyState;

    fn entry(bytes: u64, kept_while: &[&str]) -> Entry {
        Entry {
            kind: BAKE.into(),
            bytes,
            rebuild: "evaluation".into(),
            kept_while: kept_while.iter().map(|n| n.to_string()).collect(),
            tick: 0,
        }
    }

    fn id(dir: &str, key: &str) -> Id {
        (dir.into(), key.into())
    }

    fn folder(name: &str) -> std::path::PathBuf {
        let made = format!("deep-579-cache-{name}-{}", std::process::id());
        let dir = std::env::temp_dir().join(made);
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn put(store: &str, extra: Value) -> Value {
        let mut call = json!({"call": "put", "store": store, "key": "aa", "kind": "light.irradiance",
                              "rebuild": "evaluation", "bytes": 10});
        for (k, v) in extra.as_object().unwrap() {
            call[k.as_str()] = v.clone();
        }
        call
    }

    #[test]
    fn a_json_file_no_key_names_is_neither_listed_nor_removed_for_room() {
        let dir = folder("unrelated");
        let store = dir.to_str().unwrap();
        std::fs::write(dir.join("notes.json"), b"{\"mine\":1}").unwrap();
        let cache = Cache::default();
        cache.put(&put(store, json!({"budget": 10})));
        assert!(dir.join("notes.json").exists());
        let listing = cache.listed(store);
        let listed = listing["entries"].as_array().unwrap();
        assert!(listed.iter().all(|e| e["key"] != "notes"), "{listing}");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_revisions_bake_in_one_store_leaves_another_stores_current_bake_named() {
        let mut index = Index::default();
        let (first, other) = (id("a", "aa"), id("b", "bb"));
        let room = Some(u64::MAX);
        assert!(
            index
                .admit(&first, entry(1, &["revision"]), BUDGET, room)
                .written
        );
        let unnamed = index
            .admit(&other, entry(1, &["revision"]), BUDGET, room)
            .unnamed;
        assert!(unnamed.is_empty());
        assert!(index.entries[&first].current());
        index.admit(&id("a", "cc"), entry(1, &["revision"]), BUDGET, room);
        assert!(!index.entries[&first].current());
        assert!(index.entries[&other].current());
    }

    #[test]
    fn a_write_where_the_free_space_cant_be_read_is_refused_and_removes_nothing() {
        let mut index = Index::default();
        let kept = id("a", "aa");
        index.put(kept.clone(), entry(1, &[]));
        let refused = index.admit(&id("a", "bb"), entry(1, &[]), BUDGET, None);
        assert!(!refused.written);
        assert!(refused.removed.is_empty());
        assert!(index.entries.contains_key(&kept));
    }

    #[cfg(unix)]
    #[test]
    fn a_relative_store_folder_not_yet_made_has_its_free_space_read() {
        assert!(free_bytes(Path::new("deep-579-no-such-folder/store")).is_some());
    }

    #[test]
    fn a_write_of_more_bytes_than_a_u64_can_sum_is_refused() {
        let mut index = Index::default();
        index.put(id("a", "aa"), entry(1, &["golden"]));
        let huge = entry(u64::MAX, &[]);
        let refused = index.admit(&id("a", "bb"), huge, BUDGET, Some(u64::MAX));
        assert!(!refused.written);
        assert_eq!(index.total, 1);
    }

    #[test]
    fn a_put_kept_while_a_name_no_mark_file_records_is_refused() {
        let dir = folder("names");
        let store = dir.to_str().unwrap();
        let cache = Cache::default();
        for name in ["nonsense", "job"] {
            let reply = cache.put(&put(store, json!({"kept_while": [name]})));
            assert_eq!(reply, Some(json!({"ok": false, "code": "bad_input"})));
        }
        assert_eq!(cache.listed(store)["entries"], json!([]));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_body_infinitely_far_off_hashes_as_a_frame_with_no_body() {
        let frame = |bodies| State {
            step: 0,
            bodies,
            soft: Vec::new(),
            panels: Vec::new(),
            wings: Vec::new(),
        };
        let far = BodyState {
            pos: [f64::NEG_INFINITY, 0.0, f64::INFINITY],
            ..BodyState::default()
        };
        assert_eq!(
            pixel_hash(&frame(vec![far])),
            pixel_hash(&frame(Vec::new()))
        );
    }

    #[cfg(unix)]
    #[test]
    fn a_key_whose_file_is_a_link_is_not_listed_and_a_read_leaves_the_linked_file_untouched() {
        let dir = folder("link");
        let (inside, outside) = (dir.join("store"), dir.join("outside.json"));
        std::fs::create_dir_all(&inside).unwrap();
        std::fs::write(&outside, b"{}").unwrap();
        let then = std::time::UNIX_EPOCH + std::time::Duration::from_secs(1_000_000_000);
        let file = std::fs::File::options().write(true).open(&outside).unwrap();
        file.set_modified(then).unwrap();
        drop(file);
        std::os::unix::fs::symlink(&outside, inside.join("aa.json")).unwrap();
        let store = inside.to_str().unwrap();
        let cache = Cache::default();
        cache.read(store, "aa", &[]);
        assert_eq!(
            std::fs::metadata(&outside).unwrap().modified().unwrap(),
            then
        );
        assert_eq!(cache.listed(store)["entries"], json!([]));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_bake_no_build_mark_names_is_removed_from_the_store_when_read() {
        let dir = folder("stale");
        let store = dir.to_str().unwrap();
        std::fs::write(dir.join("aa.json"), b"{}").unwrap();
        std::fs::write(dir.join("aa.golden"), b"").unwrap();
        let cache = Cache::default();
        assert_eq!(cache.listed(store)["entries"].as_array().unwrap().len(), 1);
        assert_eq!(super::super::stored(&cache, store, "aa"), None);
        assert_eq!(cache.listed(store)["entries"], json!([]));
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 0);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
