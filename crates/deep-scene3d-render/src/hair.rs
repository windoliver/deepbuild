use deep_canvas_scene3d::ies::{HEIGHT, WIDTH};
use deep_canvas_scene3d::scene::Scene;
use deep_gpu::counted::CountedView as _;
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;

use crate::lobe_table::{hair_entry, LobeEntry};

const PASS: &str = "scene3d hair table";
const LAYERS: usize = 256;
const GROUP: usize = 8;

pub(crate) const SHADER: &str = concat!(
    include_str!("hair_fiber.wgsl"),
    include_str!("hair_table.wgsl")
);

pub(crate) fn layers(first: usize, hairs: &[LobeEntry]) -> usize {
    (first + hairs.len()).min(LAYERS)
}

pub(crate) fn laid(scene: &Scene, in_hand: &crate::held_items::HeldItems) -> Vec<LobeEntry> {
    let first = scene.distributions.len();
    let solids = scene.layers.iter().flat_map(|l| &l.solids);
    let mut hairs = Vec::new();
    for hair in (solids.chain(in_hand.solids())).filter_map(|s| s.material.as_ref()?.lobes.hair) {
        let mut fiber = hair_entry(&hair);
        if laid_among(&hairs, &fiber).is_none() {
            fiber.v[4][0] = (first + hairs.len()).min(LAYERS - 1) as f32;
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
            pass.dispatch_workgroups((WIDTH / GROUP) as u32, (HEIGHT / 2 / GROUP) as u32, 1);
        }
        device.queue.submit([encoder.finish()]);
        self.held = hairs.to_vec();
    }
}
