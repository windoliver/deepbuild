mod common;

use common::panel::{
    beside_a_block, entered, hold, lamp_under, middle, on_the_frame_at, page, picked, seen_through,
    small_card_seen_from, switched_on, wide_lamp, with_camera, Panel, DOC, SECONDS,
};
use common::{around, lies_at};
use serde_json::{json, Value};

fn set(path: &str, value: Value) -> Value {
    json!({"op": "set", "path": format!("items/{path}"), "value": value})
}

fn nearer() -> [Value; 2] {
    [
        set("cam/params/target", json!([100, 100, 0])),
        set("cam/params/view_width", json!(100)),
    ]
}

#[test]
fn a_tap_reaches_a_card_wherever_a_shot_a_choice_or_a_switch_takes_the_page_s_camera() {
    let mut filmed = small_card_seen_from([200, 150]);
    let near = hold("0s", "10s", [100, 100], 100);
    filmed["shots"] = json!({"near": near});
    let mut filmed_from_a_place = filmed.clone();
    filmed_from_a_place["items"]["cam"]["params"]["position"] = json!([200, 150, 500]);
    let chosen = picked(small_card_seen_from([200, 150]), json!(nearer()));
    let mut switched = small_card_seen_from([100, 100]);
    switched["controls"]["near"] = switched_on("items/cam/params/view_width", [400, 100]);
    let card = page([400, 300], [90, 90, 20, 20], "flip");
    let mut switched_bare = with_camera(card, json!({"projection": "orthographic"}));
    let mut filmed_by_another = switched_bare.clone();
    let mut second = small_card_seen_from([200, 150])["items"]["cam"].take();
    (second["id"], second["name"]) = (json!("second"), json!("second"));
    filmed_by_another["items"]["second"] = second;
    filmed_by_another["shots"] = json!({"near": near});
    filmed_by_another["shots"]["near"]["camera"] = json!("second");
    switched_bare["controls"]["near"] = switched_on("items/cam/params/target/0", [400, 100]);
    let nearer = [320.0, 220.0, 480.0, 380.0];
    let as_it_lies = [180.0, 180.0, 220.0, 220.0];
    for (name, page, place) in [
        ("filmed", filmed, nearer),
        ("filmed-from-a-place", filmed_from_a_place, nearer),
        ("filmed-by-another", filmed_by_another, nearer),
        ("chosen", chosen, nearer),
        ("switched", switched, nearer),
        ("switched-bare", switched_bare, as_it_lies),
    ] {
        let drawn =
            Panel::open(&format!("press-reframed-{name}")).takes_taps_on_its_card_alone(page);
        assert!(lies_at(drawn, place), "{name}: {drawn:?}");
    }
}

#[test]
fn a_page_is_drawn_with_the_card_or_the_camera_its_choice_puts_there_and_takes_taps_on_it() {
    let mut aside = page([400, 300], [150, 90, 20, 20], "flip");
    let mut near = seen_through(aside.clone(), [100, 100], 100, json!({}));
    let card = aside["items"]["card"].take();
    let camera = near["items"]["cam"].take();
    for (id, item, place) in [
        ("card", card, [300.0, 180.0, 340.0, 220.0]),
        ("cam", camera, [320.0, 220.0, 480.0, 380.0]),
    ] {
        let instead = json!([{"op": "delete", "id": id}, {"op": "create", "item": item}]);
        let page = picked(small_card_seen_from([200, 150]), instead);
        let drawn = Panel::open(&format!("press-put-{id}")).takes_taps_on_its_card_alone(page);
        assert!(lies_at(drawn, place), "{id}: {drawn:?}");
    }
}

