use deep_canvas::document::{check_in, CheckResult, Issue};
use deep_canvas::registry::{BuildSet, Registry, Sealed};
use serde_json::{json, Value};

const CRITERION: &str = "#1997.027a3102";

fn scene_modules_sealed() -> Sealed {
    [
        deep_canvas_marks::modules::text(),
        deep_canvas_marks::modules::look(),
        deep_canvas_motion::module::module(),
        deep_canvas_scene3d::module::module(),
    ]
    .into_iter()
    .fold(Registry::new(BuildSet::Full), Registry::with)
    .seal()
    .unwrap_or_else(|e| panic!("{CRITERION}: the scene modules seal: {e:?}"))
}

fn sun_scaled_at_one_and_a_quarter_seconds(middle: [f64; 3]) -> Value {
    json!({
        "format": 1, "id": "doc-1997", "profile": "scene", "title": "A sun that flattens",
        "description": "A box under a shadow-casting sun whose scale along its own Z is keyed through one value at 1.25s.",
        "size": [320, 240], "camera": "cam",
        "transport": {"span": "2.5s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "Camera", "order": "a0",
                    "params": {"projection": "perspective", "target": [0, 0, 0],
                               "orbit": {"azimuth": 30, "elevation": 30, "distance": 10}, "fov": 40}},
            "crate": {"id": "crate", "kind": "mark.box@1", "layer": "main", "name": "Crate", "order": "a1",
                      "params": {"size": 1, "paint": {"fill": {"role": "accent"}}}},
            "sun": {"id": "sun", "kind": "light.sun@1", "layer": "main", "name": "Sun", "order": "a2",
                    "params": {"illuminance": 10000, "shadow": true},
                    "at": {"rot": [-40, 30, 0]}}
        },
        "channels": {
            "flatten": {"target": "items/sun/at/scale", "type": "vec3", "keys": {
                "k0": {"t": "0s", "value": [1, 1, 1], "interp": "linear"},
                "k1": {"t": "1.25s", "value": middle, "interp": "linear"},
                "k2": {"t": "2.5s", "value": [1, 1, 1], "interp": "linear"}
            }}
        }
    })
}

fn errors(result: &CheckResult) -> Vec<&Issue> {
    result
        .issues
        .iter()
        .filter(|issue| issue.severity == "error")
        .collect()
}

fn listed(issues: &[&Issue]) -> String {
    issues
        .iter()
        .map(|issue| issue.to_json().to_string())
        .collect::<Vec<_>>()
        .join("\n  ")
}

fn names_the_sun(issue: &Issue) -> bool {
    issue.ids.iter().any(|id| id == "sun") || issue.path.starts_with("items/sun")
}

fn names_one_and_a_quarter_seconds(issue: &Issue) -> bool {
    let text = issue.to_json().to_string().to_lowercase();
    ["1.25s", "1.25 s", "882000000", "1250ms", "1250 ms", "t = 1.25", "t=1.25", "frame 75"]
        .iter()
        .any(|form| text.contains(form))
}

#[test]
fn a_shadow_casting_sun_whose_direction_has_zero_length_at_one_t_is_refused_at_check_naming_the_sun_and_the_time() {
    let sealed = scene_modules_sealed();
    let result = check_in(&sun_scaled_at_one_and_a_quarter_seconds([1.0, 1.0, 0.0]), &sealed);
    let errors = errors(&result);
    assert!(
        !result.ok,
        "{CRITERION}: a shadow-casting sun scaled to zero along its own Z at 1.25s, so its direction has zero length there, checked ok; errors:\n  {}",
        listed(&errors)
    );
    assert!(
        errors
            .iter()
            .any(|issue| names_the_sun(issue) && names_one_and_a_quarter_seconds(issue)),
        "{CRITERION}: no error names the light `sun` and the time 1.25s; errors:\n  {}",
        listed(&errors)
    );
}

#[test]
fn the_same_sun_kept_at_half_scale_at_that_t_checks_clean() {
    let sealed = scene_modules_sealed();
    let result = check_in(&sun_scaled_at_one_and_a_quarter_seconds([0.5, 0.5, 0.5]), &sealed);
    let errors = errors(&result);
    assert!(
        result.ok && errors.is_empty(),
        "{CRITERION}: the clean twin, the sun at half scale at 1.25s, is refused; errors:\n  {}",
        listed(&errors)
    );
}
