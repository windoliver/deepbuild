use std::sync::Arc;

use deep_canvas::canon::sha256_hex;
use deep_canvas::registry::Sealed;
use deep_canvas_scene3d::scene::Scene;
use serde_json::{json, Value};

use super::{Draw, Frame, Maps};
use crate::play::{Played, FLICKS};

const MAP: &[u8] = include_bytes!("../../../deep-canvas-scene3d/fixtures/pillow-16-bit-33x17.png");
const OVERLAY_FRAME: &str =
    include_str!("../../../../tests/acceptance/3807/fixtures/overlay-frame.json");
const BLOCK: &[u8] = include_bytes!("../../../../packages/jobs/game/fixtures/block.glb");
const CLEAR_RIGHT_HALF: &[u8] = include_bytes!("../../fixtures/clear-right-half-4x4.png");
const FOUR_POINTS_5_CM_LOWER_A_STEP: &[u8] =
    include_bytes!("../../../deep-canvas-scene3d/fixtures/four-points-5-cm-lower-a-step.wasm");
const WIDE: usize = 640;
const HIGH: usize = 480;
const COLS: usize = 33;
const ROWS: usize = 17;
const RANGE: [f64; 2] = [2.0, 12.0];

fn sample(x: usize, y: usize) -> u16 {
    ((x * 1999 + y * y * 731 + (x * y) % 97 * 311) % 65536) as u16
}

