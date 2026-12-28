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

fn seen_as_written() -> [(Value, [f64; 4]); 7] {
    let seen = |target, view_width| card_seen_by(target, view_width, json!({}));
    let nearer = [160.0, 110.0, 240.0, 190.0];
    let mut filmed = seen([200, 150], 400);
    filmed["shots"] = json!({"near": {"start": "0s", "end": "1s", "camera": "cam",
        "move": "hold", "target": [100, 100, 0], "view_width": 100}});
    let mut from_a_place = filmed.clone();
    from_a_place["items"]["cam"]["params"]["position"] = json!([200, 150, 500]);
    let mut another = seen([100, 100], 100)["items"]["cam"].take();
    let mut picked = seen([200, 150], 400);
    picked["variants"] = json!({"seen": {"default": "near", "options": [{"name": "near",
        "patch": [{"op": "delete", "id": "cam"}, {"op": "create", "item": another}]}]}});
    let mut by_another = filmed.clone();
    (another["id"], another["name"]) = (json!("second"), json!("second"));
    by_another["items"]["second"] = another;
    by_another["shots"]["near"]["camera"] = json!("second");
    [
        (seen([200, 150], 400), [90.0, 90.0, 110.0, 110.0]),
        (seen([100, 100], 400), [190.0, 140.0, 210.0, 160.0]),
        (seen([100, 100], 100), nearer),
        (filmed, nearer),
        (from_a_place, nearer),
        (by_another, nearer),
        (picked, nearer),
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

fn in_a_window(name: &str, high: u32, calls: Value, item: &str) -> (RgbaImage, Value) {
    let process = |pid: u32, ppid: u32| json!({"pid": pid, "ppid": ppid, "start": 0});
    let agent =
        |name: &str, pid: u32| json!({"thread": name, "name": name, "process": process(pid, 1)});
    let scenario = json!({"window": [800, high], "panels": {"main": {"rect": [0, 0, 800, high]}},
        "sessions": {"alpha": agent("alpha", 4100), "beta": agent("beta", 4200)},
        "processes": [process(1, 0), process(4100, 1), process(4200, 1)],
        "docs": {DOC: {"panel": "main"}}, "calls": calls});
    let (picture, answer) = common::window(name, scenario);
    let rows = answer["items"].as_array().expect("the window's items");
    let row = rows.iter().find(|row| row["id"] == item);
    (picture, row.expect("the item's row")["box"].clone())
}

fn twice(place: [f64; 4]) -> [f64; 4] {
    place.map(|side| side * 2.0)
}

#[test]
fn the_window_answers_where_its_panel_shows_each_item() {
    let edges = json!({"pan": {"edge": {"margin": 4, "rate": 0.5}}});
    let whole = |user| card_seen_by([200, 150], 400, user);
    let low = [
        (whole(json!({})), 450, [135.0, 135.0, 165.0, 165.0]),
        (whole(edges), 450, [235.0, 135.0, 265.0, 165.0]),
    ];
    let cases = seen_as_written().map(|(page, place)| (page, 600, twice(place)));
    for (k, (page, high, place)) in cases.into_iter().chain(low).enumerate() {
        let calls = json!([{"call": "deep_show", "session": "alpha", "doc": DOC,
            "document": page}]);
        let (picture, card) = in_a_window(&format!("boxes-window-{k}"), high, calls, "card");
        both_lie_at(place, &picture, &card, "the window");
    }
}

fn two_agents_write(page: Value, role: &str) -> Vec<Value> {
    let note = json!({"id": "note", "kind": "rect@1", "name": "note", "order": "a3",
        "params": {"box": [300, 200, 20, 20], "paint": {"fill": {"role": role}}}});
    let patch = json!({"patch": "01JC0687T00000000000000013", "doc": DOC, "base": 1,
        "reason": "a note", "ops": [{"op": "create", "item": note}]});
    vec![
        json!({"call": "deep_show", "session": "alpha", "doc": DOC, "document": page}),
        json!({"call": "deep_show", "session": "beta", "doc": DOC, "patch": patch}),
    ]
}

#[test]
fn the_window_shows_a_page_two_agents_write_on_as_its_camera_sees_it() {
    for (k, (page, place)) in seen_as_written().into_iter().enumerate() {
        let calls = json!(two_agents_write(page, "muted"));
        let (picture, card) = in_a_window(&format!("boxes-writers-{k}"), 600, calls, "card");
        both_lie_at(twice(place), &picture, &card, "the window");
    }
}

#[test]
fn the_window_leaves_a_note_over_a_scene_where_it_lies_when_the_scene_is_dragged() {
    let mut scene = card_seen_by([100, 100], 100, json!({}));
    scene["requires"]["modules"]["scene3d"] = json!("^1");
    scene["items"]["card"]["params"]["paint"]["fill"]["role"] = json!("muted");
    scene["items"]["block"] = json!({"id": "block", "kind": "mark.box@1", "name": "block",
        "order": "a2", "role": "decoration", "params": {"size": [40, 40, 40]}});
    let mut calls = two_agents_write(scene, "focus");
    for (kind, pos) in [
        ("down", [700, 500]),
        ("move", [690, 480]),
        ("move", [670, 460]),
        ("up", [670, 460]),
    ] {
        let event = json!({"type": kind, "pos": pos});
        calls.push(
            json!({"call": "input", "panel": "main", "doc": DOC, "event": event,
            "hid": true}),
        );
    }
    let (picture, note) = in_a_window("boxes-dragged", 600, json!(calls), "note");
    let lies = twice([300.0, 200.0, 320.0, 220.0]);
    both_lie_at(lies, &picture, &note, "the window");
}

#[test]
fn a_view_of_a_large_page_that_fills_its_panel_keeps_the_panel_s_shape() {
    let mut page = card_seen_by(
        [1920, 1080],
        3840,
        json!({"pan": {"edge": {"margin": 4, "rate": 0.5}}}),
    );
    page["size"] = json!([3840, 2160]);
    let store = common::Store::new("boxes-large");
    let calls = json!([
        {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": page},
        {"call": "view", "panel": "main"},
    ]);
    let mut scenario = common::scenario(&store.0, &[DOC], calls);
    scenario["panels"]["main"]["rect"] = json!([0, 0, 1200, 300]);
    let snapshot = common::replies(&scenario)[1]["snapshot"].take();
    let sides = ["w", "h"].map(|side| snapshot[side].as_u64());
    assert_eq!(sides, [Some(8192), Some(2048)], "{snapshot}");
}

struct WebPage {
    store: common::Store,
    still: RgbaImage,
    takes: Vec<Value>,
}

impl WebPage {
    fn of(name: &str, page: Value) -> WebPage {
        let store = common::Store::new(name);
        let out = store.0.join("page");
        let calls = json!([
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": page},
            {"call": "export", "doc": DOC, "out": out, "video": {"codec": "page"},
                "share": {"title": "A card", "size": [400, 300]}},
        ]);
        let replies = common::replies(&common::scenario(&store.0, &[DOC], calls));
        assert_eq!(replies[1]["outcome"], "exported", "{}", replies[1]);
        let manifest = std::fs::read(out.join("manifest.json")).expect("the page's manifest");
        let manifest: Value = serde_json::from_slice(&manifest).expect("JSON");
        let state = &manifest["states"][0];
        let still = out.join(state["still"].as_str().expect("the state's still"));
        let targets = state["targets"].as_array().into_iter().flatten();
        WebPage {
            still: image::open(still).expect("the still").to_rgba8(),
            takes: targets.map(|target| target["box"].clone()).collect(),
            store,
        }
    }

    fn share_card(&self) -> RgbaImage {
        let card = image::open(self.store.0.join("page/share.png"));
        card.expect("the page's share card").to_rgba8()
    }
}

#[test]
fn an_exported_web_page_takes_a_click_and_is_shared_where_its_picture_shows_the_item() {
    for (k, (page, place)) in seen_as_written().into_iter().enumerate() {
        let web = WebPage::of(&format!("boxes-page-{k}"), page);
        both_lie_at(place, &web.still, &web.takes[0], "the web page");
        let shared = around(&web.share_card(), coloured);
        assert!(
            lies_at(shared, place),
            "shared at {shared:?}, not {place:?}"
        );
    }
}

#[test]
fn an_exported_web_page_takes_no_click_beside_its_picture() {
    let seen_from = |x| card_seen_by([x, 100], 100, json!({}));
    let cut = WebPage::of("boxes-page-cut", seen_from(150));
    let left = [0.0, 110.0, 40.0, 190.0];
    both_lie_at(left, &cut.still, &cut.takes[0], "a page that cuts the card");
}
