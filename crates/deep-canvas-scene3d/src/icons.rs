use std::collections::{BTreeMap, BTreeSet};

use deep_canvas::columns::baked::Arrays;
use deep_canvas::columns::Mapped;
use serde_json::{json, Map, Value};

use crate::arrays::{self, Reader};
use crate::bars::Bar;
use crate::image::ImagePick;
use crate::lod::Mask;
use crate::look::Look3;
use crate::scene::{Affine3, Camera, Facing, Image, Layer3, Refused, Scene, Solid};

pub const BAND_BY_DISTANCE: &str = "band_by_camera_distance";

pub const PLANTED: [&str; 2] = [BAND_BY_DISTANCE, crate::bars::READS_PREVIOUS_STEP];

const BELOW_PX: f64 = 12.0;
const ICON_PX: f64 = 16.0;

#[derive(Clone, Debug, PartialEq)]
pub struct Band {
    pub below_px: f64,
    pub margin: f64,
    pub size: f64,
    pub assets: Vec<String>,
    pub roles: Vec<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Unit {
    pub slot: u32,
    pub id: String,
    pub pos: [f64; 3],
    pub extent: f64,
    pub top: [f64; 3],
    pub kind: Option<usize>,
    pub side: Option<usize>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Fed {
    pub id: String,
    pub slots: usize,
    pub band: Option<Band>,
    pub units: Vec<Unit>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Units {
    pub feds: Vec<Fed>,
    pub bars: Vec<Bar>,
    pub pixel_scale: f64,
    pub by_distance: bool,
    pub selected: BTreeSet<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Choice {
    pub bands: Vec<&'static str>,
    pub px: f64,
    pub centre: Option<[f64; 2]>,
    pub icon: bool,
    pub blend: Option<u32>,
}

fn band_of(item: &Value) -> Option<(usize, &Value)> {
    let bands = item.pointer("/lod/bands")?.as_array()?;
    bands.iter().enumerate().find(|(_, b)| b["show"] == "icon")
}

pub(crate) fn readers(id: &str, item: &Value) -> Vec<Reader> {
    let Some((i, band)) = band_of(item) else {
        return Vec::new();
    };
    let path = format!("items/{id}/lod/bands/{i}/params");
    [("image", "assets"), ("tint", "roles")]
        .into_iter()
        .filter(|(name, _)| arrays::is_array(&band["params"][name]))
        .map(|(name, list)| {
            let c = &band["params"][name];
            let n = c[list].as_array().map_or(0, Vec::len);
            Reader {
                name: format!("icon.{name}"),
                path: format!("{path}/{name}"),
                column: json!({"array": c["array"], "as": c["as"], "range": [0, n.saturating_sub(1)]}),
            }
        })
        .collect()
}

fn read_band(item: &Value, id: &str) -> Result<Option<Band>, Refused> {
    let Some((i, band)) = band_of(item) else {
        return Ok(None);
    };
    let path = format!("items/{id}/lod/bands/{i}");
    let bad = |p: &str| Refused {
        code: "out_of_range",
        path: format!("{path}{p}"),
    };
    let positive = |v: &Value, p: &str, or: f64| match v {
        Value::Null => Ok(or),
        v => v
            .as_f64()
            .filter(|v| v.is_finite() && *v > 0.0)
            .ok_or_else(|| bad(p)),
    };
    let names = |p: &str| -> Result<Vec<String>, Refused> {
        let list = band.pointer(p).and_then(Value::as_array);
        let list = list.ok_or_else(|| bad(p))?;
        let name = |s: &Value| {
            s.as_str()
                .map(str::to_ascii_lowercase)
                .ok_or_else(|| bad(p))
        };
        list.iter().map(name).collect()
    };
    let margin = match item.pointer("/lod/margin") {
        None | Some(Value::Null) => 0.1,
        Some(m) => m
            .as_f64()
            .filter(|m| (0.0..1.0).contains(m))
            .ok_or_else(|| bad("/margin"))?,
    };
    Ok(Some(Band {
        below_px: positive(&band["below_px"], "/below_px", BELOW_PX)?,
        margin,
        size: positive(&band["params"]["size"], "/params/size", ICON_PX)?,
        assets: names("/params/image/assets")?,
        roles: names("/params/tint/roles")?,
    }))
}

pub(crate) struct Columns {
    pub band: Option<Band>,
    kind: Option<Mapped>,
    side: Option<Mapped>,
}

fn one(m: Option<&Mapped>, slot: usize) -> Option<usize> {
    let m = m.filter(|m| m.hidden.get(slot) != Some(&true))?;
    m.values.get(slot * m.per).map(|v| *v as usize)
}

impl Columns {
    pub(crate) fn read(
        (map, logic): (&Map<String, Value>, Option<&Arrays>),
        id: &str,
        t: i64,
    ) -> Result<Columns, Refused> {
        let item = map
            .get("items")
            .and_then(|i| i.get(id))
            .unwrap_or(&Value::Null);
        let mut cols = Columns {
            band: read_band(item, id)?,
            kind: None,
            side: None,
        };
        for r in readers(id, item) {
            let m = arrays::at(map, logic, &r, t)?;
            match r.name.as_str() {
                "icon.image" => cols.kind = Some(m),
                _ => cols.side = Some(m),
            }
        }
        Ok(cols)
    }

    pub(crate) fn unit(&self, slot: u32, id: String, at: &Affine3, solids: &[Solid]) -> Unit {
        let mut lo = [f64::INFINITY; 3];
        let mut hi = [f64::NEG_INFINITY; 3];
        for s in solids.iter().filter(|s| !s.cast_only) {
            let corners = match &s.mesh {
                Some(m) => {
                    let [a, b] = m.bounds();
                    let corner =
                        |c: usize| [0, 1, 2].map(|k| if c & (1 << k) == 0 { a[k] } else { b[k] });
                    (0..8)
                        .map(|c| crate::scene::apply(&s.model, corner(c)))
                        .collect()
                }
                None => crate::scene::corners8(&s.model).to_vec(),
            };
            for p in corners {
                for k in 0..3 {
                    lo[k] = lo[k].min(p[k]);
                    hi[k] = hi[k].max(p[k]);
                }
            }
        }
        let pos = crate::scene::apply(at, [0.0; 3]);
        let (extent, top) = match lo[0].is_finite() {
            true => (
                (0..3).map(|k| hi[k] - lo[k]).fold(0.0, f64::max),
                [(lo[0] + hi[0]) / 2.0, hi[1], (lo[2] + hi[2]) / 2.0],
            ),
            false => (0.0, pos),
        };
        Unit {
            slot,
            id,
            pos,
            extent,
            top,
            kind: one(self.kind.as_ref(), slot as usize),
            side: one(self.side.as_ref(), slot as usize),
        }
    }
}

pub(crate) fn pixel_scale(map: &Map<String, Value>) -> f64 {
    map.get("pixel_scale")
        .and_then(Value::as_f64)
        .filter(|s| s.is_finite() && *s >= 1.0)
        .unwrap_or(1.0)
}

fn size_px(camera: &Camera, u: &Unit, pixel_scale: f64) -> f64 {
    u.extent * camera.px_per_m(camera.to_view(u.pos)[2]) / pixel_scale
}

fn by_distance_px(camera: &Camera, u: &Unit) -> f64 {
    let focal_1920_at_40 = 960.0 / deep_canvas::ops::tan(20.0f64.to_radians());
    u.extent * focal_1920_at_40 / camera.to_view(u.pos)[2].max(1e-9)
}

pub fn choose(camera: &Camera, u: &Unit, band: Option<&Band>, units: &Units) -> Choice {
    let ps = units.pixel_scale.max(1.0);
    let px = size_px(camera, u, ps);
    let centre = camera.project(u.pos).map(|p| [p[0] / ps, p[1] / ps]);
    let Some(b) = band.filter(|_| u.kind.is_some()) else {
        return Choice {
            bands: vec!["full"],
            px,
            centre,
            icon: false,
            blend: None,
        };
    };
    let size = match units.by_distance {
        true => by_distance_px(camera, u),
        false => px,
    };
    let (lo, hi) = (b.below_px * (1.0 - b.margin), b.below_px * (1.0 + b.margin));
    let blend = (b.margin > 0.0 && (lo..=hi).contains(&size))
        .then(|| crate::lod::blend_level(lo, hi, size));
    let bands = if blend.is_some() {
        vec!["full", "icon"]
    } else if size < b.below_px {
        vec!["icon"]
    } else {
        vec!["full"]
    };
    let icon = bands.contains(&"icon") && centre.is_some();
    Choice {
        bands,
        px,
        centre,
        icon,
        blend,
    }
}

pub(crate) fn draw(
    map: &Map<String, Value>,
    layers: &mut [Layer3],
    units: &mut Units,
    camera: &Camera,
    look: &Look3,
) {
    units.pixel_scale = pixel_scale(map);
    units.by_distance = map.get("planted").and_then(Value::as_str) == Some(BAND_BY_DISTANCE);
    for fed in &units.feds {
        let Some(band) = &fed.band else {
            continue;
        };
        let owner = format!("{}#", fed.id);
        let Some(layer) =
            (layers.iter_mut()).find(|l| l.solids.iter().any(|s| s.id.starts_with(&owner)))
        else {
            continue;
        };
        let (mut alone, mut icons) = (BTreeSet::new(), Vec::new());
        let mut blended = BTreeMap::new();
        for u in &fed.units {
            let c = choose(camera, u, Some(band), units);
            let asset = u.kind.and_then(|k| band.assets.get(k));
            let (true, Some(asset), Some(_)) = (c.icon, asset, c.centre) else {
                continue;
            };
            if !c.bands.contains(&"full") {
                alone.insert(u.id.as_str());
            }
            if let Some(level) = c.blend {
                blended.insert(u.id.as_str(), level);
            }
            let role = u.side.and_then(|s| band.roles.get(s));
            icons.push(Image {
                id: u.id.clone(),
                asset: asset.clone(),
                pos: u.pos,
                size: [band.size * units.pixel_scale; 2],
                world: false,
                facing: Facing::Camera,
                axes: [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]],
                fog: false,
                tint: role.and_then(|r| look.role(r)).unwrap_or([255; 3]),
                offset: [0.0; 2],
                pick: ImagePick::Whole,
                mask: c.blend.map(|level| Mask {
                    level,
                    lower: true,
                    pair: false,
                }),
            });
        }
        icons.sort_by(|a, b| a.asset.cmp(&b.asset));
        layer.images.extend(icons);
        if !alone.is_empty() {
            layer.solids.retain(|s| !alone.contains(s.id.as_str()));
        }
        for s in &mut layer.solids {
            if let Some(&level) = blended.get(s.id.as_str()) {
                s.mask = Some(Mask {
                    level,
                    lower: false,
                    pair: false,
                });
            }
        }
    }
    crate::bars::draw(layers, units, camera);
}

pub fn select(scene: &mut Scene, selection: &[String]) {
    let now: BTreeSet<String> = selection.iter().cloned().collect();
    if now == scene.units.selected {
        return;
    }
    scene.units.selected = now;
    crate::bars::draw(&mut scene.layers, &scene.units, &scene.camera);
}

pub fn reading(scene: &Scene, id: &str, field: &str) -> Option<Value> {
    if field == "bars" {
        return crate::bars::reading(scene, id);
    }
    if field != "bands" {
        return None;
    }
    let units = &scene.units;
    let fed = units.feds.iter().find(|f| f.id == id)?;
    let mut out = vec![Value::Null; fed.slots];
    for u in &fed.units {
        let c = choose(&scene.camera, u, fed.band.as_ref(), units);
        let icon = match (c.icon, c.centre, &fed.band) {
            (true, Some(at), Some(b)) => json!({"at": at, "size": b.size}),
            _ => Value::Null,
        };
        out[u.slot as usize] = json!({
            "slot": u.slot, "id": u.id, "bands": c.bands, "px": c.px,
            "centre": c.centre, "icon": icon,
        });
    }
    Some(Value::Array(out))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::frames::Frames;
    use crate::scene::Labels;

    fn look() -> Look3 {
        Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap()
    }

    fn boxed() -> Scene {
        let doc = json!({
            "format": 1, "profile": "scene", "title": "T", "size": [160, 120], "camera": "cam",
            "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
            "items": {
                "cam": {"id": "cam", "name": "cam", "order": "a000", "layer": "main",
                    "kind": "camera@1", "params": {"projection": "perspective",
                    "position": [0, 1, 8], "target": [0, 1, 0], "fov": 40, "near": 0.1, "far": 100}},
                "stone": {"id": "stone", "name": "stone", "order": "a009", "layer": "main",
                    "kind": "material@1", "params": {"base_color": [0.1, 0.6, 0.2], "roughness": 1}},
                "tank": {"id": "tank", "name": "tank", "order": "a001", "layer": "main",
                    "kind": "mark.box@1", "material": "stone", "params": {"size": [1, 1, 1]}, "at": {"pos": [0, 1, 0]}},
            },
        });
        let mut labels = Labels::new();
        let mut frames = Frames::new(&doc, &look(), &mut labels).unwrap();
        frames
            .at(0, [160, 120], &Default::default(), &mut labels)
            .unwrap();
        frames.scene().clone()
    }

    fn drawn_at(px: f64) -> (Vec<Image>, Vec<Option<Mask>>) {
        let scene = boxed();
        let mut layers = scene.layers.clone();
        for s in layers.iter_mut().flat_map(|l| &mut l.solids) {
            s.id = "units#1".into();
        }
        let mut unit = Unit {
            slot: 0,
            id: "units#1".into(),
            pos: [0.0, 1.0, 0.0],
            extent: 1.0,
            top: [0.0, 1.5, 0.0],
            kind: Some(0),
            side: None,
        };
        unit.extent = px / choose(&scene.camera, &unit, None, &Units::default()).px;
        let band = Band {
            below_px: 12.0,
            margin: 0.1,
            size: 16.0,
            assets: vec!["tank".into()],
            roles: Vec::new(),
        };
        let mut units = Units {
            feds: vec![Fed {
                id: "units".into(),
                slots: 1,
                band: Some(band),
                units: vec![unit],
            }],
            ..Units::default()
        };
        draw(&Map::new(), &mut layers, &mut units, &scene.camera, &look());
        let images = layers.iter().flat_map(|l| l.images.clone()).collect();
        let masks = (layers.iter().flat_map(|l| &l.solids))
            .filter(|s| s.id == "units#1")
            .map(|s| s.mask)
            .collect();
        (images, masks)
    }

    #[test]
    fn inside_the_margin_the_icon_and_the_mesh_split_each_pixel_between_them() {
        let (images, masks) = drawn_at(12.0);
        assert_eq!(images.len(), 1, "one icon inside the margin");
        assert_eq!(
            images[0].mask,
            Some(Mask {
                level: 32,
                lower: true,
                pair: false
            })
        );
        assert!(!masks.is_empty(), "the mesh still draws inside the margin");
        assert!(
            masks.iter().all(|m| *m
                == Some(Mask {
                    level: 32,
                    lower: false,
                    pair: false
                })),
            "the mesh keeps the pixels its icon leaves: {masks:?}"
        );
    }

    #[test]
    fn outside_the_margin_one_band_draws_unmasked() {
        let (images, masks) = drawn_at(10.0);
        assert_eq!(images.len(), 1, "an icon below the margin");
        assert_eq!(images[0].mask, None);
        assert!(masks.is_empty(), "no mesh below the margin: {masks:?}");
        let (images, masks) = drawn_at(14.0);
        assert!(images.is_empty(), "no icon above the margin");
        assert!(!masks.is_empty() && masks.iter().all(Option::is_none));
    }
}
