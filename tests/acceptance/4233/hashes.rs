use std::path::PathBuf;

use deep_canvas::canon::sha256_hex;
use deep_canvas_physics::kit;
use deep_physics_rapier::runner::Run;
use serde_json::{json, Map, Value};

const AC3: &str = "AC3 #4233.a02808c0";
const BASE_READINGS: &str = include_str!("base-readings.json");
const GOLDENS: [&str; 2] = ["docs/evidence/2010/golden-macos.json", "docs/evidence/2012/golden-macos.json"];

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn sets_friction_static(world: &Value) -> bool {
    world["contact_materials"]
        .as_object()
        .is_some_and(|m| m.values().any(|v| v.get("friction_static").is_some()))
}

fn baked_reading(run: &Run, world: &Value, track: &Value, steps: u64) -> String {
    let call = json!({"call": "bake", "world": world, "track": track, "steps": steps});
    let reply = run.answer(&call).unwrap_or_else(|| json!({"ok": false, "code": "not_taken"}));
    if reply["ok"] == true {
        let hashes = Value::Array(reply["step_hashes"].as_array().cloned().unwrap_or_default());
        format!("hashes {}", sha256_hex(hashes.to_string().as_bytes()))
    } else {
        format!("refused {}", sha256_hex(reply.to_string().as_bytes()))
    }
}

fn worlds_without_friction_static() -> Vec<(String, Value, Value, u64)> {
    let mut out: Vec<(String, Value, Value, u64)> = kit::all()
        .into_iter()
        .filter(|f| !sets_friction_static(&f.world))
        .map(|f| (format!("kit/{}", f.name), f.world, f.track, f.steps))
        .collect();
    for path in GOLDENS {
        let text = std::fs::read_to_string(repo_root().join(path)).expect("a recorded golden");
        let record: Value = serde_json::from_str(&text).expect("a recorded golden is JSON");
        let steps = record["golden"]["step_hashes"].as_array().map_or(0, |a| a.len() as u64).saturating_sub(1);
        out.push((path.into(), record["world"].clone(), json!([]), steps));
    }
    out
}

fn differences_from_the_base(readings: &[(String, String)]) -> Vec<String> {
    let base: Map<String, Value> = serde_json::from_str(BASE_READINGS).expect("base-readings.json is a JSON object");
    let mut differ = Vec::new();
    for (name, reading) in readings {
        if let Some(was) = base.get(name).and_then(Value::as_str) {
            if was != reading {
                differ.push(format!("{name} reads {reading}, at the base {was}"));
            }
        }
    }
    for name in base.keys().filter(|n| !readings.iter().any(|(r, _)| r == *n)) {
        differ.push(format!("{name}, a world at the base that sets no friction_static, is gone"));
    }
    differ
}

#[test]
fn ac3_every_kit_world_and_recorded_golden_world_without_friction_static_steps_to_the_base_hashes() {
    let run = Run::new(None).expect("the runner");
    let readings: Vec<(String, String)> = worlds_without_friction_static()
        .iter()
        .map(|(name, world, track, steps)| (name.clone(), baked_reading(&run, world, track, *steps)))
        .collect();
    let differ = differences_from_the_base(&readings);
    let all: Map<String, Value> = readings.iter().map(|(n, r)| (n.clone(), json!(r))).collect();
    assert!(differ.is_empty(), "{AC3}: step hashes differ from the merge base's:\n{}\nREADINGS {}", differ.join("\n"), Value::Object(all));
}

#[test]
fn ac3_the_judge_catches_slope_hold_stepped_at_another_friction() {
    let run = Run::new(None).expect("the runner");
    let hold = kit::all().into_iter().find(|f| f.name == "slope_hold").expect("the kit holds slope_hold");
    let mut changed = hold.world.clone();
    changed["contact_materials"]["m"]["friction"] = json!(0.61);
    let readings = vec![("kit/slope_hold".to_string(), baked_reading(&run, &changed, &hold.track, hold.steps))];
    let caught = differences_from_the_base(&readings);
    assert!(caught.iter().any(|d| d.starts_with("kit/slope_hold reads")), "{AC3}: the judge catches slope_hold stepped at friction 0.61: {caught:?}");
}
