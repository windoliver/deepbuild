use deep_canvas::cost::Sizes;
use deep_canvas::document::{check_sized, CheckResult, Packs};
use deep_gpu::meter::{Below, Shape, SCALE_FLOOR};
use deep_scene3d_render::held::{self, Held};
use serde_json::Value;

use super::sealed;
use crate::flat::CallLook;
use crate::liveview::{Content, SLOTS};

pub(super) fn check(doc: &Value, look: &CallLook) -> CheckResult {
    let unrecorded = look.recorded.unrecorded();
    let sizes = Sizes {
        unrecorded,
        ..Sizes::new()
    };
    check_sized(doc, sealed(), &Packs::default(), &sizes)
}

const FLAT: Held = Held {
    per_px: 16.0,
    fixed: 0,
};

pub(super) fn shape(frames: &Content, look: &CallLook, scale: f64, size: [u32; 2]) -> Shape {
    let scene = match frames {
        Content::Scene(f) => Some(f.scene()),
        Content::Flat(_) => None,
    };
    let at = |scale| {
        let Held { per_px, fixed } = scene.map_or(FLAT, |s| {
            held::live(s, look.recorded, scale, look.traces, look.history.on())
        });
        Below { per_px, fixed }
    };
    let whole = at(1.0);
    Shape {
        size,
        slots: SLOTS,
        hdr: false,
        effects: false,
        read_back: false,
        per_px: whole.per_px,
        fixed: whole.fixed,
        below_full: at(scale.min(0.75)),
        at_the_floor: at(SCALE_FLOOR),
        display_depth: scene.is_some_and(held::draws_after_resolve),
    }
}
