use std::cmp::Ordering;
use std::collections::{BTreeMap, HashMap};
use std::sync::Arc;

use deep_canvas::canon::sha256_hex;
use deep_canvas::ops;
use deep_canvas_physics::backend::ShapeRef;
use deep_canvas_physics::doc::{BodyKind, EdgeRule, World};
use rapier3d::parry::shape::{Triangle, TypedShape};
use rapier3d::prelude::*;
use serde_json::{json, Value};

use crate::Twin;

type Key = [u32; 3];

fn key(p: Vector) -> Key {
    [p.x.to_bits(), p.y.to_bits(), p.z.to_bits()]
}

fn order(a: Vector, b: Vector) -> Ordering {
    a.x.total_cmp(&b.x)
        .then(a.y.total_cmp(&b.y))
        .then(a.z.total_cmp(&b.z))
}

pub(crate) fn canonical(
    vertices: &[Vector],
    triangles: &[[u32; 3]],
) -> (Vec<Vector>, Vec<[u32; 3]>) {
    let corners = |t: &[u32; 3]| t.map(|i| vertices[i as usize]);
    let mut tris: Vec<[Vector; 3]> = triangles
        .iter()
        .map(|t| {
            let c = corners(t);
            let least = (0..3).fold(0, |m, k| if order(c[k], c[m]).is_lt() { k } else { m });
            [c[least], c[(least + 1) % 3], c[(least + 2) % 3]]
        })
        .collect();
    let cmp = |a: &[Vector; 3], b: &[Vector; 3]| {
        (0..3).fold(Ordering::Equal, |o, k| o.then_with(|| order(a[k], b[k])))
    };
    tris.sort_by(cmp);
    let mut points = Vec::new();
    let mut index: HashMap<Key, u32> = HashMap::new();
    let out = tris
        .iter()
        .map(|t| {
            t.map(|p| {
                *index.entry(key(p)).or_insert_with(|| {
                    points.push(p);
                    points.len() as u32 - 1
                })
            })
        })
        .collect();
    (points, out)
}

fn triangles(s: &SharedShape) -> Vec<Option<Triangle>> {
    match s.as_typed_shape() {
        TypedShape::TriMesh(m) => (0..m.num_triangles())
            .map(|i| Some(m.triangle(i as u32)))
            .collect(),
        TypedShape::HeightField(h) => {
            let n = h.nrows() * h.ncols() * 2;
            (0..n as u32).map(|i| h.triangle_at_id(i).map(up)).collect()
        }
        _ => Vec::new(),
    }
}

fn up(t: Triangle) -> Triangle {
    match (t.b - t.a).cross(t.c - t.a).y < 0.0 {
        true => Triangle::new(t.a, t.c, t.b),
        false => t,
    }
}

#[derive(Clone, Debug)]
pub(crate) struct Edge {
    pub a: Vector,
    pub b: Vector,
    pub faces: usize,
    pub angle_deg: f64,
}

impl Edge {
    fn active(&self, rule: &EdgeRule) -> bool {
        self.faces != 2 || self.angle_deg > rule.angle_deg
    }
}

fn normal(t: &[Vector; 3]) -> Option<[f64; 3]> {
    let d = |p: Vector| [p.x as f64, p.y as f64, p.z as f64];
    let (a, b, c) = (d(t[0]), d(t[1]), d(t[2]));
    let u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    let v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
    ];
    let len = ops::sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
    (len > 0.0).then(|| n.map(|x| x / len))
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn ends(p: Vector, q: Vector) -> (Vector, Vector) {
    if order(q, p).is_lt() {
        (q, p)
    } else {
        (p, q)
    }
}

fn edges(tris: &[Option<[Vector; 3]>]) -> (Vec<Edge>, Vec<Option<[usize; 3]>>) {
    let mut sides: BTreeMap<(Key, Key), (Vector, Vector, Vec<(usize, Vector)>)> = BTreeMap::new();
    for (i, t) in tris.iter().enumerate() {
        let Some(t) = t.filter(|t| normal(t).is_some()) else {
            continue;
        };
        for k in 0..3 {
            let (a, b) = ends(t[k], t[(k + 1) % 3]);
            let e = sides.entry((key(a), key(b))).or_insert((a, b, Vec::new()));
            e.2.push((i, t[(k + 2) % 3]));
        }
    }
    let mut list: Vec<(Vector, Vector, Vec<(usize, Vector)>)> = sides.into_values().collect();
    list.sort_by(|x, y| order(x.0, y.0).then(order(x.1, y.1)));
    let mut place = HashMap::new();
    let out = list
        .iter()
        .enumerate()
        .map(|(n, (a, b, faces))| {
            place.insert((key(*a), key(*b)), n);
            let angle_deg = match faces.as_slice() {
                [(i, _), (j, r)] => turn(tris[*i].unwrap(), tris[*j].unwrap(), *a, *r),
                _ => 0.0,
            };
            Edge {
                a: *a,
                b: *b,
                faces: faces.len(),
                angle_deg,
            }
        })
        .collect();
    let of = tris
        .iter()
        .map(|t| {
            let t = t.filter(|t| normal(t).is_some())?;
            Some([0, 1, 2].map(|k| {
                let (a, b) = ends(t[k], t[(k + 1) % 3]);
                place[&(key(a), key(b))]
            }))
        })
        .collect();
    (out, of)
}

fn turn(t1: [Vector; 3], t2: [Vector; 3], on: Vector, r: Vector) -> f64 {
    let (n1, n2) = (normal(&t1).unwrap(), normal(&t2).unwrap());
    let angle = ops::deg(ops::acos(dot(n1, n2).clamp(-1.0, 1.0)));
    let off = [
        (r.x - on.x) as f64,
        (r.y - on.y) as f64,
        (r.z - on.z) as f64,
    ];
    if dot(off, n1) > 0.0 {
        -angle
    } else {
        angle
    }
}

