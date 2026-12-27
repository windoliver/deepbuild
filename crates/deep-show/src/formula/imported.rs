use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use deep_canvas_scene3d::gltf::skinned::{self, Play, Skeleton, M34};
use serde_json::{json, Map, Value};

use crate::hub::Call;

#[derive(Debug)]
pub struct Imported {
    pub file: String,
    pub times: BTreeMap<String, Vec<f64>>,
}

pub fn call(c: &Map<String, Value>) -> Option<Call> {
    let seconds = |v: &Value| {
        v.as_array()?
            .iter()
            .map(Value::as_f64)
            .collect::<Option<Vec<f64>>>()
    };
    let times = match c.get("times") {
        Some(t) => t
            .as_object()?
            .iter()
            .map(|(clip, at)| Some((clip.clone(), seconds(at)?)))
            .collect::<Option<_>>()?,
        None => BTreeMap::new(),
    };
    Some(Call::Imported(Box::new(Imported {
        file: c.get("file")?.as_str()?.to_string(),
        times,
    })))
}

fn column_major(m: &M34) -> Value {
    json!((0..4)
        .flat_map(|c| [m[0][c], m[1][c], m[2][c], if c == 3 { 1.0 } else { 0.0 }])
        .collect::<Vec<_>>())
}

fn played(sk: &Skeleton, clip: usize, seconds: f64) -> Vec<M34> {
    sk.worlds(&[Play {
        clip,
        seconds,
        weight: 1.0,
        add: false,
        from: None,
        mask: None,
        mirror: None,
        lap: None,
        mix: false,
    }])
}

pub fn reply(asked: &Imported) -> Value {
    let path = Path::new(&asked.file);
    let refused = |code: &str, what: String| json!({"ok": false, "code": code, "what": what});
    let Ok(bytes) = std::fs::read(path) else {
        return refused("asset_missing", format!("{} can't be read", path.display()));
    };
    let beside = path.parent().unwrap_or(Path::new(""));
    let read = |key: &str| std::fs::read(beside.join(key.split_once('/')?.1)).ok();
    let sk = match skinned::skeleton(&bytes, "", &read) {
        Ok(sk) => sk,
        Err(r) => return refused(r.code, r.what),
    };
    let joints: BTreeSet<usize> = sk.skins.iter().flat_map(|s| s.joints.clone()).collect();
    let bind = sk.worlds(&[]);
    let mut clips = Map::new();
    for (name, times) in &asked.times {
        let Some(clip) = sk.clip_named(name) else {
            return refused("clip_missing", format!("the file has no animation {name}"));
        };
        let at: Vec<Vec<M34>> = times.iter().map(|t| played(&sk, clip, *t)).collect();
        let worlds: Map<String, Value> = joints
            .iter()
            .map(|j| {
                (
                    j.to_string(),
                    at.iter().map(|w| column_major(&w[*j])).collect(),
                )
            })
            .collect();
        clips.insert(name.clone(), json!({"worlds": worlds}));
    }
    json!({
        "ok": true,
        "nodes": sk.bones.iter().map(|b| json!({"node": b.node, "name": b.name, "parent": sk.parent[b.node]})).collect::<Vec<_>>(),
        "skins": sk.skins.iter().map(|s| json!({"joints": s.joints})).collect::<Vec<_>>(),
        "animations": sk.clips.iter().map(|c| json!({"name": c.name, "length": c.seconds})).collect::<Vec<_>>(),
        "bind": joints.iter().map(|j| (j.to_string(), column_major(&bind[*j]))).collect::<Map<_, _>>(),
        "clips": clips,
    })
}
