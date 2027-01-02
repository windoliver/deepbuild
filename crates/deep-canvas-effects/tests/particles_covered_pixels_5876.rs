use deep_canvas::cost::{estimate, Coefficients};
use deep_canvas::registry::{BuildSet, Registry};
use serde_json::{json, Value};

use deep_canvas_effects::module::SPARKS;

fn puffs(count: u64, size: Value, resolution: &str) -> Value {
    json!({
        "format": 1, "profile": "scene", "size": [1920, 1080], "camera": "cam",
        "requires": {"modules": {"scene3d": "^1", "effects": "^1"}},
        "items": {
            "cam": {"kind": "camera@1", "params": {"projection": "orthographic",
                "target": [0, 0, 0], "orbit": {"azimuth": 0, "elevation": 0, "distance": 20},
                "view_width": 8}},
            "anchor": {"kind": "mark.box@1", "params": {"size": [0.01, 0.01, 0.01]}},
            "puffs": {"kind": "particles@1", "params": {"count": count,
                "emit": {"anchor": "anchor", "shape": "point", "rate": 80, "span": 0.1},
                "life": [100, 100], "size": size, "opacity": 0.1, "draw": "puff",
                "resolution": resolution, "seed": 5876}}
        }
    })
}

fn particles_pass_ns(doc: &Value) -> f64 {
    let sealed = Registry::new(BuildSet::Full)
        .with(deep_canvas_motion::module::module())
        .with(deep_canvas_scene3d::module::module())
        .with(deep_canvas_effects::module::module())
        .seal()
        .expect("scene3d and effects seal");
    let mut terms: serde_json::Map<String, Value> = sealed
        .modules
        .iter()
        .flat_map(|m| &m.shapes.passes)
        .map(|pass| (pass.name.clone(), json!({})))
        .collect();
    terms.insert(SPARKS.into(), json!({"ns_per_covered_px": 1.0}));
    let file = json!({"build": {"profile": "release"}, "terms": terms});
    let coefficients = Coefficients::read(&file.to_string()).expect("a release file reads");
    let e = estimate(doc, &sealed, &coefficients);
    let pass = e.passes.iter().find(|p| p.id == SPARKS);
    pass.expect("the particles pass is charged").gpu_ns
}

#[test]
fn the_particles_pass_is_charged_each_sprite_s_covered_pixels_clipped_to_the_frame() {
    assert_eq!(
        particles_pass_ns(&puffs(1, json!(100), "full")),
        100.0 * 100.0
    );
    assert_eq!(
        particles_pass_ns(&puffs(8, json!(100), "full")),
        8.0 * 100.0 * 100.0
    );
    assert_eq!(
        particles_pass_ns(&puffs(8, json!(2400), "full")),
        8.0 * 1920.0 * 1080.0
    );
}

#[test]
fn a_half_resolution_puff_covers_a_quarter_of_its_full_resolution_pixels() {
    assert_eq!(
        particles_pass_ns(&puffs(4, json!(100), "half")),
        4.0 * 50.0 * 50.0
    );
}

#[test]
fn a_sprite_that_changes_size_over_its_life_is_charged_its_largest_size() {
    let grows = json!([{"at": 0, "value": 10}, {"at": 1, "value": 30}]);
    let shrinks = json!([{"at": 0, "value": 30}, {"at": 1, "value": 10}]);
    for keys in [grows, shrinks] {
        assert_eq!(
            particles_pass_ns(&puffs(2, keys, "full")),
            2.0 * 30.0 * 30.0
        );
    }
}
