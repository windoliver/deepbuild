use std::hint::black_box;
use std::time::Instant;

use deep_canvas_physics::backend::{Backend, Canonical, Targets};
use deep_canvas_physics::check::check;
use deep_canvas_physics::roles::TABLE;
use deep_physics_rapier::Rapier;
use serde_json::{json, Map, Value};

const AFTER: u64 = 120;
const WARM: usize = 5;
const ROUNDS: usize = 50;

fn world(seed: u64, step_rate: u64, parts: Value) -> Value {
    let mut doc = json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": step_rate, "substeps": 4,
                         "gravity": [0, -9.81, 0], "seed": seed, "mode": "dynamic",
                         "backend": {"name": "rapier3d", "version": "=0.36.1"}});
    for (k, v) in parts.as_object().expect("a world's parts are an object") {
        doc[k] = v.clone();
    }
    doc
}

fn stack_5_8_5() -> Value {
    let (half, pitch) = (0.25, 0.502);
    let mut bodies = Map::new();
    bodies.insert(
        "floor".into(),
        json!({"kind": "static", "shapes": [{"shape": "floor", "contact_material": "ground"}], "pose": {"pos": [0, -0.1, 0]}}),
    );
    for i in 0..5 {
        for j in 0..8 {
            for k in 0..5 {
                let pos = [(i as f64 - 2.0) * pitch, half + 2.0 * half * j as f64, (k as f64 - 2.0) * pitch];
                bodies.insert(
                    format!("box_{i:02}_{j:02}_{k:02}"),
                    json!({"kind": "dynamic", "shapes": [{"shape": "crate", "contact_material": "crate"}], "pose": {"pos": pos}}),
                );
            }
        }
    }
    world(2009, 120, json!({
        "capacity": {"bodies": 201, "shapes": 201, "joints": 0, "contacts": 3200, "particles": 0},
        "contact_materials": {"crate": {"friction": 0.6, "restitution": 0, "density": 500},
                              "ground": {"friction": 0.6, "restitution": 0, "density": 1000}},
        "shapes": {"floor": {"kind": "box", "half": [30, 0.1, 30]}, "crate": {"kind": "box", "half": [half, half, half]}},
        "bodies": bodies, "checkpoint": {"every": 60}, "parallel_islands": false}))
}

fn moving_pile() -> Value {
    let mut bodies = Map::new();
    bodies.insert(
        "floor".into(),
        json!({"kind": "static", "shapes": [{"shape": "floor", "contact_material": "m"}], "pose": {"pos": [0, -0.1, 0]}}),
    );
    for n in 0..200 {
        let (layer, cell) = (n / 25, n % 25);
        let shift = if layer % 2 == 0 { 0.0 } else { 0.11 };
        let x = (cell % 5) as f64 * 0.45 - 0.9 + shift;
        let z = (cell / 5) as f64 * 0.45 - 0.9 + shift;
        let y = 0.2 + layer as f64 * 0.7;
        bodies.insert(
            format!("box{n:03}"),
            json!({"kind": "dynamic", "shapes": [{"shape": "box", "contact_material": "m"}], "pose": {"pos": [x, y, z]}}),
        );
    }
    world(4379, 120, json!({
        "solver": {"sleep": {"on": false}},
        "capacity": {"bodies": 201, "shapes": 201, "joints": 0, "contacts": 8192, "particles": 0},
        "contact_materials": {"m": {"friction": 0.6, "restitution": 0.1, "density": 500}},
        "shapes": {"floor": {"kind": "box", "half": [10, 0.1, 10]}, "box": {"kind": "box", "half": [0.2, 0.2, 0.2]}},
        "bodies": bodies}))
}

