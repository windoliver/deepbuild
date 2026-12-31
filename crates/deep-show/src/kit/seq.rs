use std::collections::BTreeMap;
use std::io::Write;
use std::path::Path;

use deep_canvas::canon::sha256_hex;
use deep_canvas::registry::{kept_mark, kept_marks, Module, Registrar};
use deep_canvas::schedule::canonical;
use serde_json::{json, Map, Value};

use super::{derive, Rng};
use crate::hub::Hub;
use crate::kept::BUILD;

const MODULE: &str = "test.seq";
const JOB: &str = "test.seq.simulate";
const MESHES: &str = "test.seq.meshes";
const INDICES: [u32; 12] = [0, 1, 2, 0, 1, 3, 0, 2, 3, 1, 2, 3];
const POINTS: [&str; 6] = [
    "before_first_part",
    "after_first_part",
    "after_part_240",
    "after_last_part",
    "after_output_checks",
    "after_commit",
];

type Frames = Vec<(u32, Vec<(String, Vec<u8>)>)>;

fn register(r: &mut Registrar) {
    for job in [JOB, MESHES] {
        r.keeps_on_disk(job);
        r.cache(job, "evidence", "job", &["revision"]);
    }
}

pub fn module() -> Module {
    let mut out = super::modules::module(MODULE, 1, register);
    out.manifest.feature = "test-seq".into();
    out
}

struct Mesh {
    positions: Vec<[f64; 3]>,
    indices: Vec<u32>,
}

struct Job {
    name: &'static str,
    frames: u32,
    frame_rate: [u64; 2],
    parts: Vec<String>,
    seed: u64,
    empty: Vec<u32>,
    interpolate: String,
    meshes: Vec<Mesh>,
}

fn named(part: &str) -> bool {
    !part.is_empty()
        && (part.chars()).all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
}

fn numbers(v: Option<&Value>) -> Option<Vec<u32>> {
    let Some(v) = v else {
        return Some(Vec::new());
    };
    let each = v.as_array()?.iter();
    each.map(|f| u32::try_from(f.as_u64()?).ok()).collect()
}

fn mesh_of(v: &Value) -> Option<Mesh> {
    let point = |p: &Value| {
        let p = p.as_array().filter(|p| p.len() == 3)?;
        Some([p[0].as_f64()?, p[1].as_f64()?, p[2].as_f64()?])
    };
    let points = v.get("positions")?.as_array()?.iter();
    let positions = points.map(point).collect::<Option<Vec<_>>>()?;
    let indices = numbers(Some(v.get("indices")?))?;
    let whole = indices.iter().all(|i| (*i as usize) < positions.len());
    whole.then_some(Mesh { positions, indices })
}

