use serde_json::{json, Value};

pub(super) fn points_board() -> Value {
    json!({
        "format": 1, "profile": "board", "seed": 388, "title": "Points",
        "description": "Two points placed through a linear scale, with its axis: the data module's fixture.",
        "size": [320, 200],
        "items": {
            "x": {"id": "x", "kind": "scale@1", "name": "X", "order": "a0",
                  "params": {"domain": [0, 10], "range": [20, 300]}},
            "dots": {"id": "dots", "kind": "marks@1", "name": "Dots", "order": "a1",
                     "params": {"mark": "point", "n": 2, "key": "k",
                                "columns": {"v": {"dtype": "f64", "len": 2, "data": "AAAAAAAAAEAAAAAAAAAUQA=="},
                                            "k": {"dtype": "str", "len": 2, "data": ["a", "b"]}},
                                "encode": {"x": {"column": "v", "scale": "x"}, "y": 80, "size": 8}}},
            "axis": {"id": "axis", "kind": "axis@1", "name": "Axis", "order": "a2",
                     "params": {"scale": "x", "side": "bottom"}, "at": {"pos": [0, 140, 0]}}
        }
    })
}
