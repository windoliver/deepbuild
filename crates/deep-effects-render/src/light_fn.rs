use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas::color::srgb_decode;
use deep_canvas::gauge::{Gauge, Kept, Place};
use deep_canvas_effects::check::Checked;
use deep_canvas_effects::graph::From;
use deep_canvas_effects::interp::Image;
use deep_canvas_effects::light_function::{self as lf, path, Shape};
use deep_canvas_effects::module::group::operator_in;
use deep_canvas_scene3d::ies::{Distribution, HEIGHT, MOST, WIDTH};
use deep_canvas_scene3d::light::{Light, LightKind};
use deep_canvas_scene3d::scene::{Assets, Scene};
use serde_json::{json, Value};

use crate::lamps::{layer, refused, Shared};

pub const BY_MAX: &str = "normalize_by_max";
const TABLE_BYTES: u64 = (WIDTH * HEIGHT * 8) as u64;

static GAUGE: Gauge = Gauge::new(
    "FILTERS",
    Place::Heap,
    MOST as u64,
    MOST as u64 * TABLE_BYTES,
);
// cache: entries 16, bytes 4_194_304
static TABLES: Shared<Distribution> = Shared::new(&GAUGE);

static READ: Gauge = Gauge::new("FUNCTIONS", Place::Heap, MOST as u64, 67_108_864);
// cache: entries 16, bytes 67_108_864
static FUNCTIONS: Shared<Function> = Shared::new(&READ);

struct Function {
    checked: Checked,
    images: BTreeMap<String, Image>,
}

impl Function {
    fn images(&self) -> BTreeMap<String, &Image> {
        self.images.iter().map(|(k, v)| (k.clone(), v)).collect()
    }

    fn bytes(&self) -> u64 {
        let texels: usize = self.images.values().map(|i| i.px.len()).sum();
        (texels * std::mem::size_of::<[f64; 4]>()) as u64
    }
}

fn decoded(bytes: &[u8], at: &str) -> Result<Image, Value> {
    let picture = image::load_from_memory(bytes)
        .map_err(|_| refused("out_of_range", at))?
        .to_rgba8();
    let (w, h) = picture.dimensions();
    let share = |v: u8| f64::from(v) / 255.0;
    let light: Vec<f64> = (0..=u8::MAX).map(|v| srgb_decode(share(v))).collect();
    let c = |v: u8| light[usize::from(v)];
    let px = picture
        .pixels()
        .map(|p| [c(p[0]), c(p[1]), c(p[2]), share(p[3])])
        .collect();
    Ok(Image { w, h, px })
}

fn function(doc: &Value, light: &str, op: &str, assets: Assets<'_>) -> Result<Function, Value> {
    let checked = lf::operator(doc, light, op)?;
    let mut images = BTreeMap::new();
    for (name, input) in &checked.op.inputs {
        if let From::Asset(sha) = &input.from {
            let at = format!("items/{op}/params/inputs/{name}");
            let bytes = assets(sha).ok_or_else(|| refused("asset_missing", &at))?;
            images.insert(name.clone(), decoded(&bytes, &at)?);
        }
    }
    Ok(Function { checked, images })
}

pub fn rows(
    doc: &Value,
    call: &Value,
    assets: Assets<'_>,
    planted: Option<&str>,
) -> Result<Option<Value>, Value> {
    let rows = check(doc, assets, planted)?;
    Ok((call["light_functions"] == true).then_some(Value::Array(rows)))
}

