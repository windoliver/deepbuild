use std::collections::BTreeMap;

use deep_canvas::schedule::ordered;
use deep_canvas_scene3d::contributed::Fills;
use deep_canvas_scene3d::geom::{unit, V3};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::medium::estimate::Tally;
use deep_canvas_scene3d::medium::reference::{Drawn, Pixel, Stage};
use deep_canvas_scene3d::medium::track::{Broken, Rng, Tracker};
use deep_canvas_scene3d::medium::{identities, records, Exceeded, Medium};
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_threads::Threads;
use serde_json::{json, Map, Value};

use crate::refusal::Refusal;
use crate::view3d_reply::write_named;
use crate::{view3d_args, App, Planted};

const HALF_HEIGHT: &str = "majorant_half_height";
const PER_JOB: u64 = 1 << 14;
const MOST_SAMPLES: u64 = 1 << 32;
const STREAMS: u64 = 1 << 34;

fn bad(what: &str) -> Refusal {
    Refusal::new("bad_input", what)
}

fn exceeded(e: Exceeded) -> Refusal {
    Refusal(json!({
        "code": "majorant_exceeded",
        "item": e.item,
        "cell": e.cell,
        "sampled": e.sampled,
        "majorant": e.majorant,
    }))
}

fn broken(b: Broken) -> Refusal {
    match b {
        Broken::Exceeded(e) => exceeded(e),
        Broken::Unfinished { item } => Refusal(json!({
            "code": "tracking_unfinished",
            "item": item,
            "reason": "a path took more steps than the tracker follows",
        })),
    }
}

fn proved(m: Medium) -> Result<Medium, Refusal> {
    m.proved().map_err(|o| {
        Refusal(json!({
            "code": "majorant_overflow",
            "item": o.item,
            "cell": o.cell,
        }))
    })
}

fn share(planted: Option<Planted>) -> f64 {
    match planted {
        Some(Planted::Named(n)) if n == HALF_HEIGHT => 0.5,
        _ => 1.0,
    }
}

pub(crate) fn media(scene: &Scene) -> Value {
    let told: Map<String, Value> = identities(scene)
        .into_iter()
        .map(|m| {
            (
                m.item,
                json!({"hash": m.hash, "majorant": m.majorant.name()}),
            )
        })
        .collect();
    json!(told)
}

pub(crate) fn traced(scene: &Scene) -> Value {
    let mut told = media(scene);
    for m in records(scene) {
        told[&m.item]["bytes"] = json!(deep_scene3d_render::path::bytes_held(&m));
    }
    told
}

fn triple(v: &Value) -> Option<V3> {
    let a = v.as_array().filter(|a| a.len() == 3)?;
    let at = |k: usize| a[k].as_f64().filter(|x| x.is_finite());
    Some([at(0)?, at(1)?, at(2)?])
}

fn estimated<T: Send>(
    samples: u64,
    each: impl Fn(u64, u64) -> Result<T, Broken> + Sync,
) -> Result<Vec<T>, Refusal> {
    let pool = Threads::from_env();
    let jobs = samples.div_ceil(PER_JOB) as usize;
    ordered(Some(&pool), jobs, &|k| {
        let from = k as u64 * PER_JOB;
        each(from, (from + PER_JOB).min(samples))
    })
    .into_iter()
    .collect::<Result<_, _>>()
    .map_err(broken)
}

fn summed(tallies: impl IntoIterator<Item = Tally>) -> Tally {
    let mut all = Tally::default();
    tallies.into_iter().for_each(|t| all.merge(&t));
    all
}

pub(crate) fn call(app: &App, out: &str, call: &Value) -> Value {
    match run(app, out, call) {
        Ok(v) | Err(Refusal(v)) => v,
    }
}

