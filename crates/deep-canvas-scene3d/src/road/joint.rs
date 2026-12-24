use core::f64::consts::PI;

use deep_canvas::ops::{acos, atan2, cos, hypot, rad, sin, tan};

use super::lay::{apart, plan, Ring, Section, Side, Spot};
use super::{bad, Plan, Wide};
use crate::builders::Fault;
use crate::geom::{add, length, scale, sub, V2, V3};

const STRAIGHT: f64 = 10.0;
const ARC_OFF: f64 = 0.001;
const EASE: f64 = 4.0;
const LEAST_CUT: f64 = 0.25;
const LEAST_BLOCK: f64 = 0.1;
const CLOSE: f64 = 1e-9;
const LOOKS: usize = 16;

#[derive(Clone, Debug)]
pub(crate) struct Arm {
    pub line: usize,
    pub sign: f64,
    pub s: f64,
    pub cut: f64,
    pub ring: Option<Ring>,
}

#[derive(Clone, Debug)]
pub(crate) struct Node {
    pub at: V3,
    pub arms: Vec<Arm>,
    pub corners: Vec<Vec<Side>>,
}

#[derive(Clone, Copy)]
struct Mitre {
    at: [f64; 2],
    own: [V3; 2],
    feet: [f64; 2],
    out: bool,
}

enum Corner {
    Round {
        at: [f64; 2],
        outward: f64,
        mitres: [Option<Mitre>; 2],
    },
    Through,
}

struct End {
    line: usize,
    sign: f64,
    s: f64,
    at: V3,
}

fn bearing(v: V2) -> f64 {
    atan2(v[1], v[0])
}

fn turn(v: V2, by: f64) -> V2 {
    let (c, s) = (cos(by), sin(by));
    [v[0] * c - v[1] * s, v[0] * s + v[1] * c]
}

fn mean(points: &[V3]) -> V3 {
    let sum = points.iter().fold([0.0; 3], |a, p| add(a, *p));
    scale(sum, 1.0 / points.len() as f64)
}

impl Arm {
    fn new(line: usize, sign: f64, s: f64) -> Arm {
        Arm {
            line,
            sign,
            s,
            cut: 0.0,
            ring: None,
        }
    }

    pub fn side(&self, ring: &Ring, right: bool) -> Side {
        ring.profile.sides[usize::from(right == (self.sign > 0.0))]
    }

    pub fn cut_ring(&self) -> &Ring {
        self.ring.as_ref().expect("an arm is cut before it is read")
    }
}

impl Plan {
    fn along(&self, arm: &Arm, d: f64) -> f64 {
        let length = self.length(arm.line);
        let s = arm.s + arm.sign * d;
        match self.lines[arm.line].curve.closed {
            true => s.rem_euclid(length),
            false => s.clamp(0.0, length),
        }
    }

    fn outward(&self, arm: &Arm, d: f64) -> Section {
        let s = self.along(arm, d.max(0.0));
        let section = self.section(arm.line, self.spot(arm.line, s));
        let section = match arm.sign < 0.0 {
            true => section.turned(),
            false => section,
        };
        match d < 0.0 {
            true => section.moved(d),
            false => section,
        }
    }

    fn wide(&self, arm: &Arm) -> &Wide {
        &self.lines[arm.line].wide
    }

    fn heading(&self, arm: &Arm) -> V2 {
        let from = self.outward(arm, 0.0).at;
        let to = self.outward(arm, 0.01).at;
        [to[0] - from[0], to[2] - from[2]]
    }

    fn meet(&self, a: &Arm, xa: f64, b: &Arm, xb: f64) -> Option<[f64; 2]> {
        let on = |arm: &Arm, x: f64, d: f64| plan(self.outward(arm, d).point(x));
        let pace = |arm: &Arm, x: f64, d: f64| {
            let (p, q) = (on(arm, x, d + 1e-4), on(arm, x, d - 1e-4));
            [(p[0] - q[0]) / 2e-4, (p[1] - q[1]) / 2e-4]
        };
        let mut at = [0.0, 0.0];
        for _ in 0..60 {
            let (p, q) = (on(a, xa, at[0]), on(b, xb, at[1]));
            let gap = [q[0] - p[0], q[1] - p[1]];
            if hypot(gap[0], gap[1]) < 1e-10 {
                return Some(at);
            }
            let (u, v) = (pace(a, xa, at[0]), pace(b, xb, at[1]));
            let det = v[0] * u[1] - u[0] * v[1];
            if det.abs() < 1e-7 {
                return None;
            }
            let step = [
                (v[0] * gap[1] - gap[0] * v[1]) / det,
                (u[0] * gap[1] - gap[0] * u[1]) / det,
            ];
            for k in 0..2 {
                at[k] += step[k].clamp(-25.0, 25.0);
            }
        }
        let (p, q) = (on(a, xa, at[0]), on(b, xb, at[1]));
        (hypot(q[0] - p[0], q[1] - p[1]) < 1e-8).then_some(at)
    }

