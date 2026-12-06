//! The recursive reverb processor (canvas primitives: Processor, `reverb {ir: {decay, size,
//! damping}, mix}`): eight damped feedback combs and four allpasses a channel, in our own f32 math.
//! Its state is its delay lines, their read positions and the combs' filter stores, all of which a
//! checkpoint keeps: the tail lives in the delay lines.

use deep_canvas::ops;
use serde_json::{json, Value};
use wide::f32x4;

/// Comb and allpass lengths at 44.1 kHz and size 1, and the right channel's spread.
const COMBS: [usize; 8] = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const ALLPASSES: [usize; 4] = [556, 441, 341, 225];
const SPREAD: usize = 23;
const INPUT: f32 = 0.015;
const ALLPASS_FEEDBACK: f32 = 0.5;
const RUN: usize = 128;
const FLUSH_BELOW: f32 = 1e-20;

fn flush(x: f32) -> f32 {
    if x.abs() < FLUSH_BELOW {
        0.0
    } else {
        x
    }
}

fn flush4(x: f32x4) -> f32x4 {
    x.abs()
        .simd_lt(f32x4::splat(FLUSH_BELOW))
        .bitselect(f32x4::ZERO, x)
}

fn flush_would_change(
    heard: &[[f32x4; 4]; 4],
    mut stores: [f32x4; 4],
    (keep, damp): (f32x4, f32x4),
    input: &[f32],
    feedback: &[f32x4; 4],
) -> bool {
    let changes = |x: f32x4| {
        x.to_array()
            .into_iter()
            .any(|x| flush(x).to_bits() != x.to_bits())
    };
    input.iter().enumerate().any(|(j, i)| {
        (0..4).any(|g| {
            stores[g] = heard[g][j] * keep + stores[g] * damp;
            changes(stores[g]) || changes(f32x4::splat(*i) + stores[g] * feedback[g])
        })
    })
}

#[derive(Clone, Copy, Debug)]
pub struct Spec {
    /// Seconds to fall 60 dB.
    pub decay: f64,
    pub size: f64,
    pub damping: f64,
    pub mix: f64,
}

#[derive(Clone)]
struct Line {
    buf: Vec<f32>,
    at: usize,
    store: f32,
}

impl Line {
    fn read(&self, to: &mut [f32]) {
        let (n, first) = (to.len(), to.len().min(self.buf.len() - self.at));
        to[..first].copy_from_slice(&self.buf[self.at..self.at + first]);
        to[first..].copy_from_slice(&self.buf[..n - first]);
    }

    fn write(&mut self, from: &[f32]) {
        let first = from.len().min(self.buf.len() - self.at);
        self.buf[self.at..self.at + first].copy_from_slice(&from[..first]);
        self.buf[..from.len() - first].copy_from_slice(&from[first..]);
        self.at = (self.at + from.len()) % self.buf.len();
    }

    fn new(len: usize) -> Line {
        Line {
            buf: vec![0.0; len.max(1)],
            at: 0,
            store: 0.0,
        }
    }
}

/// A reverb's state: what a checkpoint keeps.
#[derive(Clone)]
pub struct State {
    combs: Vec<Line>,
    allpasses: Vec<Line>,
}

fn word(b: &mut &[u8]) -> Option<u32> {
    let (w, rest) = b.split_first_chunk::<4>()?;
    *b = rest;
    Some(u32::from_le_bytes(*w))
}

impl State {
    pub fn bytes(&self) -> usize {
        let lines = self.combs.iter().chain(&self.allpasses);
        lines.map(|l| l.buf.len() * 4 + 16).sum()
    }

    pub fn to_bytes(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(8 + self.bytes());
        for n in [self.combs.len(), self.allpasses.len()] {
            out.extend_from_slice(&(n as u32).to_le_bytes());
        }
        for l in self.combs.iter().chain(&self.allpasses) {
            out.extend_from_slice(&(l.buf.len() as u32).to_le_bytes());
            out.extend_from_slice(&(l.at as u32).to_le_bytes());
            out.extend_from_slice(&l.store.to_le_bytes());
            for x in &l.buf {
                out.extend_from_slice(&x.to_le_bytes());
            }
        }
        out
    }

