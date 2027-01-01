use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

use deep_canvas_scene3d::bake::{self, Ready};
use deep_canvas_scene3d::light;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::probe::{Irradiance, Probe};
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_canvas_scene3d::sdf::Field;
use deep_effects_render::blur;
use deep_gpu::device::Backend;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

use crate::session3::lock;
use deep_scene3d_render::rays::PLANTED as RAYS_PLANTED;

const TRACE_OMITS_LIGHTS: &str = RAYS_PLANTED[15];
use crate::{refused, App, Planted};

type Surface = ([f64; 3], [f64; 3], u32);

fn omits_content(app: &App) -> bool {
    app.planted == Some(Planted::Named(bake::OMITS_CONTENT))
}

fn irradiance(p: &Probe) -> Option<&Irradiance> {
    p.irradiance.as_ref()
}

fn write(out: &str, bytes: &[u8], ext: &str) -> Result<String, Value> {
    let sha = bake::hex(&Sha256::digest(bytes));
    std::fs::write(PathBuf::from(out).join(format!("{sha}.{ext}")), bytes)
        .map_err(|e| refused("io", format!("{out}: {e}")))?;
    Ok(sha)
}

pub fn light_inputs(app: &App, out: &str, call: &Value) -> Value {
    run(app, out, call).unwrap_or_else(|e| e)
}

fn run(app: &App, out: &str, call: &Value) -> Result<Value, Value> {
    let bad = |what: &str| refused("bad_input", what);
    let path = call["doc"].as_str().ok_or_else(|| bad("doc is a path"))?;
    let text = std::fs::read_to_string(path).map_err(|e| bad(&format!("doc: {e}")))?;
    let doc: Value = serde_json::from_str(&text).map_err(|e| bad(&format!("doc: {e}")))?;
    let id = call["probe"]
        .as_str()
        .ok_or_else(|| bad("probe is an item ID"))?;
    let look_json = match &call["look"] {
        Value::Null => json!({"basis": "physical"}),
        v => v.clone(),
    };
    let look = Look3::read(&look_json).map_err(|e| bad(&format!("look: {e}")))?;
    let time = match &call["time"] {
        Value::Null => 0,
        v => v
            .as_u64()
            .ok_or_else(|| bad("time is an index into the probe's times"))? as usize,
    };
    let scene = deep_canvas_scene3d::scene::evaluate(&doc, 0, &look, &mut Labels::new())
        .map_err(|r| refused(r.code, r.path))?;
    let p = scene
        .probes
        .iter()
        .find(|p| p.id == id)
        .ok_or_else(|| refused("ref_unresolved", format!("probe: {id}")))?;
    let (scene, p) = deep_canvas_scene3d::probe::at_time(&scene, p, time)
        .ok_or_else(|| refused("out_of_range", format!("items/{id}/params/times/{time}")))?;
    let g =
        irradiance(p).ok_or_else(|| refused("out_of_range", format!("items/{id}/params/type")))?;
    let inputs = bake::inputs(scene, p, g, omits_content(app));
    Ok(json!({
        "key": inputs.key,
        "scene": write(out, &inputs.scene, "glb")?,
        "probe": write(out, &inputs.probe, "json")?,
        "params": inputs.params,
    }))
}

pub fn sdf_inputs(out: &str, call: &Value) -> Value {
    meshes(out, call).unwrap_or_else(|e| e)
}

fn meshes(out: &str, call: &Value) -> Result<Value, Value> {
    let bad = |what: &str| refused("bad_input", what);
    let path = call["doc"].as_str().ok_or_else(|| bad("doc is a path"))?;
    let text = std::fs::read_to_string(path).map_err(|e| bad(&format!("doc: {e}")))?;
    let doc: Value = serde_json::from_str(&text).map_err(|e| bad(&format!("doc: {e}")))?;
    let look =
        Look3::read(&json!({"basis": "physical"})).map_err(|e| bad(&format!("look: {e}")))?;
    let scene = deep_canvas_scene3d::scene::evaluate(&doc, 0, &look, &mut Labels::new())
        .map_err(|r| refused(r.code, r.path))?;
    let mut rows = Vec::new();
    for p in deep_canvas_scene3d::sdf::placed(&scene) {
        let sha = write(out, &p.glb, "glb")?;
        rows.push(json!({"item": p.item, "mesh": p.mesh, "glb": format!("{sha}.glb")}));
    }
    Ok(json!({"meshes": rows}))
}

