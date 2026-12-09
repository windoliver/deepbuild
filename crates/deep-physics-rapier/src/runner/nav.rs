use std::time::Instant;

use base64::Engine;
#[cfg(not(target_arch = "wasm32"))]
use deep_canvas::canon::sha256_hex;
use deep_canvas_physics::backend::{Backend, Query, Targets};
use deep_canvas_physics::doc::{BodyKind, Pose, Rot, Shape, World};
use deep_canvas_physics::nav;
use serde_json::{json, Value};

use super::{dims, Run};

#[cfg(not(target_arch = "wasm32"))]
fn mm(v: f64) -> i32 {
    (v.signum() * (v.abs() * 1000.0 + 0.5).floor()) as i32
}

#[cfg(target_arch = "wasm32")]
fn plate_source(_: &Value) -> Result<String, String> {
    Err("the wasm32 runner doesn't link the scene module that builds a terrain plate; #2466 brings it".to_string())
}

#[cfg(not(target_arch = "wasm32"))]
fn plate_source(plate: &Value) -> Result<String, String> {
    let params = plate.get("params").unwrap_or(&Value::Null);
    let t = deep_canvas_scene3d::terrain::build(params, false)
        .map_err(|at| format!("the plate is no terrain plate@1 nav.reach reads: {at}"))?;
    let mut out = Vec::with_capacity(16 + 4 * t.h.len());
    out.extend_from_slice(&(t.cols as u32).to_le_bytes());
    out.extend_from_slice(&(t.rows as u32).to_le_bytes());
    out.extend_from_slice(&(t.size[0] as f32).to_le_bytes());
    out.extend_from_slice(&(t.size[1] as f32).to_le_bytes());
    for h in &t.h {
        out.extend_from_slice(&mm(*h).to_le_bytes());
    }
    Ok(sha256_hex(&out))
}

impl Run {
    fn reach_world(&self, call: &Value, w: &Value) -> Result<Value, Value> {
        match call.get("scene") {
            None => Ok(w.clone()),
            Some(_) => self.subject(call).ok_or_else(|| json!({"ok": false, "code": "bad_reach", "path": "world", "what": "the scene lists no world of that ID"}))?.map(|(doc, _)| doc),
        }
    }

    pub(super) fn reach(&self, call: &Value) -> Option<Value> {
        let began = Instant::now();
        let refuse = |path: &str, what: String| json!({"ok": false, "code": "bad_reach", "path": path, "what": what});
        let built = match call.get("world") {
            Some(w) => match self
                .reach_world(call, w)
                .and_then(|w| self.build(&w))
                .and_then(dims::solid("nav.reach"))
            {
                Ok(built) => Some(built),
                Err(e) => return Some(e),
            },
            None => None,
        };
        let plate = call.get("plate").filter(|_| built.is_none());
        if built.is_none() && plate.is_none() {
            return Some(refuse(
                "world",
                "nav.reach takes a world or a terrain plate".to_string(),
            ));
        }
        let Some(text) = call.get("graph").and_then(Value::as_str) else {
            let what = "the call gives no graph: nav.reach reads a baked graph and never bakes one";
            return Some(
                json!({"ok": true, "kind": "nav.reach", "verdict": "BLOCKED", "failures": [], "inconclusive": [], "result": {"pairs": [], "crossings": []}, "what": what}),
            );
        };
        let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(text) else {
            return Some(refuse(
                "graph",
                "the graph isn't base64 of a nav.graph asset's bytes".to_string(),
            ));
        };
        let mut graph = match nav::graph(&bytes) {
            Ok(graph) => graph,
            Err(what) => return Some(refuse("graph", what)),
        };
        if self.drops_both_ways {
            let back: Vec<nav::Link> = graph
                .links
                .iter()
                .filter(|l| nav::KINDS[l.kind] == "drop")
                .map(|l| nav::Link {
                    a: l.b,
                    b: l.a,
                    kind: l.kind,
                    cost: l.cost,
                    presses: l.presses,
                })
                .collect();
            graph.links.extend(back);
        }
        let level = match (call.get("level"), &built) {
            (None, _) => None,
            (Some(_), None) => {
                return Some(refuse(
                    "level",
                    "level reads a world's static shapes, and the call names a terrain plate"
                        .to_string(),
                ))
            }
            (Some(l), Some((world, _))) => {
                let asset = l
                    .get("asset")
                    .and_then(Value::as_str)
                    .and_then(|t| base64::engine::general_purpose::STANDARD.decode(t).ok());
                let (Some(asset), Some(logic)) = (asset, l.get("logic").and_then(Value::as_str))
                else {
                    return Some(refuse(
                        "level",
                        "level is no {asset: base64 of a static.shapes@1 asset, logic: logic item ID}"
                            .to_string(),
                    ));
                };
                let now = nav::level_source(world, graph.cell);
                match nav::level_named(&asset, logic, call.get("piece"), &now) {
                    Ok(failure) => failure,
                    Err(reply) => return Some(reply),
                }
            }
        };
        if graph.version == 1 {
            let now = match (&built, plate) {
                (Some((world, _)), _) => Ok(nav::level_source(world, graph.cell)),
                (None, Some(p)) => plate_source(p),
                (None, None) => unreachable!("a world or a plate was checked above"),
            };
            let now = match now {
                Ok(now) => now,
                Err(what) => return Some(refuse("plate", what)),
            };
            let then = nav::graph_source(&graph);
            if now != then {
                let what = format!("the graph is stale: its source is {then}, and the {} it is checked against hashes to {now} now; bake the graph again", if plate.is_some() { "plate" } else { "world's static shapes" });
                return Some(
                    json!({"ok": false, "code": "nav.stale", "path": "graph", "graph_source": then, "source": now, "what": what}),
                );
            }
        }
        let mut built = built;
        if let Some((_, rapier)) = built.as_mut() {
            let _ = rapier.step(&[], &Targets::default());
        }
        let world = built.as_ref().map(|(w, _)| w);
        let swept = |a: nav::V3, b: nav::V3| sweep(built.as_ref()?, &graph, a, b);
        let mut reply =
            nav::judge(world, &graph, call, &swept).unwrap_or_else(|what| refuse("", what));
        if let (Some(failure), Some(failures)) = (level, reply["failures"].as_array_mut()) {
            failures.push(failure);
            reply["verdict"] = json!("FAIL");
        }
        reply["ms"] = json!(began.elapsed().as_secs_f64() * 1000.0);
        Some(reply)
    }
}

fn sweep(
    (world, rapier): &(World, crate::Rapier),
    g: &nav::Graph,
    a: nav::V3,
    b: nav::V3,
) -> Option<(nav::V3, String)> {
    let half_height = (g.height / 2.0 - g.radius).max(0.0);
    let centre = |p: nav::V3| Pose {
        pos: [p[0], p[1] + g.radius + half_height, p[2]],
        rot: Rot::Quat([0.0, 0.0, 0.0, 1.0]),
    };
    let query = Query::Sweep {
        shape: Shape::Capsule {
            half_height,
            radius: g.radius,
        },
        from: centre(a),
        to: centre(b),
    };
    rapier
        .query(&query, u32::MAX)
        .into_iter()
        .find(|h| {
            world
                .bodies
                .get(&h.shape.body)
                .is_some_and(|b| b.kind == BodyKind::Static)
        })
        .map(|h| (h.point, h.shape.body))
}