fn bundle(sha: &str) -> Value {
    let item = |order: &str, kind: &str, params: Value| json!({"order": order, "layer": "main", "kind": kind, "params": params});
    let mut items = json!({
        "cam": item("a0", "camera@1", json!({"projection": "orthographic", "position": [0, 30, 30],
                                             "target": [0, 5, 0], "view_width": 40, "near": 1, "far": 200})),
        "white": item("a1", "material@1", json!({"base_color": [1, 1, 1, 1], "unlit": true})),
        "ground": item("a2", "plate@1", json!({"terrain": {
            "height": {"heightmap": {"sha256": sha, "range": RANGE}},
            "size": [COLS - 1, ROWS - 1], "spacing": 1}})),
    });
    items["ground"]["material"] = json!("white");
    for (id, item) in items.as_object_mut().expect("items") {
        item["id"] = json!(id);
        item["name"] = json!(id);
    }
    json!({
        "format": 1, "id": "terrain-5392", "profile": "scene", "title": "A heightmap plate",
        "description": "A #5392 bundle: one heightmap terrain plate, played in the web player.",
        "size": [320, 240], "camera": "cam", "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "assets": {"heightmap": {"sha256": sha, "license": {"id": "CC0-1.0",
            "terms": "Public domain dedication.", "shareable": true, "credit": "deepbuild tests"}}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

#[test]
fn a_bundle_with_a_heightmap_plate_plays_with_the_heights_its_store_holds() {
    let set = crate::seal::sealed().expect("the sealed set");
    // fixed: the sealed set this test plays, made once
    let sealed: &'static Sealed = Box::leak(Box::new(set));
    let store = Arc::new(deep_images::Store::memory());
    store.hold(MAP.to_vec());
    let sha = sha256_hex(MAP);
    let held = store.clone();
    let read = move |s: &str| held.read(&deep_images::hash_of(s)?).ok();
    let look = deep_canvas_marks::modules::clean();
    let doc = bundle(&sha);
    let played = Played::new(sealed, &doc, &[], &read, look).expect("the bundle plays");
    let mut draw = Draw::new(store);
    let (scene, _) = draw
        .evaluated(&played, &played.shown(), [320, 240])
        .expect("the scene evaluates: its heightmap plate is not refused");
    let mesh = scene
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .find(|s| s.id == "ground")
        .and_then(|s| s.mesh.clone())
        .expect("the plate draws a mesh");
    let step = (RANGE[1] - RANGE[0]) / 65535.0;
    let mut met = 0;
    for p in &mesh.positions {
        let (x, y) = (
            p[0] + (COLS - 1) as f64 / 2.0,
            p[2] + (ROWS - 1) as f64 / 2.0,
        );
        let (col, row) = (x.round() as usize, y.round() as usize);
        if (x - col as f64).abs() > 1e-6
            || (y - row as f64).abs() > 1e-6
            || col >= COLS
            || row >= ROWS
        {
            continue;
        }
        let want = RANGE[0] + f64::from(sample(col, row)) * step;
        assert!(
            (p[1] - want).abs() < 1e-3,
            "sample ({col}, {row}) stands at {want} m, drawn at {} m",
            p[1]
        );
        met += 1;
    }
    assert!(
        met >= COLS * ROWS,
        "every sample is drawn: {met} of {}",
        COLS * ROWS
    );
}

fn played(doc: &Value, store: &Arc<deep_images::Store>) -> Played {
    let set = crate::seal::sealed().expect("the sealed set");
    // fixed: the sealed set a test plays, made once
    let sealed: &'static Sealed = Box::leak(Box::new(set));
    let look = deep_canvas_marks::modules::clean();
    let held = store.clone();
    let read = move |s: &str| held.read(&deep_images::hash_of(s)?).ok();
    Played::new(sealed, doc, &[], &read, look).expect("the document plays")
}

type TagOriginAndOverlay = (Option<[f64; 2]>, Arc<Vec<u8>>);

fn tag_drawn(doc: &Value, times: &[i64]) -> Vec<TagOriginAndOverlay> {
    let store = Arc::new(deep_images::Store::memory());
    let mut played = played(doc, &store);
    let mut draw = Draw::new(store);
    times
        .iter()
        .map(|&t| {
            played.frame(t);
            let size = [WIDE as u32, HIGH as u32];
            let Frame::Scene(scene, _, _, over) = draw.frame(&played, size, &Maps::new(), None)
            else {
                panic!("a 3D frame");
            };
            let tag = scene.overlays.iter().find(|o| o.id == "tag");
            (tag.and_then(|o| o.origin), over)
        })
        .collect()
}

fn on_a_writer_layer(mut doc: Value) -> Value {
    doc["layers"] = json!({"main": {"writer": "agent:a", "title": "Main", "order": "a0"}});
    for item in doc["items"].as_object_mut().expect("items").values_mut() {
        item["layer"] = json!("main");
    }
    doc
}

#[test]
fn a_view_draws_a_stored_block_from_the_one_mesh_its_page_holds() {
    let store = Arc::new(deep_images::Store::memory());
    store.hold(BLOCK.to_vec());
    let camera = |at: [f64; 3]| json!({"kind": "camera@1", "params": {"position": at, "target": [0, 0, 0], "fov": 40}});
    let view =
        |of: &str| json!({"kind": "overlay.view@1", "params": {"camera": of, "size": [0.5, 0.5]}});
    let mut doc = json!({"format": 1, "profile": "scene", "title": "A block in two views",
        "description": "One stored block, seen from the front and from the side.",
        "size": [WIDE, HIGH], "camera": "front", "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}}, "items": {
            "front": camera([0.0, 2.0, 8.0]), "side": camera([8.0, 2.0, 0.0]),
            "block": {"kind": "mesh.asset@1", "params": {"sha256": sha256_hex(BLOCK), "node": 0}},
            "from_the_front": view("front"), "from_the_side": view("side")}});
    let named = doc["items"].as_object_mut().expect("items");
    for (place, (id, item)) in named.iter_mut().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{place}"));
    }
    let played = played(&on_a_writer_layer(doc), &store);
    let mut draw = Draw::new(store);
    let size = [WIDE as u32, HIGH as u32];
    let Frame::Scene(page, ..) = draw.frame(&played, size, &Maps::new(), None) else {
        panic!("a 3D frame");
    };
    let block = |scene: &Scene| {
        let mut solids = scene.layers.iter().flat_map(|layer| &layer.solids);
        solids
            .find(|s| s.id == "block")
            .and_then(|s| s.mesh.clone())
    };
    let held = block(&page).expect("the page draws the block");
    assert_eq!(draw.laid.len(), 2);
    for view in &draw.laid {
        let drawn = block(&view.scene).expect("the view draws the block");
        let same = Arc::ptr_eq(&drawn, &held);
        assert!(same, "view {} holds a copy of its own", view.at.id);
    }
}

fn alpha(over: &[u8], x: f64, y: f64) -> u8 {
    over[(y as usize * WIDE + x as usize) * 4 + 3]
}