fn fields(call: &Value) -> Result<BTreeMap<String, Arc<Field>>, Value> {
    let mut out = BTreeMap::new();
    let Some(m) = call["sdfs"].as_object() else {
        return Ok(out);
    };
    for (mesh, path) in m {
        let missing = |why: String| refused("asset_missing", format!("sdfs/{mesh}: {why}"));
        let path = path.as_str().ok_or_else(|| missing("not a path".into()))?;
        let bytes = std::fs::read(path).map_err(|e| missing(e.to_string()))?;
        out.insert(
            mesh.clone(),
            Arc::new(Field::read(&bytes).map_err(missing)?),
        );
    }
    Ok(out)
}

struct Moment<'a> {
    scene: &'a Scene,
    probe: &'a Probe,
    settings: &'a Irradiance,
    key: Option<String>,
    share: f64,
}

impl<'a> Moment<'a> {
    fn of(
        (scene, probe): (&'a Scene, &'a Probe),
        share: f64,
        (keyed, omit): (bool, bool),
    ) -> Option<Moment<'a>> {
        let settings = irradiance(probe)?;
        let key = keyed.then(|| bake::key(scene, probe, settings, omit));
        Some(Moment {
            scene,
            probe,
            settings,
            key,
            share,
        })
    }
}

struct Traced {
    seen: Scene,
    settings: Irradiance,
    ready: Arc<Ready>,
}

pub struct Bakes {
    by_job: BTreeMap<String, Vec<(String, String)>>,
    assets: BTreeMap<String, PathBuf>,
    out: PathBuf,
    held: BTreeMap<(String, String, String), Arc<Ready>>,
    traced: Traces,
    omit: bool,
    reports: bool,
    traces: Option<bool>,
    omits_lights: bool,
    fields: BTreeMap<String, Arc<Field>>,
}

pub struct Shown {
    pub rows: Vec<Value>,
}

impl Bakes {
    pub fn of(
        app: &App,
        out: &str,
        call: &Value,
        assets: &BTreeMap<String, PathBuf>,
    ) -> Result<Bakes, Value> {
        let mut by_job = BTreeMap::new();
        if let Some(m) = call["bakes"].as_object() {
            for (job, b) in m {
                let list = b.as_array().map_or_else(|| vec![b], |a| a.iter().collect());
                let mut bakes = Vec::new();
                for b in list {
                    let (Some(inputs), Some(grid)) = (b["inputs"].as_str(), b["grid"].as_str())
                    else {
                        return Err(refused(
                            "bad_input",
                            format!("bakes/{job} names its inputs key and grid"),
                        ));
                    };
                    bakes.push((inputs.to_string(), grid.to_string()));
                }
                by_job.insert(job.clone(), bakes);
            }
        }
        Ok(Bakes {
            by_job,
            assets: assets.clone(),
            out: PathBuf::from(out),
            held: BTreeMap::new(),
            traced: Traces::default(),
            omit: omits_content(app),
            reports: call["probes"] == json!(true),
            traces: None,
            omits_lights: app.planted == Some(Planted::Named(TRACE_OMITS_LIGHTS)),
            fields: fields(call)?,
        })
    }

