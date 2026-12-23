use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::light::Material;
use deep_gpu::device::Device;

use crate::lobe_table::{lobe_entry, LobeEntry, LOBE_ENTRIES};
use crate::LightsUniform;

const PASS: &str = "scene3d.shade.probe";

deep_gpu::paired! { shade_probe: "colored/shade_probe.wgsl", ShadeProbe;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct ShadeProbe {
    view: [f32; 4],
    count: [u32; 4],
    base: [f32; 4],
    surface: [f32; 4],
    specular: [f32; 4],
}
}

pub(crate) fn shader() -> String {
    crate::scene_source::scene_source(false) + include_str!("shade_probe.wgsl")
}

pub fn far_flake_roughness(m: &Material) -> f64 {
    let a = (m.coat_roughness * m.coat_roughness).max(0.002);
    (a * a + crate::lobe_table::flake_spread(&m.lobes))
        .min(1.0)
        .powf(0.25)
}

pub fn material_values(
    device: &Device,
    m: &Material,
    view: [f32; 4],
    toward: &[[f32; 4]],
    planted: super::Planted,
) -> Vec<[f32; 4]> {
    let d = &device.device;
    let rgb = |c: &[f64], w: f64| [c[0] as f32, c[1] as f32, c[2] as f32, w as f32];
    let probe = ShadeProbe {
        view,
        count: [toward.len() as u32, u32::from(m.lobes.on()), 0, 0],
        base: rgb(&m.base, 1.0),
        surface: [m.metallic, m.roughness, m.specular_level, m.coat].map(|x| x as f32),
        specular: rgb(&m.specular_color, m.coat_roughness),
    };
    let mut lights = LightsUniform::zeroed();
    lights.fill_view[1] = f32::from_bits(planted.shader_bits());
    let mut table = vec![LobeEntry::zeroed(); LOBE_ENTRIES];
    table[0] = lobe_entry(&m.lobes, m.pattern_seed, 1.0, false);
    let mut dfg = crate::albedo::dfg_table();
    dfg[1024..].copy_from_slice(&crate::albedo::sheen_table());
    let buffer = |contents: &[u8], usage| {
        d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some(PASS),
            contents,
            usage,
        })
    };
    let uniform = wgpu::BufferUsages::UNIFORM;
    let lights = buffer(bytemuck::bytes_of(&lights), uniform);
    let dfg = buffer(bytemuck::cast_slice(&dfg), uniform);
    let table = buffer(bytemuck::cast_slice(&table), uniform);
    let probe = buffer(bytemuck::bytes_of(&probe), uniform);
    let toward_at = buffer(bytemuck::cast_slice(toward), wgpu::BufferUsages::STORAGE);
    let out = buffer(
        &vec![0; toward.len() * 16],
        wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
    );
    let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some(PASS),
        source: wgpu::ShaderSource::Wgsl(shader().into()),
    });
    let pipeline = d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some(PASS),
        layout: None,
        module: &module,
        entry_point: Some("shade_probe_cs"),
        compilation_options: Default::default(),
        cache: None,
    });
    let group = |index: u32, buffers: &[(u32, &wgpu::Buffer)], others: &[wgpu::BindGroupEntry]| {
        let entries: Vec<wgpu::BindGroupEntry> = (buffers.iter())
            .map(|(binding, b)| wgpu::BindGroupEntry {
                binding: *binding,
                resource: b.as_entire_binding(),
            })
            .chain(others.iter().cloned())
            .collect();
        d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some(PASS),
            layout: &pipeline.get_bind_group_layout(index),
            entries: &entries,
        })
    };
    let pictures = crate::local::Tables::new(d);
    let lit_by = group(
        1,
        &[(0, &lights), (1, &dfg), (12, &table)],
        &[
            wgpu::BindGroupEntry {
                binding: 15,
                resource: wgpu::BindingResource::TextureView(&pictures.view),
            },
            wgpu::BindGroupEntry {
                binding: 16,
                resource: wgpu::BindingResource::Sampler(&pictures.sampler),
            },
        ],
    );
    let probed = group(2, &[(0, &probe), (1, &toward_at), (2, &out)], &[]);
    let mut encoder = d.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(1, &lit_by, &[]);
        pass.set_bind_group(2, &probed, &[]);
        let blocks = (toward.len() as u32).div_ceil(64);
        pass.dispatch_workgroups(blocks.min(65_535), blocks.div_ceil(65_535), 1);
    }
    device.queue.submit([encoder.finish()]);
    crate::path::read_back(device, &out, 0, toward.len() as u64 * 16)
}
