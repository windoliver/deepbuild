use std::collections::BTreeMap;

use deep_canvas_sandbox::rewrite;
use deep_logic::play::{play, Plants};
use deep_logic::track::Entry;
use serde_json::{json, Value};

const TARGET_MM: [i32; 2] = [5000, 3000];

fn strategy_wat() -> String {
    format!(
        r#"(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 40960))
  (global $x (mut i32) (i32.const 0))
  (global $z (mut i32) (i32.const 0))
  (global $acc (mut i32) (i32.const 0))
  (global $ref (mut i32) (i32.const 0))
  (global $sel (mut i32) (i32.const 0))
  (global $moved (mut i32) (i32.const 0))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (local $j i32) (local $n i32) (local $at i32)
    (local.set $n (i32.load (i32.const 0)))
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $j) (local.get $n)))
      (local.set $at (i32.add (i32.const 16) (i32.mul (local.get $j) (i32.const 256))))
      (if (i32.eqz (i32.load8_u (local.get $at))) (then
        (if (i32.and (i32.eq (i32.load8_u offset=1 (local.get $at)) (i32.const 1))
                     (i32.and (i32.load8_u offset=2 (local.get $at)) (i32.const 1)))
          (then
            (global.set $x (i32.trunc_f64_s (f64.mul (f64.load offset=8 (local.get $at)) (f64.const 1000))))
            (global.set $z (i32.trunc_f64_s (f64.mul (f64.load offset=24 (local.get $at)) (f64.const 1000))))
            (global.set $moved (i32.const 1))
            (global.set $acc (i32.add (global.get $acc) (i32.const 1))))
          (else
            (if (i32.eqz (i32.load8_u offset=1 (local.get $at))) (then (global.set $sel (i32.const 1))))
            (global.set $ref (i32.add (global.get $ref) (i32.const 1)))))))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br $each)))
    (i32.store (i32.const 40960) (global.get $x))
    (i32.store (i32.const 40964) (global.get $z))
    (i32.store (i32.const 40968) (i32.const 0))
    (i32.store (i32.const 40972) (i32.const {tx}))
    (i32.store (i32.const 40976) (i32.const {tz}))
    (i32.store (i32.const 40984) (i32.eqz (global.get $moved)))
    (i32.store (i32.const 40992) (global.get $acc))
    (i32.store (i32.const 41000) (global.get $ref))
    (i32.store (i32.const 41008) (global.get $sel))))
"#,
        tx = TARGET_MM[0],
        tz = TARGET_MM[1],
    )
}

fn controls() -> Value {
    json!({"ground": {"kind": "point", "on": {"plane": {"y": 0}}, "buttons": ["primary", "secondary"]}})
}

fn piece() -> (Value, BTreeMap<String, Vec<u8>>) {
    let bytes = wat::parse_str(strategy_wat()).expect("the strategy piece assembles");
    let sha = rewrite::hash(&bytes);
    let writes = json!({
        "pos": {"type": "i32", "count": 2}, "legal": {"type": "i32", "count": 3}, "nlegal": {"type": "i32"},
        "accepted": {"type": "i32"}, "refused": {"type": "i32"}, "selected": {"type": "i32"}
    });
    let piece = json!({"seed": 557, "class": "figure", "controls": controls(),
        "items": {"rts": {"kind": "logic@1", "params": {"program": sha, "step_rate": 60,
            "reads": ["ground"], "writes": writes}}}});
    (piece, BTreeMap::from([(sha, bytes)]))
}

fn play_interface() -> Value {
    json!({
        "values": {"pos": "rts.pos", "selected": "rts.selected"},
        "actions": {"move": {"control": "ground", "args": "ground", "button": "secondary", "mods": ["shift"]}},
        "legal": {"rows": "rts.legal", "count": "rts.nlegal"},
        "accepted": "rts.accepted",
        "refused": "rts.refused"
    })
}

fn played(plants: Plants) -> Value {
    let (piece, assets) = piece();
    let stored = |sha: &str| assets.get(sha).cloned();
    let call = json!({"seed": 9, "span": {"steps": 10}, "play": play_interface(),
        "bot": {"legal": {"pick": "seeded", "every": 1}},
        "values": ["rts.pos", "rts.accepted", "rts.refused", "rts.selected"]});
    play(&piece, &stored, &call, plants, &mut |_, _| None)
        .unwrap_or_else(|e| panic!("the legal bot plays the strategy piece: {e}"))
}

fn person_gesture(t: i64) -> Vec<Value> {
    let ground = [TARGET_MM[0] as f64 / 1000.0, 0.0, TARGET_MM[1] as f64 / 1000.0];
    let mods = json!({"shift": true, "ctrl": false, "alt": false, "meta": false});
    ["press", "release"]
        .iter()
        .map(|phase| json!({"t": t, "seq": 0, "control": "ground", "writer": "you", "player": 1,
            "value": {"phase": phase, "button": "secondary", "mods": mods, "ground": ground}}))
        .collect()
}

fn bot_entries(r: &Value) -> Vec<Value> {
    r["entries"]
        .as_array()
        .expect("the recorded track's entries")
        .iter()
        .filter(|e| e["writer"] == "bot" && e["control"] == "ground")
        .cloned()
        .collect()
}

fn region_bytes(entry: &Value) -> Vec<u8> {
    Entry::parse(entry)
        .unwrap_or_else(|| panic!("the logic module reads the entry {entry}"))
        .value
        .bytes()
}

fn last(r: &Value, path: &str) -> Value {
    r["values"][path].as_array().and_then(|a| a.last()).cloned().unwrap_or(Value::Null)
}

fn scalar(v: &Value) -> i64 {
    v.as_i64().or_else(|| v[0].as_i64()).unwrap_or(-1)
}

#[test]
fn n557_b69e2cb6_a_bots_shift_secondary_press_at_a_ground_point_writes_a_persons_recorded_gesture_byte_for_byte() {
    let r = played(Plants::default());
    let bot = bot_entries(&r);
    assert!(bot.len() >= 2, "the bot writes a press and a release on ground: {bot:?}");
    let t = bot[0]["t"].as_i64().expect("an entry's flick");
    let person = person_gesture(t);
    let bot = &bot[..2];
    for (b, p) in bot.iter().zip(&person) {
        assert_eq!(region_bytes(b), region_bytes(p), "byte for byte: bot {b} and person {p}");
    }
    assert_eq!(last(&r, "rts.pos"), json!(TARGET_MM), "the move order moves the unit to the ground point");
    assert_eq!(scalar(&last(&r, "rts.selected")), 0, "no select");
    assert_eq!(scalar(&last(&r, "rts.refused")), 0, "nothing refused");
}

#[test]
fn n557_b69e2cb6_a_planted_mapping_that_sends_every_order_on_primary_selects_instead_of_moving() {
    let r = played(Plants {
        orders_on_primary: true,
        ..Plants::default()
    });
    let bot = bot_entries(&r);
    assert!(!bot.is_empty(), "the planted mapping still writes the order's entries");
    for e in &bot {
        assert_eq!(e["value"]["button"], "primary", "the planted mapping sends the order on primary: {e}");
    }
    assert_eq!(scalar(&last(&r, "rts.selected")), 1, "the move order selects instead");
    assert_eq!(last(&r, "rts.pos"), json!([0, 0]), "the unit never moves");
    assert_eq!(scalar(&last(&r, "rts.accepted")), 0, "the listed row [0, 5000, 3000] is never accepted");
    assert!(scalar(&last(&r, "rts.refused")) >= 1, "the listed row [0, 5000, 3000] is refused");
}
