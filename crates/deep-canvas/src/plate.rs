use crate::geometry_audit::V3;
use crate::ops::sqrt;

fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn add(a: V3, b: V3) -> V3 {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}
fn scaled(a: V3, s: f64) -> V3 {
    [a[0] * s, a[1] * s, a[2] * s]
}
fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}
fn len(a: V3) -> f64 {
    sqrt(dot(a, a))
}
fn unit(a: V3) -> Option<V3> {
    let l = len(a);
    (l > 1e-12).then(|| scaled(a, 1.0 / l))
}

pub fn normal(corners: &[V3]) -> V3 {
    let Some(first) = corners.first() else {
        return [0.0, 1.0, 0.0];
    };
    let mut sum = [0.0; 3];
    for (k, p) in corners.iter().enumerate() {
        let q = corners[(k + 1) % corners.len()];
        sum = add(sum, cross(sub(*p, *first), sub(q, *first)));
    }
    unit(sum).unwrap_or([0.0, 1.0, 0.0])
}

fn sides(corners: &[V3]) -> impl Iterator<Item = (V3, V3)> + '_ {
    (0..corners.len()).map(|k| (corners[k], corners[(k + 1) % corners.len()]))
}

fn outward(corners: &[V3], n: V3) -> Vec<(V3, V3)> {
    sides(corners)
        .filter_map(|(a, b)| Some((a, unit(cross(sub(b, a), n))?)))
        .collect()
}

pub struct Hull {
    pub points: Vec<V3>,
    pub normals: Vec<V3>,
    pub edges: Vec<V3>,
}

pub fn of_plate(corners: &[V3], half: f64) -> Hull {
    let n = normal(corners);
    let lift = scaled(n, half);
    let points = corners
        .iter()
        .flat_map(|p| [add(*p, lift), sub(*p, lift)])
        .collect();
    let mut normals = vec![n];
    normals.extend(outward(corners, n).into_iter().map(|(_, s)| s));
    let mut edges = vec![n];
    edges.extend(sides(corners).filter_map(|(a, b)| unit(sub(b, a))));
    Hull {
        points,
        normals,
        edges,
    }
}

pub fn of_box(c: V3, axes: &[V3; 3], half: V3) -> Hull {
    let points = (0..8)
        .map(|k| {
            (0..3).fold(c, |p, j| {
                let s = if k >> j & 1 == 1 { half[j] } else { -half[j] };
                add(p, scaled(axes[j], s))
            })
        })
        .collect();
    Hull {
        points,
        normals: axes.to_vec(),
        edges: axes.to_vec(),
    }
}

fn span(points: &[V3], l: V3) -> (f64, f64) {
    points
        .iter()
        .map(|q| dot(*q, l))
        .fold((f64::INFINITY, f64::NEG_INFINITY), |(lo, hi), x| {
            (lo.min(x), hi.max(x))
        })
}

pub fn least_overlap(a: &Hull, b: &Hull) -> f64 {
    let crossed = a
        .edges
        .iter()
        .flat_map(|u| b.edges.iter().filter_map(|v| unit(cross(*u, *v))));
    a.normals
        .iter()
        .chain(&b.normals)
        .copied()
        .chain(crossed)
        .map(|l| {
            let ((alo, ahi), (blo, bhi)) = (span(&a.points, l), span(&b.points, l));
            (ahi - blo).min(bhi - alo)
        })
        .fold(f64::INFINITY, f64::min)
}

fn to_side(p: V3, a: V3, b: V3) -> f64 {
    let ab = sub(b, a);
    let l = dot(ab, ab);
    let t = if l > 0.0 {
        (dot(sub(p, a), ab) / l).clamp(0.0, 1.0)
    } else {
        0.0
    };
    len(sub(p, add(a, scaled(ab, t))))
}

pub fn signed_distance(p: V3, corners: &[V3], half: f64) -> f64 {
    let Some(first) = corners.first() else {
        return f64::INFINITY;
    };
    let n = normal(corners);
    let height = dot(sub(p, *first), n);
    let flat = sub(p, scaled(n, height));
    let past = outward(corners, n)
        .into_iter()
        .map(|(a, s)| dot(sub(flat, a), s))
        .fold(f64::NEG_INFINITY, f64::max);
    let across = if past <= 0.0 {
        past
    } else {
        sides(corners)
            .map(|(a, b)| to_side(flat, a, b))
            .fold(f64::INFINITY, f64::min)
    };
    let above = height.abs() - half;
    if across > 0.0 || above > 0.0 {
        let (x, y) = (across.max(0.0), above.max(0.0));
        sqrt(x * x + y * y)
    } else {
        across.max(above)
    }
}

