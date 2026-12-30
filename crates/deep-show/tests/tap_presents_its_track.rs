mod common;

use common::lies_at;
use common::panel::{
    beside_a_block, entered, lamp_under, middle, page, seen_through, wide_lamp, with_camera,
    written, Panel, DOC, SECOND, SECONDS,
};
use serde_json::{json, Value};

fn shown_and_tapped(store: &common::Store, document: Value, tap: Value) -> [Value; 2] {
    let show =
        json!({"call": {"call": "deep_show", "session": "s", "doc": DOC, "document": document}});
    let input = |kind: &str| {
        let mut event = tap.clone();
        event["type"] = json!(kind);
        json!({"call": {"call": "input", "panel": "main", "event": event, "hid": true}})
    };
    let lines = [
        common::world(&store.0, DOC),
        show,
        input("down"),
        input("up"),
    ];
    let mut answers = common::canvas(&lines);
    let up = answers.remove(3);
    let shown = answers.remove(1);
    assert_eq!(shown["reply"]["outcome"], "presented", "{shown}");
    [shown, up]
}

#[test]
fn a_tap_presents_the_revision_again_with_its_entry_on_the_scene_s_track() {
    let store = common::Store::new("0687-scene");
    let lamp = common::lamp([800, 600]);
    let [_, up] = shown_and_tapped(&store, lamp, json!({"pos": [400, 300]}));
    assert_eq!(
        up["reply"]["appended"][0]["control"], "lit",
        "the tap enters the toggle: {up}"
    );
    let presented = &up["reply"]["presented"];
    assert_eq!(presented["doc"], DOC, "the tap presents nothing: {up}");
    let doc = common::scene(&store.0, presented);
    let track: Vec<(Value, Value)> = doc["track"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|e| (e["control"].clone(), e["value"].clone()))
        .collect();
    assert_eq!(
        track,
        vec![(json!("lit"), json!(true))],
        "the scene the app draws holds the tap"
    );
}

fn board() -> Value {
    json!({"format": 1, "profile": "board", "title": "Jar", "description": "A jar you tap.",
        "size": [800, 600],
        "requires": {"modules": {"motion": "^1", "input": "^1", "text": "^1"}},
        "transport": {"span": "10s", "frame_rate": [60, 1]},
        "data": {"j": 0},
        "controls": {"jar": {"kind": "toggle", "class": "document", "label": "Tap the jar",
            "role": "switch", "default": false, "targets": {"jar": "jar"}}},
        "drivers": {"jj": {"target": "data/j", "expr": "v*120", "vars": {"v": "controls/jar/value"}, "range": [0, 120]}},
        "items": {
            "jar": {"id": "jar", "kind": "rect@1", "name": "jar", "order": "a1",
                "params": {"box": [0, 0, 800, 600], "paint": {"fill": {"role": "muted"}}}, "at": {"pos": [0, 0, 0]}},
            "tag": {"id": "tag", "kind": "text@1", "name": "tag", "order": "a2",
                "params": {"font": "body", "size": 64, "box": {"w": 600, "h": 90}, "template": "{data/j} J"},
                "at": {"pos": [40, 130, 0]}}}})
}

#[test]
fn a_tap_on_a_board_presents_a_picture_drawn_with_its_entry() {
    let store = common::Store::new("0687-board");
    let [shown, up] = shown_and_tapped(&store, board(), json!({"pos": [400, 300]}));
    let picture = |p: &Value| p["layers"][0]["picture"].as_str().map(str::to_string);
    let before = picture(&shown["presented"]).expect("the board's picture");
    assert_eq!(up["reply"]["appended"][0]["control"], "jar", "{up}");
    let after = picture(&up["reply"]["presented"]).expect("the tap presents a picture");
    assert_ne!(before, after, "the picture the app draws holds the tap");
}

fn shot_lamp() -> Value {
    let mut doc = common::lamp([800, 600]);
    doc["items"]["lamp"]["at"]["pos"] = json!([6, 0, 0]);
    doc["shots"] = json!({"s1": {"start": "0s", "end": "10s", "camera": "cam", "move": "hold",
        "target": [6, 0, 0], "orbit": {"azimuth": 0, "elevation": 0, "distance": 10}}});
    doc
}

#[test]
fn a_tap_hits_what_the_shot_on_screen_at_its_frame_shows() {
    let store = common::Store::new("0687-shot");
    let tap = json!({"pos": [400, 300], "t": 2 * 705_600_000_i64});
    let [_, up] = shown_and_tapped(&store, shot_lamp(), tap);
    assert_eq!(
        up["reply"]["appended"][0]["control"], "lit",
        "the shot frames the lamp at the panel's centre: {up}"
    );
}

fn framing_the_lamp() -> Value {
    json!({"projection": "orthographic", "target": [0, 0, 0],
        "orbit": {"azimuth": 0, "elevation": 0}, "fit": {"keep": ["lamp"]}})
}