fn run(app: &App, out: &str, call: &Value) -> Result<Value, Refusal> {
    let assets = crate::color_transform::assets_of(call);
    let read = |sha: &str| std::fs::read(assets.get(sha)?).ok();
    let look = Look3::read(&json!({})).map_err(|e| bad(&e.to_string()))?;
    let still = [[1., 0., 0., 0.], [0., 1., 0., 0.], [0., 0., 1., 0.]];
    let volume = deep_canvas_scene3d::volume::parse(
        "volume",
        &call["volume"],
        "volume",
        &look,
        0.0,
        (still, Some(&read), None),
    )
    .map_err(|r| Refusal::new(r.code, r.path))?;
    let medium = volume
        .record()
        .ok_or_else(|| bad("medium takes a fog, a cloud, or a smoke whose grid is a volume.sparse@1 file or has dims and dtype"))?;
    let media = [proved(medium)?];
    let tracker = Tracker {
        media: &media,
        majorant_share: share(app.planted),
    };
    let seed = call["seed"]
        .as_u64()
        .ok_or_else(|| bad("seed is a whole number"))?;
    let count = |key: &str| {
        (call[key]
            .as_u64()
            .filter(|n| (1..=MOST_SAMPLES).contains(n)))
        .ok_or_else(|| bad(&format!("{key} is a whole number from 1 to 2^32")))
    };
    let ray = || {
        let o = triple(&call["origin"]).ok_or_else(|| bad("origin is [x, y, z]"))?;
        let d = (triple(&call["dir"]).map(unit).filter(|d| *d != [0.0; 3]))
            .ok_or_else(|| bad("dir is [x, y, z], not all 0"))?;
        Ok::<_, Refusal>((o, d))
    };
    match call["mode"].as_str() {
        Some("transmittance") => {
            let ((o, d), samples) = (ray()?, count("samples")?);
            let parts = estimated(samples, |from, to| {
                let (mut t, mut lookups) = (Tally::default(), 0);
                for k in from..to {
                    let mut rng = Rng::new(seed, k);
                    let (through, looked_up) = tracker.looked_up(o, d, f64::INFINITY, &mut rng)?;
                    t.add(through);
                    lookups += looked_up;
                }
                Ok((t, lookups))
            })?;
            let lookups: u64 = parts.iter().map(|p| p.1).sum();
            let all = summed(parts.into_iter().map(|p| p.0));
            Ok(json!({
                "samples": samples,
                "mean": all.mean(),
                "se": all.error(),
                "lookups": lookups,
            }))
        }
        Some("probe") => {
            let probes = count("probes")?;
            estimated(probes, |from, to| {
                let mut rng = Rng::new(seed, from);
                (from..to)
                    .try_for_each(|_| media[0].probed(tracker.majorant_share, &mut rng))
                    .map_err(Broken::Exceeded)
            })?;
            let majorants = media[0].majorants(tracker.majorant_share);
            let name =
                write_named(out, bytemuck::cast_slice(&majorants), "f32").map_err(Refusal)?;
            Ok(json!({"probes": probes, "exceeded": 0, "majorants": name}))
        }
        Some("walk") => {
            let ((o, d), samples) = (ray()?, count("samples")?);
            let roulette = call["roulette"]
                .as_bool()
                .ok_or_else(|| bad("roulette is true or false"))?;
            let parts = estimated(samples, |from, to| {
                let mut t = [Tally::default(); 4];
                let mut ended = 0u64;
                for k in from..to {
                    let mut own = Rng::new(seed, STREAMS + k);
                    let own = roulette.then_some(&mut own);
                    let w = tracker.walk(o, d, own, &mut Rng::new(seed, k))?;
                    let total =
                        std::array::from_fn(|c| w.transmitted[c] + w.scattered[c] + w.absorbed[c]);
                    for (t, v) in t
                        .iter_mut()
                        .zip([w.transmitted, w.scattered, w.absorbed, total])
                    {
                        t.add(v);
                    }
                    ended += u64::from(w.ended);
                }
                Ok((t, ended))
            })?;
            let said = |k: usize| {
                let t = summed(parts.iter().map(|p| p.0[k]));
                json!({"mean": t.mean(), "se": t.error()})
            };
            Ok(json!({
                "samples": samples,
                "ended": parts.iter().map(|p| p.1).sum::<u64>(),
                "transmitted": said(0),
                "scattered": said(1),
                "absorbed": said(2),
                "total": said(3),
            }))
        }
        _ => Err(bad("mode is transmittance, probe or walk")),
    }
}

pub(crate) fn reference(app: &mut App, out: &str, call: &Value) -> Value {
    match render(app, out, call) {
        Ok(v) | Err(Refusal(v)) => v,
    }
}