#[test]
fn a_tap_goes_by_the_page_as_its_choices_and_switches_stand() {
    let mut lid = page([400, 300], [100, 90, 20, 20], "flip")["items"]["card"].take();
    (lid["id"], lid["name"], lid["order"]) = (json!("lid"), json!("lid"), json!("a2"));
    let without = |id: &str| json!([{"op": "delete", "id": id}]);
    let bare = small_card_seen_from([200, 150]);
    let mut covered = bare.clone();
    covered["items"]["lid"] = lid.clone();
    let lamp = lamp_under([400, 256, 160, 120], [560, 520, 160, 60]);
    let mut widened = wide_lamp();
    widened["controls"]["wide"] = switched_on("items/lamp/params/size/0", [1, 4]);
    let under_the_lid = [210.0, 200.0];
    let [under_the_card, beside_the_lamp] =
        [[480.0, 316.0], [600.0, 316.0]].map(|at| at.map(|side| side * 800.0 / 960.0));
    let added = picked(bare, json!([{"op": "create", "item": lid}]));
    for (name, page, at, entries) in [
        ("lid-added", added, under_the_lid, vec![]),
        (
            "lid-off",
            picked(covered, without("lid")),
            under_the_lid,
            vec!["flip"],
        ),
        (
            "lamp-bared",
            picked(lamp, without("card")),
            under_the_card,
            vec!["lit"],
        ),
        ("lamp-widened", widened, beside_the_lamp, vec!["lit"]),
    ] {
        let mut panel = Panel::open(&format!("press-{name}"));
        panel.show(DOC, page);
        let up = panel.tap(None, at, json!({}));
        assert_eq!(entered(&up), entries, "{name}: {up}");
    }
}

#[test]
fn a_page_whose_choice_can_t_be_drawn_keeps_the_picture_it_was_written_with_and_its_taps() {
    let [target, view_width] = nearer();
    let undrawn = json!([target, view_width, set("card/params/box", json!("wide"))]);
    let page = picked(small_card_seen_from([200, 150]), undrawn);
    let drawn = Panel::open("press-undrawn").takes_taps_on_its_card_alone(page);
    assert!(lies_at(drawn, [180.0, 180.0, 220.0, 220.0]), "{drawn:?}");
}

#[test]
fn a_scene_comes_with_the_cards_its_choice_leaves_over_it() {
    let [card, note] = [[400, 256, 160, 120], [560, 520, 160, 60]];
    let mut panel = Panel::open("press-bared");
    let bared = json!([{"op": "delete", "id": "card"}]);
    let shown = panel.show(DOC, picked(lamp_under(card, note), bared));
    let far = json!({"type": "control", "control": "pick", "value": "far"});
    let back = panel.input(None, far)["presented"].take();
    for (presented, area, what) in [
        (shown, [560.0, 520.0, 720.0, 580.0], "the note alone"),
        (back, [400.0, 256.0, 720.0, 580.0], "the card and the note"),
    ] {
        let place = area.map(|side: f64| side * 800.0 / 960.0);
        let drawn = panel.drawn(&presented, DOC);
        assert!(lies_at(drawn, place), "{what}: {drawn:?}, not {place:?}");
    }
}

#[test]
fn a_view_shows_the_page_as_its_choice_stands() {
    let mut aside = picked(
        small_card_seen_from([200, 150]),
        json!([set("card/params/box", json!([150, 90, 20, 20]))]),
    );
    aside["controls"]["pick"]["default"] = json!("far");
    let mut panel = Panel::open("press-viewed");
    panel.show(DOC, aside);
    let near = json!({"type": "control", "control": "pick", "value": "near"});
    let picked = panel.at(DOC, 1.5, near);
    let drawn = panel.drawn(&picked["presented"], DOC);
    let viewed = panel.viewed();
    assert!(lies_at(drawn, [300.0, 180.0, 340.0, 220.0]), "{drawn:?}");
    assert!(lies_at(viewed, drawn), "{viewed:?}, not {drawn:?}");
}

#[test]
fn a_scene_a_flat_camera_looks_at_is_viewed_where_it_lies_after_a_drag() {
    let mut panel = Panel::open("press-scene-viewed");
    let page = page([400, 300], [90, 90, 20, 20], "flip");
    let scene = beside_a_block(seen_through(page, [100, 100], 100, json!({})));
    panel.show(DOC, scene);
    panel.drags(None, &[[600.0, 450.0], [630.0, 465.0], [660.0, 480.0]]);
    let viewed = panel.viewed();
    assert!(lies_at(viewed, [180.0, 180.0, 220.0, 220.0]), "{viewed:?}");
}

