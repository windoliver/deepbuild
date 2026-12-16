//! Logic items in the canvas (#533): the logic module's step reads the played form's input track,
//! a trapped item is marked failed with logic.trap, and a build that holds physics never says it
//! holds none; on a piece that declares rewind, back is a rewind whose frames fold the current
//! branch with what was seen (#860). Drives `deep-show run` as the acceptance tests do.
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JB533C000000000000000001";
const F: i64 = 705_600_000;

/// crates/deep-logic/src/fixture.wat: writes `steps` (the steps run) at 0 and `presses` (the sum
/// of each step's entry counts, the u32 at the read region's start) at 8.
const COUNTER: &str = "0061736d0100000001050160017e0003030200000504010101010617047f004180080b7f004180100b7f0141000b7f0141000b072f05066d656d6f727902000872656164735f61740300097772697465735f6174030104696e69740000047374657000010a290202000b2400230241016a240223034180082802006a2403418010230236020041881023033602000b0028046e616d65020e020001000473656564010100016b07110202057374657073030770726573736573";
/// `(func (export "step") (param $k i64) (i32.store (i32.const 2048) (i32.wrap_i64 (local.get $k)))
/// (if (i64.ge_u (local.get $k) (i64.const 2)) (then unreachable)))`, with an empty `init` and the
/// fixture's memory and region exports: it writes `k`, then traps from step 2 on.
const TRAP: &str = "0061736d0100000001050160017e000303020000050401010101060d027f004180080b7f004180100b072f05066d656d6f727902000872656164735f61740300097772697465735f6174030104696e69740000047374657000010a190202000b14004180102000a7360200200042025a0440000b0b0015046e616d65020e020001000473656564010100016b";
/// COUNTER with its step body `steps += 1; i32.store 2048 steps; i32.store 2056 (i32.load 2056 +
/// i32.load 1024)`: `presses` is tallied in memory, as a seen array is kept, so a value put there
/// stays through the steps after it.
const TALLY: &str = "0061736d0100000001050160017e0003030200000504010101010617047f004180080b7f004180100b7f0141000b7f0141000b072f05066d656d6f727902000872656164735f61740300097772697465735f6174030104696e69740000047374657000010a290202000b2400230241016a240241801023023602004188104188102802004180082802006a3602000b0028046e616d65020e020001000473656564010100016b07110202057374657073030770726573736573";

const WEAVE: &str = "0061736d01000000010a0260017e0060027e7f00030504000001000504010102020625067f0041000b7f004180200b7f004180200b7f004180c0000b7f00418080040b7f0141000b07620b066d656d6f727902000872656164735f61740300097772697465735f61740301066f75745f617403020a736372617463685f6174030307686561705f617403040167030504696e697400000473746570000105626c6f636b0002046a6f696e00030adf02040d004180800441c080043602000b5c01027f2000a72102418008200241076c41016a36020003402001410274200141b1f3ddf1796c200241b7bc026c6a41016a36028020200141016a2201418001490d000b4180c000200241dcb8016a360200200241036c41056a24050ba20101077f2000a72103200141076a410771410674280280202104200141016a4107714106742802802021054180c000280200210623052107200741e8076a20016a24054180c000200141016a3602002001410274200336028440200141067421080340200820024102746a20042005410374732006418180046c6a2007411f6c20034183016c6a200141116c20026a6a6a36028020200241016a22024110490d000b0b4e01027f0340200241216c2001410274280280206a2102200141016a2201418001490d000b418024200236020041842423053602004188244180c000280200360200418c244180082802003602000b0079046e616d65024e040001000473656564010300016b01016902026b6b020900016b01016202016a03026b6b04046c6566740505726967687406046469727407047365656e08026174030300016b010169020373756d031c030101000563656c6c7302010005776f7264730301000563656c6c73070401050167";

fn unhex(s: &str) -> Vec<u8> {
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&s[i..i + 2], 16).expect("hex"))
        .collect()
}

