use deep_canvas_effects::light_function::INVALID;
use deep_canvas_effects::particles::spec::Refusal;
use deep_canvas_scene3d::scene::{Assets, Scene};
use serde_json::{json, Value};

use crate::{emission, light_fn};

const CODES: [&str; 4] = [INVALID, "asset_missing", "out_of_range", "ref_unresolved"];

pub(crate) fn refused(code: &str, reason: impl Into<String>) -> Value {
    json!({"code": code, "reason": reason.into()})
}

fn coded(reply: Value) -> Refusal {
    let text = |k: &str| reply[k].as_str().unwrap_or_default();
    let code = CODES.into_iter().find(|c| *c == text("code"));
    let path = reply["path"].as_str().unwrap_or(text("reason"));
    Refusal::new(code.unwrap_or("out_of_range"), path, text("what"))
}

pub fn shape(scene: &mut Scene, doc: &Value, t: i64, assets: Assets<'_>) -> Result<(), Refusal> {
    emission::attach(scene, doc, assets, None)
        .and_then(|()| emission::attach_insets(scene, doc, None))
        .and_then(|()| light_fn::attach(scene, doc, t, assets, None))
        .map_err(coded)
}