#[test]
fn a_page_only_its_shots_move_comes_with_something_to_play_and_takes_taps_where_each_shows_it() {
    let mut filmed = small_card_seen_from([200, 150]);
    filmed["shots"] = json!({"far": hold("0s", "2s", [100, 100], 400),
        "near": hold("2s", "4s", [100, 100], 100)});
    let mut panel = Panel::open("press-filmed");
    let shown = panel.show(DOC, filmed);
    assert!(shown["layers"][0]["page"].is_string(), "{shown}");
    for (seconds, reached) in [(1, vec![]), (3, vec!["flip"]), (6, vec!["flip"])] {
        let up = panel.tap(Some(DOC), [330.0, 230.0], on_the_frame_at(seconds));
        assert_eq!(entered(&up), reached, "at {seconds} s: {up}");
    }
}

#[test]
fn a_stage_moves_the_card_in_the_page_s_picture_and_under_the_pointer() {
    let mut staged = small_card_seen_from([100, 100]);
    let shot = |x: u32, view_width: u32| {
        let target = [x, 100, 0];
        json!({"camera": "cam", "move": "hold", "target": target, "view_width": view_width})
    };
    staged["shots"] = json!({"far": shot(100, 400), "near": shot(50, 200)});
    staged["controls"]["place"] = json!({"kind": "stages", "class": "document", "label": "Place",
        "role": "tablist", "default": "far", "stages": {
            "far": {"label": "Far", "shot": "far"}, "near": {"label": "Near", "shot": "near"}}});
    let mut panel = Panel::open("press-stage");
    panel.show(DOC, staged);
    let near = json!({"type": "control", "control": "place", "value": "near"});
    let set = panel.at(DOC, 2.0, near);
    assert_eq!(entered(&set), ["place"], "{set}");
    let up = panel.tap(Some(DOC), [400.0, 300.0], on_the_frame_at(4));
    assert!(entered(&up).is_empty(), "the card has left there: {up}");
    let up = panel.tap(Some(DOC), [600.0, 300.0], on_the_frame_at(4));
    assert_eq!(entered(&up), ["flip"], "{up}");
    let drawn = panel.drawn(&up["presented"], DOC);
    assert!(lies_at(drawn, [560.0, 260.0, 640.0, 340.0]), "{drawn:?}");
}

fn row_to_fly_to() -> Value {
    let one = deep_canvas::base64::encode(&1_i32.to_le_bytes());
    let ids = json!({"dtype": "i32", "len": 1, "data": one});
    json!({"format": 1, "profile": "figure", "title": "A row", "description": "A row to pick.",
        "size": [400, 300], "requires": {"modules": {"input": "^1", "data": "^1"}},
        "controls": {
            "choose": {"kind": "press", "class": "document", "verb": "pick", "label": "Rows",
                "role": "listbox", "rows": ["rows"], "focus": {}},
            "fly": {"kind": "press", "class": "viewer", "verb": "camera.goto", "label": "Fly there",
                "role": "button", "goto": {"to": "choose", "ease": 0}}},
        "items": {"rows": {"id": "rows", "kind": "marks@1", "name": "rows", "order": "a1",
            "params": {"mark": "rect", "n": 1, "key": "id", "columns": {"id": ids},
                "encode": {"x": 60, "x2": 180, "y": 40, "y2": 80},
                "paint": {"fill": {"role": "muted"}}}}}})
}