#[test]
fn a_tap_hits_what_a_shot_shows_over_a_camera_that_frames_an_item() {
    let store = common::Store::new("0687-shot-framed");
    let mut lamp = shot_lamp();
    lamp["items"]["cam"]["params"] = framing_the_lamp();
    let tap = json!({"pos": [400, 300], "t": 2 * 705_600_000_i64});
    let [_, up] = shown_and_tapped(&store, lamp, tap);
    assert_eq!(up["reply"]["appended"][0]["control"], "lit", "{up}");
}

#[test]
fn a_press_on_a_plane_is_taken_through_a_camera_that_frames_an_item() {
    let store = common::Store::new("0687-point-framed");
    let mut lamp = common::lamp([800, 600]);
    lamp["items"]["cam"]["params"] = framing_the_lamp();
    lamp["controls"] = json!({"aim": {"kind": "point", "class": "document", "label": "Aim",
        "role": "application", "on": {"plane": {"y": 0}}, "targets": ["lamp"]}});
    let [_, up] = shown_and_tapped(&store, lamp, json!({"pos": [400, 300]}));
    assert_eq!(up["reply"]["appended"][0]["control"], "aim", "{up}");
}

#[test]
fn a_tap_hits_where_the_frame_fitted_to_the_panel_draws_the_lamp() {
    let centre = [400.0, 632.0 * (800.0 / 960.0) / 2.0];
    let store = common::Store::new("0687-fitted");
    let [_, up] = shown_and_tapped(&store, wide_lamp(), json!({"pos": centre}));
    assert_eq!(
        up["reply"]["appended"][0]["control"], "lit",
        "the lamp draws at the centre of the frame fitted from the panel's top left: {up}"
    );
}

#[test]
fn a_tap_reaches_a_card_where_the_page_s_picture_draws_it_and_nothing_beside_it() {
    let pages = [
        ([960, 540], [380, 210, 200, 120]),
        ([600, 800], [200, 340, 200, 120]),
        ([800, 600], [60, 420, 200, 120]),
    ];
    for (k, (size, card)) in pages.into_iter().enumerate() {
        let mut panel = Panel::open(&format!("press-shape-{k}"));
        panel.takes_taps_on_its_card_alone(page(size, card, "flip"));
    }
}

#[test]
fn a_tap_reaches_the_card_drawn_on_top() {
    let mut page = page([800, 600], [100, 100, 300, 200], "flip");
    let over = |params: Value| {
        let mut over = json!({"id": "over", "kind": "rect@1", "name": "over", "order": "a5",
            "params": {"box": [200, 150, 300, 200], "paint": {"fill": {"role": "muted"}}}});
        over["params"]
            .as_object_mut()
            .expect("params")
            .extend(params.as_object().cloned().expect("params"));
        over
    };
    page["controls"]["cover"] = json!({"kind": "toggle", "class": "document", "label": "Tap it",
        "role": "switch", "default": false, "targets": {"over": "over"}});
    page["items"]["over"] = over(json!({}));
    let mut panel = Panel::open("press-on-top");
    let (shared, alone) = ([300.0, 225.0], [450.0, 300.0]);
    let mut behind = page.clone();
    behind["items"]["over"] = over(json!({"z": -1}));
    let mut grouped = page.clone();
    grouped["items"]["under"] = json!({"id": "under", "kind": "group@1", "name": "under",
        "order": "a0", "params": {}});
    grouped["items"]["over"]["parent"] = json!("under");
    for (what, page, on_top) in [
        ("later in order", page, "cover"),
        ("at a lower z", behind, "flip"),
        ("in a group drawn first", grouped, "flip"),
    ] {
        panel.show(DOC, page);
        for (at, control) in [(shared, on_top), (alone, "cover")] {
            let up = panel.tap(None, at, json!({}));
            assert_eq!(entered(&up), [control], "{what}, at {at:?}: {up}");
        }
    }
}

#[test]
fn a_tap_reaches_a_card_through_every_camera_a_flat_page_can_name() {
    let as_it_lies = [150.0, 255.0, 300.0, 345.0];
    let nearer = [157.5, 255.0, 382.5, 390.0];
    let cameras = [
        (
            json!({"projection": "orthographic", "target": [260, 380, 0], "view_width": 400}),
            nearer,
        ),
        (
            json!({"projection": "orthographic", "target": [260, 380, 0], "view_width": 400,
                "orbit": {"azimuth": 0, "elevation": 0, "distance": 900}}),
            nearer,
        ),
        (
            json!({"projection": "orthographic", "target": [260, 380, 0], "view_width": 400,
                "position": [260, 380, 900]}),
            nearer,
        ),
        (
            json!({"projection": "orthographic", "target": [260, 380, 0], "view_width": 400,
                "fit": {"keep": ["card"]}}),
            nearer,
        ),
        (
            json!({"projection": "orthographic", "fit": {"keep": ["card"], "fill": 0.5}}),
            as_it_lies,
        ),
        (
            json!({"projection": "isometric", "target": [300, 400, 0], "view_width": 600}),
            as_it_lies,
        ),
        (json!({"projection": "perspective"}), as_it_lies),
        (
            json!({"projection": "perspective", "target": [300, 400, 0], "position": [300, 400, 900]}),
            as_it_lies,
        ),
    ];
    for (k, (camera, place)) in cameras.into_iter().enumerate() {
        for across in [200, 500] {
            let mut panel = Panel::open(&format!("press-camera-{k}-{across}"));
            let page = page([600, 800], [across, 340, 200, 120], "flip");
            let drawn = panel.takes_taps_on_its_card_alone(with_camera(page, camera.clone()));
            let aside = f64::from(across - 200) * (place[2] - place[0]) / 200.0;
            let place = [place[0] + aside, place[1], place[2] + aside, place[3]];
            assert!(lies_at(drawn, place), "camera {k}, {across}: {drawn:?}");
        }
    }
}

