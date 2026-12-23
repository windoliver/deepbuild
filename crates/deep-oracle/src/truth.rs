use std::path::Path;

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::lab::{delta_e2000, lab_of_linear, luminance};
use crate::metrics::{dilate, mask_of, Frame};
use crate::{rgb8, twins};

const LIT_SHARE: f64 = 0.1;
const EDGE_REACH: i64 = 3;
const WINDOW_REACH: i64 = 5;
const WINDOW_SIGMA: f64 = 1.5;
const MARKS: [[u8; 3]; 2] = [[255, 40, 40], [40, 120, 255]];
const OFF_PERCENT: usize = 6;
const OFF_BY: f64 = 8.0;

type Light = Vec<[f64; 3]>;

fn text<'a>(v: &'a Value, what: &str) -> Result<&'a str, String> {
    v.as_str().ok_or_else(|| format!("no {what}"))
}

fn picks(path: &str) -> Result<Vec<u32>, String> {
    let image = image::open(Path::new(path)).map_err(|e| format!("{path} can't be read: {e}"))?;
    let bytes = image.into_rgba8().into_raw();
    let pixels = bytes.as_chunks::<4>().0.iter();
    Ok(pixels.map(|p| u32::from_le_bytes(*p)).collect())
}

fn frame(path: &str, ids: &[u32]) -> Result<Frame, String> {
    let (rgb, width, height) = rgb8(Path::new(path))?;
    if ids.len() != (width * height) as usize {
        return Err(format!("{path} and the ID pass differ in size"));
    }
    Ok(Frame {
        width: width as usize,
        height: height as usize,
        rgb,
        ids: ids.to_vec(),
    })
}

fn light(path: &str) -> Result<Light, String> {
    let bytes = std::fs::read(path).map_err(|e| format!("{path} can't be read: {e}"))?;
    let pixels = bytes.as_chunks::<16>().0.iter();
    let channels = |p: &[u8; 16]| {
        [0, 4, 8].map(|c| f64::from(f32::from_le_bytes([p[c], p[c + 1], p[c + 2], p[c + 3]])))
    };
    Ok(pixels.map(channels).collect())
}

fn some_off(frame: &Frame, mask: &[bool]) -> Frame {
    let mut order = 0;
    let picked: Vec<bool> = (mask.iter())
        .map(|inside| {
            order += usize::from(*inside);
            *inside && order * OFF_PERCENT % 100 < OFF_PERCENT
        })
        .collect();
    twins::cast(frame, OFF_BY, |i| picked[i])
}

fn delta_e(a: &Frame, b: &Frame) -> Vec<f64> {
    let lab = |f: &Frame, i| lab_of_linear(f.linear(i));
    (0..a.pixels())
        .map(|i| delta_e2000(lab(a, i), lab(b, i)))
        .collect()
}

fn windowed(plane: &[f64], width: usize, height: usize) -> Vec<f64> {
    let taps: Vec<f64> = (-WINDOW_REACH..=WINDOW_REACH)
        .map(|k| (-((k * k) as f64) / (2.0 * WINDOW_SIGMA * WINDOW_SIGMA)).exp())
        .collect();
    let total: f64 = taps.iter().sum();
    let across = |from: &[f64], dx: i64, dy: i64| -> Vec<f64> {
        let at = |x: i64, y: i64| {
            let (x, y) = (x.clamp(0, width as i64 - 1), y.clamp(0, height as i64 - 1));
            from[y as usize * width + x as usize]
        };
        (0..from.len())
            .map(|i| {
                let (x, y) = ((i % width) as i64, (i / width) as i64);
                let near = (-WINDOW_REACH..=WINDOW_REACH).zip(&taps);
                near.map(|(k, tap)| tap * at(x + k * dx, y + k * dy))
                    .sum::<f64>()
                    / total
            })
            .collect()
    };
    across(&across(plane, 1, 0), 0, 1)
}

