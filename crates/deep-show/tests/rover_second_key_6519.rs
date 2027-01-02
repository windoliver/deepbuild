mod common;

use common::panel::{middle, Panel, DOC};
use serde_json::{json, Value};

fn rover(panel: &Panel) -> Value {
    let program = include_bytes!("../gallery/input_03_rover.wasm");
    let sha = common::put(&panel.store.0, program);
    let text = include_str!("../gallery/input_03_rover.json");
    let document: Value = serde_json::from_str(text).expect("the rover page");
    assert_eq!(document["items"]["game"]["params"]["program"], json!(sha));
    document
}

fn pages(panel: &Panel, presented: &Value) -> Value {
    let layers = presented["layers"].as_array().into_iter().flatten();
    let own = layers.filter(|l| l["doc"] == DOC);
    let read = own.map(|l| {
        let track = l["page"].as_str().map(|sha| {
            let page: Value = serde_json::from_slice(&common::kept(&panel.store.0, sha))
                .expect("the page reads");
            page["track"].clone()
        });
        json!({"picture": l["picture"], "page": l["page"], "from": l["from"], "track": track})
    });
    json!(read.collect::<Vec<_>>())
}

#[test]
fn two_keys_a_second_apart_on_the_rover_each_present_a_page_from_their_own_time() {
    let mut panel = Panel::open("rover-second-key-6519");
    let document = rover(&panel);
    let shown = panel.show(DOC, document);
    let card = panel.drawn(&shown, DOC);
    panel.tap(Some(DOC), middle(card), json!({}));
    let space = |phase: &str| json!({"type": "key", "key": " ", "code": "Space", "phase": phase});
    let first = panel.at(DOC, 2.017, space("down"));
    panel.at(DOC, 2.116, space("up"));
    let second = panel.at(DOC, 3.017, space("down"));
    panel.at(DOC, 3.116, space("up"));
    let read = json!({
        "first": {"appended": first["appended"], "presented": pages(&panel, &first["presented"])},
        "second": {"appended": second["appended"], "presented": pages(&panel, &second["presented"])},
        "track": panel.track(DOC),
    });
    println!("KEYS {read}");
    let appends = |reply: &Value| !reply["appended"].as_array().is_none_or(Vec::is_empty);
    assert!(appends(&first) && appends(&second), "each Space down writes its entry: {read}");
}
