use deep_canvas_physics::backend::{rotate, Backend, Query};
use deep_canvas_physics::built::geom::{
    add, closest_on_triangle, length, ray_triangle, scaled, sub, V3,
};
use deep_canvas_physics::built::{self, Made};
use deep_canvas_physics::doc::{Pose, Rot, Shape};
use serde_json::{json, Map, Value};

use super::{refused, Run};
use crate::shapes::{self, Resolved};

const REPORTED: usize = 32;
const BESIDE: f64 = 1e-6;

fn world_of(call: &Value) -> Option<(&Value, &Value)> {
    let scene = call.get("scene")?;
    Some((
        scene,
        scene.get("worlds")?.get(call.get("world")?.as_str()?)?,
    ))
}

fn quat(rot: &Rot) -> [f64; 4] {
    let q = crate::rotation(rot);
    [q.x, q.y, q.z, q.w].map(f64::from)
}

fn placed(p: &Pose, v: V3) -> V3 {
    add(p.pos, rotate(quat(&p.rot), v))
}

fn beside(tris: &[[V3; 3]], dir: V3, middle: f64, [xs, zs]: [&[f64]; 2]) -> Vec<Vec<usize>> {
    let mut near = vec![Vec::new(); xs.len() * zs.len()];
    for (t, tri) in tris.iter().enumerate() {
        let shade = tri.map(|v| sub(v, scaled(dir, (v[1] - middle) / dir[1])));
        let spans = |k: usize, at: f64| {
            let [a, b, c] = shade.map(|q| q[k]);
            a.min(b).min(c) - BESIDE <= at && at <= a.max(b).max(c) + BESIDE
        };
        for j in (0..zs.len()).filter(|&j| spans(2, zs[j])) {
            for i in (0..xs.len()).filter(|&i| spans(0, xs[i])) {
                near[j * xs.len() + i].push(t);
            }
        }
    }
    near
}

fn hit_of<'a>(tris: impl Iterator<Item = &'a [V3; 3]>, from: V3, dir: V3) -> Option<f64> {
    tris.filter_map(|t| ray_triangle(from, dir, t[0], t[1], t[2]))
        .min_by(f64::total_cmp)
}

fn gap_to(tris: &[[V3; 3]], p: V3) -> f64 {
    tris.iter()
        .map(|t| length(sub(p, closest_on_triangle(p, t[0], t[1], t[2]))))
        .fold(f64::INFINITY, f64::min)
}

struct Grid {
    name: &'static str,
    dir: V3,
}

fn grids() -> [Grid; 5] {
    let (s, c) = (0.5, 0.75f64.sqrt());
    [
        Grid {
            name: "down",
            dir: [0.0, -1.0, 0.0],
        },
        Grid {
            name: "slant_x+",
            dir: [s, -c, 0.0],
        },
        Grid {
            name: "slant_x-",
            dir: [-s, -c, 0.0],
        },
        Grid {
            name: "slant_z+",
            dir: [0.0, -c, s],
        },
        Grid {
            name: "slant_z-",
            dir: [0.0, -c, -s],
        },
    ]
}

impl Run {
    pub(super) fn shaped(&self, call: &Value) -> Option<Value> {
        match call.get("call")?.as_str()? {
            "agree" => self.agree(call),
            "active_edges" => self.active_edges(call),
            _ => self.built_shapes(call),
        }
    }

    fn built_shapes(&self, call: &Value) -> Option<Value> {
        let (scene, doc) = world_of(call)?;
        let (world, _) = match self.subject(call)? {
            Ok(x) => x,
            Err(e) => return Some(e),
        };
        let resolved = match shapes::resolve(Some(scene), doc, shapes::planted_lod()) {
            Ok(r) => r,
            Err(e) => return Some(refused(&e)),
        };
        let listed: Map<String, Value> = resolved
            .iter()
            .map(|r| (r.id.clone(), shapes::reply(r)))
            .collect();
        Some(json!({"ok": true, "world": world, "shapes": listed}))
    }

    fn active_edges(&self, call: &Value) -> Option<Value> {
        let (doc, _) = match self.subject(call)? {
            Ok(x) => x,
            Err(e) => return Some(e),
        };
        let w = match super::laws::check(&doc, self) {
            Ok(w) => w,
            Err(e) => return Some(refused(&e)),
        };
        let reported = w.edges.iter().filter_map(|(id, rule)| {
            let s = crate::shared(&w.shapes, &w.shapes[id])?;
            let field = matches!(
                w.shapes[id],
                deep_canvas_physics::doc::Shape::Heightfield { .. }
            );
            Some((id.clone(), crate::active_edges::report(&s, rule, field)))
        });
        Some(json!({"ok": true, "shapes": reported.collect::<Map<String, Value>>()}))
    }

