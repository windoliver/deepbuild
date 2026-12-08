use std::collections::BTreeMap;
use std::path::PathBuf;

use deep_canvas::canon::sha256_hex;
use deep_canvas_physics::kit;
use deep_physics_rapier::runner::Run;
use serde_json::{json, Value};

const CRITERION_3: &str = "#4240.30291390";
const RECORDED_GOLDENS: [&str; 2] = [
    "docs/evidence/2010/golden-macos.json",
    "docs/evidence/2012/golden-macos.json",
];
const BASE_READINGS: &str = include_str!("base-readings.json");

struct Document {
    name: String,
    world: Value,
    steps: u64,
    track: Value,
}

fn repo_file(path: &str) -> Value {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    serde_json::from_str(&std::fs::read_to_string(root.join(path)).unwrap()).unwrap()
}

fn recorded_hashes(golden: &Value) -> Vec<Value> {
    golden["golden"]["step_hashes"].as_array().unwrap().clone()
}

fn kit_and_golden_documents() -> Vec<Document> {
    let mut out: Vec<Document> = kit::all()
        .into_iter()
        .map(|f| Document {
            name: f.name,
            world: f.world,
            steps: f.steps,
            track: f.track,
        })
        .collect();
    for path in RECORDED_GOLDENS {
        let golden = repo_file(path);
        out.push(Document {
            name: path.to_string(),
            steps: recorded_hashes(&golden).len() as u64 - 1,
            world: golden["world"].clone(),
            track: Value::Null,
        });
    }
    out
}

fn no_further_law(_: &Value) -> Vec<Value> {
    Vec::new()
}

fn planted_solid_ball_law(doc: &Value) -> Vec<Value> {
    let mut out = Vec::new();
    for (id, b) in doc["bodies"].as_object().into_iter().flatten() {
        let (Some(moments), Some([only])) = (b["inertia"].as_array(), b["shapes"].as_array().map(Vec::as_slice)) else {
            continue;
        };
        let shape = &doc["shapes"][only["shape"].as_str().unwrap_or_default()];
        let Some(r) = shape["radius"].as_f64().filter(|_| shape["kind"] == "sphere") else {
            continue;
        };
        let density = doc["contact_materials"][only["contact_material"].as_str().unwrap_or_default()]["density"].as_f64();
        let Some(mass) = b["mass"].as_f64().or(density.map(|d| d * 4.0 / 3.0 * std::f64::consts::PI * r * r * r)) else {
            continue;
        };
        let bound = 0.4 * mass * r * r;
        if moments.iter().filter_map(Value::as_f64).any(|m| m > bound * (1.0 + 1e-6)) {
            out.push(json!(["out_of_range", format!("bodies/{id}/inertia")]));
        }
    }
    out
}

fn hashes_digest(hashes: &[Value]) -> String {
    let joined: Vec<&str> = hashes.iter().filter_map(Value::as_str).collect();
    sha256_hex(joined.join(",").as_bytes())[..16].to_string()
}

fn baked_hashes(run: &Run, d: &Document) -> Option<Vec<Value>> {
    let reply = run.answer(&json!({"call": "bake", "world": d.world, "steps": d.steps, "track": d.track}))?;
    (reply["ok"] == true).then(|| reply["step_hashes"].as_array().cloned()).flatten()
}

fn reading(run: &Run, d: &Document, further_law: &dyn Fn(&Value) -> Vec<Value>) -> Value {
    let checked = run.answer(&json!({"call": "check", "world": d.world})).unwrap();
    let mut issues: Vec<Value> = checked["issues"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|i| json!([i["code"], i["path"]]))
        .collect();
    let refused_further = further_law(&d.world);
    let stepped = refused_further.is_empty().then(|| baked_hashes(run, d)).flatten();
    issues.extend(refused_further);
    issues.sort_by_key(Value::to_string);
    json!({"issues": issues, "step_hashes": stepped.as_deref().map(hashes_digest)})
}

fn readings(further_law: &dyn Fn(&Value) -> Vec<Value>) -> BTreeMap<String, Value> {
    let run = Run::new(None).unwrap();
    kit_and_golden_documents()
        .iter()
        .map(|d| (d.name.clone(), reading(&run, d, further_law)))
        .collect()
}

fn differing_from_base(read: &BTreeMap<String, Value>) -> Vec<String> {
    let base: BTreeMap<String, Value> = serde_json::from_str(BASE_READINGS).unwrap();
    let names = base.keys().chain(read.keys()).collect::<std::collections::BTreeSet<_>>();
    names.into_iter().filter(|n| base.get(*n) != read.get(*n)).cloned().collect()
}

#[test]
fn every_kit_world_and_recorded_golden_checks_and_steps_as_at_the_merge_base() {
    let read = readings(&no_further_law);
    assert!(read.contains_key("roll_hoop_inertia"), "{CRITERION_3}: #2242's hoop is in the kit");
    assert_eq!(
        differing_from_base(&read),
        Vec::<String>::new(),
        "{CRITERION_3}: readings now {}",
        serde_json::to_string_pretty(&read).unwrap()
    );
}

fn goldens_off_their_recorded_check_or_hashes(run: &Run) -> Vec<String> {
    let documents = kit_and_golden_documents();
    let mut out = Vec::new();
    for path in RECORDED_GOLDENS {
        let golden = repo_file(path);
        let d = documents.iter().find(|d| d.name == path).unwrap();
        let checked = run.answer(&json!({"call": "check", "world": d.world})).unwrap();
        if checked["issues"] != json!([]) || baked_hashes(run, d) != Some(recorded_hashes(&golden)) {
            out.push(path.to_string());
        }
    }
    out
}

#[test]
fn every_recorded_golden_checks_clean_and_steps_to_its_recorded_hashes() {
    let run = Run::new(None).unwrap();
    assert_eq!(goldens_off_their_recorded_check_or_hashes(&run), Vec::<String>::new(), "{CRITERION_3}");
}

#[test]
fn planted_runner_hashing_floats_rounded_to_1e6_fails_the_recorded_goldens() {
    let run = Run::new(Some("hash_rounds_1e6")).unwrap();
    assert_eq!(goldens_off_their_recorded_check_or_hashes(&run), RECORDED_GOLDENS.to_vec(), "{CRITERION_3}");
}

#[test]
fn planted_reader_holding_moments_to_a_solid_ball_fails_the_kit_reading_on_the_hoop() {
    let read = readings(&planted_solid_ball_law);
    let differing = differing_from_base(&read);
    assert!(differing.contains(&"roll_hoop_inertia".to_string()), "{CRITERION_3}: planted reader differs only on {differing:?}");
    assert_eq!(read["roll_hoop_inertia"]["step_hashes"], Value::Null, "{CRITERION_3}");
}
