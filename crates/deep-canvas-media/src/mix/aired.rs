use super::player::Heard;
use super::{Aired, Edges, Emit, Player, Strip, BLOCK};
use crate::air::{self, Air, Coefficients, Filter};
use crate::emitter::{self, Doppler};

impl Player {
    pub(super) fn keep_air_of(&mut self, strips: &[Strip]) {
        let own = self.mix.strips.len();
        let kept: Vec<Aired> = strips
            .iter()
            .enumerate()
            .map(|(j, s)| {
                if !s.emitter.as_ref().is_some_and(|e| e.air.is_some()) {
                    return Aired::default();
                }
                let same_place = self.added.get(j).is_some_and(|a| a.id == s.id);
                let was = if same_place {
                    Some(j)
                } else {
                    self.added.iter().position(|a| a.id == s.id)
                };
                was.and_then(|j| self.air.get(own + j).copied())
                    .unwrap_or_default()
            })
            .collect();
        self.air.truncate(own);
        self.air.resize(own, Aired::default());
        self.air.extend(kept);
    }

    pub(super) fn air_sounding(&self) -> Vec<(usize, Aired)> {
        let silent = Aired::default();
        let states = self.air.iter().enumerate();
        states
            .filter(|(_, state)| **state != silent)
            .map(|(strip, state)| (strip, *state))
            .collect()
    }

    fn cutoff(&self, lowpass: &air::Lowpass, heard: &Heard) -> Coefficients {
        let hertz = if self.planted.air_cutoff_linear_in_hertz {
            lowpass.cutoff_linear_in_hertz(heard.metres)
        } else {
            lowpass.cutoff(heard.metres)
        };
        let dulled = self.planted.air_dulls_behind && heard.behind;
        air::coefficients(if dulled { hertz / 2.0 } else { hertz }, self.mix.rate)
    }

    fn air_pass(
        &mut self,
        s: &Strip,
        doppler: Option<&Doppler>,
        air: &Air,
        t0: i64,
        synth: Option<usize>,
        filter: &mut Filter,
    ) -> Option<(Heard, Heard)> {
        let step = self.mix.step();
        let end = t0 + BLOCK * step;
        if s.start + s.span <= t0 || s.start >= end {
            return None;
        }
        if s.start >= t0 {
            *filter = Filter::default();
        }
        let fades = s.fade_lengths();
        let e = s.emitter.as_ref()?;
        let warp = match (doppler, synth) {
            (Some(d), None) => Some(self.warp(s, e, d, t0)),
            _ => None,
        };
        let (a, b) = (self.heard(e, t0), self.heard(e, end));
        let cut = air
            .lowpass
            .map(|l| (self.cutoff(&l, &a), self.cutoff(&l, &b)));
        let mono = s.source.channels == 1;
        for i in 0..BLOCK {
            let at = 2 * i as usize;
            self.voice[at] = 0.0;
            self.voice[at + 1] = 0.0;
            let t = t0 + i * step;
            let gain_t = if self.planted.holds_gain_per_block {
                t0
            } else {
                t
            };
            let env = s.envelope(t, gain_t, fades);
            if env == 0.0 {
                continue;
            }
            let x = i as f64 / BLOCK as f64;
            let dry = match synth {
                Some(live) => f64::from(self.synths[live].1.out[i as usize] as f32),
                None => {
                    let (l, r) = s
                        .source
                        .read(s.source_at(warp.as_ref().map_or(t - s.start, |w| w.rel(i))));
                    f64::from(if mono { l } else { (l + r) * 0.5 })
                }
            };
            let m = match &cut {
                Some((from, to)) if from == to => filter.run(from, dry),
                Some((from, to)) => filter.run(&air::between(from, to, x), dry),
                None => dry,
            };
            let g = env * (a.gain + (b.gain - a.gain) * x);
            let (pl, pr) = emitter::pan_gains(a.pan + (b.pan - a.pan) * x);
            self.voice[at] = (m * pl * g) as f32;
            self.voice[at + 1] = (m * pr * g) as f32;
        }
        if s.start + s.span <= end {
            *filter = Filter::default();
        }
        Some((a, b))
    }

    pub(super) fn aired(
        &mut self,
        strip: usize,
        s: &Strip,
        e: &Emit,
        air: &Air,
        k: i64,
        synth: Option<usize>,
    ) {
        let step = self.mix.step();
        let at = |bus: usize, edges: &Edges| (k * BLOCK - edges.strips[bus]) * step;
        let mut state = self.air.get(strip).copied().unwrap_or_default();
        let sp = self.spatial_of(s);
        if let Some(p) = &sp {
            self.each_sample(e, p, at(s.bus, &self.edges));
        }
        let doppler = sp.as_ref().and_then(|p| p.doppler);
        let doppler = doppler.as_ref();
        let t0 = at(s.bus, &self.edges);
        let mut heard = self.air_pass(s, doppler, air, t0, synth, &mut state.dry);
        if heard.is_some() {
            let around = synth.is_some() && self.planted.synth_around_master;
            let out = if around {
                &mut self.around
            } else {
                &mut self.buses[s.bus]
            };
            for (o, x) in out.iter_mut().zip(&self.voice) {
                *o += x;
            }
            if let Some(p) = sp.as_ref().filter(|p| !p.zones.is_empty()) {
                self.zone_sends(e, &p.zones, t0);
            }
        }
        if let Some(send) = air.send.filter(|send| send.bus < self.buses.len()) {
            if synth.is_none() && at(send.bus, &self.edges) != t0 {
                let sent_t0 = at(send.bus, &self.edges);
                heard = self.air_pass(s, doppler, air, sent_t0, None, &mut state.sent);
            }
            if let Some((a, b)) = heard {
                let (g0, g1) = (send.gain(a.metres), send.gain(b.metres));
                let frames = self.buses[send.bus].as_chunks_mut::<2>().0;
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
        if let Some(slot) = self.air.get_mut(strip) {
            *slot = state;
        }
    }
}