#[test]
fn a_tap_reaches_a_card_over_a_scene_wherever_a_flat_camera_looks_and_a_button_jumps_in() {
    for (target, view_width) in [([150, 150], 300), ([100, 100], 120)] {
        let page = page([300, 300], [90, 90, 20, 20], "flip");
        let mut scene = beside_a_block(seen_through(page, target, view_width, json!({})));
        scene["controls"]["go"] = json!({"kind": "press", "class": "viewer",
            "verb": "camera.goto", "label": "Go", "role": "button",
            "goto": {"to": "spot", "ease": 0}});
        let name = format!("press-scene-jump-{view_width}");
        let mut panel = Panel::open(&name);
        let place = [180.0, 180.0, 220.0, 220.0];
        let drawn = panel.takes_taps_on_its_card_alone(scene);
        assert!(lies_at(drawn, place), "{name}: {drawn:?}");
        panel.takes_a_tap_where_a_drag_leaves_its_card(&name, place);
    }
}

#[test]
fn a_drag_moves_a_page_with_the_pointer_whatever_its_camera_names() {
    let card = || page([400, 300], [90, 90, 20, 20], "flip");
    let fits = json!({"projection": "orthographic", "target": [200, 150, 0],
        "fit": {"keep": ["card"]}});
    let mut missing = card();
    missing["camera"] = json!("gone");
    let pages = [
        with_camera(card(), json!({"projection": "orthographic"})),
        with_camera(card(), fits),
        missing,
    ];
    for (k, page) in pages.into_iter().enumerate() {
        let name = format!("press-unnamed-{k}");
        let mut panel = Panel::open(&name);
        panel.show(DOC, page);
        panel.takes_a_tap_where_a_drag_leaves_its_card(&name, [240.0, 210.0, 280.0, 250.0]);
    }
}

#[test]
fn a_page_whose_camera_moves_by_itself_fills_the_panel_around_its_middle_and_takes_taps_there() {
    let edges = || json!({"pan": {"edge": {"margin": 4, "rate": 0.5}}});
    let (wide, tall) = ([960, 540], [600, 800]);
    let (inside, above) = ([380, 210, 200, 120], [380, -80, 200, 60]);
    for (k, (size, card, view_width, place)) in [
        (wide, inside, 960, [316.7, 250.0, 483.3, 350.0]),
        (wide, above, 960, [316.7, 8.3, 483.3, 58.3]),
        (wide, inside, 480, [233.3, 200.0, 566.7, 400.0]),
        (
            tall,
            [200, 340, 200, 120],
            600,
            [325.0, 255.0, 475.0, 345.0],
        ),
    ]
    .into_iter()
    .enumerate()
    {
        let page = page(size, card, "flip");
        let page = seen_through(page, size.map(|side| side / 2), view_width, edges());
        let drawn = Panel::open(&format!("press-roams-{k}")).takes_taps_on_its_card_alone(page);
        assert!(lies_at(drawn, place), "page {k}: {drawn:?}, not {place:?}");
    }
}

#[test]
fn a_tap_reaches_a_card_drawn_over_a_scene_and_the_lamp_behind_what_no_control_aims_at() {
    let shown_at = |[x, y]: [f64; 2]| [x * 800.0 / 960.0, y * 800.0 / 960.0];
    let mut panel = Panel::open("press-over-scene");
    panel.show(DOC, lamp_under([560, 520, 160, 60], [400, 256, 160, 120]));
    for (at, control) in [
        ([640.0, 550.0], vec!["over"]),
        ([640.0, 500.0], vec![]),
        ([480.0, 316.0], vec!["lit"]),
    ] {
        let up = panel.tap(None, shown_at(at), json!({}));
        assert_eq!(entered(&up), control, "page point {at:?}: {up}");
    }
    panel.show(DOC, lamp_under([400, 256, 160, 120], [560, 520, 160, 60]));
    let up = panel.tap(None, shown_at([480.0, 316.0]), json!({}));
    assert_eq!(entered(&up), ["over"], "the card lies over the lamp: {up}");
}

#[test]
fn a_question_names_the_card_drawn_over_a_scene_under_the_pointer() {
    let mut panel = Panel::open("ask-over-scene");
    let mut lamp = lamp_under([560, 520, 160, 60], [560, 520, 160, 60]);
    lamp["items"]["note"]["params"]["z"] = json!(-1);
    panel.show(DOC, lamp);
    assert_eq!(panel.names([640.0, 550.0]), "card");
}

