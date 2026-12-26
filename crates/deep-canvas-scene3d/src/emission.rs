use deep_canvas::ops;
use deep_canvas::registry::Raised;
use serde_json::{json, Value};

use crate::ies::{Distribution, HEIGHT, WIDTH};
use crate::spec::{p, ranged, P, S};

pub const MOST_SIDE: u32 = 64;
const SIDES_AT: [usize; 2] = [128, 64];

pub(crate) fn params() -> [P; 2] {
    let (none, side) = (|| json!("none"), || json!(MOST_SIDE));
    [
        p(
            "emission",
            "inset ID | sha256 | none",
            "",
            none(),
            S,
            none(),
            none(),
        ),
        ranged(
            p("emission_size", "px", "px", side(), S, side(), json!(16)),
            1.0,
            f64::from(MOST_SIDE),
        ),
    ]
}

#[derive(Clone, Debug, PartialEq)]
pub enum Source {
    Image(String),
    Inset(String),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Emission {
    pub source: Source,
    pub side: u32,
}

pub fn read(doc: &Value, params: &Value) -> Result<Option<Emission>, &'static str> {
    let source = match &params["emission"] {
        Value::Null => return Ok(None),
        Value::String(s) if s == "none" => return Ok(None),
        Value::String(s) if s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()) => {
            Source::Image(s.clone())
        }
        Value::String(s) if doc["items"][s]["kind"] == crate::inset::KIND => {
            Source::Inset(s.clone())
        }
        _ => return Err("emission"),
    };
    if params["shape"] == "disk" {
        return Err("shape");
    }
    let whole = |v: &f64| v.fract() == 0.0 && (1.0..=f64::from(MOST_SIDE)).contains(v);
    let side = match &params["emission_size"] {
        Value::Null => MOST_SIDE,
        v => v.as_f64().filter(whole).ok_or("emission_size")? as u32,
    };
    Ok(Some(Emission { source, side }))
}

pub(crate) fn rule(doc: &Value, id: &str, item: &Value) -> Vec<Raised> {
    let Err(field) = read(doc, &item["params"]) else {
        return Vec::new();
    };
    vec![Raised {
        actual: Some(item["params"][field].clone()),
        code: "out_of_range",
        severity: "error",
        path: format!("items/{id}/params/{field}"),
        what: match field {
            "emission" => format!("{id}'s emission is neither an inset, an image's hash nor none"),
            "shape" => format!("{id} is a disk, and only a rect shows a picture"),
            _ => format!("{id}'s emission_size isn't a whole number from 1 to {MOST_SIDE}"),
        },
        fix_ops: None,
    }]
}

pub fn key(sha: &str, side: u32, centre: bool) -> String {
    format!("emission:{sha}:{side}:{}", u8::from(centre))
}

pub fn sides(width: u32, height: u32, side: u32) -> [usize; 2] {
    let side = f64::from(side.clamp(1, MOST_SIDE));
    let long = f64::from(width.max(height).max(1));
    [width, height].map(|s| ((f64::from(s) * side / long).round() as usize).max(1))
}

pub fn levels([w, h]: [usize; 2]) -> usize {
    (w.max(h).max(1).ilog2() + 1) as usize
}

fn linear(c: u8) -> f64 {
    let c = f64::from(c) / 255.0;
    if c <= 0.04045 {
        c / 12.92
    } else {
        ops::pow((c + 0.055) / 1.055, 2.4)
    }
}

pub fn decoded(rgba: &[u8], covered: bool) -> Vec<[f64; 3]> {
    let light: Vec<f64> = (0..=u8::MAX).map(linear).collect();
    let texels = rgba.as_chunks::<4>().0.iter();
    let shown = |a: u8| if covered { f64::from(a) / 255.0 } else { 1.0 };
    texels
        .map(|&[r, g, b, a]| [r, g, b].map(|c| light[usize::from(c)] * shown(a)))
        .collect()
}

fn shares(from: usize, to: usize, i: usize) -> Vec<(usize, f64)> {
    let k = from as f64 / to as f64;
    let (a, b) = (i as f64 * k, (i + 1) as f64 * k);
    (a.floor() as usize..(b.ceil() as usize).min(from))
        .map(|j| (j, b.min(j as f64 + 1.0) - a.max(j as f64)))
        .filter(|(_, w)| *w > 0.0)
        .collect()
}

fn resampled(src: &[[f64; 3]], [sw, sh]: [usize; 2], [dw, dh]: [usize; 2]) -> Vec<[f64; 3]> {
    let xs: Vec<_> = (0..dw).map(|i| shares(sw, dw, i)).collect();
    let mut out = Vec::with_capacity(dw * dh);
    for y in 0..dh {
        let ys = shares(sh, dh, y);
        for x in &xs {
            let mut sum = [0.0; 3];
            let mut weight = 0.0;
            for &(r, wy) in &ys {
                for &(c, wx) in x {
                    let p = src[r * sw + c];
                    for k in 0..3 {
                        sum[k] += p[k] * wx * wy;
                    }
                    weight += wx * wy;
                }
            }
            out.push(sum.map(|s| s / weight));
        }
    }
    out
}