/// A fresh evidence store holding `program`; its SHA-256.
fn store(name: &str, program: &str) -> (PathBuf, String) {
    let root = std::env::temp_dir().join(format!("deep-show-logic-{name}-{}", std::process::id()));
    let bytes = unhex(program);
    let sha = format!("{:x}", Sha256::digest(&bytes));
    std::fs::create_dir_all(root.join(&sha[..2])).expect("the store");
    std::fs::write(root.join(&sha[..2]).join(&sha[2..]), &bytes).expect("the program");
    (root, sha)
}

/// A one-second board at 60 fps whose items are `items`, with `controls`.
fn board(items: Value, controls: Value) -> Value {
    json!({"format": 1, "profile": "board", "seed": 533, "title": "Logic", "description": "A logic item in the canvas.",
        "size": [64, 36], "transport": {"span": "1s", "frame_rate": [60, 1]}, "controls": controls, "items": items})
}

/// `deep-show run` over the document presented and then `calls`: the presentation's reply and
/// the calls' replies.
fn run(root: &Path, doc: &Value, calls: Vec<Value>) -> (Value, Vec<Value>) {
    let mut all = vec![
        json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": doc, "include": ["issues"]}),
    ];
    all.extend(calls);
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": all,
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show runs");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show answers");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    let replies = answer["replies"].as_array().expect("replies").clone();
    (replies[0].clone(), replies[1..].to_vec())
}

#[test]
fn a_press_on_the_input_track_reaches_the_logic_item_that_reads_it() {
    let (root, sha) = store("press", COUNTER);
    let doc = board(
        json!({"counter": {"id": "counter", "kind": "logic@1", "name": "Counter", "order": "a1", "params": {
            "program": sha, "step_rate": 60, "reads": ["press"], "writes": {"steps": {"type": "i32"}, "presses": {"type": "i32"}}}}}),
        json!({"press": {"kind": "press", "class": "document", "label": "Press", "role": "button"}}),
    );
    let press = json!({"t": F / 4, "seq": 0, "control": "press", "value": 1, "writer": "you"});
    let (shown, replies) = run(
        &root,
        &doc,
        vec![
            json!({"call": "eval", "doc": DOC, "t": F / 2, "arrays": ["counter.presses"], "track": [press]}),
        ],
    );
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(shown["outcome"], "presented", "{shown}");
    assert_eq!(
        replies[0]["arrays"]["counter.presses"],
        json!(1),
        "the press at 0.25 s is counted by 0.5 s: {}",
        replies[0]
    );
}

#[test]
fn a_document_whose_logic_item_declares_parallel_presents_and_its_blocks_run() {
    let (root, sha) = store("parallel", WEAVE);
    let doc = board(
        json!({"weave": {"id": "weave", "kind": "logic@1", "name": "Weave", "order": "a1", "params": {
            "program": sha, "step_rate": 60, "writes": {"cells": {"type": "i32", "count": 128}, "tail": {"type": "i32", "count": 4}},
            "parallel": {"blocks": 8, "out": [{"at": "out_at", "stride": 64}], "scratch": [{"at": "scratch_at", "bytes": 256}], "fuel": 500000}}}}),
        json!({}),
    );
    let (shown, replies) = run(
        &root,
        &doc,
        vec![json!({"call": "eval", "doc": DOC, "t": F / 2, "arrays": ["weave.tail"]})],
    );
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(shown["outcome"], "presented", "{shown}");
    let tail: Vec<f64> = replies[0]["arrays"]["weave.tail"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_f64)
        .collect();
    assert_eq!(
        tail,
        [-2019181440.0, 95.0, 23674.0, 211.0],
        "the tail join wrote after step 30's 8 blocks merged: {}",
        replies[0]["arrays"]
    );
}

#[test]
fn a_presented_documents_logic_budget_holds_its_steps_to_its_own_budget_class() {
    let (root, sha) = store("budget-class", COUNTER);
    let ceiling = |class: &str| {
        let mut doc = board(
            json!({"counter": {"id": "counter", "kind": "logic@1", "name": "Counter", "order": "a1", "params": {
                "program": sha, "step_rate": 60, "writes": {"steps": {"type": "i32"}, "presses": {"type": "i32"}}}}}),
            json!({}),
        );
        doc["budget"] = json!({"class": class});
        let (shown, replies) = run(
            &root,
            &doc,
            vec![json!({"call": "logic", "doc": DOC, "steps": 2, "check": "logic.budget"})],
        );
        assert_eq!(shown["outcome"], "presented", "{shown}");
        replies[0]["check"]["report"]["items"]["counter"]["ceiling"]["app"]
            .as_i64()
            .unwrap_or_else(|| panic!("a ceiling in {}", replies[0]))
    };
    let (tight, loose) = (ceiling("data_view"), ceiling("work_product"));
    std::fs::remove_dir_all(&root).ok();
    assert!(
        tight < loose,
        "a 2 ms class's {tight} under a 4 ms class's {loose}"
    );
}

