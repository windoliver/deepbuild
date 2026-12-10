use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas::color::srgb_decode;
use deep_canvas::gauge::{Gauge, Kept, Place};
use deep_canvas_effects::check::Checked;
use deep_canvas_effects::graph::From;
use deep_canvas_effects::interp::Image;
use deep_canvas_effects::light_function::{self as lf, Shape, STABLE};
use deep_canvas_scene3d::ies::{Distribution, HEIGHT, MOST, WIDTH};
use deep_canvas_scene3d::light::{self, Light, LightKind, KINDS};
use deep_canvas_scene3d::scene::{Assets, Scene};
use serde_json::{json, Value};

use crate::refused;

pub(crate) const BY_MAX: &str = "normalize_by_max";
const SAMPLES_PER_SECOND: f64 = 30.0;
const TABLE_BYTES: u64 = (WIDTH * HEIGHT * 8) as u64;

static GAUGE: Gauge = Gauge::new(
    "FILTERS",
    Place::Heap,
    MOST as u64,
    MOST as u64 * TABLE_BYTES,
);
// cache: entries 16, bytes 4_194_304
static TABLES: Mutex<Option<Kept<String, Arc<Distribution>>>> = Mutex::new(None);

struct Function {
    checked: Checked,
    images: BTreeMap<String, Image>,
    key: String,
}

impl Function {
    fn images(&self) -> BTreeMap<String, &Image> {
        self.images.iter().map(|(k, v)| (k.clone(), v)).collect()
    }
}

fn path(light: &str) -> String {
    format!("items/{light}/params/function")
}

fn decoded(bytes: &[u8], at: &str) -> Result<Image, Value> {
    let picture = image::load_from_memory(bytes)
        .map_err(|_| refused("out_of_range", at))?
        .to_rgba8();
    let (w, h) = picture.dimensions();
    let px = picture
        .pixels()
        .map(|p| {
            let c = |v: u8| srgb_decode(f64::from(v) / 255.0);
            [c(p[0]), c(p[1]), c(p[2]), f64::from(p[3]) / 255.0]
        })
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
    let key = format!("{op}:{}", doc["items"][op]);
    Ok(Function {
        checked,
        images,
        key,
    })
}

fn sampled(doc: &Value, c: &Checked) -> Vec<f64> {
    if !lf::reads_time(c) {
        return vec![0.0];
    }
    let span = deep_canvas::document::duration(doc, &doc["transport"]["span"])
        .map_or(1.0, |f| f as f64 / FLICKS_PER_SECOND as f64);
    let n = (span * SAMPLES_PER_SECOND).round().max(1.0) as usize;
    (0..=n).map(|k| k as f64 / SAMPLES_PER_SECOND).collect()
}

fn at_rest(id: &str, kind: &str, params: &Value) -> Option<Light> {
    let axes = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]];
    light::light(id, kind, params, [0.0; 3], [0.0, 0.0, -1.0], axes, 1.0)
}

pub(crate) fn rows(
    doc: &Value,
    call: &Value,
    assets: Assets<'_>,
    planted: Option<crate::Planted>,
) -> Result<Option<Value>, Value> {
    let rows = check(doc, assets, crate::axes::plant_name(planted))?;
    Ok((call["light_functions"] == true).then_some(Value::Array(rows)))
}

fn check(doc: &Value, assets: Assets<'_>, planted: Option<&str>) -> Result<Vec<Value>, Value> {
    let mut rows = Vec::new();
    for (id, item) in doc["items"].as_object().into_iter().flatten() {
        let kind = item["kind"].as_str().unwrap_or("");
        let params = &item["params"];
        let Some(op) = params.get("function").filter(|f| !f.is_null()) else {
            continue;
        };
        if !KINDS.contains(&kind) {
            continue;
        }
        let l = at_rest(id, kind, params).filter(|l| l.kind != LightKind::Sun);
        let (Some(l), Some(op)) = (l, op.as_str()) else {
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
        let readings = sampled(doc, &f.checked)
            .into_iter()
            .map(|t| {
                let started = std::time::Instant::now();
                lf::reading(&f.checked, id, Shape::of(&l), how, t, &images)
                    .map(|r| (r, started.elapsed().as_secs_f64() * 1e3))
            })
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| json!({"code": "light_function.invalid", "light": id, "path": path(id), "what": e}))?;
        let spread = lf::spread(&readings.iter().map(|(r, _)| r.clone()).collect::<Vec<_>>());
        if spread > STABLE {
            return Err(
                json!({"code": "light_function.unstable", "light": id, "spread": spread, "path": path(id)}),
            );
        }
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
    .map_err(|e| json!({"code": "light_function.invalid", "light": l.id, "path": path(&l.id), "what": e}))?;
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

pub(crate) fn attach(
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
    let mut held = TABLES.lock().unwrap_or_else(|e| e.into_inner());
    let tables = held.get_or_insert_with(|| Kept::new(&GAUGE));
    tables.turn();
    for i in 0..scene.lights.len() {
        let Some(lfn) = scene.lights[i].function.clone() else {
            continue;
        };
        let l = &scene.lights[i];
        let f = function(doc, &l.id, &lfn.op, assets)?;
        let at = if lf::reads_time(&f.checked) {
            seconds
        } else {
            0.0
        };
        let name = format!(
            "filter:{}:{:?}:{:?}:{}:{}:{}:{}",
            l.id, l.kind, l.cone, lfn.flux, by_max, at, f.key
        );
        let made = match tables.get(&name) {
            Some(d) => d.clone(),
            None => {
                let mut d = table(&f, l, lfn.flux, by_max, at)?;
                d.sha = name.clone();
                let d = Arc::new(d);
                tables.insert(name, d.clone(), TABLE_BYTES);
                d
            }
        };
        let layer = match scene.distributions.iter().position(|d| d.sha == made.sha) {
            Some(k) => k,
            None if scene.distributions.len() >= MOST => {
                return Err(refused("out_of_range", "budget/distributions"));
            }
            None => {
                scene.distributions.push(made);
                scene.distributions.len() - 1
            }
        };
        if let Some(f) = scene.lights[i].function.as_mut() {
            f.layer = Some(layer as u32);
        }
    }
    tables.evict();
    Ok(())
}
