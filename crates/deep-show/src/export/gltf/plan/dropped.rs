use std::collections::BTreeSet;

use super::{frame_shift, item_of, Inputs, Plan};

pub(super) fn warn(plan: &mut Plan, inp: &Inputs, camera: &str) {
    let [x, y] = frame_shift(&inp.scene.camera);
    if [x, y] != [0.0, 0.0] && !inp.plants.drops_shift {
        plan.warn(camera, format!(
            "lens shift [{x}, {y}] (fractions of the frame) dropped: glTF cameras carry no shift, so the file's camera looks along the unshifted axis"));
    }
    if let Some(left) = &inp.scene.camera.leaves_out {
        let left = Vec::from_iter(left.iter().map(String::as_str)).join(", ");
        plan.warn(camera, format!(
            "leaves_out dropped: glTF cameras carry no such list, so the file's camera shows {left}"));
    }
    let ids = inp.scene.held.iter().flat_map(|h| h.layer.ids());
    let items: BTreeSet<&str> = ids.map(|id| item_of(id)).collect();
    for item in items {
        let what =
            format!("held item not written: glTF has no view of its own for what {camera} holds");
        plan.warn(item, what);
    }
}
