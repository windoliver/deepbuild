use deep_canvas::ops;

use crate::projection::{wrapped, Projection};

pub const STRAYS_PX: f64 = 0.25;

const HELD_PX: f64 = 0.2;
const STEP_DEG: f64 = 6.0;
const TORN: f64 = 0.75;
const FINEST: f64 = 1.0 / (1_u64 << 44) as f64;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Follows {
    #[default]
    GreatCircle,
    Rhumb,
    Straight,
}

impl Follows {
    pub fn named(name: Option<&str>) -> Option<Follows> {
        match name {
            None | Some("great_circle") => Some(Follows::GreatCircle),
            Some("rhumb") => Some(Follows::Rhumb),
            _ => None,
        }
    }
}

pub fn unit_vector([lon, lat]: [f64; 2]) -> [f64; 3] {
    let (l, p) = (ops::rad(lon), ops::rad(lat));
    [
        ops::cos(p) * ops::sin(l),
        ops::sin(p),
        ops::cos(p) * ops::cos(l),
    ]
}

pub fn lon_lat([x, y, z]: [f64; 3]) -> [f64; 2] {
    [
        ops::deg(ops::atan2(x, z)),
        ops::deg(ops::atan2(y, ops::hypot(x, z))),
    ]
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn length(a: [f64; 3]) -> f64 {
    ops::sqrt(dot(a, a))
}

fn across(a: [f64; 3], toward: [f64; 3]) -> Option<[f64; 3]> {
    let along = dot(a, toward);
    let off = [0, 1, 2].map(|i| toward[i] - a[i] * along);
    let l = length(off);
    (l > 1e-12).then(|| off.map(|v| v / l))
}

enum Curve {
    Circle {
        from: [f64; 3],
        turn: [f64; 3],
        angle: f64,
    },
    Rhumb {
        from: [f64; 2],
        dlon: f64,
        dlat: f64,
        dpsi: f64,
    },
}

fn psi(lat: f64) -> f64 {
    ops::asinh(ops::tan(ops::rad(lat)))
}

impl Curve {
    fn between(a: [f64; 2], b: [f64; 2], follows: Follows) -> Curve {
        if follows == Follows::Rhumb {
            return Curve::Rhumb {
                from: a,
                dlon: wrapped(b[0] - a[0]),
                dlat: b[1] - a[1],
                dpsi: psi(b[1]) - psi(a[1]),
            };
        }
        let (from, to) = (unit_vector(a), unit_vector(b));
        let turn = across(from, to)
            .or_else(|| across(from, [0.0, 1.0, 0.0]))
            .or_else(|| across(from, [0.0, 0.0, 1.0]))
            .unwrap_or([1.0, 0.0, 0.0]);
        Curve::Circle {
            from,
            turn,
            angle: ops::atan2(dot(to, turn), dot(from, to)),
        }
    }

    fn degrees(&self) -> f64 {
        match self {
            Curve::Circle { angle, .. } => ops::deg(*angle),
            Curve::Rhumb { dlon, dlat, .. } => dlon.abs().max(dlat.abs()),
        }
    }

    fn at(&self, s: f64) -> [f64; 2] {
        match self {
            Curve::Circle { from, turn, angle } => {
                let (c, k) = (ops::cos(angle * s), ops::sin(angle * s));
                lon_lat([0, 1, 2].map(|i| from[i] * c + turn[i] * k))
            }
            Curve::Rhumb {
                from,
                dlon,
                dlat,
                dpsi,
            } => {
                let lat = from[1] + dlat * s;
                let share = if dpsi.abs() > 1e-9 {
                    (psi(lat) - psi(from[1])) / dpsi
                } else {
                    s
                };
                [from[0] + dlon * share, lat]
            }
        }
    }
}

pub fn strays(p: [f64; 2], a: [f64; 2], b: [f64; 2]) -> f64 {
    let d = [b[0] - a[0], b[1] - a[1]];
    let l = d[0] * d[0] + d[1] * d[1];
    let t = if l > 0.0 {
        (((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l).clamp(0.0, 1.0)
    } else {
        0.0
    };
    ops::hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1])
}

fn far(a: [f64; 2], b: [f64; 2]) -> f64 {
    ops::hypot(b[0] - a[0], b[1] - a[1])
}

struct Tracer<'a> {
    projection: &'a Projection,
    curve: Curve,
    within: f64,
    pieces: &'a mut Vec<Vec<[f64; 2]>>,
}

