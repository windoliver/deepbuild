use deep_canvas_physics::backend::{Backend, Canonical, Targets};
use deep_canvas_physics::check::check;
use deep_canvas_physics::roles::TABLE;
use deep_physics_rapier::Rapier;
use serde_json::{json, Map, Value};

const BEFORE: u64 = 120;
const AFTER: u64 = 120;

fn world(seed: u64, parts: Value) -> Value {
    let mut doc = json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
                         "gravity": [0, -9.81, 0], "seed": seed, "mode": "dynamic",
                         "backend": {"name": "rapier3d", "version": "=0.36.1"}});
    for (k, v) in parts.as_object().expect("a world's parts are an object") {
        doc[k] = v.clone();
    }
    doc
}

fn awake_stack_5_8_5() -> Value {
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
    world(2009, json!({
        "solver": {"sleep": {"on": false}},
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
    world(4379, json!({
        "solver": {"sleep": {"on": false}},
        "capacity": {"bodies": 201, "shapes": 201, "joints": 0, "contacts": 8192, "particles": 0},
        "contact_materials": {"m": {"friction": 0.6, "restitution": 0.1, "density": 500}},
        "shapes": {"floor": {"kind": "box", "half": [10, 0.1, 10]}, "box": {"kind": "box", "half": [0.2, 0.2, 0.2]}},
        "bodies": bodies}))
}

fn scene(name: &str) -> Value {
    match name {
        "awake-pile" => awake_stack_5_8_5(),
        "moving" => moving_pile(),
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
    let doc = scene(name);
    let mut a = built(&doc);
    stepped(&mut a, BEFORE);
    let state = a.read();
    let asleep = state.bodies.iter().filter(|b| b.sleeping).count();
    let cp = a.checkpoint();
    let straight = trajectory(&mut a);
    let rollback = a.restore(&cp).map_err(|r| r.what).map(|()| trajectory(&mut a));
    let mut fresh = built(&doc);
    let fresh = fresh.restore(&cp).map_err(|r| r.what).map(|()| trajectory(&mut fresh));
    let judged = |r: Result<Bits, String>| match r {
        Ok(t) => json!({"restored": true, "difference": first_difference(&straight, &t)}),
        Err(what) => json!({"restored": false, "what": what}),
    };
    json!({"scene": name, "step": cp.step, "steps_after": AFTER, "bodies": state.bodies.len(), "asleep": asleep,
           "state_bytes": cp.state.len(), "rollback": judged(rollback), "fresh": judged(fresh)})
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let out = match args.iter().map(String::as_str).collect::<Vec<_>>().as_slice() {
        ["facts", name] => facts(name),
        other => panic!("probe: unknown arguments {other:?}"),
    };
    println!("{out}");
}