    fn corner(&self, a: &Arm, b: &Arm) -> Result<Corner, Fault> {
        let between = bearing(self.heading(b)) - bearing(self.heading(a));
        let between = between.rem_euclid(2.0 * PI);
        let straight = (between - PI).abs() <= rad(STRAIGHT);
        let (wa, wb) = (self.wide(a), self.wide(b));
        if straight && a.line == b.line && a.s == b.s {
            return Ok(Corner::Through);
        }
        let outward = if between < PI { 1.0 } else { -1.0 };
        let shift = outward * self.corner;
        let near = 2.0 * (wa.half + wb.half) + self.corner;
        let at = self
            .meet(a, wa.half + shift, b, -(wb.half + shift))
            .filter(|at| !straight || at.iter().all(|d| d.abs() <= near));
        let Some(at) = at else {
            return match straight {
                true => Ok(Corner::Through),
                false => Err(bad(&format!("lines/{}", a.line.max(b.line)))),
            };
        };
        let mitre = |ka: f64, kb: f64, out: bool| -> Result<Option<Mitre>, Fault> {
            if outward < 0.0 || ka.max(kb) <= self.corner {
                return Ok(None);
            }
            let refused = || bad(&format!("lines/{}", a.line.max(b.line)));
            let met = self
                .meet(a, wa.half + ka, b, -(wb.half + kb))
                .ok_or_else(refused)?;
            let ends = [
                self.outward(a, met[0]).side(true, wa),
                self.outward(b, met[1]).side(false, wb),
            ];
            Ok(Some(Mitre {
                at: met,
                own: ends.map(|s| if out { s.out } else { s.back }),
                feet: ends.map(|s| s.foot[1]),
                out,
            }))
        };
        Ok(Corner::Round {
            at,
            outward,
            mitres: [
                mitre(wa.beside(), wb.beside(), true)?,
                mitre(wa.kerb, wb.kerb, false)?,
            ],
        })
    }

    fn needs(&self, a: &Arm, b: &Arm, corner: &Corner) -> [f64; 2] {
        match corner {
            Corner::Round { at, mitres, .. } => [0, 1].map(|k| {
                let mitred = mitres.iter().flatten().map(|m| m.at[k] + m.eased());
                mitred.fold(at[k], f64::max)
            }),
            Corner::Through => {
                let (wa, wb) = (self.wide(a), self.wide(b));
                let between = bearing(self.heading(b)) - bearing(self.heading(a));
                let bend = (between.rem_euclid(2.0 * PI) - PI).abs() / 2.0;
                let reach = wa.reach().max(wb.reach());
                let taper = (wa.reach() - wb.reach()).abs();
                [0.5 + 1.5 * taper + 1.5 * reach * tan(bend); 2]
            }
        }
    }

    fn between(&self, arm: &Arm, near: f64, stops: &[f64]) -> Result<Vec<Ring>, Fault> {
        let line = arm.line;
        let first = *arm.cut_ring();
        if arm.cut - near < 1e-6 {
            return Ok(vec![first]);
        }
        let last = self.spot(line, self.along(arm, near));
        let on = stops.iter().filter(|d| **d > near && **d < arm.cut);
        let stops: Vec<Spot> = on.map(|d| self.spot(line, self.along(arm, *d))).collect();
        let laid = |from: Spot, to: Spot| self.rings(line, from, to, &stops);
        let (from, to) = match arm.sign > 0.0 {
            true => (last, first.spot),
            false => (first.spot, last),
        };
        let mut rings = match from < to {
            true => laid(from, to)?,
            false => {
                let c = &self.lines[line].curve;
                let end = Spot {
                    span: c.spans.len() - 1,
                    t: 1.0,
                };
                let mut rings = laid(from, end)?;
                rings.pop();
                rings.extend(laid(Spot { span: 0, t: 0.0 }, to)?);
                rings
            }
        };
        if arm.sign > 0.0 {
            rings.reverse();
        }
        Ok(rings)
    }

