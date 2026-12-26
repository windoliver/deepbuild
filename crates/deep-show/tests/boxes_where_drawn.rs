#![cfg(target_os = "macos")]

mod common;

use common::{around, lies_at};
use image::RgbaImage;
use serde_json::{json, Value};

const DOC: &str = "01JC0687T00000000000000012";

fn card_seen_by(target: [u32; 2], view_width: u32, user: Value) -> Value {
    let [x, y] = target;
    json!({"format": 1, "profile": "figure", "title": "A card", "description": "A card.",
        "size": [400, 300], "camera": "cam",
        "requires": {"modules": {"motion": "^1", "input": "^1"}},
        "transport": {"span": "1s", "frame_rate": [30, 1]},
        "controls": {"lit": {"kind": "toggle", "class": "document", "label": "Tap the card",
            "role": "switch", "default": false, "targets": {"card": "card"}}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "cam", "order": "a0",
                "params": {"projection": "orthographic", "target": [x, y, 0],
                    "view_width": view_width, "user": user}},
            "card": {"id": "card", "kind": "rect@1", "name": "card", "order": "a1",
                "params": {"box": [90, 90, 20, 20], "paint": {"fill": {"role": "focus"}}}}}})
}

fn seen_as_written() -> [(Value, [f64; 4]); 3] {
    let seen = |target, view_width| card_seen_by(target, view_width, json!({}));
    [
        (seen([200, 150], 400), [90.0, 90.0, 110.0, 110.0]),
        (seen([100, 100], 400), [190.0, 140.0, 210.0, 160.0]),
        (seen([100, 100], 100), [160.0, 110.0, 240.0, 190.0]),
    ]
}

fn coloured(p: &image::Rgba<u8>) -> bool {
    let [r, g, b, _] = p.0.map(i32::from);
    r.max(g).max(b) - r.min(g).min(b) > 80
}

fn both_lie_at(place: [f64; 4], picture: &RgbaImage, answered: &Value, by: &str) {
    let side = |k: usize| answered[k].as_f64().unwrap_or(f64::NAN);
    let [x, y, wide, high] = [0, 1, 2, 3].map(side);
    let drawn = around(picture, coloured);
    assert!(lies_at(drawn, place), "{by} draws {drawn:?}, not {place:?}");
    let answered = [x, y, x + wide, y + high];
    assert!(
        lies_at(answered, place),
        "{by} answers {answered:?}, not {place:?}"
    );
}

#[test]
fn a_page_shown_and_read_back_is_drawn_and_answered_as_its_camera_sees_it() {
    for (k, (page, place)) in seen_as_written().into_iter().enumerate() {
        let store = common::Store::new(&format!("boxes-shown-{k}"));
        let calls = json!([
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": page,
                "include": ["pixels"]},
            {"call": "render_back", "session": "sess-alpha", "doc": DOC, "rev": 1, "t": 0},
        ]);
        let replies = common::replies(&common::scenario(&store.0, &[DOC], calls));
        let [picture, read_back] = [0, 1].map(|i| {
            let sha = replies[i]["snapshots"][0]["sha256"].as_str();
            common::picture(&store.0, sha.expect("a snapshot")).to_rgba8()
        });
        let back = around(&read_back, coloured);
        assert!(lies_at(back, place), "read back at {back:?}, not {place:?}");
        let rows = replies[0]["visible"].as_array().expect("the visible rows");
        let card = rows.iter().find(|row| row["id"] == "card");
        both_lie_at(
            place,
            &picture,
            &card.expect("the card")["box"],
            "deep_show",
        );
    }
}

#[test]
fn the_window_answers_where_its_panel_shows_each_item() {
    let edges = json!({"pan": {"edge": {"margin": 4, "rate": 0.5}}});
    let roaming = card_seen_by([200, 150], 400, edges);
    let twice = |(page, place): (Value, [f64; 4])| (page, 600, place.map(|side| side * 2.0));
    let cases = seen_as_written().map(twice).into_iter();
    let low = (roaming, 450, [235.0, 135.0, 265.0, 165.0]);
    for (k, (page, high, place)) in cases.chain([low]).enumerate() {
        let scenario = json!({
            "window": [800, high],
            "panels": {"main": {"rect": [0, 0, 800, high]}},
            "docs": {DOC: {"panel": "main"}},
            "calls": [{"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": page}],
        });
        let (picture, answer) = common::window(&format!("boxes-window-{k}"), scenario);
        let rows = answer["items"].as_array().expect("the window's items");
        let card = rows.iter().find(|row| row["id"] == "card");
        both_lie_at(
            place,
            &picture,
            &card.expect("the card")["box"],
            "the window",
        );
    }
}

#[test]
fn an_exported_web_page_takes_a_click_where_its_picture_shows_the_item() {
    for (k, (page, place)) in seen_as_written().into_iter().enumerate() {
        let store = common::Store::new(&format!("boxes-page-{k}"));
        let out = store.0.join("page");
        let calls = json!([
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": page},
            {"call": "export", "doc": DOC, "out": out, "video": {"codec": "page"}},
        ]);
        let replies = common::replies(&common::scenario(&store.0, &[DOC], calls));
        assert_eq!(replies[1]["outcome"], "exported", "{}", replies[1]);
        let manifest = std::fs::read(out.join("manifest.json")).expect("the page's manifest");
        let manifest: Value = serde_json::from_slice(&manifest).expect("JSON");
        let state = &manifest["states"][0];
        let still = out.join(state["still"].as_str().expect("the state's still"));
        let picture = image::open(still).expect("the still").to_rgba8();
        both_lie_at(place, &picture, &state["targets"][0]["box"], "the web page");
    }
}
