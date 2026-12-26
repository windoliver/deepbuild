use std::collections::BTreeMap;

use deep_canvas_physics::doc::{BodyKind, Pose, Read, Rot, Shape, World};
use deep_physics_rapier::source::{sourced, Assets};
use serde_json::{json, Map, Value};

pub(super) const BODY: &str = "OMI_physics_body";
pub(super) const SHAPE: &str = "OMI_physics_shape";

#[derive(Clone, Copy)]
pub(super) struct Rule {
    pub radius: bool,
    pub full_height: bool,
}

pub(super) struct Collider {
    pub shape: usize,
    pub pos: [f64; 3],
    pub rot: [f64; 4],
    pub trigger: bool,
}

pub(super) struct BodyOut {
    pub id: String,
    pub item: Option<String>,
    pub motion: Value,
    pub pos: [f64; 3],
    pub rot: [f64; 4],
    pub colliders: Vec<Collider>,
}

#[derive(Default)]
pub(super) struct Physics {
    pub shapes: Vec<Value>,
    pub bodies: Vec<BodyOut>,
    pub unwritten: Vec<Value>,
}

type Q = [f64; 4];

fn qmul(a: Q, b: Q) -> Q {
    [
        a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
        a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
        a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
        a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ]
}

fn turned(q: Q, p: [f64; 3]) -> [f64; 3] {
    let r = qmul(
        qmul(q, [p[0], p[1], p[2], 0.0]),
        [-q[0], -q[1], -q[2], q[3]],
    );
    [r[0], r[1], r[2]]
}

pub(super) fn quaternion(rot: &Rot) -> Q {
    let q = match rot {
        Rot::Quat(q) => *q,
        Rot::Deg(d) => [0, 1, 2]
            .map(|i| {
                let half = d[i].to_radians() / 2.0;
                let mut q = [0.0, 0.0, 0.0, half.cos()];
                q[i] = half.sin();
                q
            })
            .into_iter()
            .fold([0.0, 0.0, 0.0, 1.0], qmul),
    };
    let n = q.iter().map(|x| x * x).sum::<f64>().sqrt();
    if n == 0.0 {
        [0.0, 0.0, 0.0, 1.0]
    } else {
        q.map(|x| x / n)
    }
}

pub(super) fn shape_json(shape: &Shape, rule: Rule) -> Option<Value> {
    let round = |r: f64, mid: f64, capsule: bool| {
        let height = if capsule && rule.full_height {
            mid + 2.0 * r
        } else {
            mid
        };
        let mut v = json!({"radiusBottom": r, "radiusTop": r, "height": height});
        if rule.radius {
            v["radius"] = json!(r);
        }
        v
    };
    match shape {
        Shape::Box { half } => Some(json!({"type": "box", "box": {"size": half.map(|h| 2.0 * h)}})),
        Shape::Sphere { radius } => Some(json!({"type": "sphere", "sphere": {"radius": radius}})),
        Shape::Capsule {
            half_height,
            radius,
        } => Some(json!({"type": "capsule", "capsule": round(*radius, 2.0 * half_height, true)})),
        Shape::Cylinder {
            half_height,
            radius,
        } => {
            Some(json!({"type": "cylinder", "cylinder": round(*radius, 2.0 * half_height, false)}))
        }
        _ => None,
    }
}

fn motion(kind: BodyKind, mass: Option<f64>) -> Value {
    let word = match kind {
        BodyKind::Static => "static",
        BodyKind::Kinematic | BodyKind::Character => "kinematic",
        BodyKind::Dynamic => "dynamic",
    };
    let mut m = json!({"type": word});
    if let (Some(mass), BodyKind::Dynamic) = (mass, kind) {
        m["mass"] = json!(mass);
    }
    m
}

fn item_of(form: &Value, world: &World, body: &str) -> Option<String> {
    if form.pointer(&format!("/items/{body}")).is_some() {
        return Some(body.to_string());
    }
    world
        .outputs
        .values()
        .filter(|o| o.from == body && matches!(o.read, Read::Pose | Read::Position))
        .filter_map(|o| o.to.as_deref()?.strip_prefix("items/"))
        .map(|rest| rest.split('/').next().unwrap_or(rest).to_string())
        .next()
}

