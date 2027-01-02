use std::borrow::Cow;

use serde_json::{json, Value};

use super::with_named_defaults;
use crate::document::variants;
use crate::kinds::registry;

const PART: &str = "items/dot/params/center/0";

fn page(more: Value) -> Value {
    let circle = json!({"kind": "circle@1", "params": {"r": 20}});
    let mut doc = json!({"items": {"dot": circle, "other": circle}});
    for (section, held) in more.as_object().into_iter().flatten() {
        doc[section] = held.clone();
    }
    doc
}

fn drawn(doc: &Value) -> Value {
    with_named_defaults(Cow::Borrowed(doc), &registry()).into_owned()
}

fn centered(doc: &Value) -> Vec<String> {
    let items = drawn(doc)["items"].take();
    let held = items.as_object().into_iter().flatten();
    let filled = held.filter(|(_, item)| item["params"]["center"] == json!([0, 0]));
    filled.map(|(id, _)| id.clone()).collect()
}

#[test]
fn each_section_that_names_a_params_part_fills_in_its_default() {
    for more in [
        json!({"bound_values": {"one": {"target": PART, "source": "data/x"}}}),
        json!({"channels": {"one": {"target": PART, "type": "f32", "keys": {}}}}),
        json!({"constraints": {"one": {"kind": "follow_path", "fraction": {"path": PART}}}}),
        json!({"controls": {"one": {"kind": "slider", "binds": [PART]}}}),
        json!({"controls": {"one": {"kind": "stages", "stages": {"a": {"set": {PART: 4}}}}}}),
        json!({"drivers": {"one": {"target": PART, "expr": "4"}}}),
        json!({"drivers": {"one": {"target": "data/x", "vars": {"name": PART}}}}),
        json!({"variants": {"one": {"options": [{"name": "a",
            "patch": [{"op": "set", "path": PART, "value": 4}]}]}}}),
        json!({"worlds": {"one": {"outputs": {"ball": {"from": "ball", "to": PART}}}}}),
    ] {
        assert_eq!(centered(&page(more.clone())), ["dot"], "{more}");
    }
}

#[test]
fn a_formulas_var_in_an_item_fills_in_the_default_it_reads() {
    let mut doc = page(json!({}));
    doc["items"]["curve"] = json!({"kind": "path@1",
        "params": {"function": {"y": "x + c", "vars": {"c": PART}}}});
    assert_eq!(centered(&doc), ["dot"]);
}

#[test]
fn words_that_read_as_a_path_fill_in_nothing() {
    let option = json!({"name": PART, "label": PART,
        "patch": [{"op": "set", "path": "items/note/params/text", "value": PART}]});
    let mut doc = page(json!({
        "title": PART,
        "description": PART,
        "card": {"lines": [PART]},
        "script": {"one": {"text": PART}},
        "controls": {"one": {"kind": "choice", "label": PART, "options": [PART],
            "default": PART}},
        "channels": {"says": {"target": "items/note/params/text", "type": "text",
            "keys": {"a": {"t": "0s", "value": PART}}}},
        "variants": {"one": {"default": PART, "options": [option]}},
    }));
    doc["items"]["note"] = json!({"kind": "text@1", "name": PART, "params": {"text": PART}});
    assert!(centered(&doc).is_empty(), "{:?}", centered(&doc));
}

#[test]
fn a_clips_slot_fills_in_the_defaults_of_the_items_placed_in_it() {
    let clips = json!({
        "slide": {"slots": {"who": {"type": "circle@1"}},
            "channels": {"x": {"target": "slot:who/params/center/0"}}},
        "unplaced": {"slots": {"who": {"type": "circle@1"}},
            "channels": {"x": {"target": "slot:who/params/center/1"}}},
    });
    let states = json!({"up": {"value": 0, "clip": "slide"}});
    for (placement, expected) in [
        (json!({"clip": "slide", "slots": {"who": "dot"}}), vec!["dot"]),
        (
            json!({"clip": "slide", "slots": {"who": ["dot", "other"]}}),
            vec!["dot", "other"],
        ),
        (
            json!({"slots": {"who": "other"},
                "recipe": {"blend2": {"clips": [{"clip": "slide", "at": [0, 0]}]}}}),
            vec!["other"],
        ),
        (
            json!({"recipe": {"anim.states": {"item": "dot", "states": states}}}),
            vec!["dot"],
        ),
        (json!({"clip": "slide", "slots": {"whom": "dot"}}), vec![]),
    ] {
        let doc = page(json!({"clips": clips, "placements": {"p": placement}}));
        assert_eq!(centered(&doc), expected, "{placement}");
    }
}

#[test]
fn a_states_set_fills_in_the_default_it_returns_the_item_to() {
    let states = json!({"up": {"value": 0, "clip": "c"},
        "down": {"value": 1, "clip": "c", "set": {"params/center/0": 9}}});
    let recipe = json!({"anim.states": {"item": "other", "states": states}});
    let doc = page(json!({"placements": {"p": {"recipe": recipe}}}));
    assert_eq!(centered(&doc), ["other"]);
}

#[test]
fn an_option_that_creates_an_item_and_sets_one_part_of_it_keeps_the_rest_of_its_default() {
    let ring = json!({"id": "ring", "kind": "circle@1", "params": {"r": 5}});
    let patch = json!([{"op": "create", "item": ring},
        {"op": "set", "path": "items/ring/params/center/0", "value": 4},
        {"op": "set", "path": "items/ring/at/pos/1", "value": 7}]);
    let option = json!({"name": "a", "patch": patch});
    let doc = page(json!({"variants": {"one": {"default": "a", "options": [option]}}}));
    let filled = drawn(&doc);
    let shown = variants::applied(&filled, &Default::default());
    let ring = &shown["items"]["ring"];
    assert_eq!(ring["params"]["center"], json!([4, 0]));
    assert_eq!(ring["at"]["pos"], json!([0, 7, 0]));
}
