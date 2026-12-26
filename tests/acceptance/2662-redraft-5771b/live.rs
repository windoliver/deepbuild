#[path = "piece.rs"]
mod piece;

use std::collections::BTreeSet;

use deep_canvas_sandbox::rewrite::hash;
use deep_logic::world::record_values;
use deep_logic::{Logic, Planted};
use piece::{piece_with_loads_and_stores, recorded_at_the_base, ITEM, PRINT};
use serde_json::{json, Value};

const ID: &str = "#2662.671c059c";
const STEPS: usize = 1000;
const STEP_RATE: u32 = 30;
const SPAN_SECONDS: u32 = 40;
const FILE: &str = "live-bake.json";

fn without_readings(value: &Value) -> Value {
    match value {
        Value::Object(fields) => Value::Object(
            fields
                .iter()
                .filter(|(key, _)| key.as_str() != "ns" && !key.ends_with("_ns") && !key.ends_with("_ms"))
                .map(|(key, field)| (key.clone(), without_readings(field)))
                .collect(),
        ),
        Value::Array(list) => Value::Array(list.iter().map(without_readings).collect()),
        other => other.clone(),
    }
}

fn steps_a_live_view_with_no_reader(logic: &mut Logic, piece: &Value) -> (usize, u64) {
    let opened = logic.handle(&json!({"call": "view", "piece": piece, "track": [], "span": SPAN_SECONDS}));
    assert_eq!(opened["ok"], json!(true), "{ID}: the live view opens: {opened}");
    let session = opened["session"].clone();
    let before = record_values();
    let mut ended = BTreeSet::new();
    let most_frames = 60 * SPAN_SECONDS as usize;
    for _ in 0..most_frames {
        let frame = logic.handle(&json!({"call": "frame", "session": session, "play": true}));
        assert_eq!(frame["ok"], json!(true), "{ID}: a live frame plays: {frame}");
        for step in frame["ended"][ITEM].as_array().into_iter().flatten() {
            ended.insert(step["step"].as_i64().unwrap_or_else(|| panic!("{ID}: an ended step names its step: {step}")));
        }
        if ended.len() >= STEPS {
            break;
        }
    }
    (ended.len(), record_values() - before)
}

fn bake_record(baked: &Value) -> Value {
    let record = without_readings(&json!({
        "keys": baked["keys"], "steps": baked["steps"], "checkpoints": baked["checkpoints"],
        "ranges": baked["ranges"], "occurrences": baked["occurrences"],
    }));
    let rows: Vec<Value> = record["steps"]
        .as_array()
        .unwrap_or_else(|| panic!("{ID}: the bake lists its steps: {baked}"))
        .iter()
        .map(|s| json!([s["step"], s["items"][ITEM]["hash"], s["items"][ITEM]["fuel"]]))
        .collect();
    json!({"keys": record["keys"], "record": hash(record.to_string().as_bytes()), "steps": rows})
}

#[test]
fn criterion_671c059c_a_live_view_stepped_1000_times_with_no_reader_builds_no_record_value_and_a_bake_of_those_steps_writes_the_record_the_base_writes() {
    let piece = piece_with_loads_and_stores(STEP_RATE);
    let mut logic = Logic::new(Planted::default());
    let (stepped, built) = steps_a_live_view_with_no_reader(&mut logic, &piece);
    assert!(stepped >= STEPS, "{ID}: the live view steps {STEPS} times within {SPAN_SECONDS} s of frames, stepped {stepped}");
    let baked = logic.handle(&json!({"call": "bake", "piece": piece, "track": [], "steps": STEPS}));
    assert_eq!(baked["ok"], json!(true), "{ID}: the bake of the same steps runs: {baked}");
    let now = bake_record(&baked);
    if std::env::var_os(PRINT).is_some() {
        println!("RECORDING {}", json!({"bake": now}));
    }
    let base = recorded_at_the_base(ID, FILE);
    let recorded = &base["bake"];
    let mut problems = Vec::new();
    if built != 0 {
        problems.push(format!("the live view with no reader built {built} record values over {stepped} steps"));
    }
    if recorded["keys"] != now["keys"] {
        problems.push(format!("the bake key: the base {}, now {}", recorded["keys"], now["keys"]));
    }
    let empty = Vec::new();
    let theirs = recorded["steps"].as_array().unwrap_or(&empty);
    let mine = now["steps"].as_array().unwrap_or(&empty);
    let differ: Vec<String> = (0..theirs.len().max(mine.len()))
        .filter(|&k| theirs.get(k) != mine.get(k))
        .map(|k| format!("step {k}: the base [step, hash, fuel] {:?}, now {:?}", theirs.get(k), mine.get(k)))
        .collect();
    if !differ.is_empty() {
        problems.push(format!("{} of {} steps differ, first {}", differ.len(), theirs.len(), differ.iter().take(5).cloned().collect::<Vec<_>>().join("; ")));
    }
    if recorded["record"] != now["record"] {
        problems.push(format!("the bake's record without its readings hashes {} at the base, {} now", recorded["record"], now["record"]));
    }
    assert!(problems.is_empty(), "{ID} (recorded at {}):\n  {}", base["commit"], problems.join("\n  "));
}