#[test]
fn a_logic_item_that_traps_is_marked_failed_with_logic_trap() {
    let (root, sha) = store("trap", TRAP);
    let doc = board(
        json!({"trap": {"id": "trap", "kind": "logic@1", "name": "Trap", "order": "a1", "params": {
            "program": sha, "step_rate": 60, "writes": {"k": {"type": "i32"}}}}}),
        json!({}),
    );
    let (_, replies) = run(
        &root,
        &doc,
        vec![json!({"call": "eval", "doc": DOC, "t": F / 2, "arrays": ["trap.k"]})],
    );
    std::fs::remove_dir_all(&root).ok();
    // A trap stops only that item, its arrays keeping the last step's values, and marks it
    // failed with logic.trap (Logic: Semantics): the frame raises that error on the item.
    let reply = &replies[0];
    let trapped = reply["issues"]
        .as_array()
        .into_iter()
        .flatten()
        .any(|i| i["code"] == "logic.trap" && i["severity"] == "error" && i["path"] == "trap");
    assert!(trapped, "a logic.trap error on the item trap: {reply}");
}

#[test]
fn a_trapped_item_stays_failed_on_frames_between_its_steps() {
    let (root, sha) = store("trap-stays", TRAP);
    let doc = board(
        json!({"trap": {"id": "trap", "kind": "logic@1", "name": "Trap", "order": "a1", "params": {
            "program": sha, "step_rate": 60, "writes": {"k": {"type": "i32"}}}}}),
        json!({}),
    );
    // The second and third frames come one and two flicks after the first: no step is due on
    // either, and the item is as failed as it was.
    let eval = |t: i64| json!({"call": "eval", "doc": DOC, "t": t, "arrays": ["trap.k"]});
    let (_, replies) = run(
        &root,
        &doc,
        vec![eval(F / 2), eval(F / 2 + 1), eval(F / 2 + 2)],
    );
    std::fs::remove_dir_all(&root).ok();
    for (n, reply) in replies.iter().enumerate() {
        let trapped =
            reply["issues"].as_array().into_iter().flatten().any(|i| {
                i["code"] == "logic.trap" && i["severity"] == "error" && i["path"] == "trap"
            });
        assert!(
            trapped,
            "a logic.trap error on the item trap in frame {n}: {reply}"
        );
    }
}

#[test]
fn a_seek_back_onto_a_checkpoint_shows_the_trap_playing_there_shows() {
    let (root, sha) = store("trap-seek", TRAP);
    let doc = board(
        json!({"trap": {"id": "trap", "kind": "logic@1", "name": "Trap", "order": "a1", "params": {
            "program": sha, "step_rate": 60, "writes": {"k": {"type": "i32"}}}}}),
        json!({}),
    );
    // Two steps past the checkpoint at half a second, then back to a flick after it: the seek
    // restores that checkpoint and runs no step, and the item is as failed as when played there.
    // Then back to a flick after the start, where no step is due either: the checkpoint at the
    // start holds no error, and neither does the frame.
    let eval = |t: i64| json!({"call": "eval", "doc": DOC, "t": t, "arrays": ["trap.k"]});
    let times = [F / 2 + 2 * (F / 60), F / 2 + 1, 1];
    let (_, replies) = run(&root, &doc, times.map(eval).to_vec());
    std::fs::remove_dir_all(&root).ok();
    for (reply, wanted) in replies.iter().zip([true, true, false]) {
        let trapped =
            reply["issues"].as_array().into_iter().flatten().any(|i| {
                i["code"] == "logic.trap" && i["severity"] == "error" && i["path"] == "trap"
            });
        assert_eq!(
            trapped, wanted,
            "a logic.trap error on the item trap: {reply}"
        );
    }
}

