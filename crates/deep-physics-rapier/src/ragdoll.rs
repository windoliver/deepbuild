use std::collections::BTreeMap;
use std::sync::{Arc, OnceLock};

use base64::Engine;
use deep_canvas::ops;
use deep_canvas_motion::program::Program;
use deep_canvas_physics::backend::{Canonical, Input, Targets};
use deep_canvas_physics::doc::Refusal;
use deep_canvas_scene3d::gltf::skinned::{rotation_of, Local, Skeleton, M34};
use deep_canvas_scene3d::scene::{matmul, placed_at, program_any};
use deep_canvas_scene3d::skinning;
use rapier3d::math::{Pose, Rotation, Vector};
use rapier3d::prelude::{JointAxis, RigidBodyHandle};
use serde_json::{json, Map, Value};

use crate::knock::Motion;
use crate::Rapier;

pub const PLANTED: [&str; 6] = [
    "ragdoll_default_limit",
    "ragdoll_start_bind",
    "ragdoll_start_still",
    "ragdoll_hz_as_rad",
    "ragdoll_collide_connected",
    "ragdoll_neck_untwisted",
];

static PLANTED_NOW: OnceLock<&'static str> = OnceLock::new();

pub fn plant(name: &str) -> bool {
    let Some(p) = PLANTED.iter().find(|p| **p == name) else {
        return false;
    };
    let _ = PLANTED_NOW.set(p);
    true
}

fn planted(name: &str) -> bool {
    PLANTED_NOW.get().is_some_and(|p| *p == name)
}

const FLICKS_PER_SECOND: f64 = 705_600_000.0;
const STANDARD_GRAVITY: f64 = 9.81;
const DAMPING_RATE: f64 = 6.0;
const END_GRIP: f64 = 0.4;
const LIMIT_PASSES: usize = 47;
const NEAR_LIMIT: f64 = 3.0 * std::f64::consts::PI / 180.0;
const STARTED: [&str; 1] = ["started"];
const WHOLE: M34 = [
    [1.0, 0.0, 0.0, 0.0],
    [0.0, 1.0, 0.0, 0.0],
    [0.0, 0.0, 1.0, 0.0],
];

type V3 = [f64; 3];
type Q = [f64; 4];
type R3 = [[f64; 3]; 3];

fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn add(a: V3, b: V3) -> V3 {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

fn times(a: V3, s: f64) -> V3 {
    [a[0] * s, a[1] * s, a[2] * s]
}

fn length(a: V3) -> f64 {
    ops::sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])
}

fn unit(a: V3) -> V3 {
    times(a, 1.0 / length(a))
}

fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn head(m: &M34) -> V3 {
    [m[0][3], m[1][3], m[2][3]]
}

fn turn(r: &R3, v: V3) -> V3 {
    [0, 1, 2].map(|i| r[i][0] * v[0] + r[i][1] * v[1] + r[i][2] * v[2])
}

fn rmul(a: &R3, b: &R3) -> R3 {
    [0, 1, 2].map(|i| [0, 1, 2].map(|j| (0..3).map(|k| a[i][k] * b[k][j]).sum::<f64>()))
}

fn transposed(a: &R3) -> R3 {
    [0, 1, 2].map(|i| [0, 1, 2].map(|j| a[j][i]))
}

fn qmul(a: Q, b: Q) -> Q {
    deep_canvas_scene3d::gltf::skinned::quat_mul(a, b)
}

fn conj(q: Q) -> Q {
    [-q[0], -q[1], -q[2], q[3]]
}

fn quat_of(r: &R3) -> Q {
    let trace = r[0][0] + r[1][1] + r[2][2];
    let q = if trace > 0.0 {
        let s = ops::sqrt(trace + 1.0) * 2.0;
        [
            (r[2][1] - r[1][2]) / s,
            (r[0][2] - r[2][0]) / s,
            (r[1][0] - r[0][1]) / s,
            0.25 * s,
        ]
    } else if r[0][0] > r[1][1] && r[0][0] > r[2][2] {
        let s = ops::sqrt(1.0 + r[0][0] - r[1][1] - r[2][2]) * 2.0;
        [
            0.25 * s,
            (r[0][1] + r[1][0]) / s,
            (r[0][2] + r[2][0]) / s,
            (r[2][1] - r[1][2]) / s,
        ]
    } else if r[1][1] > r[2][2] {
        let s = ops::sqrt(1.0 + r[1][1] - r[0][0] - r[2][2]) * 2.0;
        [
            (r[0][1] + r[1][0]) / s,
            0.25 * s,
            (r[1][2] + r[2][1]) / s,
            (r[0][2] - r[2][0]) / s,
        ]
    } else {
        let s = ops::sqrt(1.0 + r[2][2] - r[0][0] - r[1][1]) * 2.0;
        [
            (r[0][2] + r[2][0]) / s,
            (r[1][2] + r[2][1]) / s,
            0.25 * s,
            (r[1][0] - r[0][1]) / s,
        ]
    };
    let n = ops::sqrt(q.iter().map(|x| x * x).sum::<f64>());
    let q = q.map(|x| x / n);
    if q[3] < 0.0 {
        q.map(|x| -x)
    } else {
        q
    }
}

fn mat_of(q: Q) -> R3 {
    let [x, y, z, w] = q;
    [
        [
            1.0 - 2.0 * (y * y + z * z),
            2.0 * (x * y - z * w),
            2.0 * (x * z + y * w),
        ],
        [
            2.0 * (x * y + z * w),
            1.0 - 2.0 * (x * x + z * z),
            2.0 * (y * z - x * w),
        ],
        [
            2.0 * (x * z - y * w),
            2.0 * (y * z + x * w),
            1.0 - 2.0 * (x * x + y * y),
        ],
    ]
}

