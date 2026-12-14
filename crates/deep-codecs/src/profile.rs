use moxcms::{
    ColorProfile, DataColorSpace, Layout, RenderingIntent, ToneReprCurve, TransformF32Executor,
    TransformOptions,
};
use serde_json::{json, Value};

use crate::Planted;

pub const KEEPS_PROFILE_BYTES: &str = "intake_keeps_profile_bytes";
pub const CONVERTS_EVERY_TAGGED: &str = "intake_converts_every_tagged";
pub const IGNORES_GAMMA: &str = "intake_ignores_gamma";
pub const PROBE_DECODES: &str = "probe_decodes_for_tag";
pub const RAISES_NO_NOTICE: &str = "intake_raises_no_notice";

pub const TOOL: &str = "moxcms";
pub const VERSION: &str = "0.8.1";

const SRGB_GAMMA: f32 = 0.45455;

#[derive(Clone, Debug, PartialEq)]
pub enum Tag {
    None,
    Srgb,
    Gamma(f32),
    Profile(String, Option<Vec<u8>>),
}

pub enum Plan {
    Keep,
    Convert(Box<ColorProfile>, String),
    Unapplied(String, String),
}

pub fn png(data: &[u8]) -> Tag {
    let mut at = 8;
    let (mut keyword, mut srgb, mut gamma) = (None, false, None);
    while let Some(head) = data.get(at..at + 8) {
        let len = u32::from_be_bytes([head[0], head[1], head[2], head[3]]) as usize;
        let kind = &head[4..8];
        let Some(body) = data.get(at + 8..(at + 8).saturating_add(len)) else {
            break;
        };
        match kind {
            b"IDAT" | b"IEND" => break,
            b"iCCP" => {
                let end = body.iter().position(|b| *b == 0).unwrap_or(body.len());
                keyword = Some(String::from_utf8_lossy(&body[..end]).into_owned());
            }
            b"sRGB" => srgb = true,
            b"gAMA" if len == 4 => {
                gamma = Some(u32::from_be_bytes([body[0], body[1], body[2], body[3]]) as f32 / 1e5)
            }
            _ => {}
        }
        at += 12 + len;
    }
    if let Some(keyword) = keyword {
        let icc = ::png::Decoder::new(std::io::Cursor::new(data))
            .read_info()
            .ok()
            .and_then(|r| r.info().icc_profile.as_ref().map(|p| p.to_vec()));
        return profile(icc, keyword);
    }
    match (srgb, gamma) {
        (true, _) => Tag::Srgb,
        (false, Some(g)) => Tag::Gamma(g),
        (false, None) => Tag::None,
    }
}

pub fn jpeg(icc: Option<Vec<u8>>) -> Tag {
    match icc {
        None => Tag::None,
        Some(icc) => profile(Some(icc), String::new()),
    }
}

fn profile(icc: Option<Vec<u8>>, fallback: String) -> Tag {
    let name = icc
        .as_deref()
        .and_then(|b| ColorProfile::new_from_slice(b).ok())
        .and_then(|p| description(&p))
        .unwrap_or(fallback);
    let name = if name.is_empty() {
        "unnamed".into()
    } else {
        name
    };
    Tag::Profile(name, icc)
}

fn description(p: &ColorProfile) -> Option<String> {
    use moxcms::ProfileText::*;
    let s = match p.description.as_ref()? {
        PlainString(s) => s.clone(),
        Localizable(l) => l.first()?.value.clone(),
        Description(d) => d.ascii_string.clone(),
    };
    let s = s.trim_end_matches('\0').trim().to_string();
    (!s.is_empty()).then_some(s)
}

impl Tag {
    pub fn probe(&self) -> Value {
        match self {
            Tag::None => json!({"tag": "none"}),
            Tag::Srgb => json!({"tag": "srgb"}),
            Tag::Gamma(g) => json!({"tag": "none", "gamma": (*g as f64 * 1e5).round() / 1e5}),
            Tag::Profile(name, _) => json!({"tag": name}),
        }
    }