pub fn bounds(corners: &[V3], half: f64) -> [V3; 2] {
    let n = normal(corners);
    let mut out = [[f64::INFINITY; 3], [f64::NEG_INFINITY; 3]];
    for p in corners {
        for k in 0..3 {
            out[0][k] = out[0][k].min(p[k] - (n[k] * half).abs());
            out[1][k] = out[1][k].max(p[k] + (n[k] * half).abs());
        }
    }
    out
}

pub fn reach(corners: &[V3], half: f64, axis: V3) -> f64 {
    let n = normal(corners);
    corners
        .iter()
        .map(|p| dot(*p, axis))
        .fold(f64::NEG_INFINITY, f64::max)
        + (dot(n, axis) * half).abs()
}

fn through(faces: impl Iterator<Item = (V3, V3)>, o: V3, d: V3) -> Option<(f64, V3)> {
    let (mut near, mut far, mut entered) = (f64::NEG_INFINITY, f64::INFINITY, [0.0; 3]);
    for (at, out) in faces {
        let (height, along) = (dot(sub(o, at), out), dot(d, out));
        if along.abs() < 1e-12 {
            if height > 0.0 {
                return None;
            }
            continue;
        }
        let t = -height / along;
        if along < 0.0 {
            if t > near {
                near = t;
                entered = out;
            }
        } else {
            far = far.min(t);
        }
    }
    (near <= far && near >= 0.0).then_some((near, entered))
}

pub fn ray(corners: &[V3], half: f64, o: V3, d: V3) -> Option<(f64, V3)> {
    let first = *corners.first()?;
    let n = normal(corners);
    let faces = [
        (add(first, scaled(n, half)), n),
        (sub(first, scaled(n, half)), scaled(n, -1.0)),
    ];
    through(faces.into_iter().chain(outward(corners, n)), o, d)
}

fn prism_faces(top: &[V3], drop: V3) -> Vec<(V3, V3)> {
    let Some(first) = top.first() else {
        return Vec::new();
    };
    let n = normal(top);
    let mut faces = vec![(*first, n), (add(*first, drop), scaled(n, -1.0))];
    faces.extend(outward(top, scaled(drop, -1.0)));
    faces
}

pub fn of_prism(top: &[V3], drop: V3) -> Hull {
    Hull {
        points: top.iter().flat_map(|p| [*p, add(*p, drop)]).collect(),
        normals: prism_faces(top, drop)
            .into_iter()
            .skip(1)
            .map(|(_, n)| n)
            .collect(),
        edges: sides(top)
            .map(|(a, b)| sub(b, a))
            .chain([drop])
            .filter_map(unit)
            .collect(),
    }
}

pub fn prism_bounds(top: &[V3], drop: V3) -> [V3; 2] {
    let mut out = [[f64::INFINITY; 3], [f64::NEG_INFINITY; 3]];
    for p in top.iter().flat_map(|p| [*p, add(*p, drop)]) {
        for k in 0..3 {
            out[0][k] = out[0][k].min(p[k]);
            out[1][k] = out[1][k].max(p[k]);
        }
    }
    out
}

pub fn prism_distance(p: V3, top: &[V3], drop: V3) -> f64 {
    let inside = prism_faces(top, drop)
        .into_iter()
        .map(|(at, n)| dot(sub(p, at), n))
        .fold(f64::NEG_INFINITY, f64::max);
    if inside <= 0.0 {
        return inside;
    }
    let under: Vec<V3> = top.iter().map(|q| add(*q, drop)).collect();
    let walls = sides(top).map(|(a, b)| vec![a, b, add(b, drop), add(a, drop)]);
    walls
        .chain([top.to_vec(), under])
        .map(|face| signed_distance(p, &face, 0.0))
        .fold(f64::INFINITY, f64::min)
}

pub fn prism_reach(top: &[V3], drop: V3, axis: V3) -> f64 {
    top.iter()
        .map(|p| dot(*p, axis))
        .fold(f64::NEG_INFINITY, f64::max)
        + dot(drop, axis).max(0.0)
}

pub fn prism_ray(top: &[V3], drop: V3, o: V3, d: V3) -> Option<(f64, V3)> {
    through(prism_faces(top, drop).into_iter(), o, d)
}

#[cfg(test)]
mod tests {
    use super::*;

