use deep_canvas::cost::Sizes;
use deep_canvas::document::{check_sized, CheckResult, Packs};
use deep_canvas_scene3d::scene::Scene;
use deep_scene3d_render::held::{self, Held};
use deep_scene3d_render::Renderer;
use serde_json::Value;

use super::sealed;

pub(super) fn checked(doc: &Value) -> CheckResult {
    let unrecorded = Renderer::RECORDED_WITH_GEOMETRY.unrecorded();
    let sizes = Sizes {
        unrecorded,
        ..Sizes::new()
    };
    check_sized(doc, sealed(), &Packs::default(), &sizes)
}

pub(super) fn held(scene: &Scene) -> Held {
    held::recorded(scene, Renderer::RECORDED_WITH_GEOMETRY)
}
