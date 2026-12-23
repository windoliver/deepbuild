use deep_canvas::ops::{hypot, sqrt};

use super::{bad, Plan, Wide, DEPTH};
use crate::builders::Fault;
use crate::geom::{add, scale, sub, unit, V2, V3};

pub(super) const RAMP: f64 = 1.0;
const STEP: f64 = 16.0;
const OFF_PLAN: f64 = 0.001;
const TWIST: f64 = 0.001;
const OFF_HEIGHT: f64 = 0.000_1;
const HALVINGS: usize = 24;
const SAME: f64 = 1e-6;

#[derive(Clone, Copy, Debug, PartialEq, PartialOrd)]
pub(crate) struct Spot {
    pub span: usize,
    pub t: f64,
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct Section {
    pub at: V3,
    pub across: V2,
    pub stretch: f64,
    pub slope: f64,
    pub lift: f64,
    pub ahead: V3,
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct Side {
    pub edge: V3,
    pub top: V3,
    pub back: V3,
    pub out: V3,
    pub foot: V3,
    pub away: V2,
    pub ahead: V3,
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct Profile {
    pub centre: V3,
    pub sides: [Side; 2],
    pub ahead: V3,
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct Ring {
    pub spot: Spot,
    pub s: f64,
    pub profile: Profile,
}

pub(super) fn plan(p: V3) -> V2 {
    [p[0], p[2]]
}

pub(super) fn apart(a: V3, b: V3) -> f64 {
    hypot(a[0] - b[0], a[2] - b[2])
}

fn level(v: V3) -> V2 {
    let l = hypot(v[0], v[2]);
    [v[0] / l, v[2] / l]
}

impl Section {
    pub fn point(&self, x: f64) -> V3 {
        let r = x * self.stretch;
        [
            self.at[0] + self.across[0] * r,
            self.at[1] - x * self.slope,
            self.at[2] + self.across[1] * r,
        ]
    }

    pub fn turned(&self) -> Section {
        Section {
            across: self.across.map(|x| -x),
            slope: -self.slope,
            ahead: scale(self.ahead, -1.0),
            ..*self
        }
    }

    pub fn moved(&self, d: f64) -> Section {
        let run = hypot(self.ahead[0], self.ahead[2]);
        Section {
            at: add(self.at, scale(self.ahead, d / run)),
            stretch: 1.0,
            ..*self
        }
    }

    pub fn side(&self, right: bool, w: &Wide) -> Side {
        let sign = if right { 1.0 } else { -1.0 };
        let level = |x: f64, y: f64| {
            let p = self.point(sign * x);
            [p[0], y, p[2]]
        };
        let edge = self.point(sign * w.half);
        let top = edge[1] + w.rise * self.lift;
        let tilt = -sign * self.slope * w.pave;
        let back = level(w.half + w.kerb, top);
        let reach = w.reach();
        let out = match w.pave > 0.0 {
            true => level(reach, edge[1] + w.rise + tilt),
            false => back,
        };
        Side {
            edge,
            top: [edge[0], top, edge[2]],
            back,
            out,
            foot: [out[0], edge[1] + tilt - DEPTH, out[2]],
            away: self.across.map(|x| x * sign),
            ahead: self.ahead,
        }
    }

    pub fn profile(&self, w: &Wide) -> Profile {
        Profile {
            centre: self.at,
            sides: [self.side(false, w), self.side(true, w)],
            ahead: self.ahead,
        }
    }
}

impl Side {
    fn points(&self) -> [V3; 5] {
        [self.edge, self.top, self.back, self.out, self.foot]
    }

    pub fn finite(&self) -> bool {
        self.points().iter().flatten().all(|x| x.is_finite())
    }
}

impl Plan {
    pub(super) fn length(&self, line: usize) -> f64 {
        self.lines[line].curve.length
    }

    pub(super) fn spot(&self, line: usize, s: f64) -> Spot {
        let c = &self.lines[line].curve;
        let (span, t) = c.place(s);
        match t >= 1.0 && span + 1 < c.spans.len() {
            true => Spot {
                span: span + 1,
                t: 0.0,
            },
            false => Spot { span, t },
        }
    }

    pub(super) fn reached(&self, line: usize, at: Spot) -> f64 {
        self.lines[line].curve.distance(at.span, at.t)
    }

    pub(super) fn crossed(&self, line: usize) -> impl Iterator<Item = (f64, f64)> + '_ {
        let here = self.placed.iter().filter(move |c| c.0 == line);
        here.map(|(_, centre, half)| (*centre, *half))
    }

    pub(super) fn section(&self, line: usize, at: Spot) -> Section {
        let l = &self.lines[line];
        let c = &l.curve;
        let last = c.spans.len() - 1;
        let at = match c.closed && at.span == last && at.t >= 1.0 {
            true => Spot { span: 0, t: 0.0 },
            false => at,
        };
        let (p, heading) = c.on_span(at.span, at.t);
        let before = match (at.t > 0.0, at.span, c.closed) {
            (true, ..) | (_, 0, false) => heading,
            (_, 0, true) => c.on_span(last, 1.0).1,
            (_, span, _) => c.on_span(span - 1, 1.0).1,
        };
        let (a, b) = (level(before), level(heading));
        let sum = [a[0] + b[0], a[1] + b[1]];
        let long = hypot(sum[0], sum[1]);
        let banks = !matches!(self.bank, super::Bank::Even(_));
        let s = match banks || self.crossed(line).next().is_some() {
            true => self.reached(line, at),
            false => 0.0,
        };
        let slope = self.slope(line, s);
        let raised = match self.inner_edge {
            true => l.wide.half * slope.abs(),
            false => 0.0,
        };
        let lift = self
            .crossed(line)
            .map(|(centre, half)| (((s - centre).abs() - half) / RAMP).clamp(0.0, 1.0))
            .fold(1.0, f64::min);
        Section {
            at: [p[0], p[1] + raised, p[2]],
            across: [-sum[1] / long, sum[0] / long],
            stretch: 2.0 / long,
            slope,
            lift,
            ahead: unit(add(before, heading)),
        }
    }

    pub(super) fn ring(&self, line: usize, spot: Spot) -> Ring {
        let profile = self.section(line, spot).profile(&self.lines[line].wide);
        let s = self.reached(line, spot);
        Ring { spot, s, profile }
    }

    pub(super) fn rings(
        &self,
        line: usize,
        from: Spot,
        to: Spot,
        stops: &[Spot],
    ) -> Result<Vec<Ring>, Fault> {
        let refused = || bad(&format!("lines/{line}/curve"));
        let mut forced: Vec<Spot> = stops.to_vec();
        forced.extend((from.span + 1..=to.span).map(|span| Spot { span, t: 0.0 }));
        forced.retain(|x| *x > from && *x < to);
        forced.sort_by(|a, b| a.span.cmp(&b.span).then(a.t.total_cmp(&b.t)));
        let mut out = vec![self.ring(line, from)];
        for spot in forced.into_iter().chain([to]) {
            let next = self.ring(line, spot);
            let last = out[out.len() - 1];
            if next.s - last.s < SAME {
                if spot == to && out.len() > 1 {
                    out.pop();
                } else {
                    continue;
                }
            }
            let last = out[out.len() - 1];
            self.split(line, [last, next], HALVINGS, &mut out);
            out.push(next);
        }
        for w in out.windows(2) {
            let ahead = add(w[0].profile.ahead, w[1].profile.ahead);
            let on = |p: V3, q: V3| (q[0] - p[0]) * ahead[0] + (q[2] - p[2]) * ahead[2] > 0.0;
            let sides = w[0].profile.sides.iter().zip(&w[1].profile.sides);
            let runs = sides
                .flat_map(|(a, b)| [(a.edge, b.edge), (a.out, b.out)])
                .all(|(p, q)| on(p, q));
            if !runs || !w.iter().all(|r| r.profile.sides.iter().all(Side::finite)) {
                return Err(refused());
            }
        }
        match out.len() > 1 {
            true => Ok(out),
            false => Err(refused()),
        }
    }

    fn split(&self, line: usize, [a, b]: [Ring; 2], left: usize, out: &mut Vec<Ring>) {
        let span = a.spot.span;
        let end = if b.spot.span > span { 1.0 } else { b.spot.t };
        let at = |f: f64| Spot {
            span,
            t: a.spot.t + (end - a.spot.t) * f,
        };
        let near = |s: &Ring| {
            [
                s.profile.centre,
                s.profile.sides[0].out,
                s.profile.sides[1].out,
            ]
        };
        let long = near(&a)
            .iter()
            .zip(near(&b))
            .any(|(p, q)| apart(*p, q) > STEP);
        let wide = &self.lines[line].wide;
        let bent = || {
            [0.25, 0.5, 0.75].iter().any(|f| {
                let mid = self.section(line, at(*f)).profile(wide);
                strays(&a.profile, &b.profile, &mid)
            })
        };
        let leans = |s: &Ring| s.profile.sides[1].edge[1] - s.profile.centre[1];
        let twisted = (leans(&a) - leans(&b)).abs() / 4.0 > TWIST;
        if left == 0 || !(long || twisted || bent()) {
            return;
        }
        let mid = self.ring(line, at(0.5));
        let clear = |s: &Ring| {
            let stretch = self.section(line, s.spot).stretch;
            let zone = wide.reach() * sqrt((stretch * stretch - 1.0).max(0.0));
            apart(mid.profile.centre, s.profile.centre) > zone * 1.02
        };
        if !(clear(&a) && clear(&b)) {
            return;
        }
        self.split(line, [a, mid], left - 1, out);
        out.push(mid);
        self.split(line, [mid, b], left - 1, out);
    }
}

fn strays(a: &Profile, b: &Profile, mid: &Profile) -> bool {
    let of = |p: &Profile| {
        let [l, r] = p.sides;
        [p.centre, l.edge, l.back, l.out, r.edge, r.back, r.out]
    };
    let rows = of(a).into_iter().zip(of(b)).zip(of(mid));
    rows.into_iter().any(|((p, q), m)| off(p, q, m))
}

pub(super) fn off(p: V3, q: V3, m: V3) -> bool {
    let (plan, height) = strayed(p, q, m);
    plan > OFF_PLAN || height > OFF_HEIGHT
}

pub(super) fn strayed(p: V3, q: V3, m: V3) -> (f64, f64) {
    let d = sub(q, p);
    let l = d[0] * d[0] + d[2] * d[2];
    let f = match l > 0.0 {
        true => (((m[0] - p[0]) * d[0] + (m[2] - p[2]) * d[2]) / l).clamp(0.0, 1.0),
        false => 0.0,
    };
    let on = add(p, scale(d, f));
    (apart(on, m), (on[1] - m[1]).abs())
}
