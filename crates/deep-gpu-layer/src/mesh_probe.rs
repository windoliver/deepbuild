use std::io::Read;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::{Component, Path};

use deep_canvas_scene3d::gltf;
use serde_json::{json, Map, Value};

use crate::{refused, textures, App};

pub fn call(app: &mut App, call: &Value) -> Value {
    let Some(files) = call["files"].as_object() else {
        return refused("bad_input", "a probe names its files by hash");
    };
    let worker = match textures::decoder(app) {
        Ok(w) => w,
        Err(r) => return r,
    };
    let mut probes = Vec::with_capacity(files.len());
    for (sha, path) in files {
        let job = json!({"op": "mesh.probe", "path": path, "sha256": sha});
        match worker.ask(&job) {
            Ok(entry) => probes.push(entry),
            Err(e) => return refused("no_decoder", e),
        }
    }
    json!({"probes": probes, "worker": {"pid": worker.pid}})
}

fn bounded(path: &Path) -> Option<Vec<u8>> {
    let mut held = Vec::new();
    std::fs::File::open(path)
        .ok()?
        .take(gltf::MAX_BYTES as u64 + 1)
        .read_to_end(&mut held)
        .ok()?;
    Some(held)
}

pub fn serve(args: &[String]) -> i32 {
    if let Some([_, name]) = args.chunks(2).find(|pair| pair[0] == "--planted") {
        gltf::plant(name);
    }
    deep_codecs::serve_meshes(deep_codecs::DECODE_WORKER, args, probe)
}

fn probe(job: &Map<String, Value>, image: &dyn Fn(&[u8]) -> Result<(), String>) -> Value {
    let sha = job
        .get("sha256")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let refusal = |code: &str, what: String| json!({"sha256": sha, "importer": gltf::IMPORTER, "code": code, "path": "", "what": what, "errors": [what]});
    let path = Path::new(job.get("path").and_then(Value::as_str).unwrap_or_default());
    let Some(bytes) = bounded(path) else {
        return refusal("asset_missing", format!("{} can't be read", path.display()));
    };
    let beside = path.parent().unwrap_or(Path::new(""));
    let read = |key: &str| -> Option<Vec<u8>> {
        let uri = Path::new(key.split_once('/')?.1);
        if !uri.components().all(|c| matches!(c, Component::Normal(_))) {
            return None;
        }
        bounded(&beside.join(uri)).filter(|b| b.len() <= gltf::MAX_BYTES)
    };
    catch_unwind(AssertUnwindSafe(|| gltf::probe(&bytes, sha, &read, image)))
        .unwrap_or_else(|_| refusal("out_of_range", "the probe failed on the file".into()))
}
