#![cfg(target_os = "macos")]

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use deep_app::show::{CanvasPanel, Presented};
use deep_canvas::scope::{Event, Planted, Scope};
use deep_shell::ui::{
    bounds, point, px, size, App, Dispatcher, Paint, WindowBounds, WindowId, WindowOptions,
};
use serde_json::{json, Map, Value};

const RECT: [f64; 4] = [0.0, 0.0, 320.0, 240.0];

fn seen_by_a_camera_that_travels_along_x() -> Value {
    let travel = |field: &str| {
        json!({"target": format!("items/cam/params/{field}/0"), "type": "f32", "keys": {
            "k0": {"t": "0s", "value": 0, "interp": "linear"},
            "k1": {"t": "600s", "value": 600, "interp": "linear"}}})
    };
    json!({"size": [320, 240], "camera": "cam",
        "channels": {"position": travel("position"), "target": travel("target")},
        "items": {"cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "cam", "order": "a0",
            "params": {"position": [0, 2, 6], "target": [0, 0, 0], "fov": 40, "user": {"turn": 0.25}}}},
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "requires": {"modules": {"scene3d": "^1", "motion": "^1"}}})
}

fn turned_by_a_drag(doc: &Value) -> Scope {
    let mut scope = Scope::new(doc, RECT, [1600.0, 900.0], Planted::default()).expect("a camera");
    let press = Event::Down {
        pos: [160.0, 100.0],
        toggle: false,
        alt: false,
    };
    scope.input(doc, 0, 1, &press);
    scope.input(doc, 0, 2, &Event::Move([60.0, 130.0]));
    scope.input(doc, 0, 3, &Event::Up([60.0, 130.0]));
    scope
}

fn plus_markers(scope: &Scope) -> Vec<[f64; 2]> {
    let plus = scope.markers().into_iter().filter(|m| m.plus());
    sorted(plus.map(|m| m.pos).collect())
}

fn sorted(mut places: Vec<[f64; 2]>) -> Vec<[f64; 2]> {
    places.sort_by(|a, b| a[0].total_cmp(&b[0]));
    places
}

fn apart(a: &[[f64; 2]], b: &[[f64; 2]]) -> f64 {
    if a.len() != b.len() {
        return f64::INFINITY;
    }
    let pairs = a.iter().zip(b);
    let far = pairs.map(|(a, b)| (a[0] - b[0]).hypot(a[1] - b[1]));
    far.fold(0.0, f64::max)
}

fn painted_plus_markers(cx: &mut App, id: WindowId) -> Vec<[f64; 2]> {
    let painted = cx.update_window(id, |window, _| {
        let accent = deep_app::chrome::of(window).accent;
        let discs = window.scene().iter().filter(
            |p| matches!(&p.paint, Paint::Quad { background, .. } if *background == accent),
        );
        let places = discs.map(|p| {
            let at = p.bounds.center();
            [f64::from(f32::from(at.x)), f64::from(f32::from(at.y))]
        });
        places.collect::<Vec<_>>()
    });
    sorted(painted.expect("the window is open"))
}

#[test]
fn a_panel_playing_a_moving_camera_shows_the_markers_untouched_and_follows_a_reset_home() {
    let doc = seen_by_a_camera_that_travels_along_x();
    let home = Scope::new(&doc, RECT, [1600.0, 900.0], Planted::default()).expect("a camera");
    let home = plus_markers(&home);
    let turned = turned_by_a_drag(&doc);
    assert!(apart(&plus_markers(&turned), &home) > 5.0);

    let hub = Mutex::new((turned, false));
    let played = doc.clone();
    deep_app::hub::set_local(Some(Arc::new(move |_, params| {
        let at = params["call"]["at"].as_i64().expect("the view's time");
        let mut hub = hub.lock().expect("the hub answers");
        let (scope, resetting) = &mut *hub;
        if std::mem::replace(resetting, true) {
            scope.settle(&played, at);
        } else {
            scope.reset(&played, at, false);
        }
        let mut state = scope.to_json(&played, None, &Map::new());
        state["view"]["playhead"] = Value::Null;
        Ok(json!({ "state": state }))
    })));

    let evidence = std::env::temp_dir().join(format!("deep-app-played-{}", std::process::id()));
    let sha = "a".repeat(64);
    let kept = evidence.join(&sha[..2]);
    std::fs::create_dir_all(&kept).expect("a folder");
    std::fs::write(kept.join(&sha[2..]), doc.to_string()).expect("the document is kept");
    let presented = Presented::from_json(&json!({"doc": "a", "rev": 1, "rect": RECT,
        "layers": [{"layer": "main", "owner": {"writer": "agent-a"}, "band": "agent", "scene": sha}]}));

    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let panel = cx.new(|cx| {
        let mut panel = CanvasPanel::new(evidence.clone());
        panel.present(presented.expect("the revision reads"), cx);
        panel
    });
    let room = bounds(point(px(0.), px(0.)), size(px(320.), px(240.)));
    let options = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(room)),
        ..WindowOptions::default()
    };
    let window = cx.open_window(options, |_, _| panel.clone());
    let id = window.expect("a window").window_id();

    let start = Instant::now();
    let mut markers = Vec::new();
    while apart(&markers, &home) > 0.1 && start.elapsed() < Duration::from_secs(20) {
        assert_eq!(panel.read(cx).refused(), Vec::<Value>::new());
        cx.update_window(id, |window, _| window.refresh());
        cx.draw_window(id).expect("a frame");
        markers = painted_plus_markers(cx, id);
        std::thread::sleep(Duration::from_millis(5));
    }
    let _ = std::fs::remove_dir_all(&evidence);
    assert!(
        apart(&markers, &home) <= 0.1,
        "the panel's +X, +Y and +Z markers stand at {markers:?}, the reset view's at {home:?}"
    );
}