#[test]
fn a_tap_names_its_page_of_two_on_one_panel_and_presents_that_one() {
    let mut panel = Panel::open("press-two");
    let first = panel.show(DOC, page([960, 540], [380, 210, 200, 120], "first"));
    let second = panel.show(SECOND, page([600, 800], [200, 340, 200, 120], "second"));
    let first = middle(panel.drawn(&first, DOC));
    let second = middle(panel.drawn(&second, SECOND));
    for (doc, at, control) in [
        (SECOND, second, "second"),
        (DOC, first, "first"),
        (SECOND, second, "second"),
    ] {
        let up = panel.tap(Some(doc), at, json!({}));
        assert_eq!(entered(&up), [control], "a tap at {at:?} on {doc}: {up}");
        assert_eq!(up["presented"]["doc"], doc, "{up}");
    }
    let up = panel.tap(Some(DOC), second, json!({}));
    assert!(
        entered(&up).is_empty(),
        "the first page draws no card there: {up}"
    );
}

#[test]
fn a_tap_still_lands_after_the_page_comes_again_in_another_shape() {
    let mut panel = Panel::open("press-again");
    panel.show(DOC, page([800, 600], [60, 60, 200, 120], "flip"));
    let again = panel.show(DOC, page([600, 800], [200, 640, 200, 120], "flip"));
    let at = middle(panel.drawn(&again, DOC));
    let up = panel.tap(None, at, json!({}));
    assert_eq!(entered(&up), ["flip"], "the card draws at {at:?}: {up}");
}

#[test]
fn a_flat_page_that_was_pressed_and_comes_again_as_a_scene_answers_a_tap_on_the_scene() {
    let mut panel = Panel::open("press-into-3d");
    panel.show(DOC, page([800, 600], [60, 60, 200, 120], "flip"));
    panel.tap(None, [10.0, 10.0], json!({}));
    let mut aside = common::lamp([800, 600]);
    aside["items"]["lamp"]["at"]["pos"] = json!([2, 0, 0]);
    panel.show(DOC, aside);
    let up = panel.tap(None, [600.0, 300.0], json!({}));
    assert_eq!(entered(&up), ["lit"], "{up}");
}

#[test]
fn a_scene_that_was_dragged_and_comes_again_as_a_flat_page_lies_as_the_page_is_written() {
    let card = || page([300, 300], [90, 90, 20, 20], "flip");
    let mut panel = Panel::open("press-out-of-3d");
    panel.show(DOC, beside_a_block(card()));
    panel.drags(None, &[[600.0, 450.0], [630.0, 465.0], [660.0, 480.0]]);
    let drawn = panel.takes_taps_on_its_card_alone(card());
    assert!(lies_at(drawn, [180.0, 180.0, 220.0, 220.0]), "{drawn:?}");
}

#[test]
fn a_drag_beside_the_card_moves_the_picture_with_the_pointer_and_a_tap_finds_the_card_there() {
    let mut panel = Panel::open("press-drag");
    let shown = panel.show(DOC, page([960, 540], [380, 210, 200, 120], "flip"));
    let before = panel.drawn(&shown, DOC);
    let presented = panel.drags(None, &[[100.0, 100.0], [130.0, 115.0], [160.0, 130.0]]);
    let after = panel.drawn(&presented, DOC);
    let moved: Vec<f64> = after.iter().zip(before).map(|(a, b)| a - b).collect();
    assert!(
        moved
            .iter()
            .zip([60.0, 30.0, 60.0, 30.0])
            .all(|(m, d)| (m - d).abs() <= 1.0),
        "the card went by {moved:?}, the pointer by [60, 30]"
    );
    let [x0, y0, x1, y1] = after;
    let gone = panel.tap(None, [before[0] + 4.0, before[1] + 4.0], json!({}));
    assert!(
        entered(&gone).is_empty(),
        "the card left {before:?}: {gone}"
    );
    let up = panel.tap(None, [(x0 + x1) / 2.0, (y0 + y1) / 2.0], json!({}));
    assert_eq!(entered(&up), ["flip"], "the card draws at {after:?}: {up}");
}

#[test]
fn a_page_that_was_dragged_comes_again_with_the_view_it_is_seen_in() {
    let mut panel = Panel::open("press-seen");
    let card = || page([960, 540], [380, 210, 200, 120], "flip");
    let shown = panel.show(DOC, card());
    assert!(shown["layers"][0]["seen"].is_null(), "{shown}");
    panel.drags(None, &[[100.0, 100.0], [160.0, 130.0]]);
    let again = panel.show(DOC, card());
    let seen = &again["layers"][0]["seen"];
    assert_eq!(
        seen["camera"]["user"]["pan"],
        json!([-72.0, -36.0, 0.0]),
        "{again}"
    );
}

fn on_notebook_paper(store: &common::Store, mut page: Value) -> Value {
    let look = include_str!("../../deep-canvas-marks/looks/notebook_pencil.json");
    let look = serde_json::from_str(look).expect("a look");
    let kept = json!({"sha256": store.keep(&look), "license": "Apache-2.0"});
    page["assets"] = json!({"notebook_pencil": kept});
    page["look"] = json!({"asset": "notebook_pencil@1"});
    page
}