fn ssim(a: &Frame, b: &Frame) -> Vec<f64> {
    let luma = |f: &Frame| -> Vec<f64> { (0..f.pixels()).map(|i| f.luma(i)).collect() };
    let (a_luma, b_luma) = (luma(a), luma(b));
    let mean = |p: &[f64]| windowed(p, a.width, a.height);
    let product =
        |p: &[f64], q: &[f64]| mean(&p.iter().zip(q).map(|(x, y)| x * y).collect::<Vec<_>>());
    let (ma, mb) = (mean(&a_luma), mean(&b_luma));
    let (aa, bb, ab) = (
        product(&a_luma, &a_luma),
        product(&b_luma, &b_luma),
        product(&a_luma, &b_luma),
    );
    let (c1, c2) = (0.01f64.powi(2), 0.03f64.powi(2));
    (0..ma.len())
        .map(|i| {
            let (x, y) = (ma[i], mb[i]);
            (2.0 * x * y + c1) * (2.0 * (ab[i] - x * y) + c2)
                / ((x * x + y * y + c1) * (aa[i] - x * x + bb[i] - y * y + c2))
        })
        .collect()
}

fn sunlit(traced: &Light, dark: &Light, ids: &[u32]) -> Vec<f64> {
    let sun: Vec<f64> = (traced.iter().zip(dark))
        .map(|(lit, unlit)| luminance(*lit) - luminance(*unlit))
        .collect();
    let mut share = vec![0.0; ids.len()];
    let mut items: Vec<u32> = ids.iter().copied().filter(|id| *id != 0).collect();
    items.sort_unstable();
    items.dedup();
    for id in items {
        let of_item: Vec<usize> = (0..ids.len()).filter(|&i| ids[i] == id).collect();
        let mut sorted: Vec<f64> = of_item.iter().map(|&i| sun[i]).collect();
        sorted.sort_by(f64::total_cmp);
        let most = sorted[(sorted.len() - 1) * 99 / 100];
        for i in of_item {
            share[i] = if most > 0.0 { sun[i] / most } else { 0.0 };
        }
    }
    share
}

fn shadow_band(share: &[f64], ids: &[u32], width: usize, height: usize) -> Vec<bool> {
    let near = |i: usize, reach: i64| {
        let (x, y) = ((i % width) as i64, (i / width) as i64);
        let inside = move |(x, y): &(i64, i64)| {
            (0..width as i64).contains(x) && (0..height as i64).contains(y)
        };
        (y - reach..=y + reach)
            .flat_map(move |y| (x - reach..=x + reach).map(move |x| (x, y)))
            .filter(inside)
            .map(move |(x, y)| y as usize * width + x as usize)
            .filter(move |&j| ids[j] == ids[i])
    };
    let edge: Vec<bool> = (0..share.len())
        .map(|i| {
            let crosses = |j: usize| (share[i] < 0.5) != (share[j] < 0.5);
            ids[i] != 0 && near(i, 1).any(crosses) && {
                let (low, high) = near(i, EDGE_REACH).fold((1.0, 0.0), |(low, high), j| {
                    (share[j].min(low), share[j].max(high))
                });
                high - low >= 0.5
            }
        })
        .collect();
    let reached = dilate(&edge, width, height, EDGE_REACH);
    (0..share.len())
        .map(|i| reached[i] && near(i, EDGE_REACH).any(|j| edge[j]))
        .collect()
}

fn pooled(values: &[f64], mask: &[bool]) -> Result<Vec<f64>, String> {
    let inside: Vec<f64> = (values.iter().zip(mask))
        .filter(|(_, m)| **m)
        .map(|(v, _)| *v)
        .collect();
    match inside.is_empty() {
        true => Err("a region holds no pixel".into()),
        false => Ok(inside),
    }
}

fn mean(values: &[f64]) -> f64 {
    values.iter().sum::<f64>() / values.len().max(1) as f64
}

fn share_of(values: &[f64], held: impl Fn(f64) -> bool) -> f64 {
    values.iter().filter(|v| held(**v)).count() as f64 / values.len().max(1) as f64
}

fn not_finite(light: &Light, width: usize) -> Value {
    let broken = |i: &usize| light[*i].iter().any(|c| !c.is_finite());
    let mut at = (0..light.len()).filter(broken);
    let first = at.next();
    json!({
        "pixels": usize::from(first.is_some()) + at.count(),
        "first": first.map(|i| [i % width, i / width]),
    })
}

fn linear_mean(light: &Light, mask: &[bool]) -> [f64; 3] {
    [0, 1, 2].map(|c| {
        let inside = light.iter().zip(mask).filter(|(_, m)| **m);
        mean(&inside.map(|(p, _)| p[c]).collect::<Vec<_>>())
    })
}

