use std::sync::Arc;

use deep_canvas::gauge;
use deep_canvas_scene3d::lod::Lod;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate, Labels, Scene};
use deep_scene3d_render::proxy::made;
use serde_json::json;

const CALLS: u64 = 100;
const MOST_KEPT: u64 = 64;

fn one_ball_under_a_proxy_band() -> Scene {
    let look = Look3::read(&json!({"roles": {"block": "#808080", "ground": "#ffffff"}}))
        .expect("the look reads");
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [320, 240],
        "camera": "cam", "budget": {"class": "work_product"},
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 10], "fov": 40}},
            "ball": {"id": "ball", "kind": "ball@1", "layer": "main", "name": "B", "order": "a1",
                "params": {"radius": 1, "segments": 16, "paint": {"fill": {"role": "block"}}},
                "lod": {"bands": [{"below_px": 1000, "show": "proxy", "params": {"ratio": 0.5}}]}},
        }
    });
    evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene evaluates")
}

fn proxy_store_entries() -> Option<u64> {
    gauge::all()
        .into_iter()
        .find(|g| g.name == "PROXIES")
        .map(|g| g.read().0)
}

#[test]
fn ac5_a_hundred_proxies_of_a_hundred_hashes_leave_at_most_64_in_the_store() {
    let mut scene = one_ball_under_a_proxy_band();
    let ball = scene.layers[0]
        .solids
        .iter()
        .position(|s| s.id == "ball")
        .expect("the ball");
    let lod: Lod = (**scene.layers[0].solids[ball].lod.as_ref().expect("a level of detail")).clone();
    let (mesh, _) = lod.proxy_source.clone().expect("a proxy source");
    for k in 0..CALLS {
        let hash = 0x2142_0000_0000_0000 ^ k;
        scene.layers[0].solids[ball].lod = Some(Arc::new(Lod {
            proxy_source: Some((mesh.clone(), hash)),
            proxy_mesh: None,
            ..lod.clone()
        }));
        made(&mut scene);
        assert!(
            scene.layers[0].solids[ball]
                .lod
                .as_ref()
                .is_some_and(|l| l.proxy_mesh.is_some()),
            "call {k} (hash {hash:#018x}) made no proxy"
        );
    }
    let entries = proxy_store_entries()
        .expect("a gauge named PROXIES counts the proxy store (#1431), and it was never used");
    assert!(
        (1..=MOST_KEPT).contains(&entries),
        "after {CALLS} proxies of {CALLS} different hashes the proxy store holds {entries} entries, not between 1 and {MOST_KEPT}"
    );
}
