use deep_canvas_scene3d::light::ScreenProbes;
use deep_canvas_scene3d::samples::r2;
use deep_canvas_scene3d::scene::Scene;
use deep_gpu::degradations::Pipelined as _;

use super::light::FORMAT;

pub(crate) const PASS: &str = "scene3d.screen_probes";
pub(crate) const SCREEN_AT: u32 = 23;
pub(crate) const GATHERED_AT: u32 = 24;
const GROUP: u32 = 8;
pub(crate) const SHADER: &str = include_str!("screen.wgsl");
const GATHER: &str = include_str!("gather.wgsl");
pub(crate) const CANONICAL: u32 = 4;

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
        wgpu::TextureUsages::STORAGE_BINDING
            | wgpu::TextureUsages::TEXTURE_BINDING
            | wgpu::TextureUsages::COPY_SRC
            | wgpu::TextureUsages::COPY_DST,
    )
}

pub(crate) fn source(lit: &str) -> String {
    let flat = ["dpdx(", "dpdy("]
        .iter()
        .fold(lit.to_string(), |text, call| text.replace(call, "0.0 * ("));
    format!("{flat}{GATHER}")
}

pub(crate) fn gathered_entry() -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding: GATHERED_AT,
        visibility: wgpu::ShaderStages::COMPUTE,
        ty: wgpu::BindingType::StorageTexture {
            access: wgpu::StorageTextureAccess::WriteOnly,
            format: FORMAT,
            view_dimension: wgpu::TextureViewDimension::D2,
        },
        count: None,
    }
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
        crate::timed(profiler, PASS, encoder, |encoder, stamps| {
            deep_gpu::counted::compute_pass();
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some(PASS),
                timestamp_writes: stamps.map(|t| wgpu::ComputePassTimestampWrites {
                    query_set: t.query_set,
                    beginning_of_pass_write_index: t.beginning_of_pass_write_index,
                    end_of_pass_write_index: t.end_of_pass_write_index,
                }),
            });
            pass.uses(&self.pipeline);
            pass.set_bind_group(0, frame, &[]);
            pass.set_bind_group(1, lights, &[]);
            pass.set_bind_group(2, &self.group, &[]);
            if let Some(hits) = &self.hits {
                pass.set_bind_group(3, hits, &[]);
            }
            let size = self.probes.size();
            pass.dispatch_workgroups(size.width.div_ceil(GROUP), size.height.div_ceil(GROUP), 1);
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
