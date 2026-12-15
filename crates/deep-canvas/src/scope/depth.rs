use super::{distance, LINE_PX, POINT_PX};
use crate::camera::Projector;

pub(super) fn path_depth(view: &Projector, points: &[[f64; 3]], at: [f64; 2]) -> Option<f64> {
    let projected: Vec<_> = points.iter().filter_map(|p| view.project(*p)).collect();
    if projected.len() != points.len() {
        return None;
    }
    if let [only] = projected.as_slice() {
        return (distance([only.x, only.y], at) <= POINT_PX).then_some(only.depth);
    }
    projected
        .windows(2)
        .filter_map(|w| {
            let (a, b) = ([w[0].x, w[0].y], [w[1].x, w[1].y]);
            let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
            let len2 = dx * dx + dy * dy;
            let k = if len2 > 0.0 {
                (((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / len2).clamp(0.0, 1.0)
            } else {
                0.0
            };
            let near = [a[0] + dx * k, a[1] + dy * k];
            (distance(near, at) <= LINE_PX).then(|| w[0].depth + (w[1].depth - w[0].depth) * k)
        })
        .min_by(f64::total_cmp)
}

pub(super) fn face_depth(
    view: &Projector,
    centre: [f64; 3],
    half: [f64; 3],
    at: [f64; 2],
) -> Option<f64> {
    let corner = |bits: usize| {
        let s = |axis: usize| if bits >> axis & 1 == 1 { 1.0 } else { -1.0 };
        [0, 1, 2].map(|k| centre[k] + s(k) * half[k])
    };
    let projected: Vec<_> = (0..8)
        .map(|b| view.project(corner(b)))
        .collect::<Option<_>>()?;
    let faces = [
        [0, 2, 6, 4],
        [1, 3, 7, 5],
        [0, 1, 5, 4],
        [2, 3, 7, 6],
        [0, 1, 3, 2],
        [4, 5, 7, 6],
    ];
    faces
        .iter()
        .enumerate()
        .filter(|(_, face)| {
            let q: Vec<[f64; 2]> = face
                .iter()
                .map(|&i| [projected[i].x, projected[i].y])
                .collect();
            let side = |a: [f64; 2], b: [f64; 2]| {
                (b[0] - a[0]) * (at[1] - a[1]) - (b[1] - a[1]) * (at[0] - a[0])
            };
            let signs: Vec<f64> = (0..4).map(|i| side(q[i], q[(i + 1) % 4])).collect();
            signs.iter().all(|s| *s >= 0.0) || signs.iter().all(|s| *s <= 0.0)
        })
        .map(|(f, _)| {
            let mut point = centre;
            let mut normal = [0.0; 3];
            let sign = if f % 2 == 1 { 1.0 } else { -1.0 };
            point[f / 2] += sign * half[f / 2];
            normal[f / 2] = 1.0;
            view.depth_on_plane(
                at[0],
                at[1],
                view.to_view(point),
                view.direction_to_view(normal),
            )
        })
        .min_by(f64::total_cmp)
}
