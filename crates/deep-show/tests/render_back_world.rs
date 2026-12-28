//! Render-back of a 3D scene draws each item where its world's output puts it at the frame's time,
//! as `deep_show` draws it (#2293's outputs, read back at a time): a ball kicked across a floor,
//! its pose an output to the scene's ball, is drawn at 0.5 s three metres on, not at its kick spot.

mod common;

use serde_json::{json, Value};

const DOC: &str = "01JB0522F0000000000000000B";

fn scene() -> Value {
    let world = json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4, "gravity": [0, -9.81, 0],
        "mode": "dynamic", "capacity": {"bodies": 2, "shapes": 2, "joints": 0, "contacts": 16, "particles": 0},
        "contact_materials": {"ground": {"friction": 0.6, "restitution": 0, "density": 1000},
                              "leather": {"friction": 0.5, "restitution": 0.4, "density": 80}},
        "shapes": {"floor": {"kind": "box", "half": [30, 0.1, 30]}, "ball": {"kind": "sphere", "radius": 0.11}},
        "bodies": {
            "floor": {"kind": "static", "shapes": [{"shape": "floor", "contact_material": "ground"}], "pose": {"pos": [0, -0.1, 0]}},
            "ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "leather"}], "pose": {"pos": [0, 0.11, 0]},
                     "mass": 0.43, "velocity": {"linear": [6, 3, 0.4]}}},
        "outputs": {"ball": {"from": "ball", "read": "pose", "to": "items/ball/at"}}});
    let item = |id: &str, order: &str, kind: &str, params: Value, at: Value| json!({"id": id, "name": id, "order": order, "kind": kind, "params": params, "at": at});
    json!({"format": 1, "profile": "scene", "title": "Kicked", "description": "A ball kicked across a floor.",
           "size": [320, 180], "camera": "cam", "transport": {"span": "1s", "frame_rate": [60, 1]},
           "requires": {"modules": {"scene3d": "^1"}}, "worlds": {"lab": world},
           "items": {
               "cam": {"id": "cam", "name": "cam", "order": "a0", "kind": "camera@1",
                       "params": {"projection": "perspective", "position": [4, 3, 14], "target": [4, 0.5, 0], "fov": 40}},
               "ground": item("ground", "a1", "mark.box@1", json!({"size": [18, 0.2, 7], "paint": {"fill": {"role": "muted"}}}), json!({"pos": [4, -0.1, 0]})),
               "ball": item("ball", "a2", "mark.sphere@1", json!({"size": [0.6, 0.6, 0.6], "paint": {"fill": {"role": "ink"}}}), json!({"pos": [0, 0.11, 0]}))}})
}

