use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use deep_canvas_physics::golden::deep_hash;
use deep_physics_rapier::runner::Run;
use serde_json::{json, Map, Value};

const BASE_READINGS: &str = include_str!("base-readings.json");
const HOOP: &str = "hoop_in_a_ball";

struct Subject {
    key: String,
    world: Value,
    scene: Option<Value>,
    track: Option<Value>,
    steps: u64,
}

type Answer<'a> = &'a dyn Fn(&Value) -> Value;

fn answer_of(run: &Run) -> impl Fn(&Value) -> Value + '_ {
    move |call| run.answer(call).unwrap_or(Value::Null)
}

fn hoop_in_a_ball() -> Subject {
    let world = json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
        "gravity": [0, -9.81, 0], "mode": "dynamic",
        "capacity": {"bodies": 32, "shapes": 32, "joints": 4, "contacts": 128, "particles": 0},
        "contact_materials": {"rubber": {"friction": 0.8, "restitution": 0, "density": 1000}},
        "shapes": {"floor": {"kind": "box", "half": [30, 0.1, 30]}, "ball": {"kind": "sphere", "radius": 0.5}},
        "bodies": {
            "floor": {"kind": "static", "shapes": [{"shape": "floor", "contact_material": "rubber"}],
                      "pose": {"pos": [0, -0.1, 0]}},
            "hoop": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "rubber"}],
                     "pose": {"pos": [0, 0.5, 0]}, "sleep": false, "mass": 2,
                     "inertia": [0.25, 0.25, 0.5], "velocity": {"linear": [1, 0, 0]}}
        }
    });
    Subject { key: HOOP.into(), world, scene: None, track: None, steps: 240 }
}

fn kit_worlds(run: &Run) -> Vec<Subject> {
    let listed = answer_of(run)(&json!({"call": "behavior_fixtures"}));
    let mut seen: BTreeMap<String, usize> = BTreeMap::new();
    let mut out = Vec::new();
    for f in listed["fixtures"].as_array().into_iter().flatten() {
        let name = f["name"].as_str().unwrap_or_default().to_string();
        let n = seen.entry(name.clone()).or_default();
        *n += 1;
        let key = match *n {
            1 => format!("kit/{name}"),
            k => format!("kit/{name}#{k}"),
        };
        let track = f.get("track").filter(|t| t.as_array().is_some_and(|a| !a.is_empty())).cloned();
        out.push(Subject { key, world: f["world"].clone(), scene: None, track, steps: f["steps"].as_u64().unwrap_or(0) });
    }
    out
}

fn json_files_under(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for e in entries.flatten() {
        let p = e.path();
        if p.is_dir() {
            json_files_under(&p, out);
        } else if p.extension().is_some_and(|x| x == "json") {
            out.push(p);
        }
    }
}

fn recorded_goldens() -> Vec<Subject> {
    let evidence = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../docs/evidence");
    let mut files = Vec::new();
    json_files_under(&evidence, &mut files);
    files.sort();
    let mut out = Vec::new();
    for file in files {
        let Some(doc) = std::fs::read_to_string(&file).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) else {
            continue;
        };
        let Some(hashes) = doc.pointer("/golden/step_hashes").and_then(Value::as_array) else { continue };
        let Some(world) = doc.get("world").filter(|w| w.is_object() || w.is_string()) else { continue };
        let rel = file.strip_prefix(&evidence).unwrap_or(&file).to_string_lossy().replace('\\', "/");
        out.push(Subject {
            key: format!("golden/{rel}"),
            world: world.clone(),
            scene: doc.get("scene").cloned(),
            track: doc.get("track").cloned(),
            steps: doc["steps"].as_u64().unwrap_or(hashes.len().saturating_sub(1) as u64),
        });
    }
    out
}

fn call_for(kind: &str, s: &Subject) -> Value {
    let mut call = json!({"call": kind, "world": s.world});
    if kind == "bake" {
        call["steps"] = json!(s.steps);
        call["read"] = json!([]);
    }
    if let Some(scene) = &s.scene {
        call["scene"] = scene.clone();
    }
    if let Some(track) = &s.track {
        call["track"] = track.clone();
    }
    call
}

fn issues_of(checked: &Value) -> Vec<Value> {
    let issues = checked["issues"].as_array().into_iter().flatten();
    issues.map(|i| json!([i["code"], i["severity"], i["path"]])).collect()
}

fn digest(v: &Value) -> String {
    deep_hash(&serde_json::to_vec(v).unwrap_or_default())
}

fn reading(answer: Answer<'_>, s: &Subject) -> String {
    let checked = answer(&call_for("check", s));
    let baked = answer(&call_for("bake", s));
    let check = json!([checked["ok"], checked["code"], issues_of(&checked)]);
    let steps = match baked["ok"] == true {
        true => baked["step_hashes"].clone(),
        false => json!(["refused", baked["code"], baked["issues"]]),
    };
    format!("{} {}", digest(&check), digest(&steps))
}

