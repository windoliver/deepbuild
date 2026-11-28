pub use deep_effects_render::drawn::*;

use serde_json::{Map, Value};

pub fn frame3(
    doc: &Value,
    look3: &deep_canvas_scene3d::look::Look3,
    assets: &Map<String, Value>,
    scene: &deep_canvas_scene3d::scene::Scene,
    planted: Option<crate::Planted>,
) -> Result<Frame3, Value> {
    deep_effects_render::drawn::frame3(
        doc,
        look3,
        assets,
        scene,
        planted == Some(crate::Planted::RimKeepsFirst),
        planted == Some(crate::Planted::InkFillFlat),
    )
}
