use deep_canvas::expr::{Expr, Nothing};

use super::Weighting;
use crate::program::DRIVER_OPS;

type P = [f64; 2];

const EPS: f64 = 1e-9;

fn cross(o: P, a: P, b: P) -> f64 {
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
}

pub struct Samples {
    points: Vec<P>,
    tris: Vec<[usize; 3]>,
    corners: Vec<usize>,
    boundary: Vec<bool>,
    center: P,
}

fn hull(points: &[P]) -> Vec<usize> {
    let mut order: Vec<usize> = (0..points.len()).collect();
    order.sort_by(|a, b| {
        points[*a]
            .partial_cmp(&points[*b])
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let chain = |ids: &mut dyn Iterator<Item = usize>| {
        let mut out: Vec<usize> = Vec::new();
        for i in ids {
            while out.len() >= 2
                && cross(
                    points[out[out.len() - 2]],
                    points[out[out.len() - 1]],
                    points[i],
                ) <= EPS
            {
                out.pop();
            }
            out.push(i);
        }
        out.pop();
        out
    };
    let mut lower = chain(&mut order.iter().copied());
    lower.extend(chain(&mut order.iter().rev().copied()));
    lower
}

fn in_circle(a: P, b: P, c: P, d: P) -> f64 {
    let row = |p: P| {
        [
            p[0] - d[0],
            p[1] - d[1],
            (p[0] - d[0]).powi(2) + (p[1] - d[1]).powi(2),
        ]
    };
    let (a, b, c) = (row(a), row(b), row(c));
    a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0])
        + a[2] * (b[0] * c[1] - b[1] * c[0])
}

fn separated(a: [P; 3], b: [P; 3]) -> bool {
    (0..3).any(|e| b.iter().all(|v| cross(a[e], a[(e + 1) % 3], *v) <= EPS))
}

fn on_segment(a: P, b: P, p: P) -> bool {
    let along = (p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]);
    let len = (b[0] - a[0]).powi(2) + (b[1] - a[1]).powi(2);
    cross(a, b, p).abs() <= EPS * len.sqrt().max(1.0) && along >= -EPS && along <= len + EPS
}

fn area(points: &[P], ids: &[usize]) -> f64 {
    let n = ids.len();
    (0..n)
        .map(|k| cross([0.0, 0.0], points[ids[k]], points[ids[(k + 1) % n]]))
        .sum::<f64>()
        / 2.0
}

impl Samples {
    pub fn of(points: &[P]) -> Result<Samples, String> {
        let corners = hull(points);
        if points.len() < 3 || corners.len() < 3 {
            return Err(
                "a blend2 takes three or more sample points that don't lie on one line".into(),
            );
        }
        let n = points.len();
        let mut tris: Vec<[usize; 3]> = Vec::new();
        for i in 0..n {
            for j in i + 1..n {
                for k in j + 1..n {
                    let (a, b, c) = (points[i], points[j], points[k]);
                    let turn = cross(a, b, c);
                    if turn.abs() <= EPS {
                        continue;
                    }
                    let t = if turn > 0.0 { [i, j, k] } else { [i, k, j] };
                    let [a, b, c] = t.map(|v| points[v]);
                    let empty = (0..n)
                        .filter(|v| !t.contains(v))
                        .all(|v| in_circle(a, b, c, points[v]) <= EPS);
                    let corners_of = |t: &[usize; 3]| t.map(|v| points[v]);
                    let free = tris.iter().all(|u| {
                        separated(corners_of(u), [a, b, c]) || separated([a, b, c], corners_of(u))
                    });
                    if empty && free {
                        tris.push(t);
                    }
                }
            }
        }
        let covered: f64 = tris.iter().map(|t| area(points, t)).sum();
        if (covered - area(points, &corners)).abs() > EPS * area(points, &corners).max(1.0) {
            return Err("the sample points don't triangulate".into());
        }
        let boundary = (0..n)
            .map(|v| {
                (0..corners.len()).any(|e| {
                    on_segment(
                        points[corners[e]],
                        points[corners[(e + 1) % corners.len()]],
                        points[v],
                    )
                })
            })
            .collect();
        let m = corners.len() as f64;
        let center = [0, 1].map(|k| corners.iter().map(|c| points[*c][k]).sum::<f64>() / m);
        Ok(Samples {
            points: points.to_vec(),
            tris,
            corners,
            boundary,
            center,
        })
    }

