use deep_canvas_physics::doc::{BodyKind, World};
use rapier3d::parry::shape::{Shape as Solid, TypedShape};
use rapier3d::prelude::*;
use serde_json::{json, Value};

use super::{joined, planted, Seam};
use crate::{pose, shared};

pub const SEAM: &str = "physics.seam";

const PLANE_GAP: f64 = 0.001;
const LEAST_EDGE: f64 = 0.01;
const MICRON: f64 = 1e-6;

type P = [f64; 3];

struct Face {
    corners: [P; 3],
    normal: P,
    low: P,
    high: P,
}

struct Use {
    body: String,
    index: usize,
    group: (String, usize),
    faces: Vec<Face>,
    low: P,
    high: P,
}

fn sub(a: P, b: P) -> P {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn dot(a: P, b: P) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn cross(a: P, b: P) -> P {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn length(a: P) -> f64 {
    deep_canvas::ops::sqrt(dot(a, a))
}

fn scaled(a: P, k: f64) -> P {
    [a[0] * k, a[1] * k, a[2] * k]
}

fn added(a: P, b: P) -> P {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

fn micron(a: P) -> P {
    a.map(|x| (x / MICRON).round() * MICRON + 0.0)
}

fn face(corners: [Vector; 3]) -> Option<Face> {
    let corners = corners.map(|v| [v.x, v.y, v.z].map(f64::from));
    let n = cross(sub(corners[1], corners[0]), sub(corners[2], corners[0]));
    let size = length(n);
    if size == 0.0 {
        return None;
    }
    let low = [0, 1, 2].map(|k| corners.iter().map(|c| c[k]).fold(f64::MAX, f64::min));
    let high = [0, 1, 2].map(|k| corners.iter().map(|c| c[k]).fold(f64::MIN, f64::max));
    Some(Face {
        corners,
        normal: scaled(n, 1.0 / size),
        low,
        high,
    })
}

fn triangles(shape: &dyn Solid, at: &Pose, out: &mut Vec<[Vector; 3]>) {
    let (points, indices) = match shape.as_typed_shape() {
        TypedShape::Cuboid(c) => c.to_trimesh(),
        TypedShape::ConvexPolyhedron(c) => c.to_trimesh(),
        TypedShape::TriMesh(m) => (m.vertices().to_vec(), m.indices().to_vec()),
        TypedShape::HeightField(f) => {
            for t in f.triangles() {
                out.push([t.a, t.b, t.c].map(|p| at.transform_point(p)));
            }
            return;
        }
        TypedShape::Compound(k) => {
            for (p, s) in k.shapes() {
                triangles(s.as_ref(), &(*at * *p), out);
            }
            return;
        }
        _ => return,
    };
    for i in indices {
        out.push(i.map(|k| at.transform_point(points[k as usize])));
    }
}

fn uses(w: &World) -> Vec<Use> {
    let mut out = Vec::new();
    for (id, b) in w.bodies.iter().filter(|(_, b)| b.kind == BodyKind::Static) {
        for (g, group) in joined(w, b).into_iter().enumerate() {
            for i in group {
                let u = &b.shapes[i];
                let Some(s) = w.shapes.get(&u.shape).and_then(|s| shared(&w.shapes, s)) else {
                    continue;
                };
                let mut tris = Vec::new();
                triangles(s.as_ref(), &(pose(&b.pose) * pose(&u.offset)), &mut tris);
                let faces: Vec<Face> = tris.into_iter().filter_map(face).collect();
                let Some(first) = faces.first() else { continue };
                let (mut low, mut high) = (first.low, first.high);
                for f in &faces {
                    low = [0, 1, 2].map(|k| low[k].min(f.low[k]));
                    high = [0, 1, 2].map(|k| high[k].max(f.high[k]));
                }
                let group = (id.clone(), g);
                out.push(Use {
                    body: id.clone(),
                    index: i,
                    group,
                    faces,
                    low,
                    high,
                });
            }
        }
    }
    out
}

fn near(low: P, high: P, other_low: P, other_high: P) -> bool {
    (0..3).all(|k| low[k] <= other_high[k] + PLANE_GAP && other_low[k] <= high[k] + PLANE_GAP)
}

fn shared_edge(a: &Face, b: &Face) -> Option<(P, P)> {
    let level = deep_canvas::ops::cos(0.5f64.to_radians());
    if dot(a.normal, b.normal) < level || !near(a.low, a.high, b.low, b.high) {
        return None;
    }
    let off = |p: P| dot(sub(p, a.corners[0]), a.normal).abs();
    if b.corners.iter().any(|p| off(*p) > PLANE_GAP) {
        return None;
    }
    let mut best: Option<(P, P)> = None;
    for i in 0..3 {
        let (p, q) = (a.corners[i], a.corners[(i + 1) % 3]);
        let along = sub(q, p);
        let span = length(along);
        let d = scaled(along, 1.0 / span);
        let line = |x: P| length(cross(sub(x, p), d));
        for j in 0..3 {
            let (r, s) = (b.corners[j], b.corners[(j + 1) % 3]);
            if line(r) > PLANE_GAP || line(s) > PLANE_GAP {
                continue;
            }
            let (tr, ts) = (dot(sub(r, p), d), dot(sub(s, p), d));
            let (from, to) = (tr.min(ts).max(0.0), tr.max(ts).min(span));
            let longer = best.is_none_or(|(x, y)| to - from > length(sub(y, x)));
            if to - from > LEAST_EDGE && longer {
                best = Some((added(p, scaled(d, from)), added(p, scaled(d, to))));
            }
        }
    }
    best
}

fn seam(a: &Use, b: &Use, up: P) -> Option<(P, P)> {
    let mut best: Option<(f64, f64, P, P)> = None;
    for fa in a.faces.iter().filter(|f| dot(f.normal, up) > 0.0) {
        for fb in b
            .faces
            .iter()
            .filter(|f| near(fa.low, fa.high, f.low, f.high))
        {
            let Some((p, q)) = shared_edge(fa, fb) else {
                continue;
            };
            let key = (dot(fa.normal, up), length(sub(q, p)));
            if best.is_none_or(|(u, l, ..)| (key.0, key.1) > (u, l)) {
                best = Some((key.0, key.1, p, q));
            }
        }
    }
    best.map(|(_, _, p, q)| {
        let (p, q) = (micron(p), micron(q));
        if p <= q {
            (p, q)
        } else {
            (q, p)
        }
    })
}

pub fn issues(w: &World) -> Vec<Value> {
    let all = uses(w);
    let g = w.gravity;
    let fall = length(g);
    let up = if fall > 0.0 {
        scaled(g, -1.0 / fall)
    } else {
        [0.0, 1.0, 0.0]
    };
    let one_body = planted() == Seam::OneBody;
    let mut out = Vec::new();
    for (k, a) in all.iter().enumerate() {
        for b in &all[k + 1..] {
            let apart = a.group != b.group && (!one_body || a.body == b.body);
            if !apart || !near(a.low, a.high, b.low, b.high) {
                continue;
            }
            let Some((p, q)) = seam(a, b, up) else {
                continue;
            };
            let mut ids = vec![a.body.clone(), b.body.clone()];
            ids.dedup();
            let (sa, sb) = (
                format!("{}/shapes/{}", a.body, a.index),
                format!("{}/shapes/{}", b.body, b.index),
            );
            out.push(json!({"check": SEAM, "code": SEAM, "severity": "warning", "ids": ids,
                "path": format!("bodies/{sa}"), "t": Value::Null,
                "uses": [{"body": a.body, "index": a.index}, {"body": b.body, "index": b.index}],
                "edge": [p, q],
                "what": format!("static shape uses {sa} and {sb} lie in one plane and share an edge from {p:?} to {q:?}, but the backend can't join them into one surface, so a body sliding across that edge can catch on it"),
                "fix": format!("Put {sa} and {sb} on one static body with one contact material, one set of collision groups and one sensor flag.")}));
        }
    }
    out
}