    fn grid(&self, sha: &str) -> Result<Vec<u8>, Value> {
        let missing = |why: String| refused("asset_missing", format!("bakes: {sha}: {why}"));
        if sha.len() != 64 || !sha.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(missing("not a SHA-256".into()));
        }
        let path = match self.assets.get(sha) {
            Some(p) => p.clone(),
            None => self.out.join(format!("{sha}.grid")),
        };
        let bytes = std::fs::read(&path).map_err(|e| missing(e.to_string()))?;
        if bake::hex(&Sha256::digest(&bytes)) != sha.to_ascii_lowercase() {
            return Err(missing("its bytes hash to another name".into()));
        }
        Ok(bytes)
    }

    pub fn shade(&mut self, app: &App, scene: &mut Scene) -> Result<Shown, Value> {
        let r = &scene.shadowing.rays;
        let traces = r.asked() && r.gi;
        let traces = traces
            && *self
                .traces
                .get_or_insert_with(|| crate::session3::rays_allowed(app));
        let mut rows = Vec::new();
        let mut grids = Vec::new();
        for p in &scene.probes {
            let Some(g) = irradiance(p) else {
                continue;
            };
            let job = g
                .bake
                .as_ref()
                .and_then(|job| self.by_job.get(job))
                .cloned();
            let keyed = (self.reports || job.is_some(), self.omit);
            let listed = |i: usize, share: f64| {
                Moment::of(
                    deep_canvas_scene3d::probe::at_time(scene, p, i)?,
                    share,
                    keyed,
                )
            };
            let baked = |m: &Moment<'_>| {
                (job.iter().flatten()).find(|(key, _)| m.key.as_ref() == Some(key))
            };
            let (a, b, w) = p.blend;
            let mut moments: Vec<Moment<'_>> = Vec::new();
            if !traces || p.times.len() > 1 {
                moments.extend(listed(a, 1.0 - w));
                if a != b && w > 0.0 {
                    moments.extend(listed(b, w));
                }
            }
            if traces && (moments.is_empty() || moments.iter().any(|m| baked(m).is_none())) {
                moments = Moment::of((&*scene, p), 1.0, keyed).into_iter().collect();
            }
            let mut ready = true;
            let mut first = Value::Null;
            for m in &moments {
                let Some((key, sha)) = baked(m) else {
                    ready &= traces;
                    if traces {
                        grids.push((self.traced.grid(m, self.omits_lights), m.share as f32));
                    }
                    continue;
                };
                let at = (p.id.clone(), key.clone(), sha.clone());
                if !self.held.contains_key(&at) {
                    let bytes = self.grid(sha)?;
                    let r =
                        bake::ready(m.scene, m.probe, m.settings, sha, &bytes).map_err(|e| {
                            refused(
                                "bad_input",
                                format!("items/{}/params/irradiance/bake: {e}", p.id),
                            )
                        })?;
                    self.held.insert(at.clone(), Arc::new(r));
                }
                if first.is_null() {
                    first = json!(sha);
                }
                grids.push((self.held[&at].clone(), m.share as f32));
            }
            let key = moments.first().and_then(|m| m.key.as_ref());
            rows.push(json!({
                "id": p.id, "type": "irradiance", "key": key, "captured": false,
                "ready": ready, "stale": !ready && job.is_some(),
                "pixel_hash": null, "grid": first,
            }));
        }
        scene.grids = grids;
        scene.fields.clone_from(&self.fields);
        Ok(Shown { rows })
    }
}

#[derive(Default)]
pub struct Traces(BTreeMap<String, Traced>);

impl Traces {
    fn grid(&mut self, m: &Moment<'_>, omits_lights: bool) -> Arc<Ready> {
        static TRACES: AtomicU64 = AtomicU64::new(0);
        let dark = omits_lights.then(|| {
            let mut dark = m.scene.clone();
            dark.lights.clear();
            dark
        });
        let seen = dark.as_ref().unwrap_or(m.scene);
        let held = (self.0.get(&m.probe.id)).filter(|h| {
            h.settings == *m.settings && h.ready.grid == bake::grid(m.probe, m.settings)
        });
        let holds = |h: &&Traced| {
            blur::lit_same(&h.seen, seen)
                && (!seen.camera.perspective || h.seen.camera == seen.camera)
                && light::in_view(&h.seen) == light::in_view(seen)
        };
        if let Some(h) = held.filter(holds) {
            return h.ready.clone();
        }
        let id = TRACES.fetch_add(1, Ordering::Relaxed).to_string();
        let ready = Arc::new(match held.filter(|h| blur::same_walls(&h.seen, seen)) {
            Some(h) => Ready {
                sha: format!("{}{id}", bake::TRACED),
                ..(*h.ready).clone()
            },
            None => bake::traced(m.scene, m.probe, m.settings, &id),
        });
        let traced = Traced {
            seen: seen.clone(),
            settings: m.settings.clone(),
            ready: ready.clone(),
        };
        self.0.insert(m.probe.id.clone(), traced);
        ready
    }

    pub fn of(&mut self, scene: &Scene) -> Vec<(Arc<Ready>, f32)> {
        self.0
            .retain(|id, _| scene.probes.iter().any(|p| p.id == *id));
        (scene.probes.iter())
            .filter_map(|p| Moment::of((scene, p), 1.0, (false, false)))
            .map(|m| (self.grid(&m, false), 1.0))
            .collect()
    }
}