fn arc(from: V3, to: V3) -> Q {
    let d = from[0] * to[0] + from[1] * to[1] + from[2] * to[2];
    if d < -1.0 + 1e-12 {
        let side = match from[0].abs() < 0.9 {
            true => [1.0, 0.0, 0.0],
            false => [0.0, 1.0, 0.0],
        };
        let a = unit(cross(from, side));
        return [a[0], a[1], a[2], 0.0];
    }
    let c = cross(from, to);
    let q = [c[0], c[1], c[2], 1.0 + d];
    let n = ops::sqrt(q.iter().map(|x| x * x).sum::<f64>());
    q.map(|x| x / n)
}

fn inverse(m: &M34) -> M34 {
    let r = [0, 1, 2].map(|i| [m[i][0], m[i][1], m[i][2]]);
    let c = |i: usize, j: usize| {
        let (a, b) = ((i + 1) % 3, (i + 2) % 3);
        let (x, y) = ((j + 1) % 3, (j + 2) % 3);
        r[a][x] * r[b][y] - r[a][y] * r[b][x]
    };
    let det: f64 = (0..3).map(|j| r[0][j] * c(0, j)).sum();
    let inv = [0, 1, 2].map(|i| [0, 1, 2].map(|j| c(j, i) / det));
    let t = turn(&inv, head(m));
    [0, 1, 2].map(|i| [inv[i][0], inv[i][1], inv[i][2], -t[i]])
}

fn columns(m: &M34) -> Value {
    json!([
        m[0][0], m[1][0], m[2][0], 0.0, m[0][1], m[1][1], m[2][1], 0.0, m[0][2], m[1][2], m[2][2],
        0.0, m[0][3], m[1][3], m[2][3], 1.0
    ])
}

fn matrix_of(p: Pose) -> M34 {
    let q = p.rotation;
    let r = mat_of([q.x, q.y, q.z, q.w].map(f64::from));
    let at = [p.translation.x, p.translation.y, p.translation.z].map(f64::from);
    [0, 1, 2].map(|i| [r[i][0], r[i][1], r[i][2], at[i]])
}

fn matrix(v: &Value) -> Option<M34> {
    let a: Vec<f64> = v
        .as_array()?
        .iter()
        .map(Value::as_f64)
        .collect::<Option<_>>()?;
    (a.len() == 16).then(|| [0, 1, 2].map(|i| [a[i], a[4 + i], a[8 + i], a[12 + i]]))
}