fn evaluated(
    doc: &Value,
    call: &Value,
    assets: &BTreeMap<String, std::path::PathBuf>,
) -> Result<Scene, Refusal> {
    let read = |sha: &str| std::fs::read(assets.get(sha)?).ok();
    let look = Look3::read(&call["look"]).map_err(|e| bad(&format!("look: {e}")))?;
    let fills = Fills::of(view3d_args::pack_sealed().map_err(Refusal)?, None);
    crate::particles::evaluate_sourced(doc, 0, &look, &mut Labels::new(), &read, fills)
        .map_err(Refusal)
}

fn render(app: &mut App, out: &str, call: &Value) -> Result<Value, Refusal> {
    let text = std::fs::read(
        call["doc"]
            .as_str()
            .ok_or_else(|| bad("doc is a document's path"))?,
    )
    .map_err(|e| bad(&e.to_string()))?;
    let doc: Value = serde_json::from_slice(&text).map_err(|e| bad(&e.to_string()))?;
    let size: [u32; 2] =
        serde_json::from_value(call["size"].clone()).map_err(|_| bad("size is [w, h]"))?;
    let samples = (call["samples"].as_u64())
        .filter(|n| (1..=1 << 20).contains(n))
        .ok_or_else(|| bad("samples is a whole number from 1 to 2^20"))? as u32;
    let seed = call["seed"]
        .as_u64()
        .ok_or_else(|| bad("seed is a whole number"))?;
    let scatters = match &call["scatters"] {
        Value::Null => None,
        v => Some(
            v.as_u64()
                .filter(|n| (1..=1 << 20).contains(n))
                .ok_or_else(|| bad("scatters is a whole number from 1"))? as u32,
        ),
    };
    let assets = crate::color_transform::assets_of(call);
    let scene = evaluated(&doc, call, &assets)?;
    if scene.sky.as_ref().is_some_and(|s| s.environment.is_some()) {
        return Err(bad("the reference lights a scene by its lights and its sky's own fields, not by an environment"));
    }
    if scene.camera.leaves_out.is_some() {
        return Err(bad(
            "the reference draws every item, and this camera leaves some out",
        ));
    }
    let records = records(&scene)
        .into_iter()
        .map(proved)
        .collect::<Result<Vec<_>, _>>()?;
    let surfaces = Drawn::of(&scene);
    let stage = Stage {
        scene: &scene,
        surfaces: &surfaces,
        media: &records,
        scatters,
    };
    let pool = Threads::from_env();
    let rows: Vec<Result<Vec<Pixel>, Broken>> = ordered(Some(&pool), size[1] as usize, &|y| {
        (0..size[0])
            .map(|x| stage.pixel(size, [x, y as u32], samples, seed))
            .collect()
    });
    let pixels = rows
        .into_iter()
        .collect::<Result<Vec<_>, _>>()
        .map_err(broken)?
        .concat();
    let rgba = |v: V3, a: f64| [v[0] as f32, v[1] as f32, v[2] as f32, a as f32];
    let light: Vec<[f32; 4]> = pixels.iter().map(|p| rgba(p.light, p.cover)).collect();
    let error: Vec<[f32; 4]> = pixels
        .iter()
        .map(|p| rgba(p.error, p.cover_error))
        .collect();
    let se = write_named(out, bytemuck::cast_slice(&error), "f32").map_err(Refusal)?;
    let mut view = json!({
        "call": "view3d", "doc": call["doc"], "look": call["look"], "size": size,
        "class": "export", "fps": 60, "from": 0, "frames": 1, "capture": [0],
        "targets": ["linear", "final"], "export": {"frames": "path_traced"},
    });
    if !call["assets"].is_null() {
        view["assets"] = call["assets"].clone();
    }
    app.given_light = Some(light);
    let shown = view3d_args::call(app, out, &view);
    app.given_light = None;
    let frame = &shown["frames"][0];
    if shown.get("code").is_some() || !frame["final"].is_string() {
        return Err(Refusal(shown));
    }
    Ok(json!({
        "samples": samples,
        "media": media(&scene),
        "frames": [{"frame": 0, "linear": frame["linear"], "se": se, "final": frame["final"]}],
    }))
}