pub(crate) fn report(
    app: &App,
    frame: &mut Map<String, Value>,
    (probes, at): (bool, Option<&[[f64; 2]]>),
    shown: &Shown,
    scene: &Scene,
) -> Result<(), Value> {
    let mut rows = reflection_rows(app);
    if rows.iter().any(|r| r["ready"] == json!(false)) {
        frame.insert("settling".into(), json!(true));
    }
    if probes {
        let traced = crate::session3::traced_probes(app);
        let marked = shown.rows.iter().map(|r| {
            let mut r = r.clone();
            r["traced"] = json!(traced.iter().any(|id| r["id"] == json!(id)));
            r
        });
        rows.extend(marked);
        frame.insert("probes".into(), json!(rows));
    }
    if let Some(at) = at {
        frame.insert("probe_points".into(), points(app, scene, at)?);
    }
    Ok(())
}

fn reflection_rows(app: &App) -> Vec<Value> {
    if app.backend == Backend::Noop {
        return Vec::new();
    }
    let rows = app.worker.run(move |state| {
        let Some(s) = state.scene3d.as_mut() else {
            return Vec::new();
        };
        let shared = lock(&s.shared);
        (shared.renderer.as_ref()).map_or_else(Vec::new, |r| r.reflection_rows().to_vec())
    });
    rows.into_iter()
        .map(|r| {
            json!({
                "id": r.id, "type": "reflection", "key": format!("{:016x}", r.key),
                "captured": r.captured, "ready": r.pixel_hash.is_some(), "stale": false,
                "pixel_hash": r.pixel_hash, "grid": null,
            })
        })
        .collect()
}

pub(crate) fn points(app: &App, scene: &Scene, at: &[[f64; 2]]) -> Result<Value, Value> {
    let asked: Vec<([f64; 2], bool)> = at.iter().map(|&a| (a, true)).collect();
    let sets = |h: &deep_canvas_scene3d::hit::Hit| {
        let id = match &h.sub {
            Some(sub) => format!("{}#{sub}", h.item),
            None => h.item.clone(),
        };
        scene
            .every_solid()
            .filter(|s| s.id == id || s.id == h.item)
            .map(|s| s.receiver_sets)
            .next()
            .unwrap_or(0)
    };
    let met: Vec<Option<Surface>> = deep_canvas_scene3d::hit::through(scene, &asked)
        .into_iter()
        .map(|hits| hits.last().map(|h| (h.point, h.normal, sets(h))))
        .collect();
    let surfaces: Vec<Surface> = met.iter().flatten().copied().collect();
    let pixels = at
        .iter()
        .zip(&met)
        .filter_map(|(a, m)| m.map(|(p, ..)| (p, *a)));
    let gathered = crate::session3::gi_points(app, pixels.collect(), scene.size);
    let lit = match (gathered, scene.grids.is_empty()) {
        (Some(e), _) => e,
        (None, true) => Vec::new(),
        (None, false) => crate::session3::probe_irradiance(
            app,
            surfaces.iter().map(|&(p, n, _)| (p, n)).collect(),
        )?,
    };
    let mut lit = lit.into_iter();
    let read = reflection_points(app, scene.camera.eye, surfaces);
    let mut read = read.into_iter();
    let rows: Vec<Value> = at
        .iter()
        .zip(&met)
        .map(|(at, met)| {
            let Some((position, normal, _)) = met else {
                return json!({"at": at, "position": null, "normal": null, "reflection": null, "irradiance": null});
            };
            let reflection = read.next().unwrap_or(Value::Null);
            json!({"at": at, "position": position, "normal": normal, "reflection": reflection, "irradiance": lit.next()})
        })
        .collect();
    Ok(json!(rows))
}

fn reflection_points(
    app: &App,
    eye: [f64; 3],
    surfaces: Vec<([f64; 3], [f64; 3], u32)>,
) -> Vec<Value> {
    let count = surfaces.len();
    let read = match app.backend {
        Backend::Noop => Vec::new(),
        _ => app.worker.run(move |state| {
            let Some(s) = state.scene3d.as_mut() else {
                return Vec::new();
            };
            let device = s.view.device().clone();
            let mut shared = lock(&s.shared);
            (shared.renderer.as_mut())
                .map_or_else(Vec::new, |r| r.reflection_points(&device, eye, &surfaces))
        }),
    };
    if read.len() != count {
        return vec![json!({"weights": {}, "environment": 1.0, "lookup": {}}); count];
    }
    read.into_iter()
        .map(|p| {
            let weights: Map<String, Value> = p
                .weights
                .into_iter()
                .map(|(id, w)| (id, json!(w)))
                .collect();
            let lookup: Map<String, Value> =
                p.lookup.into_iter().map(|(id, d)| (id, json!(d))).collect();
            json!({"weights": weights, "environment": p.environment, "lookup": lookup})
        })
        .collect()
}
