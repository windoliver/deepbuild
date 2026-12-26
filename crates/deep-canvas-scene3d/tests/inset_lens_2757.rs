use std::collections::BTreeMap;

use deep_canvas::cost::{estimate, Coefficients, Terms};
use deep_canvas::registry::{BuildSet, Registry};
use deep_canvas_scene3d::module::GEOMETRY_PASS;
use serde_json::{json, Value};

fn window_through(lens: Value) -> Value {
    let camera = |lens: &Value| {
        json!({"kind": "camera@1", "params": {"projection": "perspective",
            "position": [0, 1, 5], "target": [0, 1, 0], "fov": 96, "lens": lens}})
    };
    json!({
        "format": 1, "profile": "scene", "size": [1920, 1080], "safe": 0, "camera": "main",
        "items": {
            "main": camera(&json!({})), "side": camera(&lens),
            "block": {"kind": "mark.box@1", "params": {"size": [1, 1, 1]}},
            "window": {"kind": "overlay.view@1", "params": {"camera": "side", "size": [0.5, 0.5]}}
        }
    })
}

fn pixels_charged(doc: &Value) -> f64 {
    let sealed = Registry::new(BuildSet::Full)
        .with(deep_canvas_motion::module::module())
        .with(deep_canvas_scene3d::module::module())
        .seal()
        .expect("scene3d seals");
    let passes = sealed.modules.iter().flat_map(|m| &m.shapes.passes);
    let mut terms: BTreeMap<String, Terms> = passes
        .map(|pass| (pass.name.clone(), Terms::default()))
        .collect();
    terms.insert(GEOMETRY_PASS.into(), Terms::declared(1.0, 0.0, 0.0));
    let coefficients = Coefficients {
        terms,
        ..Coefficients::default()
    };
    let costs = estimate(doc, &sealed, &coefficients).items;
    let window = costs.iter().find(|item| item.id == "window");
    window.expect("the window has a cost").gpu_ns
}

#[test]
fn a_window_through_a_mapped_lens_is_charged_the_flat_view_it_draws() {
    let frame = 960.0 * 540.0;
    assert_eq!(pixels_charged(&window_through(json!({}))), frame);
    let mapped = json!({"mapping": "stereographic"});
    let times = pixels_charged(&window_through(mapped)) / frame;
    assert!(
        (times - 1.83).abs() < 0.01,
        "charged {times:.2} times its own pixels"
    );
}
