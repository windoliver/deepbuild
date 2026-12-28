use deep_canvas::document::check_in;
use deep_canvas::registry::{BuildSet, Registry, Sealed};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate, Labels};
use serde_json::{json, Value};

const SECOND: i64 = 705_600_000;

fn core_sealed_with_motion_and_scene3d() -> Sealed {
    [
        deep_canvas_marks::modules::text(),
        deep_canvas_marks::modules::look(),
        deep_canvas_marks::modules::marks2d(),
        deep_canvas_motion::module::module(),
        deep_canvas_scene3d::module::module(),
    ]
    .into_iter()
    .fold(Registry::new(BuildSet::Full), Registry::with)
    .seal()
    .unwrap_or_else(|e| panic!("BLOCKED: the core with motion and scene3d does not seal: {}: {}", e.code, e.what))
}

fn shadowed_light_whose_scale_z_reaches(kind: &str, id: &str, at_one_second: f64) -> Value {
    let params = match kind {
        "light.sun@1" => json!({"shadow": true, "illuminance": 10000}),
        _ => json!({"shadow": true, "power": 800, "outer": 40}),
    };
    json!({
        "format": 1, "id": "shadowed-light", "profile": "scene", "title": "A shadowed light", "size": [320, 180], "camera": "cam",
        "description": "A block on a ground plate under one shadow-casting light whose z scale a channel keys.",
        "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
        "transport": {"span": "2s"},
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0", "layer": "main",
                    "params": {"projection": "perspective", "position": [6, 5, 8], "target": [0, 0.5, 0], "fov": 45}},
            "ground": {"id": "ground", "kind": "mark.box@1", "name": "Ground", "order": "a1", "layer": "main",
                       "params": {"size": [8, 0.1, 8], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, -0.05, 0]}},
            "block": {"id": "block", "kind": "mark.box@1", "name": "Block", "order": "a2", "layer": "main",
                      "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, 0.5, 0]}},
            id: {"id": id, "kind": kind, "name": "Light", "order": "a3", "layer": "main", "params": params,
                 "at": {"pos": [0, 4, 0], "rot": [-60, 30, 0], "scale": [1, 1, 1]}}
        },
        "channels": {"squash": {"target": format!("items/{id}/at/scale/2"), "type": "f32", "keys": {
            "k0": {"t": "0s", "value": 1, "interp": "linear"},
            "k1": {"t": "1s", "value": at_one_second, "interp": "linear"},
            "k2": {"t": "2s", "value": 1, "interp": "linear"}
        }}}
    })
}

fn light_direction_length_at(doc: &Value, id: &str, t: i64) -> f64 {
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}}))
        .unwrap_or_else(|e| panic!("BLOCKED: the look does not read: {e}"));
    let scene = evaluate(doc, t, &look, &mut Labels::new())
        .unwrap_or_else(|r| panic!("BLOCKED: the fixture does not evaluate at t = {t}: {} at {}", r.code, r.path));
    let light = scene.lights.iter().find(|l| l.id == id)
        .unwrap_or_else(|| panic!("BLOCKED: the fixture's scene at t = {t} holds no light {id}"));
    light.dir.iter().map(|c| c * c).sum::<f64>().sqrt()
}

fn errors_at_check(doc: &Value, sealed: &Sealed) -> Vec<Value> {
    check_in(doc, sealed).issues.iter().filter(|i| i.severity == "error").map(|i| i.to_json()).collect()
}

fn names_the_light(issue: &Value, id: &str) -> bool {
    let in_ids = issue["ids"].as_array().is_some_and(|ids| ids.iter().any(|v| v == id));
    let path = issue["path"].as_str().unwrap_or_default();
    in_ids || path == format!("items/{id}") || path.starts_with(&format!("items/{id}/"))
}

fn says_as_a_whole_word(text: &str, word: &str) -> bool {
    text.match_indices(word).any(|(at, _)| {
        let before = text[..at].chars().next_back();
        let after = text[at + word.len()..].chars().next();
        !before.is_some_and(|c| c.is_ascii_digit() || c == '.') && !after.is_some_and(|c| c.is_ascii_alphanumeric())
    })
}

fn names_one_second(issue: &Value) -> bool {
    let text = issue.to_string();
    ["705600000", "1s", "1 s", "1.0s", "1.0 s", "1 second"].iter().any(|w| says_as_a_whole_word(&text, w))
}

#[test]
fn a_shadow_casting_light_whose_direction_has_zero_length_at_one_second_is_refused_at_check_naming_the_light_and_the_time() {
    let sealed = core_sealed_with_motion_and_scene3d();
    let mut problems = Vec::new();
    for (kind, id) in [("light.spot@1", "lamp"), ("light.sun@1", "key")] {
        let squashed = shadowed_light_whose_scale_z_reaches(kind, id, 0.0);
        let (at_zero, at_one) = (light_direction_length_at(&squashed, id, 0), light_direction_length_at(&squashed, id, SECOND));
        assert!(at_zero > 0.5 && at_one == 0.0, "BLOCKED: the fixture's {kind} {id} has direction length {at_zero} at 0 s and {at_one} at 1 s, not unit and exactly 0");
        let clean = shadowed_light_whose_scale_z_reaches(kind, id, 0.5);
        let clean_errors = errors_at_check(&clean, &sealed);
        if !clean_errors.is_empty() {
            problems.push(format!("{kind} {id} whose z scale only halves at 1 s is refused at check: {clean_errors:?}"));
        }
        let raised = errors_at_check(&squashed, &sealed);
        if !raised.iter().any(|i| names_the_light(i, id) && names_one_second(i)) {
            problems.push(format!("{kind} {id}, whose direction has zero length at 1 s (705600000 flicks), is not refused at check by an error naming {id} and 1 s; the check's errors: {raised:?}"));
        }
    }
    assert!(problems.is_empty(), "#1997.027a3102:\n{}", problems.join("\n"));
}
