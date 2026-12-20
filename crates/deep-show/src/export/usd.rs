mod layer;
mod look;
mod tools;
mod zip;

#[cfg(test)]
mod tests;

use std::collections::BTreeSet;

use deep_canvas_scene3d::gltf::decoded;
use serde_json::{json, Value};

pub(super) use tools::check;

#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) enum Format {
    Usda,
    Usdc,
    Usdz { max_size: u32 },
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) enum UpAxis {
    Y,
    Z,
}

pub(super) struct Stage {
    pub up_axis: UpAxis,
    pub meters_per_unit: f64,
    pub rate: Option<[u64; 2]>,
}

pub(super) const PLANTED: [&str; 4] = [
    "usdz_texture_unaligned",
    "usd_rate_24",
    "usd_meters_per_unit_default",
    "usd_flattens_instancer",
];

#[derive(Default)]
pub(super) struct Plants {
    pub unaligned_texture: bool,
    pub declares_24_a_second: bool,
    pub meters_per_unit_default: bool,
    pub instancer_as_meshes: bool,
}

impl Plants {
    pub(super) fn named(planted: Option<&str>) -> Plants {
        let is = |k: usize| planted == Some(PLANTED[k]);
        Plants {
            unaligned_texture: is(0),
            declares_24_a_second: is(1),
            meters_per_unit_default: is(2),
            instancer_as_meshes: is(3),
        }
    }
}

pub(super) struct Written {
    pub tool: &'static str,
    pub layer: Vec<u8>,
    pub textures: Vec<(String, Vec<u8>)>,
    pub warnings: Vec<Value>,
    pub up_axis: &'static str,
    pub meters_per_unit: f64,
    pub time_codes_per_second: Option<f64>,
}

const ROOT_LAYER: &str = "scene.usdc";
const WRITER: &str = concat!("deep-show@", env!("CARGO_PKG_VERSION"));

fn unwritable(why: impl Into<String>) -> Value {
    json!({"code": "export_unwritable", "why": why.into()})
}

fn warning(item: &str, what: String) -> Value {
    json!({"item": item, "what": what})
}

pub(super) fn write(
    glb: &[u8],
    format: Format,
    stage: &Stage,
    plants: &Plants,
) -> Result<Written, Value> {
    let file = decoded::open(glb).map_err(unwritable)?;
    let max_size = match format {
        Format::Usdz { max_size } => Some(max_size),
        _ => None,
    };
    let maps = look::maps(&file, max_size)?;
    let layer = layer::text(&file, stage, plants, &maps)?;
    let mut seen = BTreeSet::new();
    let warnings: Vec<Value> = maps
        .warnings
        .into_iter()
        .chain(layer.warnings)
        .filter(|w| seen.insert(w.to_string()))
        .collect();
    let tool = match format {
        Format::Usda => WRITER,
        _ => tools::CAT,
    };
    let (bytes, textures) = match format {
        Format::Usda => (layer.text.into_bytes(), maps.files),
        Format::Usdc => (tools::crate_file(&layer.text)?, maps.files),
        Format::Usdz { .. } => {
            let root = tools::crate_file(&layer.text)?;
            let members: Vec<(&str, &[u8])> = std::iter::once((ROOT_LAYER, root.as_slice()))
                .chain(maps.files.iter().map(|(n, b)| (n.as_str(), b.as_slice())))
                .collect();
            let unaligned = plants.unaligned_texture.then_some(1);
            (zip::stored(&members, unaligned)?, Vec::new())
        }
    };
    Ok(Written {
        tool,
        layer: bytes,
        textures,
        warnings,
        up_axis: layer.up_axis,
        meters_per_unit: layer.meters_per_unit,
        time_codes_per_second: layer.time_codes_per_second,
    })
}