type Sample = (f64, Option<[f64; 2]>);

impl Tracer<'_> {
    fn sample(&self, s: f64) -> Sample {
        let [lon, lat] = self.curve.at(s);
        (s, self.projection.forward(lon, lat))
    }

    fn cut(&mut self) {
        if self.pieces.last().is_some_and(|p| !p.is_empty()) {
            self.pieces.push(Vec::new());
        }
    }

    fn push(&mut self, p: [f64; 2]) {
        match self.pieces.last_mut() {
            Some(piece) => {
                if piece.last() != Some(&p) {
                    piece.push(p);
                }
            }
            None => self.pieces.push(vec![p]),
        }
    }

    fn follow(&mut self, from: Sample, to: Sample) {
        let (s0, s1) = (from.0, to.0);
        let mid = self.sample((s0 + s1) / 2.0);
        match (from.1, to.1) {
            (None, None) => {}
            (Some(a), Some(b)) => {
                let apart = far(a, b);
                let [early, late] = [0.25, 0.75].map(|k| self.sample(s0 + (s1 - s0) * k).1);
                let flat = [early, mid.1, late]
                    .into_iter()
                    .all(|q| q.is_some_and(|q| strays(q, a, b) <= self.within));
                let steps = [Some(a), early, mid.1, late, Some(b)];
                let torn = apart > self.within
                    && steps.windows(2).any(|w| {
                        let gap = w[0].zip(w[1]).map(|(p, q)| far(p, q));
                        gap.is_none_or(|gap| gap > TORN * apart)
                    });
                if flat && !torn {
                    self.push(b);
                } else if s1 - s0 > FINEST {
                    self.follow(from, mid);
                    self.follow(mid, to);
                } else if apart > self.within {
                    self.cut();
                    self.push(b);
                }
            }
            _ if s1 - s0 > FINEST => {
                self.follow(from, mid);
                self.follow(mid, to);
            }
            (Some(_), None) => self.cut(),
            (None, Some(b)) => {
                self.cut();
                self.push(b);
            }
        }
    }
}

pub fn traced(
    projection: &Projection,
    points: &[[f64; 2]],
    follows: Follows,
    bucket: i32,
) -> Vec<Vec<[f64; 2]>> {
    if follows == Follows::Straight {
        let at: Vec<[f64; 2]> = (points.iter())
            .filter_map(|p| projection.forward(p[0], p[1]))
            .collect();
        return vec![at];
    }
    let mut pieces = Vec::new();
    for (i, pair) in points.windows(2).enumerate() {
        let curve = Curve::between(pair[0], pair[1], follows);
        let steps = (curve.degrees() / STEP_DEG).ceil().max(1.0) as u32;
        let mut tracer = Tracer {
            projection,
            curve,
            within: HELD_PX * crate::px_in_u(bucket),
            pieces: &mut pieces,
        };
        let mut from = (0.0, projection.forward(pair[0][0], pair[0][1]));
        if let (0, Some(p)) = (i, from.1) {
            tracer.push(p);
        }
        for k in 1..=steps {
            let to = if k == steps {
                (1.0, projection.forward(pair[1][0], pair[1][1]))
            } else {
                tracer.sample(f64::from(k) / f64::from(steps))
            };
            tracer.follow(from, to);
            from = to;
        }
    }
    pieces.retain(|p| p.len() > 1);
    pieces
}

#[cfg(test)]
mod tests {
    use super::*;

    const KM: f64 = deep_canvas::sphere::RADIUS_KM;

