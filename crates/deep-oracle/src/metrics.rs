use crate::lab::{delta_e2000, lab_of_linear, luminance, srgb_decode};

#[derive(Clone)]
pub struct Frame {
    pub width: usize,
    pub height: usize,
    pub rgb: Vec<u8>,
    pub ids: Vec<u32>,
}

impl Frame {
    pub fn pixels(&self) -> usize {
        self.width * self.height
    }

    pub fn linear(&self, i: usize) -> [f64; 3] {
        [0, 1, 2].map(|c| srgb_decode(self.rgb[i * 3 + c]))
    }

    pub fn luma(&self, i: usize) -> f64 {
        let p = &self.rgb[i * 3..i * 3 + 3];
        (0.2126 * f64::from(p[0]) + 0.7152 * f64::from(p[1]) + 0.0722 * f64::from(p[2])) / 255.0
    }
}

pub fn dark_share(frame: &Frame) -> f64 {
    let dark = (0..frame.pixels())
        .filter(|&i| {
            let p = &frame.rgb[i * 3..i * 3 + 3];
            deep_gpu::guard::is_dark([p[0], p[1], p[2]])
        })
        .count();
    dark as f64 / frame.pixels().max(1) as f64
}

pub fn is_blank(frame: &Frame) -> bool {
    let bgra: Vec<u8> = frame
        .rgb
        .as_chunks::<3>()
        .0
        .iter()
        .flat_map(|p| [p[2], p[1], p[0], 255])
        .collect();
    deep_gpu::guard::is_blank(&bgra)
}

pub fn crushed_share(frame: &Frame) -> f64 {
    let crushed = (0..frame.pixels())
        .filter(|&i| frame.luma(i) <= 1.0 / 255.0)
        .count();
    crushed as f64 / frame.pixels().max(1) as f64
}

pub fn mask_of(ids: &[u32], id: u32) -> Vec<bool> {
    ids.iter().map(|v| *v == id).collect()
}

pub fn dilate(mask: &[bool], width: usize, height: usize, radius: i64) -> Vec<bool> {
    let mut out = vec![false; mask.len()];
    for y in 0..height as i64 {
        for x in 0..width as i64 {
            let hit = (-radius..=radius).any(|dy| {
                (-radius..=radius).any(|dx| {
                    let (nx, ny) = (x + dx, y + dy);
                    nx >= 0
                        && ny >= 0
                        && nx < width as i64
                        && ny < height as i64
                        && mask[(ny * width as i64 + nx) as usize]
                })
            });
            out[(y * width as i64 + x) as usize] = hit;
        }
    }
    out
}

pub fn subject_mean(map: &[f32], mask: &[bool]) -> Option<f64> {
    let picked: Vec<f64> = map
        .iter()
        .zip(mask)
        .filter(|(_, m)| **m)
        .map(|(v, _)| f64::from(*v))
        .collect();
    (!picked.is_empty()).then(|| picked.iter().sum::<f64>() / picked.len() as f64)
}

pub fn percentile_95(map: &[f32]) -> f64 {
    let mut sorted: Vec<f32> = map.to_vec();
    sorted.sort_by(f32::total_cmp);
    let rank = ((0.95 * sorted.len() as f64).ceil() as usize).clamp(1, sorted.len().max(1));
    sorted.get(rank - 1).copied().map_or(0.0, f64::from)
}

fn prewitt(luma: &[f64], width: usize, height: usize) -> Vec<f64> {
    let at = |x: i64, y: i64| {
        let (cx, cy) = (
            x.clamp(0, width as i64 - 1) as usize,
            y.clamp(0, height as i64 - 1) as usize,
        );
        luma[cy * width + cx]
    };
    let mut out = vec![0.0; width * height];
    for y in 0..height as i64 {
        for x in 0..width as i64 {
            let gx = (at(x - 1, y - 1) + at(x - 1, y) + at(x - 1, y + 1)
                - at(x + 1, y - 1)
                - at(x + 1, y)
                - at(x + 1, y + 1))
                / 3.0;
            let gy = (at(x - 1, y - 1) + at(x, y - 1) + at(x + 1, y - 1)
                - at(x - 1, y + 1)
                - at(x, y + 1)
                - at(x + 1, y + 1))
                / 3.0;
            out[y as usize * width + x as usize] = (gx * gx + gy * gy).sqrt();
        }
    }
    out
}

pub fn gmsd(oracle: &Frame, ours: &Frame, region: &[bool]) -> f64 {
    let luma = |f: &Frame| -> Vec<f64> {
        f.rgb
            .as_chunks::<3>()
            .0
            .iter()
            .map(|p| 0.299 * f64::from(p[0]) + 0.587 * f64::from(p[1]) + 0.114 * f64::from(p[2]))
            .collect()
    };
    let (mr, md) = (
        prewitt(&luma(oracle), oracle.width, oracle.height),
        prewitt(&luma(ours), ours.width, ours.height),
    );
    const C: f64 = 170.0;
    let gms: Vec<f64> = (0..mr.len())
        .filter(|&i| region[i])
        .map(|i| (2.0 * mr[i] * md[i] + C) / (mr[i] * mr[i] + md[i] * md[i] + C))
        .collect();
    if gms.is_empty() {
        return 0.0;
    }
    let mean = gms.iter().sum::<f64>() / gms.len() as f64;
    (gms.iter().map(|g| (g - mean).powi(2)).sum::<f64>() / gms.len() as f64).sqrt()
}

pub fn delta_e_exposure_removed(oracle: &Frame, ours: &Frame, region: &[bool]) -> f64 {
    let picked: Vec<usize> = (0..oracle.pixels()).filter(|&i| region[i]).collect();
    if picked.is_empty() {
        return 0.0;
    }
    let mean_y = |f: &Frame| picked.iter().map(|&i| luminance(f.linear(i))).sum::<f64>();
    let (yo, yd) = (mean_y(oracle), mean_y(ours));
    let k = if yd > 0.0 { yo / yd } else { 1.0 };
    picked
        .iter()
        .map(|&i| {
            let d = ours.linear(i).map(|v| v * k);
            delta_e2000(lab_of_linear(oracle.linear(i)), lab_of_linear(d))
        })
        .sum::<f64>()
        / picked.len() as f64
}

pub fn iou(a: &[bool], b: &[bool]) -> f64 {
    let both = a.iter().zip(b).filter(|(x, y)| **x && **y).count();
    let either = a.iter().zip(b).filter(|(x, y)| **x || **y).count();
    if either == 0 {
        1.0
    } else {
        both as f64 / either as f64
    }
}

pub fn lowest_item_iou(oracle: &[u32], ours: &[u32]) -> f64 {
    let mut ids: Vec<u32> = oracle
        .iter()
        .chain(ours)
        .copied()
        .filter(|v| *v != 0)
        .collect();
    ids.sort_unstable();
    ids.dedup();
    ids.iter()
        .map(|id| iou(&mask_of(oracle, *id), &mask_of(ours, *id)))
        .fold(1.0, f64::min)
}