    fn edges(&self) -> Vec<[f64; 3]> {
        let (c, m) = (self.center, self.corners.len());
        (0..m)
            .map(|e| {
                let (a, b) = (
                    self.points[self.corners[e]],
                    self.points[self.corners[(e + 1) % m]],
                );
                let normal = [b[1] - a[1], a[0] - b[0]];
                let d = normal[0] * (a[0] - c[0]) + normal[1] * (a[1] - c[1]);
                [
                    normal[0] / d,
                    normal[1] / d,
                    -(normal[0] * c[0] + normal[1] * c[1]) / d,
                ]
            })
            .collect()
    }

    pub fn clamped(&self, p: P) -> P {
        let r = self
            .edges()
            .iter()
            .map(|e| e[0] * p[0] + e[1] * p[1] + e[2])
            .fold(1.0, f64::max);
        let c = self.center;
        [c[0] + (p[0] - c[0]) / r, c[1] + (p[1] - c[1]) / r]
    }

    fn plane(&self, t: [usize; 3], i: usize) -> [f64; 3] {
        let at = t.iter().position(|v| *v == i).unwrap_or(0);
        let [a, b, c] = [t[at], t[(at + 1) % 3], t[(at + 2) % 3]].map(|v| self.points[v]);
        let d = cross(a, b, c);
        [
            (b[0] * c[1] - b[1] * c[0]) / d,
            (b[1] - c[1]) / d,
            (c[0] - b[0]) / d,
        ]
    }