    fn out_by(&self, arm: &Arm, ring: &Ring) -> f64 {
        let d = arm.sign * (ring.s - arm.s);
        match self.lines[arm.line].curve.closed {
            true => d.rem_euclid(self.length(arm.line)),
            false => d,
        }
    }

    fn kerb_line(&self, a: &Arm, b: &Arm, corner: &Corner) -> Result<Vec<Side>, Fault> {
        match corner {
            Corner::Round {
                at,
                outward,
                mitres,
            } => self.rounded(a, b, *at, *outward, mitres),
            Corner::Through => self.through(a, b),
        }
    }

    fn rounded(
        &self,
        a: &Arm,
        b: &Arm,
        at: [f64; 2],
        outward: f64,
        mitres: &[Option<Mitre>; 2],
    ) -> Result<Vec<Side>, Fault> {
        let (wa, wb) = (self.wide(a), self.wide(b));
        let shift = outward * self.corner;
        let ends = [
            self.outward(a, at[0]).side(true, wa),
            self.outward(b, at[1]).side(false, wb),
        ];
        let centre = plan(self.outward(a, at[0]).point(wa.half + shift));
        let start = ends[0].away;
        let mut sweep = bearing(ends[1].away) - bearing(start);
        while sweep * outward > 0.0 {
            sweep -= outward * 2.0 * PI;
        }
        while sweep * outward <= -2.0 * PI {
            sweep += outward * 2.0 * PI;
        }
        let run_out = match outward > 0.0 {
            true => self.run_out([wa.beside(), wb.beside()], sweep.abs()),
            false => None,
        };
        let mitres = if run_out.is_some() {
            &[None, None]
        } else {
            mitres
        };
        let leg = |arm: &Arm, k: usize| -> Result<Vec<Side>, Fault> {
            let right = k == 0;
            let stops: Vec<f64> = mitres.iter().flatten().map(|m| m.at[k]).collect();
            let mut legs: Vec<(f64, Side)> = self
                .between(arm, at[k].max(0.0), &stops)?
                .iter()
                .map(|r| (self.out_by(arm, r), arm.side(r, right)))
                .collect();
            if at[k] < 0.0 {
                legs.push((at[k], ends[k]));
            }
            for (d, side) in legs.iter_mut().skip(1) {
                for m in mitres.iter().flatten() {
                    m.lay(side, k, m.share(k, arm.cut, *d));
                }
            }
            Ok(legs.into_iter().map(|l| l.1).collect())
        };
        let widest = match outward > 0.0 {
            true => self.corner,
            false => self.corner + wa.beside().max(wb.beside()),
        };
        let steps = match widest > ARC_OFF {
            true => (sweep.abs() / (2.0 * acos(1.0 - ARC_OFF / widest))).ceil() as usize,
            false => 1,
        };
        let cap = if outward > 0.0 {
            self.corner
        } else {
            f64::INFINITY
        };
        let paved = run_out.unwrap_or([0.0, 1.0]);
        let on_arc = |f: f64| {
            let away = turn(start, sweep * f);
            let g = ((f - paved[0]) / (paved[1] - paved[0])).clamp(0.0, 1.0);
            let w = wa.lerp(wb, g);
            let mix = |f: f64, of: &dyn Fn(&Side) -> f64| {
                of(&ends[0]) + (of(&ends[1]) - of(&ends[0])) * f
            };
            let level = mix(f, &|s| s.edge[1]);
            let y = |of: fn(&Side) -> V3| level + mix(g, &|s| of(s)[1] - s.edge[1]);
            let on = |x: f64, y: f64| {
                let r = x.min(cap) - shift;
                [centre[0] + away[0] * r, y, centre[1] + away[1] * r]
            };
            let edge = on(0.0, level);
            let out = on(w.beside(), y(|s| s.out));
            let mut side = Side {
                edge,
                top: [edge[0], y(|s| s.top), edge[2]],
                back: on(w.kerb, y(|s| s.back)),
                out,
                foot: [out[0], y(|s| s.foot), out[2]],
                away,
            };
            for m in mitres.iter().flatten() {
                m.lay(&mut side, 0, 1.0);
            }
            side
        };
        let mut shares: Vec<f64> = (1..steps.max(1)).map(|k| k as f64 / steps as f64).collect();
        let last = run_out.map(|[from, to]| if from > 0.0 { from } else { to });
        if let Some(f) = last {
            shares.retain(|x| (x - f).abs() > CLOSE);
            shares.push(f);
            shares.sort_by(f64::total_cmp);
        }
        let end = last.map(&on_arc);
        let mut line = leg(a, 0)?;
        line.extend(shares.into_iter().map(|f| {
            let mut side = on_arc(f);
            if let Some(end) = end.filter(|_| f > paved[0] && f < paved[1]) {
                (side.out, side.foot) = (end.out, end.foot);
            }
            side
        }));
        let mut rest = leg(b, 1)?;
        rest.reverse();
        line.extend(rest);
        Ok(line)
    }