fn refusal(code: &'static str, path: String, actual: &Value, what: String) -> Refusal {
    Refusal {
        code,
        path,
        actual: actual.clone(),
        what,
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Mode {
    Kinematic,
    Free,
    Driven {
        hz: f64,
        damping_ratio: f64,
        max_torque: Option<f64>,
    },
}

struct Bone {
    name: String,
    n: usize,
    parent: Option<usize>,
    dir: V3,
    length: f64,
    radius: f64,
    mass: f64,
    limit: Limit,
    mode: Mode,
}

#[derive(Clone, Copy)]
enum Limit {
    Cone { swing: [f64; 2], twist: [f64; 2] },
    Hinge { axis: V3, range: [f64; 2] },
}

impl Limit {
    fn hinge(h: &Value, bp: &str, dir: V3, skin: &R3) -> Result<Limit, Box<Refusal>> {
        let p = format!("{bp}/hinge");
        let num = |k: &str| h.get(k).and_then(Value::as_f64);
        let toward: Option<Vec<f64>> = (h.get("toward").and_then(Value::as_array))
            .and_then(|a| a.iter().map(Value::as_f64).collect());
        let (Some([x, y, z]), Some(min), Some(max)) = (toward.as_deref(), num("min"), num("max"))
        else {
            let what = format!("{p} needs toward, the way the bone folds as [x, y, z] in its skin's space, and its min and max in degrees; a ragdoll's joint is never given a default");
            return Err(Box::new(refusal("physics.missing_field", p, h, what)));
        };
        let across = cross(dir, turn(skin, [*x, *y, *z]));
        if length(across) <= 1e-6 * length([*x, *y, *z]) {
            let what = format!(
                "{p}/toward runs along the bone or has no length, so it names no way to fold"
            );
            let toward = format!("{p}/toward");
            return Err(Box::new(refusal(
                "out_of_range",
                toward,
                &h["toward"],
                what,
            )));
        }
        if min > max {
            let what = format!("{p} has min {min} above max {max}, so no fold is inside them");
            return Err(Box::new(refusal("out_of_range", p, h, what)));
        }
        Ok(Limit::Hinge {
            axis: unit(across),
            range: [min, max],
        })
    }
}

impl Bone {
    fn axis(&self) -> V3 {
        match self.limit {
            Limit::Cone { .. } => self.dir,
            Limit::Hinge { axis, .. } => axis,
        }
    }

    fn inertia_at_joint(&self) -> f64 {
        let (l, r) = (self.length, self.radius);
        let caps = self.mass * 4.0 * r / (3.0 * l + 4.0 * r);
        let tube = self.mass - caps;
        tube * (r * r / 4.0 + l * l / 3.0) + caps * (0.4 * r * r + l * l / 2.0 + 0.375 * r * l)
    }
}

struct Drawn {
    item: String,
    parent: Option<String>,
    body: String,
    turns: bool,
}

impl Drawn {
    fn of(scene: &Value, world: &str, skin: &str) -> Option<Drawn> {
        let outputs = scene.pointer(&format!("/worlds/{world}/outputs"))?;
        let outputs = outputs.as_object()?;
        let parent_of = |id: &str| scene["items"][id]["parent"].as_str().map(String::from);
        let mut item = Some(skin.to_string());
        for _ in 0..=scene["items"].as_object()?.len() {
            let id = item?;
            let parent = parent_of(&id);
            let at = format!("items/{id}/at");
            let whole = |o: &&Value| o["to"] == json!(at) && o["read"] == "pose";
            let moved = |o: &&Value| {
                let place = o["to"] == json!(at) || o["to"] == json!(format!("{at}/pos"));
                place && (o["read"] == "pose" || o["read"] == "position")
            };
            let by = outputs.values().find(whole);
            if let Some(o) = by.or_else(|| outputs.values().find(moved)) {
                return Some(Drawn {
                    item: id,
                    parent,
                    body: o["from"].as_str()?.to_string(),
                    turns: by.is_some(),
                });
            }
            item = parent;
        }
        None
    }
}

struct Rig {
    id: String,
    skin: String,
    drawn: Option<Drawn>,
    sha: String,
    skeleton: Arc<Skeleton>,
    bind: Vec<M34>,
    bones: Vec<Bone>,
    on: Option<String>,
}

struct Context {
    doc: Value,
    program: Arc<Program>,
    assets: BTreeMap<String, Vec<u8>>,
}

impl Context {
    fn of(scene: &Value) -> Result<Context, String> {
        let kept = scene.get(crate::source::KEPT).and_then(Value::as_object);
        let b64 = &base64::engine::general_purpose::STANDARD;
        let assets = kept
            .into_iter()
            .flatten()
            .filter_map(|(sha, v)| Some((sha.clone(), b64.decode(v.as_str()?).ok()?)))
            .collect::<BTreeMap<_, _>>();
        let read = |sha: &str| assets.get(sha).cloned();
        let doc = skinning::with_spans(scene, &read).unwrap_or_else(|| scene.clone());
        let program = program_any(&doc, None).map_err(|r| format!("{} at {}", r.code, r.path))?;
        Ok(Context {
            doc,
            program,
            assets,
        })
    }

    fn write_outputs(&mut self, t: i64, outputs: &[(String, Vec<Value>)]) -> Result<(), String> {
        for (form, values) in outputs {
            if let Some(column) = self.doc["arrays"].get_mut(form) {
                deep_canvas::columns::write_step(column, t, values);
            }
        }
        self.program =
            program_any(&self.doc, None).map_err(|r| format!("{} at {}", r.code, r.path))?;
        Ok(())
    }

    fn read(&self, sha: &str) -> Option<Vec<u8>> {
        self.assets.get(sha).cloned()
    }

    fn model(&self, item: &str, t: i64) -> Option<M34> {
        let placed = placed_at(&self.doc, t).ok()?;
        placed.into_iter().find(|p| p.0 == item).map(|p| p.2)
    }

    fn drawn(&self, rig: &Rig, by: &Drawn, t: i64, body: &M34) -> Option<M34> {
        let placed = placed_at(&self.doc, t).ok()?;
        let world = |id: &str| placed.iter().find(|p| p.0 == id).map(|p| p.2);
        let parent = by.parent.as_deref().map_or(Some(WHOLE), world)?;
        let item = world(&by.item)?;
        let own = matmul(&inverse(&parent), &item);
        let mut moved = match by.turns {
            true => {
                let size = [0, 1, 2].map(|j| length([own[0][j], own[1][j], own[2][j]]));
                body.map(|row| [row[0] * size[0], row[1] * size[1], row[2] * size[2], row[3]])
            }
            false => own,
        };
        for (row, from) in moved.iter_mut().zip(body) {
            row[3] = from[3];
        }
        let skin = matmul(&inverse(&item), &world(&rig.skin)?);
        Some(matmul(&matmul(&parent, &moved), &skin))
    }

    fn worlds(&self, rig: &Rig, t: i64) -> Option<Vec<M34>> {
        self.worlds_under(rig, t, None)
    }

    fn worlds_under(&self, rig: &Rig, t: i64, under: Option<M34>) -> Option<Vec<M34>> {
        let fields = self.doc.as_object()?;
        let placed = placed_at(&self.doc, t).ok()?;
        let near = |o: &str| placed.iter().find(|p| p.0 == o).map(|(_, v, m)| (*m, v));
        let around = skinning::Around::new(fields, &near, Default::default());
        let model = match under {
            Some(m) => m,
            None => near(&rig.skin)?.0,
        };
        let read = |sha: &str| self.read(sha);
        let params = &self.doc["items"][&rig.skin]["params"];
        let listed = (rig.sha.as_str(), &around, params);
        let p = skinning::posed(&read, listed, &rig.skin, &model, (&*self.program, t)).ok()??;
        Some(p.worlds.iter().map(|w| matmul(&p.model, w)).collect())
    }
}

fn pair(v: Option<&Value>) -> Option<[f64; 2]> {
    let a = v?.as_array()?;
    match a.as_slice() {
        [x, y] => Some([x.as_f64()?, y.as_f64()?]),
        _ => None,
    }
}

fn profile_limits(ctx: &Context, sha: &str, node: usize) -> Option<Value> {
    let v: Value = serde_json::from_slice(&ctx.read(sha)?).ok()?;
    let bones = v.get("bones")?.as_object()?;
    let (name, _) = bones
        .iter()
        .find(|(_, b)| b["node"].as_u64() == Some(node as u64))?;
    v.get("limits")?.get(name).cloned()
}

impl Rig {
    fn read(ctx: &Context, scene: &Value, id: &str, r: &Value) -> Result<Rig, Vec<Refusal>> {
        let p = format!("ragdolls/{id}");
        let skin = r.get("skin").and_then(Value::as_str).unwrap_or_default();
        let item = scene.get("items").and_then(|i| i.get(skin));
        let sha = item
            .filter(|i| i["kind"] == "mesh.asset@1")
            .and_then(|i| i.pointer("/params/sha256")?.as_str());
        let read = |sha: &str| ctx.read(sha);
        let named = sha.map(|s| (s, skinning::bone_map_of(scene.get("assets"), s)));
        let skeleton = named.and_then(|(s, map)| skinning::mapped_skeleton(&read, s, map).ok());
        let model = ctx.model(skin, 0);
        let (Some(sha), Some(skeleton), Some(model)) = (sha, skeleton, model) else {
            let what = format!("ragdoll {id}'s skin {skin:?} isn't a skinned mesh.asset item of the scene whose glTF the call holds");
            return Err(vec![refusal(
                "ref_unresolved",
                format!("{p}/skin"),
                &json!(skin),
                what,
            )]);
        };
        if skeleton.skins.is_empty() {
            let what = format!("ragdoll {id}'s skin {skin} has no skin in its glTF");
            return Err(vec![refusal(
                "ref_unresolved",
                format!("{p}/skin"),
                &json!(skin),
                what,
            )]);
        }
        let bind: Vec<M34> = skeleton
            .worlds_of(&skeleton.locals(&[]))
            .iter()
            .map(|w| matmul(&model, w))
            .collect();
        let map = r.get("map").and_then(Value::as_object);
        let mut out = Vec::new();
        if map.is_none_or(|m| m.is_empty()) {
            let what = format!("ragdoll {id} maps no bone");
            out.push(refusal(
                "physics.missing_field",
                format!("{p}/map"),
                &Value::Null,
                what,
            ));
        }
        let map = map.cloned().unwrap_or_default();
        for (bone, _) in map.iter().filter(|(b, _)| skeleton.bone(b).is_none()) {
            let what = format!("ragdoll {id} maps {bone}, a bone its skin {skin} doesn't have");
            out.push(refusal(
                "ref_unresolved",
                format!("{p}/map/{bone}"),
                &json!(bone),
                what,
            ));
        }
        let mapped = |n: usize| map.contains_key(&skeleton.bones[n].id);
        let ancestor = |n: usize| {
            let mut at = skeleton.parent[n];
            while let Some(a) = at {
                if mapped(a) {
                    return Some(a);
                }
                at = skeleton.parent[a];
            }
            None
        };
        let profile = r.get("profile").and_then(Value::as_str);
        let mut bones: Vec<Bone> = Vec::new();
        let mut roots = 0;
        for &n in skeleton.order.iter().filter(|n| mapped(**n)) {
            let name = skeleton.bones[n].id.clone();
            let bp = format!("{p}/map/{name}");
            let e = &map[&name];
            let parent = ancestor(n).and_then(|a| bones.iter().position(|b| b.n == a));
            if parent.is_none() {
                roots += 1;
                if roots > 1 {
                    let what = format!("ragdoll {id}'s bone {name} has no mapped ancestor, and another mapped bone has none either: a ragdoll's bones are one tree");
                    out.push(refusal("physics.ragdoll_tree", bp.clone(), e, what));
                }
            }
            let h = head(&bind[n]);
            let child = (0..skeleton.bones.len())
                .filter(|c| skeleton.parent[*c] == Some(n))
                .min_by_key(|c| skeleton.bones[*c].node)
                .map(|c| sub(head(&bind[c]), h))
                .filter(|d| length(*d) > 1e-9);
            let (dir, own) = match child {
                Some(d) => (unit(d), length(d)),
                None => (unit([bind[n][0][1], bind[n][1][1], bind[n][2][1]]), 0.0),
            };
            let num = |k: &str| e.get(k).and_then(Value::as_f64);
            let len = num("length").unwrap_or(own).max(0.0);
            let radius = num("radius").unwrap_or(0.0);
            if radius <= 0.0 {
                let what = format!("ragdoll {id}'s bone {name} needs a radius above 0 m");
                out.push(refusal("physics.missing_field", bp.clone(), e, what));
            }
            let pi = std::f64::consts::PI;
            let volume = pi * radius * radius * len + 4.0 / 3.0 * pi * radius * radius * radius;
            let mass = match (num("mass"), num("density")) {
                (Some(m), None) => m,
                (None, Some(d)) => d * volume,
                (m, d) => {
                    let (code, what) = match (m, d) {
                        (None, None) => ("physics.missing_field", format!("ragdoll {id}'s bone {name} needs a mass or a density")),
                        _ => ("out_of_range", format!("ragdoll {id}'s bone {name} writes both a mass and a density; it takes one")),
                    };
                    out.push(refusal(code, bp.clone(), e, what));
                    0.0
                }
            };
            let filled = profile.and_then(|s| profile_limits(ctx, s, skeleton.bones[n].node));
            let mut swing = pair(e.get("swing"));
            let mut twist = pair(e.get("twist"));
            let hinge = e.get("hinge").filter(|h| !h.is_null());
            if let Some(h) = hinge.filter(|_| swing.is_some() || twist.is_some()) {
                let what = format!("ragdoll {id}'s bone {name} writes a hinge beside a swing or a twist; it folds one way or turns in a cone");
                out.push(refusal("out_of_range", format!("{bp}/hinge"), h, what));
            }
            if let Some(l) = filled.as_ref() {
                if swing.is_none() {
                    swing = match pair(l.get("swing")) {
                        Some([lo, hi]) if lo <= 0.0 => Some([hi, hi]),
                        Some(s) => {
                            let what = format!("ragdoll {id}'s bone {name} takes its swing from its profile, whose range {s:?} has a minimum above 0, which a cone can't hold");
                            out.push(refusal("out_of_range", bp.clone(), &json!(s), what));
                            Some([s[1], s[1]])
                        }
                        None => None,
                    };
                }
                twist = twist.or_else(|| pair(l.get("twist")));
            }
            if planted("ragdoll_default_limit") {
                swing = swing.or(Some([45.0, 45.0]));
                twist = twist.or(Some([-45.0, 45.0]));
            }
            if hinge.is_none() && (swing.is_none() || twist.is_none()) {
                let lacks = match (swing, twist) {
                    (None, None) => "swing and twist",
                    (None, _) => "swing",
                    _ => "twist",
                };
                let what = format!("ragdoll {id}'s bone {name} has no {lacks} limit, in its map or its profile; a ragdoll's joint is never given a default");
                out.push(refusal("physics.missing_field", bp.clone(), e, what));
            }
            let (swing, twist) = (swing.unwrap_or_default(), twist.unwrap_or_default());
            if hinge.is_none() && swing[0] != swing[1] {
                let what = format!("ragdoll {id}'s bone {name} swings to {} and {}; this backend holds a swing cone with one angle only", swing[0], swing[1]);
                out.push(refusal(
                    "physics.backend_cap",
                    bp.clone(),
                    &json!(swing),
                    what,
                ));
            }
            let limit = match hinge.map(|h| Limit::hinge(h, &bp, dir, &rotation_of(&model))) {
                Some(Ok(hinge)) => hinge,
                Some(Err(refused)) => {
                    out.push(*refused);
                    Limit::Cone { swing, twist }
                }
                None => Limit::Cone { swing, twist },
            };
            let mode = match e.get("mode") {
                None | Some(Value::Null) => Mode::Free,
                Some(m) if m == "free" => Mode::Free,
                Some(m) if m == "kinematic" => Mode::Kinematic,
                Some(m) => match m.get("driven") {
                    Some(d) if d.get("hz").and_then(Value::as_f64).is_some_and(|h| h > 0.0) => {
                        Mode::Driven {
                            hz: d["hz"].as_f64().unwrap_or(1.0),
                            damping_ratio: d
                                .get("damping_ratio")
                                .and_then(Value::as_f64)
                                .unwrap_or(1.0),
                            max_torque: d.get("max_torque").and_then(Value::as_f64),
                        }
                    }
                    _ => {
                        let what = format!("ragdoll {id}'s bone {name}'s mode must be kinematic, free or {{driven: {{hz above 0, damping_ratio, max_torque}}}}");
                        out.push(refusal("out_of_range", format!("{bp}/mode"), m, what));
                        Mode::Free
                    }
                },
            };
            bones.push(Bone {
                name,
                n,
                parent,
                dir,
                length: len,
                radius,
                mass,
                limit,
                mode,
            });
        }
        let on = r.get("start").and_then(Value::as_str);
        let logic = on.map(|s| s.rsplit_once('.').map(|(l, _)| l.to_string()));
        if let Some(None) = logic {
            let what = format!("ragdoll {id}'s start must be <logic ID>.<kind>");
            out.push(refusal(
                "out_of_range",
                format!("{p}/start"),
                &r["start"],
                what,
            ));
        }
        if !out.is_empty() {
            return Err(out);
        }
        Ok(Rig {
            id: id.to_string(),
            skin: skin.to_string(),
            drawn: None,
            sha: sha.to_string(),
            skeleton,
            bind,
            bones,
            on: logic.flatten(),
        })
    }

    fn body(&self, b: &Bone) -> String {
        format!("{}#{}", self.id, b.name)
    }

    fn centre(&self, b: &Bone) -> V3 {
        add(head(&self.bind[b.n]), times(b.dir, b.length / 2.0))
    }

    fn expand(&self, doc: &mut Map<String, Value>) {
        let collide = planted("ragdoll_collide_connected");
        let mut add_to = |key: &str, id: String, v: Value| {
            let all = doc.entry(key).or_insert_with(|| json!({}));
            if let Some(all) = all.as_object_mut() {
                all.insert(id, v);
            }
        };
        for (n, b) in self.bones.iter().enumerate() {
            let id = self.body(b);
            let shape = match b.length > 0.0 {
                true => {
                    json!({"kind": "capsule", "half_height": b.length / 2.0, "radius": b.radius})
                }
                false => json!({"kind": "sphere", "radius": b.radius}),
            };
            add_to("shapes", id.clone(), shape);
            let kind = match b.mode {
                Mode::Kinematic => "kinematic",
                _ => "dynamic",
            };
            let along = arc([0.0, 1.0, 0.0], b.dir);
            let body = json!({"kind": kind, "shapes": [{"shape": id, "offset": {"pos": [0.0, 0.0, 0.0], "rot": along}}],
                              "pose": {"pos": self.centre(b), "rot": [0.0, 0.0, 0.0, 1.0]}, "mass": b.mass, "active": false});
            add_to("bodies", id.clone(), body);
            let Some(p) = b.parent.map(|p| &self.bones[p]) else {
                continue;
            };
            let h = head(&self.bind[b.n]);
            let mut joint = json!({"a": self.body(p), "b": id,
                "frame_a": {"anchor": sub(h, self.centre(p)), "axis": b.axis()},
                "frame_b": {"anchor": sub(h, self.centre(b)), "axis": b.axis()},
                "collide_connected": collide});
            match b.limit {
                Limit::Cone { swing, twist } => {
                    joint["kind"] = json!("ball");
                    joint["swing"] = json!(swing);
                    joint["twist"] = json!(twist);
                }
                Limit::Hinge { range, .. } => {
                    joint["kind"] = json!("hinge");
                    joint["limits"] = json!({"min": range[0], "max": range[1]});
                }
            }
            if let Some(j) = joint
                .as_object_mut()
                .filter(|_| b.name == "neck" && planted("ragdoll_neck_untwisted"))
            {
                j.remove("twist");
            }
            if let Mode::Driven {
                hz,
                damping_ratio,
                max_torque,
            } = b.mode
            {
                let hz = match planted("ragdoll_hz_as_rad") {
                    true => hz / (2.0 * std::f64::consts::PI),
                    false => hz,
                };
                joint["motor"] = json!({"mode": "position", "target": [0.0, 0.0, 0.0, 1.0], "hz": hz, "damping_ratio": damping_ratio});
                if let Some(m) = max_torque {
                    joint["motor"]["max_torque"] = json!(m);
                }
            }
            if b.mode == Mode::Free {
                joint["damping"] = json!(DAMPING_RATE * b.inertia_at_joint());
                if !self.bones.iter().any(|c| c.parent == Some(n)) {
                    let weight = b.mass * STANDARD_GRAVITY;
                    joint["friction"] = json!(END_GRIP * weight * (b.length / 2.0 + b.radius));
                }
            }
            add_to("joints", id, joint);
        }
        let mut input = json!({"kind": "start", "targets": [self.id]});
        if let Some(l) = &self.on {
            input["on"] = json!({ "logic": l });
        }
        add_to("inputs", format!("{}#start", self.id), input);
    }

    fn turned(&self, worlds: &[M34], b: &Bone) -> R3 {
        rmul(
            &rotation_of(&worlds[b.n]),
            &transposed(&rotation_of(&self.bind[b.n])),
        )
    }

    fn pose(&self, worlds: &[M34], b: &Bone) -> (V3, R3) {
        let r = self.turned(worlds, b);
        let from_head = sub(self.centre(b), head(&self.bind[b.n]));
        (add(head(&worlds[b.n]), turn(&r, from_head)), r)
    }

    fn bodies(&self) -> Vec<String> {
        self.bones.iter().map(|bone| self.body(bone)).collect()
    }

    fn started(&self, b: &Rapier) -> bool {
        (self.bones.first()).is_some_and(|first| b.enabled(&self.body(first)))
    }

    fn driven(&self) -> bool {
        self.bones.iter().any(|b| b.mode != Mode::Free)
    }
}

pub fn expand(scene: Option<&Value>, doc: &Value) -> Result<Value, Vec<Refusal>> {
    let Some(ragdolls) = doc.get("ragdolls").and_then(Value::as_object) else {
        return Ok(doc.clone());
    };
    let Some(scene) = scene else {
        let refused = ragdolls.keys().map(|id| {
            let what = format!("ragdoll {id}'s skin is an item of the world's scene, and this world isn't read in a scene");
            refusal("ref_unresolved", format!("ragdolls/{id}/skin"), &Value::Null, what)
        });
        return Err(refused.collect());
    };
    let ctx = Context::of(scene).map_err(|what| {
        vec![refusal(
            "ref_unresolved",
            "ragdolls".into(),
            &Value::Null,
            what,
        )]
    })?;
    let mut out = doc.as_object().cloned().unwrap_or_default();
    out.remove("ragdolls");
    let mut refused = Vec::new();
    for (id, r) in ragdolls {
        match Rig::read(&ctx, scene, id, r) {
            Ok(rig) => rig.expand(&mut out),
            Err(e) => refused.extend(e),
        }
    }
    match refused.is_empty() {
        true => Ok(Value::Object(out)),
        false => Err(refused),
    }
}

pub struct Ragdolls {
    ctx: Context,
    rigs: Vec<Rig>,
    step: i64,
}

impl Ragdolls {
    pub fn read(scene: &Value, world: &str, step: i64) -> Result<Option<Ragdolls>, Vec<Refusal>> {
        let raw = scene.pointer(&format!("/worlds/{world}/ragdolls"));
        let Some(ragdolls) = raw.and_then(Value::as_object).filter(|r| !r.is_empty()) else {
            return Ok(None);
        };
        let ctx = Context::of(scene).map_err(|what| {
            vec![refusal(
                "ref_unresolved",
                "ragdolls".into(),
                &Value::Null,
                what,
            )]
        })?;
        let mut rigs = Vec::new();
        for (id, r) in ragdolls {
            let mut rig = Rig::read(&ctx, scene, id, r)?;
            rig.drawn = Drawn::of(scene, world, &rig.skin);
            rigs.push(rig);
        }
        Ok(Some(Ragdolls { ctx, rigs, step }))
    }

    pub(crate) fn write_outputs(
        &mut self,
        t: i64,
        outputs: &[(String, Vec<Value>)],
    ) -> Result<(), String> {
        self.ctx.write_outputs(t, outputs)
    }

    fn t(&self, k: i64) -> i64 {
        k * self.step
    }

    pub fn targets(&self, k: u64, t: &mut Targets) {
        for rig in self.rigs.iter().filter(|r| r.driven()) {
            let Some(worlds) = self.ctx.worlds(rig, self.t(k as i64)) else {
                continue;
            };
            for b in &rig.bones {
                match b.mode {
                    Mode::Kinematic => {
                        let (pos, r) = rig.pose(&worlds, b);
                        t.poses.insert(rig.body(b), pos);
                        t.turns.insert(rig.body(b), quat_of(&r));
                        t.quats.insert(rig.body(b));
                    }
                    Mode::Driven { .. } => {
                        let Some(p) = b.parent.map(|p| &rig.bones[p]) else {
                            continue;
                        };
                        let rel = rmul(
                            &transposed(&rig.turned(&worlds, p)),
                            &rig.turned(&worlds, b),
                        );
                        let f = arc([1.0, 0.0, 0.0], b.axis());
                        let q = qmul(qmul(conj(f), quat_of(&rel)), f);
                        t.pose_motors.insert(rig.body(b), q);
                    }
                    Mode::Free => {}
                }
            }
        }
    }

    pub fn start(&self, b: &mut Rapier, inputs: Option<&Vec<Input>>, k: u64) {
        for rig in &self.rigs {
            let called = inputs
                .into_iter()
                .flatten()
                .any(|i| i.kind == "start" && i.target == rig.id);
            if called && !rig.started(b) {
                let carried = rig.drawn.as_ref().and_then(|d| b.motion_of(&d.body));
                self.place(b, rig, k, carried);
            }
        }
        for rig in &self.rigs {
            if rig.started(b) {
                b.brace(&rig.bodies());
            }
        }
    }

    pub(crate) fn fall(&self, b: &mut Rapier, ragdoll: &str, carried: Motion) {
        let k = b.step;
        let rig = self.rigs.iter().find(|r| r.id == ragdoll);
        if let Some(rig) = rig.filter(|rig| !rig.started(b)) {
            self.place(b, rig, k, Some(carried));
            b.brace(&rig.bodies());
        }
    }

    fn under(&self, b: &Rapier, rig: &Rig, k: i64) -> Option<M34> {
        if let Some(d) = &rig.drawn {
            return self
                .ctx
                .drawn(rig, d, self.t(k), &matrix_of(b.pose_of(&d.body)?));
        }
        let (now, built) = b.knocked_from(&rig.id)?;
        let moved = matmul(&matrix_of(now), &inverse(&matrix_of(built)));
        Some(matmul(&moved, &self.ctx.model(&rig.skin, 0)?))
    }

    fn place(&self, b: &mut Rapier, rig: &Rig, k: u64, carried: Option<Motion>) {
        let dt = self.step as f64 / FLICKS_PER_SECOND;
        let worlds = |k: i64| {
            let under = self.under(b, rig, k);
            self.ctx.worlds_under(rig, self.t(k), under)
        };
        let (Some(now), before) = (worlds(k as i64), worlds(k as i64 - 1)) else {
            return;
        };
        let before = before.unwrap_or_else(|| now.clone());
        for bone in &rig.bones {
            let (pos, r) = rig.pose(&now, bone);
            let (was, r0) = rig.pose(&before, bone);
            let linear = times(sub(pos, was), 1.0 / dt);
            let q = quat_of(&rmul(&r, &transposed(&r0)));
            let s = length([q[0], q[1], q[2]]);
            let angle = 2.0 * ops::atan2(s, q[3]);
            let angular = match s > 1e-12 {
                true => times([q[0], q[1], q[2]], angle / s / dt),
                false => [0.0; 3],
            };
            let (pos, rot) = match planted("ragdoll_start_bind") {
                true => (rig.centre(bone), [0.0, 0.0, 0.0, 1.0]),
                false => (pos, quat_of(&r)),
            };
            let (linear, angular) = match planted("ragdoll_start_still") {
                true => ([0.0; 3], [0.0; 3]),
                false => (linear, angular),
            };
            let (linear, angular) = match carried {
                Some(m) => {
                    let at = Vector::new(pos[0] as f32, pos[1] as f32, pos[2] as f32);
                    let wide = |v: Vector| [v.x, v.y, v.z].map(f64::from);
                    (add(linear, wide(m.at(at))), add(angular, wide(m.turn())))
                }
                None => (linear, angular),
            };
            b.start_at(&rig.body(bone), (pos, rot), (linear, angular));
        }
    }

    pub fn marks(&self, b: &Rapier) -> Vec<Canonical> {
        (self.rigs.iter())
            .map(|rig| Canonical {
                id: rig.id.clone(),
                values: vec![if rig.started(b) { 1.0 } else { 0.0 }],
                names: &STARTED,
            })
            .collect()
    }

    pub fn first(&self, entries: impl Iterator<Item = (u64, String)>) -> Map<String, Value> {
        let mut firsts: BTreeMap<String, u64> = BTreeMap::new();
        for (step, target) in entries {
            let at = firsts.entry(target).or_insert(step);
            *at = (*at).min(step);
        }
        (self.rigs.iter())
            .map(|r| {
                let start = firsts.get(&r.id).map_or(Value::Null, |k| json!(k));
                (r.id.clone(), json!({"start": start, "bones": {}}))
            })
            .collect()
    }

    pub fn take(&self, b: &Rapier, c: &[Canonical], k: u64, out: &mut Map<String, Value>) {
        for rig in &self.rigs {
            let under = match rig.started(b) {
                true => (self.under(b, rig, k as i64))
                    .or_else(|| self.ctx.model(&rig.skin, self.t(k as i64))),
                false => None,
            };
            let worlds = under.and_then(|m| self.posed(rig, c, m));
            let sk = &rig.skeleton;
            if let Some(r) = out.get_mut(&rig.id) {
                let entered = r["start"].as_u64();
                if let Some(fell) = b.knocked_at(&rig.id) {
                    r["start"] = json!(entered.map_or(fell, |s| s.min(fell)));
                }
                if rig.drawn.is_some() {
                    let model = under.as_ref().map_or(Value::Null, columns);
                    match r["model"].as_array_mut() {
                        Some(list) => list.push(model),
                        None => r["model"] = json!([model]),
                    }
                }
            }
            let Some(bones) = out
                .get_mut(&rig.id)
                .and_then(|r| r.get_mut("bones"))
                .and_then(Value::as_object_mut)
            else {
                continue;
            };
            for (n, bone) in sk.bones.iter().enumerate() {
                let v = worlds.as_ref().map_or(Value::Null, |w| columns(&w[n]));
                let list = bones.entry(bone.id.clone()).or_insert_with(|| json!([]));
                if let Some(list) = list.as_array_mut() {
                    list.push(v);
                }
            }
        }
    }

    fn posed(&self, rig: &Rig, c: &[Canonical], model: M34) -> Option<Vec<M34>> {
        let sk = &rig.skeleton;
        let mut worlds: Vec<Option<M34>> = vec![None; sk.bones.len()];
        for b in &rig.bones {
            let s = c.iter().find(|x| x.id == rig.body(b))?;
            let v = |i: usize| f64::from(s.values[i]);
            let pos = [v(0), v(1), v(2)];
            let r = mat_of([v(3), v(4), v(5), v(6)]);
            let bind = &rig.bind[b.n];
            let linear = [0, 1, 2].map(|i| [bind[i][0], bind[i][1], bind[i][2]]);
            let l = rmul(&r, &linear);
            let at = add(pos, turn(&r, sub(head(bind), rig.centre(b))));
            worlds[b.n] = Some([0, 1, 2].map(|i| [l[i][0], l[i][1], l[i][2], at[i]]));
        }
        let mut out = vec![model; sk.bones.len()];
        for &n in &sk.order {
            let own = match &sk.rest[n] {
                Local::Matrix(m) => *m,
                Local::Trs(t) => deep_canvas_scene3d::gltf::skinned::trs_matrix(t),
            };
            out[n] = match (worlds[n], sk.parent[n]) {
                (Some(w), _) => w,
                (None, Some(p)) => matmul(&out[p], &own),
                (None, None) => matmul(&model, &own),
            };
        }
        Some(out)
    }

    pub fn key(&self, steps: u64) -> Value {
        let per = self.rigs.iter().map(|rig| {
            let at = |k: u64| {
                let w = self.ctx.worlds(rig, self.t(k as i64)).unwrap_or_default();
                let mapped = rig.bones.iter().filter_map(|b| w.get(b.n));
                Value::Array(mapped.map(columns).collect())
            };
            json!({"id": rig.id, "steps": (0..=steps).map(at).collect::<Vec<_>>()})
        });
        Value::Array(per.collect())
    }
}

pub fn arrays(scene: &Value, world: &str, step: i64, reply: &Value) -> Map<String, Value> {
    let mut out = Map::new();
    let Ok(Some(ragdolls)) = Ragdolls::read(scene, world, step) else {
        return out;
    };
    for rig in &ragdolls.rigs {
        let r = &reply["ragdolls"][&rig.id];
        let Some(first) = r["start"].as_u64() else {
            continue;
        };
        let sk = &rig.skeleton;
        let names: Vec<&str> = sk.bones.iter().map(|b| b.id.as_str()).collect();
        let count = r["bones"][names.first().copied().unwrap_or_default()]
            .as_array()
            .map_or(0, Vec::len) as u64;
        let (mut quats, mut moves) = (Vec::new(), Vec::new());
        for k in first..count {
            let model = match r["model"].get(k as usize) {
                Some(m) => matrix(m),
                None => ragdolls.ctx.model(&rig.skin, ragdolls.t(k as i64)),
            };
            let worlds: Option<Vec<M34>> = names
                .iter()
                .map(|n| matrix(&r["bones"][n][k as usize]))
                .collect();
            let (Some(model), Some(worlds)) = (model, worlds) else {
                continue;
            };
            let unmodel = inverse(&model);
            let own: Vec<M34> = worlds.iter().map(|w| matmul(&unmodel, w)).collect();
            let (mut q, mut m) = (Vec::new(), Vec::new());
            for n in 0..names.len() {
                let local = match sk.parent[n] {
                    Some(p) => matmul(&inverse(&own[p]), &own[n]),
                    None => own[n],
                };
                let (rest_r, rest_t) = match &sk.rest[n] {
                    Local::Trs(t) => (t.r, t.t),
                    Local::Matrix(_) => ([0.0, 0.0, 0.0, 1.0], [0.0; 3]),
                };
                let v = qmul(conj(rest_r), quat_of(&rotation_of(&local)));
                q.push(json!(v));
                m.push(json!(sub(head(&local), rest_t)));
            }
            let at = |rows: Vec<Value>| json!({"step": k, "changed": [[0, rows.len()]], "values": [[0, rows]]});
            quats.push(at(q));
            moves.push(at(m));
        }
        for (field, ty, steps) in [("pose", "quat", quats), ("pose_positions", "vec3", moves)] {
            let marker = json!({"item": rig.skin, "field": field, "bones": names, "first": first});
            out.insert(
                format!("{world}.{}.{field}", rig.id),
                json!({"type": ty, "count": names.len(), "every": step, "linear": false, "hold": true,
                       "steps": steps, "ragdoll": marker}),
            );
        }
    }
    out
}

impl Rapier {
    pub(crate) fn enabled(&self, id: &str) -> bool {
        self.handle_of(id)
            .is_some_and(|h| self.world.bodies[h].is_enabled())
    }

    fn near_limit(&self, id: &str) -> bool {
        let Some(j) = (self.joints.iter())
            .find(|(joint, ..)| joint == id)
            .and_then(|(_, h, _)| self.world.impulse_joints.get(*h))
        else {
            return false;
        };
        let turned = |h: RigidBodyHandle, frame: Pose| {
            self.world.bodies[h].position().rotation * frame.rotation
        };
        let a = turned(j.body1(), j.data.local_frame1);
        let q = a.inverse() * turned(j.body2(), j.data.local_frame2);
        let [x, y, z, w] = [q.x, q.y, q.z, q.w].map(f64::from);
        let swing = 2.0 * ops::atan2(length([y, z, 0.0]), length([x, w, 0.0]));
        let twist = 2.0 * ops::atan2(x * w.signum(), w.abs());
        let near = |axis, turn: f64| {
            (j.data.limits(axis)).is_some_and(|l| {
                turn > f64::from(l.max) - NEAR_LIMIT || turn < f64::from(l.min) + NEAR_LIMIT
            })
        };
        near(JointAxis::AngY, swing.max(NEAR_LIMIT)) || near(JointAxis::AngX, twist)
    }

    fn brace(&mut self, bodies: &[String]) {
        let passes = match bodies.iter().any(|id| self.near_limit(id)) {
            true => LIMIT_PASSES,
            false => 0,
        };
        let bodies: Vec<_> = bodies.iter().filter_map(|id| self.handle_of(id)).collect();
        for h in bodies {
            if self.world.bodies[h].additional_pgs_iterations() != passes {
                self.world.bodies[h].set_additional_pgs_iterations(passes);
            }
        }
    }

    fn start_at(&mut self, id: &str, (pos, rot): (V3, Q), (linear, angular): (V3, V3)) {
        let Some(h) = self.handle_of(id) else {
            return;
        };
        let v = |a: V3| Vector::new(a[0] as f32, a[1] as f32, a[2] as f32);
        let [x, y, z, w] = rot.map(|c| c as f32);
        let p = Pose::from_parts(v(pos), Rotation::from_xyzw(x, y, z, w).normalize());
        let rb = &mut self.world.bodies[h];
        rb.set_enabled(true);
        rb.set_position(p, true);
        if rb.is_kinematic() {
            rb.set_next_kinematic_position(p);
        }
        rb.set_linvel(v(linear), true);
        rb.set_angvel(v(angular), true);
        rb.wake_up(true);
        self.placed.push(id.to_string());
    }
}
