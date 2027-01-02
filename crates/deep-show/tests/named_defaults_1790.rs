mod common;

use common::{Side, Store};
use serde_json::{json, Value};

const DOC: &str = "01JB1790D00000000000000081";
const PATCH: &str = "01JB1790P00000000000000081";
const CLAIM: &str = "claim:01JB1790C00000000000000081";
const FIELDS: &str = "req:01JB1790Q00000000000000081";
const HALF_A_SECOND: i64 = 352_800_000;

fn open(evidence: &Store, recorded: Value) -> Side {
    open_judged(evidence, recorded, json!({"kind": "document.validate"}))
}

fn open_judged(evidence: &Store, recorded: Value, check: Value) -> Side {
    let session =
        json!({"thread": "thread-alpha", "name": "alpha", "process": {"pid": 0, "start": 0}});
    let fields = json!({"id": FIELDS, "check": check});
    Side::open(json!({"evidence": evidence.0, "record": {}, "packs": [],
        "sessions": {"alpha": session},
        "panels": {"main": {"rect": [0, 0, 320, 200]}},
        "docs": {DOC: {"panel": "main", "recorded": recorded}},
        "claims": {CLAIM: {"session": "alpha", "deliverables": [DOC],
            "requirements": [fields]}}}))
}

fn called(side: &mut Side, call: Value) -> Value {
    side.line(json!({ "call": call }))
}

fn wrote(side: &mut Side, field: &str, held: Value, outcome: &str) -> Value {
    let mut call = json!({"call": "deep_show", "session": "alpha", "doc": DOC});
    call[field] = held;
    let answer = called(side, call);
    assert_eq!(answer["reply"]["outcome"], json!(outcome), "{answer}");
    let presented = &answer["presented"];
    let [kind, id] = ["kind", "id"].map(|k| presented["writer"][k].as_str().expect("a writer"));
    json!({"rev": presented["rev"], "writer": format!("{kind}:{id}"),
        "patch": presented["patch"], "hash": presented["hash"],
        "evidence": [presented["hash"], presented["closure"]]})
}

fn shape(id: &str, kind: &str, params: Value) -> Value {
    let mut held = params;
    held["paint"] = json!({"fill": {"role": "ink"}});
    json!({"id": id, "kind": kind, "name": id, "order": "a0", "params": held})
}

fn page_with(sections: Value) -> Value {
    let mut page = json!({"format": 1, "profile": "board", "title": "Probe",
        "description": "A probe.", "size": [320, 200], "transport": {"span": "1s"},
        "items": {
            "dot": shape("dot", "circle@1", json!({"center": [0, 0], "r": 20, "inner_r": 0})),
            "card": shape("card", "rect@1", json!({"box": [0, 0, 40, 40]}))}});
    for (section, entries) in sections.as_object().into_iter().flatten() {
        for (id, entry) in entries.as_object().into_iter().flatten() {
            page[section][id] = entry.clone();
        }
    }
    page
}

fn judged(side: &mut Side, name: &str) -> Value {
    let verdict = called(side, json!({"call": "verdict", "claim": CLAIM}))["reply"].take();
    let mut rows = verdict["requirements"].as_array().into_iter().flatten();
    let row = rows.find(|row| row["id"] == FIELDS);
    row.unwrap_or_else(|| panic!("{name}: {verdict}")).clone()
}

fn judged_valid(side: &mut Side, name: &str) {
    let row = judged(side, name);
    assert_eq!(row["result"], "PASS", "{name}: {row}");
}

fn value_at(side: &mut Side, t: i64, path: &str) -> Option<f64> {
    let call = json!({"call": "eval", "doc": DOC, "t": t, "paths": [path]});
    called(side, call)["reply"]["values"][path].as_f64()
}

fn draws(side: &mut Side, item: &str) -> bool {
    let answer = called(side, json!({"call": "eval", "doc": DOC, "t": 0}));
    let mut nodes = answer["reply"]["nodes"].as_array().into_iter().flatten();
    nodes.any(|node| node["item"] == item)
}

fn slid(target: &str) -> Value {
    let keys = json!({"a": {"t": "0s", "value": 30}, "b": {"t": "1s", "value": 30}});
    json!({"target": target, "type": "f32", "keys": keys})
}

const PART: &str = "items/dot/params/center/0";