    fn run_out(&self, beside: [f64; 2], sweep: f64) -> Option<[f64; 2]> {
        let share = |b: f64| {
            let tight = b > self.corner && b < 2.0 * self.corner;
            let share = tight.then(|| acos(1.0 - b / self.corner) / sweep)?;
            (share < 1.0).then_some(share)
        };
        match beside {
            [b, 0.0] => share(b).map(|f| [0.0, f]),
            [0.0, b] => share(b).map(|f| [1.0 - f, 1.0]),
            _ => None,
        }
    }

    fn through(&self, a: &Arm, b: &Arm) -> Result<Vec<Side>, Fault> {
        let (wa, wb) = (self.wide(a), self.wide(b));
        let whole = a.cut + b.cut;
        let between = bearing(self.heading(b)) - bearing(self.heading(a));
        let bend = (between.rem_euclid(2.0 * PI) - PI).abs() / 2.0;
        let clear = wa.reach().max(wb.reach()) * tan(bend) * 1.02;
        let leg = |arm: &Arm, right: bool| -> Result<Vec<Side>, Fault> {
            let rings = self.between(arm, 0.0, &[])?;
            let kept = rings.iter().enumerate().filter_map(|(k, r)| {
                let d = self.out_by(arm, r);
                if k == 0 {
                    return Some(arm.side(r, right));
                }
                let gone = if right { a.cut - d } else { a.cut + d };
                let wide = wa.lerp(wb, gone / whole);
                let section = self.section(arm.line, r.spot);
                let of_line = right == (arm.sign > 0.0);
                (d > clear && d > CLOSE).then(|| section.side(of_line, &wide))
            });
            Ok(kept.collect())
        };
        let half = wa.lerp(wb, a.cut / whole);
        let (p, q) = (
            self.outward(a, 0.0).side(true, &half),
            self.outward(b, 0.0).side(false, &half),
        );
        let middle = Side {
            edge: mean(&[p.edge, q.edge]),
            top: mean(&[p.top, q.top]),
            back: mean(&[p.back, q.back]),
            out: mean(&[p.out, q.out]),
            foot: mean(&[p.foot, q.foot]),
            ..p
        };
        let mut line = leg(a, true)?;
        line.push(middle);
        let mut rest = leg(b, false)?;
        rest.reverse();
        line.extend(rest);
        Ok(line)
    }

    fn ends(&self) -> Vec<End> {
        let open = self.lines.iter().enumerate().filter(|l| !l.1.curve.closed);
        open.flat_map(|(line, l)| {
            let last = l.curve.spans.len() - 1;
            [(1.0, 0.0, 0, 0.0), (-1.0, l.curve.length, last, 1.0)].map(|(sign, s, span, t)| End {
                line,
                sign,
                s,
                at: l.curve.on_span(span, t).0,
            })
        })
        .collect()
    }

    fn nearest(&self, line: usize, p: V3, clear: &[f64], gap: f64) -> Option<(f64, V3)> {
        let c = &self.lines[line].curve;
        let far = |q: V3| length(sub(q, p));
        let mut best: Option<(f64, f64, V3)> = None;
        for (span, b) in c.spans.iter().enumerate() {
            let outside = (0..3).any(|k| {
                let xs = b.iter().map(|q| q[k]);
                let (lo, hi) = xs.fold((f64::INFINITY, f64::NEG_INFINITY), |(l, h), x| {
                    (l.min(x), h.max(x))
                });
                p[k] < lo - self.join || p[k] > hi + self.join
            });
            if outside {
                continue;
            }
            let at = |t: f64| c.on_span(span, t).0;
            let step = 1.0 / LOOKS as f64;
            for k in 0..=LOOKS {
                let (mut lo, mut hi) = (
                    ((k as f64 - 1.0) * step).max(0.0),
                    ((k as f64 + 1.0) * step).min(1.0),
                );
                for _ in 0..60 {
                    let (m, n) = (lo + (hi - lo) / 3.0, hi - (hi - lo) / 3.0);
                    match far(at(m)) <= far(at(n)) {
                        true => hi = n,
                        false => lo = m,
                    }
                }
                let t = (lo + hi) / 2.0;
                let (q, s) = (at(t), c.distance(span, t));
                let free = clear.iter().all(|e| (s - e).abs() > gap);
                if free && far(q) <= self.join + CLOSE && best.is_none_or(|b| far(q) < b.0) {
                    best = Some((far(q), s, q));
                }
            }
        }
        best.map(|(_, s, q)| (s, q))
    }

