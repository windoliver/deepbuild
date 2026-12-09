use std::sync::Arc;

use deep_gpu::device::Device;
use deep_gpu::encode::Job;
use deep_gpu::view::PlantedJob;

const SOURCE: &str = r"
@group(0) @binding(0) var<storage, read_write> sums: array<f32>;

@compute @workgroup_size(64)
fn over_limit(@builtin(global_invocation_id) id: vec3<u32>) {
    var x = f32(id.x);
    for (var i = 0u; i < 10000000u; i = i + 1u) {
        x = fma(x, 0.99999994, 0.5);
        x = fma(x, 0.99999994, 0.5);
        x = fma(x, 0.99999994, 0.5);
        x = fma(x, 0.99999994, 0.5);
    }
    sums[id.x & 1023u] = x;
}
";

const WORKGROUPS: u32 = 65_535;

pub fn job() -> PlantedJob {
    Arc::new(|device: &Device| -> Job {
        let d = &device.device;
        let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("over-limit pass"),
            source: wgpu::ShaderSource::Wgsl(SOURCE.into()),
        });
        let pipeline = d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
            label: Some("over-limit pass"),
            layout: None,
            module: &module,
            entry_point: Some("over_limit"),
            compilation_options: Default::default(),
            cache: None,
        });
        let sums = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some("over-limit sums"),
            size: 4096,
            usage: wgpu::BufferUsages::STORAGE,
            mapped_at_creation: false,
        });
        let group = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("over-limit pass"),
            layout: &pipeline.get_bind_group_layout(0),
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: sums.as_entire_binding(),
            }],
        });
        Box::new(move |encoder: &mut wgpu::CommandEncoder| {
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some("over-limit pass"),
                timestamp_writes: None,
            });
            pass.set_pipeline(&pipeline);
            pass.set_bind_group(0, &group, &[]);
            pass.dispatch_workgroups(WORKGROUPS, 1, 1);
        })
    })
}
