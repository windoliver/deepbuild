mod base_reverb;
mod common;

use std::hint::black_box;
use std::time::Instant;

use common::*;
use deep_canvas_media::reverb::State;
use serde_json::{json, Value};

fn checkpoint_speed(reps: usize) -> Value {
    let bed = noise_bed();
    let mut b = base_reverb();
    play(&bed, 0, NINE_MINUTES, |x| b.process(x), |_| {});
    let mut n = reverb();
    play(&bed, 0, NINE_MINUTES, |x| n.process(x), |_| {});
    let json_checkpoint = serde_json::to_vec(&b.state.to_json()).expect("the base's checkpoint serializes");
    let packed = n.state.to_bytes();
    let restored = State::from_bytes(&packed).is_some();
    let mut base_save = Vec::new();
    let mut base_restore = Vec::new();
    let mut save = Vec::new();
    let mut restore = Vec::new();
    for _ in 0..reps {
        let t = Instant::now();
        black_box(serde_json::to_vec(&black_box(&b.state).to_json()).expect("serializes"));
        base_save.push(micros(t.elapsed()));
        let t = Instant::now();
        let v: Value = serde_json::from_slice(black_box(&json_checkpoint)).expect("parses");
        black_box(base_reverb::State::from_json(&v).is_some());
        drop(v);
        base_restore.push(micros(t.elapsed()));
        let t = Instant::now();
        black_box(black_box(&n.state).to_bytes());
        save.push(micros(t.elapsed()));
        let t = Instant::now();
        black_box(State::from_bytes(black_box(&packed)).is_some());
        restore.push(micros(t.elapsed()));
    }
    json!({
        "json_bytes": json_checkpoint.len(),
        "packed_bytes": packed.len(),
        "restored": restored,
        "base_save_us": base_save,
        "base_restore_us": base_restore,
        "save_us": save,
        "restore_us": restore,
    })
}

fn checkpoint() -> Value {
    let bed = noise_bed();
    let mut n = reverb();
    play(&bed, 0, NINE_MINUTES, |x| n.process(x), |_| {});
    let packed = n.state.to_bytes();
    let straight = collect(&bed, NINE_MINUTES, TEN_MINUTES, |x| n.process(x));
    let peak = straight.iter().fold(0f32, |m, x| m.max(x.abs()));
    let resumed_from = |s: State| {
        let mut r = reverb();
        r.state = s;
        collect(&bed, NINE_MINUTES, TEN_MINUTES, |x| r.process(x))
    };
    let (restored, packed_again, first_diff, planted_first_diff) = match State::from_bytes(&packed) {
        Some(s) => {
            let again = s.to_bytes() == packed;
            let planted = resumed_from(s.without_tail());
            let resumed = resumed_from(s);
            (
                true,
                again,
                first_bit_difference(&straight, &resumed),
                first_bit_difference(&straight, &planted),
            )
        }
        None => (false, false, None, None),
    };
    json!({
        "packed_bytes": packed.len(),
        "restored": restored,
        "packed_again_equal": packed_again,
        "samples": straight.len(),
        "peak_after": peak,
        "first_diff": first_diff,
        "planted_first_diff": planted_first_diff,
    })
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let reading = match args.get(1).map(String::as_str) {
        Some("checkpoint-speed") => checkpoint_speed(args.get(2).and_then(|r| r.parse().ok()).unwrap_or(21)),
        Some("checkpoint") => checkpoint(),
        other => {
            eprintln!("unknown mode {other:?}: checkpoint-speed <reps> | checkpoint");
            std::process::exit(2);
        }
    };
    println!("{reading}");
}