fn pages_that_name_a_part() -> [(&'static str, Value, &'static str); 4] {
    let moved = "items/card/at/pos/0";
    let clip = json!({"slots": {"who": {"type": "circle@1", "required": true}}, "span": "1s",
        "channels": {"x": slid("slot:who/params/center/0")}});
    let placed = json!({"clip": "slide", "slots": {"who": "dot"}, "start": 0});
    let keyed = json!({"channels": {"x": slid(PART)}});
    let driven = json!({"drivers": {"x": {"target": PART, "expr": "30"}}});
    let read = json!({"drivers": {"x": {"target": moved, "expr": "c + 30", "vars": {"c": PART}}}});
    let bound = json!({"clips": {"slide": clip}, "placements": {"p": placed}});
    [
        ("channel", keyed, PART),
        ("driver-target", driven, PART),
        ("driver-var", read, moved),
        ("clip-slot", bound, PART),
    ]
}

#[test]
fn a_document_that_names_a_part_of_a_default_passes_its_claim_and_keeps_its_item() {
    for (name, sections, path) in pages_that_name_a_part() {
        let evidence = Store::new(&format!("1790-named-{name}"));
        let mut side = open(&evidence, json!([]));
        let shown = wrote(&mut side, "document", page_with(sections), "presented");
        judged_valid(&mut side, name);

        let op = json!({"op": "set", "id": "card", "path": "items/card/params/box",
            "value": [0, 0, 50, 50]});
        let patch = json!({"patch": PATCH, "doc": DOC, "base": 1, "reason": "a test",
            "ops": [op]});
        let patched = wrote(&mut side, "patch", patch, "applied");
        assert!(draws(&mut side, "dot"), "{name} patched");
        drop(side);

        let mut side = open(&evidence, json!([shown, patched]));
        judged_valid(&mut side, name);
        assert!(draws(&mut side, "dot"), "{name} reopened");
        let held = value_at(&mut side, HALF_A_SECOND, path);
        assert_eq!(held, Some(30.0), "{name}");

        let read = json!({"call": "read", "doc": DOC});
        let mut read = called(&mut side, read)["reply"]["document"].take();
        read["title"] = json!("Sent back");
        wrote(&mut side, "document", read, "presented");
        judged_valid(&mut side, name);
    }
}

#[test]
fn a_cue_moves_a_part_of_a_default_from_that_default_first_shown_and_reopened() {
    let evidence = Store::new("1790-named-cue");
    let go = json!({"id": "go", "targets": ["dot"], "span": "1s",
        "set": {"params/center/0": 40}});
    let list = json!({"id": "mover", "kind": "cues@1", "name": "Mover", "order": "a8",
        "params": {"cues": [go]}});
    let page = page_with(json!({"items": {"mover": list}}));
    let ends = |side: &mut Side| [0, 2 * HALF_A_SECOND - 1].map(|t| value_at(side, t, PART));
    let whole = |ends: [Option<f64>; 2]| ends.map(|end| end.map(f64::round));

    let mut side = open(&evidence, json!([]));
    let shown = wrote(&mut side, "document", page, "presented");
    assert_eq!(whole(ends(&mut side)), [Some(0.0), Some(40.0)]);
    drop(side);
    let mut side = open(&evidence, json!([shown]));
    assert_eq!(whole(ends(&mut side)), [Some(0.0), Some(40.0)]);
}

