use std::collections::BTreeMap;

use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas_scene3d::gltf::decoded::File;
use serde_json::{json, Value};

use super::plan::{pointer_escape, ClipAsk, MeshOut, Plan, Typed, FLOAT, IDENTITY_ROWS};
use super::trs;
use super::write::{Gltf, Role, View};

const KIND: &str = "mesh.sequence@1";
const NEAR: f64 = 1e-9;
const TOLERANCE: f64 = 1e-5;

pub(super) struct Sequence {
    item: String,
    node: usize,
    seconds: Vec<f64>,
    frames: Vec<Vec<[f64; 3]>>,
    written: Vec<usize>,
    linear: bool,
}

pub(super) struct Keyed {
    node: usize,
    times: Vec<f64>,
    weights: Vec<f64>,
    linear: bool,
}

pub(super) fn morphed(
    plan: &mut Plan,
    doc: &Value,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
    drops_odd_frames: bool,
) -> Result<Vec<Sequence>, String> {
    let mut out = Vec::new();
    for i in 0..plan.nodes.len() {
        let item = plan.nodes[i].item.clone();
        let at = format!("/items/{}", pointer_escape(&item));
        if doc.pointer(&format!("{at}/kind")).and_then(Value::as_str) != Some(KIND) {
            continue;
        }
        let (Some(mesh), [prim]) = (plan.nodes[i].mesh, plan.nodes[i].prims.as_slice()) else {
            continue;
        };
        let params = doc
            .pointer(&format!("{at}/params"))
            .cloned()
            .unwrap_or(Value::Null);
        let (rate, start, meshes) = deep_canvas_scene3d::fixtures::stored_frames(
            &params,
            &format!("items/{item}/params"),
            read,
        )
        .map_err(|r| {
            format!(
                "item {item}'s stored frames don't read: {} at {}",
                r.code, r.path
            )
        })?;
        let node = &plan.nodes[i];
        let baked = trs::times(
            &trs::with_residual(&IDENTITY_ROWS, &node.residual),
            &node.local,
        );
        let base = prim
            .attributes
            .get("POSITION")
            .map(|p| p.values.clone())
            .unwrap_or_default();
        let mut frames = Vec::with_capacity(meshes.len());
        for (k, m) in meshes.iter().enumerate() {
            if 3 * m.positions.len() != base.len() || m.indices != prim.indices {
                return Err(format!(
                    "item {item}'s stored frame {k} holds {} vertices and {} triangles where the drawn frame holds {} and {}: a sequence is written as morph targets only when every frame keeps its vertices and triangles",
                    m.positions.len(),
                    m.indices.len() / 3,
                    base.len() / 3,
                    prim.indices.len() / 3
                ));
            }
            frames.push(
                m.positions
                    .iter()
                    .map(|p| trs::point(&baked, *p))
                    .collect::<Vec<_>>(),
            );
        }
        let written: Vec<usize> = (0..frames.len())
            .filter(|k| !drops_odd_frames || k % 2 == 0)
            .collect();
        let mut prim = prim.clone();
        prim.targets = written
            .iter()
            .map(|&k| {
                let delta = frames[k]
                    .iter()
                    .zip(base.chunks(3))
                    .flat_map(|(p, b)| [p[0] - b[0], p[1] - b[1], p[2] - b[2]])
                    .collect();
                BTreeMap::from([("POSITION".to_string(), Typed::float(3, delta))])
            })
            .collect();
        prim.hashed
            .extend((0..written.len()).map(|j| format!("targets/{j}/POSITION")));
        let weights = Some(json!(vec![0.0; written.len()]));
        let shared = (plan.nodes.iter().enumerate()).any(|(j, n)| j != i && n.mesh == Some(mesh));
        let own = match shared {
            true => {
                plan.meshes.push(MeshOut {
                    name: plan.meshes[mesh].name.clone(),
                    item: item.clone(),
                    prims: vec![prim.clone()],
                    extras: None,
                    weights,
                });
                plan.meshes.len() - 1
            }
            false => {
                plan.meshes[mesh].prims = vec![prim.clone()];
                plan.meshes[mesh].weights = weights;
                mesh
            }
        };
        plan.nodes[i].mesh = Some(own);
        plan.nodes[i].prims = vec![prim];
        let first = start as f64 / FLICKS_PER_SECOND as f64;
        out.push(Sequence {
            item,
            node: i,
            seconds: (0..frames.len()).map(|k| first + k as f64 / rate).collect(),
            frames,
            written,
            linear: params.get("interpolate").and_then(Value::as_str) == Some("linear"),
        });
    }
    Ok(out)
}

