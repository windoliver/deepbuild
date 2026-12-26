mod common;

use common::{Side, Store};
use serde_json::{json, Value};

const READING: &str = "reading:01JB4213R00000000000000001";
const BOUND: &str = "01JB4213B00000000000000001";
const OTHER: &str = "01JB4213C00000000000000001";

fn world(evidence: &Store, reading: f64) -> Value {
    json!({"evidence": evidence.0,
        "record": {READING: {"session": null, "value": reading}},
        "sessions": {"alpha": {"thread": "thread-alpha", "name": "alpha",
            "process": {"pid": 0, "start": 0}}},
        "panels": {"main": {"rect": [0, 0, 320, 200]}},
        "docs": {BOUND: {"panel": "main"}, OTHER: {"panel": "main"}}})
}

fn keep_look(evidence: &Store, moss: &str) -> String {
    let mut look = deep_canvas_marks::look::shipped("clean").expect("the clean look");
    look["palette"]["moss"] = json!(moss);
    look["roles"]["moss"] = json!("moss");
    evidence.keep(&look)
}

impl Side {
    fn shows(&mut self, doc: &str, document: Value) -> Value {
        let call =
            json!({"call": "deep_show", "session": "alpha", "doc": doc, "document": document});
        let answer = self.line(json!({"call": call}));
        assert_eq!(answer["reply"]["outcome"], "presented", "{answer}");
        answer
    }

    fn bound_picture_once_other_shows(&mut self, title: &str) -> Value {
        let mut answer = self.shows(OTHER, board(title, None));
        let layers = answer["presented"]["layers"].as_array_mut();
        let bound = layers.and_then(|l| l.iter_mut().find(|l| l["doc"] == BOUND));
        bound.expect("the bound document's layer")["picture"].take()
    }
}

fn board(title: &str, source: Option<&str>) -> Value {
    let text = json!({"text": title, "font": "body", "size": 13, "box": {"w": 120, "h": 20}});
    let count = json!({"id": "count", "kind": "text@1", "name": "Count", "order": "a0",
        "params": text, "at": {"pos": [32, 72, 0]}});
    let mut doc = json!({"format": 1, "profile": "board", "title": title,
        "description": format!("{title}, a board a test shows."), "size": [320, 200],
        "items": {"count": count}});
    if let Some(source) = source {
        let params = &mut doc["items"]["count"]["params"];
        params["text"] = json!("");
        params["numerals"] = json!("tabular");
        params["widest"] = json!("999,999");
        doc["bound_values"] =
            json!({"count-value": {"target": "items/count/params/text", "source": source}});
    }
    doc
}

fn block_of_moss(look: &str) -> Value {
    let license = json!({"id": "Apache-2.0", "terms": "Apache License, version 2.0.",
        "shareable": true, "credit": "Made by deep-show's tests."});
    json!({"format": 1, "profile": "board", "title": "Moss",
        "description": "A block in a role its own look colors.", "size": [320, 200],
        "look": {"asset": "mossy@1"}, "assets": {"mossy": {"sha256": look, "license": license}},
        "items": {"block": {"id": "block", "kind": "rect@1", "name": "Block", "order": "a0",
            "params": {"box": [40, 40, 120, 80], "paint": {"fill": {"role": "moss"}}}}}})
}

fn picture_sent<'a>(answer: &'a Value, doc: &str) -> Option<&'a str> {
    let layers = answer["presented"]["layers"].as_array()?;
    layers.iter().find(|l| l["doc"] == doc)?["picture"].as_str()
}

#[test]
fn a_layer_keeps_its_own_documents_colors_once_another_document_is_shown_and_once_it_is_patched() {
    let evidence = Store::new("5728");
    let mut side = Side::open(world(&evidence, 1.0));
    let looks = ["#e0c060", "#60c0e0"].map(|moss| keep_look(&evidence, moss));
    let [first, other] = [(BOUND, &looks[0]), (OTHER, &looks[1])].map(|(doc, look)| {
        let answer = side.shows(doc, block_of_moss(look));
        let sent = [BOUND, OTHER].map(|doc| picture_sent(&answer, doc).map(str::to_string));
        (answer["reply"]["rev"].clone(), sent)
    });
    let (rev, [Some(picture), None]) = first else {
        panic!("the first document's layer alone has a picture: {first:?}");
    };
    let (_, [sent_again, Some(others)]) = other else {
        panic!("the other document's layer has a picture: {other:?}");
    };
    assert_ne!(picture, others, "the two looks color the block apart");
    assert!(
        sent_again.is_none_or(|p| p == picture),
        "another document's look leaves the first one's picture as it was"
    );
    let patch = json!({"patch": "01JB5728P00000000000000001", "doc": BOUND, "base": rev,
        "reason": "a name", "ops": [{"op": "set", "id": "block", "path": "items/block/name", "value": "Moss"}]});
    let call = json!({"call": "deep_show", "session": "alpha", "doc": BOUND, "patch": patch});
    let patched = side.line(json!({"call": call}));
    assert_eq!(patched["reply"]["outcome"], "applied", "{patched}");
    assert_eq!(
        picture_sent(&patched, BOUND),
        Some(picture.as_str()),
        "{patched}"
    );
}

#[test]
fn a_cards_grain_is_in_the_picture_sent_in_deep_shows_own_and_in_a_frame_drawn_back() {
    let evidence = Store::new("grain");
    let mut side = Side::open(world(&evidence, 1.0));
    let stops = json!([{"at": 0, "role": "muted"}, {"at": 1, "role": "ink"}]);
    let grain = json!({"noise": {"kind": "fractal", "scale": 40, "seed": 7, "stops": stops}});
    let mut document = board("Grain", None);
    document["items"] = json!({"card": {"id": "card", "kind": "rect@1", "name": "Card",
        "order": "a0", "params": {"box": [20, 20, 280, 160], "paint": {"fill": grain}}}});
    let show = json!({"call": "deep_show", "session": "alpha", "doc": OTHER,
        "document": document, "t": "0s", "include": ["pixels"]});
    let back =
        json!({"call": "render_back", "session": "alpha", "doc": OTHER, "t": "0s", "rev": 1});
    let [shown, back] = [show, back].map(|call| side.line(json!({ "call": call })));
    let own = |answer: &'_ Value| answer["reply"]["snapshots"][0]["sha256"].clone();
    let sent = json!(picture_sent(&shown, OTHER));
    for (what, picture) in [
        ("sent", sent),
        ("shown", own(&shown)),
        ("drawn back", own(&back)),
    ] {
        let sha = picture.as_str().expect("a picture");
        let picture = common::picture(&evidence.0, sha).to_rgb8();
        let shades: std::collections::BTreeSet<_> = picture.pixels().map(|p| p.0).collect();
        assert!(shades.len() > 50, "{what}: {} shades", shades.len());
    }
}

#[test]
fn a_layer_whose_bound_reading_changed_is_drawn_again_when_another_document_is_presented() {
    let evidence = Store::new("4213");
    let mut side = Side::open(world(&evidence, 1.0));
    side.shows(BOUND, board("Bound", Some(READING)));
    let before = side.bound_picture_once_other_shows("Other early");
    side.takes(world(&evidence, 2.0));
    let after = side.bound_picture_once_other_shows("Other later");
    assert!(
        before.is_string(),
        "the bound document's layer has a picture: {before}"
    );
    assert_ne!(
        before, after,
        "the bound document's picture is drawn again once the reading it binds changed"
    );
}