#[test]
fn render_back_draws_a_body_where_its_world_puts_it() {
    let root = common::temp("render-back-world");
    let half = 705_600_000 / 2;
    let back = |t: i64| json!({"call": "render_back", "session": "sess-alpha", "doc": DOC, "t": t, "rev": 1, "size": [320, 180]});
    let calls = json!([
        {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": scene(), "include": ["issues"]},
        back(0),
        back(half),
        // The same document again, drawn at 0.5 s: deep_show's own 3D frame, outputs applied.
        {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": scene(), "t": "0.5s",
         "size": [320, 180], "include": ["pixels"]},
    ]);
    let answer = common::run(&common::scenario(&root, &[DOC], calls));
    let _ = std::fs::remove_dir_all(&root);
    let first = &answer["replies"][0];
    assert_eq!(
        first["outcome"], "presented",
        "the scene is presented: {first}"
    );
    let [start, moved, shown] = [1, 2, 3].map(|i| common::frame_hash(&answer, i));
    assert_ne!(start, moved, "at 0.5 s the ball has moved three metres from its kick spot, so the frame differs from 0 s");
    assert_eq!(moved, shown, "render-back at 0.5 s draws the frame deep_show draws at 0.5 s, the ball where its world puts it");
}

fn shown(document: &Value) -> Value {
    json!({"call": "deep_show", "session": "s", "doc": DOC, "document": document, "t": "0s",
        "size": [320, 180], "include": ["pixels"]})
}

fn drawn_back() -> Value {
    json!({"call": "render_back", "session": "s", "doc": DOC, "t": "0s", "rev": 1, "size": [320, 180]})
}

fn answers(store: &common::Store, calls: &[Value]) -> Vec<Value> {
    let mut lines = vec![common::world(&store.0, DOC)];
    lines.extend(calls.iter().map(|call| json!({ "call": call })));
    common::canvas(&lines).split_off(1)
}

fn frame(answer: &Value) -> &str {
    answer["reply"]["snapshots"][0]["sha256"]
        .as_str()
        .unwrap_or_else(|| panic!("a frame: {answer}"))
}

fn lamp_over_a_shelf(height: f64) -> Value {
    let mut scene = common::lamp([320, 180]);
    scene["items"]["lamp"]["at"]["pos"] = json!([0.5, height, 0]);
    scene["items"]["shelf"] = json!({"id": "shelf", "kind": "mark.box@1", "name": "shelf",
        "order": "a2", "params": {"size": [6, 0.2, 4]}, "at": {"pos": [0, -1.5, 0]}});
    scene
}

fn set_on_its_shelf(mut scene: Value) -> Value {
    scene["items"]["set"] = json!({"id": "set", "kind": "arrange@1", "name": "set", "order": "a3",
        "params": {"items": ["lamp"], "relations": [{"a": "lamp", "rel": "on", "b": "shelf"}]}});
    scene
}

#[test]
fn an_exported_film_draws_a_lamp_where_its_arrangement_sets_it() {
    let first_frame = |name: &str, scene: Value| {
        let store = common::Store::new(name);
        let mut run = common::deep_show("run");
        let still = json!({"range": [0, "0.1s"], "size": [320, 180]});
        let frames = common::exported_frames(&mut run, &store.0, DOC, scene, still);
        image::open(&frames[0]).expect("a PNG").to_rgba8()
    };
    let set = first_frame("export-set", set_on_its_shelf(lamp_over_a_shelf(1.5)));
    let written_there = first_frame("export-there", lamp_over_a_shelf(-0.4));
    let floating = first_frame("export-floating", lamp_over_a_shelf(1.5));
    assert!(floating != written_there, "the two places draw apart");
    assert!(set == written_there, "drawn on its shelf");
}

#[test]
fn render_back_draws_a_lamp_where_its_arrangement_sets_it_at_every_revision() {
    let store = common::Store::new("render-back-arranged");
    let floating = lamp_over_a_shelf(1.5);
    let set = set_on_its_shelf(floating.clone());
    let mut renamed = set.clone();
    renamed["title"] = json!("Renamed");
    let drawn = answers(
        &store,
        &[shown(&set), drawn_back(), shown(&renamed), drawn_back()],
    );
    let unset = answers(&store, &[shown(&floating)]);
    assert_ne!(
        frame(&unset[0]),
        frame(&drawn[0]),
        "set on the shelf, not in the air"
    );
    assert_eq!(frame(&drawn[1]), frame(&drawn[0]), "its current revision");
    assert_eq!(frame(&drawn[3]), frame(&drawn[0]), "its earlier revision");
}

#[test]
fn render_back_and_the_bounds_mode_draw_a_lamp_on_the_side_a_person_chose() {
    let store = common::Store::new("render-back-chosen");
    let mut document = common::lamp([320, 180]);
    let side = |name: &str, x: i64| {
        let patch = json!([{"op": "set", "path": "items/lamp/at/pos/0", "value": x}]);
        json!({"name": name, "label": name, "patch": patch})
    };
    document["variants"] = json!({"place": {"options": [side("left", -2), side("right", 2)]}});
    document["controls"] = json!({"side": {"kind": "choice", "class": "document", "label": "Side",
        "role": "radiogroup", "variant": "place"}});
    let choose = json!({"type": "control", "control": "side", "value": "right"});
    let later = 3_528_000_000_i64;
    let mut back = drawn_back();
    back["t"] = json!("5s");
    let bounds =
        json!({"call": "deep_show", "session": "s", "doc": DOC, "mode": "bounds", "t": "5s"});
    let eval = json!({"call": "eval", "doc": DOC, "t": later, "pixels": true, "size": [320, 180]});
    let input = json!({"call": "input", "panel": "main", "event": choose, "hid": true});
    let calls = [
        &shown(&document),
        &back,
        &bounds,
        &input,
        &back,
        &bounds,
        &eval,
    ]
    .map(Clone::clone);
    let drawn = answers(&store, &calls);
    assert_ne!(
        frame(&drawn[1]),
        frame(&drawn[4]),
        "the choice moves the lamp"
    );
    assert_eq!(
        frame(&drawn[4]),
        frame(&drawn[6]),
        "as eval draws the frame"
    );
    assert_ne!(
        drawn[2]["reply"]["drawn"], drawn[5]["reply"]["drawn"],
        "the bounds mode reads the lamp on the other side"
    );
}

#[test]
fn a_house_of_walls_is_in_deep_shows_picture_and_in_a_frame_drawn_back_and_the_app_is_sent_it() {
    let store = common::Store::new("render-back-walls");
    let mut house = common::lamp([320, 180]);
    house["requires"]["modules"]["building"] = json!("^1");
    let items = house["items"].as_object_mut().expect("the items");
    items.remove("lamp");
    house
        .as_object_mut()
        .expect("a document")
        .remove("controls");
    let bare = house.clone();
    house["items"]["wall"] = json!({"id": "wall", "kind": "arch.wall@1", "name": "wall", "order": "a1",
        "params": {"a": [-2, 0], "b": [2, 0], "thickness": 0.2, "height": 2}});
    let drawn = answers(&store, &[shown(&house), drawn_back()]);
    let empty = answers(&store, &[shown(&bare)]);
    assert_ne!(frame(&drawn[0]), frame(&empty[0]), "the wall is drawn");
    assert_eq!(frame(&drawn[1]), frame(&drawn[0]), "as deep_show draws it");
    let scene = common::scene(&store.0, &drawn[0]["presented"]);
    assert_eq!(scene["items"]["wall"]["kind"], json!("arch.wall@1"));
}

#[test]
fn a_title_and_a_graph_over_a_resting_lamp_are_in_a_frame_drawn_back() {
    let store = common::Store::new("render-back-flat-items");
    let mut bare = lamp_over_a_shelf(1.5);
    bare["constraints"] = json!({"rest": {"kind": "rest_on", "owner": "lamp", "on": "shelf"}});
    bare["requires"]["modules"]["graph"] = json!("^1");
    let mut titled = bare.clone();
    titled["items"]["title"] = json!({"id": "title", "kind": "text@1", "name": "title",
        "order": "b0", "params": {"text": "Lamp", "size": 24, "box": {"w": 120, "h": 30}},
        "at": {"pos": [10, 10, 0]}});
    let node = |id: &str| json!({"id": id, "w": 40, "h": 20});
    let mut charted = titled.clone();
    charted["items"]["steps"] = json!({"id": "steps", "kind": "graph@1", "name": "steps",
        "order": "b1", "params": {"layout": {"algo": "layered", "seed": 7},
            "graph": {"nodes": [node("a"), node("b")], "edges": [{"id": "e", "a": "a", "b": "b"}]}}});
    let view = json!({"call": "view", "panel": "main"});
    let plain = answers(&store, &[shown(&bare)]);
    let title = answers(&store, &[shown(&titled), drawn_back(), view]);
    let graph = answers(&store, &[shown(&charted), drawn_back()]);
    assert_ne!(frame(&title[0]), frame(&plain[0]), "the title is drawn");
    assert_ne!(frame(&graph[0]), frame(&title[0]), "the graph is drawn");
    assert_eq!(frame(&title[1]), frame(&title[0]), "with its title");
    let viewed = &title[2]["reply"]["snapshot"]["sha256"];
    assert_eq!(viewed, frame(&title[0]), "in the panel's view");
    assert_eq!(frame(&graph[1]), frame(&graph[0]), "with its graph");
}

#[cfg(target_os = "macos")]
#[test]
fn the_window_draws_a_body_where_render_back_draws_it() {
    let half = 705_600_000 / 2;
    let scenario = json!({
        "display": [320, 180],
        "window": [320, 180],
        "panels": {"main": {"rect": [0, 0, 320, 180]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": scene(), "include": ["issues"]},
            {"call": "render_back", "session": "sess-alpha", "doc": DOC, "t": half, "rev": 1, "size": [320, 180]},
        ],
        "t": half,
    });
    let (_, answer) = common::window("window-world", scenario);
    let ball = |rows: &Value, what: &str| -> Vec<f64> {
        let row = (rows.as_array().into_iter().flatten())
            .find(|r| r["id"] == "ball")
            .unwrap_or_else(|| panic!("{what} lists the ball: {rows}"));
        (row["box"].as_array().into_iter().flatten())
            .filter_map(Value::as_f64)
            .collect()
    };
    let window = ball(&answer["items"], "the window");
    let back = ball(&answer["replies"][1]["visible"], "render_back at 0.5 s");
    assert!(
        window.len() == 4 && window.iter().zip(&back).all(|(a, b)| (a - b).abs() <= 1.0),
        "at 0.5 s the window draws the ball at {window:?}, render_back at {back:?}: the window must draw it where its world puts it"
    );
}
