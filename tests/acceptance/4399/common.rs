#![allow(dead_code)]

use deep_canvas::ops;
use deep_canvas_media::delay::{Delay, DelaySpec, DelayState};
use deep_canvas_media::eq::{Band, Eq, Type};
use deep_canvas_media::reverb::{Reverb, Spec, State};

pub const RATE: i64 = 44_100;
pub const BLOCK_FRAMES: usize = 4_096;

pub fn reverb_spec() -> Spec {
    Spec { decay: 0.2, size: 1.0, damping: 0.5, mix: 0.5 }
}

pub fn delay_spec() -> DelaySpec {
    DelaySpec { time: 0.05, feedback: 0.5, mix: 0.5 }
}

pub fn eq_bands() -> Vec<Band> {
    vec![
        Band { kind: Type::Peaking, freq: 1_000.0, q: 1.0, gain: 6.0 },
        Band { kind: Type::Lowpass, freq: 2_000.0, q: 0.707, gain: 0.0 },
    ]
}

pub fn impulse_then_silence(seconds: usize) -> Vec<f32> {
    let mut frames = vec![0.0f32; 2 * seconds * RATE as usize];
    frames[0] = 1.0;
    frames[1] = 1.0;
    frames
}

pub fn noise_with_impulse_then_silence(noise_frames: usize, total_frames: usize) -> Vec<f32> {
    let mut state = 0x9E37_79B9u32;
    let mut frames = vec![0.0f32; 2 * total_frames];
    for x in frames.iter_mut().take(2 * noise_frames) {
        state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        *x = (f64::from(state >> 8) / f64::from(1u32 << 24) - 0.5) as f32;
    }
    frames[0] = 1.0;
    frames[1] = 1.0;
    frames
}

pub fn count_subnormal_f32(values: &[f32]) -> usize {
    values.iter().filter(|x| x.is_subnormal()).count()
}

pub fn count_subnormal_f64(state: &[[f64; 2]]) -> usize {
    state.iter().flatten().filter(|x| x.is_subnormal()).count()
}

pub fn reverb_state_values(state: &State) -> Vec<f32> {
    let json = state.to_json();
    let mut values = Vec::new();
    for key in ["combs", "allpasses"] {
        for line in json[key].as_array().unwrap() {
            values.push(line["store"].as_f64().unwrap() as f32);
            values.extend(line["buf"].as_array().unwrap().iter().map(|x| x.as_f64().unwrap() as f32));
        }
    }
    values
}

pub fn delay_state_values(state: &DelayState) -> Vec<f32> {
    let text = format!("{state:?}");
    let start = text.find("line: [").unwrap() + "line: [".len();
    let end = start + text[start..].find(']').unwrap();
    text[start..end].split(',').map(|x| x.trim().parse::<f32>().unwrap()).collect()
}

pub fn blocks(frames: &mut [f32], mut each: impl FnMut(&mut [f32])) {
    for block in frames.chunks_mut(2 * BLOCK_FRAMES) {
        each(block);
    }
}

pub fn subnormals_through_reverb(input: &[f32]) -> (usize, usize) {
    let mut reverb = Reverb::new(reverb_spec(), RATE);
    let (mut in_output, mut in_state) = (0, 0);
    let mut out = input.to_vec();
    blocks(&mut out, |block| {
        reverb.process(block);
        in_output += count_subnormal_f32(block);
        in_state += count_subnormal_f32(&reverb_state_values(&reverb.state));
    });
    (in_output, in_state)
}

pub fn subnormals_through_delay(input: &[f32]) -> (usize, usize) {
    let mut delay = Delay::new(delay_spec(), RATE);
    let (mut in_output, mut in_state) = (0, 0);
    let mut out = input.to_vec();
    blocks(&mut out, |block| {
        delay.process(block);
        in_output += count_subnormal_f32(block);
        in_state += count_subnormal_f32(&delay_state_values(&delay.state));
    });
    (in_output, in_state)
}

pub fn subnormals_through_eq(input: &[f32]) -> (usize, usize) {
    let mut eq = Eq::new(&eq_bands(), RATE);
    let (mut in_output, mut in_state) = (0, 0);
    let mut out = input.to_vec();
    blocks(&mut out, |block| {
        eq.process(block);
        in_output += count_subnormal_f32(block);
        in_state += count_subnormal_f64(&eq.state);
    });
    (in_output, in_state)
}

const COMBS: [usize; 8] = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const ALLPASSES: [usize; 4] = [556, 441, 341, 225];
const SPREAD: usize = 23;
const INPUT: f32 = 0.015;
const ALLPASS_FEEDBACK: f32 = 0.5;

pub struct UnflushedLine {
    buf: Vec<f32>,
    at: usize,
    store: f32,
}

pub struct UnflushedReverb {
    combs: Vec<UnflushedLine>,
    allpasses: Vec<UnflushedLine>,
    feedback: Vec<f32>,
    damp: f32,
    mix: f32,
}

impl UnflushedReverb {
    pub fn new(spec: Spec, rate: i64) -> UnflushedReverb {
        let rate = rate as f64;
        let scale = rate / 44_100.0 * spec.size.clamp(0.05, 1.0);
        let len = |n: usize| ((n as f64 * scale).round() as usize).max(1);
        let line = |l: usize| UnflushedLine { buf: vec![0.0; l.max(1)], at: 0, store: 0.0 };
        let mut combs = Vec::new();
        let mut feedback = Vec::new();
        for ch in 0..2 {
            for n in COMBS {
                let l = len(n + ch * SPREAD);
                let g = ops::pow(10.0, -3.0 * l as f64 / (spec.decay.max(0.01) * rate));
                feedback.push(g as f32);
                combs.push(line(l));
            }
        }
        let allpasses = (0..2).flat_map(|ch| ALLPASSES.map(|n| line(len(n + ch * SPREAD)))).collect();
        UnflushedReverb {
            combs,
            allpasses,
            feedback,
            damp: spec.damping.clamp(0.0, 1.0) as f32 * 0.4,
            mix: spec.mix as f32,
        }
    }

