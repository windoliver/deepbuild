use deep_canvas_scene3d::light::{light, Light};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate, Labels, Scene};
use deep_scene3d_render::shadow::{
    caster_corners, cascades, light_clip, local_map, CascadeSettings, SIZE,
};
use serde_json::json;

const CRITERION: &str = "#1997.027a3102";

const AXIS_DIRECTIONS: [(&str, [f64; 3]); 6] = [
    ("straight-down", [0.0, -1.0, 0.0]),
    ("straight-up", [0.0, 1.0, 0.0]),
    ("along-plus-x", [1.0, 0.0, 0.0]),
    ("along-minus-x", [-1.0, 0.0, 0.0]),
    ("along-plus-z", [0.0, 0.0, 1.0]),
    ("along-minus-z", [0.0, 0.0, -1.0]),
];

fn box_under_a_perspective_camera() -> Scene {
    let doc = json!({
        "format": 1, "id": "doc-1997", "profile": "scene", "title": "Axis lights",
        "description": "A lifted box under a perspective camera, for the shadow fits of lights along the world axes.",
        "size": [320, 240], "camera": "cam",
        "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                    "params": {"projection": "perspective", "target": [0, 0, 0],
                               "orbit": {"azimuth": 30, "elevation": 30, "distance": 10}, "fov": 40}},
            "crate": {"id": "crate", "kind": "mark.box@1", "name": "Crate", "order": "a1",
                      "params": {"size": 1, "paint": {"fill": {"role": "accent"}}},
                      "at": {"pos": [0, 1, 0]}}
        }
    });
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}}))
        .expect("the look reads");
    evaluate(&doc, 0, &look, &mut Labels::new())
        .unwrap_or_else(|r| panic!("{CRITERION}: the fixture is refused: {} at {}", r.code, r.path))
}

fn non_finite_entries(clip: &[f64; 16]) -> Vec<(usize, f64)> {
    clip.iter()
        .copied()
        .enumerate()
        .filter(|(_, v)| !v.is_finite())
        .collect()
}

fn shadowed_spot_shining(id: &str, dir: [f64; 3]) -> Light {
    let across = if dir[1] == 0.0 { [0.0, 1.0, 0.0] } else { [1.0, 0.0, 0.0] };
    let up = [
        dir[1] * across[2] - dir[2] * across[1],
        dir[2] * across[0] - dir[0] * across[2],
        dir[0] * across[1] - dir[1] * across[0],
    ];
    let pos = [-4.0 * dir[0], 1.0 - 4.0 * dir[1], -4.0 * dir[2]];
    light(
        id,
        "light.spot@1",
        &json!({"power": 800, "range": 20, "outer": 30, "shadow": true}),
        pos,
        dir,
        [across, up],
        1.0,
    )
    .unwrap_or_else(|| panic!("{CRITERION}: the spot `{id}` is read"))
}

#[test]
fn suns_shining_straight_down_and_along_each_world_axis_each_fit_a_finite_shadow_matrix() {
    let scene = box_under_a_perspective_camera();
    let mut casters = Vec::new();
    caster_corners(&scene, false, &mut casters);
    assert!(!casters.is_empty(), "{CRITERION}: the fixture's box casts");
    let mut failures = Vec::new();
    for (name, dir) in AXIS_DIRECTIONS {
        let id = format!("sun-{name}");
        let toward = [-dir[0], -dir[1], -dir[2]];
        match light_clip(&scene, toward, 0.0) {
            None => failures.push(format!("`{id}`: light_clip fitted no matrix")),
            Some(clip) => {
                let bad = non_finite_entries(&clip);
                if !bad.is_empty() {
                    failures.push(format!("`{id}`: light_clip has non-finite entries {bad:?}"));
                }
            }
        }
        let fitted = cascades(
            &scene,
            &casters,
            toward,
            &CascadeSettings::default(),
            SIZE,
            None,
            true,
        );
        if fitted.is_empty() {
            failures.push(format!("`{id}`: cascades fitted none"));
        }
        for (k, cascade) in fitted.iter().enumerate() {
            let bad = non_finite_entries(&cascade.clip);
            if !bad.is_empty() {
                failures.push(format!("`{id}`: cascade {k} has non-finite entries {bad:?}"));
            }
        }
    }
    assert!(
        failures.is_empty(),
        "{CRITERION}: a shadow fit is not finite for:\n  {}",
        failures.join("\n  ")
    );
}

#[test]
fn spots_shining_straight_down_and_along_each_world_axis_each_fit_a_finite_shadow_matrix() {
    let mut failures = Vec::new();
    for (name, dir) in AXIS_DIRECTIONS {
        let id = format!("spot-{name}");
        let map = local_map(&shadowed_spot_shining(&id, dir));
        if map.faces.is_empty() {
            failures.push(format!("`{id}`: local_map fitted no face"));
        }
        for (layer, clip) in &map.faces {
            let bad = non_finite_entries(clip);
            if !bad.is_empty() {
                failures.push(format!("`{id}`: face {layer} has non-finite entries {bad:?}"));
            }
        }
    }
    assert!(
        failures.is_empty(),
        "{CRITERION}: a shadow fit is not finite for:\n  {}",
        failures.join("\n  ")
    );
}
