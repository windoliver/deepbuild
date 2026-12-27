use super::geom::{add, cross, dot, length, lerp, order, sub, unit, V3};

pub type Polygon = Vec<V3>;
pub type Cut = [Vec<Polygon>; 2];
const SAME_PLANE: f64 = 1e-7;

pub fn points(polygons: &[Polygon]) -> Vec<V3> {
    let mut p: Vec<V3> = polygons.iter().flatten().copied().collect();
    p.sort_by(order);
    p.dedup();
    p
}

pub fn edges(poly: &Polygon) -> impl Iterator<Item = (V3, V3)> + '_ {
    let next = poly.iter().cycle().skip(1);
    poly.iter().copied().zip(next.copied())
}

fn across(poly: &Polygon) -> V3 {
    let a = poly[0];
    (1..poly.len() - 1).fold([0.0; 3], |s, i| {
        add(s, cross(sub(poly[i], a), sub(poly[i + 1], a)))
    })
}

pub fn area(poly: &Polygon) -> f64 {
    length(across(poly))
}

pub fn facing(poly: &Polygon, eps: f64) -> Option<V3> {
    let sides = edges(poly).map(|(a, b)| length(sub(b, a)));
    let n = across(poly);
    unit(n).filter(|_| length(n) > eps * sides.fold(0.0, f64::max))
}

pub fn clip(poly: &Polygon, (n, d): (V3, f64), keep_above: bool, eps: f64) -> Option<Polygon> {
    let up = if keep_above { 1.0 } else { -1.0 };
    let side = |q: V3| match up * (dot(n, q) - d) {
        s if s.abs() <= eps => 0.0,
        s => s,
    };
    if poly.iter().all(|q| side(*q) == 0.0) {
        return (up * dot(across(poly), n) < 0.0).then(|| poly.clone());
    }
    let mut out: Polygon = Vec::new();
    for (a, b) in edges(poly) {
        let (sa, sb) = (side(a), side(b));
        if sa >= 0.0 {
            out.push(a);
        }
        if (sa > 0.0 && sb < 0.0) || (sa < 0.0 && sb > 0.0) {
            out.push(match order(&a, &b).is_lt() {
                true => lerp(a, b, sa / (sa - sb)),
                false => lerp(b, a, sb / (sb - sa)),
            });
        }
    }
    out.dedup();
    if out.len() > 1 && out.first() == out.last() {
        out.pop();
    }
    (out.len() >= 3 && area(&out) > eps * eps).then_some(out)
}

pub fn split(polygons: &[Polygon], plane: (V3, f64), eps: f64) -> Cut {
    [true, false].map(|above| {
        polygons
            .iter()
            .filter_map(|p| clip(p, plane, above, eps))
            .collect()
    })
}

pub fn planes(polygons: &[Polygon], eps: f64) -> Vec<(V3, f64)> {
    let snap = |x: f64| (x / SAME_PLANE).round() * SAME_PLANE;
    let mut planes: Vec<(V3, f64)> = polygons
        .iter()
        .filter_map(|p| facing(p, eps).map(|n| (n, dot(n, p[0]))))
        .map(|(n, d)| match order(&n, &[0.0; 3]).is_lt() {
            true => (n.map(|c| snap(-c)), snap(-d)),
            false => (n.map(snap), snap(d)),
        })
        .collect();
    planes.sort_by(|a, b| order(&a.0, &b.0).then(a.1.total_cmp(&b.1)));
    planes.dedup();
    planes
}
