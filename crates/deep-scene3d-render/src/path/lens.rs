use deep_canvas_scene3d::scene::Scene;

use crate::lens_resample::Planted;
use crate::Renderer;

const FOCUS_ALONG_RAY: u32 = 4;

impl Renderer {
    pub(super) fn thin_lens(&self, scene: &Scene) -> [f64; 2] {
        let dof = scene.dof.as_deref().filter(|d| !d.orthographic);
        dof.map_or([0.0; 2], |d| {
            [d.k * d.focus / (2.0 * scene.camera.scale), d.focus]
        })
    }

    pub(super) fn mapped_paths(&self) -> u32 {
        let through = self.lens.through.as_ref();
        let mapping = through.map_or(0, |l| l.camera.mapping as u32);
        match self.planted.lens {
            Planted::FinalTracesFlatView => 0,
            _ if mapping == 0 => 0,
            Planted::DofAlongAxis => mapping,
            _ => mapping | FOCUS_ALONG_RAY,
        }
    }
}
