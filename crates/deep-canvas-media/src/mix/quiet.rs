use super::*;
use crate::analysis::loudness::TAPS;

impl Gain {
    fn most(&self) -> f64 {
        match self {
            Gain::Db(db) => amp(*db),
            Gain::Keys(keys) if keys.is_empty() => 1.0,
            Gain::Keys(keys) => keys.iter().map(|k| amp(k.1)).fold(0.0, f64::max),
        }
    }
}

impl Source {
    fn most(&self) -> f64 {
        let s = &self.samples;
        (0..s.count())
            .map(|i| f64::from(s.at(i).abs()))
            .fold(0.0, f64::max)
    }
}

impl Player {
    pub(super) fn quiet_start(&self, sample: i64) -> Option<(i64, i64)> {
        let plain = self.units.is_empty()
            && self.synths.is_empty()
            && self.added.is_empty()
            && self.power.is_none()
            && self.mix.strips.iter().all(|s| {
                s.emitter.as_ref().is_none_or(|e| {
                    e.air.is_none() && e.distance.reference >= 0.0 && e.cone.outer_gain >= 0.0
                })
            })
            && self.mix.buses.iter().all(|b| b.duck.is_none());
        if !plain {
            return None;
        }
        let loudest = *self.loudest.get_or_init(|| self.loudest_mix()) * self.delivery.abs();
        if !self.end.never_cuts(loudest) {
            return None;
        }
        let held: i64 = self.edges.lengths.iter().sum();
        let earliest = (sample - self.edges.lead - held).div_euclid(BLOCK);
        let filled = earliest + (self.edges.lead + held + BLOCK - 1).div_euclid(BLOCK) + 1;
        let target = sample.div_euclid(BLOCK);
        let from = (earliest..target)
            .find(|&k| !self.silent(k))
            .unwrap_or(target);
        (earliest > 0).then_some((from, filled))
    }

    fn silent(&self, k: i64) -> bool {
        let step = self.mix.step();
        self.mix.strips.iter().all(|s| {
            let t0 = (k * BLOCK - self.edges.strips[s.bus]) * step;
            let t1 = t0 + (BLOCK - 1) * step;
            s.start + s.span <= t0
                || s.start > t1
                || s.disabled.iter().any(|(a, b)| *a <= t0 && t1 < *b)
        })
    }

    fn reach(&self, s: &Strip) -> f64 {
        let mix = &self.mix;
        let src = &s.source;
        let step = mix.step();
        let whole = |v: i64| v.rem_euclid(step) == 0;
        let on_frames = s.ramp.is_none()
            && s.rate.0 == s.rate.1
            && s.rate.0 > 0
            && src.rate == mix.rate
            && FLICKS % mix.rate == 0
            && whole(s.start)
            && whole(s.r#in)
            && src.loop_region.is_none_or(|(a, b)| whole(a) && whole(b));
        if !on_frames {
            return src.most() * self.end.spread();
        }
        let frames = src.frames();
        let (ls, le) = src
            .loop_region
            .map_or((0, frames), |(a, b)| (a / step, b / step));
        let looped = s.looped && le > ls;
        let head = if looped { le } else { frames };
        let tail = if looped {
            (le - ls) * (TAPS as i64 / (le - ls) + 2)
        } else {
            0
        };
        let path = move |i: i64| {
            src.frame(if i < head {
                i
            } else {
                ls + (i - head) % (le - ls)
            })
        };
        let along = |pick: fn((f32, f32)) -> f32| {
            self.end
                .reach((0..head + tail).map(move |i| f64::from(pick(path(i)))))
        };
        if src.channels == 1 {
            along(|f| f.0)
        } else if s.emitter.is_some() {
            along(|f| (f.0 + f.1) * 0.5)
        } else {
            along(|f| f.0).max(along(|f| f.1))
        }
    }

    fn loudest_mix(&self) -> f64 {
        let mix = &self.mix;
        let mut into = vec![0.0f64; mix.buses.len()];
        for s in &mix.strips {
            let pan = match &s.emitter {
                Some(e) => e.cone.outer_gain.max(1.0),
                None if s.source.channels > 1 && s.pan != 0.0 => 2.0,
                None => 1.0,
            };
            into[s.bus] += self.reach(s) * s.gain.most() * pan;
        }
        for &b in &mix.order {
            let bus = &mix.buses[b];
            let pre = into[b];
            let post = if bus.mute {
                0.0
            } else {
                pre * amp(bus.gain_db) * if bus.pan == 0.0 { 1.0 } else { 2.0 }
            };
            if let Some(o) = bus.out {
                into[o] += post;
            }
            for send in &bus.sends {
                let tap = if send.pre { pre.max(post) } else { post };
                into[send.to] += tap * amp(send.gain_db);
            }
            if bus.out.is_none() {
                into[b] = post;
            }
        }
        into[mix.master]
    }
}