#[test]
fn an_overlay_frame_follows_its_anchors_projection_and_never_draws_where_its_frame_stands() {
    let mut doc = on_a_writer_layer(serde_json::from_str(OVERLAY_FRAME).expect("the fixture"));
    doc["channels"] = json!({"slide": {"type": "f32", "target": "items/box/at/pos/0", "keys": {
        "a": {"t": "0s", "value": -0.5}, "b": {"t": "1s", "value": 0.5}}}});
    let drawn = tag_drawn(&doc, &[0, FLICKS]);
    for (origin, over) in &drawn {
        let [x, y] = origin.expect("the box's corner is in view");
        let seen = [
            alpha(over, x + 2.0, y + 2.0),
            alpha(over, x + 52.0, y + 36.0),
            alpha(over, 4.0, 4.0),
        ];
        assert_eq!(
            seen,
            [255, 0, 0],
            "the 48 x 32 px tag stands at {origin:?}, and nothing at its frame's own place"
        );
    }
    assert_ne!(drawn[0].0, drawn[1].0, "the anchor moves");
}

#[test]
fn an_overlay_frame_whose_anchor_is_behind_the_camera_draws_nothing() {
    let mut doc = on_a_writer_layer(serde_json::from_str(OVERLAY_FRAME).expect("the fixture"));
    doc["items"]["cam"]["params"]["position"] = json!([0.5, 1, -2]);
    doc["items"]["cam"]["params"]["target"] = json!([0.5, 1, -10]);
    let drawn = tag_drawn(&doc, &[0]);
    let (origin, over) = &drawn[0];
    let opaque = over.as_chunks::<4>().0.iter().filter(|p| p[3] > 0).count();
    assert_eq!((*origin, opaque), (None, 0));
}

#[test]
fn an_image_marks_clear_pixels_reach_the_renderer_clear_and_not_as_its_white_stand_in() {
    let store = Arc::new(deep_images::Store::memory());
    store.hold(CLEAR_RIGHT_HALF.to_vec());
    let sha = sha256_hex(CLEAR_RIGHT_HALF);
    let item = |order: &str, kind: &str, params: Value| json!({"id": order, "order": order, "kind": kind, "params": params});
    let mut picture = item(
        "a1",
        "mark.image@1",
        json!({"asset": sha, "alt": "Left half blue, right half clear", "size": [64, 64]}),
    );
    picture["at"] = json!({"pos": [0, 0, 0]});
    let doc = json!({
        "format": 1, "profile": "scene", "size": [160, 120], "camera": "a0",
        "transport": {"span": "1s"}, "requires": {"modules": {"scene3d": "^1"}},
        "assets": {"picture": {"sha256": sha, "license": {"id": "CC0-1.0",
            "terms": "Public domain dedication.", "shareable": true, "credit": "deepbuild tests"}}},
        "items": {
            "a0": item("a0", "camera@1", json!({"projection": "perspective", "position": [0, 0, 4],
                "target": [0, 0, 0], "fov": 40})),
            "a1": picture,
        }
    });
    let mut played = played(&doc, &store);
    played.frame(0);
    let mut draw = Draw::new(store);
    let Frame::Scene(scene, _, _, _) = draw.frame(&played, [160, 120], &Maps::new(), None) else {
        panic!("a 3D frame");
    };
    let texels = scene.texels.get(&sha).unwrap_or_else(|| {
        panic!("the picture has no texels, so the renderer draws its opaque white stand-in")
    });
    let at = |x: usize, y: usize| texels.data[(y * 4 + x) * 4..][..4].to_vec();
    assert_eq!(
        (texels.size, at(0, 1)[3], at(3, 1)[3]),
        ([4, 4], 255, 0),
        "the left half is opaque and the right half clear"
    );
}

#[test]
fn an_overlay_frames_soft_edge_keeps_its_color_where_nothing_lies_under_it() {
    let doc = on_a_writer_layer(serde_json::from_str(OVERLAY_FRAME).expect("the fixture"));
    let drawn = tag_drawn(&doc, &[0]);
    let (origin, over) = &drawn[0];
    let [x, y] = origin.expect("the box's corner is in view");
    let rgba = |x: f64, y: f64| over[(y as usize * WIDE + x as usize) * 4..][..4].to_vec();
    let (inside, edge) = (rgba(x + 2.0, y + 2.0), rgba(x + 24.0, y + 32.0));
    let near = (0..3).all(|c| inside[c].abs_diff(edge[c]) <= 4);
    assert!(
        near && (32..255).contains(&edge[3]),
        "the tag's partly covered lower edge keeps its color: inside {inside:?}, edge {edge:?}"
    );
}