#[test]
fn a_second_page_on_the_panel_lies_on_its_own_ruled_paper_and_a_drag_takes_that_along() {
    let mut panel = Panel::open("press-paper");
    let plain = || page([800, 600], [380, 210, 200, 120], "flip");
    let ruled = on_notebook_paper(&panel.store, plain());
    let rules = |panel: &Panel, presented: &Value| -> Vec<u32> {
        let layers = presented["layers"].as_array().expect("the page's layers");
        let layer = layers.iter().find(|l| l["doc"] == SECOND);
        let sha = layer.and_then(|layer| layer["picture"].as_str());
        let picture = common::picture(&panel.store.0, sha.expect("a picture")).to_rgba8();
        let at = |y: u32| picture.get_pixel(700, y).0;
        let papers = |y: &u32| at(*y)[3] == 255;
        assert!(
            (0..picture.height()).all(|y| papers(&y)),
            "it lies on no paper"
        );
        let sheet = at(20);
        (0..picture.height()).filter(|y| at(*y) != sheet).collect()
    };
    panel.show(DOC, plain());
    let shown = panel.show(SECOND, ruled);
    let before = rules(&panel, &shown);
    let presented = panel.drags(Some(SECOND), &[[100.0, 100.0], [160.0, 130.0]]);
    let after = rules(&panel, &presented);
    let went: Vec<u32> = (before.iter().map(|y| y + 30))
        .filter(|y| *y < 600)
        .collect();
    assert!(went.len() > 10, "it has no rules: {before:?}");
    assert!(
        went.iter().all(|y| after.contains(y)),
        "rules at {before:?} went to {after:?}, the pointer by 30"
    );
}

fn takes_a_controller() -> Value {
    let mut page = page([800, 600], [300, 200, 200, 120], "flip");
    page["controls"]["moves"] = json!({"kind": "actions", "class": "document", "label": "Moves",
        "role": "application", "sticks": {"left": {}}, "contexts": {"play": ["join", "move"]},
        "actions": {"join": {"pad": ["start"]}, "move": {"pad": ["south"], "release": true}}});
    page
}

fn seats_two() -> Value {
    let mut page = takes_a_controller();
    page["local"] = json!({"players": {"min": 1, "max": 2}, "join": "join"});
    page
}

#[test]
fn a_controller_plays_the_page_in_front_and_each_page_keeps_its_own_seats() {
    let mut panel = Panel::open("press-seats");
    panel.show(DOC, seats_two());
    panel.show(SECOND, seats_two());
    let mut pressed = |doc: &str, slot: u32, button: &str| {
        let [reply, _] = [1, 0].map(|value| {
            let event = json!({"type": "pad", "slot": slot, "button": button, "value": value});
            panel.input(Some(doc), event)
        });
        let entries = reply["appended"].as_array().cloned().unwrap_or_default();
        let told = |entry: &Value| match entry["seat"]["state"].as_str() {
            Some(state) => format!("{} {state}", entry["player"]),
            None => format!("{} action {}", entry["player"], entry["value"]["action"]),
        };
        let told: Vec<String> = entries.iter().map(told).collect();
        format!("{}: {}", reply["presented"]["doc"], told.join(", "))
    };
    let played = [
        pressed(SECOND, 0, "start"),
        pressed(SECOND, 1, "start"),
        pressed(DOC, 1, "start"),
        pressed(SECOND, 1, "south"),
    ];
    assert_eq!(
        played,
        [
            format!("{SECOND:?}: 1 joined, 1 action 0"),
            format!("{SECOND:?}: 2 joined, 2 action 0"),
            format!("{DOC:?}: 1 joined, 1 action 0"),
            format!("{SECOND:?}: 2 action 1"),
        ]
    );
}

#[test]
fn a_page_behind_lets_go_of_the_controllers_and_knows_when_one_is_unplugged() {
    let mut panel = Panel::open("press-behind");
    panel.show(DOC, takes_a_controller());
    panel.show(SECOND, seats_two());
    let mut pad = |doc: &str, slot: u32, reading: Value| {
        let mut event = reading;
        (event["type"], event["slot"]) = (json!("pad"), json!(slot));
        panel.input(Some(doc), event);
    };
    let tilted = || json!({"stick": "left", "value": [1, 0]});
    let pressed = |button: &str| json!({"button": button, "value": 1});
    pad(DOC, 1, pressed("south"));
    pad(DOC, 1, tilted());
    pad(SECOND, 1, pressed("start"));
    pad(SECOND, 1, pressed("south"));
    pad(SECOND, 1, tilted());
    pad(DOC, 0, pressed("start"));
    pad(DOC, 1, json!({"connected": false}));
    let mut track = |doc: &str| {
        let held = panel
            .core
            .line(json!({"call": {"call": "track", "doc": doc}}));
        let entries = held["reply"]["track"].as_array().cloned();
        let told = |entry: &Value| match &entry["seat"]["state"] {
            Value::Null => entry["value"].clone(),
            seated => seated.clone(),
        };
        entries
            .expect("its track")
            .iter()
            .map(told)
            .collect::<Vec<Value>>()
    };
    let press = |action: u32| json!({"action": action, "repeat": 0});
    let [released, rest] = [
        json!({"release": 1}),
        json!({"stick": "left", "x": 0, "y": 0}),
    ];
    let right = json!({"stick": "left", "x": 64, "y": 0});
    let of_one = [
        press(1),
        right.clone(),
        released.clone(),
        rest.clone(),
        press(0),
    ];
    assert_eq!(track(DOC), of_one);
    let seated = [
        json!("joined"),
        press(0),
        press(1),
        right,
        released,
        rest,
        json!("absent"),
    ];
    assert_eq!(track(SECOND), seated);
}

