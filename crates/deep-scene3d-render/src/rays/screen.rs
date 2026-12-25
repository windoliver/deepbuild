use deep_canvas_scene3d::light::ScreenProbes;
use deep_canvas_scene3d::samples::r2;
use deep_canvas_scene3d::scene::Scene;
use deep_gpu::counted::CountedView as _;

use super::light::FORMAT;

pub(crate) const PASS: &str = "scene3d.screen_probes";
pub(crate) const SCREEN_AT: u32 = 23;
pub(crate) const SHADER: &str = include_str!("screen.wgsl");
const CANONICAL: u32 = 4;

pub(crate) fn asked(probes: &ScreenProbes, scene: &Scene, live_step: Option<u32>) -> [u32; 4] {
    let index = scene.sample.wrapping_add(live_step.unwrap_or(0));
    let [x, y] = r2(index).map(|v| (v * f64::from(probes.tile_px)) as u32);
    let rays = match live_step {
        Some(_) => probes.rays_per_probe,
        None => probes.rays_per_probe * CANONICAL,
    };
    [probes.tile_px, rays, x | (y << 16), scene.print.seed]
}

pub(crate) fn texture(d: &deep_gpu::counted::Wgpu, size: [u32; 2]) -> wgpu::Texture {
    crate::texture2d(
        d,
        PASS,
        size,
        FORMAT,
        wgpu::TextureUsages::RENDER_ATTACHMENT
            | wgpu::TextureUsages::TEXTURE_BINDING
            | wgpu::TextureUsages::COPY_SRC
            | wgpu::TextureUsages::COPY_DST,
    )
}

#[derive(Clone)]
pub(crate) struct Gather {
    pub(crate) pipeline: wgpu::RenderPipeline,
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
        let view = self.probes.counted_view(&Default::default());
        crate::timed(profiler, PASS, encoder, |encoder, timestamp_writes| {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some(PASS),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &view,
                    resolve_target: None,
                    depth_slice: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                timestamp_writes,
                ..Default::default()
            });
            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0, frame, &[]);
            pass.set_bind_group(1, lights, &[]);
            pass.set_bind_group(2, &self.group, &[]);
            if let Some(hits) = &self.hits {
                pass.set_bind_group(3, hits, &[]);
            }
            pass.draw(0..3, 0..1);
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