pub fn page(
    [width, height]: [u32; 2],
    mut texels: Vec<[f64; 3]>,
    side: u32,
    centre: bool,
    sha: &str,
) -> Distribution {
    let of = [width.max(1) as usize, height.max(1) as usize];
    texels.resize(of[0] * of[1], [0.0; 3]);
    let finest = sides(width, height, side);
    let base = resampled(&texels, of, finest);
    let count = levels(finest);
    let mut chain: Vec<([usize; 2], Vec<[f64; 3]>)> = (0..count)
        .map(|k| {
            let at = finest.map(|s| (s >> k).max(1));
            (at, resampled(&base, finest, at))
        })
        .collect();
    let mean = chain[count - 1].1[0];
    let lum = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2];
    let scale = if lum > 0.0 { 1.0 / lum } else { 0.0 };
    if centre {
        let mid = base[(finest[1] / 2) * finest[0] + finest[0] / 2];
        for (_, texels) in &mut chain {
            texels.iter_mut().for_each(|t| *t = mid);
        }
    }
    let mut rgb = vec![[0.0f32; 3]; WIDTH * HEIGHT];
    let across = 2 * MOST_SIDE as usize;
    for (k, ([w, h], texels)) in chain.iter().enumerate() {
        let x0 = across - (across >> k);
        for y in 0..*h {
            for x in 0..*w {
                rgb[y * WIDTH + x0 + x] = texels[y * w + x].map(|c| (c * scale) as f32);
            }
        }
    }
    let [sx, sy] = SIDES_AT;
    rgb[sy * WIDTH + sx] = [finest[0] as f32, finest[1] as f32, 0.0];
    Distribution {
        sha: key(sha, side, centre),
        lumens: 0.0,
        table: Vec::new(),
        rgb,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn screen() -> Vec<u8> {
        (0..36 * 64)
            .flat_map(|i| match i % 64 < 48 {
                true => [230, 140, 40, 255],
                false => [30, 80, 220, 255],
            })
            .collect()
    }

    fn at(p: &Distribution, c: usize, x: usize) -> f64 {
        f64::from(p.rgb[x][c])
    }

    #[test]
    fn the_coarsest_level_holds_the_images_linear_mean_over_its_luminance() {
        let p = page([64, 36], decoded(&screen(), false), 64, false, "s");
        let mean = [0, 1, 2].map(|c| {
            let a = [230.0, 140.0, 40.0][c] / 255.0f64;
            let b = [30.0, 80.0, 220.0][c] / 255.0f64;
            let l = |v: f64| {
                if v <= 0.04045 {
                    v / 12.92
                } else {
                    ops::pow((v + 0.055) / 1.055, 2.4)
                }
            };
            0.75 * l(a) + 0.25 * l(b)
        });
        let lum = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2];
        let last = 64 + 32 + 16 + 8 + 4 + 2;
        for (c, m) in mean.iter().enumerate() {
            assert!((at(&p, c, last) - m / lum).abs() < 2e-3 * (m / lum));
        }
        assert_eq!(levels([64, 36]), 7);
    }

    #[test]
    fn the_planted_page_holds_the_centre_texel_everywhere() {
        let p = page([64, 36], decoded(&screen(), false), 64, true, "s");
        let last = 64 + 32 + 16 + 8 + 4 + 2;
        assert!(at(&p, 2, last) < at(&p, 0, last));
    }

    #[test]
    fn a_lamp_that_cannot_show_its_picture_is_told_which_field_is_wrong() {
        let doc = json!({"items": {"screen": {"kind": crate::inset::KIND}, "wall": {"kind": "mark.box@1"}}});
        let wrong = |params: Value| {
            let raised = rule(&doc, "lamp", &json!({"params": params}));
            raised.into_iter().map(|r| r.path).collect::<Vec<_>>()
        };
        for shown in [
            json!({}),
            json!({"emission": "none"}),
            json!({"emission": "a".repeat(64)}),
            json!({"emission": "screen", "emission_size": 32.0}),
        ] {
            assert!(wrong(shown.clone()).is_empty(), "{shown}");
        }
        for (field, params) in [
            ("emission", json!({"emission": "wall"})),
            ("emission", json!({"emission": "nobody"})),
            ("shape", json!({"emission": "screen", "shape": "disk"})),
            (
                "emission_size",
                json!({"emission": "screen", "emission_size": 16.5}),
            ),
        ] {
            assert_eq!(
                wrong(params.clone()),
                [format!("items/lamp/params/{field}")],
                "{params}"
            );
        }
    }

    #[test]
    fn a_source_is_fitted_to_its_emission_size_on_its_long_side() {
        assert_eq!(sides(640, 360, 64), [64, 36]);
        assert_eq!(sides(100, 400, 32), [8, 32]);
    }
}
