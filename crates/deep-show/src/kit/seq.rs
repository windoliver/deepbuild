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
    r.keeps_on_disk(JOB);
    r.cache(JOB, "evidence", "job", &["revision"]);
}

pub fn module() -> Module {
    let mut out = super::modules::module(MODULE, 1, register);
    out.manifest.feature = "test-seq".into();
    out
}

struct Job {
    frames: u32,
    frame_rate: [u64; 2],
    parts: Vec<String>,
    seed: u64,
}

fn named(part: &str) -> bool {
    !part.is_empty()
        && (part.chars()).all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
}

fn keyed(key: &str) -> bool {
    key.len() == 32
        && key
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn job_of(v: &Value) -> Option<Job> {
    let rate = v.get("frame_rate")?.as_array()?;
    let parts = v.get("parts")?.as_array()?.iter();
    let parts: Vec<String> = parts
        .map(|p| Some(p.as_str().filter(|p| named(p))?.to_string()))
        .collect::<Option<_>>()?;
    let distinct = (parts.iter()).all(|p| parts.iter().filter(|q| *q == p).count() == 1);
    let job = Job {
        frames: u32::try_from(v.get("frames")?.as_u64()?).ok()?,
        frame_rate: [rate.first()?.as_u64()?, rate.get(1)?.as_u64()?],
        parts,
        seed: v.get("seed")?.as_u64()?,
    };
    let sound = job.frames > 0 && !job.parts.is_empty() && distinct && job.frame_rate[1] > 0;
    sound.then_some(job)
}

impl Job {
    fn spec(&self) -> Value {
        json!({"job": JOB, "frames": self.frames, "frame_rate": self.frame_rate,
               "parts": self.parts, "seed": self.seed})
    }

    fn key(&self) -> String {
        sha256_hex(&canonical(&self.spec()))[..32].to_string()
    }

    fn bytes(&self, frame: u32, part: &str) -> Vec<u8> {
        let mut rng = Rng::new(derive(self.seed, part, u64::from(frame)));
        let mut out: Vec<u8> = match part {
            "mesh" => INDICES.iter().flat_map(|i| i.to_le_bytes()).collect(),
            _ => Vec::new(),
        };
        for _ in 0..64 {
            out.extend((rng.range(-1.0, 1.0) as f32).to_le_bytes());
        }
        out
    }
}

fn entry_of(key: &str) -> String {
    format!("{JOB}:{key}")
}

fn part_path(key: &str, frame: u32, part: &str) -> String {
    format!("{key}.{frame:03}.{part}")
}

fn table_path(key: &str) -> String {
    format!("{key}.table")
}

fn spec_path(key: &str) -> String {
    format!("{key}-job.json")
}

fn spec_of(store: &Path, key: &str) -> Option<Job> {
    let bytes = std::fs::read(store.join(spec_path(key))).ok()?;
    let job = job_of(&serde_json::from_slice(&bytes).ok()?)?;
    (job.key() == key).then_some(job)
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

fn written(store: &Path, job: &Job, at: Option<&str>) -> Result<Value, String> {
    let key = job.key();
    let io = |e: std::io::Error| e.to_string();
    std::fs::create_dir_all(store).map_err(io)?;
    removed_all(store, &kept_marks(&key)).map_err(io)?;
    let spec = serde_json::to_vec(&job.spec()).map_err(|e| e.to_string())?;
    std::fs::write(store.join(spec_path(&key)), spec).map_err(io)?;
    paused(at, "before_first_part", 0);
    let mut cells = vec![Map::new(); job.frames as usize];
    let mut paths = Vec::new();
    for frame in 0..job.frames {
        for part in &job.parts {
            let bytes = job.bytes(frame, part);
            let path = part_path(&key, frame, part);
            std::fs::write(store.join(&path), &bytes).map_err(io)?;
            cells[frame as usize].insert(part.clone(), json!(sha256_hex(&bytes)));
            paths.push(json!({"frame": frame, "part": part, "path": path}));
            paused(at, "after_first_part", paths.len());
            if paths.len() == 240 {
                paused(at, "after_part_240", paths.len());
            }
        }
    }
    paused(at, "after_last_part", paths.len());
    let mut finite = true;
    for frame in 0..job.frames {
        for part in &job.parts {
            let bytes = std::fs::read(store.join(part_path(&key, frame, part))).map_err(io)?;
            if cells[frame as usize].get(part) != Some(&json!(sha256_hex(&bytes))) {
                return Err(format!("frame {frame} {part} does not hash to its cell"));
            }
            let values = bytes.as_chunks::<4>().0.iter();
            finite &= values.map(|v| f32::from_le_bytes(*v)).all(f32::is_finite);
        }
    }
    if !finite {
        return Err("a part holds a value that is not finite".into());
    }
    paused(at, "after_output_checks", paths.len());
    let index: Vec<u8> = INDICES.iter().flat_map(|i| i.to_le_bytes()).collect();
    let mesh = job.parts.iter().any(|p| p == "mesh");
    let topology = if mesh {
        sha256_hex(&index)
    } else {
        "empty".into()
    };
    let table = json!({"start": 0, "frame_rate": job.frame_rate, "frames": job.frames, "interpolate": "none",
                       "parts": job.parts, "cells": cells, "topology": vec![topology; job.frames as usize]});
    let bytes = serde_json::to_vec(&json!({"job": job.spec(), "table": table}))
        .map_err(|e| e.to_string())?;
    let tmp = store.join(format!("{}.{}.tmp", table_path(&key), std::process::id()));
    std::fs::write(&tmp, &bytes).map_err(io)?;
    std::fs::rename(&tmp, store.join(table_path(&key))).map_err(io)?;
    let mark = kept_mark(&key, BUILD, &sha256_hex(&bytes));
    std::fs::File::create(store.join(mark)).map_err(io)?;
    paused(at, "after_commit", paths.len());
    Ok(
        json!({"outcome": "committed", "entry": entry_of(&key), "key": key, "table": table, "paths": paths}),
    )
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

fn whole(store: &Path, key: &str) -> Option<Frames> {
    match committed(store, key) {
        Kept::Whole(job, table) => played(store, key, &job, &table).ok(),
        _ => None,
    }
}

fn played(store: &Path, key: &str, job: &Job, table: &Value) -> Result<Frames, Value> {
    let read = |frame: u32, part: &str| std::fs::read(store.join(part_path(key, frame, part)));
    let mut out = Vec::new();
    for frame in 0..job.frames {
        let mut parts = Vec::new();
        for part in &job.parts {
            let cell = table["cells"][frame as usize][part].as_str();
            let (bytes, filled) = match read(frame, part) {
                Ok(b) => (Some(b), false),
                Err(_) if cfg!(feature = "test-seq-reads-neighbour") && frame > 0 => {
                    (read(frame - 1, part).ok(), true)
                }
                Err(_) => (None, false),
            };
            match (cell, bytes) {
                (Some("empty"), _) => {}
                (Some(h), Some(b)) if filled || sha256_hex(&b) == h => {
                    parts.push((part.clone(), b))
                }
                _ => return Err(json!({"entry": entry_of(key), "part": part, "frame": frame})),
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
    let entry = entry_of(key);
    let fail = |gone: &[Value], what: String| {
        Some(json!({"verdict": "FAIL", "found": false, "removed": gone, "what": what}))
    };
    let mut gone = Vec::new();
    let found = match committed(store, key) {
        _ if cfg!(feature = "test-seq-lists-files") => {
            Some(listed(store, key)).filter(|f| !f.is_empty())
        }
        Kept::Absent => None,
        Kept::Whole(job, table) => match played(store, key, &job, &table) {
            Ok(f) => Some(f),
            Err(named) => {
                gone.push(named);
                None
            }
        },
        Kept::Other(what) => {
            gone.push(json!({"entry": entry, "what": what}));
            None
        }
    };
    if !gone.is_empty() {
        if let Err(e) = removed(store, key) {
            return fail(&gone, e.to_string());
        }
    }
    let mut rebuilt = Vec::new();
    let frames = match (found, spec_of(store, key)) {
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
                             "ask": format!("start the runner of {JOB} so {entry} can be rebuilt")});
            return Some(
                json!({"verdict": "BLOCKED", "found": false, "removed": gone, "rebuilt": [],
                       "frames": [], "ask": ask}),
            );
        }
        (None, Some(job)) => {
            if let Err(what) = written(store, &job, None) {
                return fail(&gone, what);
            }
            rebuilt.push(json!(entry));
            let Some(f) = whole(store, key) else {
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

pub fn answer(hub: &Hub<'_>, c: &Map<String, Value>) -> Value {
    let refused = |code: &str| json!({"outcome": "refused", "code": code});
    let manifest = hub.startup.sealed.module(MODULE);
    if manifest.and_then(|m| m.shapes.cache_entry(JOB)).is_none() {
        return refused("manifest_entry_missing");
    }
    let Some(store) = c.get("store").and_then(Value::as_str).map(Path::new) else {
        return refused("bad_input");
    };
    if c.get("call").and_then(Value::as_str) != Some("seq_job") {
        return read(c, store).unwrap_or_else(|| refused("bad_input"));
    }
    let at = c.get("pause_at").and_then(Value::as_str);
    let job = job_of(&Value::Object(c.clone()));
    let Some(job) = job.filter(|_| c.get("job") == Some(&json!(JOB))) else {
        return refused("bad_input");
    };
    if at.is_some_and(|p| !POINTS.contains(&p)) {
        return refused("bad_pause_at");
    }
    written(store, &job, at).unwrap_or_else(|what| json!({"outcome": "failed", "what": what}))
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
            frames: 3,
            frame_rate: [24, 1],
            parts: vec!["mesh".into(), "density".into()],
            seed: 579,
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
        written(&outer, &job, None).expect("an entry beside the store");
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
        written(&dir, &job, None).expect("an entry");
        let key = job.key();
        let table = std::fs::read(dir.join(table_path(&key))).expect("the table");
        let sha256 = sha256_hex(&table);
        std::fs::remove_file(dir.join(kept_mark(&key, BUILD, &sha256))).expect("this build's mark");
        std::fs::File::create(dir.join(kept_mark(&key, "another-build", &sha256)))
            .expect("another build's mark");
        let reply = read(&call(&key), &dir).expect("a reply");
        assert_eq!(reply["verdict"], "PASS");
        assert_eq!(reply["removed"].as_array().map(Vec::len), Some(1));
        assert_eq!(reply["removed"][0]["entry"], entry_of(&key));
        assert_eq!(reply["rebuilt"], json!([entry_of(&key)]));
        assert_eq!(reply["frames"].as_array().map(Vec::len), Some(3));
        assert!(dir.join(kept_mark(&key, BUILD, &sha256)).exists());
        assert!(!dir.join(kept_mark(&key, "another-build", &sha256)).exists());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
