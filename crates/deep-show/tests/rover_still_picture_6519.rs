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

fn layer(presented: &Value) -> Value {
    let layers = presented["layers"].as_array().into_iter().flatten();
    let own = layers.filter(|l| l["doc"] == DOC).collect::<Vec<_>>();
    json!(own.iter().map(|l| json!({"picture": l["picture"], "page": l["page"], "from": l["from"],
        "keys": l["keys"], "seen": l["seen"]})).collect::<Vec<_>>())
}

#[test]
fn the_rover_page_after_space_in_world_mode_reads_what_the_core_presents() {
    let mut panel = Panel::open("rover-still-picture-6519");
    let document = rover(&panel);
    let shown = panel.show(DOC, document);
    let card = panel.drawn(&shown, DOC);
    let tapped = panel.tap(Some(DOC), middle(card), json!({}));
    let space = |phase: &str| json!({"type": "key", "key": " ", "code": "Space", "phase": phase});
    let down = panel.at(DOC, 2.017, space("down"));
    let up = panel.at(DOC, 2.116, space("up"));
    let read = json!({
        "shown": layer(&shown),
        "tap": {"appended": tapped["appended"], "presented": layer(&tapped["presented"])},
        "down": {"appended": down["appended"], "presented": layer(&down["presented"])},
        "up": {"appended": up["appended"], "presented": layer(&up["presented"])},
        "track": panel.track(DOC),
    });
    println!("STILL {read}");
    let mut seen = std::collections::BTreeSet::new();
    for presented in [&shown, &tapped["presented"], &down["presented"], &up["presented"]] {
        for l in presented["layers"].as_array().into_iter().flatten() {
            if let Some(sha) = l["picture"].as_str().filter(|_| l["doc"] == DOC) {
                if seen.insert(sha.to_string()) {
                    let bytes = common::kept(&panel.store.0, sha);
                    let hex: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
                    println!("PICTURE {sha} {hex}");
                }
            }
        }
    }
    assert!(
        !down["appended"].as_array().is_none_or(Vec::is_empty),
        "the Space down writes its entry: {read}"
    );
}
