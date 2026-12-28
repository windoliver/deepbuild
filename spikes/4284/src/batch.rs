use std::sync::Mutex;
use std::time::{Duration, Instant};

use deep_canvas_physics::backend::{Backend, Targets};
use deep_canvas_physics::caps::RAPIER3D;
use deep_canvas_physics::doc::World;
use deep_canvas_physics::golden;
use deep_canvas_physics::motor::{self, Falls, Motors};
use deep_canvas_physics::occurrence;
use deep_canvas_physics::ring::{Kept, Ring};
use deep_canvas_physics::roles;
use deep_physics_rapier::runner::Run;
use deep_physics_rapier::Rapier;
use rapier3d::prelude::PhysicsWorld;
use serde_json::{json, Value};

use crate::{logic, worlds};

pub const PARTS: [&str; 7] = ["backend", "wrapper", "occurrences", "hash", "ring", "logic", "start"];

#[derive(Default, Clone)]
pub struct Copy {
    pub copy: u32,
    pub hashes: Vec<String>,
    pub ns: [u128; 7],
    pub whole_ns: u128,
    pub loop_ns: u128,
    pub shape: Option<[usize; 4]>,
}

pub struct Batch {
    pub world: String,
    pub way: String,
    pub threads: usize,
    pub copies: u32,
    pub steps: u64,
    pub shared: bool,
    pub at: u32,
}

fn checked(doc: &Value) -> (World, Rapier) {
    let w = deep_canvas_physics::check::check(doc, &RAPIER3D, &roles::TABLE)
        .unwrap_or_else(|e| panic!("the world checks: {e:?}"));
    let mut b = Rapier::default();
    b.build(&w).unwrap_or_else(|e| panic!("the world builds: {e:?}"));
    (w, b)
}

fn body_hash(world: &PhysicsWorld) -> String {
    let mut h = spike_4284_fixed::FNV_START;
    for (_, rb) in world.bodies.iter() {
        let p = rb.position();
        let words = [
            p.translation.x, p.translation.y, p.translation.z,
            p.rotation.x, p.rotation.y, p.rotation.z, p.rotation.w,
            rb.linvel().x, rb.linvel().y, rb.linvel().z,
            rb.angvel().x, rb.angvel().y, rb.angvel().z,
        ];
        for w in words {
            h = spike_4284_fixed::fnv(h, w.to_bits());
        }
    }
    format!("{h:016x}")
}

fn world_of(state: &[u8]) -> PhysicsWorld {
    let rest = state.strip_prefix(b"dpk1").expect("a dpk1 frame");
    let (&how, rest) = rest.split_first().expect("its encoding");
    let (len, rest) = rest.split_first_chunk::<4>().expect("its world's length");
    let body = &rest[..u32::from_le_bytes(*len) as usize];
    let plain = match how {
        1 => miniz_oxide::inflate::decompress_to_vec(body).expect("its world inflates"),
        _ => body.to_vec(),
    };
    postcard::from_bytes(&plain).expect("the built world loads")
}

fn direct(doc: &Value, steps: u64, out: &mut Copy) {
    let at = Instant::now();
    let (_, b) = checked(doc);
    let cp = b.checkpoint();
    let mut world = world_of(&cp.state);
    out.ns[6] += at.elapsed().as_nanos();
    for k in 1..=steps {
        let t = Instant::now();
        world.step();
        let d = t.elapsed().as_nanos();
        out.ns[0] += d;
        out.whole_ns += d;
        if k % worlds::EVERY == 0 {
            out.hashes.push(body_hash(&world));
        }
    }
    let dynamic = || world.bodies.iter().filter(|(_, rb)| rb.is_dynamic());
    out.shape = Some([
        dynamic().count(),
        world.impulse_joints.iter().count() + world.multibody_joints.iter().count(),
        world.bodies.iter().filter(|(_, rb)| rb.is_fixed()).count() + world.colliders.iter().filter(|(_, c)| c.parent().is_none()).count(),
        dynamic().filter(|(_, rb)| rb.is_sleeping()).count(),
    ]);
}

fn baked(doc: &Value, steps: u64, out: &mut Copy) {
    let run = Run::new(None).expect("a runner");
    let call = json!({"call": "bake", "world": doc, "steps": steps, "read": []});
    let at = Instant::now();
    let reply = run.answer(&call).expect("a reply");
    out.whole_ns += at.elapsed().as_nanos();
    assert_eq!(reply["ok"], json!(true), "the bake runs: {reply}");
    let hashes = reply["step_hashes"].as_array().expect("step hashes");
    for k in (worlds::EVERY..=steps).step_by(worlds::EVERY as usize) {
        out.hashes.push(hashes[k as usize].as_str().unwrap_or("").to_string());
    }
}

fn stepped(w: &World, b: &mut Rapier, steps: u64, out: &mut Copy) {
    let rank = occurrence::ranks(w);
    let motors = Motors::of(w, Falls::WithSpeed);
    let planted = deep_canvas_physics::Planted::default();
    let mut ring = Ring::new(w.checkpoint_every, w.checkpoint_budget);
    let mut rows = Vec::new();
    for k in 1..=steps {
        let t0 = Instant::now();
        let solved = b.solved();
        motor::step(b, w, motors, &[], &Targets::default()).expect("the step runs");
        let backend = b.solved() - solved;
        let t1 = Instant::now();
        rows.extend(occurrence::sorted(k as u32, b.occurrences(), &rank));
        let t2 = Instant::now();
        let hash = golden::step_hash(&b.canonical(), &b.joints(), planted);
        let t3 = Instant::now();
        if ring.due(k) {
            let cp = b.checkpoint();
            let deep_hash = golden::deep_hash(&cp.state);
            ring.offer(Kept { checkpoint: cp, deep_hash, step_hash: hash.clone() });
        }
        let t4 = Instant::now();
        let step = (t1 - t0).as_nanos();
        out.ns[0] += backend.as_nanos();
        out.ns[1] += step.saturating_sub(backend.as_nanos());
        out.ns[2] += (t2 - t1).as_nanos();
        out.ns[3] += (t3 - t2).as_nanos();
        out.ns[4] += (t4 - t3).as_nanos();
        out.whole_ns += (t4 - t0).as_nanos();
        if k % worlds::EVERY == 0 {
            out.hashes.push(hash);
        }
    }
    std::hint::black_box(rows);
}

