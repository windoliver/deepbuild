mod base_reverb;
mod common;

use common::*;
use deep_canvas_media::reverb::State;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

fn speed(runs: usize) -> Value {
    let bed = noise_bed();
    let warm = 30 * 48_000;
    let mut b = base_reverb();
    play(&bed, 0, warm, |x| b.process(x), |_| {});
    let mut n = reverb();
    play(&bed, 0, warm, |x| n.process(x), |_| {});
    let mut base_ms = Vec::new();
    let mut simd_ms = Vec::new();
    for _ in 0..runs {
        let mut b = base_reverb();
        base_ms.push(play(&bed, 0, TEN_MINUTES, |x| b.process(x), |_| {}).as_secs_f64() * 1e3);
        let mut n = reverb();
        simd_ms.push(play(&bed, 0, TEN_MINUTES, |x| n.process(x), |_| {}).as_secs_f64() * 1e3);
    }
    json!({"frames": TEN_MINUTES, "base_ms": base_ms, "ms": simd_ms})
}

fn ten_minutes() -> Value {
    let bed = noise_bed();
    let mut n = reverb();
    let mut b = base_reverb();
    let mut hash = Sha256::new();
    let mut theirs = Vec::with_capacity(BLOCK * 2);
    let mut at = 0usize;
    let mut max_diff = 0f64;
    let mut peak = 0f64;
    let mut base_peak = 0f64;
    let mut non_finite = 0usize;
    while at < TEN_MINUTES {
        let to = (at + BLOCK * 1024).min(TEN_MINUTES);
        let ours = collect(&bed, at, to, |x| n.process(x));
        theirs.clear();
        play(&bed, at, to, |x| b.process(x), |x| theirs.extend_from_slice(x));
        for (o, t) in ours.iter().zip(&theirs) {
            hash.update(o.to_le_bytes());
            if !o.is_finite() {
                non_finite += 1;
                continue;
            }
            max_diff = max_diff.max((*o as f64 - *t as f64).abs());
            peak = peak.max((*o as f64).abs());
            base_peak = base_peak.max((*t as f64).abs());
        }
        at = to;
    }
    let sha: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
    json!({"frames": TEN_MINUTES, "sha256": sha, "max_diff": max_diff, "peak": peak, "base_peak": base_peak, "non_finite": non_finite})
}

fn number_arrays(v: &Value, path: &str, found: &mut Vec<String>) {
    match v {
        Value::Array(items) => {
            if items.iter().any(Value::is_number) {
                found.push(path.to_string());
            }
            for (i, item) in items.iter().enumerate() {
                number_arrays(item, &format!("{path}[{i}]"), found);
            }
        }
        Value::Object(map) => {
            for (k, item) in map {
                number_arrays(item, &format!("{path}.{k}"), found);
            }
        }
        _ => {}
    }
}

fn json_checkpoint() -> Value {
    let bed = noise_bed();
    let mut n = reverb();
    play(&bed, 0, NINE_MINUTES, |x| n.process(x), |_| {});
    let text = serde_json::to_string(&n.state.to_json()).expect("the checkpoint serializes");
    let parsed: Value = serde_json::from_str(&text).expect("the checkpoint parses back");
    let mut found = Vec::new();
    number_arrays(&parsed, "$", &mut found);
    let straight = collect(&bed, NINE_MINUTES, TEN_MINUTES, |x| n.process(x));
    let (restored, first_diff) = match State::from_json(&parsed) {
        Some(s) => {
            let mut r = reverb();
            r.state = s;
            let resumed = collect(&bed, NINE_MINUTES, TEN_MINUTES, |x| r.process(x));
            (true, first_bit_difference(&straight, &resumed))
        }
        None => (false, None),
    };
    json!({"json_bytes": text.len(), "number_arrays": found.len(), "number_array_paths": found.iter().take(5).collect::<Vec<_>>(), "restored": restored, "first_diff": first_diff, "samples": straight.len()})
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let reading = match args.get(1).map(String::as_str) {
        Some("speed") => speed(args.get(2).and_then(|r| r.parse().ok()).unwrap_or(5)),
        Some("ten-minutes") => ten_minutes(),
        Some("json") => json_checkpoint(),
        other => {
            eprintln!("unknown mode {other:?}: speed <runs> | ten-minutes | json");
            std::process::exit(2);
        }
    };
    println!("{reading}");
}
