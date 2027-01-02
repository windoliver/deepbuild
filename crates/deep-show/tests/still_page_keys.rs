mod common;

use common::panel::{middle, page, Panel, DOC, SECONDS};
use serde_json::{json, Value};

const CARD: [i32; 4] = [380, 210, 200, 120];

fn taking_keys(mut doc: Value) -> Value {
    doc["controls"]["moves"] = json!({"kind": "actions", "class": "document", "label": "Moves",
        "role": "application", "actions": {"jump": {"keys": ["Space"]}}});
    doc
}

#[test]
fn a_still_page_whose_control_takes_keys_says_so_with_its_last_entry_and_one_without_says_neither()
{
    let mut panel = Panel::open("still-page-keys");
    let plain = panel.show(DOC, page([960, 540], CARD, "flip"));
    let layer = &plain["layers"][0];
    assert!(
        layer["keys"].is_null() && layer["from"].is_null() && layer["page"].is_null(),
        "a still page with no control that takes keys comes as its picture alone: {layer}"
    );
    let keyed = panel.show(DOC, taking_keys(page([960, 540], CARD, "flip")));
    let layer = &keyed["layers"][0];
    assert_eq!(
        layer["keys"], true,
        "a still page whose control takes keys says so: {layer}"
    );
    assert_eq!(
        layer["from"], 0,
        "with the time of its last entry, none yet: {layer}"
    );
    assert!(
        layer["page"].is_null(),
        "and still comes as its picture alone: {layer}"
    );
    let card = panel.drawn(&keyed, DOC);
    panel.tap(Some(DOC), middle(card), json!({}));
    let before = panel.track(DOC).len();
    let space = json!({"type": "key", "key": " ", "code": "Space", "phase": "down"});
    panel.at(DOC, 2.0, space);
    let track = panel.track(DOC);
    assert!(
        track.len() > before,
        "the key writes an entry of its own: {track:?}"
    );
    let last = track.last().expect("the press writes an entry").0;
    let mut again = taking_keys(page([960, 540], CARD, "flip"));
    again["title"] = json!("Card again");
    let shown = panel.show(DOC, again);
    let from = shown["layers"][0]["from"].as_i64().expect("a numeric from");
    assert_eq!(
        from as f64 / SECONDS as f64,
        last,
        "a new revision names the entry written last: {track:?} {shown}"
    );
}