    pub fn from_bytes(mut b: &[u8]) -> Option<State> {
        let (combs, allpasses) = (word(&mut b)? as usize, word(&mut b)? as usize);
        let mut lines = Vec::new();
        for _ in 0..combs.checked_add(allpasses)? {
            let (len, at) = (word(&mut b)? as usize, word(&mut b)? as usize);
            let store = Some(f32::from_bits(word(&mut b)?)).filter(|x| x.is_finite())?;
            (at < len && b.len() / 4 >= len).then_some(())?;
            let (samples, rest) = b.split_at(len * 4);
            b = rest;
            let buf = samples
                .as_chunks::<4>()
                .0
                .iter()
                .map(|w| Some(f32::from_le_bytes(*w)).filter(|x| x.is_finite()));
            lines.push(Line {
                buf: buf.collect::<Option<_>>()?,
                at,
                store,
            });
        }
        b.is_empty().then_some(())?;
        let allpasses = lines.split_off(combs);
        Some(State {
            combs: lines,
            allpasses,
        })
    }

    /// The state as JSON for the kit's carried state: its packed bytes in base64, no number arrays.
    pub fn to_json(&self) -> Value {
        json!(deep_canvas::base64::encode(&self.to_bytes()))
    }

    /// The state [`State::to_json`] wrote, or `None` for anything else.
    pub fn from_json(v: &Value) -> Option<State> {
        State::from_bytes(&deep_canvas::base64::decode(v.as_str()?)?)
    }

    /// The planted restore: positions and stores, but silent delay lines.
    pub fn without_tail(&self) -> State {
        let mut s = self.clone();
        for l in s.combs.iter_mut().chain(s.allpasses.iter_mut()) {
            l.buf.iter_mut().for_each(|x| *x = 0.0);
            l.store = 0.0;
        }
        s
    }
}

pub struct Reverb {
    staged: Box<[[f32; RUN]; 16]>,
    spec: Spec,
    feedback: Vec<f32>,
    damp: f32,
    pub state: State,
    rate: f64,
}

impl Reverb {
    pub fn new(spec: Spec, rate: i64) -> Reverb {
        let rate = rate as f64;
        let scale = rate / 44_100.0 * spec.size.clamp(0.05, 1.0);
        let len = |n: usize| ((n as f64 * scale).round() as usize).max(1);
        let mut combs = Vec::new();
        let mut feedback = Vec::new();
        for ch in 0..2 {
            for n in COMBS {
                let l = len(n + ch * SPREAD);
                // −60 dB over `decay` seconds: g^(decay·rate / l) = 10^−3.
                let g = ops::pow(10.0, -3.0 * l as f64 / (spec.decay.max(0.01) * rate));
                feedback.push(g as f32);
                combs.push(Line::new(l));
            }
        }
        let allpasses = (0..2)
            .flat_map(|ch| ALLPASSES.map(|n| Line::new(len(n + ch * SPREAD))))
            .collect();
        Reverb {
            staged: Box::new([[0.0; RUN]; 16]),
            spec,
            feedback,
            damp: spec.damping.clamp(0.0, 1.0) as f32 * 0.4,
            state: State { combs, allpasses },
            rate,
        }
    }

    /// How long the reverb keeps sounding after its input stops, to −120 dBFS, in seconds: the
    /// combs fall 60 dB per `decay`, and each allpass halves per pass (20 passes are −120 dB).
    pub fn tail_seconds(&self) -> f64 {
        let longest = self
            .state
            .combs
            .iter()
            .map(|l| l.buf.len())
            .max()
            .unwrap_or(0);
        let passes: usize = self.state.allpasses.iter().map(|l| l.buf.len()).sum();
        2.0 * self.spec.decay + (longest + 20 * passes) as f64 / self.rate
    }

    /// Processes one stereo block in place (interleaved).
    pub fn process(&mut self, block: &mut [f32]) {
        let lines = self.state.combs.iter().chain(&self.state.allpasses);
        let run = lines.map(|l| l.buf.len()).fold(RUN, usize::min);
        for frames in block.as_chunks_mut::<2>().0.chunks_mut(run) {
            self.run(frames);
        }
    }