#[test]
fn a_drag_on_a_page_whose_camera_moves_goes_with_the_pointer() {
    let mut panned = page([800, 600], [380, 210, 200, 120], "flip");
    panned["camera"] = json!("cam");
    panned["items"]["cam"] = json!({"id": "cam", "kind": "camera@1", "name": "cam", "order": "a0",
        "params": {"projection": "orthographic", "target": [400, 300, 0], "view_width": 800}});
    panned["channels"] = json!({"pan": {"target": "items/cam/params/target/0", "type": "f32",
        "keys": {"a": {"t": "0s", "value": 400}, "b": {"t": "4s", "value": 1200}}}});
    let mut panel = Panel::open("press-panned");
    panel.show(DOC, panned);
    let mut went = Vec::new();
    for (kind, x) in [
        ("down", 100),
        ("move", 130),
        ("move", 160),
        ("move", 190),
        ("up", 190),
    ] {
        let event = json!({"type": kind, "pos": [x, 100], "t": 2 * SECONDS});
        let reply = panel.input(None, event);
        went.push(reply["state"]["camera"]["user"]["pan"][0].as_f64());
    }
    let pointer = [0.0, -30.0, -60.0, -90.0, -90.0].map(Some);
    assert_eq!(went, pointer, "the page went elsewhere than the pointer");
}

fn sliding() -> Value {
    let mut page = page([960, 540], [40, 210, 120, 120], "flip");
    page["channels"] = json!({"slide": {"target": "items/card/at/pos/0", "type": "f32", "keys": {
        "a": {"t": "0s", "value": 0, "interp": "linear"},
        "b": {"t": "4s", "value": 720, "interp": "linear"}}}});
    page
}

#[test]
fn a_tap_on_a_moving_card_reaches_it_where_the_frame_on_screen_has_it() {
    let mut panel = Panel::open("press-moving");
    panel.show(DOC, sliding());
    let call =
        json!({"call": "render_back", "session": "s", "doc": DOC, "rev": 1, "t": 3 * SECONDS});
    let back = panel.core.line(json!({"call": call}));
    let sha = back["reply"]["snapshots"][0]["sha256"].as_str();
    let frame = common::picture(&panel.store.0, sha.expect("the frame at 3 s")).to_rgba8();
    let [w, h] = [frame.width(), frame.height()];
    let ground = *frame.get_pixel(0, 0);
    let inked = frame.enumerate_pixels().filter(|(.., p)| **p != ground);
    let xs: Vec<u32> = inked.map(|(x, ..)| x).collect();
    let across = (xs.iter().min().zip(xs.iter().max())).map(|(a, b)| f64::from(a + b + 1) / 2.0);
    let scale = (800.0 / f64::from(w)).min(600.0 / f64::from(h));
    let at = [across.expect("the card") * scale, 270.0 * (800.0 / 960.0)];
    let up = panel.tap(None, at, json!({"t": 3 * SECONDS}));
    assert_eq!(
        entered(&up),
        ["flip"],
        "at 3 s the card draws at {at:?}: {up}"
    );
    let up = panel.tap(None, at, json!({"t": SECONDS}));
    assert!(entered(&up).is_empty(), "at 1 s it isn't there yet: {up}");
}

#[test]
fn a_page_that_moves_comes_with_what_plays_it_and_a_still_one_with_its_picture_alone() {
    let mut panel = Panel::open("press-plays");
    let still = panel.show(DOC, page([960, 540], [380, 210, 200, 120], "flip"));
    assert!(still["layers"][0]["page"].is_null(), "{still}");
    let moving = panel.show(SECOND, sliding());
    let layers = moving["layers"].as_array().expect("layers");
    let layer = layers
        .iter()
        .find(|l| l["doc"] == SECOND)
        .expect("its layer");
    assert!(
        layer["picture"].is_string(),
        "an older app reads it: {layer}"
    );
    let page = layer["page"].as_str().expect("the page the app plays");
    let page = common::kept(&panel.store.0, page);
    let page: Value = serde_json::from_slice(&page).expect("a document");
    assert!(page["channels"]["slide"].is_object(), "{page}");
}

#[test]
fn an_entry_is_stamped_with_the_time_on_the_page_s_own_clock() {
    let mut panel = Panel::open("press-clock");
    let shown = panel.show(DOC, sliding());
    let at = middle(panel.drawn(&shown, DOC));
    for _ in 0..24 {
        panel.input(None, json!({"type": "move", "pos": [10, 10]}));
    }
    let early = SECONDS / 100;
    let up = panel.tap(None, at, json!({"t": 0, "at": early}));
    assert_eq!(entered(&up), ["flip"], "{up}");
    let stamped = up["appended"][0]["t"].as_i64().expect("its time");
    assert!(
        (early..=early + SECONDS / 60).contains(&stamped),
        "pressed at {early} on the page's clock, stamped {stamped}"
    );
}