fn portability_scene() -> Value {
    let mut bodies = Map::new();
    let mut joints = Map::new();
    bodies.insert(
        "ground".into(),
        json!({"kind": "static", "shapes": [{"shape": "ground", "contact_material": "m"}], "pose": {"pos": [0, -0.5, 0]}}),
    );
    for i in 0..6 {
        for j in 0..3 {
            for k in 0..6 {
                let jitter = (i as f32 * 0.013 + k as f32 * 0.017) % 0.05;
                let pos = [i as f32 * 1.05 - 3.0 + jitter, j as f32 * 1.05 + 0.55, k as f32 * 1.05 - 3.0 - jitter];
                bodies.insert(
                    format!("cube_{i}_{j}_{k}"),
                    json!({"kind": "dynamic", "shapes": [{"shape": "cube", "contact_material": "m"}], "pose": {"pos": pos}}),
                );
            }
        }
    }
    for i in 0..4 {
        let id = format!("link_{i}");
        bodies.insert(
            id.clone(),
            json!({"kind": "dynamic", "shapes": [{"shape": "bead", "contact_material": "m"}],
                   "pose": {"pos": [0.6 * (i + 1) as f64, 7.0, 0.0]}, "sleep": false}),
        );
        let (a, anchor) = if i == 0 { ("world".to_string(), [0.3, 7.0, 0.0]) } else { (format!("link_{}", i - 1), [0.3, 0.0, 0.0]) };
        joints.insert(
            format!("chain_{i}"),
            json!({"kind": "ball", "a": a, "b": id, "frame_a": {"anchor": anchor}, "frame_b": {"anchor": [-0.3, 0, 0]}}),
        );
    }
    for i in 0..6 {
        let id = format!("arm_{i}");
        bodies.insert(
            id.clone(),
            json!({"kind": "dynamic", "shapes": [{"shape": "rod", "contact_material": "m"}],
                   "pose": {"pos": [6.0, 4.2 + 0.4 * i as f64, 0.0]}, "sleep": false}),
        );
        let (a, anchor) = if i == 0 { ("world".to_string(), [6.0, 4.0, 0.0]) } else { (format!("arm_{}", i - 1), [0.0, 0.2, 0.0]) };
        joints.insert(
            format!("arm_joint_{i}"),
            json!({"kind": "ball", "a": a, "b": id, "frame_a": {"anchor": anchor}, "frame_b": {"anchor": [0, -0.2, 0]}, "articulated": true}),
        );
    }
    bodies.insert(
        "gate".into(),
        json!({"kind": "static", "shapes": [{"shape": "gate", "contact_material": "m", "sensor": true}], "pose": {"pos": [0, 4, 0]}}),
    );
    bodies.insert(
        "bullet".into(),
        json!({"kind": "dynamic", "shapes": [{"shape": "bullet", "contact_material": "m"}], "pose": {"pos": [-8, 2, 0.5]},
               "velocity": {"linear": [90, -20, 1]}, "ccd": true, "sleep": false}),
    );
    world(2012, 60, json!({
        "capacity": {"bodies": 121, "shapes": 121, "joints": 10, "contacts": 4096, "particles": 0},
        "contact_materials": {"m": {"friction": 0.5, "restitution": 0, "density": 1}},
        "shapes": {"ground": {"kind": "box", "half": [20, 0.5, 20]}, "cube": {"kind": "box", "half": [0.5, 0.5, 0.5]},
                   "bead": {"kind": "sphere", "radius": 0.25}, "rod": {"kind": "box", "half": [0.05, 0.2, 0.05]},
                   "gate": {"kind": "box", "half": [3, 0.5, 3]}, "bullet": {"kind": "sphere", "radius": 0.15}},
        "bodies": bodies, "joints": joints}))
}

fn scene(name: &str) -> (Value, u64) {
    match name {
        "pile" => (stack_5_8_5(), 120),
        "moving" => (moving_pile(), 120),
        "portability" => (portability_scene(), 60),
        other => panic!("probe: no scene {other}"),
    }
}