fn keyed(key: &str) -> bool {
    key.len() == 32
        && key
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn job_of(v: &Value) -> Option<Job> {
    let name = match v.get("job")?.as_str()? {
        JOB => JOB,
        MESHES => MESHES,
        _ => return None,
    };
    let rate = v.get("frame_rate")?.as_array()?;
    let parts = v.get("parts")?.as_array()?.iter();
    let parts: Vec<String> = parts
        .map(|p| Some(p.as_str().filter(|p| named(p))?.to_string()))
        .collect::<Option<_>>()?;
    let distinct = (parts.iter()).all(|p| parts.iter().filter(|q| *q == p).count() == 1);
    let meshes = match name {
        MESHES => (v.get("meshes")?.as_array()?.iter())
            .map(mesh_of)
            .collect::<Option<_>>()?,
        _ => Vec::new(),
    };
    let interpolate = v.get("interpolate").map_or(Some("none"), Value::as_str)?;
    let job = Job {
        name,
        frames: u32::try_from(v.get("frames")?.as_u64()?).ok()?,
        frame_rate: [rate.first()?.as_u64()?, rate.get(1)?.as_u64()?],
        parts,
        seed: match name {
            MESHES => 0,
            _ => v.get("seed")?.as_u64()?,
        },
        empty: numbers(v.get("empty_frames"))?,
        interpolate: interpolate.to_string(),
        meshes,
    };
    let sound = job.frames > 0 && !job.parts.is_empty() && distinct && job.frame_rate[1] > 0;
    let meshed =
        name != MESHES || (job.meshes.len() == job.frames as usize && job.parts == ["mesh"]);
    let held = job.empty.iter().all(|f| *f < job.frames);
    let mixes = ["none", "linear"].contains(&interpolate);
    (sound && meshed && held && mixes).then_some(job)
}

fn index_bytes(indices: &[u32]) -> Vec<u8> {
    indices.iter().flat_map(|i| i.to_le_bytes()).collect()
}

fn encoded(m: &Mesh) -> Vec<u8> {
    let mut out = Vec::new();
    out.extend((m.positions.len() as u32).to_le_bytes());
    out.extend((m.indices.len() as u32).to_le_bytes());
    out.extend(m.positions.iter().flatten().flat_map(|x| x.to_le_bytes()));
    out.extend(index_bytes(&m.indices));
    out
}

fn decoded(b: &[u8]) -> Option<Mesh> {
    let word = |at: usize| Some(u32::from_le_bytes(b.get(at..at + 4)?.try_into().ok()?));
    let float = |at: usize| Some(f64::from_le_bytes(b.get(at..at + 8)?.try_into().ok()?));
    let (n, m) = (word(0)? as usize, word(4)? as usize);
    let point = |i: usize| Some([float(8 + 24 * i)?, float(16 + 24 * i)?, float(24 + 24 * i)?]);
    let positions = (0..n).map(point).collect::<Option<Vec<_>>>()?;
    let base = 8 + 24 * n;
    let indices = (0..m)
        .map(|j| word(base + 4 * j))
        .collect::<Option<Vec<_>>>()?;
    (b.len() == base + 4 * m).then_some(Mesh { positions, indices })
}

fn mesh_json(m: &Mesh) -> Value {
    json!({"positions": m.positions, "indices": m.indices})
}

impl Job {
    fn inputs(&self) -> Value {
        let meshes: Vec<Value> = self.meshes.iter().map(mesh_json).collect();
        json!({"job": self.name, "frames": self.frames, "frame_rate": self.frame_rate,
               "parts": self.parts, "seed": self.seed, "empty_frames": self.empty,
               "interpolate": self.interpolate, "meshes": meshes})
    }

    fn key(&self) -> String {
        sha256_hex(&canonical(&self.inputs()))[..32].to_string()
    }

    fn bytes(&self, frame: u32, part: &str) -> Vec<u8> {
        if self.name == MESHES {
            return encoded(&self.meshes[frame as usize]);
        }
        let mut rng = Rng::new(derive(self.seed, part, u64::from(frame)));
        let mut out: Vec<u8> = match part {
            "mesh" => index_bytes(&INDICES),
            _ => Vec::new(),
        };
        for _ in 0..64 {
            out.extend((rng.range(-1.0, 1.0) as f32).to_le_bytes());
        }
        out
    }

    fn checked(&self, bytes: &[u8]) -> bool {
        if self.name == MESHES {
            let mesh = decoded(bytes);
            return mesh.is_some_and(|m| m.positions.iter().flatten().all(|x| x.is_finite()));
        }
        let values = bytes.as_chunks::<4>().0.iter();
        values.map(|v| f32::from_le_bytes(*v)).all(f32::is_finite)
    }

    fn topology(&self, frame: u32) -> String {
        match self.name {
            _ if self.empty.contains(&frame) => "empty".into(),
            MESHES => sha256_hex(&index_bytes(&self.meshes[frame as usize].indices)),
            _ if self.parts.iter().any(|p| p == "mesh") => sha256_hex(&index_bytes(&INDICES)),
            _ => "empty".into(),
        }
    }
}

fn entry_of(job: &str, key: &str) -> String {
    format!("{job}:{key}")
}

fn part_path(key: &str, frame: u32, part: &str) -> String {
    format!("{key}.{frame:03}.{part}")
}

fn table_path(key: &str) -> String {
    format!("{key}.table")
}

fn inputs_path(key: &str) -> String {
    format!("{key}-job.json")
}

fn inputs_of(store: &Path, key: &str) -> Option<Job> {
    let bytes = std::fs::read(store.join(inputs_path(key))).ok()?;
    let job = job_of(&serde_json::from_slice(&bytes).ok()?)?;
    (job.key() == key).then_some(job)
}

fn job_name(store: &Path, key: &str) -> &'static str {
    if let Some(job) = inputs_of(store, key) {
        return job.name;
    }
    let table = std::fs::read(store.join(table_path(key))).ok();
    let v: Option<Value> = table.and_then(|b| serde_json::from_slice(&b).ok());
    match v.as_ref().and_then(|v| v["job"]["job"].as_str()) {
        Some(MESHES) => MESHES,
        _ => JOB,
    }
}