    pub fn values(&self) -> Vec<f32> {
        let mut values = Vec::new();
        for line in self.combs.iter().chain(&self.allpasses) {
            values.push(line.store);
            values.extend(&line.buf);
        }
        values
    }

    pub fn process(&mut self, block: &mut [f32]) {
        let (wet, dry) = (self.mix, 1.0 - self.mix);
        let damp = self.damp;
        for frame in block.as_chunks_mut::<2>().0 {
            let input = (frame[0] + frame[1]) * INPUT;
            for (ch, sample) in frame.iter_mut().enumerate() {
                let mut out = 0.0f32;
                for (c, line) in self.combs[ch * 8..ch * 8 + 8].iter_mut().enumerate() {
                    let y = line.buf[line.at];
                    line.store = y * (1.0 - damp) + line.store * damp;
                    line.buf[line.at] = input + line.store * self.feedback[ch * 8 + c];
                    line.at = (line.at + 1) % line.buf.len();
                    out += y;
                }
                for line in self.allpasses[ch * 4..ch * 4 + 4].iter_mut() {
                    let b = line.buf[line.at];
                    let y = b - out;
                    line.buf[line.at] = out + b * ALLPASS_FEEDBACK;
                    line.at = (line.at + 1) % line.buf.len();
                    out = y;
                }
                *sample = *sample * dry + out * wet;
            }
        }
    }
}

pub fn subnormals_through_unflushed_reverb(input: &[f32]) -> (usize, usize) {
    let mut reverb = UnflushedReverb::new(reverb_spec(), RATE);
    let (mut in_output, mut in_state) = (0, 0);
    let mut out = input.to_vec();
    blocks(&mut out, |block| {
        reverb.process(block);
        in_output += count_subnormal_f32(block);
        in_state += count_subnormal_f32(&reverb.values());
    });
    (in_output, in_state)
}

pub struct UnflushedDelay {
    line: Vec<f32>,
    at: usize,
    feedback: f32,
    mix: f32,
}

impl UnflushedDelay {
    pub fn new(spec: DelaySpec, rate: i64) -> UnflushedDelay {
        let t = ((spec.time.clamp(0.0, 2.0) * rate as f64).round() as usize).max(1);
        UnflushedDelay {
            line: vec![0.0; 2 * t],
            at: 0,
            feedback: spec.feedback.clamp(0.0, 0.999_999) as f32,
            mix: spec.mix as f32,
        }
    }

    pub fn process(&mut self, block: &mut [f32]) {
        let (wet, dry) = (self.mix, 1.0 - self.mix);
        for frame in block.as_chunks_mut::<2>().0 {
            for (ch, x) in frame.iter_mut().enumerate() {
                let at = 2 * self.at + ch;
                let w = self.line[at];
                self.line[at] = *x + self.feedback * w;
                *x = dry * *x + wet * w;
            }
            self.at = (self.at + 1) % (self.line.len() / 2);
        }
    }
}

pub struct UnflushedEq {
    coefficients: Vec<[f64; 5]>,
    state: Vec<[f64; 2]>,
}

fn cookbook(band: &Band, rate: f64) -> [f64; 5] {
    let w0 = 2.0 * ops::PI * band.freq.clamp(1.0, rate / 2.0 - 1.0) / rate;
    let (sin, cos) = (ops::sin(w0), ops::cos(w0));
    let alpha = sin / (2.0 * band.q.max(1e-3));
    let a = ops::pow(10.0, band.gain / 40.0);
    let [b0, b1, b2, a0, a1, a2] = match band.kind {
        Type::Lowpass => [
            (1.0 - cos) / 2.0,
            1.0 - cos,
            (1.0 - cos) / 2.0,
            1.0 + alpha,
            -2.0 * cos,
            1.0 - alpha,
        ],
        Type::Peaking => [
            1.0 + alpha * a,
            -2.0 * cos,
            1.0 - alpha * a,
            1.0 + alpha / a,
            -2.0 * cos,
            1.0 - alpha / a,
        ],
        _ => unreachable!(),
    };
    [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0]
}

impl UnflushedEq {
    pub fn new(bands: &[Band], rate: i64) -> UnflushedEq {
        let coefficients: Vec<_> = bands.iter().map(|b| cookbook(b, rate as f64)).collect();
        let state = vec![[0.0; 2]; 2 * coefficients.len()];
        UnflushedEq { coefficients, state }
    }

    pub fn process(&mut self, block: &mut [f32]) {
        for frame in block.as_chunks_mut::<2>().0 {
            for (ch, x) in frame.iter_mut().enumerate() {
                let mut v = *x as f64;
                for (k, c) in self.coefficients.iter().enumerate() {
                    let s = &mut self.state[2 * k + ch];
                    let y = c[0] * v + s[0];
                    s[0] = c[1] * v - c[3] * y + s[1];
                    s[1] = c[2] * v - c[4] * y;
                    v = y;
                }
                *x = v as f32;
            }
        }
    }
}

pub fn first_disagreement_above_minus_120_dbfs(reference: &[f32], actual: &[f32]) -> (Option<usize>, usize) {
    let mut compared = 0;
    for (i, (r, a)) in reference.iter().zip(actual).enumerate() {
        if r.abs() > 1e-6 {
            compared += 1;
            if (r - a).abs() > 1e-7 {
                return (Some(i), compared);
            }
        }
    }
    (None, compared)
}