    fn weights(&self, p: P) -> Vec<f64> {
        let q = self.clamped(p);
        let mut out = vec![0.0; self.points.len()];
        let lambdas = |t: [usize; 3]| {
            t.map(|v| {
                let [a, b, c] = self.plane(t, v);
                a + b * q[0] + c * q[1]
            })
        };
        let best = self.tris.iter().max_by(|s, t| {
            let low = |t: &[usize; 3]| lambdas(*t).into_iter().fold(f64::INFINITY, f64::min);
            low(s)
                .partial_cmp(&low(t))
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        if let Some(t) = best {
            for (v, l) in t.iter().zip(lambdas(*t)) {
                out[*v] = l;
            }
        }
        out
    }

    fn checked_at(&self) -> Vec<P> {
        let mut at: Vec<P> = self.points.clone();
        for t in &self.tris {
            let [a, b, c] = t.map(|v| self.points[v]);
            at.push([(a[0] + b[0] + c[0]) / 3.0, (a[1] + b[1] + c[1]) / 3.0]);
            for (u, v) in [(a, b), (b, c), (c, a)] {
                at.push([(u[0] + v[0]) / 2.0, (u[1] + v[1]) / 2.0]);
            }
        }
        let c = self.center;
        let outside: Vec<P> = at
            .iter()
            .map(|p| [c[0] + 3.0 * (p[0] - c[0]), c[1] + 3.0 * (p[1] - c[1])])
            .collect();
        at.extend(outside);
        at
    }

    fn planes(&self, i: usize) -> Vec<[f64; 3]> {
        let mut planes: Vec<[f64; 3]> = Vec::new();
        for t in self.tris.iter().filter(|t| t.contains(&i)) {
            let pl = self.plane(*t, i);
            if !planes
                .iter()
                .any(|q| (0..3).all(|k| (q[k] - pl[k]).abs() <= EPS * (1.0 + pl[k].abs())))
            {
                planes.push(pl);
            }
        }
        planes
    }

    fn barycentric(&self, i: usize, g: &str) -> String {
        let c = self.center;
        let terms = self
            .planes(i)
            .into_iter()
            .map(|[a, b, cc]| match self.boundary[i] {
                true => {
                    let (k, m) = (a + b * c[0] + cc * c[1], b * c[0] + cc * c[1]);
                    let over = format!("({}) / {g}", linear(b, cc, -m));
                    match k == 0.0 {
                        true => over,
                        false => format!("{} + {over}", num(k)),
                    }
                }
                false => linear(b, cc, a),
            });
        format!("max(0, {})", chain("min", terms.collect()))
    }

    fn inverse_distance(&self, i: usize) -> String {
        let near = |p: P| {
            let along = |v: &str, at: f64| match (at == 0.0, at < 0.0) {
                (true, _) => v.to_string(),
                (false, true) => format!("{v} + {}", num(-at)),
                (false, false) => format!("{v} - {}", num(at)),
            };
            format!(
                "1 / (hypot({}, {}) + 0.000001)",
                along("x", p[0]),
                along("y", p[1])
            )
        };
        let all: Vec<String> = self.points.iter().map(|p| near(*p)).collect();
        format!("({}) / ({})", near(self.points[i]), all.join(" + "))
    }

    fn unclamped(&self, i: usize) -> String {
        let terms = self.planes(i).into_iter().map(|[a, b, c]| linear(b, c, a));
        chain("min", terms.collect())
    }

    pub fn expressions(&self, weighting: Weighting) -> Result<Vec<String>, (usize, String)> {
        let g = format!(
            "max(1, {})",
            chain(
                "max",
                self.edges()
                    .iter()
                    .map(|e| linear(e[0], e[1], e[2]))
                    .collect()
            )
        );
        let checks = self.checked_at();
        let mut out = Vec::new();
        for i in 0..self.points.len() {
            let text = match weighting {
                Weighting::Barycentric => self.barycentric(i, &g),
                Weighting::InverseDistance => self.inverse_distance(i),
                Weighting::Extrapolates => self.unclamped(i),
            };
            let expr = Expr::compile(&text, &Nothing, DRIVER_OPS)
                .map_err(|r| (i, format!("its weight can't be one driver: {}", r.why)))?;
            let at = |p: &P| -> Vec<f64> {
                expr.vars
                    .iter()
                    .map(|v| if v == "x" { p[0] } else { p[1] })
                    .collect()
            };
            let wrong = checks
                .iter()
                .find(|p| (expr.eval_num(&at(p)) - self.weights(**p)[i]).abs() > 1e-9);
            if let Some(p) = wrong.filter(|_| weighting == Weighting::Barycentric) {
                return Err((i, format!("its weight can't be one driver: around this sample its triangles aren't convex, as at ({}, {})", p[0], p[1])));
            }
            out.push(text);
        }
        Ok(out)
    }
}

fn num(v: f64) -> String {
    format!("{v}")
}

fn linear(a: f64, b: f64, k: f64) -> String {
    let terms: Vec<(f64, String)> = [(a, "*x"), (b, "*y"), (k, "")]
        .into_iter()
        .filter(|(v, _)| *v != 0.0)
        .map(|(v, s)| (v, s.to_string()))
        .collect();
    if terms.is_empty() {
        return "0".into();
    }
    let mut text = String::new();
    for (n, (v, s)) in terms.iter().enumerate() {
        let mag = num(v.abs());
        let one = match (s.is_empty(), v.abs() == 1.0) {
            (false, true) => s[1..].to_string(),
            _ => format!("{mag}{s}"),
        };
        match (n, *v < 0.0) {
            (0, true) => text.push_str(&format!("-{one}")),
            (0, false) => text.push_str(&one),
            (_, true) => text.push_str(&format!(" - {one}")),
            (_, false) => text.push_str(&format!(" + {one}")),
        }
    }
    text
}

fn chain(f: &str, mut terms: Vec<String>) -> String {
    let last = terms.pop().unwrap_or_else(|| "0".into());
    terms
        .into_iter()
        .rev()
        .fold(last, |acc, t| format!("{f}({t}, {acc})"))
}