#[test]
fn a_sheet_a_logic_program_lowers_is_drawn_where_the_program_put_it() {
    let sha = sha256_hex(FOUR_POINTS_5_CM_LOWER_A_STEP);
    let mut doc = on_a_writer_layer(json!({
        "format": 1, "id": "sheet", "profile": "scene", "title": "A sheet",
        "description": "A logic program lowers a sheet.",
        "size": [320, 240], "camera": "cam", "seed": 1, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1", "logic": "^1"}},
        "items": {
            "cam": {"kind": "camera@1", "params": {"projection": "perspective", "position": [0.5, 1, 6], "target": [0.5, 1, 0], "fov": 45}},
            "weaver": {"kind": "logic@1", "params": {"program": sha, "step_rate": 60, "writes": {"points": {"type": "vec3", "count": 4}}}},
            "sheet": {"kind": "plate@1", "params": {"grid": [1, 1], "size": [1, 1], "two_sided": true, "paint": {"fill": {"role": "ink"}}}},
            "drape": {"kind": "mesh.logic@1", "params": {"skin": {"logic": "weaver", "positions": "points", "item": "sheet"}}},
        },
    }));
    for (id, item) in doc["items"].as_object_mut().expect("items") {
        for field in ["id", "name", "order"] {
            item[field] = json!(id);
        }
    }
    let store = Arc::new(deep_images::Store::memory());
    store.hold(FOUR_POINTS_5_CM_LOWER_A_STEP.to_vec());
    let mut played = played(&doc, &store);
    let mut draw = Draw::new(store);
    let heights = [0, FLICKS / 2].map(|t| {
        played.frame(t);
        let size = [WIDE as u32, HIGH as u32];
        let Frame::Scene(scene, ..) = draw.frame(&played, size, &Maps::new(), None) else {
            panic!("a 3D frame");
        };
        let mut solids = scene.layers.iter().flat_map(|l| &l.solids);
        let sheet = solids
            .find(|s| s.id == "sheet")
            .expect("the sheet is drawn");
        let points = &sheet.mesh.as_ref().expect("the sheet's mesh").positions;
        let highest = points.iter().map(|p| p[1] + sheet.model[1][3]);
        (highest.fold(f64::MIN, f64::max) * 100.0).round() / 100.0
    });
    assert_eq!(heights, [1.95, 0.45]);
}

#[test]
fn a_shot_draws_in_the_look_it_names_and_so_does_its_screen() {
    let chalk = deep_canvas_marks::look::shipped("chalk").expect("the chalk look ships");
    let bytes = chalk.to_string().into_bytes();
    let sha = sha256_hex(&bytes);
    let store = Arc::new(deep_images::Store::memory());
    let item = |id: &str, order: &str, kind: &str, params: Value| json!({"id": id, "name": id, "order": order, "kind": kind, "params": params});
    let note = json!({"kind": "rect@1", "order": "a0", "params": {"box": [0, 0, 400, 400], "paint": {"fill": {"role": "ink"}}}});
    let doc = on_a_writer_layer(json!({
        "format": 1, "id": "shot-looks", "profile": "scene", "title": "A shot in a look of its own",
        "description": "A fixture.", "size": [160, 120], "camera": "cam", "transport": {"span": "2s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "assets": {"night": {"sha256": sha}},
        "shots": {
            "one": {"start": "0s", "end": "1s", "camera": "cam"},
            "two": {"start": "1s", "end": "2s", "camera": "cam", "look": "night"},
        },
        "items": {
            "cam": item("cam", "a0", "camera@1", json!({"projection": "perspective", "position": [0, 0, 4], "target": [0, 0, 0], "fov": 40})),
            "board": item("board", "a1", "mark.box@1", json!({"size": [2, 1.4, 0.2], "paint": {"fill": {"role": "ground"}}})),
            "page": item("page", "a2", "inset@1", json!({"face": "board#front", "size": [1.6, 1], "px_per_unit": 250, "content": {"note": note}})),
        },
    }));
    let read = move |of: &str| (of == sha).then(|| bytes.clone());
    let mut played = played(&doc, &store);
    let mut draw = Draw::new(store);
    draw.shots = crate::worn::of_shots(&doc, &read).expect("the shot's look reads");
    let mut inks = |t: i64| {
        played.frame(t);
        let Frame::Scene(scene, look, ..) = draw.frame(&played, [160, 120], &Maps::new(), None)
        else {
            panic!("the canvas is blank");
        };
        let page = &scene.texels[&scene.pictures[0].key];
        let [w, h] = page.size.map(|n| n as usize);
        let middle = page.data[4 * (h / 2 * w + w / 2)..][..3].to_vec();
        (look.roles["ink"].to_vec(), middle)
    };
    let (day, night) = (inks(0), inks(FLICKS));
    let faces: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    let roles = |def: &Value| {
        let light = deep_canvas_marks::look::light_roles(def, &faces).expect("the roles read");
        light["ink"].to_vec()
    };
    let clean = deep_canvas_marks::look::shipped("clean").expect("the clean look ships");
    assert_eq!(day, (roles(&clean), roles(&clean)));
    assert_eq!(night, (roles(&chalk), roles(&chalk)));
    assert_ne!(day, night);
}

#[test]
fn a_screen_with_see_through_ink_draws_that_ink_over_the_ground() {
    let store = Arc::new(deep_images::Store::memory());
    let item = |id: &str, order: &str, kind: &str, params: Value| json!({"id": id, "name": id, "order": order, "kind": kind, "params": params});
    let note = json!({"kind": "rect@1", "order": "a0", "params": {"box": [0, 0, 400, 400], "paint": {"fill": {"role": "ink_secondary"}}}});
    let doc = on_a_writer_layer(json!({
        "format": 1, "id": "screen-6313", "profile": "scene", "title": "A screen with see-through ink",
        "description": "A #6313 fixture.", "size": [160, 120], "camera": "cam", "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "items": {
            "cam": item("cam", "a0", "camera@1", json!({"projection": "perspective", "position": [0, 0, 4], "target": [0, 0, 0], "fov": 40})),
            "board": item("board", "a1", "mark.box@1", json!({"size": [2, 1.4, 0.2], "paint": {"fill": {"role": "ground"}}})),
            "page": item("page", "a2", "inset@1", json!({"face": "board#front", "size": [1.6, 1], "px_per_unit": 250, "content": {"note": note}})),
        },
    }));
    let played = played(&doc, &store);
    let frame = Draw::new(store).frame(&played, [160, 120], &Maps::new(), None);
    let Frame::Scene(scene, ..) = frame else {
        panic!("the canvas is blank");
    };
    let page = scene.pictures.iter().find(|p| p.id == "page");
    let page = &scene.texels[&page.expect("the page's picture").key];
    let [w, h] = page.size.map(|n| n as usize);
    let middle = 4 * (h / 2 * w + w / 2);
    assert_eq!(
        page.data[middle..middle + 3],
        played.look.palette("light")["ink_secondary"]
    );
}

