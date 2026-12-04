use std::sync::{Arc, Mutex};

use deep_canvas::gauge::{Gauge, Kept, Place};
use deep_canvas_scene3d::emission::{key, page, MOST_SIDE};
use deep_canvas_scene3d::ies::{Distribution, HEIGHT, MOST, WIDTH};
use deep_canvas_scene3d::light::LightKind;
use deep_canvas_scene3d::scene::{Assets, Scene};
use serde_json::Value;

use crate::refused;

pub(crate) const CENTRE_TEXEL: &str = "area_emission_center_texel";
pub(crate) const PLANTED: [&str; 1] = [CENTRE_TEXEL];

static GAUGE: Gauge = Gauge::new(
    "PAGES",
    Place::Heap,
    MOST as u64,
    (MOST * WIDTH * HEIGHT * 4) as u64,
);
// cache: entries 16, bytes 2_097_152
static PAGES: Mutex<Option<Kept<String, Arc<Distribution>>>> = Mutex::new(None);

fn source(params: &Value, path: &str) -> Result<Option<String>, Value> {
    match params.get("emission") {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s)) if s == "none" => Ok(None),
        Some(Value::String(s)) if s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()) => {
            Ok(Some(s.clone()))
        }
        Some(_) => Err(refused("out_of_range", path)),
    }
}

fn made(
    sha: &str,
    side: u32,
    centre: bool,
    assets: Assets<'_>,
    path: &str,
) -> Result<Arc<Distribution>, Value> {
    let bytes = assets(sha).ok_or_else(|| refused("asset_missing", path))?;
    let picture = image::load_from_memory(&bytes)
        .map_err(|_| refused("out_of_range", path))?
        .to_rgba8();
    let (w, h) = picture.dimensions();
    Ok(Arc::new(page(w, h, picture.as_raw(), side, centre, sha)))
}

pub(crate) fn attach(
    scene: &mut Scene,
    doc: &Value,
    assets: Assets<'_>,
    planted: Option<&str>,
) -> Result<(), Value> {
    let centre = planted == Some(CENTRE_TEXEL);
    let mut held = PAGES.lock().unwrap_or_else(|e| e.into_inner());
    let pages = held.get_or_insert_with(|| Kept::new(&GAUGE));
    pages.turn();
    for i in 0..scene.lights.len() {
        let l = &scene.lights[i];
        if l.kind != LightKind::Area {
            continue;
        }
        let id = l.id.clone();
        let params = &doc["items"][&id]["params"];
        let path = format!("items/{id}/params/emission");
        let Some(sha) = source(params, &path)? else {
            continue;
        };
        if l.area.is_some_and(|a| a.disk) {
            return Err(refused("out_of_range", format!("items/{id}/params/shape")));
        }
        let side = match params.get("emission_size") {
            None | Some(Value::Null) => MOST_SIDE,
            Some(v) => v
                .as_u64()
                .filter(|s| (1..=u64::from(MOST_SIDE)).contains(s))
                .ok_or_else(|| {
                    refused("out_of_range", format!("items/{id}/params/emission_size"))
                })? as u32,
        };
        let name = key(&sha, side, centre);
        let layer = match scene.distributions.iter().position(|d| d.sha == name) {
            Some(k) => k,
            None => {
                if scene.distributions.len() >= MOST {
                    return Err(refused("out_of_range", "budget/distributions"));
                }
                let made = match pages.get(&name) {
                    Some(p) => p.clone(),
                    None => {
                        let p = made(&sha, side, centre, assets, &path)?;
                        pages.insert(name, p.clone(), (WIDTH * HEIGHT * 4) as u64);
                        p
                    }
                };
                scene.distributions.push(made);
                scene.distributions.len() - 1
            }
        };
        scene.lights[i].emission = Some(layer as u32);
    }
    pages.evict();
    Ok(())
}