#[test]
fn a_page_that_turns_by_itself_rests_while_another_is_in_front() {
    let mut turning = common::lamp([800, 600]);
    turning["items"]["cam"]["params"] = json!({"projection": "perspective", "fov": 40,
        "target": [0, 0, 0], "orbit": {"azimuth": 0, "elevation": 20, "distance": 14},
        "user": {"idle_turn": {"after": 1, "rate": 10}}});
    let mut panel = Panel::open("press-turning");
    panel.show(DOC, turning);
    panel.show(SECOND, page([800, 600], [400, 60, 200, 120], "flip"));
    panel.tap(Some(DOC), [10.0, 10.0], json!({"at": 100 * SECONDS}));
    let azimuth = |panel: &mut Panel, seconds: f64| {
        let seen = panel.reads("scope", DOC, seconds);
        let azimuth = seen.pointer("/state/camera/user/azimuth");
        azimuth
            .and_then(Value::as_f64)
            .unwrap_or_else(|| panic!("{seen}"))
    };
    let shown = azimuth(&mut panel, 101.5);
    let up = panel.tap(Some(SECOND), [500.0, 120.0], json!({"at": 2 * SECONDS}));
    assert_eq!(entered(&up), ["flip"], "{up}");
    panel.reads("scope", SECOND, 40.0);
    let turned = [103.0, 105.0].map(|seconds| azimuth(&mut panel, seconds) - shown);
    assert!(turned[0].abs() < 0.01, "turned by {turned:?} from {shown}");
    assert!(
        (turned[1] - 10.0).abs() < 0.01,
        "turned by {turned:?} from {shown}"
    );
}

fn south(value: u8) -> Value {
    json!({"type": "pad", "slot": 0, "button": "south", "value": value})
}

fn went(entries: &[(f64, String)]) -> Vec<&str> {
    entries.iter().map(|(_, what)| what.as_str()).collect()
}

fn near(at: f64, seconds: f64) -> bool {
    (seconds..seconds + 0.05).contains(&at)
}

#[test]
fn a_page_that_goes_behind_lets_go_at_its_own_moment_and_comes_with_what_it_wrote() {
    let mut panel = Panel::open("press-behind");
    panel.show(DOC, takes_a_controller());
    panel.show(SECOND, takes_a_controller());
    panel.at(DOC, 6.0, south(1));
    let left = panel.at(DOC, 12.0, json!({"type": "behind"}));
    let wrote = written(left["appended"].as_array().into_iter().flatten());
    assert_eq!(went(&wrote), ["moves lets go of 1"], "{left}");
    assert!(near(wrote[0].0, 12.0), "{wrote:?}");
    assert_eq!(left["presented"]["doc"], DOC, "{left}");
    let other = panel.at(SECOND, 13.0, json!({"type": "behind"}));
    let again = panel.at(DOC, 14.0, json!({"type": "behind"}));
    for quiet in [other, again] {
        assert_eq!(entered(&quiet), [""; 0], "{quiet}");
        assert!(quiet["presented"].is_null(), "{quiet}");
    }
    let pressed = panel.at(DOC, 20.0, south(1));
    let wrote = written(pressed["appended"].as_array().into_iter().flatten());
    assert_eq!(went(&wrote), ["moves 1"], "it plays on: {pressed}");
    assert!(near(wrote[0].0, 20.0), "{wrote:?}");
}

#[test]
fn a_page_left_for_one_whose_view_is_older_keeps_its_own_time() {
    let mut panel = Panel::open("press-older");
    panel.show(DOC, takes_a_controller());
    panel.show(SECOND, takes_a_controller());
    panel.at(DOC, 12.0, south(1));
    panel.reads("scope", SECOND, 73.0);
    for seconds in [20.0, 30.0] {
        panel.at(DOC, seconds, south(1));
        panel.at(DOC, seconds + 1.0, south(0));
    }
    let track = panel.track(DOC);
    let times = [12.0, 12.0, 20.0, 21.0, 30.0, 31.0];
    assert_eq!(track.len(), times.len(), "{track:?}");
    let apart = track
        .iter()
        .zip(times)
        .filter(|((at, _), t)| !near(*at, *t));
    assert_eq!(apart.count(), 0, "{track:?}");
}

#[test]
fn a_button_let_go_during_a_click_keeps_its_entry() {
    let mut panel = Panel::open("press-during");
    panel.show(DOC, takes_a_controller());
    panel.at(DOC, 1.0, south(1));
    panel.at(DOC, 2.0, json!({"type": "down", "pos": [400, 260]}));
    panel.at(DOC, 3.0, south(0));
    panel.at(DOC, 4.0, json!({"type": "up", "pos": [400, 260]}));
    let track = panel.track(DOC);
    assert_eq!(went(&track), ["moves 1", "moves lets go of 1", "flip 9"]);
}

