use std::time::{Duration, Instant};

use base64::Engine;
use serde_json::{json, Map, Value};

const PROGRAM: &str = r#"(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 1024))
  (global (export "writes_at") i32 (i32.const 2048))
  (global $steps (mut i32) (i32.const 0))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (global.set $steps (i32.add (global.get $steps) (i32.const 1)))
    (i32.store (i32.const 2048) (global.get $steps))))"#;

pub fn piece(copy: u32) -> Value {
    let bytes = wat::parse_str(PROGRAM).expect("the program assembles");
    let sha = deep_canvas_sandbox::rewrite::hash(&bytes);
    let mut assets = Map::new();
    assets.insert(sha.clone(), json!(base64::engine::general_purpose::STANDARD.encode(&bytes)));
    json!({"seed": copy, "items": {"pace": {"kind": "logic@1", "params": {"program": sha, "step_rate": 120, "reads": [],
           "writes": {"steps": {"type": "i32"}}}}}, "assets": assets})
}

pub fn play(piece: &Value, copy: u32, steps: u64) -> Duration {
    let assets = piece["assets"].clone();
    let stored = move |sha: &str| {
        let b64 = assets.get(sha)?.as_str()?;
        base64::engine::general_purpose::STANDARD.decode(b64).ok()
    };
    let call = json!({"seed": copy, "span": {"steps": steps}});
    let at = Instant::now();
    let reply = deep_logic::play::play(piece, &stored, &call, deep_logic::play::Plants::default(), &mut |_, _| None);
    let took = at.elapsed();
    if let Err(e) = reply {
        panic!("the replica's play runs: {e}");
    }
    took
}
