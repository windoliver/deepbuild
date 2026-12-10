use deep_canvas_media::reverb::{Reverb, Spec, State};
use serde_json::{json, Value};

const CRITERION: &str = "#4399.98bc36ff";

fn played_state() -> State {
    let mut reverb = Reverb::new(
        Spec {
            decay: 0.2,
            size: 0.1,
            damping: 0.5,
            mix: 0.5,
        },
        8_000,
    );
    let mut signal: Vec<f32> = (0..2 * 2_000).map(|i| ((i * 37) % 11) as f32 * 0.05 - 0.25).collect();
    reverb.process(&mut signal);
    reverb.state
}

fn store_and_sample_offsets(bytes: &[u8]) -> (Vec<usize>, Vec<usize>) {
    let word = |at: usize| u32::from_le_bytes(bytes[at..at + 4].try_into().unwrap()) as usize;
    let lines = word(0) + word(4);
    let (mut stores, mut samples, mut at) = (Vec::new(), Vec::new(), 8);
    for _ in 0..lines {
        let len = word(at);
        stores.push(at + 8);
        samples.extend([at + 12, at + 12 + 4 * (len - 1)]);
        at += 12 + 4 * len;
    }
    assert_eq!(at, bytes.len(), "{CRITERION}: the packed state walked to its end");
    (stores, samples)
}

fn with_value(bytes: &[u8], at: usize, x: f32) -> Value {
    let mut bad = bytes.to_vec();
    bad[at..at + 4].copy_from_slice(&x.to_le_bytes());
    json!(deep_canvas::base64::encode(&bad))
}

#[test]
fn ac3_98bc36ff_from_json_returns_none_for_a_nan_or_infinite_store() {
    let state = played_state();
    let bytes = state.to_bytes();
    assert!(State::from_json(&state.to_json()).is_some(), "{CRITERION}: its own finite JSON reads back");
    let (stores, _) = store_and_sample_offsets(&bytes);
    for at in stores {
        for x in [f32::NAN, f32::INFINITY, f32::NEG_INFINITY] {
            assert!(
                State::from_json(&with_value(&bytes, at, x)).is_none(),
                "{CRITERION}: a store of {x} at byte {at} was accepted"
            );
        }
    }
}

#[test]
fn ac3_98bc36ff_from_json_returns_none_for_a_nan_or_infinite_buf_sample() {
    let state = played_state();
    let bytes = state.to_bytes();
    assert!(State::from_json(&state.to_json()).is_some(), "{CRITERION}: its own finite JSON reads back");
    let (_, samples) = store_and_sample_offsets(&bytes);
    for at in samples {
        for x in [f32::NAN, f32::INFINITY, f32::NEG_INFINITY] {
            assert!(
                State::from_json(&with_value(&bytes, at, x)).is_none(),
                "{CRITERION}: a buf sample of {x} at byte {at} was accepted"
            );
        }
    }
}