#[test]
fn a_flat_page_in_the_dark_theme_draws_its_pale_ink_on_its_dark_ground() {
    let store = Arc::new(deep_images::Store::memory());
    let card = json!({"id": "card", "name": "Card", "order": "a1", "kind": "rect@1",
        "params": {"box": [40, 40, 80, 40], "paint": {"fill": {"role": "ink"}}}});
    let doc = on_a_writer_layer(json!({
        "format": 1, "id": "night-page", "profile": "board", "title": "A page in the dark",
        "description": "A fixture.", "size": [160, 120], "look": {"theme": "dark"},
        "requires": {"modules": {"marks2d": "^1"}}, "items": {"card": card},
    }));
    let mut played = played(&doc, &store);
    played.frame(0);
    let frame = Draw::new(store).frame(&played, [160, 120], &Maps::new(), None);
    let Frame::Pixels(rgba) = frame else {
        panic!("a flat page is drawn as pixels");
    };
    let clean = deep_canvas_marks::modules::clean();
    let at = |x: usize, y: usize| rgba[(y * 160 + x) * 4..][..3].to_vec();
    assert_eq!(
        [at(80, 60), at(10, 10)],
        ["ink", "ground"].map(|role| clean.dark[role].to_vec())
    );
}

#[test]
fn a_flat_page_shows_what_its_choice_writes_and_what_its_switch_writes_once_pressed() {
    let store = Arc::new(deep_images::Store::memory());
    let camera = json!({"projection": "orthographic", "target": [120, 60, 0], "view_width": 160});
    let aside = json!({"op": "set", "path": "items/card/params/box", "value": [100, 40, 40, 40]});
    let doc = on_a_writer_layer(json!({
        "format": 1, "id": "chosen-page", "profile": "board", "title": "A page with a choice",
        "description": "A fixture.", "size": [160, 120], "camera": "cam",
        "requires": {"modules": {"marks2d": "^1", "input": "^1"}},
        "variants": {"side": {"default": "right", "options": [
            {"name": "left", "patch": []}, {"name": "right", "patch": [aside]}]}},
        "controls": {"near": {"kind": "toggle", "class": "document", "label": "Near",
            "role": "switch", "default": false, "binds": ["items/cam/params/view_width"],
            "range": [160, 80]}},
        "items": {
            "cam": {"id": "cam", "name": "Cam", "order": "a0", "kind": "camera@1",
                "params": camera},
            "card": {"id": "card", "name": "Card", "order": "a1", "kind": "rect@1",
                "params": {"box": [0, 40, 40, 40], "paint": {"fill": {"role": "ink"}}}}},
    }));
    let mut played = played(&doc, &store);
    let mut draw = Draw::new(store);
    let mut inked = |played: &Played| {
        let Frame::Pixels(rgba) = draw.frame(played, [160, 120], &Maps::new(), None) else {
            panic!("a flat page is drawn as pixels");
        };
        [[80, 60], [50, 30]].map(|[x, y]: [usize; 2]| rgba[(y * 160 + x) * 4] < 128)
    };
    played.frame(0);
    assert_eq!(inked(&played), [true, false], "before the press");
    let sealed = played.sealed;
    let pressed = played.enter(sealed, "near", json!(true), &|_| None);
    pressed.expect("the page takes the press");
    assert_eq!(inked(&played), [true, true], "after the press");
}

