#[path = "base_reverb.rs"]
mod base_reverb;
#[path = "bed.rs"]
mod bed;

use bed::{median, noise_bed, render_looping, RATE, VERB};
use deep_canvas_media::reverb as now;
use std::hint::black_box;
use std::time::Instant;

const FILL_SECONDS: usize = 5;
const AFTER_SECONDS: usize = 2;

fn base_reverb() -> base_reverb::Reverb {
    base_reverb::Reverb::new(
        base_reverb::Spec { decay: VERB.decay, size: VERB.size, damping: VERB.damping, mix: VERB.mix },
        RATE,
    )
}

fn now_reverb() -> now::Reverb {
    now::Reverb::new(
        now::Spec { decay: VERB.decay, size: VERB.size, damping: VERB.damping, mix: VERB.mix },
        RATE,
    )
}

fn continuation(reverb: &mut now::Reverb, bed: &[f32]) -> Vec<u32> {
    let mut out = Vec::new();
    render_looping(bed, AFTER_SECONDS, |b| reverb.process(b), |b| out.extend(b.iter().map(|x| x.to_bits())));
    out
}

fn first_difference(a: &[u32], b: &[u32]) -> Option<usize> {
    a.iter().zip(b).position(|(x, y)| x != y).or((a.len() != b.len()).then_some(a.len().min(b.len())))
}

fn restored(bytes: &[u8]) -> Option<now::Reverb> {
    let mut r = now_reverb();
    r.state = now::State::from_bytes(bytes)?;
    Some(r)
}

fn is_json(bytes: &[u8]) -> bool {
    serde_json::from_slice::<serde_json::Value>(bytes).is_ok()
}

fn main() {
    let reps: usize = std::env::args().nth(1).and_then(|a| a.parse().ok()).unwrap_or(51);
    let fill = noise_bed(FILL_SECONDS, 0.25, 499_06);
    let after = noise_bed(AFTER_SECONDS, 0.25, 499_02);

    let mut base = base_reverb();
    let mut live = now_reverb();
    render_looping(&fill, FILL_SECONDS, |b| {
        let mut copy = b.to_vec();
        live.process(&mut copy);
        base.process(b);
    }, |_| {});

    let json = serde_json::to_vec(&base.state.to_json()).expect("the base state writes as JSON");
    let bytes = live.state.to_bytes();
    let planted_bytes = live.state.without_tail().to_bytes();

    let back = restored(&bytes);
    let rewritten = back.as_ref().map(|r| r.state.to_bytes());
    let played = continuation(&mut live, &after);
    let from_restore = back.map(|mut r| continuation(&mut r, &after));
    let from_planted = restored(&planted_bytes).map(|mut r| continuation(&mut r, &after));

    let (mut base_ser, mut base_de, mut now_ser, mut now_de) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    for _ in 0..reps {
        let t = Instant::now();
        black_box(serde_json::to_vec(&black_box(&base.state).to_json()).unwrap());
        base_ser.push(t.elapsed().as_secs_f64());
        let t = Instant::now();
        black_box(base_reverb::State::from_json(&serde_json::from_slice(black_box(&json)).unwrap()));
        base_de.push(t.elapsed().as_secs_f64());
        let t = Instant::now();
        black_box(black_box(&live.state).to_bytes());
        now_ser.push(t.elapsed().as_secs_f64());
        let t = Instant::now();
        black_box(now::State::from_bytes(black_box(&bytes)));
        now_de.push(t.elapsed().as_secs_f64());
    }

    println!(
        "{}",
        serde_json::json!({
            "json_bytes": json.len(),
            "json_is_json": is_json(&json),
            "packed_bytes": bytes.len(),
            "packed_is_json": is_json(&bytes),
            "restores": from_restore.is_some(),
            "rewrite_equal": rewritten.as_deref() == Some(&bytes[..]),
            "continuation_samples": played.len(),
            "restore_first_difference": from_restore.as_ref().map(|c| first_difference(&played, c)),
            "planted_restores": from_planted.is_some(),
            "planted_first_difference": from_planted.as_ref().map(|c| first_difference(&played, c)),
            "base_serialize_p50": median(&base_ser),
            "base_deserialize_p50": median(&base_de),
            "now_serialize_p50": median(&now_ser),
            "now_deserialize_p50": median(&now_de),
            "reps": reps,
        })
    );
}
