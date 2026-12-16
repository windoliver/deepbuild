use deep_canvas::document::Issue;
use serde_json::{json, Map, Value};

use crate::atlas::{AtlasCell, Cut, Slice, SliceFill, WHOLE};
use crate::paint::Adjust;
use crate::scene::{num, ImageFit, ImageSampling, Mark, Planted, Refused};

pub const KIND: &str = "nine_patch@1";
pub const MARGINS: &str = "ui.nine_patch_margins";
pub const STRETCHES_WHOLE: &str = "nine_patch_stretches_whole";
const SIDES: [&str; 4] = ["left", "top", "right", "bottom"];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Spec {
    pub region: Option<[f64; 4]>,
    pub margins: [f64; 4],
    pub center: bool,
    pub fill: [SliceFill; 2],
}

pub fn spec(params: &Map<String, Value>) -> Result<Spec, &'static str> {
    let whole = |v: &Value| num(Some(v)).filter(|n| *n >= 0.0 && n.fract() == 0.0);
    let region = match params.get("region") {
        None => None,
        Some(v) => {
            let read: Option<Vec<f64>> = v.as_array().map(|a| a.iter().filter_map(whole).collect());
            match read.as_deref() {
                Some(&[x, y, w, h]) if w >= 1.0 && h >= 1.0 => Some([x, y, w, h]),
                _ => return Err("region"),
            }
        }
    };
    let mut margins = [0.0; 4];
    match params.get("margins") {
        None => {}
        Some(Value::Object(m)) if m.keys().all(|k| SIDES.contains(&k.as_str())) => {
            for (side, name) in margins.iter_mut().zip(SIDES) {
                *side = match m.get(name) {
                    None => 0.0,
                    Some(v) => whole(v).filter(|n| *n <= 65_535.0).ok_or("margins")?,
                };
            }
        }
        Some(_) => return Err("margins"),
    }
    let center = match params.get("draw_center") {
        None => true,
        Some(Value::Bool(b)) => *b,
        Some(_) => return Err("draw_center"),
    };
    let axis = |name| SliceFill::read(params.get(name)).ok_or(name);
    Ok(Spec {
        region,
        margins,
        center,
        fill: [axis("axis_h")?, axis("axis_v")?],
    })
}

pub fn min_size(params: &Map<String, Value>) -> [f32; 2] {
    spec(params).map_or([0.0; 2], |s| {
        let [l, t, r, b] = s.margins;
        [(l + r) as f32, (t + b) as f32]
    })
}

pub fn marks(
    (id, path): (&str, &str),
    params: &Map<String, Value>,
    asset: String,
    (bounds, turn): ([f64; 4], f64),
    planted: Planted,
) -> Result<Vec<Mark>, Refused> {
    let s = spec(params).map_err(|field| Refused {
        code: "bad_doc",
        path: format!("{path}/params/{field}"),
    })?;
    let [x, y, w, h] = s.region.unwrap_or([0.0, 0.0, WHOLE[0], WHOLE[1]]);
    let cut = (planted != Planted::NinePatchStretchesWhole).then_some(Cut::Nine(Slice {
        sides: s.margins,
        fill: s.fill,
        center: s.center,
        scale: 1.0,
    }));
    Ok(vec![Mark::Image {
        item: id.to_string(),
        asset,
        bounds,
        fit: ImageFit::Fill,
        sampling: ImageSampling::Nearest,
        crop: None,
        opacity: 1.0,
        adjust: Adjust::default(),
        tile: Some(AtlasCell {
            index: 0,
            cell: [w, h],
            margin: [x, y],
            separation: [0.0; 2],
            flip: 0,
            hit: None,
            cut,
        }),
        turn,
        grid: None,
    }])
}

pub fn check(
    items: Option<&Map<String, Value>>,
    picture_size: impl Fn(&str) -> Option<[u32; 2]>,
) -> Vec<Issue> {
    let patches = items
        .into_iter()
        .flatten()
        .filter(|(_, item)| item.get("kind").and_then(Value::as_str) == Some(KIND));
    patches
        .filter_map(|(id, item)| {
            let params = item.get("params")?.as_object()?;
            let s = spec(params).ok()?;
            let picture = picture_size(params.get("asset")?.as_str()?).map(|s| s.map(f64::from));
            if let (Some([x, y, w, h]), Some([pw, ph])) = (s.region, picture) {
                if x + w > pw || y + h > ph {
                    return Some(Issue {
                        fix: "Keep the region inside the picture.".into(),
                        ..Issue::error(
                            "out_of_range",
                            id,
                            format!("items/{id}/params/region"),
                            json!({"region": [x, y, w, h], "picture": [pw, ph]}),
                            &format!(
                                "the region's {w} × {h} px from ({x}, {y}) leaves the picture's {pw} × {ph} px"
                            ),
                        )
                    });
                }
            }
            let [w, h] = s.region.map(|[_, _, w, h]| [w, h]).or(picture)?;
            let [l, t, r, b] = s.margins;
            (l + r > w || t + b > h).then(|| Issue {
                fix: "Make left + right at most the region's width and top + bottom at most its height."
                    .into(),
                ..Issue::error(
                    MARGINS,
                    id,
                    format!("items/{id}/params/margins"),
                    json!({"margins": [l, t, r, b], "region": [w, h]}),
                    &format!(
                        "margins {l} + {r} across and {t} + {b} down don't fit the region's {w} × {h} px"
                    ),
                )
            })
        })
        .collect()
}