    fn run(&mut self, frames: &mut [[f32; 2]]) {
        let n = frames.len();
        let (wet, dry) = (self.spec.mix as f32, 1.0 - self.spec.mix as f32);
        let mut input = [0f32; RUN];
        for (i, f) in input.iter_mut().zip(frames.iter()) {
            *i = (f[0] + f[1]) * INPUT;
        }
        let mut out = self.combs(&input, n);
        for (ch, out) in out.iter_mut().enumerate() {
            let held = &mut self.staged[0];
            for line in self.state.allpasses[ch * 4..ch * 4 + 4].iter_mut() {
                let fits = line.at + n <= line.buf.len();
                let buf = match fits {
                    true => &mut line.buf[line.at..line.at + n],
                    false => {
                        line.read(&mut held[..n]);
                        &mut held[..n]
                    }
                };
                for (b, o) in buf.iter_mut().zip(&mut out[..n]) {
                    let old = *b;
                    *b = flush(*o + old * ALLPASS_FEEDBACK);
                    *o = old - *o;
                }
                match fits {
                    true => line.at = (line.at + n) % line.buf.len(),
                    false => line.write(&held[..n]),
                }
            }
            for (f, o) in frames.iter_mut().zip(&out[..n]) {
                f[ch] = f[ch] * dry + o * wet;
            }
        }
    }

