use std::time::{Duration, Instant};

use crate::base_reverb as base;
use deep_canvas_media::reverb as now;

pub const RATE: i64 = 48_000;
pub const BLOCK: usize = 128;
pub const BED_FRAMES: usize = 7 * 48_000;
pub const NINE_MINUTES: usize = 540 * 48_000;
pub const TEN_MINUTES: usize = 600 * 48_000;

pub fn spec() -> now::Spec {
    now::Spec {
        decay: 3.0,
        size: 0.8,
        damping: 0.3,
        mix: 0.5,
    }
}

pub fn base_spec() -> base::Spec {
    base::Spec {
        decay: 3.0,
        size: 0.8,
        damping: 0.3,
        mix: 0.5,
    }
}

pub fn reverb() -> now::Reverb {
    now::Reverb::new(spec(), RATE)
}

pub fn base_reverb() -> base::Reverb {
    base::Reverb::new(base_spec(), RATE)
}

pub fn noise_bed() -> Vec<f32> {
    let mut x: u32 = 499_06;
    (0..BED_FRAMES * 2)
        .map(|_| {
            x ^= x << 13;
            x ^= x >> 17;
            x ^= x << 5;
            (x as f32 / u32::MAX as f32 - 0.5) * 0.5
        })
        .collect()
}

pub fn play(
    bed: &[f32],
    from: usize,
    to: usize,
    mut process: impl FnMut(&mut [f32]),
    mut sink: impl FnMut(&[f32]),
) -> Duration {
    let mut block = vec![0f32; BLOCK * 2];
    let mut spent = Duration::ZERO;
    let mut f = from;
    while f < to {
        let n = BLOCK.min(to - f);
        let at = (f % BED_FRAMES) * 2;
        block[..2 * n].copy_from_slice(&bed[at..at + 2 * n]);
        let t = Instant::now();
        process(&mut block[..2 * n]);
        spent += t.elapsed();
        sink(&block[..2 * n]);
        f += n;
    }
    spent
}

pub fn collect(bed: &[f32], from: usize, to: usize, process: impl FnMut(&mut [f32])) -> Vec<f32> {
    let mut out = Vec::with_capacity((to - from) * 2);
    play(bed, from, to, process, |b| out.extend_from_slice(b));
    out
}

pub fn first_bit_difference(a: &[f32], b: &[f32]) -> Option<usize> {
    let n = a.len().min(b.len());
    (0..n)
        .find(|&i| a[i].to_bits() != b[i].to_bits())
        .or((a.len() != b.len()).then_some(n))
}

pub fn micros(d: Duration) -> f64 {
    d.as_secs_f64() * 1e6
}
