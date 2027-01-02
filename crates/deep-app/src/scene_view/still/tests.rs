use super::{scene_of, ONE_PANEL};
use crate::scene_view::{evaluated, load, lock, maps, Ask, SceneView, Told, FLICKS};
use deep_canvas_scene3d::scene::Labels;
use deep_gpu::device::{Backend, Gpu};
use serde_json::{json, Value};
use std::path::PathBuf;

const SECOND: i64 = FLICKS as i64;

fn drawn(name: &str, doc: &Value, asked: &[(i64, bool)]) -> Vec<Told> {
    drawn_on(name, doc, asked, |evidence| {
        let gpu = Gpu::open(Backend::Noop).expect("the noop lane opens a device");
        SceneView::on(evidence, Some(gpu))
    })
}

fn drawn_on(
    name: &str,
    doc: &Value,
    asked: &[(i64, bool)],
    view: impl FnOnce(PathBuf) -> SceneView,
) -> Vec<Told> {
    let dir = std::env::temp_dir().join(format!("deep-app-still-{name}-{}", std::process::id()));
    let sha = "b".repeat(64);
    std::fs::create_dir_all(dir.join(&sha[..2])).expect("a folder");
    let kept = dir.join(&sha[..2]).join(&sha[2..]);
    std::fs::write(kept, doc.to_string()).expect("the document is kept");
    let _alone = lock(&ONE_PANEL);
    let _panel = crate::show::CanvasPanel::new(dir.clone());
    let mut view = view(dir.clone());
    view.show(&scene_of(&sha, None));
    let told = (1..).zip(asked).map(|(frame, (t, still))| {
        let ask = Ask::Frame {
            t: *t,
            room: [64, 64],
            offsets: Default::default(),
            still: *still,
        };
        view.asks.send(ask).expect("the render thread runs");
        let start = std::time::Instant::now();
        while lock(&view.told).answered < frame {
            assert!(start.elapsed().as_secs() < 60, "the frame is answered");
            std::thread::yield_now();
        }
        let told = lock(&view.told).clone();
        assert_eq!(told.reason, None, "the scene is drawn");
        assert_eq!(told.asked_t, Some(*t), "a slot was free for the frame");
        told
    });
    let told = told.collect();
    let _ = std::fs::remove_dir_all(&dir);
    told
}

fn scene(more: Value) -> Value {
    let item = |id: &str, kind: &str, params: Value| {
        json!({"id": id, "kind": kind, "layer": "main", "name": id, "order": "a0",
            "params": params})
    };
    let mut doc = json!({"format": 1, "size": [64, 64], "camera": "cam", "seed": 3,
        "transport": {"span": "4s"},
        "items": {
            "cam": item("cam", "camera@1", json!({"projection": "perspective", "fov": 40,
                "target": [0, 0, 0], "orbit": {"azimuth": 0, "elevation": 0, "distance": 9}})),
            "box": item("box", "mark.box@1", json!({"size": [1, 1, 1]})),
        },
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "requires": {"modules": {"scene3d": "^1", "motion": "^1", "input": "^1"}}});
    for (field, value) in more.as_object().into_iter().flatten() {
        doc[field] = value.clone();
    }
    doc
}

fn aim(told: &Told) -> f64 {
    let camera = told.camera.as_ref().expect("the frame's camera");
    (camera.target[0] * 1000.0).round() / 1000.0
}

#[test]
fn a_scene_rests_where_its_motion_ends_under_reduced_motion() {
    let panned = scene(json!({
        "channels": {"pan": {"target": "items/cam/params/target/0", "type": "f32", "keys": {
            "a": {"t": "0s", "value": 0, "interp": "linear"},
            "b": {"t": "2s", "value": 3, "interp": "linear"}}}},
    }));
    let asked = [(SECOND / 2, false), (SECOND / 2, true)];
    let [moving, still] = &drawn("rests", &panned, &asked)[..] else {
        panic!("two frames");
    };
    assert_eq!(aim(moving), 0.75);
    assert!(moving.valid_until.is_some(), "it moves on");
    assert_eq!(aim(still), 3.0, "it stands where the pan ends");
    assert_eq!((still.t, still.valid_until), (Some(4 * SECOND - 1), None));
}

