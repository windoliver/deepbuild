mod engine;
mod fixture;
mod rope;
mod worlds;

use std::path::{Path, PathBuf};

use engine::Way;
use fixture::*;
use serde_json::{json, Value};

const COUPLING: Way = Way::Chain { damping: 0.0 };
const COUPLING_ENGINE_DAMPING: Way = Way::Chain { damping: 0.1 };
const WAYS: [&str; 3] = ["rope", "force", "coupling"];

fn arg(name: &str) -> Option<String> {
    let args: Vec<String> = std::env::args().collect();
    args.iter().position(|a| a == name).and_then(|i| args.get(i + 1).cloned())
}

fn rope_settings() -> worlds::Rope {
    let mut r = worlds::ROPE;
    let set = |name: &str, to: &mut f64| {
        if let Some(x) = arg(name).and_then(|x| x.parse().ok()) {
            *to = x;
        }
    };
    set("--hz", &mut r.stretch_hz);
    set("--kg", &mut r.particle_kg);
    set("--zeta", &mut r.stretch_damping);
    if let Some(x) = arg("--side").and_then(|x| x.parse().ok()) {
        r.side_edges = x;
    }
    if let Some(x) = arg("--arc").and_then(|x| x.parse().ok()) {
        r.arc_edges = x;
    }
    r
}

struct Worlds {
    dir: PathBuf,
    shown: String,
}

impl Worlds {
    fn path(&self, name: &str) -> PathBuf {
        self.dir.join(format!("{name}.json"))
    }

    fn shown(&self, name: &str) -> String {
        format!("{}/{name}.json", self.shown)
    }

    fn write(&self, name: &str, doc: &Value) {
        let text = serde_json::to_string_pretty(doc).expect("the world encodes") + "\n";
        std::fs::write(self.path(name), text).expect("the world is written");
    }

    fn read(&self, name: &str) -> Value {
        let text = std::fs::read_to_string(self.path(name)).expect("the world is read");
        serde_json::from_str(&text).expect("the world parses")
    }
}

fn pulley_name(way: &str, m1: f64) -> String {
    format!("{way}-{m1}-1")
}

fn write_worlds(w: &Worlds, r: &worlds::Rope) {
    std::fs::create_dir_all(&w.dir).expect("the worlds folder");
    for m1 in RATIOS {
        w.write(&pulley_name("rope", m1), &worlds::rope(m1, r));
        w.write(&pulley_name("force", m1), &worlds::pulley(m1, false));
        w.write(&pulley_name("coupling", m1), &worlds::pulley(m1, true));
    }
    w.write("plain-2-1", &worlds::plain(2.0));
    w.write("gear-force", &worlds::gear(false));
    w.write("gear-coupling", &worlds::gear(true));
}

fn engine_way(way: &str) -> Way {
    if way == "force" { Way::Force } else { COUPLING }
}

fn played(way: &str, doc: &Value, m1: f64, r: &worlds::Rope) -> Result<Vec<Sample>, String> {
    if way == "rope" {
        return rope::play(doc, m1, r.particle_kg);
    }
    Ok(engine::play(engine::pulley(engine_way(way), doc)).samples)
}

fn pulley(w: &Worlds, r: &worlds::Rope) -> Value {
    let mut rows = Vec::new();
    for way in WAYS {
        for m1 in RATIOS {
            let name = pulley_name(way, m1);
            let doc = w.read(&name);
            let head = json!({"way": way, "m1": m1, "m2": LIGHT, "world": w.shown(&name),
                              "ground": {"heavy": ground(Side::Heavy), "light": ground(Side::Light)}});
            let mut row = head.clone();
            match played(way, &doc, m1, r) {
                Ok(samples) => {
                    row["summary"] = summary(m1, &samples);
                    row["samples"] = Value::Array(samples.iter().map(Sample::json).collect());
                }
                Err(e) => row["refused"] = json!(e),
            }
            rows.push(row);
        }
    }
    Value::Array(rows)
}