fn mixed(times: &[f64], linear: bool, at: f64) -> Vec<f64> {
    let mut w = vec![0.0; times.len()];
    let j = times.iter().rposition(|t| *t <= at + NEAR).unwrap_or(0);
    match linear && j + 1 < times.len() && at > times[j] + NEAR {
        true => {
            let f = (at - times[j]) / (times[j + 1] - times[j]);
            w[j] = 1.0 - f;
            w[j + 1] = f;
        }
        false => w[j] = 1.0,
    }
    w
}

fn inside(ask: &ClipAsk, t: f64) -> bool {
    t >= ask.from - NEAR
        && match ask.looping {
            true => t < ask.to - NEAR,
            false => t <= ask.to + NEAR,
        }
}

pub(super) fn keyed(sequences: &[Sequence], ask: &ClipAsk) -> Vec<Keyed> {
    sequences
        .iter()
        .map(|s| {
            let times: Vec<f64> = s.written.iter().map(|&k| s.seconds[k]).collect();
            let mut at = vec![ask.from];
            at.extend(
                times
                    .iter()
                    .copied()
                    .filter(|t| *t > ask.from + NEAR && *t < ask.to - NEAR),
            );
            if !ask.looping {
                at.push(ask.to);
            }
            Keyed {
                node: s.node,
                times: at.iter().map(|t| t - ask.from).collect(),
                weights: at
                    .iter()
                    .flat_map(|t| mixed(&times, s.linear, *t))
                    .collect(),
                linear: s.linear,
            }
        })
        .collect()
}

fn scalars(g: &mut Gltf, values: &[f64], bounded: bool) -> usize {
    let accessors = g
        .json
        .entry("accessors")
        .or_insert_with(|| json!([]))
        .as_array_mut()
        .expect("accessors is an array");
    let accessor = accessors.len();
    let narrow: Vec<f32> = values.iter().map(|v| *v as f32).collect();
    let mut a = json!({"bufferView": g.views.len(), "componentType": FLOAT, "count": values.len(), "type": "SCALAR"});
    if bounded {
        a["min"] = json!([narrow.iter().copied().fold(f32::INFINITY, f32::min)]);
        a["max"] = json!([narrow.iter().copied().fold(f32::NEG_INFINITY, f32::max)]);
    }
    accessors.push(a);
    g.views.push(View {
        bytes: narrow.iter().flat_map(|v| v.to_le_bytes()).collect(),
        role: Role::Other,
        stride: 4,
        count: values.len(),
        mesh: None,
        accessor,
    });
    accessor
}

pub(super) fn animate(g: &mut Gltf, clip: &str, keyed: &[Keyed]) {
    let mut added = Vec::new();
    for k in keyed {
        let input = scalars(g, &k.times, true);
        let output = scalars(g, &k.weights, false);
        let interpolation = if k.linear { "LINEAR" } else { "STEP" };
        added.push((
            json!({"input": input, "output": output, "interpolation": interpolation}),
            k.node,
        ));
    }
    if added.is_empty() {
        return;
    }
    let list = g
        .json
        .entry("animations")
        .or_insert_with(|| json!([]))
        .as_array_mut()
        .expect("animations is an array");
    let at = match list.iter().position(|a| a["name"] == clip) {
        Some(at) => at,
        None => {
            list.push(json!({"name": clip, "samplers": [], "channels": []}));
            list.len() - 1
        }
    };
    let animation = &mut list[at];
    for (sampler, node) in added {
        let samplers = animation["samplers"]
            .as_array_mut()
            .expect("samplers is an array");
        samplers.push(sampler);
        let index = samplers.len() - 1;
        animation["channels"]
            .as_array_mut()
            .expect("channels is an array")
            .push(json!({"sampler": index, "target": {"node": node, "path": "weights"}}));
    }
}

fn sampled(input: &[f64], output: &[f64], linear: bool, at: f64) -> Vec<f64> {
    let width = output.len() / input.len().max(1);
    let row = |j: usize| &output[width * j..width * j + width];
    let j = input.iter().rposition(|t| *t <= at + NEAR).unwrap_or(0);
    if !linear || j + 1 >= input.len() || at <= input[j] + NEAR {
        return row(j).to_vec();
    }
    let f = (at - input[j]) / (input[j + 1] - input[j]);
    row(j)
        .iter()
        .zip(row(j + 1))
        .map(|(a, b)| a + (b - a) * f)
        .collect()
}

