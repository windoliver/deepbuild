use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate, Labels, Scene, Solid};
use deep_scene3d_render::proxy::made;
use serde_json::json;

fn ball(ratio: f64, id: &str, order: &str, x: f64) -> serde_json::Value {
    json!({"id": id, "kind": "ball@1", "layer": "main", "name": id, "order": order,
        "params": {"radius": 1, "segments": 32, "paint": {"fill": {"role": "block"}}},
        "at": {"pos": [x, 0, 0]},
        "lod": {"bands": [{"below_px": 1000, "show": "proxy", "params": {"ratio": ratio}}]}})
}

fn two_equal_balls_with_ratios_half_and_quarter() -> Scene {
    let look = Look3::read(&json!({"roles": {"block": "#808080", "ground": "#ffffff"}}))
        .expect("the look reads");
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [320, 240],
        "camera": "cam", "budget": {"class": "work_product"},
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 10], "fov": 40}},
            "half": ball(0.5, "half", "b0", -2.0),
            "quarter": ball(0.25, "quarter", "b1", 2.0),
        }
    });
    evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene evaluates")
}

fn solid<'a>(scene: &'a Scene, id: &str) -> &'a Solid {
    scene
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .find(|s| s.id == id)
        .unwrap_or_else(|| panic!("the solid {id}"))
}

#[test]
fn ac2_one_mesh_and_hash_proxied_at_two_ratios_gives_two_level_hashes() {
    let mut scene = two_equal_balls_with_ratios_half_and_quarter();
    let source_hash = |id: &str| {
        solid(&scene, id)
            .lod
            .as_ref()
            .and_then(|l| l.proxy_source.as_ref())
            .map(|(_, h)| *h)
            .unwrap_or_else(|| panic!("{id} has a proxy source"))
    };
    let (half_source, quarter_source) = (source_hash("half"), source_hash("quarter"));
    assert_eq!(
        half_source, quarter_source,
        "the two balls' meshes hash {half_source:#018x} and {quarter_source:#018x}, not one hash"
    );
    made(&mut scene);
    let level = |id: &str| {
        solid(&scene, id)
            .lod
            .as_ref()
            .and_then(|l| l.proxy_mesh.clone())
            .unwrap_or_else(|| panic!("{id}'s proxy was made"))
    };
    let (half, quarter) = (level("half"), level("quarter"));
    assert!(
        half.mesh.triangles() > quarter.mesh.triangles(),
        "ratio 0.5 keeps {} triangles and ratio 0.25 keeps {}",
        half.mesh.triangles(),
        quarter.mesh.triangles()
    );
    assert_ne!(
        half.hash, quarter.hash,
        "the ratio 0.5 level's hash {:#018x} equals the ratio 0.25 level's hash {:#018x} for the one source hash {half_source:#018x}",
        half.hash, quarter.hash
    );
}
