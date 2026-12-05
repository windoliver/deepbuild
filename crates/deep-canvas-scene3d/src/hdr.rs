use std::f64::consts::{PI, TAU};

type Vec3 = [f64; 3];

pub fn decode(bytes: &[u8]) -> Option<([u32; 2], Vec<[f32; 3]>)> {
    let text_end = bytes.windows(2).position(|w| w == b"\n\n")? + 2;
    let header = std::str::from_utf8(&bytes[..text_end]).ok()?;
    if !header.starts_with("#?") {
        return None;
    }
    let res_end = text_end + bytes[text_end..].iter().position(|b| *b == b'\n')?;
    let res = std::str::from_utf8(&bytes[text_end..res_end]).ok()?;
    let parts: Vec<&str> = res.split_whitespace().collect();
    let (h, w) = match parts.as_slice() {
        ["-Y", h, "+X", w] => (h.parse::<u32>().ok()?, w.parse::<u32>().ok()?),
        _ => return None,
    };
    let mut at = res_end + 1;
    let mut rgb = Vec::with_capacity((w * h) as usize);
    let mut line = vec![[0u8; 4]; w as usize];
    for _ in 0..h {
        let rle = (8..32768).contains(&w)
            && bytes.get(at..at + 4)?[0] == 2
            && bytes[at + 1] == 2
            && (u32::from(bytes[at + 2]) << 8 | u32::from(bytes[at + 3])) == w;
        if rle {
            at += 4;
            for ch in 0..4 {
                let mut x = 0usize;
                while x < w as usize {
                    let n = *bytes.get(at)? as usize;
                    at += 1;
                    if n > 128 {
                        let v = *bytes.get(at)?;
                        at += 1;
                        for _ in 0..n - 128 {
                            line.get_mut(x)?[ch] = v;
                            x += 1;
                        }
                    } else {
                        for _ in 0..n {
                            line.get_mut(x)?[ch] = *bytes.get(at)?;
                            at += 1;
                            x += 1;
                        }
                    }
                }
            }
        } else {
            for px in line.iter_mut() {
                px.copy_from_slice(bytes.get(at..at + 4)?);
                at += 4;
            }
        }
        for px in &line {
            let f = if px[3] == 0 {
                0.0
            } else {
                2f32.powi(i32::from(px[3]) - 136)
            };
            rgb.push([
                f32::from(px[0]) * f,
                f32::from(px[1]) * f,
                f32::from(px[2]) * f,
            ]);
        }
    }
    Some(([w, h], rgb))
}

pub fn sun(
    size: [u32; 2],
    rgb: &[[f32; 3]],
    threshold: f64,
    rotation: f64,
) -> Option<(Vec3, Vec3)> {
    let (c, s) = (rotation.to_radians().cos(), rotation.to_radians().sin());
    let mut sum = [0.0; 3];
    let mut toward = [0.0; 3];
    for y in 0..size[1] {
        let theta = (f64::from(y) + 0.5) / f64::from(size[1]) * PI;
        let omega = TAU / f64::from(size[0]) * PI / f64::from(size[1]) * theta.sin();
        for x in 0..size[0] {
            let p = rgb[(y * size[0] + x) as usize].map(f64::from);
            let lum = luminance(p);
            if lum <= threshold {
                continue;
            }
            let phi = ((f64::from(x) + 0.5) / f64::from(size[0]) - 0.5) * TAU;
            let e = [
                theta.sin() * phi.sin(),
                theta.cos(),
                -theta.sin() * phi.cos(),
            ];
            let d = [c * e[0] + s * e[2], e[1], -s * e[0] + c * e[2]];
            for k in 0..3 {
                sum[k] += p[k] * omega;
                toward[k] += d[k] * lum * omega;
            }
        }
    }
    let n = (toward[0] * toward[0] + toward[1] * toward[1] + toward[2] * toward[2]).sqrt();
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