fn paused(at: Option<&str>, point: &str, parts: usize) {
    if at != Some(point) {
        return;
    }
    let mut out = std::io::stdout().lock();
    let _ = writeln!(out, "{}", json!({"paused": point, "parts_written": parts}));
    let _ = out.flush();
    loop {
        std::thread::park();
    }
}

fn removed_all(store: &Path, prefix: &str) -> std::io::Result<()> {
    let Ok(listing) = std::fs::read_dir(store) else {
        return Ok(());
    };
    for f in listing.flatten() {
        if f.file_name().to_string_lossy().starts_with(prefix) {
            std::fs::remove_file(f.path())?;
        }
    }
    Ok(())
}

fn removed(store: &Path, key: &str) -> std::io::Result<()> {
    removed_all(store, &kept_marks(key))?;
    removed_all(store, &format!("{key}."))
}

fn written(store: &Path, job: &Job, at: Option<&str>, missing: &[u32]) -> Result<Value, String> {
    let key = job.key();
    let io = |e: std::io::Error| e.to_string();
    std::fs::create_dir_all(store).map_err(io)?;
    removed_all(store, &kept_marks(&key)).map_err(io)?;
    let inputs = serde_json::to_vec(&job.inputs()).map_err(|e| e.to_string())?;
    std::fs::write(store.join(inputs_path(&key)), inputs).map_err(io)?;
    paused(at, "before_first_part", 0);
    let mut cells = vec![Map::new(); job.frames as usize];
    let mut paths = Vec::new();
    for frame in 0..job.frames {
        for part in &job.parts {
            let cell = if job.empty.contains(&frame) {
                json!("empty")
            } else {
                let bytes = job.bytes(frame, part);
                let path = part_path(&key, frame, part);
                std::fs::write(store.join(&path), &bytes).map_err(io)?;
                paths.push(json!({"frame": frame, "part": part, "path": path}));
                paused(at, "after_first_part", paths.len());
                if paths.len() == 240 {
                    paused(at, "after_part_240", paths.len());
                }
                json!(sha256_hex(&bytes))
            };
            if !missing.contains(&frame) {
                cells[frame as usize].insert(part.clone(), cell);
            }
        }
    }
    paused(at, "after_last_part", paths.len());
    let mut sound = true;
    for frame in 0..job.frames {
        for part in &job.parts {
            let cell = cells[frame as usize].get(part).and_then(Value::as_str);
            let Some(hash) = cell.filter(|c| *c != "empty") else {
                continue;
            };
            let bytes = std::fs::read(store.join(part_path(&key, frame, part))).map_err(io)?;
            if sha256_hex(&bytes) != hash {
                return Err(format!("frame {frame} {part} does not hash to its cell"));
            }
            sound &= job.checked(&bytes);
        }
    }
    if !sound {
        return Err("a part fails the job's output checks".into());
    }
    paused(at, "after_output_checks", paths.len());
    let topology: Vec<String> = (0..job.frames).map(|f| job.topology(f)).collect();
    let table = json!({"start": 0, "frame_rate": job.frame_rate, "frames": job.frames,
                       "interpolate": job.interpolate, "parts": job.parts, "cells": cells,
                       "topology": topology});
    let bytes = serde_json::to_vec(&json!({"job": job.inputs(), "table": table}))
        .map_err(|e| e.to_string())?;
    let tmp = store.join(format!("{}.{}.tmp", table_path(&key), std::process::id()));
    std::fs::write(&tmp, &bytes).map_err(io)?;
    std::fs::rename(&tmp, store.join(table_path(&key))).map_err(io)?;
    let mark = kept_mark(&key, BUILD, &sha256_hex(&bytes));
    std::fs::File::create(store.join(mark)).map_err(io)?;
    paused(at, "after_commit", paths.len());
    let entry = entry_of(job.name, &key);
    Ok(json!({"outcome": "committed", "entry": entry, "key": key, "table": table, "paths": paths}))
}