#[test]
fn a_films_camera_move_cuts_at_its_middle_under_reduced_motion() {
    let film = scene(
        json!({"profile": "film", "shots": {"in": {"camera": "cam", "start": "0s",
        "end": "2s", "move": "push", "target": [0, 0, 0],
        "orbit": {"azimuth": 0, "elevation": 0, "distance": 5}}}}),
    );
    let away = |still, seconds: [f64; 3]| {
        let asked = seconds.map(|s| ((s * SECOND as f64) as i64, still));
        let told = drawn("cuts", &film, &asked);
        let away = told.iter().map(|told| {
            let camera = told.camera.as_ref().expect("the frame's camera");
            (camera.eye[2] * 1000.0).round() / 1000.0
        });
        away.collect::<Vec<_>>()
    };
    let moves = away(false, [0.0, 0.5, 2.0]);
    let [start, moving, end] = moves[..] else {
        panic!("three frames");
    };
    assert!(end < moving && moving < start, "{start} {moving} {end}");
    assert_eq!(away(true, [0.5, 1.5, 2.0]), [start, end, end]);
}

#[test]
fn a_looks_own_motion_stops_under_reduced_motion() {
    let clean = include_str!("../../../../deep-canvas-marks/looks/clean.json");
    let mut look: Value = serde_json::from_str(clean).expect("the clean look");
    look["motifs"] = json!({"lift": {"motion": "drift", "amount": 1, "hz": 1, "desync": false}});
    let film = scene(json!({"profile": "film", "look": {"asset": "clean@1"},
        "assets": {"clean": {"sha256": "c".repeat(64), "license": "Apache-2.0"}},
        "collections": {"all": {"members": ["box"]}}, "motif_slots": {"lift": "all"}}));
    let read = |_: &str| Some(look.to_string().into_bytes());
    let held = load(film, None, &read).unwrap_or_else(|why| panic!("{why:?}"));
    let across = |still| {
        let (at, none) = ((SECOND / 4, still), Default::default());
        let (mut labels, mut maps) = (Labels::new(), maps::Stored(&read));
        let frame = evaluated(&held, at, [64, 64], &none, &mut labels, &read, &mut maps);
        let (staged, ..) = frame.unwrap_or_else(|why| panic!("{why:?}"));
        (staged.scene.layers[0].solids[0].model[0][3] * 1000.0).round() / 1000.0
    };
    assert_eq!([across(false), across(true)], [1.0, 0.0]);
}

#[test]
fn a_shot_films_through_a_lens_keyed_from_the_default_its_form_leaves_out() {
    let filmed = scene(json!({
        "shots": {"one": {"start": "0s", "end": "4s", "camera": "cam", "keyed": true}},
        "channels": {"zoom": {"target": "items/cam/params/fov", "type": "f32", "keys": {
            "a": {"t": "0s", "value": 20}, "b": {"t": "4s", "value": 20}}}},
    }));
    let mut left_out = filmed.clone();
    let params = left_out["items"]["cam"]["params"].as_object_mut();
    params.expect("the camera's fields").remove("fov");
    let [left_out, written] = [("lens-left-out", left_out), ("lens-written", filmed)]
        .map(|(name, film)| drawn(name, &film, &[(SECOND, false)]).remove(0))
        .map(|told| told.camera.expect("the frame's camera").scale);
    let hundredths = |scale: f64| (scale * 100.0).round() / 100.0;
    assert_eq!([left_out, written].map(hundredths), [181.48, 181.48]);
}

#[test]
fn a_switch_moves_a_card_whose_place_its_form_leaves_out_on_a_flat_page() {
    let pictured = |name: &str, at: Option<Value>, on: bool| {
        let mut card = json!({"id": "card", "kind": "rect@1", "layer": "main", "name": "card",
            "order": "a0", "params": {"box": [4, 4, 16, 16], "paint": {"fill": {"role": "ink"}}}});
        if let Some(at) = at {
            card["at"] = at;
        }
        let page = json!({"format": 1, "profile": "board", "size": [64, 64],
            "items": {"card": card},
            "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "controls": {"aside": {"kind": "toggle", "class": "document", "label": "Aside",
                "role": "switch", "default": on, "binds": ["items/card/at/pos/0"],
                "range": [0, 30]}}});
        let flat = |evidence| SceneView::new(evidence, true);
        let told = drawn_on(name, &page, &[(0, false)], flat).remove(0);
        let items = told.items.expect("the page's picture");
        items.image.as_bytes(0).expect("its pixels").to_vec()
    };
    let left_out = pictured("place-left-out", None, true);
    let written = pictured("place-written", Some(json!({"pos": [0, 0, 0]})), true);
    let off = pictured("place-off", None, false);
    assert!(
        left_out == written,
        "the switch leaves the card where it was"
    );
    assert!(left_out != off, "the switch moves nothing");
}
