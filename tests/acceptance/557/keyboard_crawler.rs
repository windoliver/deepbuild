use std::collections::BTreeMap;

use deep_canvas_input::actions::Live;
use deep_canvas_sandbox::rewrite;
use deep_logic::play::{play, Plants};
use deep_logic::track::Entry;
use serde_json::{json, Value};

const STEP: i64 = 705_600_000 / 60;
const SIZE: i32 = 8;
const START: [i32; 2] = [0, 7];
const EXIT: [i32; 2] = [7, 0];
const SEEDS: [u64; 4] = [1, 2, 3, 4];
const SPAN: i64 = 300;

fn crawler_wat() -> String {
    let cells: String = (0..SIZE * SIZE)
        .map(|i| if [i % SIZE, i / SIZE] == EXIT { "\\02\\00\\00\\00" } else { "\\00\\00\\00\\00" })
        .collect();
    format!(
        r#"(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 1024))
  (global (export "writes_at") i32 (i32.const 4096))
  (data (i32.const 0) "{cells}")
  (global $x (mut i32) (i32.const {sx}))
  (global $y (mut i32) (i32.const {sy}))
  (global $won (mut i32) (i32.const 0))
  (global $turn (mut i32) (i32.const 0))
  (global $acc (mut i32) (i32.const 0))
  (global $ref (mut i32) (i32.const 0))
  (func (export "init") (param $seed i64))
  (func $dx (param $d i32) (result i32)
    (if (result i32) (i32.eq (local.get $d) (i32.const 2)) (then (i32.const 1))
      (else (if (result i32) (i32.eq (local.get $d) (i32.const 3)) (then (i32.const -1)) (else (i32.const 0))))))
  (func $dy (param $d i32) (result i32)
    (if (result i32) (i32.eqz (local.get $d)) (then (i32.const -1))
      (else (if (result i32) (i32.eq (local.get $d) (i32.const 1)) (then (i32.const 1)) (else (i32.const 0))))))
  (func $open (param $d i32) (result i32)
    (local $nx i32) (local $ny i32)
    (local.set $nx (i32.add (global.get $x) (call $dx (local.get $d))))
    (local.set $ny (i32.add (global.get $y) (call $dy (local.get $d))))
    (i32.and (i32.lt_u (local.get $nx) (i32.const {size})) (i32.lt_u (local.get $ny) (i32.const {size}))))
  (func $take (param $at i32) (param $stairs i32)
    (local $d i32)
    (if (i32.or (global.get $won) (i32.ne (i32.load (local.get $at)) (i32.const 0)))
      (then (global.set $ref (i32.add (global.get $ref) (i32.const 1))) (return)))
    (local.set $d (i32.load (i32.add (local.get $at) (i32.const 4))))
    (if (local.get $stairs)
      (then
        (if (i32.and (i32.eq (global.get $x) (i32.const {ex})) (i32.eq (global.get $y) (i32.const {ey})))
          (then (global.set $won (i32.const 1)) (global.set $acc (i32.add (global.get $acc) (i32.const 1))) (global.set $turn (i32.add (global.get $turn) (i32.const 1))))
          (else (global.set $ref (i32.add (global.get $ref) (i32.const 1)))))
        (return)))
    (if (i32.and (i32.lt_u (local.get $d) (i32.const 4)) (call $open (local.get $d)))
      (then
        (global.set $x (i32.add (global.get $x) (call $dx (local.get $d))))
        (global.set $y (i32.add (global.get $y) (call $dy (local.get $d))))
        (global.set $acc (i32.add (global.get $acc) (i32.const 1)))
        (global.set $turn (i32.add (global.get $turn) (i32.const 1))))
      (else (global.set $ref (i32.add (global.get $ref) (i32.const 1))))))
  (func (export "step") (param $k i64)
    (local $j i32) (local $n i32) (local $d i32) (local $rows i32)
    (local.set $n (i32.load (i32.const 1024)))
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $j) (local.get $n)))
      (call $take (i32.add (i32.const 1040) (i32.mul (local.get $j) (i32.const 24))) (i32.const 0))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br $each)))
    (local.set $j (i32.const 0))
    (local.set $n (i32.load (i32.const 1416)))
    (block $done2 (loop $each2
      (br_if $done2 (i32.ge_u (local.get $j) (local.get $n)))
      (call $take (i32.add (i32.const 1432) (i32.mul (local.get $j) (i32.const 24))) (i32.const 1))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br $each2)))
    (memory.copy (i32.const 4096) (i32.const 0) (i32.const {cellbytes}))
    (i32.store (i32.const 4352) (global.get $x))
    (i32.store (i32.const 4356) (global.get $y))
    (i32.store (i32.const 4360) (global.get $won))
    (i32.store (i32.const 4368) (global.get $turn))
    (if (i32.eqz (global.get $won)) (then
      (if (i32.and (i32.eq (global.get $x) (i32.const {ex})) (i32.eq (global.get $y) (i32.const {ey})))
        (then
          (i32.store (i32.const 4376) (i32.const 4))
          (i32.store (i32.const 4380) (i32.const 0))
          (i32.store (i32.const 4384) (i32.const 0))
          (local.set $rows (i32.const 1)))
        (else
          (block $dirs (loop $dir
            (br_if $dirs (i32.ge_u (local.get $d) (i32.const 4)))
            (if (call $open (local.get $d)) (then
              (i32.store (i32.add (i32.const 4376) (i32.mul (local.get $rows) (i32.const 12))) (local.get $d))
              (i32.store (i32.add (i32.const 4380) (i32.mul (local.get $rows) (i32.const 12))) (i32.add (global.get $x) (call $dx (local.get $d))))
              (i32.store (i32.add (i32.const 4384) (i32.mul (local.get $rows) (i32.const 12))) (i32.add (global.get $y) (call $dy (local.get $d))))
              (local.set $rows (i32.add (local.get $rows) (i32.const 1)))))
            (local.set $d (i32.add (local.get $d) (i32.const 1)))
            (br $dir)))))))
    (i32.store (i32.const 4440) (local.get $rows))
    (i32.store (i32.const 4448) (global.get $acc))
    (i32.store (i32.const 4456) (global.get $ref))))
