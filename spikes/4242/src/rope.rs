use std::time::Instant;

use deep_canvas_physics::backend::{Backend, State, Targets};
use deep_canvas_physics::caps::RAPIER3D;
use deep_canvas_physics::doc::World;
use deep_canvas_physics::motor::{self, Falls, Motors};
use deep_canvas_physics::roles;
use deep_physics_rapier::runner::Run;
use deep_physics_rapier::Rapier;
use serde_json::{json, Value};

use crate::fixture::*;

pub fn checked(doc: &Value) -> Result<(World, Rapier), String> {
    let w = deep_canvas_physics::check::check(doc, &RAPIER3D, &roles::TABLE)
        .map_err(|e| format!("the world is refused: {e:?}"))?;
    let mut b = Rapier::default();
    b.build(&w).map_err(|e| format!("the world doesn't build: {e:?}"))?;
    Ok((w, b))
}

fn sample(k: u64, s: &State, heavy: f64, particle_kg: f64) -> Sample {
    let body = |id: &str| s.bodies.iter().find(|b| b.id == id).expect("the body is read");
    let (h, l) = (body("heavy"), body("light"));
    let rope_energy = s.soft.iter().find(|x| x.id == "string").map_or(0.0, |rope| {
        rope.positions
            .iter()
            .zip(&rope.velocities)
            .map(|(x, v)| particle_kg * (0.5 * (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) + G * x[1]))
            .sum()
    });
    Sample {
        step: k,
        heavy: h.pos,
        light: l.pos,
        heavy_v: h.linear,
        light_v: l.linear,
        energy: pair_energy(heavy, (h.pos, h.linear), (l.pos, l.linear)),
        rope_energy,
    }
}

pub fn play(doc: &Value, heavy: f64, particle_kg: f64) -> Result<Vec<Sample>, String> {
    let (w, mut b) = checked(doc)?;
    let motors = Motors::of(&w, Falls::WithSpeed);
    let mut samples = vec![sample(0, &b.read(), heavy, particle_kg)];
    for k in 1..=STEPS {
        motor::step(&mut b, &w, motors, &[], &Targets::default()).map_err(|e| format!("step {k} is refused: {e:?}"))?;
        samples.push(sample(k, &b.read(), heavy, particle_kg));
    }
    Ok(samples)
}

pub fn seek(doc: &Value, store: &str) -> Value {
    let run = Run::new(None).expect("a runner");
    let call = |extra: Value| {
        let mut c = json!({"world": doc, "steps": STEPS, "frame_rate": "120/1", "store": store});
        for (k, v) in extra.as_object().into_iter().flatten() {
            c[k] = v.clone();
        }
        run.answer(&c).expect("the runner answers")
    };
    let bake = call(json!({"call": "bake"}));
    let sought = call(json!({"call": "seek", "to": SEEK_TO, "play": 0}));
    let played = bake["step_hashes"][SEEK_TO as usize].clone();
    let last = sought["step_hashes"].as_array().and_then(|h| h.last()).cloned().unwrap_or(Value::Null);
    json!({"step": SEEK_TO, "play": played, "seek": last, "restored_from_step": sought["from"],
           "checkpoints": bake["checkpoints"].as_array().map(|c| c.iter().map(|x| x["step"].clone()).collect::<Vec<_>>()),
           "bake_ok": bake["ok"], "seek_ok": sought["ok"]})
}

pub fn time(doc: &Value, runs: u32) -> Result<Vec<u128>, String> {
    let mut each = Vec::new();
    for _ in 0..runs {
        let (w, mut b) = checked(doc)?;
        let motors = Motors::of(&w, Falls::WithSpeed);
        for _ in 0..STEPS {
            let t = Instant::now();
            motor::step(&mut b, &w, motors, &[], &Targets::default()).map_err(|e| format!("{e:?}"))?;
            each.push(t.elapsed().as_nanos());
        }
    }
    Ok(each)
}