enum Kept {
    Absent,
    Whole(Job, Value),
    Other(String),
}

fn committed(store: &Path, key: &str) -> Kept {
    let Ok(bytes) = std::fs::read(store.join(table_path(key))) else {
        return Kept::Absent;
    };
    let mark = kept_mark(key, BUILD, &sha256_hex(&bytes));
    if store.join(mark).exists() {
        let v: Option<Value> = serde_json::from_slice(&bytes).ok();
        return match v.and_then(|v| Some((job_of(&v["job"])?, v["table"].clone()))) {
            Some((job, table)) => Kept::Whole(job, table),
            None => Kept::Other(format!("{} does not parse", table_path(key))),
        };
    }
    let marks = std::fs::read_dir(store).into_iter().flatten().flatten();
    let mut names = marks.map(|f| f.file_name().to_string_lossy().to_string());
    let other = names.find(|n| n.starts_with(&kept_marks(key)));
    other.map_or(Kept::Absent, |m| {
        Kept::Other(format!(
            "marked {m}, which names another build or other bytes"
        ))
    })
}

fn asked(job: &Job, at: Option<&[u32]>) -> Option<Vec<u32>> {
    let order = at.map_or_else(|| (0..job.frames).collect(), <[u32]>::to_vec);
    order.iter().all(|f| *f < job.frames).then_some(order)
}

fn whole(store: &Path, key: &str, at: Option<&[u32]>) -> Option<Frames> {
    match committed(store, key) {
        Kept::Whole(job, table) => played(store, key, &job, &table, &asked(&job, at)?).ok(),
        _ => None,
    }
}

fn played(
    store: &Path,
    key: &str,
    job: &Job,
    table: &Value,
    order: &[u32],
) -> Result<Frames, Value> {
    let read = |frame: u32, part: &str| std::fs::read(store.join(part_path(key, frame, part)));
    let mut out = Vec::new();
    for &frame in order {
        let mut parts = Vec::new();
        for part in &job.parts {
            let cell = table["cells"][frame as usize].get(part.as_str());
            let cell = match cell.and_then(Value::as_str) {
                None if cfg!(feature = "test-seq-missing-as-empty") => Some("empty"),
                Some("empty") if cfg!(feature = "test-seq-empty-as-missing") => None,
                c => c,
            };
            let removal = json!({"entry": entry_of(job.name, key), "part": part, "frame": frame});
            let Some(hash) = cell else {
                return Err(removal);
            };
            if hash == "empty" {
                continue;
            }
            let (bytes, filled) = match read(frame, part) {
                Ok(b) => (Some(b), false),
                Err(_) if cfg!(feature = "test-seq-reads-neighbour") && frame > 0 => {
                    (read(frame - 1, part).ok(), true)
                }
                Err(_) => (None, false),
            };
            match bytes {
                Some(b) if filled || sha256_hex(&b) == hash => parts.push((part.clone(), b)),
                _ => return Err(removal),
            }
        }
        out.push((frame, parts));
    }
    Ok(out)
}

fn listed(store: &Path, key: &str) -> Frames {
    let prefix = format!("{key}.");
    let mut found: BTreeMap<u32, Vec<(String, Vec<u8>)>> = BTreeMap::new();
    for f in std::fs::read_dir(store).into_iter().flatten().flatten() {
        let name = f.file_name().to_string_lossy().to_string();
        let Some((frame, part)) = name.strip_prefix(&prefix).and_then(|n| n.split_once('.')) else {
            continue;
        };
        let (Ok(frame), Ok(bytes)) = (frame.parse::<u32>(), std::fs::read(f.path())) else {
            continue;
        };
        found
            .entry(frame)
            .or_default()
            .push((part.to_string(), bytes));
    }
    found.into_iter().collect()
}

fn picked(frames: Frames, at: Option<&[u32]>) -> Option<Frames> {
    let Some(at) = at else {
        return Some(frames);
    };
    (at.iter())
        .map(|f| frames.iter().find(|(n, _)| n == f).cloned())
        .collect()
}

fn frames_json(frames: &Frames) -> Value {
    let each = frames.iter().map(|(frame, parts)| {
        let hashed: Map<String, Value> = (parts.iter())
            .map(|(p, b)| (p.clone(), json!(sha256_hex(b))))
            .collect();
        json!({"frame": frame, "parts": hashed})
    });
    json!(each.collect::<Vec<_>>())
}

