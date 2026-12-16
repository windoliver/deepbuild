use serde_json::{json, Value};

pub(crate) fn marks() -> Value {
    json!({
        "format": 1, "profile": "board", "seed": 387, "title": "Marks",
        "description": "A box, a ring, a path and a label on a ground: the marks2d module's fixture.",
        "size": [320, 200],
        "items": {
            "ground": {"id": "ground", "kind": "rect@1", "name": "Ground", "order": "a0",
                       "params": {"box": [0, 0, 320, 200], "paint": {"fill": {"role": "ground"}}}},
            "box": {"id": "box", "kind": "rect@1", "name": "Box", "order": "a1",
                    "params": {"box": [16, 16, 80, 48], "radius": 6, "paint": {"fill": {"role": "ink"}}}},
            "ring": {"id": "ring", "kind": "circle@1", "name": "Ring", "order": "a2",
                     "params": {"center": [160, 60], "r": 30, "inner_r": 20, "paint": {"fill": {"role": "muted"}}}},
            "line": {"id": "line", "kind": "path@1", "name": "Line", "order": "a3",
                     "params": {"d": "M 16 140 L 300 120", "paint": {"stroke": {"role": "ink", "width": 2}}}},
            "cap": {"id": "cap", "kind": "text@1", "name": "Caption", "order": "a4",
                    "params": {"text": "Marks", "font": "body", "size": 13, "box": {"w": 120, "h": 20}},
                    "at": {"pos": [16, 170, 0]}}
        }
    })
}

pub(crate) fn sliding() -> Value {
    let mut board = marks();
    board["title"] = json!("Sliding");
    board["channels"] = json!({"slide": {"target": "items/box/at/pos/0", "type": "f32", "keys": {
        "k0": {"t": "0s", "value": 0, "interp": "linear"},
        "k1": {"t": "1s", "value": 120, "interp": "linear"}}}});
    board["transport"] = json!({"span": "1s"});
    board
}
