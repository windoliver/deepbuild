use super::{scene_of, ONE_PANEL};
use crate::scene_view::{evaluated, load, lock, maps, Ask, SceneView, Told, FLICKS};
use deep_canvas_scene3d::scene::Labels;
use deep_gpu::device::{Backend, Gpu};
use serde_json::{json, Value};

const SECOND: i64 = FLICKS as i64;

fn drawn(name: &str, doc: &Value, asked: &[(i64, bool)]) -> Vec<Told> {
    let dir = std::env::temp_dir().join(format!("deep-app-still-{name}-{}", std::process::id()));
    let sha = "b".repeat(64);
    std::fs::create_dir_all(dir.join(&sha[..2])).expect("a folder");
    let kept = dir.join(&sha[..2]).join(&sha[2..]);
    std::fs::write(kept, doc.to_string()).expect("the document is kept");
    let _alone = lock(&ONE_PANEL);
    let _panel = crate::show::CanvasPanel::new(dir.clone());
    let gpu = Gpu::open(Backend::Noop).expect("the noop lane opens a device");
    let mut view = SceneView::on(dir.clone(), Some(gpu));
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
