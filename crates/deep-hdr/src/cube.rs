use deep_canvas::ops::{cos, sin};
use serde_json::{json, Value};

use crate::{decode, over_cap, refused, Image, Kind, Limits};

pub const FACES: [&str; 6] = ["+x", "-x", "+y", "-y", "+z", "-z"];

struct Face {
    size: u32,
    rgb: Vec<[f32; 3]>,
}

fn face(bytes: &[u8], name: &str, limits: &Limits) -> Result<(Face, bool), Value> {
    let image = decode(bytes, limits).map_err(|mut r| {
        r["refused"]["face"] = json!(name);
        r
    })?;
    let (size, rgb, hdr) = (image.size, image.rgb, image.hdr);
    if size[0] != size[1] {
        return Err(refused(
            "face_size",
            json!({"face": name, "size": size, "why": "a face is square"}),
        ));
    }
    Ok((Face { size: size[0], rgb }, hdr))
}

fn direction_face(d: [f64; 3]) -> (usize, f64, f64) {
    let [x, y, z] = d;
    let (ax, ay, az) = (x.abs(), y.abs(), z.abs());
    let (i, sc, tc, ma) = if ax >= ay && ax >= az {
        if x > 0.0 {
            (0, -z, -y, ax)
        } else {
            (1, z, -y, ax)
        }
    } else if ay >= az {
        if y > 0.0 {
            (2, x, z, ay)
        } else {
            (3, x, -z, ay)
        }
    } else if z > 0.0 {
        (4, x, -y, az)
    } else {
        (5, -x, -y, az)
    };
    (i, (sc / ma + 1.0) / 2.0, (tc / ma + 1.0) / 2.0)
}

pub fn cube(faces: [&[u8]; 6], limits: &Limits) -> Result<Image, Value> {
    let mut decoded = vec![];
    for (bytes, name) in faces.iter().zip(FACES) {
        decoded.push((face(bytes, name, limits)?, name));
    }
    let n = decoded[0].0 .0.size;
    if let Some((f, name)) = decoded.iter().find(|(f, _)| f.0.size != n) {
        return Err(refused(
            "face_size",
            json!({"face": name, "size": [f.0.size, f.0.size], "expected": [n, n]}),
        ));
    }
    let size = [(n * 4).max(1024), (n * 2).max(512)];
    if let Some(r) = over_cap(
        size,
        crate::store::bytes_per_texel(&limits.planted) as f64,
        limits,
    ) {
        return Err(r);
    }
    let hdr = decoded.iter().any(|(f, _)| f.1);
    let mut rgb = Vec::with_capacity(size[0] as usize * size[1] as usize);
    for y in 0..size[1] {
        for x in 0..size[0] {
            let u = (f64::from(x) + 0.5) / f64::from(size[0]);
            let v = (f64::from(y) + 0.5) / f64::from(size[1]);
            let phi = (u - 0.5) * std::f64::consts::TAU;
            let theta = v * std::f64::consts::PI;
            let (st, ct) = (sin(theta), cos(theta));
            let d = [st * sin(phi), ct, -st * cos(phi)];
            let (i, s, t) = direction_face(d);
            let f = &decoded[i].0 .0;
            let fx = (s * f64::from(n) - 0.5).clamp(0.0, f64::from(n - 1));
            let fy = (t * f64::from(n) - 0.5).clamp(0.0, f64::from(n - 1));
            let (x0, y0) = (fx.floor() as u32, fy.floor() as u32);
            let (x1, y1) = ((x0 + 1).min(n - 1), (y0 + 1).min(n - 1));
            let (tx, ty) = ((fx - f64::from(x0)) as f32, (fy - f64::from(y0)) as f32);
            let at = |x: u32, y: u32| f.rgb[(y * n + x) as usize];
            let mut c = [0f32; 3];
            for k in 0..3 {
                let top = at(x0, y0)[k] * (1.0 - tx) + at(x1, y0)[k] * tx;
                let bottom = at(x0, y1)[k] * (1.0 - tx) + at(x1, y1)[k] * tx;
                c[k] = top * (1.0 - ty) + bottom * ty;
            }
            rgb.push(c);
        }
    }
    Ok(Image {
        size,
        rgb,
        kind: Kind::Cube,
        hdr,
        dropped: vec![],
        warnings: vec![],
    })
}
