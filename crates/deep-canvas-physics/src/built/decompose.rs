use super::geom::{cross, dot, lerp, order, sub, unit, V3};
use super::hull::{hull, tolerance};

type Polygon = Vec<V3>;

#[derive(Clone)]
struct Piece {
    polygons: Vec<Polygon>,
    concavity: f64,
}

fn points(polygons: &[Polygon]) -> Vec<V3> {
    let mut p: Vec<V3> = polygons.iter().flatten().copied().collect();
    p.sort_by(order);
    p.dedup();
    p
}

fn samples(polygons: &[Polygon]) -> Vec<V3> {
    let mut p = points(polygons);
    for poly in polygons {
        let n = poly.len() as f64;
        p.push(
            poly.iter()
                .fold([0.0; 3], |c, q| [0, 1, 2].map(|k| c[k] + q[k] / n)),
        );
        for (i, a) in poly.iter().enumerate() {
            p.push(lerp(*a, poly[(i + 1) % poly.len()], 0.5));
        }
    }
    p
}

fn concavity(polygons: &[Polygon]) -> f64 {
    let Some(h) = hull(&points(polygons)) else {
        return 0.0;
    };
    samples(polygons)
        .iter()
        .map(|q| h.depth(*q))
        .fold(0.0, f64::max)
}

fn plane_of(poly: &Polygon) -> Option<(V3, f64)> {
    let a = poly[0];
    let n = (1..poly.len().saturating_sub(1))
        .find_map(|i| unit(cross(sub(poly[i], a), sub(poly[i + 1], a))))?;
    Some((n, dot(n, a)))
}

fn area(poly: &Polygon) -> f64 {
    let a = poly[0];
    let n = (1..poly.len() - 1).fold([0.0; 3], |s, i| {
        let c = cross(sub(poly[i], a), sub(poly[i + 1], a));
        [s[0] + c[0], s[1] + c[1], s[2] + c[2]]
    });
    dot(n, n)
}

fn clip(poly: &Polygon, n: V3, d: f64, keep_above: bool, eps: f64) -> Option<Polygon> {
    let side = |q: V3| {
        let s = dot(n, q) - d;
        let s = if keep_above { s } else { -s };
        if s.abs() <= eps {
            0.0
        } else {
            s
        }
    };
    if poly.iter().all(|q| side(*q) == 0.0) {
        let facing = plane_of(poly).map_or(0.0, |(m, _)| dot(m, n));
        let mine = if keep_above {
            facing < 0.0
        } else {
            facing > 0.0
        };
        return mine.then(|| poly.clone());
    }
    let mut out: Polygon = Vec::new();
    for (i, a) in poly.iter().enumerate() {
        let b = poly[(i + 1) % poly.len()];
        let (sa, sb) = (side(*a), side(b));
        if sa >= 0.0 {
            out.push(*a);
        }
        if (sa > 0.0 && sb < 0.0) || (sa < 0.0 && sb > 0.0) {
            out.push(lerp(*a, b, sa / (sa - sb)));
        }
    }
    out.dedup();
    if out.len() > 1 && out.first() == out.last() {
        out.pop();
    }
    (out.len() >= 3 && area(&out) > eps * eps * eps * eps).then_some(out)
}

fn split(polygons: &[Polygon], n: V3, d: f64, eps: f64) -> [Vec<Polygon>; 2] {
    [true, false].map(|above| {
        polygons
            .iter()
            .filter_map(|p| clip(p, n, d, above, eps))
            .collect()
    })
}

fn candidates(polygons: &[Polygon], eps: f64) -> Vec<(V3, f64)> {
    let snap = |x: f64| (x / eps).round() * eps;
    let mut planes: Vec<(V3, f64)> = polygons
        .iter()
        .filter_map(plane_of)
        .map(|(n, d)| match order(&n, &[0.0; 3]).is_lt() {
            true => (n.map(|c| snap(-c)), snap(-d)),
            false => (n.map(snap), snap(d)),
        })
        .collect();
    planes.sort_by(|a, b| order(&a.0, &b.0).then(a.1.total_cmp(&b.1)));
    planes.dedup();
    planes
}

fn separates(polygons: &[Polygon], n: V3, d: f64, eps: f64) -> bool {
    let p = points(polygons);
    p.iter().any(|q| dot(n, *q) - d > eps) && p.iter().any(|q| dot(n, *q) - d < -eps)
}

pub fn pieces(triangles: &[[V3; 3]], max_hulls: usize) -> Vec<Vec<V3>> {
    let polygons: Vec<Polygon> = triangles.iter().map(|t| t.to_vec()).collect();
    let eps = tolerance(&points(&polygons)) * 1e3;
    let mut done: Vec<Piece> = vec![Piece {
        concavity: concavity(&polygons),
        polygons,
    }];
    while done.len() < max_hulls.max(1) {
        let Some(worst) = (0..done.len()).filter(|&i| done[i].concavity > eps).fold(
            None,
            |b: Option<usize>, i| match b {
                Some(k) if done[k].concavity >= done[i].concavity => b,
                _ => Some(i),
            },
        ) else {
            break;
        };
        let piece = &done[worst].polygons;
        let best = candidates(piece, eps)
            .into_iter()
            .filter(|(n, d)| separates(piece, *n, *d, eps))
            .map(|(n, d)| {
                let [a, b] = split(piece, n, d, eps);
                let (ca, cb) = (concavity(&a), concavity(&b));
                (
                    ca + cb,
                    Piece {
                        polygons: a,
                        concavity: ca,
                    },
                    Piece {
                        polygons: b,
                        concavity: cb,
                    },
                )
            })
            .fold(None, |b: Option<(f64, Piece, Piece)>, c| match b {
                Some(k) if k.0 <= c.0 => Some(k),
                _ => Some(c),
            });
        let Some((_, a, b)) = best else {
            done[worst].concavity = 0.0;
            continue;
        };
        done[worst] = a;
        done.insert(worst + 1, b);
    }
    done.into_iter().map(|p| points(&p.polygons)).collect()
}