#[test]
fn a_program_name_that_is_no_hash_is_an_issue_and_no_crash() {
    let (root, _) = store("no-hash", TRAP);
    // 64 bytes with a two-byte letter across the store's folder split.
    let program = format!("a\u{e9}{}", "0".repeat(61));
    let doc = board(
        json!({"odd": {"id": "odd", "kind": "logic@1", "name": "Odd", "order": "a1", "params": {
            "program": program, "writes": {"k": {"type": "i32"}}}}}),
        json!({}),
    );
    let (shown, _) = run(&root, &doc, vec![]);
    std::fs::remove_dir_all(&root).ok();
    let named = shown["issues"]
        .as_array()
        .into_iter()
        .flatten()
        .any(|i| i.to_string().contains("odd"));
    assert!(named, "an issue naming the item odd: {shown}");
}

#[test]
fn a_build_with_physics_never_says_it_holds_none() {
    let (root, sha) = store("physics", COUNTER);
    let doc = board(
        json!({"watcher": {"id": "watcher", "kind": "logic@1", "name": "Watcher", "order": "a1", "params": {
            "program": sha, "step_rate": 60, "reads": ["lab.occurrences"], "writes": {"steps": {"type": "i32"}, "presses": {"type": "i32"}}}}}),
        json!({}),
    );
    let (shown, _) = run(&root, &doc, Vec::new());
    std::fs::remove_dir_all(&root).ok();
    assert!(
        !shown.to_string().contains("holds no physics module"),
        "the full build holds physics: {shown}"
    );
}

