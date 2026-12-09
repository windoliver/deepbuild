use std::hint::black_box;
use std::time::Instant;

use deep_canvas_physics::backend::{Backend, Targets};
use deep_canvas_physics::check::check;
use deep_canvas_physics::roles::TABLE;
use deep_physics_rapier::Rapier;
use serde_json::{json, Map, Value};

const BEFORE: u64 = 120;
const WARM: usize = 5;
const ROUNDS: usize = 50;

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
    json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
           "gravity": [0, -9.81, 0], "seed": 2009, "mode": "dynamic",
           "backend": {"name": "rapier3d", "version": "=0.36.1"},
           "capacity": {"bodies": 201, "shapes": 201, "joints": 0, "contacts": 3200, "particles": 0},
           "contact_materials": {"crate": {"friction": 0.6, "restitution": 0, "density": 500},
                                 "ground": {"friction": 0.6, "restitution": 0, "density": 1000}},
           "shapes": {"floor": {"kind": "box", "half": [30, 0.1, 30]}, "crate": {"kind": "box", "half": [half, half, half]}},
           "bodies": bodies, "checkpoint": {"every": 60}, "parallel_islands": false})
}

fn stepped_pile() -> Rapier {
    let doc = stack_5_8_5();
    let mut b = Rapier::default();
    let w = check(&doc, b.caps(), &TABLE).unwrap_or_else(|e| {
        panic!("the pile checks: {}", e.into_iter().map(|r| r.what).collect::<Vec<_>>().join("; "))
    });
    b.build(&w).unwrap_or_else(|e| {
        panic!("the pile builds: {}", e.into_iter().map(|r| r.what).collect::<Vec<_>>().join("; "))
    });
    for _ in 0..BEFORE {
        b.step(&[], &Targets::default()).unwrap_or_else(|r| panic!("the pile steps: {}", r.what));
    }
    b
}

fn roundtrips(times: usize) -> Value {
    let mut b = stepped_pile();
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
    json!({"scene": "pile", "times": times, "rounds": ROUNDS, "median_ms": ms[ROUNDS / 2], "ms": ms})
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let out = match args.iter().map(String::as_str).collect::<Vec<_>>().as_slice() {
        ["time", times] => roundtrips(times.parse().expect("probe: a count of roundtrips")),
        other => panic!("probe: unknown arguments {other:?}"),
    };
    println!("{out}");
}
