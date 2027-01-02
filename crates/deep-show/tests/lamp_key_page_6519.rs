mod common;

use common::panel::{middle, Panel, DOC};
use serde_json::{json, Value};

fn lamp_figure() -> Value {
    json!({
        "format": 1, "profile": "figure", "title": "A lamp a key lights", "description": "A figure whose lamp a key lights.",
        "size": [640, 360], "seed": 6519, "camera": "cam", "transport": {"span": "12s", "frame_rate": [60, 1]},
        "requires": {"modules": {"input": "^1", "marks2d": "^1"}},
        "controls": {
            "moves": {"kind": "actions", "class": "document", "label": "Moves", "role": "application",
                "actions": {"jump": {"keys": ["Space"]}}},
            "lamp": {"kind": "toggle", "class": "document", "label": "Lamp", "role": "switch",
                "default": false, "keys": {"l": "toggle"}},
        },
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                "params": {"projection": "orthographic", "target": [320, 180, 0], "view_width": 640}},
            "field": {"id": "field", "kind": "rect@1", "name": "Field", "order": "a1",
                "params": {"box": [0, 0, 640, 360], "paint": {"fill": {"role": "muted"}}}},
            "glow": {"id": "glow", "kind": "circle@1", "name": "Glow", "order": "a2", "at": {"pos": [320, 180, 0]},
                "params": {"center": [0, 0], "r": 60, "paint": {"fill": {"role": "accent"}}}},
        },
        "drivers": {"lit": {"target": "items/glow/adjust/opacity", "expr": "v", "vars": {"v": "controls/lamp/value"}}},
    })
}

fn layer(presented: &Value) -> Value {
    let layers = presented["layers"].as_array().into_iter().flatten();
    let own = layers.filter(|l| l["doc"] == DOC);
    json!(own.map(|l| json!({"picture": l["picture"], "page": l["page"], "from": l["from"], "keys": l["keys"]}))
        .collect::<Vec<_>>())
}

#[test]
fn the_lamp_key_on_a_still_figure_writes_its_entry_and_presents_a_page_from_it() {
    let mut panel = Panel::open("lamp-key-page-6519");
    let shown = panel.show(DOC, lamp_figure());
    let card = panel.drawn(&shown, DOC);
    let tapped = panel.tap(Some(DOC), middle(card), json!({}));
    let l = |phase: &str| json!({"type": "key", "key": "l", "code": "KeyL", "phase": phase});
    let down = panel.at(DOC, 2.017, l("down"));
    let up = panel.at(DOC, 2.116, l("up"));
    let read = json!({
        "shown": layer(&shown),
        "tap": {"appended": tapped["appended"], "presented": layer(&tapped["presented"])},
        "down": {"appended": down["appended"], "presented": layer(&down["presented"])},
        "up": {"appended": up["appended"], "presented": layer(&up["presented"])},
        "track": panel.track(DOC),
    });
    println!("LAMP {read}");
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
        "the L down writes the lamp's entry: {read}"
    );
}
