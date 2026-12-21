use std::collections::{BTreeMap, BTreeSet};

use deep_canvas_scene3d::gltf::decoded;
use serde_json::Value;

use super::plan::Plan;
use super::trs::{self, Rows};

#[derive(Clone)]
pub(super) struct Ask {
    pub name: String,
    pub asset: String,
    pub animation: String,
    pub looping: bool,
    pub in_place: bool,
}

pub(super) struct Channel {
    pub node: usize,
    pub path: String,
    pub interpolation: String,
    pub input: Vec<f64>,
    pub output: Vec<f64>,
    pub width: usize,
}

pub(super) struct Passed {
    pub name: String,
    pub channels: Vec<Channel>,
}

pub(super) struct Placed {
    pub sha: String,
    pub nodes: BTreeMap<usize, (usize, Option<Rows>)>,
}

fn parents(doc: &Value) -> BTreeMap<usize, usize> {
    let mut out = BTreeMap::new();
    for (p, n) in doc["nodes"].as_array().into_iter().flatten().enumerate() {
        for c in n["children"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_u64)
        {
            out.insert(c as usize, p);
        }
    }
    out
}

fn qmul(a: [f64; 4], b: [f64; 4]) -> [f64; 4] {
    let ([ax, ay, az, aw], [bx, by, bz, bw]) = (a, b);
    [
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    ]
}

fn held_in_place(values: &mut [f64], cubic: bool) {
    let first = if cubic { 1 } else { 0 };
    let (x, z) = (values[first * 3], values[first * 3 + 2]);
    for (r, v) in values.chunks_mut(3).enumerate() {
        let value = !cubic || r % 3 == 1;
        (v[0], v[2]) = if value { (x, z) } else { (0.0, 0.0) };
    }
}

fn placed_by(pre: &Rows, path: &str, values: &mut [f64], cubic: bool) {
    let (whole, _) = trs::decompose(pre);
    let linear = |v: [f64; 3]| {
        let p = trs::point(pre, v);
        let o = trs::point(pre, [0.0; 3]);
        [p[0] - o[0], p[1] - o[1], p[2] - o[2]]
    };
    match path {
        "translation" => {
            for (r, v) in values.chunks_mut(3).enumerate() {
                let p = [v[0], v[1], v[2]];
                let out = if !cubic || r % 3 == 1 {
                    trs::point(pre, p)
                } else {
                    linear(p)
                };
                v.copy_from_slice(&out);
            }
        }
        "rotation" => {
            for v in values.chunks_mut(4) {
                v.copy_from_slice(&qmul(whole.r, [v[0], v[1], v[2], v[3]]));
            }
        }
        "scale" => {
            for v in values.chunks_mut(3) {
                for (a, s) in v.iter_mut().zip(whole.s) {
                    *a *= s;
                }
            }
        }
        _ => {}
    }
}

pub(super) fn clip(plan: &Plan, doc: &Value, ask: &Ask) -> Result<Passed, String> {
    let sha = doc
        .pointer(&format!("/assets/{}/sha256", ask.asset))
        .and_then(Value::as_str)
        .ok_or_else(|| {
            format!(
                "gltf.clips.{}.from_asset names asset {}, which the document's assets don't list",
                ask.name, ask.asset
            )
        })?;
    let bytes = plan.assets.get(sha).ok_or_else(|| {
        format!(
            "gltf.clips.{}: no item in the file draws asset {}",
            ask.name, ask.asset
        )
    })?;
    let file = decoded::open(bytes).map_err(|e| e.to_string())?;
    let anim = file
        .doc
        .get("animations")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .find(|a| a["name"] == ask.animation.as_str())
        .ok_or_else(|| {
            format!(
                "gltf.clips.{}: asset {} has no animation {}",
                ask.name, ask.asset, ask.animation
            )
        })?;
    let channels = anim["channels"].as_array().cloned().unwrap_or_default();
    let targets: BTreeSet<usize> = channels
        .iter()
        .filter_map(|c| c.pointer("/target/node")?.as_u64())
        .map(|n| n as usize)
        .collect();
    let up = parents(&file.doc);
    let is_root = |mut n: usize| {
        while let Some(&p) = up.get(&n) {
            if targets.contains(&p) {
                return false;
            }
            n = p;
        }
        true
    };
    let mut out = Vec::new();
    for placed in plan.passed_nodes.iter().filter(|p| p.sha == sha) {
        for c in &channels {
            let (Some(node), Some(path), Some(s)) = (
                c.pointer("/target/node").and_then(Value::as_u64),
                c.pointer("/target/path").and_then(Value::as_str),
                c.get("sampler").and_then(Value::as_u64),
            ) else {
                continue;
            };
            let Some((to, pre)) = placed.nodes.get(&(node as usize)) else {
                continue;
            };
            let sampler = &anim["samplers"][s as usize];
            let interpolation = sampler["interpolation"]
                .as_str()
                .unwrap_or("LINEAR")
                .to_string();
            let cubic = interpolation == "CUBICSPLINE";
            let accessor = |k: &str| -> Result<decoded::Attribute, String> {
                let i = sampler[k]
                    .as_u64()
                    .ok_or_else(|| format!("animation {} sampler {s}'s {k}", ask.animation))?;
                file.accessor(i as usize).map_err(|e| e.to_string())
            };
            let input = accessor("input")?.values;
            let output = accessor("output")?;
            let mut values = output.values;
            if ask.in_place && path == "translation" && is_root(node as usize) {
                held_in_place(&mut values, cubic);
            }
            if let Some(pre) = pre {
                placed_by(pre, path, &mut values, cubic);
            }
            out.push(Channel {
                node: *to,
                path: path.to_string(),
                interpolation,
                input,
                output: values,
                width: output.width,
            });
        }
    }
    Ok(Passed {
        name: ask.name.clone(),
        channels: out,
    })
}
