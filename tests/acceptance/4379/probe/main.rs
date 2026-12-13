use std::time::Instant;

use deep_canvas_physics::backend::{Backend, Checkpoint, Targets};
use deep_canvas_physics::doc;
use deep_physics_rapier::Rapier;
use serde_json::{json, Value};

fn built(world: &Value) -> Rapier {
    let w = doc::read(world).unwrap_or_else(|e| panic!("the world reads: {e:?}"));
    let mut b = Rapier::default();
    b.build(&w).unwrap_or_else(|e| panic!("the world builds: {e:?}"));
    b
}

fn stepped(b: &mut Rapier, steps: u64) {
    let targets = Targets::default();
    for k in 0..steps {
        b.step(&[], &targets).unwrap_or_else(|e| panic!("step {k} runs: {e:?}"));
    }
}

fn bits(b: &Rapier) -> Vec<(String, Vec<u32>)> {
    b.canonical().into_iter().map(|c| (c.id, c.values.iter().map(|v| v.to_bits()).collect())).collect()
}

#[cfg(feature = "json-base64")]
fn encoded(cp: Checkpoint) -> Vec<u8> {
    use base64::Engine;
    json!({"step": cp.step, "backend": {"name": cp.backend, "version": cp.version}, "features": cp.features,
           "state": base64::engine::general_purpose::STANDARD.encode(&cp.state)})
    .to_string()
    .into_bytes()
}

#[cfg(feature = "json-base64")]
fn decoded(bytes: &[u8], _: &Checkpoint) -> Checkpoint {
    use base64::Engine;
    let v: Value = serde_json::from_slice(bytes).expect("the checkpoint's JSON parses");
    Checkpoint {
        backend: v["backend"]["name"].as_str().expect("backend").into(),
        version: v["backend"]["version"].as_str().expect("version").into(),
        features: v["features"].as_array().expect("features").iter().map(|f| f.as_str().expect("feature").into()).collect(),
        step: v["step"].as_u64().expect("step"),
        state: base64::engine::general_purpose::STANDARD.decode(v["state"].as_str().expect("state")).expect("the state decodes"),
    }
}

#[cfg(not(feature = "json-base64"))]
fn encoded(cp: Checkpoint) -> Vec<u8> {
    cp.state
}

#[cfg(not(feature = "json-base64"))]
fn decoded(bytes: &[u8], template: &Checkpoint) -> Checkpoint {
    Checkpoint { state: bytes.to_vec(), ..template.clone() }
}

fn step_times(world: &Value, steps: u64) -> Value {
    let mut b = built(world);
    let targets = Targets::default();
    let mut us = Vec::with_capacity(steps as usize);
    for k in 0..steps {
        let at = Instant::now();
        b.step(&[], &targets).unwrap_or_else(|e| panic!("step {k} runs: {e:?}"));
        us.push(at.elapsed().as_secs_f64() * 1e6);
    }
    json!({"step_us": us})
}

fn checkpoint_cost(world: &Value, steps: u64, repeat: usize) -> Value {
    let mut b = built(world);
    stepped(&mut b, steps);
    let want = bits(&b);
    let template = b.checkpoint();
    let (mut checkpoint_us, mut restore_us, mut bytes) = (Vec::new(), Vec::new(), 0usize);
    let (mut restored_same, mut continues_same) = (true, true);
    let mut onward = built(world);
    stepped(&mut onward, steps + 1);
    let next = bits(&onward);
    for _ in 0..repeat {
        let mut fresh = built(world);
        let at = Instant::now();
        let frame = encoded(b.checkpoint());
        let mid = Instant::now();
        let cp = decoded(&frame, &template);
        let restored = fresh.restore(&cp);
        let end = Instant::now();
        restored.unwrap_or_else(|e| panic!("the checkpoint restores: {e:?}"));
        checkpoint_us.push((mid - at).as_secs_f64() * 1e6);
        restore_us.push((end - mid).as_secs_f64() * 1e6);
        bytes = frame.len();
        restored_same &= bits(&fresh) == want;
        stepped(&mut fresh, 1);
        continues_same &= bits(&fresh) == next;
    }
    json!({"step": steps, "bytes": bytes, "checkpoint_us": checkpoint_us, "restore_us": restore_us,
           "restored_same": restored_same, "continues_same": continues_same})
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let world: Value = serde_json::from_str(&std::fs::read_to_string(&args[2]).expect("the world file reads")).expect("the world is JSON");
    let n = |i: usize| args[i].parse::<u64>().expect("a whole number");
    let reply = match args[1].as_str() {
        "steps" => step_times(&world, n(3)),
        "cost" => checkpoint_cost(&world, n(3), n(4) as usize),
        other => panic!("no mode {other}"),
    };
    println!("{reply}");
}
