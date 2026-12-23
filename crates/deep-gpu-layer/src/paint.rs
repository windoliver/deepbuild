use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Scene;
use deep_scene3d_render::inset::paint as engine;
use serde_json::Value;

use crate::refusal::Refusal;
use crate::view3d_reply::{write_named, Row};
use crate::{App, Planted};

pub use engine::{painted, At, PLANTED};

pub struct Paint(engine::Paint);

fn refused(r: engine::Refusal) -> Refusal {
    Refusal::new(r.code, r.reason)
}

impl Paint {
    pub fn open(
        doc: &Value,
        call: &Value,
        planted: Option<Planted>,
    ) -> Result<Option<Paint>, Refusal> {
        let named = match planted {
            Some(Planted::Named(name)) => Some(name),
            _ => None,
        };
        let opened = engine::Paint::open(doc, call, named).map_err(refused)?;
        Ok(opened.map(Paint))
    }

    pub fn release(&self, doc: &mut Value) {
        self.0.release(doc);
    }

    pub fn chunks_at(&self, n: u64, fps: u64) -> usize {
        self.0.chunks_at(n, fps)
    }

    pub fn lay(&self, look: &Look3, scene: &mut Scene) -> Result<(), Refusal> {
        self.0.lay(look, scene).map_err(refused)
    }

    pub fn frame(
        &mut self,
        app: &App,
        at: &At,
        look: &Look3,
        scene: &mut Scene,
        row: &mut Row,
        out: &str,
    ) -> Result<(), Refusal> {
        let on_gpu =
            &mut |job: engine::GpuCall| app.worker.call(move |state| job(&state.gpu.device()));
        let write = |bytes: &[u8]| {
            write_named(out, bytes, "u32")
                .map_err(|v| v["reason"].as_str().unwrap_or_default().to_string())
        };
        let (rows, reads) = self
            .0
            .frame(on_gpu, at, look, scene, &write)
            .map_err(refused)?;
        row.put("paint", Value::Object(rows));
        if !reads.is_empty() {
            row.put("read", Value::Object(reads));
        }
        Ok(())
    }
}