fn looped(w: &World, b: &mut Rapier, steps: u64, out: &mut Copy) {
    let at = Instant::now();
    stepped(w, b, steps, out);
    out.loop_ns += at.elapsed().as_nanos();
}

fn parts(doc: &Value, steps: u64, out: &mut Copy) {
    let at = Instant::now();
    let (w, mut b) = checked(doc);
    out.ns[6] += at.elapsed().as_nanos();
    looped(&w, &mut b, steps, out);
}

fn played(doc: &Value, steps: u64, out: &mut Copy) {
    let piece = logic::piece(out.copy);
    out.ns[5] += logic::play(&piece, out.copy, steps).as_nanos();
    baked(doc, steps, out);
}

fn replica_parts(doc: &Value, steps: u64, out: &mut Copy) {
    let piece = logic::piece(out.copy);
    let one = logic::play(&piece, out.copy, 1);
    let all = logic::play(&piece, out.copy, steps);
    let at = Instant::now();
    let (w, mut b) = checked(doc);
    out.ns[6] += one.as_nanos() + at.elapsed().as_nanos();
    let logic = all.as_nanos().saturating_sub(one.as_nanos());
    out.ns[5] += logic;
    out.loop_ns += logic;
    looped(&w, &mut b, steps, out);
}

impl Batch {
    pub fn run(&self) -> Value {
        let docs: Vec<Value> = (self.at..self.at + self.copies)
            .map(|c| worlds::named(&self.world, c).unwrap_or_else(|| panic!("no world {}", self.world)))
            .collect();
        let buffer = Mutex::new(Value::Null);
        if self.shared {
            for d in &docs {
                *buffer.lock().expect("the buffer") = d.clone();
            }
        }
        let doc_of = |c: u32| match self.shared {
            true => buffer.lock().expect("the buffer").clone(),
            false => docs[(c - self.at) as usize].clone(),
        };
        let way: fn(&Value, u64, &mut Copy) = match self.way.as_str() {
            "backend" => direct,
            "wrapper" => baked,
            "wrapper_parts" => parts,
            "replica" => played,
            "replica_parts" => replica_parts,
            other => panic!("no way {other}"),
        };
        let at = Instant::now();
        let mut done: Vec<Copy> = std::thread::scope(|s| {
            let handles: Vec<_> = (0..self.threads)
                .map(|t| {
                    let doc_of = &doc_of;
                    s.spawn(move || {
                        let mine = (self.at..self.at + self.copies).filter(|c| *c as usize % self.threads == t);
                        mine.map(|c| {
                            let mut out = Copy { copy: c, ..Copy::default() };
                            way(&doc_of(c), self.steps, &mut out);
                            out
                        })
                        .collect::<Vec<_>>()
                    })
                })
                .collect();
            handles.into_iter().flat_map(|h| h.join().expect("a thread")).collect()
        });
        let wall = at.elapsed();
        done.sort_by_key(|c| c.copy);
        self.reply(&done, wall)
    }

    fn reply(&self, done: &[Copy], wall: Duration) -> Value {
        let steps = u128::from(self.steps) * done.len() as u128;
        let runs = done.len() as u128;
        let mean = |i: usize| {
            let total: u128 = done.iter().map(|c| c.ns[i]).sum();
            match PARTS[i] {
                "start" => total as f64 / runs as f64 / 1e3,
                _ => total as f64 / steps as f64 / 1e3,
            }
        };
        let parts: serde_json::Map<String, Value> =
            (0..PARTS.len()).map(|i| (PARTS[i].to_string(), json!(mean(i)))).collect();
        let whole: u128 = done.iter().map(|c| c.whole_ns).sum();
        let looped: u128 = done.iter().map(|c| c.loop_ns).sum();
        json!({
            "world": self.world, "way": self.way, "threads": self.threads, "copies": self.copies,
            "steps": self.steps, "shared": self.shared,
            "wall_s": wall.as_secs_f64(),
            "steps_per_s": steps as f64 / wall.as_secs_f64(),
            "step_us": parts.iter().filter(|(k, _)| *k != "start").map(|(_, v)| v.as_f64().unwrap_or(0.0)).sum::<f64>(),
            "parts_us": parts,
            "whole_us_per_run": whole as f64 / runs as f64 / 1e3,
            "whole_step_us": looped as f64 / steps as f64 / 1e3,
            "backend_rapier_us": done.iter().map(|c| c.ns[0]).sum::<u128>() as f64 / steps as f64 / 1e3,
            "shape": done.first().and_then(|c| c.shape).map(|[bodies, joints, fixed, asleep]| json!({"bodies": bodies, "joints": joints, "fixed": fixed, "asleep": asleep})),
            "hashes": done.iter().map(|c| json!({"copy": c.copy, "at": (1..=c.hashes.len()).map(|i| i as u64 * worlds::EVERY).collect::<Vec<_>>(), "hashes": c.hashes})).collect::<Vec<_>>()
        })
    }
}