fn gear_row(way: &str, w: &Worlds, damping: Way) -> Value {
    let name = format!("gear-{way}");
    let doc = w.read(&name);
    let sim = engine::gear(damping, &doc);
    let (ratio, inertias) = (sim.ratio, sim.inertias);
    let p = engine::play(sim);
    let samples: Vec<Value> = p
        .angles
        .iter()
        .enumerate()
        .map(|(k, a)| json!({"t": k as f64 / RATE, "a": a[0], "b": a[1]}))
        .collect();
    let drift = p.angles.iter().map(|a| (a[1] - ratio * a[0]).abs()).fold(0.0f64, f64::max);
    let alpha = fitted(&p.angles.iter().enumerate().map(|(k, a)| (k as f64 / RATE, a[1])).collect::<Vec<_>>());
    json!({"way": way, "world": w.shown(&name), "ratio": ratio, "torque": GEAR_TORQUE,
           "inertia_a": inertias[0], "inertia_b": inertias[1], "alpha_b": alpha, "worked_alpha_b": gear_answer(),
           "coupling_drift_rad": drift, "samples": samples})
}

fn gear(w: &Worlds) -> Value {
    let mut rows = vec![json!({"way": "rope", "cannot": "A rope over a peg of friction 0 turns no hinge: it slides over the peg without torque, so it can't join two hinges."})];
    rows.push(gear_row("force", w, Way::Force));
    rows.push(gear_row("coupling", w, COUPLING));
    let mut damped = gear_row("coupling", w, COUPLING_ENGINE_DAMPING);
    damped["note"] = json!("the same coupling with the engine's default articulation damping of 0.1 N·m·s/rad left on");
    rows.push(damped);
    Value::Array(rows)
}

fn seek(w: &Worlds) -> Value {
    let store = std::env::temp_dir().join(format!("spike-4242-store-{}", std::process::id()));
    let store = store.to_string_lossy().to_string();
    let mut rows = Vec::new();
    for m1 in RATIOS {
        let name = pulley_name("rope", m1);
        let mut row = rope::seek(&w.read(&name), &store);
        row["way"] = json!("rope");
        row["m1"] = json!(m1);
        row["world"] = json!(w.shown(&name));
        rows.push(row);
        for way in ["force", "coupling"] {
            let name = pulley_name(way, m1);
            let doc = w.read(&name);
            let (straight, sought, bytes) = engine::seek(|| engine::pulley(engine_way(way), &doc));
            rows.push(json!({"way": way, "m1": m1, "world": w.shown(&name), "restored_from_step": EVERY, "checkpoint_bytes": bytes,
                             "step": SEEK_TO, "play": straight, "seek": sought}));
        }
    }
    for (way, damping) in [("force", Way::Force), ("coupling", COUPLING)] {
        let doc = w.read(&format!("gear-{way}"));
        let (straight, sought, bytes) = engine::seek(|| engine::gear(damping, &doc));
        rows.push(json!({"way": way, "gear": true, "restored_from_step": EVERY, "checkpoint_bytes": bytes,
                         "step": SEEK_TO, "play": straight, "seek": sought}));
    }
    let _ = std::fs::remove_dir_all(&store);
    Value::Array(rows)
}

fn load() -> Value {
    let out = std::process::Command::new("sysctl").args(["-n", "vm.loadavg"]).output().ok();
    let text = out.map(|o| String::from_utf8_lossy(&o.stdout).to_string()).unwrap_or_default();
    let nums: Vec<f64> = text.split(|c: char| c.is_whitespace() || c == '{' || c == '}').filter_map(|x| x.parse().ok()).collect();
    json!(nums.first())
}

