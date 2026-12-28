use deep_canvas_scene3d::light;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate, Labels, Scene};
use deep_scene3d_render::shadow::{self, CascadeSettings, Caster};
use serde_json::json;

const SHINING: [(&str, [f64; 3]); 6] = [
    ("down", [0.0, -1.0, 0.0]),
    ("up", [0.0, 1.0, 0.0]),
    ("plus-x", [1.0, 0.0, 0.0]),
    ("minus-x", [-1.0, 0.0, 0.0]),
    ("plus-z", [0.0, 0.0, 1.0]),
    ("minus-z", [0.0, 0.0, -1.0]),
];

fn block_on_a_plate_seen_in_perspective() -> Scene {
    let doc = json!({
        "format": 1, "profile": "scene", "title": "A block on a plate", "size": [320, 180], "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0", "layer": "main",
                    "params": {"projection": "perspective", "position": [6, 5, 8], "target": [0, 0.5, 0], "fov": 45}},
            "ground": {"id": "ground", "kind": "mark.box@1", "name": "Ground", "order": "a1", "layer": "main",
                       "params": {"size": [8, 0.1, 8], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, -0.05, 0]}},
            "block": {"id": "block", "kind": "mark.box@1", "name": "Block", "order": "a2", "layer": "main",
                      "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, 0.5, 0]}}
        }
    });
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}}))
        .unwrap_or_else(|e| panic!("BLOCKED: the look does not read: {e}"));
    evaluate(&doc, 0, &look, &mut Labels::new())
        .unwrap_or_else(|r| panic!("BLOCKED: the fixture does not evaluate: {} at {}", r.code, r.path))
}

fn non_finite_entries(what: &str, m: &[f64]) -> Option<String> {
    let bad: Vec<String> = m.iter().enumerate().filter(|(_, v)| !v.is_finite()).map(|(i, v)| format!("[{i}] = {v}")).collect();
    (!bad.is_empty()).then(|| format!("{what} holds {}", bad.join(", ")))
}

fn perpendicular_pair(d: [f64; 3]) -> [[f64; 3]; 2] {
    if d[1] != 0.0 {
        [[1.0, 0.0, 0.0], [0.0, 0.0, 1.0]]
    } else if d[0] != 0.0 {
        [[0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]
    } else {
        [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]]
    }
}

#[test]
fn shadow_lights_shining_straight_down_and_along_each_world_axis_each_fit_a_finite_matrix() {
    let scene = block_on_a_plate_seen_in_perspective();
    let mut casters: Vec<Caster> = Vec::new();
    shadow::caster_corners(&scene, false, &mut casters);
    assert!(!casters.is_empty(), "BLOCKED: the fixture's block and plate cast no shadow");
    let mut problems = Vec::new();
    for (name, shine) in SHINING {
        let toward = shine.map(|c| -c);
        let sun = format!("sun-shining-{name}");
        match shadow::light_clip(&scene, toward, 0.0) {
            None => problems.push(format!("{sun}: its light clip fits no matrix over a scene with solids")),
            Some(clip) => problems.extend(non_finite_entries(&format!("{sun}: its light clip"), &clip)),
        }
        let fitted = shadow::cascades(&scene, &casters, toward, &CascadeSettings::default(), shadow::SIZE, None, true);
        if fitted.is_empty() {
            problems.push(format!("{sun}: it fits no cascade"));
        }
        for (i, c) in fitted.iter().enumerate() {
            problems.extend(non_finite_entries(&format!("{sun}: cascade {i}'s clip"), &c.clip));
            problems.extend(non_finite_entries(&format!("{sun}: cascade {i}'s center, radius and depth"), &[c.center[0], c.center[1], c.center[2], c.radius, c.depth]));
        }
        let spot = format!("spot-shining-{name}");
        let pos = [-4.0 * shine[0], 0.5 - 4.0 * shine[1], -4.0 * shine[2]];
        let params = json!({"shadow": true, "power": 800, "outer": 40, "range": 12});
        let Some(lamp) = light::light(&spot, "light.spot@1", &params, pos, shine, perpendicular_pair(shine), 1.0) else {
            panic!("BLOCKED: light::light makes no spot {spot}");
        };
        let map = shadow::local_map(&lamp);
        problems.extend(non_finite_entries(&format!("{spot}: its local map's axes"), &map.axes.concat()));
        for (layer, clip) in &map.faces {
            problems.extend(non_finite_entries(&format!("{spot}: its local map face {layer}'s clip"), clip));
        }
    }
    assert!(problems.is_empty(), "#1997.027a3102: lights shining straight down and along each world axis fit non-finite matrices:\n{}", problems.join("\n"));
}