    fn plate(name: &str, center: [f64; 2]) -> Projection {
        Projection::named(name, center, [25.0, 47.0], 0.1)
            .unwrap()
            .unwrap()
    }

    #[test]
    fn a_great_circle_bows_north_of_its_parallel_and_stays_within_its_tolerance() {
        let p = plate("equirectangular", [0.0, 0.0]);
        for bucket in [-1, 0, 3, 6] {
            let pieces = traced(
                &p,
                &[[-10.0, 60.0], [10.0, 60.0]],
                Follows::GreatCircle,
                bucket,
            );
            assert_eq!(pieces.len(), 1);
            let truth = Curve::between([-10.0, 60.0], [10.0, 60.0], Follows::GreatCircle);
            for k in 0..=1000 {
                let [lon, lat] = truth.at(f64::from(k) / 1000.0);
                let q = p.forward(lon, lat).unwrap();
                let off = pieces[0]
                    .windows(2)
                    .map(|w| strays(q, w[0], w[1]))
                    .fold(f64::INFINITY, f64::min);
                assert!(
                    off <= STRAYS_PX * crate::px_in_u(bucket),
                    "{bucket} {k}: {off}"
                );
            }
        }
        let top = truth_at_zero(&p);
        assert!((top + 0.1 * KM * ops::rad(60.378)).abs() < 0.1 * KM * ops::rad(0.001));
    }

    fn truth_at_zero(p: &Projection) -> f64 {
        let pieces = traced(p, &[[-10.0, 60.0], [10.0, 60.0]], Follows::GreatCircle, 6);
        pieces[0].iter().map(|q| q[1]).fold(f64::INFINITY, f64::min)
    }

    #[test]
    fn a_line_over_the_antimeridian_draws_two_pieces_that_end_at_the_edges() {
        let p = plate("equirectangular", [0.0, 0.0]);
        for follows in [Follows::GreatCircle, Follows::Rhumb] {
            let pieces = traced(&p, &[[170.0, 0.0], [-170.0, 0.0]], follows, 0);
            assert_eq!(pieces.len(), 2, "{follows:?}");
            let edge = 0.1 * KM * ops::PI;
            assert!((pieces[0].last().unwrap()[0] - edge).abs() < 1e-6);
            assert!((pieces[1][0][0] + edge).abs() < 1e-6);
        }
    }

    #[test]
    fn a_line_past_the_limb_stops_at_the_limb() {
        let p = plate("orthographic", [0.0, 0.0]);
        let pieces = traced(&p, &[[0.0, 0.0], [120.0, 0.0]], Follows::GreatCircle, 0);
        assert_eq!(pieces.len(), 1);
        assert!((pieces[0].last().unwrap()[0] - 0.1 * KM).abs() < 1e-6);
        assert!(traced(&p, &[[100.0, 0.0], [170.0, 0.0]], Follows::GreatCircle, 0).is_empty());
    }

    #[test]
    fn a_line_over_the_pole_is_cut_where_a_cylinder_tears_it() {
        let p = plate("equirectangular", [0.0, 0.0]);
        let pieces = traced(&p, &[[10.0, 80.0], [-170.0, 80.0]], Follows::GreatCircle, 0);
        assert_eq!(pieces.len(), 2);
        for piece in &pieces {
            assert!(piece.windows(2).all(|w| (w[1][0] - w[0][0]).abs() < 1.0));
        }
    }

    #[test]
    fn a_rhumb_line_keeps_its_bearing() {
        let p = plate("mercator", [0.0, 0.0]);
        let pieces = traced(&p, &[[0.0, 10.0], [60.0, 50.0]], Follows::Rhumb, 2);
        assert_eq!(pieces[0].len(), 2 + 9);
        let slope = |a: [f64; 2], b: [f64; 2]| (b[1] - a[1]) / (b[0] - a[0]);
        let whole = slope(pieces[0][0], *pieces[0].last().unwrap());
        assert!(pieces[0]
            .windows(2)
            .all(|w| (slope(w[0], w[1]) - whole).abs() < 1e-9));
    }
}
