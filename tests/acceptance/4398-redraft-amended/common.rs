use deep_canvas_media::shape::{Shaper, ShaperSpec};
use deep_canvas_media::synth::preset::Curve;
use deep_canvas_media::synth::voice::shape;

pub const RATE: f64 = 48_000.0;
const WARMUP: usize = 960;
const WINDOW: usize = 4800;
const BLOCK: usize = 480;

fn sine(freq: f64, len: usize) -> Vec<f32> {
    (0..len)
        .map(|n| (2.0 * std::f64::consts::PI * freq * n as f64 / RATE).sin() as f32)
        .collect()
}

pub fn shaped(freq: f64, drive: f64, oversample: u32) -> Vec<f32> {
    let mut shaper = Shaper::new(ShaperSpec {
        curve: Curve::Tanh,
        drive,
        mix: 1.0,
        oversample,
    });
    let mut signal = sine(freq, WARMUP + WINDOW);
    for block in signal.chunks_mut(BLOCK) {
        shaper.process(block);
    }
    signal
}

pub fn planted_one_times(freq: f64, drive: f64) -> Vec<f32> {
    let gain = 10f64.powf(drive / 20.0);
    sine(freq, WARMUP + WINDOW)
        .iter()
        .map(|&x| shape(Curve::Tanh, gain * f64::from(x)) as f32)
        .collect()
}

pub fn bin_amplitude(signal: &[f32], freq: f64) -> f64 {
    let window = &signal[WARMUP..WARMUP + WINDOW];
    let (mut re, mut im) = (0.0, 0.0);
    for (n, &x) in window.iter().enumerate() {
        let phase = 2.0 * std::f64::consts::PI * freq * n as f64 / RATE;
        re += f64::from(x) * phase.cos();
        im -= f64::from(x) * phase.sin();
    }
    2.0 * (re * re + im * im).sqrt() / WINDOW as f64
}

pub fn db(ratio: f64) -> f64 {
    20.0 * ratio.log10()
}