fn issue(s: &Sequence, clip: &str, what: String, extra: Value) -> Value {
    let mut v = json!({"check": "asset.roundtrip", "code": "roundtrip.sequence", "severity": "error",
        "ids": [s.item], "clip": clip, "what": what});
    if let (Some(o), Some(e)) = (v.as_object_mut(), extra.as_object()) {
        o.extend(e.clone());
    }
    v
}

fn replay(file: &File, s: &Sequence, ask: &ClipAsk) -> Result<Vec<(usize, f64)>, String> {
    let animation = (file.doc["animations"].as_array().into_iter().flatten())
        .find(|a| a["name"] == ask.name.as_str())
        .ok_or("the file holds no animation of that name")?;
    let channel = (animation["channels"].as_array().into_iter().flatten())
        .find(|c| c["target"]["node"] == s.node && c["target"]["path"] == "weights")
        .ok_or("the clip keys none of its weights")?;
    let sampler = &animation["samplers"][channel["sampler"].as_u64().unwrap_or(u64::MAX) as usize];
    let values = |k: &str| -> Result<Vec<f64>, String> {
        let a = sampler[k]
            .as_u64()
            .ok_or(format!("its sampler names no {k}"))?;
        file.accessor(a as usize)
            .map(|a| a.values)
            .map_err(|e| e.to_string())
    };
    let (input, output) = (values("input")?, values("output")?);
    let mesh = file.doc["nodes"][s.node]["mesh"]
        .as_u64()
        .ok_or("its node draws no mesh")?;
    let read = file
        .primitive(mesh as usize, 0)
        .map_err(|e| e.to_string())?;
    let base = read
        .attributes
        .get("POSITION")
        .ok_or("its mesh has no POSITION")?;
    let linear = sampler["interpolation"] == "LINEAR";
    let mut off = Vec::new();
    for (k, want) in s.frames.iter().enumerate() {
        let t = s.seconds[k];
        if !inside(ask, t) {
            continue;
        }
        let weights = sampled(&input, &output, linear, t - ask.from);
        let (mut worst, mut past): (f64, bool) = (0.0, false);
        for (v, w) in want.iter().enumerate() {
            let mut p = [0, 1, 2].map(|c| base.values.get(3 * v + c).copied().unwrap_or(f64::NAN));
            for (target, weight) in read.targets.iter().zip(&weights) {
                if let Some(d) = target.get("POSITION") {
                    for (c, x) in p.iter_mut().enumerate() {
                        *x += weight * d.values.get(3 * v + c).copied().unwrap_or(f64::NAN);
                    }
                }
            }
            let gap = (0..3).map(|c| (p[c] - w[c]).powi(2)).sum::<f64>().sqrt();
            let gap = if gap.is_nan() { f64::INFINITY } else { gap };
            let scale = w.iter().map(|x| x.abs()).fold(1.0, f64::max);
            worst = worst.max(gap);
            past |= gap > TOLERANCE * scale;
        }
        if past {
            off.push((k, worst));
        }
    }
    Ok(off)
}

pub(super) fn replayed(file: &File, sequences: &[Sequence], asks: &[ClipAsk]) -> Vec<Value> {
    let mut issues = Vec::new();
    for ask in asks {
        for s in sequences {
            let total = s.seconds.iter().filter(|t| inside(ask, **t)).count();
            match replay(file, s, ask) {
                Err(why) => issues.push(issue(
                    s,
                    &ask.name,
                    format!(
                        "item {}'s sequence doesn't replay in clip {}: {why}",
                        s.item, ask.name
                    ),
                    json!({}),
                )),
                Ok(off) => {
                    let Some(&(k, gap)) = off.first() else {
                        continue;
                    };
                    let t = s.seconds[k];
                    issues.push(issue(s, &ask.name, format!(
                        "item {}'s stored frame {k} (t = {t:.6} s) replays {:.3} mm from the frame in clip {}, and {} of its {total} frames in the clip are off",
                        s.item, gap * 1000.0, ask.name, off.len()),
                        json!({"frame": k, "t": t, "off": gap, "frames_off": off.len()})));
                }
            }
        }
    }
    issues
}

pub(super) fn over_cap(sequences: &[Sequence], profile: &str, row: &Value) -> Vec<Value> {
    if row["sequences"] != "morph_targets" {
        return Vec::new();
    }
    let Some(cap) = row["sequence_cap"].as_u64() else {
        return Vec::new();
    };
    sequences
        .iter()
        .filter(|s| s.written.len() as u64 > cap)
        .map(|s| json!({"item": s.item, "cap": cap, "what": format!(
            "item {} writes {} morph targets, over the {profile} profile's cap of {cap}", s.item, s.written.len())}))
        .collect()
}
