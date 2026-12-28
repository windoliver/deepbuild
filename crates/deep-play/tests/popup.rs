#![cfg(feature = "scene3d")]

use deep_play::popup::lowered;
use serde_json::json;

#[test]
fn a_board_follows_the_spread_when_the_pages_become_meshes() {
    let doc = json!({
        "format": 1, "profile": "scene", "size": [1280, 720],
        "transport": {"frame_rate": [60, 1], "span": "2s"},
        "items": {
            "cover": {"kind": "spread@1", "params": {"angle": 120, "pages": ["left", "right"], "size": [2400, 1600]}},
            "board": {"kind": "slab@1", "params": {"size": [1.2, 0.02, 1.6]}, "at": {"rot": [0, 0, -90]}}
        },
        "drivers": {
            "hinge": {"target": "items/board/at/rot/2", "vars": {"a": "items/cover/params/angle"},
                      "expr": "a / 2 - 90", "fallback": -90}
        }
    });
    let scene = lowered(&doc, 0).unwrap();
    assert_eq!(
        scene["items"]["board"]["at"]["rot"][2].as_f64(),
        Some(-30.0)
    );
}
