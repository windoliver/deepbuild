use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Arc;

use deep_canvas_scene3d::bake::{self, Ready};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::probe::{Irradiance, Probe};
use deep_canvas_scene3d::scene::{Labels, Scene};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::{refused, App, Planted};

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
    let id = call["probe"].as_str().ok_or_else(|| bad("probe is an item ID"))?;
    let look_json = match &call["look"] {
        Value::Null => json!({"basis": "physical"}),
        v => v.clone(),
    };
    let look = Look3::read(&look_json).map_err(|e| bad(&format!("look: {e}")))?;
    let scene = deep_canvas_scene3d::scene::evaluate(&doc, 0, &look, &mut Labels::new())
        .map_err(|r| refused(r.code, r.path))?;
    let p = scene
        .probes
        .iter()
        .find(|p| p.id == id)
        .ok_or_else(|| refused("ref_unresolved", format!("probe: {id}")))?;
    let g = irradiance(p).ok_or_else(|| refused("out_of_range", format!("items/{id}/params/type")))?;
    let inputs = bake::inputs(&scene, p, g, omits_content(app));
    Ok(json!({
        "key": inputs.key,
        "scene": write(out, &inputs.scene, "glb")?,
        "probe": write(out, &inputs.probe, "json")?,
        "params": inputs.params,
    }))
}

pub struct Bakes {
    by_job: BTreeMap<String, (String, String)>,
    assets: BTreeMap<String, PathBuf>,
    held: BTreeMap<(String, String, String), Arc<Ready>>,
    omit: bool,
}

pub struct Shown {
    pub rows: Vec<Value>,
    pub settling: bool,
}

impl Bakes {
    pub fn of(app: &App, call: &Value, assets: &BTreeMap<String, PathBuf>) -> Result<Bakes, Value> {
        let mut by_job = BTreeMap::new();
        if let Some(m) = call["bakes"].as_object() {
            for (job, b) in m {
                let (Some(inputs), Some(grid)) = (b["inputs"].as_str(), b["grid"].as_str()) else {
                    return Err(refused("bad_input", format!("bakes/{job} names its inputs key and grid")));
                };
                by_job.insert(job.clone(), (inputs.to_string(), grid.to_string()));
            }
        }
        Ok(Bakes {
            by_job,
            assets: assets.clone(),
            held: BTreeMap::new(),
            omit: omits_content(app),
        })
    }

    pub fn shade(&mut self, scene: &mut Scene) -> Result<Shown, Value> {
        let mut rows = Vec::new();
        let mut grids = Vec::new();
        let mut settling = false;
        for p in &scene.probes {
            let Some(g) = irradiance(p) else {
                continue;
            };
            let key = bake::key(scene, p, g, self.omit);
            let bake = g.bake.as_ref().and_then(|job| self.by_job.get(job));
            let ready = bake.filter(|(inputs, _)| *inputs == key);
            let mut grid = Value::Null;
            if let Some((_, sha)) = ready {
                let at = (p.id.clone(), key.clone(), sha.clone());
                if !self.held.contains_key(&at) {
                    let path = self
                        .assets
                        .get(sha)
                        .ok_or_else(|| refused("asset_missing", format!("bakes: {sha}")))?;
                    let bytes = std::fs::read(path).map_err(|e| refused("asset_missing", format!("{sha}: {e}")))?;
                    let r = bake::ready(scene, p, g, sha, &bytes)
                        .map_err(|e| refused("bad_input", format!("items/{}/params/irradiance/bake: {e}", p.id)))?;
                    self.held.insert(at.clone(), Arc::new(r));
                }
                grids.push(self.held[&at].clone());
                grid = json!(sha);
            }
            settling |= ready.is_none();
            rows.push(json!({
                "id": p.id, "type": "irradiance", "key": key, "captured": false,
                "ready": ready.is_some(), "stale": ready.is_none() && bake.is_some(),
                "pixel_hash": null, "grid": grid,
            }));
        }
        scene.grids = grids;
        Ok(Shown { rows, settling })
    }
}

pub fn points(app: &App, scene: &Scene, at: &[[f64; 2]]) -> Result<Value, Value> {
    let ats: Vec<([f64; 2], bool)> = at.iter().map(|a| (*a, true)).collect();
    let hits = deep_canvas_scene3d::hit::through(scene, &ats);
    let met: Vec<([f64; 3], [f64; 3])> = hits
        .iter()
        .filter_map(|h| h.first().map(|h| (h.point, h.normal)))
        .collect();
    let lit = match scene.grids.is_empty() {
        true => Vec::new(),
        false => crate::session3::probe_irradiance(app, met)?,
    };
    let mut lit = lit.into_iter();
    let rows: Vec<Value> = at
        .iter()
        .zip(&hits)
        .map(|(a, h)| match h.first() {
            None => json!({"at": a, "position": null, "normal": null, "reflection": null, "irradiance": null}),
            Some(h) => json!({
                "at": a, "position": h.point, "normal": h.normal,
                "reflection": {"weights": {}, "environment": 1.0, "lookup": {}},
                "irradiance": lit.next(),
            }),
        })
        .collect();
    Ok(json!(rows))
}
