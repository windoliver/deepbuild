use deep_canvas_scene3d::ies::{HEIGHT, WIDTH};
use deep_canvas_scene3d::scene::Solid;
use deep_gpu::counted::CountedView as _;
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;

use crate::lobe_table::{hair_entry, LobeEntry};

const PASS: &str = "scene3d hair table";
const A_LAYER: usize = 2;
const ROWS: usize = HEIGHT / A_LAYER;
const GROUP: usize = 8;

pub(crate) const SHADER: &str = concat!(
    include_str!("hair_fiber.wgsl"),
    include_str!("hair_table.wgsl")
);

pub(crate) fn layers(hairs: &[LobeEntry]) -> usize {
    hairs.len().div_ceil(A_LAYER)
}

pub(crate) fn laid<'a>(solids: impl Iterator<Item = &'a Solid>, first: usize) -> Vec<LobeEntry> {
    let mut hairs = Vec::new();
    for hair in solids.filter_map(|s| s.material.as_ref()?.lobes.hair) {
        let mut fiber = hair_entry(&hair);
        if laid_among(&hairs, &fiber).is_none() {
            let k = hairs.len();
            fiber.v[4][0] = (first + k / A_LAYER) as f32;
            fiber.v[4][1] = (k % A_LAYER * ROWS) as f32;
            hairs.push(fiber);
        }
    }
    hairs
}

pub(crate) fn laid_among(hairs: &[LobeEntry], fiber: &LobeEntry) -> Option<LobeEntry> {
    hairs.iter().find(|h| h.v[..4] == fiber.v[..4]).copied()
}

#[derive(Default)]
pub(crate) struct Tables {
    pipeline: Option<wgpu::ComputePipeline>,
    held: Vec<LobeEntry>,
}

impl Tables {
    pub(crate) fn forget(&mut self) {
        self.held.clear();
    }

    pub(crate) fn fill(&mut self, device: &Device, texture: &wgpu::Texture, hairs: &[LobeEntry]) {
        if self.held == hairs {
            return;
        }
        let d = &device.device;
        let pipeline = self.pipeline.get_or_insert_with(|| {
            let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: Some(PASS),
                source: wgpu::ShaderSource::Wgsl(SHADER.into()),
            });
            d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                label: Some(PASS),
                layout: None,
                module: &module,
                entry_point: Some("hair_table"),
                compilation_options: Default::default(),
                cache: None,
            })
        });
        let mut encoder =
            d.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some(PASS) });
        for fiber in (hairs.iter().enumerate())
            .filter(|(k, h)| self.held.get(*k) != Some(h))
            .map(|(_, h)| h)
        {
            let numbers = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some(PASS),
                contents: bytemuck::bytes_of(fiber),
                usage: wgpu::BufferUsages::UNIFORM,
            });
            let layer = texture.counted_view(&wgpu::TextureViewDescriptor {
                dimension: Some(wgpu::TextureViewDimension::D2),
                base_array_layer: fiber.v[4][0] as u32,
                array_layer_count: Some(1),
                ..Default::default()
            });
            let bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some(PASS),
                layout: &pipeline.get_bind_group_layout(0),
                entries: &[
                    wgpu::BindGroupEntry {
                        binding: 0,
                        resource: numbers.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 1,
                        resource: wgpu::BindingResource::TextureView(&layer),
                    },
                ],
            });
            deep_gpu::counted::compute_pass();
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some(PASS),
                timestamp_writes: None,
            });
            pass.uses(pipeline);
            pass.set_bind_group(0, &bind, &[]);
            pass.dispatch_workgroups((WIDTH / GROUP) as u32, (ROWS / 2 / GROUP) as u32, 1);
        }
        device.queue.submit([encoder.finish()]);
        self.held = hairs.to_vec();
    }
}
