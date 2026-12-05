#[path = "base_reverb.rs"]
mod base_reverb;
#[path = "bed.rs"]
mod bed;

use bed::{median, noise_bed, render_looping, RATE, VERB};
use deep_canvas_media::reverb as now;
use std::hint::black_box;
use std::time::Instant;

const TEN_MINUTES: usize = 600;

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

fn seconds_to_render(bed: &[f32], process: &mut dyn FnMut(&mut [f32])) -> f64 {
    let started = Instant::now();
    let mut last = 0f32;
    render_looping(bed, TEN_MINUTES, |b| process(b), |b| last = b[b.len() - 1]);
    black_box(last);
    started.elapsed().as_secs_f64()
}

fn main() {
    let runs: usize = std::env::args().nth(1).and_then(|a| a.parse().ok()).unwrap_or(5);
    let bed = noise_bed(7, 0.25, 499_06);

    let mut base = base_reverb();
    let mut fresh = now_reverb();
    let (mut base_energy, mut diff_energy, mut max_diff) = (0f64, 0f64, 0f64);
    let mut now_out = Vec::with_capacity(bed::BLOCK * 2);
    render_looping(
        &bed,
        TEN_MINUTES,
        |b| {
            now_out.clear();
            now_out.extend_from_slice(b);
            fresh.process(&mut now_out);
            base.process(b);
            for (x, y) in b.iter().zip(&now_out) {
                base_energy += (*x as f64) * (*x as f64);
                let d = (*x as f64 - *y as f64).abs();
                diff_energy += d * d;
                max_diff = max_diff.max(d);
            }
        },
        |_| {},
    );

    let (mut base_s, mut now_s, mut base_again_s) = (Vec::new(), Vec::new(), Vec::new());
    for run in 0..runs {
        for arm in 0..3 {
            match (arm + run) % 3 {
                0 => base_s.push(seconds_to_render(&bed, &mut { let mut r = base_reverb(); move |b: &mut [f32]| r.process(b) })),
                1 => now_s.push(seconds_to_render(&bed, &mut { let mut r = now_reverb(); move |b: &mut [f32]| r.process(b) })),
                _ => base_again_s.push(seconds_to_render(&bed, &mut { let mut r = base_reverb(); move |b: &mut [f32]| r.process(b) })),
            }
        }
    }
    println!(
        "{}",
        serde_json::json!({
            "base_rms": (base_energy / (TEN_MINUTES as f64 * RATE as f64 * 2.0)).sqrt(),
            "diff_rms": (diff_energy / (TEN_MINUTES as f64 * RATE as f64 * 2.0)).sqrt(),
            "max_diff": max_diff,
            "base_seconds": base_s,
            "now_seconds": now_s,
            "base_again_seconds": base_again_s,
            "base_p50": median(&base_s),
            "now_p50": median(&now_s),
            "base_again_p50": median(&base_again_s),
        })
    );
}