struct Placing<'a> {
    world: &'a World,
    rule: Rule,
    index: BTreeMap<String, usize>,
}

impl Placing<'_> {
    fn colliders(
        &mut self,
        out: &mut Physics,
        id: &str,
        at: ([f64; 3], Q),
        trigger: bool,
        into: &mut Vec<Collider>,
    ) {
        let Some(shape) = self.world.shapes.get(id) else {
            return;
        };
        if let Shape::Compound { children } = shape {
            for (child, pose) in children {
                let (pos, q) = (pose.pos, quaternion(&pose.rot));
                let placed = (add(at.0, turned(at.1, pos)), qmul(at.1, q));
                self.colliders(out, child, placed, trigger, into);
            }
            return;
        }
        let Some(json) = shape_json(shape, self.rule) else {
            out.unwritten.push(json!({"item": id, "what": format!("physics shape {id} is a kind OMI physics doesn't write here, so it is left out")}));
            return;
        };
        let next = out.shapes.len();
        let shape = *self.index.entry(id.to_string()).or_insert_with(|| {
            out.shapes.push(json);
            next
        });
        into.push(Collider {
            shape,
            pos: at.0,
            rot: at.1,
            trigger,
        });
    }
}

fn add(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

fn offset(p: &Pose) -> ([f64; 3], Q) {
    (p.pos, quaternion(&p.rot))
}

pub(super) fn read(form: &Value, from: &str, rule: Rule, stored: Assets<'_>) -> Physics {
    let form = &*sourced(form, stored);
    let mut out = Physics::default();
    for (id, doc) in form
        .get("worlds")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter(|(id, _)| id.as_str() == from)
    {
        let read = deep_physics_rapier::bound::expand(Some(form), doc)
            .ok()
            .and_then(|d| deep_canvas_physics::doc::read(&d).ok());
        let Some(world) = read else {
            out.unwritten.push(json!({"item": id, "what": format!("physics world {id} doesn't read, so no bodies are written from it")}));
            continue;
        };
        let mut placing = Placing {
            world: &world,
            rule,
            index: BTreeMap::new(),
        };
        for (name, body) in &world.bodies {
            let mut colliders = Vec::new();
            for used in &body.shapes {
                placing.colliders(
                    &mut out,
                    &used.shape,
                    offset(&used.offset),
                    used.sensor,
                    &mut colliders,
                );
            }
            out.bodies.push(BodyOut {
                id: name.clone(),
                item: item_of(form, &world, name),
                motion: motion(body.kind, body.mass),
                pos: body.pose.pos,
                rot: quaternion(&body.pose.rot),
                colliders,
            });
        }
    }
    out
}

pub(super) fn push_node(json: &mut Map<String, Value>, node: Value) -> usize {
    let nodes = json
        .entry("nodes")
        .or_insert_with(|| json!([]))
        .as_array_mut()
        .expect("nodes is an array");
    nodes.push(node);
    nodes.len() - 1
}

pub(super) fn child_of(json: &mut Map<String, Value>, parent: usize, child: usize) {
    if let Some(p) = json["nodes"].get_mut(parent) {
        let kids = p
            .as_object_mut()
            .expect("a node is an object")
            .entry("children")
            .or_insert_with(|| json!([]));
        if let Some(k) = kids.as_array_mut() {
            k.push(json!(child));
        }
    }
}

pub(super) fn scene_roots(json: &mut Map<String, Value>) -> &mut Vec<Value> {
    let scene = json["scene"].as_u64().unwrap_or(0) as usize;
    json["scenes"][scene]
        .as_object_mut()
        .expect("a scene is an object")
        .entry("nodes")
        .or_insert_with(|| json!([]))
        .as_array_mut()
        .expect("a scene's nodes are an array")
}

fn used(json: &mut Map<String, Value>, ext: &str) {
    let list = json
        .entry("extensionsUsed")
        .or_insert_with(|| json!([]))
        .as_array_mut()
        .expect("extensionsUsed is an array");
    if !list.iter().any(|e| e == ext) {
        list.push(json!(ext));
    }
}

pub(super) fn write(
    json: &mut Map<String, Value>,
    physics: &Physics,
    node_of: &BTreeMap<String, usize>,
    material_on_collider: bool,
) {
    if physics.bodies.is_empty() {
        return;
    }
    used(json, BODY);
    used(json, SHAPE);
    json.entry("extensions")
        .or_insert_with(|| json!({}))
        .as_object_mut()
        .expect("extensions is an object")
        .insert(SHAPE.into(), json!({"shapes": physics.shapes}));
    for body in &physics.bodies {
        let at = body.item.as_ref().and_then(|i| node_of.get(i)).copied();
        let (node, holder) = match at {
            Some(n) => {
                let named = json["nodes"][n]["name"]
                    .as_str()
                    .unwrap_or(&body.id)
                    .to_string();
                let mesh = json["nodes"][n]
                    .as_object_mut()
                    .and_then(|o| o.remove("mesh"));
                let holder = mesh.map(|mesh| {
                    push_node(json, json!({"name": format!("{named}_mesh"), "mesh": mesh}))
                });
                (n, holder)
            }
            None => {
                let n = push_node(
                    json,
                    json!({"name": body.id, "translation": body.pos, "rotation": body.rot}),
                );
                scene_roots(json).push(json!(n));
                (n, None)
            }
        };
        let mut own = json!({"motion": body.motion});
        let alone = match body.colliders.as_slice() {
            [c] if !material_on_collider && c.pos == [0.0; 3] && c.rot == [0.0, 0.0, 0.0, 1.0] => {
                Some(c)
            }
            _ => None,
        };
        if let Some(c) = alone {
            own[if c.trigger { "trigger" } else { "collider" }] = json!({"shape": c.shape});
        }
        json["nodes"][node]
            .as_object_mut()
            .expect("a node is an object")
            .entry("extensions")
            .or_insert_with(|| json!({}))[BODY] = own;
        let children: &[Collider] = if alone.is_some() {
            &[]
        } else {
            &body.colliders
        };
        let mut drawn_under = node;
        for (k, c) in children.iter().enumerate() {
            let role = if c.trigger { "trigger" } else { "collider" };
            let collider = json!({"name": format!("{}_{role}{k}", body.id), "translation": c.pos, "rotation": c.rot,
                       "extensions": {BODY: {role: {"shape": c.shape}}}});
            let child = push_node(json, collider);
            child_of(json, node, child);
            if material_on_collider && k == 0 {
                drawn_under = child;
            }
        }
        if let Some(h) = holder {
            child_of(json, drawn_under, h);
        }
    }
}

pub(super) fn extras(
    json: &mut Map<String, Value>,
    physics: &Physics,
    node_of: &BTreeMap<String, usize>,
) {
    for body in &physics.bodies {
        let node = match body.item.as_ref().and_then(|i| node_of.get(i)).copied() {
            Some(n) => n,
            None => {
                let n = push_node(
                    json,
                    json!({"name": body.id, "translation": body.pos, "rotation": body.rot}),
                );
                scene_roots(json).push(json!(n));
                n
            }
        };
        json["nodes"][node]["extras"]["collision"] = json!({"body": body.motion["type"]});
        let alone = body.colliders.len() == 1;
        for (k, c) in body.colliders.iter().enumerate() {
            let at = match alone && c.pos == [0.0; 3] && c.rot == [0.0, 0.0, 0.0, 1.0] {
                true => node,
                _ => {
                    let child = push_node(
                        json,
                        json!({"name": format!("{}_collider{k}", body.id), "translation": c.pos, "rotation": c.rot}),
                    );
                    child_of(json, node, child);
                    child
                }
            };
            json["nodes"][at]["extras"]["collision"]["shape"] = physics.shapes[c.shape].clone();
            if c.trigger {
                json["nodes"][at]["extras"]["collision"]["trigger"] = json!(true);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_body_of_two_colliders_held_in_extras_is_one_body_with_two_shapes() {
        let at = |x: f64| Collider {
            shape: 0,
            pos: [x, 0.0, 0.0],
            rot: [0.0, 0.0, 0.0, 1.0],
            trigger: false,
        };
        let physics = Physics {
            shapes: vec![json!({"type": "box", "box": {"size": [1.0, 1.0, 1.0]}})],
            bodies: vec![BodyOut {
                id: "crate_body".into(),
                item: Some("crate".into()),
                motion: json!({"type": "dynamic"}),
                pos: [0.0; 3],
                rot: [0.0, 0.0, 0.0, 1.0],
                colliders: vec![at(0.0), at(1.0)],
            }],
            unwritten: Vec::new(),
        };
        let mut json = json!({"scenes": [{"nodes": [0]}], "nodes": [{"name": "crate"}]})
            .as_object()
            .cloned()
            .unwrap_or_default();
        extras(
            &mut json,
            &physics,
            &BTreeMap::from([("crate".to_string(), 0)]),
        );
        let held: Vec<Value> = json["nodes"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|n| n["extras"]["collision"].clone())
            .collect();
        let count = |k: &str| held.iter().filter(|h| h.get(k).is_some()).count();
        assert_eq!(
            (count("body"), count("shape"), held[0]["body"].as_str()),
            (1, 2, Some("dynamic"))
        );
    }

    #[test]
    fn a_world_with_a_body_shaped_by_a_stored_mesh_writes_its_bodies() {
        let block = include_bytes!("../../../../../packages/jobs/game/fixtures/block.glb");
        let sha = deep_canvas::canon::sha256_hex(block);
        let stored = |s: &str| (s == sha).then(|| block.to_vec());
        let body = |shape: &str, y: f64| {
            json!({"kind": "static", "shapes": [{"shape": shape, "contact_material": "m"}],
                "pose": {"pos": [0, y, 0]}})
        };
        let form = json!({"items": {}, "worlds": {"yard": {
            "kind": "physics.world@1", "dimensions": 3, "step_rate": 60,
            "backend": {"name": "rapier3d", "version": "=0.36.1"},
            "capacity": {"bodies": 2, "shapes": 2, "joints": 0, "contacts": 8, "particles": 0},
            "contact_materials": {"m": {"density": 1000}},
            "shapes": {"slab": {"kind": "box", "half": [5, 0.5, 5]},
                "hull": {"kind": "convex", "from": {"asset": sha}}},
            "bodies": {"block": body("hull", 2.0), "floor": body("slab", -0.5)}
        }}});
        let rule = Rule {
            radius: false,
            full_height: false,
        };
        let written = read(&form, "yard", rule, &stored);
        let ids: Vec<&str> = written.bodies.iter().map(|b| b.id.as_str()).collect();
        assert_eq!(ids, ["block", "floor"], "{:?}", written.unwritten);
    }

    #[test]
    fn a_capsule_takes_its_full_height_and_radius_only_where_the_rule_says() {
        let capsule = Shape::Capsule {
            half_height: 0.6,
            radius: 0.3,
        };
        let spec = Rule {
            radius: false,
            full_height: false,
        };
        let full = Rule {
            radius: true,
            full_height: true,
        };
        let c = |r| shape_json(&capsule, r).expect("a capsule writes")["capsule"].clone();
        assert_eq!(
            c(spec),
            json!({"radiusBottom": 0.3, "radiusTop": 0.3, "height": 1.2})
        );
        let f = c(full);
        assert_eq!(f["radius"], json!(0.3));
        assert!((f["height"].as_f64().unwrap_or(0.0) - 1.8).abs() < 1e-12);
        let cylinder = Shape::Cylinder {
            half_height: 0.6,
            radius: 0.3,
        };
        let y = shape_json(&cylinder, full).expect("a cylinder writes");
        assert_eq!(y["cylinder"]["height"], json!(1.2));
        assert_eq!(y["cylinder"]["radius"], json!(0.3));
        let b = shape_json(
            &Shape::Box {
                half: [0.5, 1.0, 0.25],
            },
            spec,
        )
        .expect("a box writes");
        assert_eq!(b["box"]["size"], json!([1.0, 2.0, 0.5]));
    }
}