fn turned_view(doc: &Value) -> deep_canvas::camera::Pose {
    use deep_canvas::scope::{Planted, Scope};
    let rect = [0.0, 0.0, WIDE as f64, HIGH as f64];
    let mut view =
        Scope::new(doc, rect, [rect[2], rect[3]], Planted::default()).expect("the camera reads");
    view.read_view(doc, "0.5,1,0,40,25,5")
        .expect("six numbers read as a 3D view");
    view.pose()
}

fn camera_drawn(doc: &Value, t: i64, viewed: &deep_canvas::camera::Pose) -> [[f64; 3]; 2] {
    let store = Arc::new(deep_images::Store::memory());
    let mut played = played(doc, &store);
    played.frame(t);
    let size = [WIDE as u32, HIGH as u32];
    let Frame::Scene(scene, ..) = Draw::new(store).frame(&played, size, &Maps::new(), Some(viewed))
    else {
        panic!("a 3D frame");
    };
    [scene.camera.eye, scene.camera.target]
}

fn near(a: [[f64; 3]; 2], b: [[f64; 3]; 2]) -> bool {
    a.iter()
        .flatten()
        .zip(b.iter().flatten())
        .all(|(a, b)| (a - b).abs() < 1e-9)
}

#[test]
fn a_viewers_pose_is_what_draws_over_channels_a_driver_a_clip_and_a_lens_on_the_camera() {
    let plain = on_a_writer_layer(serde_json::from_str(OVERLAY_FRAME).expect("the fixture"));
    let pose = turned_view(&plain);
    let mut moved = plain.clone();
    let field = |i: usize| {
        format!(
            "items/cam/params/{}/{}",
            ["position", "target"][i / 3],
            i % 3
        )
    };
    let channel = |i: usize| {
        let from = if i == 2 { 6.0 } else { 0.0 };
        json!({"type": "f32", "target": field(i), "keys": {
            "a": {"t": "0s", "value": from}, "b": {"t": "1s", "value": from + 0.5}}})
    };
    moved["channels"] = (0..5).map(|i| (format!("c{i}"), channel(i))).collect();
    moved["drivers"] = json!({"d": {"target": field(5), "expr": "t * 0.1", "vars": {"t": "time"}}});
    let mut clipped = plain.clone();
    let mut slotted = channel(0);
    slotted["target"] = json!("slot:view/params/position/0");
    clipped["clips"] = json!({"swing": {"span": "1s", "channels": {"x": slotted},
        "slots": {"view": {"type": "camera@1", "required": true}}}});
    clipped["placements"] =
        json!({"p": {"clip": "swing", "slots": {"view": "cam"}, "start": "0s"}});
    let mut lensed = plain.clone();
    lensed["items"]["cam"]["params"]["lens"] = json!({"focal_length": 35});
    if let Some(params) = lensed["items"]["cam"]["params"].as_object_mut() {
        params.remove("fov");
    }
    for (name, doc) in [
        ("plain", plain),
        ("moved", moved),
        ("clipped", clipped),
        ("lensed", lensed),
    ] {
        let drawn = camera_drawn(&doc, FLICKS / 2, &pose);
        assert!(
            near(drawn, [pose.position, pose.target]),
            "{name}: drew {drawn:?} for {pose:?}"
        );
    }
}
