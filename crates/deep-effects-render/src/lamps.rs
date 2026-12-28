use std::sync::{Arc, Mutex};

use deep_canvas::gauge::{Gauge, Kept};
use deep_canvas_effects::light_function::INVALID;
use deep_canvas_effects::particles::spec::Refusal;
use deep_canvas_scene3d::ies::Distribution;
use deep_canvas_scene3d::probe::in_captured;
use deep_canvas_scene3d::scene::{Assets, Scene};
use deep_canvas_scene3d::sets::most;
use serde_json::{json, Value};

use crate::{emission, light_fn};

const CODES: [&str; 4] = [INVALID, "asset_missing", "out_of_range", "ref_unresolved"];

pub(crate) struct Shared<T: 'static> {
    gauge: &'static Gauge,
    // cache: entries its gauge's bound, bytes its gauge's bound
    held: Mutex<Option<Kept<String, Arc<T>>>>,
}

impl<T> Shared<T> {
    pub(crate) const fn new(gauge: &'static Gauge) -> Shared<T> {
        let held = Mutex::new(None);
        Shared { gauge, held }
    }

    pub(crate) fn with<R>(&self, run: impl FnOnce(&mut Kept<String, Arc<T>>) -> R) -> R {
        let mut held = self.held.lock().unwrap_or_else(|e| e.into_inner());
        run(held.get_or_insert_with(|| Kept::new(self.gauge)))
    }

    pub(crate) fn get(
        &self,
        name: String,
        make: impl FnOnce() -> Result<(T, u64), Value>,
    ) -> Result<Arc<T>, Value> {
        if let Some(held) = self.with(|kept| kept.get(&name).cloned()) {
            return Ok(held);
        }
        let (made, bytes) = make()?;
        let made = Arc::new(made);
        self.with(|kept| kept.insert(name, made.clone(), bytes));
        Ok(made)
    }
}

pub(crate) fn refused(code: &str, reason: impl Into<String>) -> Value {
    json!({"code": code, "reason": reason.into()})
}

pub(crate) fn layer(scene: &mut Scene, doc: &Value, page: Arc<Distribution>) -> Result<u32, Value> {
    let pages = &mut scene.distributions;
    let held = pages.iter().position(|p| p.sha == page.sha);
    if held.is_none() {
        if pages.len() >= most(doc.get("budget")) {
            return Err(refused("out_of_range", "budget/distributions"));
        }
        pages.push(page);
    }
    Ok(held.unwrap_or(pages.len() - 1) as u32)
}

fn coded(reply: Value) -> Refusal {
    let text = |k: &str| reply[k].as_str().unwrap_or_default();
    let code = CODES.into_iter().find(|c| *c == text("code"));
    let path = reply["path"].as_str().unwrap_or(text("reason"));
    Refusal::new(code.unwrap_or("out_of_range"), path, text("what"))
}

pub fn attach(
    scene: &mut Scene,
    doc: &Value,
    t: i64,
    assets: Assets<'_>,
    planted: Option<&str>,
) -> Result<(), Value> {
    let shaped = |scene: &mut Scene, t: i64| {
        emission::attach(scene, doc, assets, planted)?;
        light_fn::attach(scene, doc, t, assets, planted)
    };
    shaped(scene, t)?;
    in_captured(&mut scene.probes, shaped)
}

pub fn attach_insets(scene: &mut Scene, doc: &Value, planted: Option<&str>) -> Result<(), Value> {
    emission::attach_insets(scene, doc, planted)?;
    let painted = &scene.texels;
    in_captured(&mut scene.probes, |seen, _| {
        for picture in &seen.pictures {
            if let Some(texels) = painted.get(&picture.key) {
                (seen.texels).insert(picture.key.clone(), texels.clone());
            }
        }
        emission::attach_insets(seen, doc, planted)
    })
}

pub fn shape(scene: &mut Scene, doc: &Value, t: i64, assets: Assets<'_>) -> Result<(), Refusal> {
    attach(scene, doc, t, assets, None)
        .and_then(|()| attach_insets(scene, doc, None))
        .map_err(coded)
}