#[test]
fn a_row_and_its_focus_outline_stand_where_the_page_s_camera_and_its_goto_put_them() {
    let mut panel = Panel::open("press-focus");
    let aside = seen_through(row_to_fly_to(), [120, 100], 400, json!({}));
    let shown = panel.show(DOC, aside);
    let [x0, y0, x1, y1] = [140.0, 90.0, 260.0, 130.0];
    let in_the_panel = [x0, y0, x1, y1].map(|side| side * 2.0);
    assert!(lies_at(panel.drawn(&shown, DOC), in_the_panel), "{shown}");
    panel.input(None, json!({"type": "key", "key": "Tab"}));
    let mut stands_at = |place: [f64; 4], when: &str| {
        let view = panel.view();
        let ground = *view.get_pixel(0, 0);
        let [x, y] = middle(place).map(|side| side as u32);
        let fill = *view.get_pixel(x, y);
        assert_ne!(fill, ground, "{when}, the row isn't drawn at {place:?}");
        for (what, drawn) in [
            ("the row", around(&view, |p| *p == fill)),
            ("its outline", around(&view, |p| *p != fill && *p != ground)),
        ] {
            assert!(
                lies_at(drawn, place),
                "{when}, {what} is drawn at {drawn:?}, not {place:?}"
            );
        }
    };
    stands_at([x0, y0, x1, y1], "before it is picked");
    let picked = panel.input(None, json!({"type": "key", "key": "Enter"}));
    let flown = panel.drawn(&picked["presented"], DOC);
    assert!(
        lies_at(flown, [280.0, 260.0, 520.0, 340.0]),
        "{flown:?}: {picked}"
    );
}

#[test]
fn a_question_passes_a_card_that_a_choice_took_off_a_scene() {
    let mut panel = Panel::open("ask-uncovered");
    let lamp = lamp_under([400, 256, 160, 120], [560, 520, 160, 60]);
    panel.show(DOC, picked(lamp, json!([{"op": "delete", "id": "card"}])));
    assert_eq!(panel.names([480.0, 316.0]), "lamp");
}

fn sliding(id: &str, by: i32) -> Value {
    json!({"slide": {"target": format!("items/{id}/at/pos/0"), "type": "f32", "keys": {
        "a": {"t": "0s", "value": 0, "interp": "linear"},
        "b": {"t": "4s", "value": by, "interp": "linear"}}}})
}

fn rows_that_move(channels: Value) -> Value {
    let mut page = row_to_fly_to();
    page["requires"]["modules"]["motion"] = json!("^1");
    page["transport"] = json!({"span": "10s", "frame_rate": [60, 1]});
    page["channels"] = channels;
    page
}

#[test]
fn a_tap_picks_a_row_where_the_frame_on_screen_has_it() {
    let mut panel = Panel::open("press-row-moving");
    panel.show(DOC, rows_that_move(sliding("rows", 200)));
    for (frame, reached) in [(1, vec!["choose"]), (3, vec![])] {
        let seen_late = json!({"t": frame * SECONDS, "at": 3 * SECONDS});
        let up = panel.tap(Some(DOC), [240.0, 120.0], seen_late);
        assert_eq!(entered(&up), reached, "on the frame at {frame} s: {up}");
    }
}

#[test]
fn a_click_picks_a_row_though_the_camera_moves_on_before_the_release_and_a_drag_picks_none() {
    let mut page = rows_that_move(json!({"pan": {"target": "items/cam/params/target/0",
        "type": "f32", "keys": {"a": {"t": "0s", "value": 200, "interp": "linear"},
            "b": {"t": "4s", "value": 400, "interp": "linear"}}}}));
    page = seen_through(page, [200, 150], 400, json!({}));
    let mut panel = Panel::open("press-row-passing");
    panel.show(DOC, page);
    let mut event = |kind: &str, x: u32, seconds: f64| {
        let t = (seconds * SECONDS as f64) as i64;
        let event = json!({"type": kind, "pos": [x, 120], "t": t, "at": t});
        panel.input(Some(DOC), event)
    };
    event("down", 140, 1.0);
    let up = event("up", 140, 1.1);
    assert_eq!(entered(&up), ["choose"], "{up}");
    event("down", 140, 2.0);
    event("move", 100, 2.1);
    event("move", 60, 2.2);
    let up = event("up", 60, 2.2);
    assert!(entered(&up).is_empty(), "{up}");
}