    pub fn plan(&self, planted: &Planted) -> Plan {
        match self {
            Tag::Srgb if planted.is(CONVERTS_EVERY_TAGGED) => {
                Plan::Convert(Box::new(ColorProfile::new_srgb()), "sRGB".into())
            }
            Tag::Profile(..) if planted.is(KEEPS_PROFILE_BYTES) => Plan::Keep,
            Tag::Gamma(_) if planted.is(IGNORES_GAMMA) => Plan::Keep,
            Tag::None | Tag::Srgb => Plan::Keep,
            Tag::Gamma(g) if (g - SRGB_GAMMA).abs() < 0.0005 || *g <= 0.0 => Plan::Keep,
            Tag::Gamma(g) => {
                let mut p = ColorProfile::new_srgb();
                let curve = ToneReprCurve::Parametric(vec![1.0 / g]);
                p.red_trc = Some(curve.clone());
                p.green_trc = Some(curve.clone());
                p.blue_trc = Some(curve);
                p.cicp = None;
                Plan::Convert(Box::new(p), format!("gamma {g}"))
            }
            Tag::Profile(name, None) => {
                Plan::Unapplied(name.clone(), "the profile's bytes don't read".into())
            }
            Tag::Profile(name, Some(icc)) if cut_short(icc) => Plan::Unapplied(
                name.clone(),
                "the profile is cut short of the size it names".into(),
            ),
            Tag::Profile(name, Some(icc)) => match ColorProfile::new_from_slice(icc) {
                Err(e) => Plan::Unapplied(name.clone(), format!("the profile doesn't read: {e}")),
                Ok(p) if !matches!(p.color_space, DataColorSpace::Rgb | DataColorSpace::Gray) => {
                    let why = format!("a {:?} profile applies to no RGB picture", p.color_space);
                    Plan::Unapplied(name.clone(), why)
                }
                Ok(p) => match srgb_equivalent(&p) {
                    Err(e) => Plan::Unapplied(name.clone(), e),
                    Ok(true) if !planted.is(CONVERTS_EVERY_TAGGED) => Plan::Keep,
                    Ok(_) => Plan::Convert(Box::new(p), name.clone()),
                },
            },
        }
    }
}

fn cut_short(icc: &[u8]) -> bool {
    let named = icc
        .get(..4)
        .map(|b| u32::from_be_bytes([b[0], b[1], b[2], b[3]]) as usize);
    named.is_none_or(|n| icc.len() < n)
}

fn srgb_equivalent(p: &ColorProfile) -> Result<bool, String> {
    let mut src = Vec::new();
    let steps = [0u8, 32, 64, 96, 128, 160, 192, 224, 255];
    for r in steps {
        for g in steps {
            for b in steps {
                src.extend([r, g, b, 255]);
            }
        }
    }
    (0..=255u8).for_each(|v| src.extend([v, v, v, 255]));
    let out = transform(p, &src)?.0;
    Ok(src.iter().zip(&out).all(|(a, b)| a.abs_diff(*b) <= 1))
}

pub fn transform(p: &ColorProfile, rgba: &[u8]) -> Result<(Vec<u8>, u32), String> {
    let gray = p.color_space == DataColorSpace::Gray;
    let layout = if gray {
        Layout::GrayAlpha
    } else {
        Layout::Rgba
    };
    let options = TransformOptions {
        rendering_intent: RenderingIntent::RelativeColorimetric,
        allow_extended_range_rgb_xyz: true,
        ..Default::default()
    };
    let t = p
        .create_transform_f32(layout, &ColorProfile::new_srgb(), Layout::Rgba, options)
        .map_err(|e| format!("the profile can't be applied: {e}"))?;
    let threads = std::thread::available_parallelism().map_or(1, |n| n.get());
    let share = (rgba.len() / 4).div_ceil(threads).max(1) * 4;
    let parts = std::thread::scope(|s| {
        let runs: Vec<_> = rgba
            .chunks(share)
            .map(|part| s.spawn(|| convert_part(&*t, gray, part)))
            .collect();
        runs.into_iter()
            .map(|r| {
                r.join()
                    .unwrap_or_else(|_| Err("the conversion failed".into()))
            })
            .collect::<Result<Vec<_>, String>>()
    })?;
    let mut out = Vec::with_capacity(rgba.len());
    let mut clipped = 0u32;
    for (px, n) in parts {
        out.extend(px);
        clipped += n;
    }
    Ok((out, clipped))
}

fn convert_part(
    t: &TransformF32Executor,
    gray: bool,
    rgba: &[u8],
) -> Result<(Vec<u8>, u32), String> {
    let half = 0.5 / 255.0;
    let mut clipped = 0u32;
    let mut out = Vec::with_capacity(rgba.len());
    let (mut src, mut dst) = (Vec::new(), Vec::new());
    for run in rgba.chunks(4 << 16) {
        src.clear();
        match gray {
            true => src.extend(
                run.as_chunks::<4>()
                    .0
                    .iter()
                    .flat_map(|px| [px[0], px[3]].map(unit)),
            ),
            false => src.extend(run.iter().copied().map(unit)),
        }
        dst.clear();
        dst.resize(run.len(), 0f32);
        t.transform(&src, &mut dst)
            .map_err(|e| format!("the conversion failed: {e}"))?;
        for (px, from) in dst.as_chunks::<4>().0.iter().zip(run.as_chunks::<4>().0) {
            if px[..3].iter().any(|v| !(-half..=1.0 + half).contains(v)) {
                clipped += 1;
            }
            out.extend(
                px[..3]
                    .iter()
                    .map(|v| (v.clamp(0.0, 1.0) * 255.0).round() as u8),
            );
            out.push(from[3]);
        }
    }
    Ok((out, clipped))
}

fn unit(v: u8) -> f32 {
    v as f32 / 255.0
}