fn exported(out: &Path, frames: &Frames) -> std::io::Result<()> {
    std::fs::create_dir_all(out)?;
    for (frame, parts) in frames {
        for (part, bytes) in parts {
            std::fs::write(out.join(format!("{frame:03}.{part}")), bytes)?;
        }
    }
    Ok(())
}

fn read(c: &Map<String, Value>, store: &Path) -> Option<Value> {
    let call = c.get("call")?.as_str()?;
    let key = c.get("key")?.as_str().filter(|k| keyed(k))?;
    let runner = match c.get("runner")?.as_str()? {
        "on" => true,
        "off" => false,
        _ => return None,
    };
    let out = match call {
        "seq_export" => Some(Path::new(c.get("out")?.as_str()?)),
        _ => None,
    };
    let at = match c.get("at") {
        None => None,
        asked => Some(numbers(asked)?),
    };
    let at = at.as_deref();
    let entry = entry_of(job_name(store, key), key);
    let fail = |gone: &[Value], what: String| {
        Some(json!({"verdict": "FAIL", "found": false, "removed": gone, "what": what}))
    };
    let mut gone = Vec::new();
    let found = match committed(store, key) {
        _ if cfg!(feature = "test-seq-lists-files") => {
            Some(picked(listed(store, key), at)?).filter(|f| !f.is_empty())
        }
        Kept::Absent => None,
        Kept::Whole(job, table) => match played(store, key, &job, &table, &asked(&job, at)?) {
            Ok(f) => Some(f),
            Err(named) => {
                gone.push(named);
                None
            }
        },
        Kept::Other(what) => {
            gone.push(json!({"entry": entry, "part": "table", "frame": 0, "what": what}));
            None
        }
    };
    if !gone.is_empty() {
        if let Err(e) = removed(store, key) {
            return fail(&gone, e.to_string());
        }
    }
    let mut rebuilt = Vec::new();
    let frames = match (found, inputs_of(store, key)) {
        (Some(f), _) => f,
        (None, None) => {
            let what = format!("no entry under {key} and no job inputs to rebuild one from");
            return Some(
                json!({"verdict": "INVALID", "found": false, "removed": gone, "rebuilt": [],
                       "frames": [], "ask": null, "code": "no_entry", "what": what}),
            );
        }
        (None, Some(_)) if !runner => {
            let ask = json!({"id": format!("unblock.{entry}"), "kind": "unblock", "entry": entry,
                             "ask": format!("start the runner of {entry}'s job so it can be rebuilt")});
            return Some(
                json!({"verdict": "BLOCKED", "found": false, "removed": gone, "rebuilt": [],
                       "frames": [], "ask": ask}),
            );
        }
        (None, Some(job)) => {
            if let Err(what) = written(store, &job, None, &[]) {
                return fail(&gone, what);
            }
            rebuilt.push(json!(entry));
            let Some(f) = whole(store, key, at) else {
                return fail(&gone, format!("the rebuilt {entry} does not read whole"));
            };
            f
        }
    };
    let export = out.map(|o| exported(o, &frames));
    if let Some(Err(e)) = export {
        return Some(
            json!({"verdict": "FAIL", "found": true, "removed": gone, "what": e.to_string()}),
        );
    }
    let shown = match call {
        "seq_check" => json!([]),
        _ => frames_json(&frames),
    };
    Some(
        json!({"verdict": "PASS", "found": true, "removed": gone, "rebuilt": rebuilt,
                "frames": shown, "ask": null}),
    )
}

fn mixed(a: &Mesh, b: &Mesh, w: f64) -> Mesh {
    let pairs = a.positions.iter().zip(&b.positions);
    Mesh {
        positions: pairs
            .map(|(p, q)| [0, 1, 2].map(|k| p[k] + (q[k] - p[k]) * w))
            .collect(),
        indices: a.indices.clone(),
    }
}

