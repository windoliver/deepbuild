use serde_json::{json, Map, Value};

use super::*;
use crate::emitter::{Doppler, Zone};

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

impl Strip {
    pub(super) fn read_warped(&self, rel: i64, warped: bool) -> (f32, f32) {
        let src = self.source_at(rel);
        if warped && !self.looped && src >= self.out {
            return (0.0, 0.0);
        }
        self.source.read(src)
    }
}

impl Player {
    pub(super) fn spatial_of(&self, s: &Strip) -> Option<Spatial> {
        self.mix.spatial.get(&s.id).cloned()
    }

    pub(super) fn pitch(&self, e: &Emit, d: &Doppler, t: i64) -> f64 {
        let length = BLOCK * self.mix.step();
        let back = self.planted.doppler_frame.unwrap_or(length);
        let (now, before) = ((e.place)(t), (e.place)(t - back));
        let seconds = length as f64 / FLICKS as f64;
        emitter::doppler_ratio(
            d,
            (now.source, before.source),
            (now.listener, before.listener),
            seconds,
        )
    }

    fn block_warp(
        &self,
        s: &Strip,
        e: &Emit,
        d: &Doppler,
        t0: i64,
        w0: Option<f64>,
        p0: Option<f64>,
    ) -> Warp {
        let step = self.mix.step();
        let from = if s.start > t0 {
            (s.start - t0 + step - 1).div_euclid(step)
        } else {
            0
        };
        Warp {
            w0: w0.unwrap_or((t0 + from * step - s.start) as f64),
            from,
            p0: p0.unwrap_or_else(|| self.pitch(e, d, t0)),
            p1: self.pitch(e, d, t0 + BLOCK * step),
            step,
        }
    }

    pub(super) fn warp(&mut self, s: &Strip, e: &Emit, d: &Doppler, t0: i64) -> Warp {
        let length = BLOCK * self.mix.step();
        let cached = self.warps.remove(&(s.id.clone(), s.start, t0));
        let (w0, p0) = match cached {
            Some((w, p)) => (Some(w), Some(p)),
            None if self.planted.warp_restarts_at_seek && t0 > s.start => {
                (Some((t0 - s.start) as f64), None)
            }
            None => {
                let blocks = if t0 > s.start {
                    (t0 - s.start + length - 1).div_euclid(length)
                } else {
                    0
                };
                let first = t0 - blocks * length;
                (0..blocks).fold((None, None), |(w, p), j| {
                    let b = self.block_warp(s, e, d, first + j * length, w, p);
                    (Some(b.next()), Some(b.p1))
                })
            }
        };
        let warp = self.block_warp(s, e, d, t0, w0, p0);
        self.warps
            .insert((s.id.clone(), s.start, t0 + length), (warp.next(), warp.p1));
        warp
    }

    pub(super) fn each_sample(&self, e: &Emit, sp: &Spatial, t0: i64) {
        if !self.planted.spatial_each_sample {
            return;
        }
        let step = self.mix.step();
        for i in 0..BLOCK {
            let t = t0 + i * step;
            let pitch = sp.doppler.as_ref().map(|d| self.pitch(e, d, t));
            std::hint::black_box((pitch, self.sends_at(e, &sp.zones, t)));
        }
    }

    fn sends_at(&self, e: &Emit, zones: &[Zone], t: i64) -> Vec<(usize, f64)> {
        let p = (e.place)(t);
        let at = if self.planted.zones_at_listener {
            p.listener
        } else {
            p.source
        };
        emitter::zone_sends(zones, at)
    }

    pub(super) fn zone_sends(&mut self, e: &Emit, zones: &[Zone], t0: i64) {
        let end = t0 + BLOCK * self.mix.step();
        let (a, b) = (self.sends_at(e, zones, t0), self.sends_at(e, zones, end));
        let gain = |v: &[(usize, f64)], bus: usize| {
            v.iter().find(|(b, _)| *b == bus).map_or(0.0, |(_, g)| *g)
        };
        let mut buses: Vec<usize> = a.iter().chain(&b).map(|(bus, _)| *bus).collect();
        buses.sort_unstable();
        buses.dedup();
        buses.retain(|bus| *bus < self.buses.len());
        for bus in buses {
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

    pub fn readings(&self, strip: usize, spans: &[(i64, i64)]) -> Vec<Reading> {
        let Some(s) = self.mix.strips.get(strip) else {
            return Vec::new();
        };
        let Some(e) = &s.emitter else {
            return Vec::new();
        };
        let sp = self.spatial_of(s);
        let length = BLOCK * self.mix.step();
        let end = s.start.saturating_add(s.span);
        let mut blocks = std::collections::BTreeSet::new();
        for &(from, to) in spans {
            let (from, to) = (from.max(s.start), to.min(end));
            if from < to {
                blocks.extend(from.div_euclid(length)..=(to - 1).div_euclid(length));
            }
        }
        blocks
            .into_iter()
            .map(|k| {
                let t = k * length;
                let heard = self.heard(e, t);
                let doppler = sp.as_ref().and_then(|p| p.doppler.as_ref());
                Reading {
                    t,
                    pitch: doppler.map_or(1.0, |d| self.pitch(e, d, t)),
                    gain: heard.gain,
                    pan: heard.pan,
                    sends: sp
                        .as_ref()
                        .map_or_else(Vec::new, |p| self.sends_at(e, &p.zones, t + length)),
                }
            })
            .collect()
    }

    pub fn rows(&self, strip: usize, spans: &[(i64, i64)]) -> Value {
        self.readings(strip, spans)
            .into_iter()
            .map(|r| {
                let sends: Map<String, Value> = (r.sends.iter())
                    .filter(|(_, g)| *g > 0.0)
                    .map(|(b, g)| (self.mix.buses[*b].id.clone(), json!(20.0 * ops::log10(*g))))
                    .collect();
                json!({"t": r.t, "pitch": r.pitch, "gain": r.gain, "pan": r.pan, "sends": sends})
            })
            .collect()
    }

    pub fn emitter_rows(&self, voiced: &[String], spans: &[(i64, i64)]) -> Map<String, Value> {
        let mut emitters = Map::new();
        for (i, s) in self.mix.strips.iter().enumerate() {
            if let Some(e) = s.emitter.as_ref().filter(|_| !voiced.contains(&s.id)) {
                let rows = emitters.entry(e.id.clone());
                rows.or_insert_with(|| self.rows(i, spans));
            }
        }
        emitters
    }

    pub fn voice_rows(&self, voice: &str, spans: &[(i64, i64)]) -> Option<Value> {
        let mut strips = self.mix.strips.iter();
        let at = strips.position(|s| s.id == voice)?;
        self.mix.strips[at].emitter.as_ref()?;
        Some(self.rows(at, spans))
    }
}
