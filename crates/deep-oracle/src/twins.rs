use crate::lab::{delta_e2000, lab_of_linear, linear_of_lab, srgb_encode};
use crate::metrics::{dilate, mask_of, Frame};

pub const EDITS: [&str; 5] = [
    "crush_darkest_tenth",
    "cast_2_delta_e",
    "move_subject_8px",
    "subject_mean_color",
    "blur_edges_1_5px",
];

pub fn apply(edit: &str, frame: &Frame, subject: Option<u32>) -> Result<Frame, String> {
    let needs_subject = || subject.ok_or_else(|| format!("{edit} needs the fixture's subject"));
    Ok(match edit {
        "crush_darkest_tenth" => crush_darkest_tenth(frame),
        "cast_2_delta_e" => cast(frame, 2.0, |_| true),
        "move_subject_8px" => moved(frame, needs_subject()?, 8),
        "subject_mean_color" => mean_colored(frame, needs_subject()?),
        "blur_edges_1_5px" => blurred_edges(frame, needs_subject()?, 1.5),
        other => return Err(format!("no frame edit {other}")),
    })
}

fn crush_darkest_tenth(frame: &Frame) -> Frame {
    let mut order: Vec<usize> = (0..frame.pixels()).collect();
    order.sort_by(|a, b| frame.luma(*a).total_cmp(&frame.luma(*b)));
    let mut out = frame.clone();
    for &i in order.iter().take(frame.pixels() / 10) {
        out.rgb[i * 3..i * 3 + 3].copy_from_slice(&[0, 0, 0]);
    }
    out
}

pub fn cast(frame: &Frame, by: f64, picked: impl Fn(usize) -> bool) -> Frame {
    let direction = [
        std::f64::consts::FRAC_1_SQRT_2,
        std::f64::consts::FRAC_1_SQRT_2,
    ];
    let mut out = frame.clone();
    for i in (0..frame.pixels()).filter(|i| picked(*i)) {
        let lab = lab_of_linear(frame.linear(i));
        let shifted = |t: f64| [lab[0], lab[1] + t * direction[0], lab[2] + t * direction[1]];
        let (mut lo, mut hi) = (0.0, 4.0 * by);
        for _ in 0..60 {
            let mid = (lo + hi) / 2.0;
            if delta_e2000(lab, shifted(mid)) < by {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        let rgb = linear_of_lab(shifted((lo + hi) / 2.0)).map(srgb_encode);
        out.rgb[i * 3..i * 3 + 3].copy_from_slice(&rgb);
    }
    out
}

fn moved(frame: &Frame, subject: u32, dx: usize) -> Frame {
    let (w, h) = (frame.width, frame.height);
    let was = mask_of(&frame.ids, subject);
    let mut out = frame.clone();
    for y in 0..h {
        for x in 0..w {
            let i = y * w + x;
            if was[i] {
                let fill = (0..x).rev().map(|sx| y * w + sx).find(|j| !was[*j]);
                if let Some(j) = fill {
                    out.rgb.copy_within(j * 3..j * 3 + 3, i * 3);
                    out.ids[i] = frame.ids[j];
                } else {
                    out.ids[i] = 0;
                }
            }
        }
    }
    for y in 0..h {
        for x in 0..w {
            let i = y * w + x;
            if was[i] && x + dx < w {
                let j = y * w + x + dx;
                out.rgb[j * 3..j * 3 + 3].copy_from_slice(&frame.rgb[i * 3..i * 3 + 3]);
                out.ids[j] = subject;
            }
        }
    }
    out
}

fn mean_linear(frame: &Frame, mask: &[bool]) -> [f64; 3] {
    let picked: Vec<usize> = (0..frame.pixels()).filter(|&i| mask[i]).collect();
    let mut sum = [0.0; 3];
    for &i in &picked {
        let l = frame.linear(i);
        for c in 0..3 {
            sum[c] += l[c];
        }
    }
    sum.map(|s| s / picked.len().max(1) as f64)
}

fn mean_colored(frame: &Frame, subject: u32) -> Frame {
    let mask = mask_of(&frame.ids, subject);
    let rgb = mean_linear(frame, &mask).map(srgb_encode);
    let mut out = frame.clone();
    for i in (0..frame.pixels()).filter(|&i| mask[i]) {
        out.rgb[i * 3..i * 3 + 3].copy_from_slice(&rgb);
    }
    out
}

fn blurred_edges(frame: &Frame, subject: u32, sigma: f64) -> Frame {
    let (w, h) = (frame.width, frame.height);
    let mask = mask_of(&frame.ids, subject);
    let inside_edge: Vec<bool> = {
        let outside: Vec<bool> = mask.iter().map(|m| !m).collect();
        let near_outside = dilate(&outside, w, h, 3);
        let near_inside = dilate(&mask, w, h, 3);
        (0..mask.len())
            .map(|i| near_outside[i] && near_inside[i])
            .collect()
    };
    let radius = (3.0 * sigma).ceil() as i64;
    let kernel: Vec<f64> = (-radius..=radius)
        .map(|i| (-((i * i) as f64) / (2.0 * sigma * sigma)).exp())
        .collect();
    let total: f64 = kernel.iter().sum();
    let linear: Vec<[f64; 3]> = (0..frame.pixels()).map(|i| frame.linear(i)).collect();
    let pass = |src: &[[f64; 3]], horizontal: bool| -> Vec<[f64; 3]> {
        (0..src.len())
            .map(|i| {
                let (x, y) = ((i % w) as i64, (i / w) as i64);
                let mut acc = [0.0; 3];
                for (k, weight) in kernel.iter().enumerate() {
                    let d = k as i64 - radius;
                    let (sx, sy) = if horizontal {
                        ((x + d).clamp(0, w as i64 - 1), y)
                    } else {
                        (x, (y + d).clamp(0, h as i64 - 1))
                    };
                    let s = src[(sy * w as i64 + sx) as usize];
                    for c in 0..3 {
                        acc[c] += weight * s[c];
                    }
                }
                acc.map(|v| v / total)
            })
            .collect()
    };
    let blurred = pass(&pass(&linear, true), false);
    let before = mean_linear(frame, &mask);
    let mut out = frame.clone();
    for i in (0..frame.pixels()).filter(|&i| inside_edge[i]) {
        out.rgb[i * 3..i * 3 + 3].copy_from_slice(&blurred[i].map(srgb_encode));
    }
    let after = mean_linear(&out, &mask);
    for i in (0..frame.pixels()).filter(|&i| mask[i]) {
        let l = out.linear(i);
        let kept: [u8; 3] = [0, 1, 2].map(|c| srgb_encode(l[c] + before[c] - after[c]));
        out.rgb[i * 3..i * 3 + 3].copy_from_slice(&kept);
    }
    out
}
