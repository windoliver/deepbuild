use serde_json::{json, Map, Value};

use crate::fixture::*;

#[derive(Clone, Copy)]
pub struct Rope {
    pub particle_kg: f64,
    pub stretch_hz: f64,
    pub stretch_damping: f64,
    pub side_edges: usize,
    pub arc_edges: usize,
}

pub const ROPE: Rope = Rope {
    particle_kg: 0.02,
    stretch_hz: 120.0,
    stretch_damping: 0.0,
    side_edges: 3,
    arc_edges: 4,
};

pub fn positions(r: &Rope) -> Vec<[f64; 3]> {
    let mut out = Vec::new();
    let (h, l) = (start(Side::Heavy), start(Side::Light));
    for i in 0..r.side_edges {
        let f = i as f64 / r.side_edges as f64;
        out.push([h[0], h[1] + f * DROP, 0.0]);
    }
    for i in 0..r.arc_edges {
        let a = std::f64::consts::PI * (1.0 - i as f64 / r.arc_edges as f64);
        out.push([HALF_APART * a.cos(), PULLEY_Y + HALF_APART * a.sin(), 0.0]);
    }
    for i in 0..=r.side_edges {
        let f = i as f64 / r.side_edges as f64;
        out.push([l[0], PULLEY_Y - f * DROP, 0.0]);
    }
    out
}

fn base(mode: &str) -> Value {
    json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": RATE, "substeps": SUBSTEPS,
           "gravity": [0.0, -G, 0.0], "seed": 4242, "mode": mode,
           "capacity": {"bodies": 8, "shapes": 8, "joints": 8, "contacts": 1024, "particles": 1024},
           "checkpoint": {"every": EVERY}})
}

fn pulley_parts(heavy: f64) -> Value {
    let weight = |m: f64, side: Side| {
        json!({"kind": "dynamic", "pose": {"pos": start(side)}, "mass": m, "sleep": false,
               "shapes": [{"shape": "weight", "contact_material": "weight", "member": ["weights"], "collides": ["weights", "peg"]}]})
    };
    json!({"collision_groups": ["weights", "peg", "string"],
           "contact_materials": {
               "weight": {"friction": 0.0, "restitution": 0.0, "density": 1000},
               "peg": {"friction": 0.0, "restitution": 0.0, "density": 1000},
               "string": {"friction": 0.0, "restitution": 0.0, "density": 1000}},
           "shapes": {
               "weight": {"kind": "sphere", "radius": RADIUS},
               "peg": {"kind": "cylinder", "half_height": 0.1, "radius": PEG_RADIUS}},
           "bodies": {
               "heavy": weight(heavy, Side::Heavy),
               "light": weight(LIGHT, Side::Light),
               "peg": {"kind": "static", "pose": {"pos": [0.0, PULLEY_Y, 0.0], "rot": [90.0, 0.0, 0.0]},
                       "shapes": [{"shape": "peg", "contact_material": "peg", "member": ["peg"]}]}}})
}

fn merged(mut w: Value, parts: Value) -> Value {
    for (k, v) in parts.as_object().into_iter().flatten() {
        w[k] = v.clone();
    }
    w
}

pub fn rope(heavy: f64, r: &Rope) -> Value {
    let points = positions(r);
    let last = (points.len() - 1).to_string();
    let mut pinned = Map::new();
    pinned.insert("0".into(), json!("heavy"));
    pinned.insert(last, json!("light"));
    let soft = json!({"string": {"kind": "soft@1", "shape": "rope", "positions": points, "edges": "chain",
                                 "masses": {"default": r.particle_kg}, "pinned_to": pinned,
                                 "stretch": {"hz": r.stretch_hz, "damping_ratio": r.stretch_damping},
                                 "bend": {"hz": 1.0, "damping_ratio": 0.0},
                                 "tension_only": true, "particle_radius": PARTICLE_RADIUS,
                                 "contact_material": "string", "collision_group": "string"}});
    merged(merged(base("dynamic"), pulley_parts(heavy)), json!({"soft": soft}))
}

pub fn pulley(heavy: f64, articulated: bool) -> Value {
    let mut joint = json!({"kind": "pulley", "a": "heavy", "b": "light", "ratio": 1.0,
                           "pulley": {"ground_a": ground(Side::Heavy), "ground_b": ground(Side::Light)}});
    if articulated {
        joint["articulated"] = json!(true);
    }
    merged(merged(base("dynamic"), pulley_parts(heavy)), json!({"joints": {"pulley": joint}}))
}

pub fn plain(heavy: f64) -> Value {
    let mut w = merged(base("dynamic"), pulley_parts(heavy));
    w["bodies"].as_object_mut().expect("bodies").remove("peg");
    w
}

pub fn gear(articulated: bool) -> Value {
    let disc = |d: Disc, shape: &str| {
        json!({"kind": "dynamic", "pose": {"pos": d.at}, "mass": d.mass, "sleep": false,
               "shapes": [{"shape": shape, "contact_material": "m"}]})
    };
    let hinge = |body: &str, d: Disc| {
        let mut j = json!({"kind": "hinge", "a": "world", "b": body,
                           "frame_a": {"anchor": d.at, "axis": [0, 1, 0]},
                           "frame_b": {"anchor": [0, 0, 0], "axis": [0, 1, 0]}});
        if articulated {
            j["articulated"] = json!(true);
        }
        j
    };
    let mut first = hinge("driver", DRIVER);
    first["motor"] = json!({"mode": "velocity", "target": 1.0e5, "max_torque": GEAR_TORQUE});
    merged(base("dynamic"), json!({
        "contact_materials": {"m": {"friction": 0.0, "restitution": 0.0, "density": 1000}},
        "shapes": {"driver": {"kind": "cylinder", "half_height": DISC_HALF_HEIGHT, "radius": DRIVER.radius},
                   "driven": {"kind": "cylinder", "half_height": DISC_HALF_HEIGHT, "radius": DRIVEN.radius}},
        "bodies": {"driver": disc(DRIVER, "driver"), "driven": disc(DRIVEN, "driven")},
        "joints": {"first": first, "second": hinge("driven", DRIVEN),
                   "gear": {"kind": "gear", "of": ["first", "second"], "ratio": GEAR_RATIO}}}))
}
