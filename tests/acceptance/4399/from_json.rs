use deep_canvas_media::reverb::{Reverb, Spec, State};
use serde_json::{json, Value};

fn written_state() -> Value {
    Reverb::new(Spec { decay: 0.2, size: 0.1, damping: 0.5, mix: 0.5 }, 8_000).state.to_json()
}

fn restore_with(group: &str, field: &str, value: Value) -> Option<State> {
    let mut v = written_state();
    match field {
        "store" => v[group][0]["store"] = value,
        _ => v[group][0]["buf"][1] = value,
    }
    State::from_json(&v)
}

#[test]
fn a_finite_state_written_by_to_json_is_restored() {
    assert!(State::from_json(&written_state()).is_some());
}

#[test]
fn a_large_but_finite_f32_sample_is_still_restored() {
    assert!(restore_with("combs", "buf", json!(3.0e38)).is_some());
}

#[test]
fn a_comb_sample_beyond_f32_range_is_rejected() {
    assert!(restore_with("combs", "buf", json!(1e300)).is_none());
    assert!(restore_with("combs", "buf", json!(-1e300)).is_none());
}

#[test]
fn a_comb_store_beyond_f32_range_is_rejected() {
    assert!(restore_with("combs", "store", json!(1e300)).is_none());
    assert!(restore_with("combs", "store", json!(-1e300)).is_none());
}

#[test]
fn an_allpass_sample_beyond_f32_range_is_rejected() {
    assert!(restore_with("allpasses", "buf", json!(1e300)).is_none());
    assert!(restore_with("allpasses", "buf", json!(-1e300)).is_none());
}

#[test]
fn an_allpass_store_beyond_f32_range_is_rejected() {
    assert!(restore_with("allpasses", "store", json!(1e300)).is_none());
    assert!(restore_with("allpasses", "store", json!(-1e300)).is_none());
}

#[test]
fn a_sample_or_store_that_json_writes_as_null_for_nan_or_infinity_is_rejected() {
    assert!(restore_with("combs", "buf", json!(f64::NAN)).is_none());
    assert!(restore_with("combs", "store", json!(f64::INFINITY)).is_none());
}