    fn meetings(&self) -> Vec<(V3, Vec<Arm>)> {
        let ends = self.ends();
        let mut group: Vec<usize> = (0..ends.len()).collect();
        for i in 0..ends.len() {
            for j in 0..i {
                if length(sub(ends[i].at, ends[j].at)) <= self.join + CLOSE && group[i] != group[j]
                {
                    let (keep, gone) = (group[i].min(group[j]), group[i].max(group[j]));
                    for g in &mut group {
                        if *g == gone {
                            *g = keep;
                        }
                    }
                }
            }
        }
        let mut out = Vec::new();
        for first in 0..ends.len() {
            if group[first] != first {
                continue;
            }
            let here: Vec<&End> = (0..ends.len())
                .filter(|k| group[*k] == first)
                .map(|k| &ends[k])
                .collect();
            let mut at = mean(&here.iter().map(|e| e.at).collect::<Vec<V3>>());
            let mut arms: Vec<Arm> = here.iter().map(|e| Arm::new(e.line, e.sign, e.s)).collect();
            let mut split = false;
            for (line, l) in self.lines.iter().enumerate() {
                let own: Vec<f64> = here
                    .iter()
                    .filter(|e| e.line == line)
                    .map(|e| e.s)
                    .collect();
                let gap = (2.0 * self.join).max(l.wide.reach());
                let Some((s, q)) = here
                    .iter()
                    .find_map(|e| self.nearest(line, e.at, &own, gap))
                else {
                    continue;
                };
                let length = l.curve.length;
                let edge = 2.0 * self.join + CLOSE;
                if !l.curve.closed && (s < edge || s > length - edge) {
                    let start = s < edge;
                    let (sign, s) = if start { (1.0, 0.0) } else { (-1.0, length) };
                    if own.is_empty() {
                        arms.push(Arm::new(line, sign, s));
                    }
                    continue;
                }
                if !split {
                    at = q;
                    split = true;
                }
                arms.extend([1.0, -1.0].map(|sign| Arm::new(line, sign, s)));
            }
            if arms.len() > 1 {
                out.push((at, arms));
            }
        }
        out
    }

    pub(super) fn nodes(&self) -> Result<Vec<Node>, Fault> {
        self.meetings()
            .into_iter()
            .map(|(at, arms)| self.node(at, arms))
            .collect()
    }

    fn node(&self, at: V3, mut arms: Vec<Arm>) -> Result<Node, Fault> {
        arms.sort_by(|a, b| {
            bearing(self.heading(a))
                .total_cmp(&bearing(self.heading(b)))
                .then(a.line.cmp(&b.line))
        });
        let n = arms.len();
        let next = |k: usize| (k + 1) % n;
        let corners = (0..n)
            .map(|k| self.corner(&arms[k], &arms[next(k)]))
            .collect::<Result<Vec<Corner>, Fault>>()?;
        let mut cuts = vec![LEAST_CUT; n];
        for (k, c) in corners.iter().enumerate() {
            let [a, b] = self.needs(&arms[k], &arms[next(k)], c);
            cuts[k] = cuts[k].max(a);
            cuts[next(k)] = cuts[next(k)].max(b);
        }
        for (arm, cut) in arms.iter_mut().zip(cuts) {
            let c = &self.lines[arm.line].curve;
            let room = match (c.closed, arm.sign > 0.0) {
                (true, _) => c.length,
                (false, true) => c.length - arm.s,
                (false, false) => arm.s,
            };
            if cut + LEAST_BLOCK > room {
                return Err(bad(&format!("lines/{}", arm.line)));
            }
            arm.cut = cut;
            let spot = self.spot(arm.line, self.along(arm, cut));
            arm.ring = Some(self.ring(arm.line, spot));
        }
        let corners = corners
            .iter()
            .enumerate()
            .map(|(k, c)| self.kerb_line(&arms[k], &arms[next(k)], c))
            .collect::<Result<Vec<Vec<Side>>, Fault>>()?;
        Ok(Node { at, arms, corners })
    }

