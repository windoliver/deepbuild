use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas::color::srgb_decode;
use deep_canvas::gauge::{Gauge, Kept, Place};
use deep_canvas_effects::check::Checked;
use deep_canvas_effects::graph::From;
use deep_canvas_effects::interp::Image;
use deep_canvas_effects::light_function::{self as lf, path, Read, Sample, Shape};
use deep_canvas_effects::module::group::operator_in;
use deep_canvas_scene3d::ies::{Distribution, HEIGHT, MOST, WIDTH};
use deep_canvas_scene3d::light::{Light, LightKind};
use deep_canvas_scene3d::scene::{Assets, Scene};
use serde_json::{json, Value};

use crate::lamps::{layer, refused, Shared};

pub const BY_MAX: &str = "normalize_by_max";
const TABLE_BYTES: u64 = (WIDTH * HEIGHT * 8) as u64;
const MOST_THREADS: usize = 16;

static GAUGE: Gauge = Gauge::new(
    "FILTERS",
    Place::Heap,
    MOST as u64,
    MOST as u64 * TABLE_BYTES,
);
// cache: entries 16, bytes 4_194_304
static TABLES: Shared<Distribution> = Shared::new(&GAUGE);

static READ: Gauge = Gauge::new("FUNCTIONS", Place::Heap, MOST as u64, 1_048_576);
// cache: entries 16, bytes 1_048_576
static FUNCTIONS: Shared<Checked> = Shared::new(&READ);

static DECODED: Gauge = Gauge::new("IMAGES", Place::Heap, MOST as u64, 134_217_728);
// cache: entries 16, bytes 134_217_728
static IMAGES: Shared<Image> = Shared::new(&DECODED);

type Images = BTreeMap<String, Arc<Image>>;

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

fn images(c: &Checked, op: &str, assets: Assets<'_>) -> Result<Images, Value> {
    let mut images = BTreeMap::new();
    for (name, input) in &c.op.inputs {
        if let From::Asset(sha) = &input.from {
            let at = format!("items/{op}/params/inputs/{name}");
            let image = IMAGES.get(sha.clone(), || {
                let bytes = assets(sha).ok_or_else(|| refused("asset_missing", &at))?;
                let image = decoded(&bytes, &at)?;
                let held = std::mem::size_of_val(image.px.as_slice()) as u64;
                Ok((image, held))
            })?;
            images.insert(name.clone(), image);
        }
    }
    Ok(images)
}

fn lent(images: &Images) -> BTreeMap<String, &Image> {
    let images = images.iter();
    images.map(|(name, i)| (name.clone(), &**i)).collect()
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
        let c = lf::operator(doc, id, op)?;
        let images = images(&c, op, assets)?;
        let images = lent(&images);
        let how = (
            l.intensity * 4.0 * std::f64::consts::PI,
            flux,
            planted == Some(BY_MAX),
        );
        let readings = lf::sampled(doc, &c, usize::MAX)
            .into_iter()
            .map(|t| {
                let started = std::time::Instant::now();
                lf::reading(&c, id, Shape::of(&l), how, t, &images)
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

fn over_cores(samples: &[Sample], read: Read<'_>) -> Result<Vec<[f64; 3]>, String> {
    let threads = std::thread::available_parallelism()
        .map_or(1, |n| n.get())
        .min(MOST_THREADS);
    let mut bands = samples.chunks(samples.len().div_ceil(threads).max(1));
    let first = bands.next().unwrap_or_default();
    std::thread::scope(|s| {
        let rest: Vec<_> = bands.map(|band| s.spawn(move || read(band))).collect();
        let mut all = read(first)?;
        for band in rest {
            let band = band.join();
            all.extend(band.unwrap_or_else(|_| Err("a thread of the pattern panicked".into()))?);
        }
        Ok(all)
    })
}

fn table(
    c: &Checked,
    images: &Images,
    l: &Light,
    how: (bool, bool),
    t: f64,
) -> Result<Distribution, Value> {
    let rgb = lf::table(c, &l.id, Shape::of(l), how, t, &lent(images), over_cores)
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

pub(crate) fn attach(
    scene: &mut Scene,
    doc: &Value,
    t: i64,
    assets: Assets<'_>,
    planted: Option<&str>,
) -> Result<(), Value> {
    let by_max = planted == Some(BY_MAX);
    let seconds = t as f64 / FLICKS_PER_SECOND as f64;
    IMAGES.with(Kept::turn);
    FUNCTIONS.with(Kept::turn);
    TABLES.with(Kept::turn);
    for i in 0..scene.lights.len() {
        let l = &scene.lights[i];
        let Some(lfn) = &l.function else {
            continue;
        };
        let (kind, cone, flux) = (l.kind, l.cone, lfn.flux);
        let graph = operator_in(doc, &lfn.op, &doc["items"][&lfn.op]).unwrap_or_default();
        let read = format!("{kind:?}:{graph}");
        let held = read.len() as u64;
        let c = FUNCTIONS.get(read, || Ok((lf::operator(doc, &l.id, &lfn.op)?, held)))?;
        let at = lf::reads_time(&c).then_some(seconds);
        let drawn_by = lf::seeded(&c, &l.id);
        let name = format!("filter:{drawn_by}:{kind:?}:{cone:?}:{flux}:{by_max}:{at:?}:{graph}");
        let made = TABLES.get(name.clone(), || {
            let images = images(&c, &lfn.op, assets)?;
            let mut made = table(&c, &images, l, (flux, by_max), at.unwrap_or(0.0))?;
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
    IMAGES.with(|kept| drop(kept.evict()));
    Ok(())
}
