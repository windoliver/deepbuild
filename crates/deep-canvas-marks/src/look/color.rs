use deep_canvas::color::{oklab_to_srgb, srgb_to_oklab, Oklab, Srgb};
use deep_canvas::ops;

use crate::scene::Rgb;

pub(super) fn encode([l, a, b]: [f64; 3]) -> Rgb {
    let c = oklab_to_srgb(Oklab { l, a, b });
    let byte = |v: f64| (v.clamp(0.0, 1.0) * 255.0).round() as u8;
    [byte(c.r), byte(c.g), byte(c.b)]
}

pub(super) fn lab(c: Rgb) -> Oklab {
    srgb_to_oklab(Srgb {
        r: f64::from(c[0]) / 255.0,
        g: f64::from(c[1]) / 255.0,
        b: f64::from(c[2]) / 255.0,
    })
}

pub(super) fn delta(p: Oklab, q: Oklab) -> f64 {
    ops::sqrt((p.l - q.l) * (p.l - q.l) + (p.a - q.a) * (p.a - q.a) + (p.b - q.b) * (p.b - q.b))
}

pub fn distance(a: Rgb, b: Rgb) -> f64 {
    delta(lab(a), lab(b))
}

const MACHADO_100: [(&str, [[f64; 3]; 3]); 3] = [
    (
        "protanopia",
        [
            [0.152286, 1.052583, -0.204868],
            [0.114503, 0.786281, 0.099216],
            [-0.003882, -0.048116, 1.051998],
        ],
    ),
    (
        "deuteranopia",
        [
            [0.367322, 0.860646, -0.227968],
            [0.280085, 0.672501, 0.047413],
            [-0.011820, 0.042940, 0.968881],
        ],
    ),
    (
        "tritanopia",
        [
            [1.255528, -0.076749, -0.178779],
            [-0.078411, 0.930809, 0.147602],
            [0.004733, 0.691367, 0.303900],
        ],
    ),
];

pub fn nearest_vision(a: Rgb, b: Rgb) -> (&'static str, f64) {
    let lin = |c: Rgb| c.map(|v| deep_canvas::color::srgb_decode(f64::from(v) / 255.0));
    let oklab = |[r, g, b]: [f64; 3]| {
        deep_canvas::color::linear_to_oklab(deep_canvas::color::LinearRgb { r, g, b })
    };
    let (la, lb) = (lin(a), lin(b));
    let mut nearest = ("seen", delta(oklab(la), oklab(lb)));
    for (vision, m) in MACHADO_100 {
        let sim = |c: [f64; 3]| m.map(|row| row[0] * c[0] + row[1] * c[1] + row[2] * c[2]);
        let d = delta(oklab(sim(la)), oklab(sim(lb)));
        if d < nearest.1 {
            nearest = (vision, d);
        }
    }
    nearest
}

pub fn deuteranopia_distance(a: Rgb, b: Rgb) -> f64 {
    let lin = |c: Rgb| c.map(|v| deep_canvas::color::srgb_decode(f64::from(v) / 255.0));
    let m = MACHADO_100[1].1;
    let seen = |c: Rgb| {
        let c = lin(c);
        let [r, g, b] = m.map(|row| row[0] * c[0] + row[1] * c[1] + row[2] * c[2]);
        deep_canvas::color::linear_to_oklab(deep_canvas::color::LinearRgb { r, g, b })
    };
    delta(seen(a), seen(b))
}

pub(super) fn luminance(c: Rgb) -> f64 {
    let lin = |v: u8| deep_canvas::color::srgb_decode(f64::from(v) / 255.0);
    0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
}

pub(super) fn ratio(x: f64, y: f64) -> f64 {
    (x.max(y) + 0.05) / (x.min(y) + 0.05)
}

pub fn contrast(a: Rgb, b: Rgb) -> f64 {
    ratio(luminance(a), luminance(b))
}