fn refused_or_unstepped(answer: Answer<'_>, s: &Subject) -> Option<String> {
    let checked = answer(&call_for("check", s));
    let errors: Vec<Value> = issues_of(&checked).into_iter().filter(|i| i[1] == "error").collect();
    if checked["ok"] != true || !errors.is_empty() {
        return Some(format!("{} does not check clean: {checked}", s.key));
    }
    let baked = answer(&call_for("bake", s));
    let stepped = baked["step_hashes"].as_array().map_or(0, Vec::len) as u64;
    if baked["ok"] != true || stepped != s.steps + 1 {
        return Some(format!("{} does not step {} steps: {}", s.key, s.steps, baked));
    }
    None
}

fn readings_of(answer: Answer<'_>, subjects: &[Subject]) -> Map<String, Value> {
    subjects.iter().map(|s| (s.key.clone(), json!(reading(answer, s)))).collect()
}

fn differences_from_base(answer: Answer<'_>, subjects: &[Subject], base: &Map<String, Value>) -> Vec<String> {
    let mut out = Vec::new();
    for s in subjects {
        match base.get(&s.key) {
            Some(was) => {
                let now = reading(answer, s);
                if was.as_str() != Some(now.as_str()) {
                    out.push(format!("{}: at the base {was}, now {now}", s.key));
                }
            }
            None => out.extend(refused_or_unstepped(answer, s)),
        }
    }
    out
}

fn base_readings() -> Option<Map<String, Value>> {
    let seed: Value = serde_json::from_str(BASE_READINGS).expect("base-readings.json is JSON");
    seed["readings"].as_object().cloned()
}

fn every_subject(run: &Run) -> Vec<Subject> {
    let mut all = kit_worlds(run);
    all.extend(recorded_goldens());
    all.push(hoop_in_a_ball());
    all
}

fn goldens_and_the_hoop() -> Vec<Subject> {
    let mut some = recorded_goldens();
    some.push(hoop_in_a_ball());
    some
}

fn check_refusing_a_flat_plate(run: &Run) -> impl Fn(&Value) -> Value + '_ {
    move |call| {
        let mut reply = run.answer(call).unwrap_or(Value::Null);
        if call["call"] != "check" {
            return reply;
        }
        for (id, body) in call["world"]["bodies"].as_object().into_iter().flatten() {
            let Some(i) = body["inertia"].as_array().and_then(|a| a.iter().map(Value::as_f64).collect::<Option<Vec<f64>>>()) else {
                continue;
            };
            let largest = i.iter().cloned().fold(f64::MIN, f64::max);
            if i.len() == 3 && largest >= i.iter().sum::<f64>() - largest {
                let refusal = json!({"code": "out_of_range", "severity": "error", "path": format!("bodies/{id}/inertia")});
                match reply["issues"].as_array_mut() {
                    Some(issues) => issues.push(refusal),
                    None => reply["issues"] = json!([refusal]),
                }
            }
        }
        reply
    }
}

#[test]
fn ac3_every_kit_world_recorded_golden_and_the_hoop_check_and_step_as_at_the_merge_base() {
    let run = Run::new(None).expect("the runner");
    let answer = answer_of(&run);
    let subjects = every_subject(&run);
    let kit = subjects.iter().filter(|s| s.key.starts_with("kit/")).count();
    let goldens = subjects.iter().filter(|s| s.key.starts_with("golden/")).count();
    assert!(kit > 0 && goldens > 0, "the kit lists {kit} worlds and docs/evidence holds {goldens} recorded goldens");
    let hoop = hoop_in_a_ball();
    assert_eq!(refused_or_unstepped(&answer, &hoop), None, "the hoop inside a ball, a flat plate's moments, checks and steps");
    let Some(base) = base_readings() else {
        println!("READINGS {}", Value::Object(readings_of(&answer, &subjects)));
        panic!("BLOCKED: base-readings.json holds no readings; fill its `readings` from the READINGS line of a run at the base commit");
    };
    let differences = differences_from_base(&answer, &subjects, &base);
    assert!(differences.is_empty(), "{} of {} worlds differ from the merge base:\n{}", differences.len(), subjects.len(), differences.join("\n"));
}

#[test]
fn ac3_twin_a_runner_whose_step_hashes_round_to_1e6_differs_on_a_recorded_golden() {
    let real = Run::new(None).expect("the runner");
    let planted = Run::new(Some("hash_rounds_1e6")).expect("the planted runner");
    let subjects = goldens_and_the_hoop();
    let base = readings_of(&answer_of(&real), &subjects);
    let differences = differences_from_base(&answer_of(&planted), &subjects, &base);
    assert!(differences.iter().any(|d| d.starts_with("golden/")), "the planted runner passes the judge: {differences:?}");
}

#[test]
fn ac3_twin_a_check_that_refuses_a_flat_plate_differs_on_the_hoop() {
    let real = Run::new(None).expect("the runner");
    let subjects = goldens_and_the_hoop();
    let base = readings_of(&answer_of(&real), &subjects);
    let differences = differences_from_base(&check_refusing_a_flat_plate(&real), &subjects, &base);
    assert!(differences.iter().any(|d| d.starts_with(HOOP)), "the planted check passes the judge: {differences:?}");
}
