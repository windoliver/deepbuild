use deep_canvas::camera::Vec3;

use crate::scene::{Camera, Depth};

pub(super) fn frustum(camera: &Camera) -> [(Vec3, f64); 6] {
    let m = camera.flat().clip(Depth::Reversed);
    let row = |i: usize| m[i];
    let plane = |a: [f64; 4], s: f64, b: [f64; 4]| {
        (
            [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2]],
            a[3] + s * b[3],
        )
    };
    let (w, x, y, z) = (row(3), row(0), row(1), row(2));
    [
        plane(w, 1.0, x),
        plane(w, -1.0, x),
        plane(w, 1.0, y),
        plane(w, -1.0, y),
        plane(z, 0.0, z),
        plane(w, -1.0, z),
    ]
}

pub(super) fn sub(a: Vec3, b: Vec3) -> Vec3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

pub(super) fn dot(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