    fn combs(&mut self, input: &[f32; RUN], n: usize) -> [[f32; RUN]; 2] {
        let (keep, damp) = (f32x4::splat(1.0 - self.damp), f32x4::splat(self.damp));
        let feedback: [f32x4; 4] =
            std::array::from_fn(|g| f32x4::new(std::array::from_fn(|k| self.feedback[4 * g + k])));
        let mut stores: [f32x4; 4] = std::array::from_fn(|g| {
            f32x4::new(std::array::from_fn(|k| self.state.combs[4 * g + k].store))
        });
        let mut out = [[0f32; RUN]; 2];
        let mut lines = self
            .state
            .combs
            .iter_mut()
            .zip(self.staged.iter_mut())
            .map(|(l, row)| {
                if l.at + n <= l.buf.len() {
                    &mut l.buf[l.at..l.at + n]
                } else {
                    l.read(&mut row[..n]);
                    &mut row[..n]
                }
            });
        let mut lines: [&mut [f32]; 16] = std::array::from_fn(|_| lines.next().unwrap());
        let whole = n / 4 * 4;
        let mut quads = lines.iter_mut().map(|l| l[..whole].as_chunks_mut::<4>().0);
        let quads: [&mut [[f32; 4]]; 16] = std::array::from_fn(|_| quads.next().unwrap());
        for q in 0..whole / 4 {
            let rows: [f32x4; 16] = std::array::from_fn(|c| f32x4::new(quads[c][q]));
            for (ch, o) in out.iter_mut().enumerate() {
                let sum = rows[ch * 8..ch * 8 + 8]
                    .iter()
                    .fold(f32x4::ZERO, |s, r| s + *r);
                o[4 * q..4 * q + 4].copy_from_slice(sum.as_array());
            }
            let heard: [[f32x4; 4]; 4] = std::array::from_fn(|g| {
                f32x4::transpose([
                    rows[4 * g],
                    rows[4 * g + 1],
                    rows[4 * g + 2],
                    rows[4 * g + 3],
                ])
            });
            let start = stores;
            let mut low = [f32x4::splat(f32::INFINITY); 4];
            let mut written = [[f32x4::ZERO; 4]; 4];
            for j in 0..4 {
                let i = f32x4::splat(input[4 * q + j]);
                for g in 0..4 {
                    stores[g] = heard[g][j] * keep + stores[g] * damp;
                    written[g][j] = i + stores[g] * feedback[g];
                    low[g] = low[g].min(stores[g].abs()).min(written[g][j].abs());
                }
            }
            let low = low[0].min(low[1]).min(low[2].min(low[3]));
            if low.simd_lt(f32x4::splat(FLUSH_BELOW)).any()
                && flush_would_change(
                    &heard,
                    start,
                    (keep, damp),
                    &input[4 * q..4 * q + 4],
                    &feedback,
                )
            {
                stores = start;
                for j in 0..4 {
                    let i = f32x4::splat(input[4 * q + j]);
                    for g in 0..4 {
                        stores[g] = flush4(heard[g][j] * keep + stores[g] * damp);
                        written[g][j] = flush4(i + stores[g] * feedback[g]);
                    }
                }
            }
            for (g, w) in written.into_iter().enumerate() {
                for (k, w) in f32x4::transpose(w).into_iter().enumerate() {
                    quads[4 * g + k][q] = w.to_array();
                }
            }
        }
        for t in whole..n {
            for (g, store) in stores.iter_mut().enumerate() {
                let heard = f32x4::new(std::array::from_fn(|k| lines[4 * g + k][t]));
                for y in heard.as_array() {
                    out[g / 2][t] += *y;
                }
                *store = flush4(heard * keep + *store * damp);
                let written = flush4(f32x4::splat(input[t]) + *store * feedback[g]);
                for (k, w) in written.as_array().iter().enumerate() {
                    lines[4 * g + k][t] = *w;
                }
            }
        }
        for (c, (line, row)) in self
            .state
            .combs
            .iter_mut()
            .zip(self.staged.iter())
            .enumerate()
        {
            line.store = stores[c / 4].as_array()[c % 4];
            if line.at + n <= line.buf.len() {
                line.at = (line.at + n) % line.buf.len();
            } else {
                line.write(&row[..n]);
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn frame_by_frame(r: &mut Reverb, block: &mut [f32]) {
        let (wet, dry) = (r.spec.mix as f32, 1.0 - r.spec.mix as f32);
        let damp = r.damp;
        for frame in block.as_chunks_mut::<2>().0 {
            let input = (frame[0] + frame[1]) * INPUT;
            for (ch, sample) in frame.iter_mut().enumerate() {
                let mut out = 0.0f32;
                for (c, line) in r.state.combs[ch * 8..ch * 8 + 8].iter_mut().enumerate() {
                    let y = line.buf[line.at];
                    line.store = flush(y * (1.0 - damp) + line.store * damp);
                    line.buf[line.at] = flush(input + line.store * r.feedback[ch * 8 + c]);
                    line.at = (line.at + 1) % line.buf.len();
                    out += y;
                }
                for line in r.state.allpasses[ch * 4..ch * 4 + 4].iter_mut() {
                    let b = line.buf[line.at];
                    let y = b - out;
                    line.buf[line.at] = flush(out + b * ALLPASS_FEEDBACK);
                    line.at = (line.at + 1) % line.buf.len();
                    out = y;
                }
                *sample = *sample * dry + out * wet;
            }
        }
    }

    fn clicks_and_noise(frames: usize, seed: u32) -> Vec<f32> {
        let mut x = seed;
        (0..2 * frames)
            .map(|i| {
                x = x.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                let noise = (x >> 8) as f32 / (1 << 24) as f32 - 0.5;
                if (i / 2) % 4_410 == 0 {
                    0.5
                } else {
                    noise * 0.1
                }
            })
            .collect()
    }

    #[test]
    fn runs_give_the_frame_by_frame_samples_and_state_bit_for_bit() {
        for (spec, rate) in [0.8, 0.05, 1.0].into_iter().flat_map(|size| {
            let spec = Spec {
                decay: 2.5,
                size,
                damping: 0.6,
                mix: 0.35,
            };
            [44_100, 48_000, 96_000].map(|rate| (spec, rate))
        }) {
            let (mut runs, mut frames) = (Reverb::new(spec, rate), Reverb::new(spec, rate));
            for (k, len) in [1, 7, 64, 333, 4_096, 48_000].into_iter().enumerate() {
                let input = clicks_and_noise(len, k as u32 + rate as u32);
                let (mut a, mut b) = (input.clone(), input);
                runs.process(&mut a);
                frame_by_frame(&mut frames, &mut b);
                let bits = |v: &[f32]| v.iter().map(|x| x.to_bits()).collect::<Vec<_>>();
                assert_eq!(bits(&a), bits(&b), "{rate} Hz, block {k} of {len} frames");
                let lines = |r: &Reverb| {
                    r.state
                        .combs
                        .iter()
                        .chain(&r.state.allpasses)
                        .map(|l| (l.at, l.store.to_bits(), bits(&l.buf)))
                        .collect::<Vec<_>>()
                };
                assert_eq!(
                    lines(&runs),
                    lines(&frames),
                    "{rate} Hz, state after block {k}"
                );
            }
        }
    }

    #[test]
    fn packed_state_reads_back_bit_for_bit_and_refuses_what_it_did_not_write() {
        let spec = Spec {
            decay: 2.5,
            size: 0.8,
            damping: 0.6,
            mix: 0.35,
        };
        let mut r = Reverb::new(spec, 48_000);
        r.process(&mut clicks_and_noise(30_000, 7));
        let bytes = r.state.to_bytes();
        let back = State::from_bytes(&bytes).expect("its own bytes");
        let lines = |s: &State| {
            s.combs
                .iter()
                .chain(&s.allpasses)
                .map(|l| {
                    (
                        l.at,
                        l.store.to_bits(),
                        l.buf.iter().map(|x| x.to_bits()).collect::<Vec<_>>(),
                    )
                })
                .collect::<Vec<_>>()
        };
        assert_eq!(lines(&back), lines(&r.state));
        assert_eq!(back.to_bytes(), bytes);
        assert!(
            State::from_bytes(&bytes[..bytes.len() - 1]).is_none(),
            "a cut checkpoint"
        );
        assert!(
            State::from_bytes(&[bytes.as_slice(), &[0]].concat()).is_none(),
            "a trailing byte"
        );
        let mut huge = bytes.clone();
        huge[8..12].copy_from_slice(&u32::MAX.to_le_bytes());
        assert!(
            State::from_bytes(&huge).is_none(),
            "a line longer than the bytes"
        );
    }

    #[test]
    fn packed_state_refuses_a_non_finite_sample_or_store() {
        let spec = Spec {
            decay: 0.2,
            size: 0.1,
            damping: 0.5,
            mix: 0.5,
        };
        let mut r = Reverb::new(spec, 8_000);
        r.process(&mut clicks_and_noise(2_000, 3));
        let bytes = r.state.to_bytes();
        assert!(State::from_bytes(&bytes).is_some(), "its own finite bytes");
        let last = bytes.len() - 4;
        for (at, x) in [
            (16, f32::NAN),
            (20, f32::INFINITY),
            (last, f32::NEG_INFINITY),
        ] {
            let mut bad = bytes.clone();
            bad[at..at + 4].copy_from_slice(&x.to_le_bytes());
            assert!(State::from_bytes(&bad).is_none(), "{x} at byte {at}");
            let text = json!(deep_canvas::base64::encode(&bad));
            assert!(
                State::from_json(&text).is_none(),
                "{x} at byte {at} through JSON"
            );
        }
    }

    #[test]
    fn an_impulse_then_five_seconds_of_silence_leaves_no_subnormal_in_output_or_state() {
        let spec = Spec {
            decay: 0.2,
            size: 1.0,
            damping: 0.5,
            mix: 0.5,
        };
        let mut r = Reverb::new(spec, 44_100);
        let mut input = vec![0f32; 2 * 5 * 44_100];
        input[..2].copy_from_slice(&[1.0, 1.0]);
        let (mut heard, mut held) = (0, 0);
        for block in input.chunks_mut(2 * 4_096) {
            r.process(block);
            heard += block.iter().filter(|x| x.is_subnormal()).count();
            let lines = r.state.combs.iter().chain(&r.state.allpasses);
            held += lines
                .flat_map(|l| l.buf.iter().chain([&l.store]))
                .filter(|x| x.is_subnormal())
                .count();
        }
        assert_eq!(
            (heard, held),
            (0, 0),
            "subnormals in the output and the state"
        );
    }

    #[test]
    fn a_tail_decaying_past_the_flush_gives_the_frame_by_frame_samples_and_state_bit_for_bit() {
        let spec = Spec {
            decay: 0.2,
            size: 1.0,
            damping: 0.5,
            mix: 0.5,
        };
        let (mut runs, mut frames) = (Reverb::new(spec, 44_100), Reverb::new(spec, 44_100));
        let mut input = vec![0f32; 2 * 5 * 44_100];
        input[..2].copy_from_slice(&[1.0, 1.0]);
        let (mut a, mut b) = (input.clone(), input);
        for block in a.chunks_mut(2 * 4_096) {
            runs.process(block);
        }
        frame_by_frame(&mut frames, &mut b);
        let bits = |v: &[f32]| v.iter().map(|x| x.to_bits()).collect::<Vec<_>>();
        assert_eq!(bits(&a), bits(&b), "samples");
        let lines = |r: &Reverb| {
            r.state
                .combs
                .iter()
                .chain(&r.state.allpasses)
                .map(|l| (l.at, l.store.to_bits(), bits(&l.buf)))
                .collect::<Vec<_>>()
        };
        assert_eq!(lines(&runs), lines(&frames), "state");
        let flushed = frames
            .state
            .combs
            .iter()
            .all(|l| l.store == 0.0 && l.buf.iter().all(|x| *x == 0.0));
        assert!(flushed, "the reference tail never reached the flush");
    }
}
