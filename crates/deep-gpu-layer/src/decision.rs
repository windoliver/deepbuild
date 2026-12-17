use deep_gpu::surface::Path;
use serde_json::Value;

pub struct Decision {
    pub path: Path,
    pub fps_cap: Option<u32>,
    pub internal_scale: f64,
    pub readings: Vec<Value>,
}
