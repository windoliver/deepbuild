use super::*;

pub struct Reading {
    pub t: i64,
    pub pitch: f64,
    pub gain: f64,
    pub pan: f64,
    pub sends: Vec<(usize, f64)>,
}

pub(super) struct Warp {
    w0: f64,
    from: i64,
    p0: f64,
    p1: f64,
    step: i64,
}

impl Warp {
    fn travelled(&self, i: i64) -> f64 {
        let i = i as f64;
        i * self.p0 + (self.p1 - self.p0) * i * (i - 1.0) / (2.0 * BLOCK as f64)
    }

    pub(super) fn rel(&self, i: i64) -> i64 {
        let w = self.w0 + self.step as f64 * (self.travelled(i) - self.travelled(self.from));
        w.round() as i64
    }

    fn next(&self) -> f64 {
        self.w0 + self.step as f64 * (self.travelled(BLOCK) - self.travelled(self.from))
    }
}

impl Player {
    fn behind(&self) -> i64 {
        self.planted
            .doppler_frame
            .unwrap_or(BLOCK * self.mix.step())
    }

    pub(super) fn pitch(&self, e: &Emit, t: i64) -> f64 {
        let Some(d) = &e.doppler else {
            return 1.0;
        };
        let back = self.behind();
        let (now, before) = ((e.place)(t), (e.place)(t - back));
        let seconds = (BLOCK * self.mix.step()) as f64 / FLICKS as f64;
        emitter::doppler_ratio(
            d,
            (now.source, before.source),
            (now.listener, before.listener),
            seconds,
        )
    }

    fn block_warp(&self, s: &Strip, e: &Emit, t0: i64, w0: Option<f64>) -> Warp {
        let step = self.mix.step();
        let from = if s.start > t0 {
            (s.start - t0 + step - 1).div_euclid(step)
        } else {
            0
        };
        Warp {
            w0: w0.unwrap_or((t0 + from * step - s.start) as f64),
            from,
            p0: self.pitch(e, t0),
            p1: self.pitch(e, t0 + BLOCK * step),
            step,
        }
    }

    pub(super) fn warp(&mut self, strip: usize, s: &Strip, e: &Emit, t0: i64) -> Option<Warp> {
        e.doppler?;
        let length = BLOCK * self.mix.step();
        let restarted = self.planted.warp_restarts_at_seek && t0 > s.start;
        let w0 = self.warps.remove(&(strip, t0)).or_else(|| {
            if restarted {
                return Some((t0 - s.start) as f64);
            }
            let blocks = if t0 > s.start {
                (t0 - s.start + length - 1).div_euclid(length)
            } else {
                0
            };
            let first = t0 - blocks * length;
            (blocks > 0).then(|| {
                (0..blocks).fold(None, |w, j| {
                    Some(self.block_warp(s, e, first + j * length, w).next())
                })
            })?
        });
        let warp = self.block_warp(s, e, t0, w0);
        self.warps.insert((strip, t0 + length), warp.next());
        Some(warp)
    }

    pub(super) fn each_sample(&self, e: &Emit, t0: i64) {
        if !self.planted.spatial_each_sample {
            return;
        }
        let step = self.mix.step();
        for i in 0..BLOCK {
            std::hint::black_box((self.pitch(e, t0 + i * step), self.sends_at(e, t0 + i * step)));
        }
    }

    fn sends_at(&self, e: &Emit, t: i64) -> Vec<(usize, f64)> {
        let p = (e.place)(t);
        let at = if self.planted.zones_at_listener {
            p.listener
        } else {
            p.source
        };
        emitter::zone_sends(&e.zones, at)
    }

    pub(super) fn zone_sends(&mut self, e: &Emit, t0: i64) {
        let end = t0 + BLOCK * self.mix.step();
        let (a, b) = (self.sends_at(e, t0), self.sends_at(e, end));
        let gain = |v: &[(usize, f64)], bus: usize| {
            v.iter().find(|(b, _)| *b == bus).map_or(0.0, |(_, g)| *g)
        };
        let mut buses: Vec<usize> = a.iter().chain(&b).map(|(bus, _)| *bus).collect();
        buses.sort_unstable();
        buses.dedup();
        for bus in buses.into_iter().filter(|bus| *bus < self.buses.len()) {
            let (g0, g1) = (gain(&a, bus), gain(&b, bus));
            let frames = self.buses[bus].as_chunks_mut::<2>().0;
            for (i, (o, x)) in frames
                .iter_mut()
                .zip(self.voice.as_chunks::<2>().0)
                .enumerate()
            {
                let g = g0 + (g1 - g0) * (i as f64 / BLOCK as f64);
                o[0] += (f64::from(x[0]) * g) as f32;
                o[1] += (f64::from(x[1]) * g) as f32;
            }
        }
    }

    pub fn mix(&self) -> &Mix {
        &self.mix
    }

    pub fn readings(&self, strip: usize) -> Vec<Reading> {
        let Some(s) = self.mix.strips.get(strip) else {
            return Vec::new();
        };
        let Some(e) = &s.emitter else {
            return Vec::new();
        };
        let length = BLOCK * self.mix.step();
        let first = s.start.div_euclid(length);
        let last = (s.start + s.span + length - 1).div_euclid(length);
        (first..last)
            .map(|k| {
                let t = k * length;
                let heard = self.heard(e, t);
                Reading {
                    t,
                    pitch: self.pitch(e, t),
                    gain: heard.gain,
                    pan: heard.pan,
                    sends: self.sends_at(e, t + length),
                }
            })
            .collect()
    }
}
