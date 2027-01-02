mod common;

use common::{Side, Store};
use serde_json::{json, Value};

const DOC: &str = "01JB1790D00000000000000071";

fn open(evidence: &Store, recorded: Value) -> Side {
    let session =
        json!({"thread": "thread-alpha", "name": "alpha", "process": {"pid": 0, "start": 0}});
    Side::open(json!({"evidence": evidence.0, "record": {}, "packs": [],
        "sessions": {"alpha": session},
        "panels": {"main": {"rect": [0, 0, 320, 200]}},
        "docs": {DOC: {"panel": "main", "recorded": recorded}}}))
}

fn placed(at: Value) -> Value {
    json!({"id": "card", "kind": "rect@1", "name": "card", "order": "a0", "at": at,
        "params": {"box": [0, 0, 40, 40], "paint": {"fill": {"role": "ink"}}}})
}

fn unplaced() -> Value {
    let mut card = placed(json!({}));
    card.as_object_mut().expect("the card").remove("at");
    card
}

fn nodes_of(side: &mut Side) -> Vec<String> {
    let answer = side.line(json!({"call": {"call": "eval", "doc": DOC, "t": 0}}));
    let nodes = answer["reply"]["nodes"].as_array().expect("nodes");
    assert!(!nodes.is_empty(), "{answer}");
    let told = |n: &Value| {
        format!(
            "{} {} key {} result {}",
            n["operator"], n["item"], n["key"], n["result"]
        )
    };
    nodes.iter().map(told).collect()
}

fn queried(side: &mut Side, path: &str) -> Vec<String> {
    let query = json!({"call": "deep_query", "session": "alpha", "doc": DOC,
        "paths": [path], "at": ["0s"]});
    let reply = side.line(json!({"call": query}))["reply"].take();
    let [value, key] = ["values", "keys"].map(|held| reply[held][path][0].clone());
    vec![format!("{path} key {key}"), format!("{path} is {value}")]
}

fn first_and_reopened<R>(name: &str, card: Value, read: impl Fn(&mut Side) -> R) -> [R; 2] {
    let evidence = Store::new(name);
    let mut side = open(&evidence, json!([]));
    let document = json!({"format": 1, "profile": "board", "title": "Probe",
        "description": "A probe.", "size": [320, 200], "items": {"card": card}});
    let show = json!({"call": "deep_show", "session": "alpha", "doc": DOC, "document": document});
    let answer = side.line(json!({"call": show}));
    let presented = &answer["presented"];
    assert_eq!(answer["reply"]["outcome"], "presented", "{answer}");
    let [kind, id] = ["kind", "id"].map(|k| presented["writer"][k].as_str().expect("a writer"));
    let row = json!({"rev": presented["rev"], "writer": format!("{kind}:{id}"),
        "patch": presented["patch"], "hash": presented["hash"],
        "evidence": [presented["hash"], presented["closure"]]});
    let first = read(&mut side);
    drop(side);
    [first, read(&mut open(&evidence, json!([row])))]
}

fn assert_reopens_alike(name: &str, card: Value, read: impl Fn(&mut Side) -> Vec<String>) {
    let [first, again] = first_and_reopened(name, card, read);
    assert_eq!(first.len(), again.len());
    let parted = first.iter().zip(&again).filter(|(a, b)| a != b);
    let parted: Vec<String> = parted
        .map(|(a, b)| format!("{a}\n  reopened {b}"))
        .collect();
    assert!(parted.is_empty(), "{}", parted.join("\n"));
}

#[test]
fn an_item_placed_at_the_default_place_evaluates_the_same_reopened() {
    let card = placed(json!({"pos": [0, 0, 0]}));
    assert_reopens_alike("1790-reopen-default", card, nodes_of);
}

#[test]
fn an_item_placed_finer_than_its_field_holds_evaluates_the_same_reopened() {
    let card = placed(json!({"pos": [0.1234567891, 0, 0]}));
    assert_reopens_alike("1790-reopen-fine", card, nodes_of);
}

#[test]
fn an_item_without_a_place_evaluates_the_same_reopened() {
    assert_reopens_alike("1790-reopen-absent", unplaced(), nodes_of);
}

#[test]
fn an_item_moved_from_the_default_place_evaluates_the_same_reopened() {
    let card = placed(json!({"pos": [1, 0, 0]}));
    assert_reopens_alike("1790-reopen-moved", card, nodes_of);
}

#[test]
fn a_fraction_its_field_holds_reads_as_it_was_written() {
    let card = placed(json!({"pos": [0.1, 0, 0]}));
    let path = "items/card/at/pos/0";
    let read = |side: &mut Side| queried(side, path)[1].clone();
    let written = format!("{path} is 0.1");
    let both = first_and_reopened("1790-reopen-fraction", card, read);
    assert_eq!(both, [written.clone(), written]);
}

#[test]
fn a_field_written_at_its_default_reads_as_that_default_first_shown_and_reopened() {
    let card = json!({"id": "card", "kind": "test.rect@1", "name": "card", "order": "a0",
        "visible": true, "params": {"w": 100, "h": 20}});
    let paths = ["items/card/params/w", "items/card/visible"];
    let told = ["100", "true"];
    let evaluated = |side: &mut Side| {
        let call = json!({"call": "eval", "doc": DOC, "t": 0, "paths": paths});
        let reply = side.line(json!({"call": call}))["reply"].take();
        paths.map(|path| reply["values"][path].to_string())
    };
    let both = first_and_reopened("1790-reopen-evaluated", card.clone(), evaluated);
    assert_eq!(both, [told.map(String::from), told.map(String::from)]);
    for path in paths {
        let read = |side: &mut Side| queried(side, path);
        assert_reopens_alike("1790-reopen-queried", card.clone(), read);
    }
}
