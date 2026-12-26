use deep_canvas_scene3d::light::ScreenProbes;
use deep_canvas_scene3d::samples::r2;
use deep_canvas_scene3d::scene::Scene;

use super::light::FORMAT;
use crate::module::dispatched;

pub(crate) const PASS: &str = "scene3d.screen_probes";
pub(crate) const SCREEN_AT: u32 = 23;
pub(crate) const GATHERED_AT: u32 = 24;
pub(crate) const SHADER: &str = concat!(include_str!("screen.wgsl"), include_str!("gather.wgsl"));
pub(crate) const CANONICAL: u32 = 4;
const TWO_LEGGED: u32 = 2;

pub(crate) fn asked(probes: &ScreenProbes, scene: &Scene, live_step: Option<u32>) -> [u32; 4] {
    let index = scene.sample.wrapping_add(live_step.unwrap_or(0));
    let [x, y] = r2(index).map(|v| (v * f64::from(probes.tile_px)) as u32);
    let goes_on = scene.shadowing.rays.bounces > 1 && scene.grids.is_empty();
    let times = match live_step {
        Some(_) if goes_on => TWO_LEGGED,
        Some(_) => 1,
        None => CANONICAL,
    };
    let rays = probes.rays_per_probe * times;
    [probes.tile_px, rays, x | (y << 16), scene.print.seed]
}

pub(crate) fn texture(d: &deep_gpu::counted::Wgpu, size: [u32; 2]) -> wgpu::Texture {
    crate::texture2d(
        d,
        PASS,
        size,
        FORMAT,
        wgpu::TextureUsages::STORAGE_BINDING
            | wgpu::TextureUsages::TEXTURE_BINDING
            | wgpu::TextureUsages::COPY_SRC
            | wgpu::TextureUsages::COPY_DST,
    )
}

#[derive(Clone)]
pub(crate) struct Gather {
    pub(crate) pipeline: wgpu::ComputePipeline,
    pub(crate) group: wgpu::BindGroup,
    pub(crate) hits: Option<wgpu::BindGroup>,
    pub(crate) probes: wgpu::Texture,
    pub(crate) kept: Option<wgpu::Texture>,
}

impl Gather {
    pub(crate) fn record(
        &self,
        profiler: &Option<crate::Profiler>,
        encoder: &mut wgpu::CommandEncoder,
        frame: &wgpu::BindGroup,
        lights: &wgpu::BindGroup,
    ) {
        crate::timed(profiler, PASS, encoder, |encoder, timestamps| {
            let groups = [
                Some(frame),
                Some(lights),
                Some(&self.group),
                self.hits.as_ref(),
            ];
            dispatched(
                encoder,
                PASS,
                (&self.pipeline, self.probes.size()),
                &groups[..3 + usize::from(self.hits.is_some())],
                timestamps,
            );
        });
        if let Some(kept) = &self.kept {
            encoder.copy_texture_to_texture(
                self.probes.as_image_copy(),
                kept.as_image_copy(),
                self.probes.size(),
            );
        }
    }
}