"#,
        sx = START[0],
        sy = START[1],
        ex = EXIT[0],
        ey = EXIT[1],
        size = SIZE,
        cellbytes = SIZE * SIZE * 4,
    )
}

fn controls() -> Value {
    json!({
        "keys": {"kind": "actions", "actions": {
            "north": {"keys": ["KeyW"]}, "south": {"keys": ["KeyS"]},
            "east": {"keys": ["KeyD"]}, "west": {"keys": ["KeyA"]}}},
        "stairs": {"kind": "actions", "actions": {"descend": {"keys": ["Space"]}}}
    })
}

struct Built {
    piece: Value,
    assets: BTreeMap<String, Vec<u8>>,
}

fn built() -> Built {
    let bytes = wat::parse_str(crawler_wat()).expect("the keyboard crawler assembles");
    let sha = rewrite::hash(&bytes);
    let writes = json!({
        "cells": {"type": "i32", "count": SIZE * SIZE}, "cell": {"type": "i32", "count": 2},
        "won": {"type": "i32"}, "turn": {"type": "i32"},
        "legal": {"type": "i32", "count": 15}, "nlegal": {"type": "i32"},
        "accepted": {"type": "i32"}, "refused": {"type": "i32"}
    });
    let piece = json!({"seed": 557, "class": "figure", "controls": controls(),
        "items": {"crawler": {"kind": "logic@1", "params": {"program": sha, "step_rate": 60,
            "reads": ["keys", "stairs"], "writes": writes}}}});
    Built {
        piece,
        assets: BTreeMap::from([(sha, bytes)]),
    }
}

fn play_interface() -> Value {
    json!({
        "grid": {"cells": "crawler.cells", "size": [SIZE, SIZE], "shape": "square", "moves": 4,
                 "classes": {"open": [0], "blocked": [1], "exit": [2]}},
        "units": {"cell": "crawler.cell", "self": 0},
        "turn": "crawler.turn",
        "values": {"won": "crawler.won"},
        "actions": {
            "north": {"control": "keys", "action": "north", "args": "cell"},
            "south": {"control": "keys", "action": "south", "args": "cell"},
            "east": {"control": "keys", "action": "east", "args": "cell"},
            "west": {"control": "keys", "action": "west", "args": "cell"},
            "descend": {"control": "stairs", "action": "descend", "args": "none"}
        },
        "legal": {"rows": "crawler.legal", "count": "crawler.nlegal"},
        "accepted": "crawler.accepted",
        "refused": "crawler.refused"
    })
}

fn descend(b: &Built, seed: u64, plants: Plants) -> Value {
    let stored = |sha: &str| b.assets.get(sha).cloned();
    let call = json!({"seed": seed, "span": {"steps": SPAN}, "play": play_interface(),
        "bot": {"descender": {"action": "descend", "every": 1}},
        "values": ["crawler.cell", "crawler.won", "crawler.legal", "crawler.nlegal"]});
    play(&b.piece, &stored, &call, plants, &mut |_, _| None)
        .unwrap_or_else(|e| panic!("the descender plays the keyboard crawler: {e}"))
}

fn cells(r: &Value) -> Vec<[i64; 2]> {
    r["values"]["crawler.cell"]
        .as_array()
        .expect("the hero's cell each step")
        .iter()
        .map(|c| [c[0].as_i64().unwrap(), c[1].as_i64().unwrap()])
        .collect()
}