fn timed(way: &str, world: String, each: Result<Vec<u128>, String>, start: Value) -> Value {
    match each {
        Ok(mut each) => {
            let seconds = each.iter().sum::<u128>() as f64 / 1e9;
            let steps = each.len();
            each.sort_unstable();
            let at = |q: f64| each[((steps - 1) as f64 * q).round() as usize] as f64 / 1e3;
            json!({"way": way, "world": world, "steps": steps, "seconds": seconds,
                   "median_us": at(0.5), "p95_us": at(0.95), "load": {"start": start, "end": load()}})
        }
        Err(e) => json!({"way": way, "world": world, "refused": e}),
    }
}

fn time(w: &Worlds) -> Value {
    let runs: u32 = arg("--runs").and_then(|x| x.parse().ok()).unwrap_or(200);
    let m1 = 2.0;
    let mut rows = Vec::new();
    for way in WAYS {
        let name = pulley_name(way, m1);
        let doc = w.read(&name);
        let start = load();
        let each = if way == "rope" {
            rope::time(&doc, runs)
        } else {
            Ok(engine::time(|| engine::pulley(engine_way(way), &doc), runs))
        };
        rows.push(timed(way, w.shown(&name), each, start));
    }
    let plain = w.read("plain-2-1");
    let start = load();
    rows.push(timed("plain_wrapper", w.shown("plain-2-1"), rope::time(&plain, runs), start));
    let start = load();
    rows.push(timed("plain_engine", w.shown("plain-2-1"), Ok(engine::time_plain(&plain, runs)), start));
    Value::Array(rows)
}

fn sweep() -> Value {
    let mut rows = Vec::new();
    for particle_kg in [0.001, 0.01, 0.02, 0.035, 0.05, 0.1, 0.2] {
        for (side_edges, arc_edges) in [(25, 20), (10, 8), (6, 6), (4, 6), (3, 4), (2, 4)] {
            for stretch_damping in [0.0, 0.1, 1.0] {
                let r = worlds::Rope { particle_kg, stretch_damping, side_edges, arc_edges, ..worlds::ROPE };
                let runs: Vec<Value> = RATIOS
                    .iter()
                    .map(|&m1| match rope::play(&worlds::rope(m1, &r), m1, particle_kg) {
                        Ok(samples) => json!({"m1": m1, "summary": summary(m1, &samples)["run"]}),
                        Err(e) => json!({"m1": m1, "refused": e}),
                    })
                    .collect();
                rows.push(json!({"particle_kg": particle_kg, "particles": worlds::positions(&r).len(),
                                 "stretch_damping_ratio": stretch_damping, "runs": runs}));
            }
        }
    }
    Value::Array(rows)
}

fn main() {
    let part = std::env::args().nth(1).unwrap_or_else(|| "all".into());
    let dir = PathBuf::from(arg("--worlds").unwrap_or_else(|| "docs/spikes/4242/worlds".into()));
    let shown = arg("--shown").unwrap_or_else(|| dir.to_string_lossy().to_string());
    let w = Worlds { dir, shown };
    let r = rope_settings();
    if part == "all" || part == "worlds" || !Path::new(&w.path("gear-force")).exists() {
        write_worlds(&w, &r);
    }
    let mut out = json!({"rope": {"particle_kg": r.particle_kg, "stretch_hz": r.stretch_hz, "stretch_damping_ratio": r.stretch_damping,
                                  "particle_radius_m": PARTICLE_RADIUS, "particles": worlds::positions(&r).len()},
                         "hold_hz": engine::HOLD_HZ});
    let all = part == "all";
    if all || part == "pulley" {
        out["pulley"] = pulley(&w, &r);
    }
    if all || part == "gear" {
        out["gear"] = gear(&w);
    }
    if all || part == "seek" {
        out["seek"] = seek(&w);
    }
    if all || part == "time" {
        out["time"] = time(&w);
    }
    if part == "sweep" {
        out["sweep"] = sweep();
    }
    println!("{}", serde_json::to_string(&out).expect("the report encodes"));
}