fn shown(c: &Map<String, Value>, store: &Path) -> Option<Value> {
    let t = c.get("t")?.as_array()?;
    let (num, den) = (t.first()?.as_u64()?, t.get(1)?.as_u64().filter(|d| *d > 0)?);
    let mut all = c.clone();
    all.remove("at");
    let reply = read(&all, store)?;
    if reply["verdict"] != "PASS" {
        return Some(json!({"verdict": reply["verdict"], "mesh": null, "read": reply}));
    }
    let key = c.get("key")?.as_str()?;
    let Kept::Whole(job, table) = committed(store, key) else {
        return Some(json!({"verdict": "FAIL", "mesh": null, "what": "the entry is not whole"}));
    };
    let at = num.checked_mul(job.frame_rate[0])?;
    let of = den.checked_mul(job.frame_rate[1])?;
    let last = u64::from(job.frames - 1);
    let (frame, rest) = if at / of >= last {
        (last, 0)
    } else {
        (at / of, at % of)
    };
    let frame = u32::try_from(frame).ok()?;
    let mesh_at = |f: u32| {
        let cell = table["cells"][f as usize]["mesh"].as_str()?;
        let bytes = std::fs::read(store.join(part_path(key, f, "mesh"))).ok()?;
        if sha256_hex(&bytes) != cell {
            return None;
        }
        decoded(&bytes)
    };
    let first = mesh_at(frame);
    let next = match rest > 0 && job.interpolate == "linear" {
        true => mesh_at(frame + 1),
        false => None,
    };
    let topology = &table["topology"][frame as usize];
    let next_topology = &table["topology"][frame as usize + 1];
    let same = topology.is_string() && topology == next_topology && *topology != "empty";
    let mixes = cfg!(feature = "test-seq-mixes-on-counts") || same;
    let mesh = match (first, next) {
        (Some(a), Some(b))
            if mixes
                && a.positions.len() == b.positions.len()
                && a.indices.len() == b.indices.len() =>
        {
            Some(mixed(&a, &b, rest as f64 / of as f64))
        }
        (first, _) => first,
    };
    Some(json!({"verdict": "PASS", "mesh": mesh.as_ref().map(mesh_json)}))
}

