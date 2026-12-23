use std::collections::BTreeSet;

use deep_canvas_scene3d::scene::Scene;

use super::{item_of, Plan};

pub(super) fn warn(plan: &mut Plan, scene: &Scene, camera: &str) {
    let ids = scene.held.iter().flat_map(|h| h.layer.ids());
    let items: BTreeSet<&str> = ids.map(|id| item_of(id)).collect();
    for item in items {
        let what =
            format!("held item not written: glTF has no view of its own for what {camera} holds");
        plan.warn(item, what);
    }
}