    const I3: [V3; 3] = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];

    fn floor_square(y: f64) -> Vec<V3> {
        vec![[0.0, y, 0.0], [0.0, y, 1.0], [1.0, y, 1.0], [1.0, y, 0.0]]
    }

    fn wall_triangle(x: f64, lowest: f64) -> Vec<V3> {
        vec![[x, lowest, 0.2], [x, lowest + 0.5, 0.5], [x, lowest, 0.8]]
    }

    #[test]
    fn a_triangle_standing_through_a_square_overlaps_by_how_far_it_pokes_under() {
        let square = of_plate(&floor_square(0.0), 0.001);
        let through = of_plate(&wall_triangle(0.5, -0.02), 0.001);
        let d = least_overlap(&square, &through);
        assert!((d - 0.021).abs() < 1e-9, "{d}");
    }

    #[test]
    fn a_triangle_held_over_a_square_is_apart_by_the_gap_under_it() {
        let square = of_plate(&floor_square(0.0), 0.001);
        let lifted = of_plate(&wall_triangle(0.5, 0.05), 0.001);
        let d = least_overlap(&square, &lifted);
        assert!((d + 0.049).abs() < 1e-9, "{d}");
    }

    #[test]
    fn two_triangles_whose_boxes_overlap_are_apart_by_the_gap_between_their_long_sides() {
        let near_corner = vec![[0.0, 0.0, 0.0], [0.0, 0.0, 1.0], [1.0, 0.0, 0.0]];
        let far_corner = vec![[1.0, 0.0, 1.0], [1.0, 0.0, 0.3], [0.3, 0.0, 1.0]];
        let d = least_overlap(
            &of_plate(&near_corner, 0.001),
            &of_plate(&far_corner, 0.001),
        );
        assert!((d + 0.3 / sqrt(2.0)).abs() < 1e-9, "{d}");
    }

    #[test]
    fn two_sheets_lying_on_each_other_overlap_by_their_thickness_only() {
        let lower = of_plate(&floor_square(0.0), 0.000_125);
        let upper = of_plate(&floor_square(0.0), 0.000_125);
        let d = least_overlap(&lower, &upper);
        assert!((d - 0.000_25).abs() < 1e-12, "{d}");
    }

    #[test]
    fn a_plate_and_a_box_overlap_as_two_boxes_do() {
        let plate = of_plate(&floor_square(0.0), 0.01);
        let sunk = of_box([0.5, 0.05, 0.5], &I3, [0.1, 0.07, 0.1]);
        assert!((least_overlap(&plate, &sunk) - 0.03).abs() < 1e-9);
        let above = of_box([0.5, 0.2, 0.5], &I3, [0.1, 0.07, 0.1]);
        assert!((least_overlap(&plate, &above) + 0.12).abs() < 1e-9);
    }

    #[test]
    fn the_distance_to_a_plate_is_exact_over_its_face_past_its_side_and_inside() {
        let square = floor_square(0.0);
        assert!((signed_distance([0.5, 0.3, 0.5], &square, 0.01) - 0.29).abs() < 1e-12);
        assert!((signed_distance([1.3, 0.0, 0.5], &square, 0.01) - 0.3).abs() < 1e-12);
        assert!(
            (signed_distance([1.3, 0.41, 1.4], &square, 0.01) - 0.640_312_423_743_284_9).abs()
                < 1e-12
        );
        assert!((signed_distance([0.5, 0.004, 0.5], &square, 0.01) + 0.006).abs() < 1e-12);
    }

    #[test]
    fn a_ray_meets_a_plate_on_the_face_it_enters_and_misses_past_its_outline() {
        let triangle = vec![[0.0, 0.0, 0.0], [0.0, 0.0, 1.0], [1.0, 0.0, 0.0]];
        let (t, n) = ray(&triangle, 0.01, [0.2, 1.0, 0.2], [0.0, -1.0, 0.0]).expect("it meets");
        assert!(
            (t - 0.99).abs() < 1e-12 && n == [0.0, 1.0, 0.0],
            "{t} {n:?}"
        );
        assert!(ray(&triangle, 0.01, [0.8, 1.0, 0.8], [0.0, -1.0, 0.0]).is_none());
    }

    #[test]
    fn bounds_and_reach_hold_the_thickness() {
        let [lo, hi] = bounds(&floor_square(0.5), 0.01);
        for (got, want) in lo.iter().chain(&hi).zip([0.0, 0.49, 0.0, 1.0, 0.51, 1.0]) {
            assert!((got - want).abs() < 1e-12, "{lo:?} {hi:?}");
        }
        assert!((reach(&floor_square(0.5), 0.01, [0.0, 1.0, 0.0]) - 0.51).abs() < 1e-12);
    }
}
