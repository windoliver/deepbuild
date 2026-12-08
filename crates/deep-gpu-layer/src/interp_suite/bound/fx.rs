use deep_canvas_effects::graph::{Sc, Ty};
use serde_json::{Map, Value};

use super::{as_l, dot_r, full, fw, Src, L, R, U, W};

pub(super) fn step(name: &str, fields: &Map<String, Value>, g: &dyn Fn(&str) -> W) -> Option<W> {
    Some(match name {
        "noise" | "noise3" => W::N(Sc::F32, L::one(R::new(-2.0, 2.0))),
        "cells" => W::N(Sc::F32, L::one(R::new(0.0, 4.0))),
        "luminance" => {
            let c = as_l(g("rgb"), Sc::F32, 3).v;
            let pairs = [
                (c[0], R::x(0.2126)),
                (c[1], R::x(0.7152)),
                (c[2], R::x(0.0722)),
            ];
            let r =
                dot_r(pairs.into_iter()).widen(4.0 * U * (c[0].mag() + c[1].mag() + c[2].mag()));
            W::N(Sc::F32, L::one(r))
        }
        "spline" => {
            let points = fields
                .get("points")
                .and_then(|p| deep_canvas::steps::spline_points(p).ok())
                .filter(|p| !p.is_empty());
            W::N(Sc::F32, L::one(points.map_or(R::TOP, |p| spline(&p))))
        }
        "to_hsl" | "from_hsl" => {
            let port = if name == "to_hsl" { "rgb" } else { "hsl" };
            let c = as_l(g(port), Sc::F32, 3).v;
            let convert = if name == "to_hsl" {
                deep_canvas::steps::to_hsl
            } else {
                deep_canvas::steps::from_hsl
            };
            let lanes = match (c[0].exact(), c[1].exact(), c[2].exact()) {
                (Some(r), Some(gr), Some(b)) => {
                    convert([r, gr, b]).map(|v| fw(R::x(v), 64.0, 1.0, 1e-6))
                }
                _ => [R::TOP; 3],
            };
            W::N(Sc::F32, L::of(&lanes))
        }
        "homography" => {
            let quad = fields
                .get("quad")
                .and_then(|v| deep_canvas_effects::check::quad_of(v).ok());
            let mut a = [R::x(0.0); 16];
            a[..9].fill(R::TOP);
            if let Some(q) = quad {
                let m = deep_canvas::steps::homography(q);
                let mag = m.iter().flatten().fold(0.0_f64, |x, v| x.max(v.abs()));
                for c in 0..3 {
                    for r in 0..3 {
                        a[c * 3 + r] = fw(R::x(m[r][c]), 64.0, mag, 0.0);
                    }
                }
            }
            W::M(3, a)
        }
        _ => return None,
    })
}

fn spline(points: &[[f64; 2]]) -> R {
    let lo = points.iter().map(|q| q[1]).fold(f64::INFINITY, f64::min);
    let hi = points
        .iter()
        .map(|q| q[1])
        .fold(f64::NEG_INFINITY, f64::max);
    fw(R::new(lo, hi), 16.0, lo.abs().max(hi.abs()), 0.0)
}

pub(super) fn ports(name: &str, args: &[(&str, Src, Ty)]) -> Vec<(&'static str, W)> {
    if name != "cells" {
        return Vec::new();
    }
    let n = match args.iter().find(|(q, _, _)| *q == "p") {
        Some((_, _, Ty::V(_, n))) => *n as usize,
        _ => 2,
    };
    vec![
        ("f1", W::N(Sc::F32, L::one(R::new(0.0, 4.0)))),
        ("f2", W::N(Sc::F32, L::one(R::new(0.0, R::TOP.hi)))),
        ("id", W::N(Sc::U32, L::one(full(Sc::U32)))),
        ("center", W::N(Sc::F32, L { v: [R::TOP; 4], n })),
    ]
}
