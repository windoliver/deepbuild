use std::collections::BTreeMap;
use std::io::Read;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::{Component, Path, PathBuf};

use deep_canvas_scene3d::{chunks, gltf};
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
        let job = json!({"op": "mesh.probe", "path": path, "sha256": sha, "store": call["store"]});
        match worker.ask(&job) {
            Ok(entry) => probes.push(entry),
            Err(e) => return refused("no_decoder", e),
        }
    }
    json!({"probes": probes, "worker": {"pid": worker.pid}})
}

fn in_store(store: &Path, sha: &str) -> Option<PathBuf> {
    let named = sha.len() == 64 && sha.bytes().all(|b| b.is_ascii_hexdigit());
    named.then(|| store.join(&sha[..2]).join(&sha[2..]))
}

pub(crate) fn stored(
    assets: &BTreeMap<String, PathBuf>,
    store: Option<&Path>,
    sha: &str,
) -> Option<Vec<u8>> {
    match assets.get(sha) {
        Some(path) => std::fs::read(path).ok(),
        None => std::fs::read(in_store(store?, sha)?).ok(),
    }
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
    if chunks::is_tree(&bytes) {
        let store = job.get("store").and_then(Value::as_str).map(Path::new);
        let payload = |sha: &str| bounded(&in_store(store?, sha)?);
        return catch_unwind(AssertUnwindSafe(|| chunks::probe(&bytes, sha, &payload)))
            .unwrap_or_else(|_| refusal("out_of_range", "the probe failed on the tree".into()));
    }
    let beside = path.parent().unwrap_or(Path::new(""));
    let read = |key: &str| -> Option<Vec<u8>> {
        let uri = unescaped(key.split_once('/')?.1)?;
        let uri = Path::new(&uri);
        if !uri
            .components()
            .all(|c| matches!(c, Component::Normal(_) | Component::CurDir))
        {
            return None;
        }
        bounded(&beside.join(uri)).filter(|b| b.len() <= gltf::MAX_BYTES)
    };
    catch_unwind(AssertUnwindSafe(|| gltf::probe(&bytes, sha, &read, image)))
        .unwrap_or_else(|_| refusal("out_of_range", "the probe failed on the file".into()))
}

fn unescaped(uri: &str) -> Option<String> {
    let bytes = uri.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = bytes.get(i + 1..i + 3)?;
            if !hex.iter().all(u8::is_ascii_hexdigit) {
                return None;
            }
            out.push(u8::from_str_radix(std::str::from_utf8(hex).ok()?, 16).ok()?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}
