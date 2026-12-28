mod common;

use common::*;
use deep_logic::live::{Latched, View};
use deep_logic::{Logic, Planted};
use serde_json::{json, Value};

const ID: &str = "#2662.671c059c";
const STEPS: i64 = 1000;
const STEP: i64 = SECOND / 30;

const DAMPER: &str = r#"(module (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const 1024))
  (global $x (mut f64) (f64.const 1))
  (func (export "init") (param i64))
  (func (export "step") (param $k i64) (local $j i32)
    (global.set $x (f64.add (f64.mul (global.get $x) (f64.const 0.999)) (f64.convert_i64_s (i64.rem_u (local.get $k) (i64.const 97)))))
    (f64.store (i32.const 1024) (f64.sqrt (global.get $x)))
    (loop $each
      (f64.store (i32.add (i32.const 1032) (i32.shl (local.get $j) (i32.const 3)))
        (f64.div (global.get $x) (f64.convert_i32_u (i32.add (local.get $j) (i32.const 1)))))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br_if $each (i32.lt_u (local.get $j) (i32.const 16))))
    (i32.store (i32.const 1160)
      (i32.add (i32.load (i32.const 1160)) (i32.ctz (i32.or (i32.wrap_i64 (local.get $k)) (i32.const 256)))))))"#;

fn record_of(bake: &Value) -> Value {
    untimed(&json!({"steps": bake["steps"], "checkpoints": bake["checkpoints"], "traps": bake["traps"], "ranges": bake["ranges"]}))
}

#[test]
fn ac5_671c059c_a_live_view_stepped_1000_times_with_no_reader_builds_no_record_value_and_a_bake_writes_the_record_recorded_at_adr_0107s_units() {
    let bytes = program(DAMPER);
    let writes = json!({"g": {"type": "f64"}, "h": {"type": "f64", "count": 16, "interpolate": "linear"}, "n": {"type": "i32"}});
    let params = json!({"step_rate": 30, "writes": writes, "checkpoint": {"every": 100}});
    let document = document(5364, json!({}), &[("p", &bytes, params)]);
    let piece = checked(&document);
    assert!(deep_logic::budget::pipelined(&piece.items[0]), "{ID}: the item runs pipelined, on the view's logic thread");

    let before = deep_logic::world::record_values();
    let (mut view, first) = View::open(json!({"piece": document}), None, Planted::default()).unwrap_or_else(|e| panic!("{ID}: the view opens: {e}"));
    assert_eq!(first["ok"], json!(true), "{ID}: the view's check passes: {first}");
    let (mut last, mut at_900) = (Value::Null, Value::Null);
    for k in 0..STEPS {
        let frame = Latched { t: k * STEP, set: None, hover: Vec::new(), baked: false };
        last = view.frame(frame).unwrap_or_else(|| panic!("{ID}: the view answers frame {k}"));
        if k == 899 {
            at_900 = last["deep_hash"]["p"].clone();
        }
    }
    let built = deep_logic::world::record_values() - before;
    drop(view);

    assert_eq!((&last["at"], &last["stale"]), (&json!(STEPS), &json!(false)), "{ID}: the view stepped {STEPS} times: {last}");
    assert_eq!(last["traps"], json!([]), "{ID}: the item never traps");

    let bake = Logic::new(Planted::default()).handle(&json!({"call": "bake", "piece": document, "steps": STEPS}));
    assert_eq!(bake["ok"], json!(true), "{ID}: the bake of the same steps runs: {}", bake.to_string().chars().take(400).collect::<String>());
    let record = record_of(&bake);
    let hashes: Vec<Value> = record["steps"].as_array().into_iter().flatten().map(|s| s["items"]["p"]["hash"].clone()).collect();
    let fuel: Vec<Value> = record["steps"].as_array().into_iter().flatten().map(|s| s["items"]["p"]["fuel"].clone()).collect();
    if std::env::var_os(PRINT).is_some() {
        println!("FIXTURE live-bake.json {}", json!({"record_sha256": sha(&record), "step_hashes": hashes, "fuel": fuel, "checkpoints": record["checkpoints"]}));
    }
    let checkpoint = record["checkpoints"]["p"].as_array().into_iter().flatten().find(|c| c["step"] == json!(900));
    assert_eq!(Some(&at_900), checkpoint.map(|c| &c["deep_hash"]), "{ID}: after step 899 the view holds the full state the bake's checkpoint at step 900 holds");

    let base = recorded_fixture(ID, "live-bake.json");
    assert_eq!(hashes.len() as i64, STEPS, "{ID}: the bake holds {STEPS} steps");
    let wanted = base["step_hashes"].as_array().cloned().unwrap_or_default();
    assert_eq!(first_difference(&hashes, &wanted), None, "{ID}: a bake of the same steps writes the step hashes recorded at {}; the first step that differs", base["base"]);
    let wanted = base["fuel"].as_array().cloned().unwrap_or_default();
    let differs = first_difference(&fuel, &wanted);
    assert_eq!(
        differs,
        None,
        "{ID}: each step of the bake is charged the fuel recorded at {}, at ADR 0107's units; step {:?} is charged {:?}, recorded {:?}",
        base["base"],
        differs,
        differs.and_then(|k| fuel.get(k)),
        differs.and_then(|k| wanted.get(k))
    );
    assert_eq!(record["checkpoints"], base["checkpoints"], "{ID}: the bake's checkpoints are the recorded ones");
    assert_eq!(
        json!(sha(&record)),
        base["record_sha256"],
        "{ID}: the bake's steps, checkpoints, traps and ranges, less their times, are the record recorded at {}",
        base["base"]
    );

    assert_eq!(built, 0, "{ID}: a live view stepped {STEPS} times with no reader built {built} record values, each dropped unread, not none");
}
