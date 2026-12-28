use deep_canvas_media::reverb::{Reverb, Spec, State};
use serde_json::{json, Value};

fn word(bytes: &[u8], at: usize) -> u32 {
    u32::from_le_bytes(bytes[at..at + 4].try_into().unwrap())
}

fn store_and_sample_offsets(bytes: &[u8]) -> Vec<(usize, usize)> {
    let lines = word(bytes, 0) as usize + word(bytes, 4) as usize;
    let mut at = 8;
    let mut out = Vec::new();
    for _ in 0..lines {
        let len = word(bytes, at) as usize;
        out.push((at + 8, at + 12 + 4 * (len / 2)));
        at += 12 + 4 * len;
    }
    assert_eq!(at, bytes.len());
    out
}

fn played_state() -> Value {
    let mut reverb = Reverb::new(
        Spec {
            decay: 0.2,
            size: 0.3,
            damping: 0.5,
            mix: 0.5,
        },
        8_000,
    );
    let mut signal: Vec<f32> = (0..2 * 4_000)
        .map(|i| ((i * 7_919) % 1_000) as f32 / 1_000.0 - 0.5)
        .collect();
    reverb.process(&mut signal);
    reverb.state.to_json()
}

fn with_value_at(json: &Value, at: usize, x: f32) -> Value {
    let mut bytes = deep_canvas::base64::decode(json.as_str().unwrap()).unwrap();
    bytes[at..at + 4].copy_from_slice(&x.to_le_bytes());
    json!(deep_canvas::base64::encode(&bytes))
}

#[test]
fn ac3_98bc36ff_reverb_state_from_json_returns_none_for_a_nan_or_infinite_buf_sample_or_store() {
    let json = played_state();
    assert!(State::from_json(&json).is_some());
    let bytes = deep_canvas::base64::decode(json.as_str().unwrap()).unwrap();
    let offsets = store_and_sample_offsets(&bytes);
    assert_eq!(offsets.len(), 24);
    for (line, (store, sample)) in offsets.into_iter().enumerate() {
        for x in [f32::NAN, f32::INFINITY, f32::NEG_INFINITY] {
            assert!(
                State::from_json(&with_value_at(&json, store, x)).is_none(),
                "line {line}: store {x} was restored"
            );
            assert!(
                State::from_json(&with_value_at(&json, sample, x)).is_none(),
                "line {line}: buf sample {x} was restored"
            );
        }
    }
}
