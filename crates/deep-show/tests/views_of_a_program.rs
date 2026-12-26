#![cfg(target_os = "macos")]

mod common;

use serde_json::{json, Value};

const DOC: &str = "01JB0522F0000000000000000C";
const HALF_A_SECOND: i64 = 705_600_000 / 2;
const FOUR_POINTS_5_CM_LOWER_A_STEP: &[u8] =
    include_bytes!("../../deep-canvas-scene3d/fixtures/four-points-5-cm-lower-a-step.wasm");

struct Views {
    shown: Value,
    read_back: Value,
    bounds: Value,
    read_back_later: Value,
    window: Value,
}

fn views(name: &str, document: &Value, program: &[u8]) -> Views {
    let store = common::Store::new(name);
    common::put(&store.0, program);
    let size = [320, 180];
    let show = json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC, "t": "0.5s", "size": size});
    let with = |field: &str, value: Value| {
        let mut call = show.clone();
        call[field] = value;
        call
    };
    let mut shown = with("include", json!(["pixels"]));
    shown["document"] = document.clone();
    let floor = json!({"id": "floor", "name": "floor", "order": "a1", "kind": "mark.box@1",
        "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "ink"}}}});
    let cam = json!({"id": "cam", "name": "cam", "order": "a0", "kind": "camera@1",
        "params": {"projection": "perspective", "position": [0, 1, 6], "target": [0, 0, 0], "fov": 40}});
    let mut another = shown.clone();
    another["document"] = json!({"format": 1, "profile": "scene", "title": "Another", "description": "No program moves it.",
        "size": size, "seed": 7, "camera": "cam", "transport": {"span": "1s", "frame_rate": [60, 1]},
        "requires": {"modules": {"scene3d": "^1"}}, "items": {"cam": cam, "floor": floor}});
    let maps = ["items", "controls", "drivers", "assets"];
    let rows = maps.iter().filter_map(|map| document[map].as_object());
    another["removes"] = rows.flat_map(|rows| rows.keys().cloned()).collect();
    let read_back = json!({"call": "render_back", "session": "sess-alpha", "doc": DOC, "t": HALF_A_SECOND, "rev": 1, "size": size});
    let scenario = json!({
        "evidence": store.0,
        "sessions": common::alpha(),
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "display": size,
        "window": size,
        "panels": {"main": {"rect": [0, 0, 320, 180]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [shown, read_back, with("mode", json!("bounds")), another, read_back, shown],
        "out": store.0.join("window.png"),
        "t": HALF_A_SECOND,
    });
    let mut window = common::answer(&mut common::deep_show("screen"), &scenario);
    let mut reply = |i: usize| window["replies"][i].take();
    let [shown, read_back, bounds, another, read_back_later] = [0, 1, 2, 3, 4].map(&mut reply);
    assert_eq!(another["outcome"], "presented", "{another}");
    Views {
        shown,
        read_back,
        bounds,
        read_back_later,
        window,
    }
}

fn box_of(rows: &Value, id: &str) -> Vec<f64> {
    let row = (rows.as_array().into_iter().flatten()).find(|row| row["id"] == id);
    let row = row.unwrap_or_else(|| panic!("{id} is drawn: {rows}"));
    let sides = row["box"].as_array().into_iter().flatten();
    sides.filter_map(Value::as_f64).collect()
}

#[test]
fn every_view_of_the_boiler_draws_what_its_program_drives() {
    let ladder = common::repo().join("crates/deep-show/gallery/scene3d_05_boiler");
    let read = |ending: &str| std::fs::read(ladder.with_extension(ending)).expect("the boiler");
    let boiler = serde_json::from_slice(&read("json")).expect("a JSON document");
    let seen = views("views-boiler", &boiler, &read("wasm"));
    let frame = |reply: &Value| reply["snapshots"][0]["sha256"].clone();
    assert!(frame(&seen.shown).is_string(), "{}", seen.shown);
    assert_eq!(
        frame(&seen.read_back),
        frame(&seen.shown),
        "read back, the scene is the frame shown: {}",
        seen.read_back
    );
    assert_eq!(
        frame(&seen.read_back_later),
        frame(&seen.shown),
        "read back once a second revision is shown: {}",
        seen.read_back_later
    );
    assert_eq!(seen.bounds["outcome"], "presented", "{}", seen.bounds);
    let undrawn = &seen.window["placeholders"];
    assert!(undrawn.is_null(), "the window draws it: {undrawn}");
}

#[test]
fn every_view_draws_a_sheet_where_its_program_put_it() {
    let program = common::put(
        &common::Store::new("views-sheet-name").0,
        FOUR_POINTS_5_CM_LOWER_A_STEP,
    );
    let ink = json!({"fill": {"role": "ink"}});
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "perspective", "position": [0.5, 2.5, 7], "target": [0.5, 1, 0.5], "fov": 40}},
        "weaver": {"kind": "logic@1", "params": {"program": program, "step_rate": 60, "writes": {"points": {"type": "vec3", "count": 4}}}},
        "sheet": {"kind": "plate@1", "params": {"grid": [1, 1], "size": [1, 1], "two_sided": true, "paint": ink}},
        "drape": {"kind": "mesh.logic@1", "params": {"skin": {"logic": "weaver", "positions": "points", "item": "sheet"}}},
        "floor": {"kind": "mark.box@1", "params": {"size": [6, 0.1, 3], "paint": ink}, "at": {"pos": [0.5, -0.6, 0]}},
    });
    for (n, (id, item)) in items.as_object_mut().into_iter().flatten().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{n}"));
    }
    let document = json!({"format": 1, "profile": "scene", "title": "Lowered", "description": "A program lowers a sheet.",
        "size": [320, 180], "seed": 7, "camera": "cam", "transport": {"span": "1s", "frame_rate": [60, 1]},
        "requires": {"modules": {"scene3d": "^1", "logic": "^1"}}, "items": items});
    let seen = views("views-sheet", &document, FOUR_POINTS_5_CM_LOWER_A_STEP);
    let bounds = seen.bounds["drawn"].as_array().into_iter().flatten();
    let sheet = (bounds.clone().find(|row| row["id"] == "sheet")).expect("the sheet's bounds");
    let height = sheet["min"][1].as_f64().expect("the sheet's height");
    assert!(
        (height - 0.45).abs() < 1e-6,
        "31 steps of 5 cm below 2 m: {sheet}"
    );
    let shown = box_of(&seen.shown["visible"], "sheet");
    for (what, rows) in [
        ("read back", &seen.read_back["visible"]),
        ("read back later", &seen.read_back_later["visible"]),
        ("in the window", &seen.window["items"]),
    ] {
        let drawn = box_of(rows, "sheet");
        let near = drawn.iter().zip(&shown).all(|(a, b)| (a - b).abs() <= 1.0);
        assert!(
            near && drawn.len() == 4,
            "{what} at {drawn:?}, shown at {shown:?}"
        );
    }
}