fn check(doc: &Value, assets: Assets<'_>, planted: Option<&str>) -> Result<Vec<Value>, Value> {
    let mut rows = Vec::new();
    for (id, item) in doc["items"].as_object().into_iter().flatten() {
        let params = &item["params"];
        let Some(op) = params.get("function").filter(|f| !f.is_null()) else {
            continue;
        };
        let Some(l) = lf::at_rest(id, item) else {
            continue;
        };
        let Some(op) = op.as_str().filter(|_| l.kind != LightKind::Sun) else {
            return Err(json!({"code": "out_of_range", "light": id, "path": path(id)}));
        };
        let flux = params["normalize"].as_str() != Some("none");
        let f = function(doc, id, op, assets)?;
        let images = f.images();
        let how = (
            l.intensity * 4.0 * std::f64::consts::PI,
            flux,
            planted == Some(BY_MAX),
        );
        let readings = lf::sampled(doc, &f.checked, usize::MAX)
            .into_iter()
            .map(|t| {
                let started = std::time::Instant::now();
                lf::reading(&f.checked, id, Shape::of(&l), how, t, &images)
                    .map(|r| (r, started.elapsed().as_secs_f64() * 1e3))
            })
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| json!({"code": lf::INVALID, "light": id, "path": path(id), "what": e}))?;
        let read: Vec<_> = readings.iter().map(|(r, _)| r.clone()).collect();
        lf::steady(id, lf::spread(&read))?;
        let samples: Vec<Value> = readings
            .iter()
            .map(|(r, ms)| json!({"t": r.t, "mean": r.mean, "ms": ms}))
            .collect();
        rows.push(json!({
            "light": id,
            "function": op,
            "normalize": if flux { "flux" } else { "none" },
            "emitted_lm": readings[0].0.lumens,
            "samples": samples,
        }));
    }
    Ok(rows)
}

fn table(f: &Function, l: &Light, flux: bool, by_max: bool, t: f64) -> Result<Distribution, Value> {
    let rgb = lf::table(
        &f.checked,
        &l.id,
        Shape::of(l),
        (flux, by_max),
        t,
        &f.images(),
        [WIDTH, HEIGHT],
    )
    .map_err(|e| json!({"code": lf::INVALID, "light": l.id, "path": path(&l.id), "what": e}))?;
    Ok(Distribution {
        sha: String::new(),
        lumens: 0.0,
        table: rgb
            .iter()
            .map(|c| lf::luminance(c.map(f64::from)) as f32)
            .collect(),
        rgb,
    })
}

pub fn attach(
    scene: &mut Scene,
    doc: &Value,
    t: i64,
    assets: Assets<'_>,
    planted: Option<&str>,
) -> Result<(), Value> {
    if scene.lights.iter().all(|l| l.function.is_none()) {
        return Ok(());
    }
    let by_max = planted == Some(BY_MAX);
    let seconds = t as f64 / FLICKS_PER_SECOND as f64;
    FUNCTIONS.with(Kept::turn);
    TABLES.with(Kept::turn);
    for i in 0..scene.lights.len() {
        let l = &scene.lights[i];
        let Some(lfn) = &l.function else {
            continue;
        };
        let (kind, cone, flux) = (l.kind, l.cone, lfn.flux);
        let graph = operator_in(doc, &lfn.op, &doc["items"][&lfn.op]).unwrap_or_default();
        let f = FUNCTIONS.get(format!("{kind:?}:{graph}"), || {
            let f = function(doc, &l.id, &lfn.op, assets)?;
            let bytes = f.bytes();
            Ok((f, bytes))
        })?;
        let at = lf::reads_time(&f.checked).then_some(seconds);
        let drawn_by = lf::seeded(&f.checked, &l.id);
        let name = format!("filter:{drawn_by}:{kind:?}:{cone:?}:{flux}:{by_max}:{at:?}:{graph}");
        let made = TABLES.get(name.clone(), || {
            let mut made = table(&f, l, flux, by_max, at.unwrap_or(0.0))?;
            made.sha = name;
            Ok((made, TABLE_BYTES))
        })?;
        let layer = layer(scene, doc, made)?;
        if let Some(f) = scene.lights[i].function.as_mut() {
            f.layer = Some(layer);
        }
    }
    TABLES.with(|kept| drop(kept.evict()));
    FUNCTIONS.with(|kept| drop(kept.evict()));
    Ok(())
}