pub(crate) fn report(s: &SharedShape, rule: &EdgeRule) -> Value {
    let tris: Vec<Option<[Vector; 3]>> = triangles(s)
        .iter()
        .map(|t| t.map(|t| [t.a, t.b, t.c]))
        .collect();
    let (list, _) = edges(&tris);
    let mut bytes = Vec::with_capacity(list.len() * 25);
    let rows: Vec<Value> = list
        .iter()
        .map(|e| {
            for x in [e.a.x, e.a.y, e.a.z, e.b.x, e.b.y, e.b.z] {
                bytes.extend(x.to_le_bytes());
            }
            bytes.push(u8::from(e.active(rule)));
            json!({"a": [e.a.x, e.a.y, e.a.z], "b": [e.b.x, e.b.y, e.b.z], "faces": e.faces,
                   "angle_deg": e.angle_deg, "active": e.active(rule)})
        })
        .collect();
    json!({"edges": rows, "hash": sha256_hex(&bytes)})
}

#[derive(Default)]
pub(crate) struct Edges {
    masks: HashMap<ColliderHandle, Arc<Vec<[bool; 3]>>>,
}

impl Edges {
    pub(crate) fn of(
        world: &mut PhysicsWorld,
        uses: &HashMap<ColliderHandle, ShapeRef>,
        w: &World,
        twin: Twin,
    ) -> Edges {
        let mut groups: BTreeMap<(String, Option<usize>), Vec<ColliderHandle>> = BTreeMap::new();
        for (h, u) in uses {
            let Some(b) = w.bodies.get(&u.body) else {
                continue;
            };
            let Some(rule) = b.shapes.get(u.index).and_then(|s| w.edges.get(&s.shape)) else {
                continue;
            };
            if b.kind != BodyKind::Static || twin == Twin::ActiveEdgesUnclamped {
                continue;
            }
            let alone = (!rule.enhanced).then_some(u.index);
            groups.entry((u.body.clone(), alone)).or_default().push(*h);
        }
        let mut masks = HashMap::new();
        for ((body, _), mut handles) in groups {
            handles.sort_by_key(|h| uses[h].index);
            let b = &w.bodies[&body];
            let mut tris = Vec::new();
            let mut spans = Vec::new();
            for h in &handles {
                let co = &world.colliders[*h];
                let at = co.position_wrt_parent().copied().unwrap_or_default();
                let own = triangles(co.shared_shape());
                spans.push((tris.len(), own.len()));
                tris.extend(
                    own.iter()
                        .map(|t| t.map(|t| [t.a, t.b, t.c].map(|p| at * p))),
                );
            }
            let (list, of) = edges(&tris);
            for (h, (from, n)) in handles.iter().zip(spans) {
                let rule = &w.edges[&b.shapes[uses[h].index].shape];
                let mask = of[from..from + n]
                    .iter()
                    .map(|e| e.map_or([true; 3], |e| e.map(|i| list[i].active(rule))))
                    .collect();
                masks.insert(*h, Arc::new(mask));
                world.colliders[*h].set_active_hooks(ActiveHooks::MODIFY_SOLVER_CONTACTS);
            }
        }
        Edges { masks }
    }

    pub(crate) fn clamp(&self, c: &mut ContactModificationContext) {
        let Some(m) = c.rigid() else { return };
        let (normal, subs) = (*m.normal, (m.manifold.subshape1, m.manifold.subshape2));
        let sides = [(c.collider1, subs.0, 1.0), (c.collider2, subs.1, -1.0)];
        let Some(face) = sides.into_iter().find_map(|(h, sub, sign)| {
            let mask = self.masks.get(&h)?;
            let co = &c.colliders[h];
            let t = triangle(co.shape(), sub)?;
            let t = [t.a, t.b, t.c].map(|p| *co.position() * p);
            let face = (t[1] - t[0]).cross(t[2] - t[0]).try_normalize()?;
            let out = normal * sign;
            let along = out.dot(face);
            if along < -0.5 || along >= 1.0 - 1.0e-6 {
                return None;
            }
            let lean = |k: usize| {
                let (p, q, r) = (t[k], t[(k + 1) % 3], t[(k + 2) % 3]);
                let d = (q - p).cross(face).normalize_or_zero();
                let d = if d.dot(r - p) > 0.0 { -d } else { d };
                out.dot(d)
            };
            let k = (0..3).fold(0, |m, k| if lean(k) > lean(m) { k } else { m });
            let mask = mask.get(sub as usize % mask.len().max(1))?;
            (!mask[k]).then_some(face * sign)
        }) else {
            return;
        };
        let Some(m) = c.rigid_mut() else { return };
        for p in m.solver_contacts.iter_mut() {
            let gap = p.anchor2 - p.anchor1;
            p.dist += gap.dot(face) - gap.dot(normal);
        }
        *m.normal = face;
    }
}

fn triangle(s: &dyn Shape, sub: u32) -> Option<Triangle> {
    match s.as_typed_shape() {
        TypedShape::TriMesh(m) => Some(m.triangle(sub % m.num_triangles().max(1) as u32)),
        TypedShape::HeightField(h) => {
            let n = (h.nrows() * h.ncols() * 2).max(1) as u32;
            h.triangle_at_id(sub % n).map(up)
        }
        _ => None,
    }
}

pub(crate) struct Hooks<'a> {
    pub edges: &'a Edges,
    pub belts: &'a crate::belt::Belts,
}

impl PhysicsHooks for Hooks<'_> {
    fn modify_solver_contacts(&self, c: &mut ContactModificationContext) {
        self.edges.clamp(c);
        self.belts.modify_solver_contacts(c);
    }
}
