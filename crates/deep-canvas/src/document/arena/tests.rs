use std::time::Duration;

use serde_json::{json, Value};

use super::merged_line;
use crate::canon::revision_hash;
use crate::document::{merge, merge_as, DocShape, Merged};
use crate::kinds::registry;

fn slab(id: &str, width: u32) -> Value {
    json!({"id": id, "kind": "test.slab@3", "layer": "main", "name": id, "order": "a0",
           "params": {"width": width}})
}

fn clean() -> Value {
    json!({
        "format": 1, "id": "doc-1", "profile": "board", "title": "Me\"rge", "description": "D",
        "size": [100, 100],
        "layers": {"main": {"writer": "you:you", "title": "You", "order": "a0"}},
        "channels": {"slide": {"target": "items/x/params/width", "type": "f32",
                               "keys": {"k0": {"t": "0s", "value": 1, "interp": "linear"}}}},
        "items": {"x": slab("x", 2), "y": slab("y", 3), "z": slab("z", 4)},
    })
}

fn base() -> Value {
    json!({
        "format": 1, "profile": "board", "title": "Merge", "size": [100, 100],
        "requires": {"kinds": ["acme.gizmo@2.4"]},
        "layers": {"main": {"writer": "you:you", "title": "You", "order": "a0"}},
        "channels": {"slide": {"target": "items/x/params/width", "type": "f32",
                               "keys": {"k0": {"t": "0s", "value": 1, "interp": "linear"}}}},
        "items": {
            "x": slab("x", 2), "y": slab("y", 3), "z": slab("z", 4),
            "q\"uote": slab("q\"uote", 5),
            "gizmo": {"kind": "acme.gizmo@2", "id": "gizmo", "zeta": 1, "alpha": [1, 2],
                      "layer": "main", "order": "a1", "name": "gizmo"},
        },
    })
}

fn slow(base: &Value, a: &Value, b: &Value) -> String {
    answered(merge(base, a, b, &registry()))
}

fn answered(merged: Merged) -> String {
    let kinds = registry();
    let answer = match merged {
        Merged::Clean(doc) => {
            let hash = revision_hash(&doc, &DocShape::new(&doc, &kinds)).expect("hashes");
            json!({"outcome": "merged", "doc": doc, "hash": hash})
        }
        Merged::Conflict(entries) => json!({
            "outcome": "conflict",
            "conflicts": entries.iter().map(|(map, id)| json!({"id": id, "map": map})).collect::<Vec<_>>(),
        }),
        Merged::Invalid(issues) => json!({
            "outcome": "invalid",
            "issues": issues.iter().map(|i| i.to_json()).collect::<Vec<_>>(),
        }),
    };
    answer.to_string()
}

fn fast(base: &Value, a: &Value, b: &Value) -> Option<String> {
    let line = json!({"base": base, "a": a, "b": b}).to_string();
    merged_line(&line, &registry(), None, None, &|| Duration::ZERO)
}

#[test]
fn the_arena_merge_answers_as_the_value_merge_does_byte_for_byte() {
    let doc = clean();
    let mut cases = Vec::new();
    let (mut a, mut b) = (doc.clone(), doc.clone());
    a["items"]["x"]["params"]["width"] = json!(7);
    b["items"]["y"]["params"]["width"] = json!(8);
    b["title"] = json!("Merged");
    b["items"]["new"] = slab("new", 9);
    cases.push(("disjoint edits, a new item and a title", a, b));
    let (mut a, b) = (doc.clone(), doc.clone());
    a["items"].as_object_mut().unwrap().shift_remove("z");
    a["requires"] = json!({"kinds": ["test.slab@3.0"]});
    cases.push(("a delete and a side's requires", a, b));
    let (a, mut b) = (doc.clone(), doc.clone());
    b["layers"]["side"] = json!({"writer": "agent:thread-b", "title": "B", "order": "a1"});
    cases.push(("a layer added", a, b));
    for (name, a, b) in &cases {
        assert_eq!(
            fast(&doc, a, b).as_deref(),
            Some(slow(&doc, a, b).as_str()),
            "{name}"
        );
        assert_eq!(
            fast(&doc, b, a).as_deref(),
            Some(slow(&doc, b, a).as_str()),
            "{name}, sides swapped"
        );
    }
}

