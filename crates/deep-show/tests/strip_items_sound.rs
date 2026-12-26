mod common;

use serde_json::{json, Value};

const FLICKS: i64 = 705_600_000;
const RATE: usize = 48_000;

fn bell(asset: &str) -> Value {
    json!({"format": 1, "profile": "figure", "title": "A bell", "description": "A strip item that rings on each press.",
        "size": [320, 180], "camera": "cam", "requires": {"modules": {"input": "^1", "media": "^1"}},
        "transport": {"frame_rate": [60, 1], "span": "2s", "sample_rate": RATE},
        "controls": {"ring": {"kind": "press", "class": "document", "label": "Ring", "role": "button", "keys": {"Space": 1}}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0", "params": {"projection": "orthographic", "target": [160, 90, 0], "view_width": 320}},
            "chime": {"id": "chime", "kind": "media.strip@1", "name": "Chime", "order": "a1",
                "params": {"track": 0, "src": {"asset": asset}, "start": 0, "in": 0, "out": FLICKS / 2, "start_on": {"control": "ring"}}},
        },
        "assets": {"tone": {"sha256": asset, "license": {"id": "CC0-1.0", "shareable": true, "credit": "A tone for deep-show's tests."}}}})
}

fn peak(wav: &[u8]) -> f32 {
    let data = wav
        .windows(4)
        .position(|w| w == b"data")
        .expect("a data chunk");
    wav[data + 8..]
        .as_chunks::<4>()
        .0
        .iter()
        .map(|b| f32::from_le_bytes(*b).abs())
        .fold(0.0, f32::max)
}

#[test]
fn a_strip_item_started_on_a_press_is_silent_before_it_and_sounds_from_it() {
    let root = common::root("strip-items");
    let evidence = root.join("evidence");
    let asset = common::put(&evidence, &common::tone(0.5).0);
    let press =
        json!({"t": FLICKS, "seq": 0, "control": "ring", "value": 1, "writer": "you", "player": 1});
    let scenario = json!({
        "evidence": evidence, "sessions": {}, "processes": [{"pid": 1, "ppid": 0, "start": 0}],
        "panels": {}, "docs": {},
        "calls": [{"call": "media_mix", "doc": bell(&asset), "track": [press],
            "segments": [{"from": 0, "to": FLICKS, "write": true}, {"from": FLICKS, "to": FLICKS + FLICKS / 2, "write": true}]}],
    });
    let answer = common::run(&scenario);
    let segments = answer["replies"][0]["mix"]["segments"].clone();
    let heard: Vec<f32> = (0..2)
        .map(|k| {
            let sha = segments[k]["wav"]
                .as_str()
                .unwrap_or_else(|| panic!("segment {k} is written: {answer}"));
            peak(&common::kept(&evidence, sha))
        })
        .collect();
    let _ = std::fs::remove_dir_all(&root);
    assert!(
        heard[0] < 1e-6,
        "the second before the press is silent, its peak {}",
        heard[0]
    );
    assert!(
        heard[1] > 0.1,
        "the strip item rings from the press, its peak {}",
        heard[1]
    );
}
