use std::sync::{Arc, Mutex};

use deep_canvas_geo::grid::{self, Cell, Grid, MARK};
use deep_canvas_geo::map::SCALE;
use deep_canvas_geo::Atlas;
use serde_json::{json, Map, Value};

use super::Wrong;
use crate::data::classes::Classing;
use crate::data::{role, scale_named};
use crate::grid_image::{Drawn, Planted, Sample, MAX_ROLES, OUT};
use crate::scene::{refuse, ImageFit, ImageSampling, Mark, Palette, Refused};

pub use deep_canvas_geo::module::{BAD_GRID, GRID_CRS};
const KEPT: usize = 4;

// cache: entries 4 drawn grids, bytes 4 × 16 MiB of a 4,096² grid's classes
static DRAWN: Mutex<Vec<(String, Arc<Drawn>)>> = Mutex::new(Vec::new());

pub fn is_grid(item: &Value) -> bool {
    item["kind"] == "marks@1" && item["params"]["mark"] == MARK
}

pub fn sha_of(item: &Value) -> Option<&str> {
    item.pointer("/params/asset/sha256").and_then(Value::as_str)
}

pub(super) fn loaded(
    sha: &str,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
    path: &str,
) -> Result<Arc<Grid>, Refused> {
    if let Ok(found) = grid::read(sha) {
        return Ok(found);
    }
    let Some(bytes) = read(sha) else {
        return refuse("asset_missing", format!("{path}/asset: {sha}"));
    };
    grid::keep(sha, &bytes).map_err(|why| Refused {
        code: BAD_GRID,
        path: format!("{path}/asset: {why}"),
    })
}

pub(super) fn tabled(
    (id, item): (&str, &mut Value),
    assets: &Value,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<(), Refused> {
    let Some(name) = item["params"]["asset"].as_str().map(str::to_string) else {
        return Ok(());
    };
    let path = format!("items/{id}/params");
    let Some(sha) = assets[&name]["sha256"].as_str() else {
        return refuse("ref_unresolved", format!("{path}/asset"));
    };
    loaded(sha, read, &path)?;
    item["params"]["asset"] = json!({"asset": name, "sha256": sha});
    Ok(())
}

pub struct Read {
    pub map: Atlas,
    pub grid: Arc<Grid>,
    pub bounds: [f64; 4],
}

pub fn read(id: &str, item: &Value, items: &Map<String, Value>) -> Result<Read, Refused> {
    let path = format!("items/{id}/params");
    let Some(map) = Atlas::find(items, SCALE) else {
        return refuse(
            deep_canvas_geo::module::NO_PROJECTION,
            format!("items/{id}"),
        );
    };
    let Some(sha) = sha_of(item) else {
        return refuse("ref_unresolved", format!("{path}/asset"));
    };
    let grid =
        grid::read(sha).or_else(|_| refuse("asset_missing", format!("{path}/asset: {sha}")))?;
    let bounds = grid.bounds_on(&map).map_err(|why| Refused {
        code: GRID_CRS,
        path: format!("{path}/asset: {why}"),
    })?;
    Ok(Read { map, grid, bounds })
}

fn classing<'a>(scale: &'a Option<Box<Classing>>, path: &str) -> Result<&'a Classing, Refused> {
    match scale.as_deref() {
        Some(c) if !c.matrix && c.roles[0].len() <= MAX_ROLES => Ok(c),
        _ => refuse("bad_scale", path),
    }
}

fn classes(g: &Grid, c: &Classing) -> Vec<u8> {
    let mut out = Vec::with_capacity(g.width * g.height);
    for row in 0..g.height {
        for col in 0..g.width {
            out.push(match g.at(col, row) {
                Cell::Value(v) => crate::data::classes::class_of(&c.breaks, c.right[0], v)
                    .map_or(OUT, |k| k as u8),
                Cell::Missing | Cell::Outside => OUT,
            });
        }
    }
    out
}

pub fn marks(
    (id, item, items): (&str, &Value, &Map<String, Value>),
    palette: &Palette,
    pos: [f64; 2],
    wrong: Option<Wrong>,
) -> Result<Vec<Mark>, Refused> {
    let path = format!("items/{id}/params");
    let Read {
        grid: g, bounds, ..
    } = read(id, item, items)?;
    let name = item["params"]["scale"].as_str().unwrap_or_default();
    let scale = scale_named(items, name, &format!("{path}/scale"))?;
    let c = classing(&scale.classing, &format!("{path}/scale"))?;
    let mut colors = [[0f32; 4]; MAX_ROLES + 1];
    for (k, r) in c.roles[0].iter().enumerate() {
        let rgb = role(palette, r, &format!("{path}/scale"))?.map(|v| f32::from(v) / 255.0);
        colors[k] = [rgb[0], rgb[1], rgb[2], 1.0];
    }
    let planted = match wrong {
        Some(Wrong::BilinearGrid) => Planted::Bilinear,
        _ => Planted::None,
    };
    let key = format!(
        "{}:{:?}:{:?}:{:?}:{:?}",
        sha_of(item).unwrap_or_default(),
        c.breaks,
        c.right,
        colors,
        planted
    );
    let drawn = {
        let mut held = DRAWN.lock().unwrap_or_else(|e| e.into_inner());
        match held.iter().position(|(k, _)| *k == key) {
            Some(i) => held[i].1.clone(),
            None => {
                let drawn = Arc::new(Drawn {
                    cols: g.width,
                    rows: g.height,
                    classes: classes(&g, c),
                    sample: Sample::Cells,
                    edge: 0.0,
                    colors,
                    planted,
                    step: 0,
                    heat: None,
                });
                held.insert(0, (key.clone(), drawn.clone()));
                held.truncate(KEPT);
                drawn
            }
        }
    };
    let digest = deep_canvas::canon::sha256_hex(key.as_bytes());
    Ok(vec![Mark::Image {
        item: id.to_string(),
        asset: format!("grid:{digest}"),
        bounds: [pos[0] + bounds[0], pos[1] + bounds[1], bounds[2], bounds[3]],
        fit: ImageFit::Fill,
        sampling: ImageSampling::Nearest,
        crop: None,
        opacity: 1.0,
        adjust: crate::paint::Adjust::default(),
        tile: None,
        turn: 0.0,
        grid: Some(drawn),
    }])
}

pub fn missing(
    (id, item, items): (&str, &Value, &Map<String, Value>),
    frame: [f64; 4],
) -> Result<Vec<[f64; 2]>, Refused> {
    let Read {
        map,
        grid: g,
        bounds,
    } = read(id, item, items)?;
    let [x0, y0, w, h] = bounds;
    let k = [w / g.width as f64, h / g.height as f64];
    let inside = |col: usize, row: usize| {
        let x = x0 + (col as f64 + 0.5) * k[0];
        let y = y0 + (row as f64 + 0.5) * k[1];
        x >= frame[0] && x <= frame[0] + frame[2] && y >= frame[1] && y <= frame[1] + frame[3]
    };
    let mut out = Vec::new();
    for row in 0..g.height {
        for col in 0..g.width {
            if g.at(col, row) == Cell::Missing && inside(col, row) {
                out.extend(g.lon_lat(&map, col, row));
            }
        }
    }
    Ok(out)
}