fn built(doc: &Value) -> Rapier {
    let mut b = Rapier::default();
    let w = check(doc, b.caps(), &TABLE).unwrap_or_else(|e| {
        panic!("the scene checks: {}", e.into_iter().map(|r| r.what).collect::<Vec<_>>().join("; "))
    });
    b.build(&w).unwrap_or_else(|e| {
        panic!("the scene builds: {}", e.into_iter().map(|r| r.what).collect::<Vec<_>>().join("; "))
    });
    b
}

fn stepped(b: &mut Rapier, steps: u64) {
    for _ in 0..steps {
        b.step(&[], &Targets::default()).unwrap_or_else(|r| panic!("the scene steps: {}", r.what));
    }
}

type Bits = Vec<Vec<(String, Vec<u32>)>>;

fn bits(cs: &[Canonical]) -> Vec<(String, Vec<u32>)> {
    cs.iter().map(|c| (c.id.clone(), c.values.iter().map(|v| v.to_bits()).collect())).collect()
}

fn trajectory(b: &mut Rapier) -> Bits {
    let mut out = vec![bits(&b.canonical())];
    for _ in 0..AFTER {
        stepped(b, 1);
        out.push(bits(&b.canonical()));
    }
    out
}

fn first_difference(straight: &Bits, restored: &Bits) -> Value {
    for (k, (a, r)) in straight.iter().zip(restored).enumerate() {
        if a.len() != r.len() {
            return json!({"after": k, "what": format!("{} bodies, the straight run's {}", r.len(), a.len())});
        }
        for ((id, va), (rid, vr)) in a.iter().zip(r) {
            if id != rid || va != vr {
                let i = va.iter().zip(vr).position(|(x, y)| x != y).unwrap_or(0);
                return json!({"after": k, "body": rid, "value": i,
                              "restored": vr.get(i).map(|v| f32::from_bits(*v)), "straight": va.get(i).map(|v| f32::from_bits(*v))});
            }
        }
    }
    if straight.len() != restored.len() {
        return json!({"after": straight.len().min(restored.len()), "what": "the runs' lengths differ"});
    }
    Value::Null
}

fn facts(name: &str) -> Value {
    let (doc, before) = scene(name);
    let mut a = built(&doc);
    stepped(&mut a, before);
    let cp = a.checkpoint();
    let straight = trajectory(&mut a);
    let rollback = a.restore(&cp).map_err(|r| r.what).map(|()| trajectory(&mut a));
    let mut fresh = built(&doc);
    let fresh = fresh.restore(&cp).map_err(|r| r.what).map(|()| trajectory(&mut fresh));
    let judged = |r: Result<Bits, String>| match r {
        Ok(t) => json!({"restored": true, "difference": first_difference(&straight, &t)}),
        Err(what) => json!({"restored": false, "what": what}),
    };
    json!({"scene": name, "step": cp.step, "steps_after": AFTER, "state_bytes": cp.state.len(),
           "rollback": judged(rollback), "fresh": judged(fresh)})
}

fn roundtrips(name: &str, times: usize) -> Value {
    let (doc, before) = scene(name);
    let mut b = built(&doc);
    stepped(&mut b, before);
    let mut once = |b: &mut Rapier| {
        let at = Instant::now();
        for _ in 0..times {
            let cp = black_box(b.checkpoint());
            b.restore(&cp).unwrap_or_else(|r| panic!("the scene restores: {}", r.what));
        }
        at.elapsed().as_secs_f64() * 1e3
    };
    for _ in 0..WARM {
        once(&mut b);
    }
    let mut ms: Vec<f64> = (0..ROUNDS).map(|_| once(&mut b)).collect();
    ms.sort_by(f64::total_cmp);
    json!({"scene": name, "times": times, "rounds": ROUNDS, "median_ms": ms[ROUNDS / 2], "ms": ms})
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let out = match args.iter().map(String::as_str).collect::<Vec<_>>().as_slice() {
        ["facts", name] => facts(name),
        ["time", name, times] => roundtrips(name, times.parse().expect("probe: a count of roundtrips")),
        other => panic!("probe: unknown arguments {other:?}"),
    };
    println!("{out}");
}
