use std::io::Read;

use deep_canvas::registry::{BuildSet, Registry};
use deep_physics_rapier::runner::Run;
use serde_json::{json, Value};

fn main() {
    let mut text = String::new();
    std::io::stdin()
        .read_to_string(&mut text)
        .expect("a scene on stdin");
    let mut scene: Value = serde_json::from_str(&text).expect("a scene");
    drop(text);
    let steps = std::env::args().nth(2).and_then(|s| s.parse::<u64>().ok());
    match std::env::args().nth(1).as_deref() {
        Some("play") => {
            let physics = deep_canvas_physics::module::module(&deep_physics_rapier::build());
            let sealed = Registry::new(BuildSet::Full)
                .with(physics)
                .seal()
                .expect("the physics module seals");
            let host = deep_play::worlds::Host::default();
            if let Err(issue) = deep_play::worlds::inline(&sealed, &mut scene, &[], &host) {
                panic!("play refuses the scene: {}", issue.to_json());
            }
            let arrays = scene["arrays"].as_object().map_or(0, |a| a.len());
            println!("{}", json!({"ok": true, "arrays": arrays}));
        }
        Some("none") => {
            let world = scene["worlds"]
                .as_object()
                .and_then(|w| w.keys().next().cloned())
                .expect("a world");
            let call = json!({"call": "bake", "scene": scene, "world": world, "steps": steps.expect("steps"),
                              "frame_rate": [60, 1], "track": [], "read": []});
            let reply = Run::new(None).expect("the runner").answer(&call);
            let reply = reply.unwrap_or(Value::Null);
            assert_eq!(reply["ok"], json!(true), "the bake answers");
            println!(
                "{}",
                json!({"ok": true, "steps": reply["step_hashes"].as_array().map_or(0, Vec::len)})
            );
        }
        _ => panic!("play_bake <play | none STEPS> < scene.json"),
    }
}