#[test]
fn a_press_on_a_map_or_a_board_is_entered_with_the_place_its_picture_shows_there() {
    let board = json!({"kind": "marks@1", "params": {"mark": "point", "n": 1,
        "grid": {"shape": "square", "cell": [20, 20], "size": [6, 4]},
        "encode": {"x": 10, "y": 10, "size": 8}, "paint": {"fill": {"role": "muted"}}}});
    let map = json!({"kind": "projection@1",
        "params": {"kind": "equirectangular", "center": [0, 0], "scale": 0.05}});
    for (what, item, on) in [
        ("cell", board, json!("chart")),
        ("geo", map, json!({"geo": "chart"})),
    ] {
        let mut flat = page([400, 300], [0, 0, 20, 20], "flip");
        flat["requires"]["modules"]["data"] = json!("^1");
        flat["requires"]["modules"]["geo"] = json!("^1");
        flat["controls"] = json!({"aim": {"kind": "point", "class": "document", "label": "Aim",
            "role": "application", "on": on}});
        let mut chart = item;
        chart["at"] = json!({"pos": [70, 80, 0]});
        for (key, value) in [("id", "chart"), ("name", "chart"), ("order", "a3")] {
            chart[key] = json!(value);
        }
        flat["items"]["chart"] = chart;
        let chosen = picked(flat.clone(), json!([set("chart/at/pos/0", json!(230))]));
        let mut switched = flat.clone();
        switched["controls"]["on"] = switched_on("items/chart/at/pos/0", [70, 230]);
        let mut grouped = flat.clone();
        grouped["items"]["group"] = json!({"id": "group", "kind": "group@1", "name": "group",
            "order": "a2", "params": {}, "at": {"pos": [60, 40, 0]}});
        grouped["items"]["chart"]["parent"] = json!("group");
        let mut moving = flat.clone();
        moving["channels"] = sliding("chart", 320);
        let looked_at =
            |page: &Value, params: Value| beside_a_block(with_camera(page.clone(), params));
        let eye = || json!({"position": [200, 150, 500], "target": [200, 150, 0], "fov": 40});
        let scale = 200.0 / (500.0 * 20f64.to_radians().tan());
        let on_the_ground =
            |[x, y]: [f64; 2]| [200.0 + (x - 200.0) * scale, 150.0 - (y - 150.0) * scale];
        let seen_there = |place: [f64; 2]| match what {
            "geo" => on_the_ground(place),
            _ => place,
        };
        let straight = json!({"projection": "orthographic", "target": [100, 100, 0],
            "view_width": 200});
        for (name, page, place) in [
            ("as written", flat.clone(), [70.0, 80.0]),
            ("moved by a choice", chosen.clone(), [230.0, 80.0]),
            ("moved by a switch", switched, [230.0, 80.0]),
            ("in a group", grouped, [130.0, 120.0]),
            ("moved by a channel", moving, [160.0, 80.0]),
            (
                "in a scene with an eye",
                looked_at(&flat, eye()),
                seen_there([70.0, 80.0]),
            ),
            (
                "in such a scene, moved by a choice",
                looked_at(&chosen, eye()),
                seen_there([230.0, 80.0]),
            ),
            (
                "over a scene seen flat",
                looked_at(&flat, straight),
                [70.0, 80.0],
            ),
        ] {
            let mut panel = Panel::open(&format!("press-{what}-{}", name.replace(' ', "-")));
            panel.show(DOC, page);
            if name == "over a scene seen flat" {
                let aside = [[700.0, 550.0], [660.0, 520.0], [600.0, 500.0]];
                panel.drags(None, &aside);
            }
            let at = place.map(|side: f64| side * 2.0);
            let up = panel.tap(Some(DOC), at, on_the_frame_at(2));
            let entered = up["appended"][0]["value"][what].as_array().cloned();
            let near = |side: &Value| side.as_f64().is_some_and(|side| side.abs() < 0.01);
            assert!(
                entered.is_some_and(|sides| sides.len() == 2 && sides.iter().all(near)),
                "{what}, {name}: a press at {place:?} on the page: {up}"
            );
        }
    }
}
