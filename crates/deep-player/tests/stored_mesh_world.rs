#![cfg(feature = "game2d")]

use deep_canvas::{canon::sha256_hex, registry::Sealed};
use deep_player::play::{Played, FLICKS};
use serde_json::json;

#[test]
fn a_world_shaped_by_a_stored_mesh_steps_as_its_scene_shows_it() {
    let sealed: &'static Sealed = Box::leak(Box::new(
        deep_player::seal::sealed().expect("the sealed set"),
    ));
    let mesh = include_bytes!("../../../packages/jobs/game/fixtures/block.glb").to_vec();
    let sha = sha256_hex(&mesh);
    let read = |s: &str| (s == sha).then(|| mesh.clone());
    let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    let clean = deep_canvas_marks::look::shipped("clean").expect("the clean look");
    let look = deep_canvas_marks::look::resolve(&clean, &bundled).expect("it resolves");
    let doc = json!({"format": 1, "profile": "board", "seed": 1616, "title": "Block",
        "description": "A block that collides as its stored mesh falls onto a slab.",
        "size": [64, 36], "transport": {"span": "1s", "frame_rate": [60, 1]},
        "items": {"dot": {"id": "dot", "kind": "rect@1", "name": "Dot", "order": "a1", "at": {"pos": [0, 0, 0]},
            "params": {"box": [0, 0, 4, 4], "radius": 0, "paint": {"fill": {"role": "ink"}}}}},
        "worlds": {"drop": {"kind": "physics.world@1", "dimensions": 3, "step_rate": 60,
            "backend": {"name": "rapier3d", "version": "=0.36.1"},
            "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 8, "particles": 0},
            "contact_materials": {"m": {"restitution": 0, "density": 1000}},
            "shapes": {"block": {"kind": "convex", "from": {"asset": sha}},
                       "slab": {"kind": "box", "half": [5, 0.5, 5]}},
            "bodies": {"floor": {"kind": "static", "shapes": [{"shape": "slab", "contact_material": "m"}],
                                 "pose": {"pos": [0, -0.5, 0]}},
                       "block": {"kind": "dynamic", "shapes": [{"shape": "block", "contact_material": "m"}],
                                 "pose": {"pos": [0, 2, 0]}}},
            "outputs": {"block": {"from": "block", "read": "position", "to": "items/dot/at/pos"}}}}});
    let mut played = Played::new(sealed, &doc, &[], &read, look).expect("plays");
    played.frame(FLICKS / 2);
    let probe = played.probe();
    let height = probe["values"]["items/dot/at/pos"][1].as_f64();
    assert!(
        height.is_some_and(|y| (0.7..0.8).contains(&y)),
        "half a second in, the block has fallen from 2 m to {height:?}"
    );
    assert!(
        probe["step_hash"]["drop"].is_string(),
        "its world has a step hash: {:?}",
        probe["step_hash"]
    );
}
