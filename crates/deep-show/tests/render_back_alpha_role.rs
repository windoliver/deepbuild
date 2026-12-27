mod common;

use serde_json::{json, Value};

const FLAT: &str = "01JB0687R0000000000000000A";
const DEEP: &str = "01JB0687R0000000000000000B";

fn card(sha: &str, three: bool) -> Value {
    let item = |kind: &str, order: &str, params: Value| json!({"id": order, "name": order, "kind": kind, "order": order, "params": params});
    let rect = item(
        "rect@1",
        "a2",
        json!({"box": [8, 8, 48, 48], "paint": {"fill": {"role": "card"}}}),
    );
    let mut doc = json!({
        "format": 1, "profile": "board", "title": "Card", "description": "A card in a role at an alpha.",
        "size": [64, 64], "requires": {"modules": {"marks2d": "^1"}},
        "look": {"asset": "glass@1"}, "assets": {"glass": {"sha256": sha, "license": "Apache-2.0"}},
        "items": {"a2": rect},
    });
    if three {
        doc["profile"] = json!("scene");
        doc["camera"] = json!("a0");
        doc["requires"]["modules"]["scene3d"] = json!("^1");
        doc["items"]["a0"] = item(
            "camera@1",
            "a0",
            json!({"projection": "perspective", "position": [0, 2, 6], "target": [0, 0, 0], "fov": 40}),
        );
        doc["items"]["a1"] = item(
            "mark.box@1",
            "a1",
            json!({"size": [1, 1, 1], "paint": {"fill": {"role": "ink"}}}),
        );
    }
    doc
}

#[test]
fn render_back_draws_a_look_s_role_at_an_alpha_as_deep_show_does() {
    let store = common::Store::new("alpha-role");
    let mut look: Value =
        serde_json::from_str(include_str!("../../deep-canvas-marks/looks/clean.json"))
            .expect("the shipped look reads");
    look["id"] = json!("glass");
    look["palette"]["frost"] = json!("#1b1d2280");
    look["roles"]["card"] = json!("frost");
    let sha = store.keep(&look);
    let show = |doc: &str, three: bool| {
        json!({"call": "deep_show", "session": "sess-alpha", "doc": doc, "document": card(&sha, three),
               "size": [64, 64], "include": ["issues", "pixels"]})
    };
    let back = |doc: &str| json!({"call": "render_back", "session": "sess-alpha", "doc": doc, "t": 0, "rev": 1, "size": [64, 64]});
    let calls = json!([show(FLAT, false), back(FLAT), show(DEEP, true), back(DEEP)]);
    let answer = common::run(&common::scenario(&store.0, &[FLAT, DEEP], calls));
    let [shown, flat_back, deep_back] = [0, 1, 3].map(|i| common::frame_hash(&answer, i));
    assert_eq!(
        flat_back, shown,
        "render-back draws the 2D frame deep_show draws"
    );
    let card_px = common::picture(&store.0, shown)
        .to_rgb8()
        .get_pixel(32, 32)
        .0;
    let over = |g: u8, i: u8| ((f64::from(i) * 128.0 + f64::from(g) * 127.0) / 255.0).round();
    let expected = [over(0xff, 0x1b), over(0xff, 0x1d), over(0xff, 0x22)];
    for (c, e) in card_px.iter().zip(expected) {
        assert!(
            (f64::from(*c) - e).abs() <= 3.0,
            "the card is its role over the ground: {card_px:?} against {expected:?}"
        );
    }
    assert!(!deep_back.is_empty());
    let reply = &answer["replies"][3];
    assert_eq!(reply["outcome"], "presented", "{reply}");
}