#[test]
fn a_page_left_by_a_read_alone_is_left_too_when_the_calls_are_played_again() {
    let mut panel = Panel::open("press-again");
    panel.show(DOC, takes_a_controller());
    panel.show(SECOND, takes_a_controller());
    panel.at(DOC, 6.0, south(1));
    panel.reads("scope", SECOND, 2.0);
    let before = panel.track(DOC);
    assert_eq!(went(&before), ["moves 1", "moves lets go of 1"]);
    panel.plays_its_calls_again();
    assert_eq!(panel.track(DOC), before);
}

#[test]
fn a_page_that_goes_behind_ends_the_drag_of_its_point_control() {
    let mut panel = Panel::open("press-dragged");
    let mut lamp = common::lamp([800, 600]);
    lamp["controls"] = json!({"aim": {"kind": "point", "class": "document", "label": "Aim",
        "role": "application", "on": {"plane": {"y": 0}}, "targets": ["lamp"], "drag": "path"}});
    panel.show(DOC, lamp);
    let pressed = panel.at(DOC, 1.0, json!({"type": "down", "pos": [400, 300]}));
    assert_eq!(
        pressed["appended"][0]["value"]["phase"], "press",
        "{pressed}"
    );
    let left = panel.at(DOC, 2.0, json!({"type": "behind"}));
    assert_eq!(left["appended"][0]["value"]["phase"], "release", "{left}");
    let moved = panel.at(DOC, 3.0, json!({"type": "move", "pos": [460, 330]}));
    assert_eq!(entered(&moved), [""; 0], "it still drags: {moved}");
}

#[test]
fn escape_ends_a_point_drag_where_it_was_pressed() {
    let mut panel = Panel::open("press-escaped");
    let mut lamp = common::lamp([800, 600]);
    lamp["controls"] = json!({"aim": {"kind": "point", "class": "document", "label": "Aim",
        "role": "application", "on": {"plane": {"y": 0}}, "targets": ["lamp"], "drag": "path"}});
    panel.show(DOC, lamp.clone());
    let pressed = panel.at(DOC, 1.0, json!({"type": "down", "pos": [400, 300]}));
    let press = &pressed["appended"][0];
    assert_eq!(press["value"]["hit"]["set"], 0, "{pressed}");
    panel.at(DOC, 2.0, json!({"type": "move", "pos": [460, 330]}));
    lamp["items"]["lamp"]["at"]["pos"] = json!([3, 0, 0]);
    panel.show(DOC, lamp);
    let escape = json!({"type": "key", "key": "Escape", "code": "Escape", "phase": "down"});
    let escaped = panel.at(DOC, 3.0, escape);
    let mut back = press["value"].clone();
    back["phase"] = json!("release");
    assert_eq!(escaped["appended"][0]["value"], back, "{escaped}");
    assert_eq!(
        escaped["appended"][0]["serial"], press["serial"],
        "{escaped}"
    );
    let let_go = panel.at(DOC, 4.0, json!({"type": "up", "pos": [460, 330]}));
    assert_eq!(entered(&let_go), [""; 0], "it still drags: {let_go}");
}

#[test]
fn what_locked_and_freed_the_pointer_is_told_of_a_page_behind_too() {
    let mut panel = Panel::open("press-locked");
    let mut looking = takes_a_controller();
    looking["controls"]["moves"]["look"] = json!({});
    panel.show(DOC, looking);
    panel.show(SECOND, takes_a_controller());
    let press = json!({"type": "down", "pos": [40, 40], "button": "primary"});
    panel.at(DOC, 1.0, press);
    let held = panel.reads("pointer_lock", DOC, 1.5);
    assert_eq!(held["held"]["control"], "moves", "{held}");
    panel.reads("scope", SECOND, 2.0);
    let told = panel.reads("pointer_lock", SECOND, 2.5);
    let turns = told["transcript"].as_array().into_iter().flatten();
    let turns: Vec<&str> = turns.filter_map(|turn| turn["event"].as_str()).collect();
    assert_eq!(turns, ["lock", "release"], "{told}");
    assert!(told["held"].is_null(), "{told}");
}

#[test]
fn a_page_shown_again_with_more_seats_keeps_its_players_and_takes_another() {
    let mut panel = Panel::open("press-more-seats");
    let mut alone = seats_two();
    alone["local"]["players"]["max"] = json!(1);
    let starts = |panel: &mut Panel, from: f64| {
        for (slot, late) in [(0, 0.0), (1, 1.0)] {
            for (value, held) in [(1, 0.0), (0, 0.5)] {
                let event = json!({"type": "pad", "slot": slot, "button": "start", "value": value});
                panel.at(DOC, from + late + held, event);
            }
        }
    };
    panel.show(DOC, alone);
    starts(&mut panel, 1.0);
    panel.show(DOC, seats_two());
    starts(&mut panel, 4.0);
    let track = panel.track(DOC);
    let seats: Vec<&str> = went(&track);
    let seats: Vec<&str> = (seats.into_iter())
        .filter(|what| what.ends_with("joined"))
        .collect();
    assert_eq!(seats, ["1 joined", "2 joined"], "{track:?}");
}
