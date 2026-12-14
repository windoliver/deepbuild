use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Arc;

use deep_canvas_marks::color_transform::{self, Refused, Transform};
use deep_canvas_marks::finish;
use serde_json::{json, Value};

use crate::Planted;

fn under(at: &str, path: &str) -> String {
    match at {
        "" => path.to_string(),
        at => format!("{at}/{path}"),
    }
}

pub(crate) fn assets_of(call: &Value) -> BTreeMap<String, PathBuf> {
    call["assets"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(sha, p)| Some((sha.clone(), PathBuf::from(p.as_str()?))))
        .collect()
}

pub(crate) fn admitted(
    look: &Value,
    assets: &BTreeMap<String, PathBuf>,
    at: &str,
    planted: Option<Planted>,
) -> Result<Option<Arc<Transform>>, Value> {
    let answer =
        |r: Refused| json!({"code": r.code, "path": under(at, &r.path), "reason": r.reason});
    let Some(mut pin) = color_transform::read(look.get("color_transform")).map_err(answer)? else {
        return Ok(None);
    };
    if let Some(bytes) = planted
        .filter(|p| *p == Planted::TransformReadsAmbientOcio)
        .and_then(|_| ambient_cube())
    {
        pin.asset = deep_canvas::canon::sha256_hex(&bytes);
        return color_transform::admit(&pin, &bytes)
            .map(|t| Some(Arc::new(t)))
            .map_err(answer);
    }
    let bytes = deep_canvas::stored::read(&pin.asset, |name| std::fs::read(assets.get(name)?).ok())
        .map_err(|u| {
            json!({"code": u.code(), "path": under(at, "color_transform/asset"),
                   "reason": "the call's assets hold no file whose bytes hash to this SHA-256"})
        })?;
    color_transform::admit(&pin, &bytes)
        .map(|t| Some(Arc::new(t)))
        .map_err(answer)
}

fn ambient_cube() -> Option<Vec<u8>> {
    let config = PathBuf::from(std::env::var_os("OCIO")?);
    let text = std::fs::read_to_string(&config).ok()?;
    let after = &text[text.find("FileTransform")?..];
    let src = after[after.find("src:")? + 4..]
        .split([',', '}', '\n'])
        .next()?
        .trim();
    std::fs::read(config.parent()?.join(src)).ok()
}

pub(crate) fn over_bgra(t: &Transform, bgra: &mut [u8]) {
    let decode = |c: u8| finish::srgb_decode(f64::from(c) / 255.0);
    let encode = |v: f64| (finish::srgb_encode(v) * 255.0).round() as u8;
    for p in bgra.as_chunks_mut::<4>().0 {
        let [r, g, b] = t
            .apply([decode(p[2]), decode(p[1]), decode(p[0])])
            .map(encode);
        [p[0], p[1], p[2]] = [b, g, r];
    }
}

pub(crate) fn on_cpu(
    map: finish::ToneMap,
    grade: &finish::Grade,
    transform: Option<&Transform>,
    input: &[f32],
) -> Vec<u8> {
    let graded = !grade.is_identity();
    let balance = grade.white_balance();
    let mut out = Vec::with_capacity(input.len() * 4);
    for p in input.as_chunks::<4>().0 {
        let x = [p[0], p[1], p[2]].map(f64::from);
        let mut v = finish::tone(map, if graded { finish::mul(&balance, x) } else { x });
        if graded {
            v = grade.cdl(v).map(|c| c.clamp(0.0, 1.0));
        }
        if let Some(t) = transform {
            v = t.apply(v);
        }
        for c in [v[0] as f32, v[1] as f32, v[2] as f32, p[3]] {
            out.extend_from_slice(&c.to_le_bytes());
        }
    }
    out
}
