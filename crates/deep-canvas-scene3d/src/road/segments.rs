use std::sync::{Arc, Mutex};

use deep_canvas::schedule::{Hasher, Key};

use super::joint::Run;
use super::lay::{Profile, Spot, RAMP};
use super::{Bank, Plan};
use crate::builders::Fault;
use crate::geom::V3;

const FINEST: u32 = 12;
const ROOM: f64 = 1e-9;

#[derive(Clone, Copy, Debug)]
pub(crate) struct Cut {
    pub s: f64,
    pub spot: Spot,
}

#[derive(Debug)]
pub(crate) struct Laid {
    pub rings: Vec<Profile>,
    pub crossing: Vec<bool>,
    pub ends: [bool; 2],
}

struct Stretch {
    from: Spot,
    to: Spot,
    ends: [bool; 2],
    stops: Vec<Spot>,
}

// cache: entries 512 segments, bytes 512 × 4,096 rings of 400 bytes each at most
static LAID: Mutex<Vec<(Key, Arc<Vec<Laid>>)>> = Mutex::new(Vec::new());
const KEPT: usize = 512;
const LONGEST: usize = 4096;

fn index(spot: Spot) -> f64 {
    spot.span as f64 + spot.t
}

fn bits(h: &mut Hasher, numbers: impl IntoIterator<Item = f64>) {
    let bytes: Vec<u8> = numbers
        .into_iter()
        .flat_map(|x| (x + 0.0).to_bits().to_le_bytes())
        .collect();
    h.bytes(&bytes);
}

impl Plan {
    fn cut(&self, line: usize, at: f64) -> Cut {
        let spans = self.lines[line].curve.spans.len();
        let span = (at.floor() as usize).min(spans - 1);
        let spot = Spot {
            span,
            t: at - span as f64,
        };
        let s = self.reached(line, spot);
        Cut { s, spot }
    }

    pub(super) fn cuts(&self, line: usize) -> Vec<Cut> {
        let length = self.length(line);
        let spans = self.lines[line].curve.spans.len() as f64;
        let n = (length / self.segment * (1.0 - ROOM)).ceil().max(1.0) as usize;
        let share = |k: usize| k as f64 / n as f64;
        let reached = |k: usize| self.spot(line, length * share(k));
        let whole = |inner: &dyn Fn(usize) -> f64| -> Vec<Cut> {
            (0..=n)
                .map(|k| match k {
                    0 => 0.0,
                    k if k == n => spans,
                    k => inner(k),
                })
                .map(|at| self.cut(line, at))
                .collect()
        };
        let fits = |cuts: &Vec<Cut>| {
            cuts.windows(2).all(|w| {
                let long = w[1].s - w[0].s;
                long > 0.0 && long <= self.segment * (1.0 + ROOM)
            })
        };
        let even = whole(&|k| spans * share(k));
        if fits(&even) {
            return even;
        }
        (0..=FINEST)
            .map(|level| {
                let parts = f64::from(1u32 << level);
                whole(&|k| (index(reached(k)) * parts).round() / parts)
            })
            .find(fits)
            .unwrap_or_else(|| whole(&|k| index(reached(k))))
    }

    fn stretches(&self, line: usize, cuts: &[Cut], runs: &[Run]) -> Vec<Stretch> {
        let (from, to) = (cuts[0], cuts[1]);
        let mut out = Vec::new();
        for run in runs {
            let first = if run.from.1 > from.spot {
                run.from.1
            } else {
                from.spot
            };
            let last = if run.to.1 < to.spot {
                run.to.1
            } else {
                to.spot
            };
            if index(last) - index(first) <= ROOM {
                continue;
            }
            let zones = self.crossed(line).flat_map(|(centre, half)| {
                [-half - RAMP, -half, half, half + RAMP].map(|d| centre + d)
            });
            let stops = zones
                .filter(|s| (0.0..=self.length(line)).contains(s))
                .map(|s| self.spot(line, s))
                .filter(|s| *s > first && *s < last)
                .collect();
            out.push(Stretch {
                from: first,
                to: last,
                ends: [
                    run.ends[0] && first == run.from.1,
                    run.ends[1] && last == run.to.1,
                ],
                stops,
            });
        }
        out
    }