    pub(super) fn thread_failures(&self, call: &Value) -> Vec<Value> {
        let Some((scene, doc)) = world_of(call) else {
            return Vec::new();
        };
        let bytes = |n: usize| {
            shapes::with_threads(n, || {
                shapes::resolve(Some(scene), doc, shapes::planted_lod())
            })
            .map(|all| {
                all.into_iter()
                    .filter_map(|r| match r.made {
                        Made::Hulls(h) => Some((r.id, h)),
                        _ => None,
                    })
                    .collect::<Vec<_>>()
            })
        };
        let (Ok(one), Ok(eight)) = (bytes(1), bytes(8)) else {
            return Vec::new();
        };
        one.iter()
            .zip(&eight)
            .filter(|(a, b)| a != b)
            .map(|((id, _), _)| json!({"run": "threads", "shape": id, "threads": [1, 8], "what": format!("shape {id}'s decomposition differs at 1 and at 8 worker threads")}))
            .collect()
    }

    fn agree(&self, call: &Value) -> Option<Value> {
        let (scene, doc) = world_of(call)?;
        let names: Vec<&str> = call
            .get("shapes")?
            .as_array()?
            .iter()
            .map(Value::as_str)
            .collect::<Option<_>>()?;
        let n = call
            .get("grid")
            .map_or(Some(64), Value::as_u64)
            .filter(|n| (1..=1024).contains(n))? as usize;
        let tolerance = call
            .get("tolerance")
            .map_or(Some(0.001), Value::as_f64)
            .filter(|t| *t >= 0.0)?;
        let (world, _) = match self.subject(call)? {
            Ok(x) => x,
            Err(e) => return Some(e),
        };
        let (w, b) = match self.build(&world) {
            Ok(x) => x,
            Err(e) => return Some(e),
        };
        let resolved = |lod| shapes::resolve(Some(scene), doc, lod);
        let coarse = shapes::planted_lod().then(|| resolved(true)).transpose();
        let (drawn, coarse) = match (resolved(false), coarse) {
            (Ok(drawn), Ok(coarse)) => (drawn, coarse),
            (Err(e), _) | (_, Err(e)) => return Some(refused(&e)),
        };
        let made = coarse.as_ref().unwrap_or(&drawn);
        let mut failures = Vec::new();
        let mut rays = 0usize;
        let mut failing = 0usize;
        let mut largest: Option<(f64, Value)> = None;
        for name in names {
            let found = |all: &[Resolved]| all.iter().position(|r| r.id == name);
            let (Some(m), Some(d)) = (found(made), found(&drawn)) else {
                failures.push(json!({"shape": name, "ray": null, "gap": null, "what": format!("shape {name} is no shape built from a source in this world")}));
                continue;
            };
            let (m, d) = (&made[m], &drawn[d]);
            let uses: Vec<(&String, &Pose)> = w
                .bodies
                .iter()
                .flat_map(|(id, body)| {
                    body.shapes
                        .iter()
                        .filter(|u| u.shape == name)
                        .map(move |_| (id, &body.pose))
                })
                .collect();
            let Some((_, at)) = uses.first() else {
                failures.push(json!({"shape": name, "ray": null, "gap": null, "what": format!("no body uses shape {name}")}));
                continue;
            };
            let bodies: Vec<&String> = uses.iter().map(|(id, _)| *id).collect();
            let tris: Vec<[V3; 3]> = d.drawn.iter().map(|t| t.map(|v| placed(at, v))).collect();
            let inset = match shapes::planted() == Some("inset_declared_zero") {
                true => 0.0,
                false => m.inset,
            };
            let late = inset + tolerance;
            let far = inset * 3f64.sqrt() + tolerance;
            let early = match m.made {
                Made::Convex { .. } | Made::Hulls(_) => {
                    built::distance(&m.made, &m.drawn) + tolerance
                }
                Made::Mesh { .. } | Made::Fits(_) => tolerance,
            };
            let (lo, hi) = tris.iter().flatten().fold(
                ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]),
                |(lo, hi), v| {
                    (
                        [0, 1, 2].map(|k| lo[k].min(v[k])),
                        [0, 1, 2].map(|k| hi[k].max(v[k])),
                    )
                },
            );
            let reach = length(sub(hi, lo)) + 1.0;
            let middle = 0.5 * (lo[1] + hi[1]);
            let across = |k: usize| -> Vec<f64> {
                let line = |i: usize| lo[k] + (hi[k] - lo[k]) * (i as f64 + 0.5) / n as f64;
                (0..n).map(line).collect()
            };
            let (xs, zs) = (across(0), across(2));
            let ours = |q: &Query| {
                b.query(q, u32::MAX)
                    .into_iter()
                    .find(|h| bodies.contains(&&h.shape.body))
            };
            let within = |p: V3, r: f64| {
                ours(&Query::Overlap {
                    shape: Shape::Sphere {
                        radius: r.max(1e-6),
                    },
                    at: Pose {
                        pos: p,
                        rot: Rot::Quat([0.0, 0.0, 0.0, 1.0]),
                    },
                })
                .is_some()
            };
            let shape_gap = |p: V3| {
                let (mut a, mut z) = (0.0, reach);
                for _ in 0..24 {
                    let mid = 0.5 * (a + z);
                    if within(p, mid) {
                        z = mid;
                    } else {
                        a = mid;
                    }
                }
                z
            };
            for g in grids() {
                let near = beside(&tris, g.dir, middle, [&xs, &zs]);
                for k in 0..n * n {
                    let (x, z) = (xs[k % n], zs[k / n]);
                    let from = match g.name {
                        "down" => [x, hi[1] + 1.0, z],
                        _ => sub([x, middle, z], scaled(g.dir, reach)),
                    };
                    let max = 2.0 * reach + (hi[1] - lo[1]);
                    rays += 1;
                    let drawn_hit = hit_of(near[k].iter().map(|t| &tris[*t]), from, g.dir);
                    let shape_hit = ours(&Query::Ray {
                        from,
                        dir: g.dir,
                        max,
                    })
                    .map(|h| h.distance);
                    let at = |t: f64| add(from, scaled(g.dir, t));
                    let gap = match (drawn_hit, shape_hit) {
                        (None, None) => None,
                        (drawn, Some(s)) => {
                            let inside = drawn.is_some_and(|t| s > t);
                            let close = drawn.is_some_and(|t| (s - t).abs() <= tolerance);
                            let off = match close {
                                true => 0.0,
                                false => gap_to(&tris, at(s)),
                            };
                            match (off > if inside { late } else { early }, drawn) {
                                (true, _) => {
                                    Some((off, if inside { "inside" } else { "outside" }, at(s)))
                                }
                                (false, Some(t)) if s > t + tolerance => {
                                    let p = at(t);
                                    (!within(p, far)).then(|| (shape_gap(p), "missing", p))
                                }
                                _ => None,
                            }
                        }
                        (Some(t), None) => {
                            let p = at(t);
                            (!within(p, far)).then(|| (shape_gap(p), "missing", p))
                        }
                    };
                    let Some((gap, side, at)) = gap else {
                        continue;
                    };
                    failing += 1;
                    if largest.as_ref().is_none_or(|(most, _)| gap > *most) {
                        let worst = json!({"shape": name, "gap": gap, "at": at, "side": side});
                        largest = Some((gap, worst));
                    }
                    if failures.len() < REPORTED * names_len(call) {
                        failures.push(json!({"shape": name, "ray": {"grid": g.name, "index": k, "from": from, "dir": g.dir},
                                             "gap": gap, "side": side, "drawn": drawn_hit, "collided": shape_hit}));
                    }
                }
            }
        }
        let verdict = if failures.is_empty() { "PASS" } else { "FAIL" };
        let mut reply = json!({"ok": true, "kind": "physics.agree", "verdict": verdict, "failures": failures,
                    "result": {"rays": rays, "failing": failing, "tolerance": tolerance}});
        if let Some((_, worst)) = largest {
            reply["largest"] = worst;
        }
        Some(reply)
    }
}

fn names_len(call: &Value) -> usize {
    call.get("shapes")
        .and_then(Value::as_array)
        .map_or(1, Vec::len)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_ray_meets_the_same_triangle_among_those_beside_it_as_among_all() {
        let mut seed = 1u32;
        let mut next = || {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            f64::from(seed >> 20) / 2048.0 - 1.0
        };
        let mut corner = || [next(), next(), next()];
        let tris: Vec<[V3; 3]> = (0..200)
            .map(|_| {
                let at = corner();
                [corner(), corner(), corner()].map(|by| add(at, scaled(by, 0.25)))
            })
            .collect();
        let lines: Vec<f64> = (0..16).map(|i| f64::from(i) / 8.0 - 1.0).collect();
        for g in grids() {
            let near = beside(&tris, g.dir, 0.0, [&lines, &lines]);
            for (k, few) in near.iter().enumerate() {
                let at = [lines[k % 16], 0.0, lines[k / 16]];
                let from = sub(at, scaled(g.dir, 4.0));
                let found = hit_of(few.iter().map(|t| &tris[*t]), from, g.dir);
                assert_eq!(found, hit_of(tris.iter(), from, g.dir), "{} {k}", g.name);
            }
        }
    }
}
