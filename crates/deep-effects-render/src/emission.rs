use std::sync::Arc;

use deep_canvas::gauge::{Gauge, Kept, Place};
use deep_canvas_scene3d::emission::{decoded, key, page, read, Source};
use deep_canvas_scene3d::ies::{Distribution, HEIGHT, MOST, WIDTH};
use deep_canvas_scene3d::light::LightKind;
use deep_canvas_scene3d::scene::{Assets, Scene};
use serde_json::Value;

use crate::lamps::{layer, refused, Shared};

pub const CENTRE_TEXEL: &str = "area_emission_center_texel";
pub const PLANTED: [&str; 1] = [CENTRE_TEXEL];

const PAGE_BYTES: u64 = (WIDTH * HEIGHT * 12) as u64;

static GAUGE: Gauge = Gauge::new("PAGES", Place::Heap, MOST as u64, MOST as u64 * PAGE_BYTES);
// cache: entries 16, bytes 6_291_456
static PAGES: Shared<Distribution> = Shared::new(&GAUGE);

fn of_image(
    sha: &str,
    (side, centre): (u32, bool),
    assets: Assets<'_>,
    path: &str,
) -> Result<Arc<Distribution>, Value> {
    PAGES.get(key(sha, side, centre), || {
        let bytes = assets(sha).ok_or_else(|| refused("asset_missing", path))?;
        let picture = image::load_from_memory(&bytes)
            .map_err(|_| refused("out_of_range", path))?
            .to_rgba8();
        let texels = decoded(picture.as_raw(), false);
        let made = page(picture.dimensions().into(), texels, side, centre, sha);
        Ok((made, PAGE_BYTES))
    })
}

fn of_inset(
    scene: &Scene,
    inset: &str,
    (side, centre): (u32, bool),
    path: &str,
) -> Result<Option<Arc<Distribution>>, Value> {
    let Some(picture) = scene.pictures.iter().find(|p| p.id == inset) else {
        return Ok(None);
    };
    let made = PAGES.get(key(&picture.key, side, centre), || {
        let texels = scene.texels.get(&picture.key);
        let texels = texels.ok_or_else(|| refused("ref_unresolved", path))?;
        let light = decoded(&texels.data, true);
        let made = page(texels.size, light, side, centre, &picture.key);
        Ok((made, PAGE_BYTES))
    });
    made.map(Some)
}

fn attach_from(
    scene: &mut Scene,
    doc: &Value,
    assets: Assets<'_>,
    planted: Option<&str>,
    insets: bool,
) -> Result<(), Value> {
    let centre = planted == Some(CENTRE_TEXEL);
    let mut shown = Vec::new();
    for (i, l) in scene.lights.iter().enumerate() {
        if l.kind != LightKind::Area {
            continue;
        }
        let at = |field: &str| format!("items/{}/params/{field}", l.id);
        let emission = read(doc, &doc["items"][&l.id]["params"]);
        let emission = emission.map_err(|field| refused("out_of_range", at(field)))?;
        let ours = emission.filter(|e| matches!(e.source, Source::Inset(_)) == insets);
        shown.extend(ours.map(|e| (i, e, at("emission"))));
    }
    if shown.is_empty() {
        return Ok(());
    }
    PAGES.with(Kept::turn);
    for (i, e, path) in shown {
        let how = (e.side, centre);
        let made = match &e.source {
            Source::Image(sha) => Some(of_image(sha, how, assets, &path)?),
            Source::Inset(inset) => of_inset(scene, inset, how, &path)?,
        };
        if let Some(made) = made {
            scene.lights[i].emission = Some(layer(scene, doc, made)?);
        }
    }
    PAGES.with(|kept| drop(kept.evict()));
    Ok(())
}

pub(crate) fn attach(
    scene: &mut Scene,
    doc: &Value,
    assets: Assets<'_>,
    planted: Option<&str>,
) -> Result<(), Value> {
    attach_from(scene, doc, assets, planted, false)
}

pub(crate) fn attach_insets(
    scene: &mut Scene,
    doc: &Value,
    planted: Option<&str>,
) -> Result<(), Value> {
    attach_from(scene, doc, &|_| None, planted, true)
}