#[test]
fn a_state_returns_a_field_to_its_default_first_shown_and_reopened() {
    let evidence = Store::new("1790-named-state");
    let program = common::put(&evidence.0, &common::unhex(common::COUNTER));
    let writes = json!({"steps": {"type": "i32"}, "presses": {"type": "i32"}});
    let game = json!({"id": "game", "kind": "logic@1", "name": "Game", "order": "a9",
        "params": {"program": program, "step_rate": 60, "reads": ["press"], "writes": writes}});
    let press = json!({"kind": "press", "class": "document", "label": "Press",
        "role": "button", "keys": {"t": 1}});
    let clip = json!({"slots": {"who": {"type": "circle@1", "required": true}}, "span": "1s",
        "channels": {"x": slid("slot:who/at/pos/0")}});
    let states = json!({"full": {"value": 0, "clip": "slide"},
        "ring": {"value": 1, "clip": "slide", "set": {"params/inner_r": 12}}});
    let recipe = json!({"anim.states": {"item": "dot", "state": "game.presses",
        "fade": 0.2, "states": states}});
    let page = page_with(json!({"items": {"game": game}, "controls": {"press": press},
        "clips": {"slide": clip}, "placements": {"moves": {"recipe": recipe}}}));

    let inner = |side: &mut Side, t: i64| {
        let press = |seq: i64, t: i64| {
            json!({"t": t, "seq": seq, "control": "press", "value": 1, "writer": "you"})
        };
        let track = json!([press(0, HALF_A_SECOND / 2), press(1, HALF_A_SECOND)]);
        let path = "items/dot/params/inner_r";
        let call = json!({"call": "eval", "doc": DOC, "t": t, "paths": [path], "track": track});
        called(side, call)["reply"]["values"][path].as_f64()
    };
    let in_and_after = |side: &mut Side| [3, 6].map(|n| inner(side, HALF_A_SECOND * n / 4));

    let mut side = open(&evidence, json!([]));
    let shown = wrote(&mut side, "document", page, "presented");
    judged_valid(&mut side, "first shown");
    assert_eq!(in_and_after(&mut side), [Some(12.0), Some(0.0)]);
    drop(side);
    let mut side = open(&evidence, json!([shown]));
    judged_valid(&mut side, "reopened");
    assert_eq!(in_and_after(&mut side), [Some(12.0), Some(0.0)]);
}

fn scene_with(sections: Value) -> Value {
    let mark = |id: &str, x: u32| {
        let mut mark = shape(id, "mark.box@1", json!({"size": [1.2, 1.2, 1.2]}));
        mark["at"] = json!({"pos": [x, 0, 0]});
        mark
    };
    let mut scene = json!({"format": 1, "profile": "scene", "title": "Probe",
        "description": "A probe.", "size": [320, 180], "camera": "cam",
        "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
        "items": {"middle": mark("middle", 0), "aside": mark("aside", 2),
            "cam": {"id": "cam", "kind": "camera@1", "name": "cam", "order": "a1",
                "params": {"projection": "perspective", "position": [0, 0, 10],
                    "target": [0, 0, 0]}}}});
    for (section, entries) in sections.as_object().into_iter().flatten() {
        scene[section] = entries.clone();
    }
    scene
}

#[test]
fn a_framing_check_judges_the_lens_and_the_place_that_are_drawn_first_shown_and_reopened() {
    let keys = json!({"a": {"t": "0s", "value": 5}, "b": {"t": "1s", "value": 5}});
    let keyed = json!({
        "shots": {"one": {"start": "0s", "end": "1s", "camera": "cam", "keyed": true}},
        "channels": {"zoom": {"target": "items/cam/params/fov", "type": "f32", "keys": keys}}});
    let slider = json!({"kind": "slider", "class": "document", "label": "Move",
        "role": "slider", "range": [0, 30], "default": 0, "binds": ["items/middle/at/pos/0"]});
    let bound = json!({"controls": {"move": slider}});
    let framing = |kept: &str| json!({"kind": "camera.framing", "keep": [kept]});
    let mut swept = framing("middle");
    swept["sweeps"] = json!({"move": 2});
    for (name, sections, check, kept) in [
        ("still-lens", json!({}), framing("aside"), None),
        ("keyed-lens", keyed, framing("aside"), Some("aside")),
        ("slider", bound, swept, Some("middle")),
    ] {
        let evidence = Store::new(&format!("1790-framed-{name}"));
        let cut = |side: &mut Side, when: &str| {
            let row = judged(side, name);
            let expected = if kept.is_some() { "FAIL" } else { "PASS" };
            assert_eq!(row["result"], expected, "{name} {when}: {row}");
            let mut issues = row["issues"].as_array().into_iter().flatten();
            let cut = issues.find_map(|issue| issue["actual"]["cut"][0].as_str());
            assert_eq!(cut, kept, "{name} {when}: {row}");
        };
        let mut side = open_judged(&evidence, json!([]), check.clone());
        let scene = scene_with(sections);
        let shown = wrote(&mut side, "document", scene, "presented");
        cut(&mut side, "first shown");
        drop(side);
        cut(&mut open_judged(&evidence, json!([shown]), check), "reopened");
    }
}
