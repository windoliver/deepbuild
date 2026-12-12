use deep_canvas::ops::{cos, sin, sqrt};
use std::f64::consts::{PI, TAU};

type Vec3 = [f64; 3];

pub fn decode(bytes: &[u8]) -> Option<([u32; 2], Vec<[f32; 3]>)> {
    deep_hdr::decode(bytes, &deep_hdr::Limits::exact())
        .ok()
        .map(|image| (image.size, image.rgb))
}

pub fn sun(
    size: [u32; 2],
    rgb: &[[f32; 3]],
    threshold: f64,
    rotation: f64,
) -> Option<(Vec3, Vec3)> {
    let (c, s) = (cos(rotation.to_radians()), sin(rotation.to_radians()));
    let mut sum = [0.0; 3];
    let mut toward = [0.0; 3];
    for y in 0..size[1] {
        let theta = (f64::from(y) + 0.5) / f64::from(size[1]) * PI;
        let omega = TAU / f64::from(size[0]) * PI / f64::from(size[1]) * sin(theta);
        for x in 0..size[0] {
            let p = rgb[(y * size[0] + x) as usize].map(f64::from);
            let lum = luminance(p);
            if lum <= threshold {
                continue;
            }
            let phi = ((f64::from(x) + 0.5) / f64::from(size[0]) - 0.5) * TAU;
            let e = [sin(theta) * sin(phi), cos(theta), -sin(theta) * cos(phi)];
            let d = [c * e[0] + s * e[2], e[1], -s * e[0] + c * e[2]];
            for k in 0..3 {
                sum[k] += p[k] * omega;
                toward[k] += d[k] * lum * omega;
            }
        }
    }
    let n = sqrt(toward[0] * toward[0] + toward[1] * toward[1] + toward[2] * toward[2]);
    (n > 0.0).then(|| (toward.map(|v| v / n), sum))
}

pub fn luminance(p: Vec3) -> f64 {
    0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]
}

pub fn clipped(rgb: &mut [[f32; 3]], threshold: f64) {
    for p in rgb {
        let lum = luminance(p.map(f64::from));
        if lum > threshold {
            *p = p.map(|v| (f64::from(v) * threshold / lum) as f32);
        }
    }
}
