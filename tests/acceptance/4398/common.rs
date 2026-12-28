#![allow(dead_code)]

use std::f64::consts::TAU;

use deep_canvas_media::shape::{Shaper, ShaperSpec};
use deep_canvas_media::synth::preset::Curve;
use deep_canvas_media::synth::voice::shape;

pub const RATE: usize = 48_000;
pub const WARMUP: usize = 4_800;
pub const WINDOW: usize = 4_800;

pub fn spec(oversample: u32, drive: f64) -> ShaperSpec {
    ShaperSpec { curve: Curve::Tanh, drive, mix: 1.0, oversample }
}

pub fn sine_frames(hz: f64, amplitude: f64, frames: usize) -> Vec<f32> {
    (0..frames)
        .flat_map(|n| {
            let v = (amplitude * (TAU * hz * n as f64 / RATE as f64).sin()) as f32;
            [v, v]
        })
        .collect()
}

pub fn through_shaper(spec: ShaperSpec, input: &[f32]) -> Vec<f32> {
    let mut shaper = Shaper::new(spec);
    let mut out = input.to_vec();
    for block in out.chunks_mut(256) {
        shaper.process(block);
    }
    out
}

pub fn planted_one_times_shaper(spec: ShaperSpec, input: &[f32]) -> Vec<f32> {
    let gain = 10f64.powf(spec.drive / 20.0);
    input
        .iter()
        .map(|&x| {
            let v = f64::from(x);
            ((1.0 - spec.mix) * v + spec.mix * shape(spec.curve, gain * v)) as f32
        })
        .collect()
}

pub fn left_window(frames: &[f32]) -> Vec<f64> {
    frames
        .chunks_exact(2)
        .skip(WARMUP)
        .take(WINDOW)
        .map(|f| f64::from(f[0]))
        .collect()
}

pub fn amplitude_at(window: &[f64], hz: f64) -> f64 {
    let (mut re, mut im) = (0.0, 0.0);
    for (n, x) in window.iter().enumerate() {
        let a = TAU * hz * n as f64 / RATE as f64;
        re += x * a.cos();
        im += x * a.sin();
    }
    2.0 * (re * re + im * im).sqrt() / window.len() as f64
}

pub fn db(ratio: f64) -> f64 {
    20.0 * ratio.log10()
}

pub fn driven_tone() -> Vec<f32> {
    sine_frames(10_000.0, 1.0, WARMUP + WINDOW)
}