fn save(dir: &Path, width: usize, height: usize, rgb: Vec<u8>) -> Result<Value, String> {
    let path = dir.join(format!("{:x}.png", Sha256::digest(&rgb)));
    image::RgbImage::from_raw(width as u32, height as u32, rgb)
        .ok_or("a picture's size")?
        .save(&path)
        .map_err(|e| e.to_string())?;
    Ok(json!(path.to_string_lossy()))
}

pub fn truth(request: &Value) -> Result<Value, String> {
    let ids = picks(text(&request["ids"], "ids")?)?;
    let shown = |side: &str| frame(text(&request[side]["frame"], "frame")?, &ids);
    let (traced, mut raster) = (shown("traced")?, shown("raster")?);
    let linear = |side: &str| light(text(&request[side]["linear"], "linear")?);
    let (traced_light, raster_light) = (linear("traced")?, linear("raster")?);
    let limit = |k: &str| request[k].as_f64().ok_or_else(|| format!("no {k}"));
    let (most, least) = (limit("delta_e")?, limit("ssim")?);
    let (width, height) = (traced.width, traced.height);
    let dir = Path::new(text(&request["pictures"], "pictures")?);
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;

    let sphere = request["sphere"]
        .as_u64()
        .map(|id| mask_of(&ids, id as u32));
    let (colored, band) = match &sphere {
        Some(mask) => (mask.clone(), None),
        None => {
            let dark = light(text(&request["dark"], "dark")?)?;
            let share = sunlit(&traced_light, &dark, &ids);
            let lit = share.iter().map(|s| *s > LIT_SHARE).collect();
            (lit, Some(shadow_band(&share, &ids, width, height)))
        }
    };
    match request["edit"].as_str() {
        None => {}
        Some("lit_pixels_off") => raster = some_off(&raster, &colored),
        Some(other) => return Err(format!("no frame edit {other}")),
    }

    let off = delta_e(&traced, &raster);
    let alike = ssim(&traced, &raster);
    let colors = pooled(&off, &colored)?;
    let mut region = json!({
        "pixels": colors.len(), "fraction": share_of(&colors, |d| d < most), "delta_e": mean(&colors),
    });
    let mut regions = json!({});
    let mut masks = json!({});
    let white = |mask: &[bool]| -> Vec<u8> {
        let shade = |inside: &bool| [if *inside { 255 } else { 0 }; 3];
        mask.iter().flat_map(shade).collect()
    };
    match &band {
        Some(band) => {
            let edges = pooled(&alike, band)?;
            regions["lit"] = region;
            regions["shadow_band"] = json!({"pixels": edges.len(), "ssim": mean(&edges)});
            masks["lit"] = save(dir, width, height, white(&colored))?;
            masks["shadow_band"] = save(dir, width, height, white(band))?;
        }
        None => {
            region["linear"] = json!({
                "raster": linear_mean(&raster_light, &colored), "traced": linear_mean(&traced_light, &colored),
            });
            regions["sphere"] = region;
            masks["sphere"] = save(dir, width, height, white(&colored))?;
        }
    }
    let failing = (0..ids.len()).flat_map(|i| {
        let edge = band.as_ref().is_some_and(|b| b[i]) && alike[i] <= least;
        let marks = [colored[i] && off[i] >= most, edge];
        match marks.iter().position(|m| *m) {
            Some(k) => MARKS[k],
            None => [0, 1, 2].map(|c| traced.rgb[i * 3 + c] / 3),
        }
    });
    let mut broken = json!({
        "raster": not_finite(&raster_light, width), "traced": not_finite(&traced_light, width),
    });
    for (name, path) in request["also"].as_object().into_iter().flatten() {
        broken[name] = not_finite(&light(text(path, name)?)?, width);
    }
    let mut answer = json!({
        "not_finite": broken,
        "regions": regions, "masks": masks,
        "frame": {"ssim": mean(&alike), "delta_e": mean(&off)},
        "frames": {
            "raster": save(dir, width, height, raster.rgb.clone())?,
            "traced": save(dir, width, height, traced.rgb.clone())?,
        },
        "failing": save(dir, width, height, failing.collect())?,
    });
    if !request["ablation"].is_null() {
        let changed = |side: &str, own: &Frame| -> Result<f64, String> {
            let twin = frame(text(&request["ablation"][side], "ablation")?, &ids)?;
            Ok(share_of(&pooled(&delta_e(own, &twin), &colored)?, |d| {
                d > most
            }))
        };
        answer["ablation"] =
            json!({"raster": changed("raster", &raster)?, "traced": changed("traced", &traced)?});
    }
    Ok(answer)
}