fn won(r: &Value) -> bool {
    r["values"]["crawler.won"]
        .as_array()
        .into_iter()
        .flatten()
        .any(|v| v[0] == 1 || *v == 1)
}

fn listed_at(r: &Value, k: usize) -> Vec<[i64; 3]> {
    let rows = &r["values"]["crawler.legal"][k];
    let n = r["values"]["crawler.nlegal"][k]
        .as_i64()
        .or_else(|| r["values"]["crawler.nlegal"][k][0].as_i64())
        .unwrap_or(0) as usize;
    let flat: Vec<i64> = rows
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_i64)
        .collect();
    flat.chunks(3).take(n).map(|c| [c[0], c[1], c[2]]).collect()
}

fn bot_entries_on<'a>(r: &'a Value, control: &str) -> Vec<&'a Value> {
    r["entries"]
        .as_array()
        .expect("the recorded track's entries")
        .iter()
        .filter(|e| e["writer"] == "bot" && e["control"] == control)
        .collect()
}

fn person_d_press(t: i64) -> Value {
    let doc = json!({"controls": controls(), "items": {"crawler": {"kind": "logic@1",
        "params": {"reads": ["keys", "stairs"], "step_rate": 60}}}});
    let mut live = Live::of(&doc);
    let wrote = live.key(&doc, "KeyD", true, t, 1);
    let on_keys: Vec<_> = wrote.iter().filter(|w| w.control == "keys").collect();
    assert_eq!(on_keys.len(), 1, "a D press writes one entry on keys: {wrote:?}");
    json!({"t": t, "seq": 0, "control": "keys", "value": on_keys[0].value, "writer": "you", "player": 1})
}

fn region_bytes(entry: &Value) -> Vec<u8> {
    Entry::parse(entry)
        .unwrap_or_else(|| panic!("the logic module reads the entry {entry}"))
        .value
        .bytes()
}

#[test]
fn n557_9d26d95a_the_descenders_entry_for_a_listed_move_east_row_is_byte_for_byte_a_d_press() {
    let b = built();
    let r = descend(&b, SEEDS[0], Plants::default());
    let at = cells(&r);
    let keys = bot_entries_on(&r, "keys");
    let east = (0..at.len() - 1).find(|&k| {
        at[k + 1] == [at[k][0] + 1, at[k][1]]
            && listed_at(&r, k)
                .iter()
                .any(|row| row[0] == 2 && [row[1], row[2]] == at[k + 1])
    });
    let k = east.unwrap_or_else(|| {
        panic!("the descender takes a listed move east row; hero cells {:?}, bot entries {:?}",
            &at[..at.len().min(20)], &keys[..keys.len().min(5)])
    });
    let t = (k as i64 + 1) * STEP;
    let chosen: Vec<&&Value> = keys.iter().filter(|e| e["t"] == t).collect();
    assert_eq!(chosen.len(), 1, "one bot entry on keys stamped at step {}: {chosen:?}", k + 1);
    let bot = chosen[0];
    let person = person_d_press(t);
    assert_eq!(bot["value"], json!({"action": 2, "repeat": 0}), "the east action's index with repeat 0");
    assert_eq!(bot["value"], person["value"], "the bot's entry value is a D press's");
    assert_eq!(region_bytes(bot), region_bytes(&person), "byte for byte in the read region");
    assert_eq!(region_bytes(&person).len(), 16);
    assert!(won(&r), "the descender reaches the exit and descends");
}

#[test]
fn n557_9d26d95a_a_planted_bot_writing_the_first_action_for_every_row_only_moves_north_and_misses_the_band() {
    let b = built();
    let reached = |plants: Plants| SEEDS.iter().filter(|s| won(&descend(&b, **s, plants))).count();
    let clean = reached(Plants::default());
    assert_eq!(clean, SEEDS.len(), "the clean descender reaches the exit in every run");
    let planted = Plants {
        writes_first_action: true,
        ..Plants::default()
    };
    for seed in SEEDS {
        let r = descend(&b, seed, planted);
        let keys = bot_entries_on(&r, "keys");
        assert!(!keys.is_empty(), "the planted bot writes entries on keys");
        for e in &keys {
            assert_eq!(e["value"], json!({"action": 0, "repeat": 0}), "the planted bot writes north for every row: {e}");
        }
        let at = cells(&r);
        for w in at.windows(2) {
            assert!(w[1] == w[0] || w[1] == [w[0][0], w[0][1] - 1], "the hero only ever moves north: {:?} to {:?}", w[0], w[1]);
        }
        assert!(at.iter().any(|c| c[1] < START[1] as i64), "the hero moves north at least once");
        assert!(!won(&r), "the planted descender never reaches the exit (seed {seed})");
    }
    assert_eq!(reached(planted), 0, "the planted descender's share of runs reaching the exit is 0, outside [0.9, 1]");
}