pub fn answer(hub: &Hub<'_>, c: &Map<String, Value>) -> Value {
    let refused = |code: &str| json!({"outcome": "refused", "code": code});
    let manifest = hub.startup.sealed.module(MODULE);
    if manifest.and_then(|m| m.shapes.cache_entry(JOB)).is_none() {
        return refused("manifest_entry_missing");
    }
    let Some(store) = c.get("store").and_then(Value::as_str).map(Path::new) else {
        return refused("bad_input");
    };
    let call = c.get("call").and_then(Value::as_str);
    if call != Some("seq_job") {
        let replied = match call {
            Some("seq_show") => shown(c, store),
            _ => read(c, store),
        };
        return replied.unwrap_or_else(|| refused("bad_input"));
    }
    let at = c.get("pause_at").and_then(Value::as_str);
    let job = job_of(&Value::Object(c.clone()));
    let (Some(job), Some(missing)) = (job, numbers(c.get("missing_cells"))) else {
        return refused("bad_input");
    };
    if at.is_some_and(|p| !POINTS.contains(&p)) {
        return refused("bad_pause_at");
    }
    let made = written(store, &job, at, &missing);
    made.unwrap_or_else(|what| json!({"outcome": "failed", "what": what}))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("deep-579-seq-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    fn job() -> Job {
        Job {
            name: JOB,
            frames: 3,
            frame_rate: [24, 1],
            parts: vec!["mesh".into(), "density".into()],
            seed: 579,
            empty: Vec::new(),
            interpolate: "none".into(),
            meshes: Vec::new(),
        }
    }

    fn call(key: &str) -> Map<String, Value> {
        let call = json!({"call": "seq_read", "key": key, "runner": "on"});
        call.as_object().expect("a map").clone()
    }

    #[test]
    fn a_key_that_is_not_32_hex_digits_is_refused_and_reads_nothing_outside_the_store() {
        let outer = store("key");
        let inner = outer.join("inner");
        std::fs::create_dir_all(&inner).expect("the inner store");
        let job = job();
        written(&outer, &job, None, &[]).expect("an entry beside the store");
        let key = job.key();
        assert!(read(&call(&key), &outer).is_some());
        assert!(read(&call(&format!("../{key}")), &inner).is_none());
        assert!(read(&call(&key.to_uppercase()), &outer).is_none());
        assert!(read(&call(&key[..31]), &outer).is_none());
        let _ = std::fs::remove_dir_all(&outer);
    }

    #[test]
    fn an_entry_another_build_marked_is_removed_and_rebuilt_naming_the_entry() {
        let dir = store("build");
        let job = job();
        written(&dir, &job, None, &[]).expect("an entry");
        let key = job.key();
        let table = std::fs::read(dir.join(table_path(&key))).expect("the table");
        let sha256 = sha256_hex(&table);
        std::fs::remove_file(dir.join(kept_mark(&key, BUILD, &sha256))).expect("this build's mark");
        std::fs::File::create(dir.join(kept_mark(&key, "another-build", &sha256)))
            .expect("another build's mark");
        let reply = read(&call(&key), &dir).expect("a reply");
        assert_eq!(reply["verdict"], "PASS");
        assert_eq!(reply["removed"].as_array().map(Vec::len), Some(1));
        assert_eq!(reply["removed"][0]["entry"], entry_of(JOB, &key));
        assert_eq!(reply["rebuilt"], json!([entry_of(JOB, &key)]));
        assert_eq!(reply["frames"].as_array().map(Vec::len), Some(3));
        assert!(dir.join(kept_mark(&key, BUILD, &sha256)).exists());
        assert!(!dir.join(kept_mark(&key, "another-build", &sha256)).exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn squares() -> Job {
        let corners = [
            [0.0, 0.0, 0.0],
            [1.0, 0.0, 0.0],
            [1.0, 1.0, 0.0],
            [0.0, 1.0, 0.0],
        ];
        let turned = [corners[1], corners[2], corners[3], corners[0]];
        let mesh = |positions: [[f64; 3]; 4], indices: [u32; 6]| Mesh {
            positions: positions.to_vec(),
            indices: indices.to_vec(),
        };
        Job {
            name: MESHES,
            frames: 2,
            frame_rate: [1, 1],
            parts: vec!["mesh".into()],
            seed: 0,
            empty: Vec::new(),
            interpolate: "linear".into(),
            meshes: vec![
                mesh(corners, [0, 1, 2, 0, 2, 3]),
                mesh(turned, [3, 0, 1, 3, 1, 2]),
            ],
        }
    }

    fn show(key: &str, at: Option<&[u32]>) -> Map<String, Value> {
        let mut call = json!({"call": "seq_show", "key": key, "runner": "on", "t": [1, 2]});
        if let Some(at) = at {
            call["at"] = json!(at);
        }
        call.as_object().expect("a map").clone()
    }

    #[test]
    fn a_show_that_asks_one_frame_still_removes_and_rebuilds_an_entry_missing_another() {
        let dir = store("show-at");
        let job = squares();
        written(&dir, &job, None, &[]).expect("an entry");
        let key = job.key();
        std::fs::remove_file(dir.join(part_path(&key, 0, "mesh"))).expect("frame 0's part");
        let reply = shown(&show(&key, Some(&[1])), &dir).expect("a reply");
        assert_eq!(reply["verdict"], "PASS");
        assert_eq!(reply["mesh"], mesh_json(&job.meshes[0]));
        assert!(dir.join(part_path(&key, 0, "mesh")).exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_table_with_no_topology_hashes_does_not_mix_its_frames() {
        let dir = store("show-topology");
        let job = squares();
        written(&dir, &job, None, &[]).expect("an entry");
        let key = job.key();
        let path = dir.join(table_path(&key));
        let kept = std::fs::read(&path).expect("the table");
        let mut v: Value = serde_json::from_slice(&kept).expect("a table that parses");
        v["table"]["topology"] = json!([]);
        let bare = serde_json::to_vec(&v).expect("a table");
        std::fs::write(&path, &bare).expect("the table without topology");
        std::fs::remove_file(dir.join(kept_mark(&key, BUILD, &sha256_hex(&kept))))
            .expect("the mark");
        std::fs::File::create(dir.join(kept_mark(&key, BUILD, &sha256_hex(&bare))))
            .expect("a mark");
        let reply = shown(&show(&key, None), &dir).expect("a reply");
        assert_eq!(reply["verdict"], "PASS");
        assert_eq!(reply["mesh"], mesh_json(&job.meshes[0]));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