#[test]
fn a_merge_the_arena_cannot_read_falls_back_to_the_value_merge() {
    let doc = clean();
    let mut accented = doc.clone();
    accented["items"]["é"] = slab("é", 1);
    assert_eq!(fast(&doc, &accented, &doc), None);
    assert_eq!(fast(&doc, &json!([]), &doc), None);
    let (mut a, mut b) = (doc.clone(), doc.clone());
    a["items"]["x"]["params"]["width"] = json!(5);
    b["items"]["x"]["params"]["width"] = json!(6);
    a["title"] = json!("A");
    b["title"] = json!("B");
    assert_eq!(fast(&doc, &a, &b), None);
    let (mut a, mut b) = (doc.clone(), doc.clone());
    a["items"]["x"]["params"]["width"] = json!(5);
    b["items"]["x"]["name"] = json!("ex");
    assert_eq!(fast(&doc, &a, &b), None);
}

#[test]
fn a_merge_with_writers_answers_as_merge_as_does_inside_and_outside_their_layers() {
    let mut doc = clean();
    doc["layers"]["side"] = json!({"writer": "agent:thread-b", "title": "B", "order": "a1"});
    doc["items"]["s"] = json!({"id": "s", "kind": "test.slab@3", "layer": "side", "name": "s",
                               "order": "a2", "params": {"width": 6}});
    let mut cases = Vec::new();
    let (mut a, mut b) = (doc.clone(), doc.clone());
    a["items"]["x"]["params"]["width"] = json!(7);
    b["items"]["s"]["params"]["width"] = json!(8);
    cases.push((
        "each writer in its own layer",
        ["you:you", "agent:thread-b"],
        a,
        b,
    ));
    let (a, mut b) = (doc.clone(), doc.clone());
    b["items"]["x"]["params"]["width"] = json!(9);
    b["items"]["s"]["layer"] = json!("main");
    cases.push((
        "an agent's edits in another writer's layer",
        ["you:you", "agent:thread-b"],
        a,
        b,
    ));
    let (a, mut b) = (doc.clone(), doc.clone());
    b["layers"]["main"]["title"] = json!("Mine");
    b["items"]["t"] = json!({"id": "t", "kind": "test.slab@3", "layer": "side", "name": "t",
                             "order": "a3", "params": {"width": 2}});
    cases.push((
        "an agent retitles another writer's layer",
        ["you:you", "agent:thread-b"],
        a,
        b,
    ));
    for (name, [wa, wb], a, b) in &cases {
        let line = json!({"base": doc, "a": a, "b": b, "writers": {"a": wa, "b": wb}});
        let slow = answered(merge_as(&doc, (a, wa), (b, wb), &registry()));
        let fast = merged_line(&line.to_string(), &registry(), None, None, &|| {
            Duration::ZERO
        });
        assert_eq!(fast.as_deref(), Some(slow.as_str()), "{name}");
    }
}

#[test]
fn a_merge_answers_merged_over_errors_both_sides_had_and_invalid_on_an_error_only_the_merge_makes()
{
    let errors = base();
    let mut a = errors.clone();
    a["items"]["gizmo"]["zeta"] = json!(2);
    let merged = slow(&errors, &a, &errors);
    assert!(merged.starts_with("{\"outcome\":\"merged\""));
    assert_eq!(fast(&errors, &a, &errors).as_deref(), Some(merged.as_str()));
    let doc = clean();
    let (mut a, mut b) = (doc.clone(), doc.clone());
    a["items"].as_object_mut().unwrap().shift_remove("y");
    b["channels"]["lift"] = json!({"target": "items/y/params/width", "type": "f32",
                                    "keys": {"k0": {"t": "0s", "value": 2, "interp": "linear"}}});
    let invalid = slow(&doc, &a, &b);
    assert!(invalid.starts_with("{\"outcome\":\"invalid\""), "{invalid}");
    assert_eq!(fast(&doc, &a, &b).as_deref(), Some(invalid.as_str()));
    assert_eq!(
        fast(&doc, &b, &a).as_deref(),
        Some(slow(&doc, &b, &a).as_str())
    );
}
