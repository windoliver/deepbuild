use serde_json::Value;

use super::error;
use crate::hdr_video;
use crate::{mp4, Job};

#[cfg(target_os = "macos")]
#[derive(Clone, Copy)]
pub(super) struct Wide {
    pub colr: Option<mp4::Colr>,
    pub depth: u32,
    pub written: Option<mp4::Colr>,
    pub light: mp4::Light,
}

#[cfg(target_os = "macos")]
pub(super) fn of(
    job: &Job,
    codec: crate::apple::Codec,
    planted: &crate::Planted,
) -> Result<Wide, Value> {
    use hdr_video::Color;
    let name = job.s("color").unwrap_or("bt709");
    let color = Color::named(name).ok_or_else(|| error(format!("no export color {name}")))?;
    let depth = job.v.get("bit_depth").and_then(Value::as_u64).unwrap_or(8) as u32;
    if color == Color::Bt709 && depth == 8 {
        return Ok(Wide {
            colr: None,
            depth,
            written: None,
            light: mp4::Light::default(),
        });
    }
    let hevc = codec == crate::apple::Codec::Hevc;
    if !hevc || !matches!(depth, 8 | 10) || (color.hdr() && depth != 10) {
        return Err(error(format!(
            "color {name} at {depth} bits is written as HEVC, at 10 bits for PQ and HLG"
        )));
    }
    let [primaries, transfer, matrix] = color.tags();
    let given = |key: &str, default: f64| {
        let set = job.v.get("mastering").and_then(|m| m.get(key));
        set.and_then(Value::as_f64).unwrap_or(default)
    };
    let mastering = (color == Color::Bt2020Pq).then(|| {
        hdr_video::mastering_display(color, given("max_nits", 1000.0), given("min_nits", 0.001))
    });
    Ok(Wide {
        colr: Some(mp4::Colr {
            primaries,
            transfer,
            matrix,
            ..crate::mov::BT709
        }),
        depth,
        written: (color.hdr() && planted.is("hdr_tags_bt709")).then_some(crate::mov::BT709),
        light: mp4::Light {
            mastering,
            content: None,
        },
    })
}

pub(super) fn joined_light(job: &Job, first: mp4::Light) -> Result<mp4::Light, Value> {
    let content = match job.v.get("clli").filter(|v| !v.is_null()) {
        None => first.content,
        Some(v) => match (v[0].as_f64(), v[1].as_f64()) {
            (Some(max_cll), Some(max_fall)) => {
                Some(hdr_video::content_light_level(max_cll, max_fall))
            }
            _ => return Err(error("an export's clli names its MaxCLL and MaxFALL")),
        },
    };
    Ok(mp4::Light { content, ..first })
}