    fn key(&self, line: usize, k: usize, cuts: &[Cut], stretches: &[Stretch]) -> Key {
        let l = &self.lines[line];
        let c = &l.curve;
        let (from, to) = (cuts[k], cuts[k + 1]);
        let first = from.spot.span;
        let last = match to.spot.t > 0.0 {
            true => to.spot.span,
            false => to.spot.span - 1,
        };
        let mut h = Hasher::new("scene3d.road.segment");
        let w = &l.wide;
        bits(&mut h, [w.half, w.kerb, w.rise, w.pave]);
        h.int(i64::from(self.inner_edge));
        match &self.bank {
            Bank::Even(slope) => bits(&mut h, [*slope]),
            Bank::Over(_, text) => {
                h.text(text);
                bits(&mut h, [from.s, to.s, c.length]);
            }
        }
        bits(
            &mut h,
            c.spans[first..=last].iter().flatten().flatten().copied(),
        );
        let wrapped = |span: usize, by: usize| (span + by) % c.spans.len();
        let beside: [Option<V3>; 2] = [
            (first > 0 || c.closed).then(|| c.on_span(wrapped(first, c.spans.len() - 1), 1.0).1),
            (last + 1 < c.spans.len() || c.closed).then(|| c.on_span(wrapped(last, 1), 0.0).1),
        ];
        bits(&mut h, beside.into_iter().flatten().flatten());
        let near = [k.saturating_sub(1), (k + 2).min(cuts.len() - 1)].map(|k| index(cuts[k].spot));
        let ends_line = k + 2 >= cuts.len() - 1;
        let starts = c.spans.iter().enumerate();
        let held = starts.filter(|(i, _)| (near[0]..near[1]).contains(&(*i as f64)));
        bits(&mut h, held.flat_map(|(_, b)| b[0]));
        if ends_line {
            bits(&mut h, c.spans[c.spans.len() - 1][3]);
        }
        let spot = |s: &Spot| [s.span as f64 - first as f64, s.t];
        bits(&mut h, [spot(&from.spot), spot(&to.spot)].concat());
        for s in stretches {
            bits(&mut h, [spot(&s.from), spot(&s.to)].concat());
            h.bytes(&s.ends.map(u8::from));
            bits(&mut h, s.stops.iter().flat_map(spot));
        }
        for (centre, half) in self.crossed(line) {
            if centre + half + RAMP > from.s && centre - half - RAMP < to.s {
                bits(&mut h, [centre, half, from.s, to.s]);
            }
        }
        h.finish()
    }

    fn laid(&self, line: usize, stretches: &[Stretch]) -> Result<Vec<Laid>, Fault> {
        stretches
            .iter()
            .map(|s| {
                let rings = self.rings(line, s.from, s.to, &s.stops)?;
                let crossing = rings
                    .windows(2)
                    .map(|w| {
                        let mid = (w[0].s + w[1].s) / 2.0;
                        let mut zones = self.crossed(line);
                        zones.any(|(centre, half)| (mid - centre).abs() < half)
                    })
                    .collect();
                Ok(Laid {
                    rings: rings.iter().map(|r| r.profile).collect(),
                    crossing,
                    ends: s.ends,
                })
            })
            .collect()
    }

    pub(super) fn segment(
        &self,
        line: usize,
        k: usize,
        cuts: &[Cut],
        runs: &[Run],
    ) -> Result<(Key, Arc<Vec<Laid>>), Fault> {
        let stretches = self.stretches(line, &cuts[k..=k + 1], runs);
        let key = self.key(line, k, cuts, &stretches);
        let held = |kept: &Vec<(Key, Arc<Vec<Laid>>)>| {
            let found = kept.iter().find(|(k, _)| *k == key);
            found.map(|(_, l)| l.clone())
        };
        if let Some(laid) = held(&LAID.lock().unwrap_or_else(|e| e.into_inner())) {
            return Ok((key, laid));
        }
        let laid = Arc::new(self.laid(line, &stretches)?);
        if laid.iter().map(|l| l.rings.len()).sum::<usize>() <= LONGEST {
            let mut kept = LAID.lock().unwrap_or_else(|e| e.into_inner());
            if held(&kept).is_none() {
                kept.truncate(KEPT - 1);
                kept.insert(0, (key, laid.clone()));
            }
        }
        Ok((key, laid))
    }
}