    pub(super) fn runs(&self, line: usize, nodes: &[Node]) -> Result<Vec<Run>, Fault> {
        let c = &self.lines[line].curve;
        let length = c.length;
        let start = Spot { span: 0, t: 0.0 };
        let end = Spot {
            span: c.spans.len() - 1,
            t: 1.0,
        };
        let mut from: Vec<(f64, Spot)> = Vec::new();
        let mut to: Vec<(f64, Spot)> = Vec::new();
        let mut held = [false; 2];
        for arm in nodes.iter().flat_map(|n| &n.arms) {
            if arm.line != line {
                continue;
            }
            if !c.closed {
                held[0] |= arm.sign > 0.0 && arm.s == 0.0;
                held[1] |= arm.sign < 0.0 && arm.s == length;
            }
            let (s, spot) = match self.to_line_end {
                true => (arm.s, self.spot(line, arm.s)),
                false => (self.along(arm, arm.cut), arm.cut_ring().spot),
            };
            match arm.sign > 0.0 {
                true => from.push((s, spot)),
                false => to.push((s, spot)),
            }
        }
        from.sort_by(|a, b| a.0.total_cmp(&b.0));
        to.sort_by(|a, b| a.0.total_cmp(&b.0));
        let free = [!c.closed && !held[0], !c.closed && !held[1]];
        let wraps = c.closed && to.first().is_none_or(|t| from[0].0 > t.0);
        if free[0] || wraps {
            from.insert(0, (0.0, start));
        }
        if free[1] || wraps {
            to.push((length, end));
        }
        let least = if self.to_line_end { 0.0 } else { LEAST_BLOCK };
        let fits = from.len() == to.len()
            && from.iter().zip(&to).all(|(a, b)| b.0 - a.0 >= least)
            && to.iter().zip(from.iter().skip(1)).all(|(b, a)| a.0 >= b.0);
        if !fits {
            return Err(bad(&format!("lines/{line}")));
        }
        let last = from.len() - 1;
        let runs = from.into_iter().zip(to).enumerate();
        Ok(runs
            .map(|(k, (from, to))| Run {
                from,
                to,
                ends: [free[0] && k == 0, free[1] && k == last],
            })
            .collect())
    }
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct Run {
    pub from: (f64, Spot),
    pub to: (f64, Spot),
    pub ends: [bool; 2],
}

impl Mitre {
    fn eased(&self) -> f64 {
        EASE * (self.own[0][1] - self.own[1][1]).abs()
    }

    fn share(&self, arm: usize, cut: f64, d: f64) -> f64 {
        match d > self.at[arm] {
            true => (cut - d) / (cut - self.at[arm]),
            false => 1.0,
        }
    }

    fn lay(&self, side: &mut Side, arm: usize, share: f64) {
        let point = mean(&self.own);
        let foot = (self.feet[0] + self.feet[1]) / 2.0;
        let on = |held: V3, own: f64, to: f64| match share < 1.0 {
            true => [held[0], held[1] + share * (to - own), held[2]],
            false => [point[0], to, point[2]],
        };
        match self.out {
            true => {
                side.out = on(side.out, self.own[arm][1], point[1]);
                side.foot = on(side.foot, self.feet[arm], foot);
            }
            false => side.back = on(side.back, self.own[arm][1], point[1]),
        }
    }
}

pub(super) fn starred(centre: V3, ring: &[V3]) -> bool {
    let area = |p: V3, q: V3| {
        (p[0] - centre[0]) * (q[2] - centre[2]) - (q[0] - centre[0]) * (p[2] - centre[2])
    };
    let n = ring.len();
    let signs = (0..n)
        .filter(|k| apart(ring[*k], ring[(k + 1) % n]) > 0.0)
        .map(|k| area(ring[k], ring[(k + 1) % n]));
    let (lo, hi) = signs.fold((f64::INFINITY, f64::NEG_INFINITY), |(l, h), x| {
        (l.min(x), h.max(x))
    });
    lo > CLOSE || hi < -CLOSE
}
