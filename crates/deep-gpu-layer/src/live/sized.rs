use deep_canvas::cost::Sizes;
use deep_canvas::document::{check_sized, CheckResult, Packs};
use deep_canvas_scene3d::scene::Scene;
use deep_scene3d_render::held::{self, Held};
use serde_json::Value;

use super::sealed;
use crate::flat::CallLook;

pub(super) fn check(doc: &Value, look: &CallLook) -> CheckResult {
    let unrecorded = look.recorded.unrecorded();
    let sizes = Sizes {
        unrecorded,
        ..Sizes::new()
    };
    check_sized(doc, sealed(), &Packs::default(), &sizes)
}

pub(super) fn held(scene: &Scene, look: &CallLook) -> Held {
    held::recorded(scene, look.recorded)
}
