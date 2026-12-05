use deep_canvas::camera::Vec3;
use deep_canvas::ops;

pub fn temperature(kelvin: f64) -> Vec3 {
    let lobe = |l: f64, mu: f64, s1: f64, s2: f64| {
        let t = (l - mu) / if l < mu { s1 } else { s2 };
        ops::exp(-0.5 * t * t)
    };
    let t = kelvin.clamp(1000.0, 40_000.0);
    let mut xyz = [0.0; 3];
    for nm in 380..=780 {
        let l = f64::from(nm);
        let b = 1.0 / (ops::powi(l * 1e-9, 5) * (ops::exp(1.4388e-2 / (l * 1e-9 * t)) - 1.0));
        xyz[0] += b
            * (1.056 * lobe(l, 599.8, 37.9, 31.0) + 0.362 * lobe(l, 442.0, 16.0, 26.7)
                - 0.065 * lobe(l, 501.1, 20.4, 26.2));
        xyz[1] += b * (0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1));
        xyz[2] += b * (1.217 * lobe(l, 437.0, 11.8, 36.0) + 0.681 * lobe(l, 459.0, 26.0, 13.8));
    }
    let [x, y, z] = xyz.map(|c| c / xyz[1]);
    let rgb = [
        (3.240_454_2 * x - 1.537_138_5 * y - 0.498_531_4 * z).max(0.0),
        (-0.969_266 * x + 1.876_010_8 * y + 0.041_556 * z).max(0.0),
        (0.055_643_4 * x - 0.204_025_9 * y + 1.057_225_2 * z).max(0.0),
    ];
    let lum = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    rgb.map(|c| c / lum)
}