fn won_a_second_after_a_ball_dropped_from(height: f64) -> Value {
    let ferry = include_bytes!("../gallery/physics_01_ferry.wasm");
    let hex: String = ferry.iter().map(|b| format!("{b:02x}")).collect();
    let (root, sha) = store(&format!("drop-{height}"), &hex);
    let mut doc = board(
        json!({"game": {"id": "game", "kind": "logic@1", "name": "Game", "order": "a1", "params": {
            "program": sha, "reads": ["drop.occurrences"], "writes": {"won": {"type": "i32"}, "lost": {"type": "i32"}}}}}),
        json!({}),
    );
    doc["worlds"] = json!({"drop": {"kind": "physics.world@1", "dimensions": 3, "step_rate": 60,
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 8, "particles": 0},
        "contact_materials": {"m": {"restitution": 0, "density": 1000}},
        "shapes": {"ball": {"kind": "sphere", "radius": 0.1}, "slab": {"kind": "box", "half": [5, 0.5, 5]}},
        "bodies": {"floor": {"kind": "static", "shapes": [{"shape": "slab", "contact_material": "m"}], "pose": {"pos": [0, -0.5, 0]}},
                   "ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "m"}], "pose": {"pos": [0, height, 0]}}}}});
    let (shown, replies) = run(
        &root,
        &doc,
        vec![json!({"call": "eval", "doc": DOC, "t": F, "arrays": ["game.won"]})],
    );
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(shown["outcome"], "presented", "{shown}");
    replies[0]["arrays"]["game.won"].clone()
}

#[test]
fn a_logic_items_arrays_read_the_occurrences_of_the_world_it_reads() {
    assert_eq!(
        (won_a_second_after_a_ball_dropped_from(0.6), won_a_second_after_a_ball_dropped_from(60.0)),
        (json!(1), json!(0)),
        "a second in, the item's arrays read the ball's landing on the slab, and no landing from 60 m"
    );
}

// #860: on a presented piece that declares rewind, back (← or Page Up) is the reader's: a rewind
// to the stop before. The frames after it fold the current branch, with what the closed one saw.

const MS: i64 = F / 1000;
const DISPLAY: &str = "37D8832A-2D66-02CA-B9F7-8F30A301B230";

/// `deep-show run` over `calls`, in time order, in a room with one display (#400) and its clock;
/// each call's reply.
fn run_room(root: &Path, calls: &[Value]) -> Vec<Value> {
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "clock": {"lead": 2 * MS, "check": MS / 2},
        "displays": [{"uuid": DISPLAY, "bounds": [0, 0, 1512, 982], "scale": 2, "refresh_hz": 120, "next_vsync": F / 120, "color_space": "p3"}],
        "window": [1200, 700],
        "panels": {"main": {"rect": [0, 0, 960, 540]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": calls,
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show runs");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show answers");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    answer["replies"].as_array().expect("replies").clone()
}

fn input(ms: i64, event: Value) -> Value {
    json!({"call": "input", "at": ms * MS, "panel": "main", "event": event})
}

fn press(ms: i64) -> Value {
    input(
        ms,
        json!({"type": "control", "control": "press", "value": 1}),
    )
}

fn key(ms: i64, key: &str) -> Value {
    input(ms, json!({"type": "key", "key": key, "mods": []}))
}

/// The frame at `ms`: the counter's presses as it draws them.
fn presses_at(ms: i64) -> Value {
    json!({"call": "eval", "at": ms * MS, "doc": DOC, "t": ms * MS, "arrays": ["counter.presses"]})
}

/// A counter on a turn clock (a step runs only for a press), every step of which is a stop, with a
/// stage at the start so that full screen presents it; its presses are its seen when `seen`.
fn rewinding(sha: &str, seen: bool) -> Value {
    let mut doc = board(
        json!({"counter": {"id": "counter", "kind": "logic@1", "name": "Counter", "order": "a1", "params": {
            "program": sha, "step_rate": 60, "clock": "on_input", "reads": ["press"],
            "writes": {"steps": {"type": "i32"}, "presses": {"type": "i32"}}}}}),
        json!({"press": {"kind": "press", "class": "document", "label": "Press", "role": "button"}}),
    );
    doc["transport"]["span"] = json!("2s");
    doc["markers"] = json!({"start": {"kind": "stage", "name": "Start", "t": "0s"}});
    doc["rewind"] = json!({"stops": "counter.steps", "depth": 8});
    if seen {
        doc["rewind"]["seen"] = json!("counter.presses");
    }
    doc
}

/// The piece shown, your click in its panel and its pop-out full screen, which presents it (Marker:
/// present mode), then `calls`: their replies.
fn presenting(root: &Path, doc: &Value, calls: &[Value]) -> Vec<Value> {
    let mut all = vec![
        json!({"call": "deep_show", "at": 2 * MS, "session": "sess-alpha", "doc": DOC, "document": doc, "include": ["issues"]}),
        input(100, json!({"type": "down", "pos": [480, 270]})),
        input(160, json!({"type": "up", "pos": [480, 270]})),
    ];
    let serial = run_room(root, &all)[1]["serial"].clone();
    all.push(json!({"call": "pop_out", "at": 200 * MS, "panel": "main", "display": DISPLAY, "serial": serial, "full_screen": true}));
    all.extend(calls.iter().cloned());
    let replies = run_room(root, &all);
    assert_eq!(replies[0]["outcome"], "presented", "{}", replies[0]);
    replies[4..].to_vec()
}

#[test]
fn back_on_a_piece_that_declares_rewind_is_a_rewind_and_its_frames_fold_the_current_branch() {
    let (root, sha) = store("rewind-back", COUNTER);
    // Three presses, back, and one more: the third press is left on a closed branch.
    let r = presenting(
        &root,
        &rewinding(&sha, false),
        &[
            key(300, "ArrowRight"),
            press(400),
            press(600),
            press(800),
            key(1000, "ArrowLeft"),
            press(1200),
            presses_at(1400),
        ],
    );
    std::fs::remove_dir_all(&root).ok();
    let back = &r[4]["appended"];
    assert_eq!(
        back.as_array().map(Vec::len),
        Some(1),
        "back appends one entry: {}",
        r[4]
    );
    assert_eq!(
        back[0]["rewind"],
        json!({"to": {"stop": 1}}),
        "back is a rewind to the stop before: {}",
        r[4]
    );
    // A fresh play of the current branch (the first two presses and the one after back) counts
    // 3; the closed branch's press would make it 4.
    assert_eq!(r[6]["arrays"]["counter.presses"], json!(3), "{}", r[6]);
}

#[test]
fn what_the_closed_branch_saw_is_drawn_after_back() {
    let (root, sha) = store("rewind-seen", TALLY);
    // The presses are the piece's seen: after back, the frame shows the 3 the closed branch
    // counted, where a fresh play of the current branch's two presses shows 2.
    let r = presenting(
        &root,
        &rewinding(&sha, true),
        &[
            key(300, "ArrowRight"),
            press(400),
            press(600),
            press(800),
            key(1000, "ArrowLeft"),
            presses_at(1100),
        ],
    );
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(
        r[4]["appended"][0]["rewind"],
        json!({"to": {"stop": 1}}),
        "back is a rewind to the stop before: {}",
        r[4]
    );
    assert_eq!(r[5]["arrays"]["counter.presses"], json!(3), "{}", r[5]);
}

fn run_home(root: &Path, home: &Path, calls: Vec<Value>) -> Vec<Value> {
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": calls,
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .env("HOME", home)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show runs");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show answers");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    answer["replies"].as_array().expect("replies").clone()
}

fn logic_entry(root: &Path, home: &Path) -> Value {
    let mut cursor = Value::Null;
    loop {
        let call =
            json!({"call": "deep_kinds", "op": "list", "registry": "kind@1", "cursor": cursor});
        let reply = run_home(root, home, vec![call]).remove(0);
        let entries = reply["registries"].as_array().into_iter().flatten();
        let mut found = entries.flat_map(|r| r["entries"].as_array().into_iter().flatten());
        if let Some(e) = found.find(|e| e["name"] == "logic@1") {
            return e.clone();
        }
        cursor = reply["next"].clone();
        assert!(cursor.is_string(), "deep_kinds lists logic@1: {reply}");
    }
}

#[test]
fn deep_query_answers_a_programs_source_and_receipts_and_deep_kinds_lists_source_and_logic_provenance(
) {
    let (root, sha) = store("provenance", COUNTER);
    let home = root.join("home");
    let key = "e48643a4ffe6bd2ff913d2226d9c231085443cd2d8e5d35e4282038e692819c4";
    let receipt = json!({"item": "counter", "role": "logic", "commit": "5c5d05e455a625f395d98fa6cb5a8953c9204d4e",
        "paths": [{"path": "src/lib.rs", "hash": "83407aa94fcc905bb3e36e1645818edf5f9003757c016ea50938d7bb13c9d0fa"}],
        "toolchain": "rust@1.99.1", "lockfile": {"path": "Cargo.lock", "hash": "5f6aa2418001e94cdd2cce974f2d2e0c40118592650fb10d37feb54f8d1298dd"},
        "target": "wasm32-unknown-unknown", "build_key": key, "module": sha, "host": {"os": "macos", "arch": "aarch64"}});
    let other = json!({"build_key": key, "module": "0".repeat(64), "item": "elsewhere"});
    let dir = home.join(".deepbuild").join("rebuilds").join(key);
    std::fs::create_dir_all(&dir).expect("the store");
    std::fs::write(dir.join("macos-aarch64.json"), receipt.to_string()).expect("a receipt");
    std::fs::write(dir.join("other.json"), other.to_string()).expect("another module's receipt");
    let source = json!({"paths": ["Cargo.toml", "src/lib.rs", "src/rules.rs"], "build": {"toolchain": "rust@1.99.1",
        "lockfile": "Cargo.lock", "target": "wasm32-unknown-unknown", "command": ["cargo", "build", "--release"]}});
    let doc = board(
        json!({"counter": {"id": "counter", "kind": "logic@1", "name": "Counter", "order": "a1", "params": {
            "program": sha, "step_rate": 60, "writes": {"steps": {"type": "i32"}, "presses": {"type": "i32"}}, "source": source}}}),
        json!({}),
    );
    let replies = run_home(
        &root,
        &home,
        vec![
            json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": doc, "include": ["issues"]}),
            json!({"call": "deep_query", "session": "sess-alpha", "doc": DOC, "what": "logic", "items": ["counter"], "steps": [0]}),
        ],
    );
    let entry = logic_entry(&root, &home);
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(replies[0]["outcome"], "presented", "{}", replies[0]);
    let read = &replies[1]["logic"]["counter"];
    assert_eq!(read["source"], source, "{}", replies[1]);
    assert_eq!(read["receipts"], json!([receipt]), "{}", replies[1]);
    let fields = entry["fields"].as_array().expect("fields");
    assert!(fields.iter().any(|f| f["name"] == "source"), "{fields:?}");
    let kinds = entry["check_kinds"].as_array().expect("check_kinds");
    assert!(kinds.contains(&json!("logic.provenance")), "{kinds:?}");
}

fn git(repo: &Path, args: &[&str]) -> String {
    let out = Command::new("git")
        .arg("-C")
        .arg(repo)
        .args(args)
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .env("HOME", repo)
        .env("GIT_AUTHOR_NAME", "fixture")
        .env("GIT_AUTHOR_EMAIL", "fixture@example.invalid")
        .env("GIT_COMMITTER_NAME", "fixture")
        .env("GIT_COMMITTER_EMAIL", "fixture@example.invalid")
        .output()
        .expect("git runs");
    assert!(out.status.success(), "git {args:?}: {out:?}");
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

#[test]
fn an_invalid_logic_provenance_row_carries_the_checks_report() {
    let (root, sha) = store("provenance-invalid", COUNTER);
    let (home, repo) = (root.join("home"), root.join("claim"));
    std::fs::create_dir_all(repo.join("src")).expect("the claim's repo");
    for (path, text) in [
        ("Cargo.toml", "[package]\nname = \"counter\"\n"),
        ("src/lib.rs", "pub fn step() {}\n"),
        ("Cargo.lock", "version = 4\n"),
    ] {
        std::fs::write(repo.join(path), text).expect("a source file");
    }
    git(&repo, &["init", "-q", "-b", "main"]);
    git(&repo, &["add", "."]);
    git(&repo, &["commit", "-q", "-m", "counter"]);
    let commit = git(&repo, &["rev-parse", "HEAD"]);
    let source = json!({"paths": ["Cargo.toml", "src/lib.rs"], "build": {"toolchain": "rust@1.99.1",
        "lockfile": "Cargo.lock", "target": "wasm32-unknown-unknown", "command": ["cargo", "build", "--release"]}});
    let repo_text = repo.to_str().expect("a UTF-8 path");
    let key =
        deep_logic::provenance::build_key(&source, repo_text, &commit).expect("the build key");
    let rebuilds = home.join(".deepbuild").join("rebuilds").join(&key);
    std::fs::create_dir_all(&rebuilds).expect("the runner's store");
    std::fs::write(
        home.join(".deepbuild").join("rebuild-hosts.json"),
        r#"{"hosts": ["macos-arm64", "linux-x86_64"]}"#,
    )
    .expect("the hosts");
    for (os, arch) in [("macos", "aarch64"), ("linux", "x86_64")] {
        let receipt = json!({"item": "counter", "commit": commit, "build_key": key, "module": sha, "host": {"os": os, "arch": arch}});
        std::fs::write(rebuilds.join(format!("{os}.json")), receipt.to_string())
            .expect("a receipt");
    }
    let doc = board(
        json!({"counter": {"id": "counter", "kind": "logic@1", "name": "Counter", "order": "a1", "params": {
            "program": sha, "step_rate": 60, "writes": {"steps": {"type": "i32"}}, "source": source}}}),
        json!({}),
    );
    let check = json!({"kind": "logic.provenance", "receipts": [{"build_key": "f".repeat(64), "module": sha}]});
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 3000, "ppid": 1, "start": 100}, {"pid": 4100, "ppid": 3000, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "claims": {"claim:c1": {"session": "sess-alpha", "deliverables": [DOC], "requirements": [{"id": "req:r1", "check": check}], "repo": repo_text, "commit": commit}},
        "calls": [
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": doc, "include": ["issues"]},
            {"call": "verdict", "claim": "claim:c1"},
        ],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .env("HOME", &home)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show runs");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show answers");
    std::fs::remove_dir_all(&root).ok();
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    let row = &answer["replies"][1]["requirements"][0];
    assert_eq!(row["result"], "INVALID", "{answer}");
    let report = &row["results"][0];
    assert_eq!(report["verdict"], "INVALID", "{row}");
    assert_eq!(report["refusals"][0]["rule"], "carried_receipt", "{row}");
    assert_eq!(report["failures"], json!([]), "{row}");
    assert_eq!(report["ask"], Value::Null, "{row}");
}
