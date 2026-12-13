use std::hint::black_box;
use std::time::Instant;

use deep_canvas_physics::backend::{Backend, Canonical, Checkpoint, Targets};
use deep_canvas_physics::check::check;
use deep_canvas_physics::roles::TABLE;
use deep_physics_rapier::Rapier;
use serde_json::{json, Value};

const BOXES: usize = 200;
const SETTLE: u64 = 120;
const AFTER: u64 = 120;
const WARM: usize = 5;
const ROUNDS: usize = 50;

fn pile() -> Value {
    let mut bodies = serde_json::Map::new();
    bodies.insert(
        "floor".into(),
        json!({"kind": "static", "shapes": [{"shape": "floor", "contact_material": "m"}], "pose": {"pos": [0, -0.1, 0]}}),
    );
    for n in 0..BOXES {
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
    json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
           "gravity": [0, -9.81, 0], "seed": 4379, "mode": "dynamic", "solver": {"sleep": {"on": false}},
           "capacity": {"bodies": BOXES + 1, "shapes": BOXES + 1, "joints": 0, "contacts": 8192, "particles": 0},
           "backend": {"name": "rapier3d", "version": "=0.36.1"},
           "contact_materials": {"m": {"friction": 0.6, "restitution": 0.1, "density": 500}},
           "shapes": {"floor": {"kind": "box", "half": [10, 0.1, 10]}, "box": {"kind": "box", "half": [0.2, 0.2, 0.2]}},
           "bodies": bodies})
}

fn built() -> Rapier {
    let mut b = Rapier::default();
    let w = check(&pile(), b.caps(), &TABLE).unwrap_or_else(|e| {
        panic!("the pile checks: {}", e.into_iter().map(|r| r.what).collect::<Vec<_>>().join("; "))
    });
    b.build(&w).unwrap_or_else(|e| {
        panic!("the pile builds: {}", e.into_iter().map(|r| r.what).collect::<Vec<_>>().join("; "))
    });
    b
}

fn stepped(b: &mut Rapier, steps: u64) {
    for _ in 0..steps {
        b.step(&[], &Targets::default()).unwrap_or_else(|r| panic!("the pile steps: {}", r.what));
    }
}

fn bits(cs: &[Canonical]) -> Vec<(String, Vec<u32>)> {
    cs.iter().map(|c| (c.id.clone(), c.values.iter().map(|v| v.to_bits()).collect())).collect()
}

fn trajectory(b: &mut Rapier) -> Vec<Vec<(String, Vec<u32>)>> {
    let mut out = vec![bits(&b.canonical())];
    for _ in 0..AFTER {
        stepped(b, 1);
        out.push(bits(&b.canonical()));
    }
    out
}

fn first_difference(straight: &[Vec<(String, Vec<u32>)>], restored: &[Vec<(String, Vec<u32>)>]) -> Value {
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

fn facts(stale: bool) -> Value {
    let mut a = built();
    stepped(&mut a, SETTLE - 1);
    let before = a.checkpoint();
    stepped(&mut a, 1);
    let cp = a.checkpoint();
    let loaded: &Checkpoint = if stale { &before } else { &cp };
    let straight = trajectory(&mut a);
    let rollback = a.restore(loaded).map_err(|r| r.what).map(|()| trajectory(&mut a));
    let mut fresh = built();
    let fresh = fresh.restore(loaded).map_err(|r| r.what).map(|()| trajectory(&mut fresh));
    let judged = |r: Result<Vec<Vec<(String, Vec<u32>)>>, String>| match r {
        Ok(t) => json!({"restored": true, "difference": first_difference(&straight, &t)}),
        Err(what) => json!({"restored": false, "what": what}),
    };
    json!({"bodies": BOXES, "step": cp.step, "steps_after": AFTER, "state_bytes": cp.state.len(),
           "rollback": judged(rollback), "fresh": judged(fresh)})
}

fn roundtrips(times: usize) -> Value {
    let mut b = built();
    stepped(&mut b, SETTLE);
    let mut once = |b: &mut Rapier| {
        let at = Instant::now();
        for _ in 0..times {
            let cp = black_box(b.checkpoint());
            b.restore(&cp).unwrap_or_else(|r| panic!("the pile restores: {}", r.what));
        }
        at.elapsed().as_secs_f64() * 1e3
    };
    for _ in 0..WARM {
        once(&mut b);
    }
    let mut ms: Vec<f64> = (0..ROUNDS).map(|_| once(&mut b)).collect();
    ms.sort_by(f64::total_cmp);
    json!({"bodies": BOXES, "rounds": ROUNDS, "median_ms": ms[ROUNDS / 2], "ms": ms})
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let out = match args.iter().map(String::as_str).collect::<Vec<_>>().as_slice() {
        ["facts"] => facts(false),
        ["facts", "--plant", "stale"] => facts(true),
        ["time"] => roundtrips(1),
        ["time", "--plant", "sixfold"] => roundtrips(6),
        other => panic!("probe: unknown arguments {other:?}"),
    };
    println!("{out}");
}
