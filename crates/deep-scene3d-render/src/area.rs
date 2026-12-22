use deep_gpu::device::Device;

const AREA: &str = include_str!("area.wgsl");
const COLORED: &str = include_str!("colored.wgsl");
const CASE: usize = 15;
const GROUP: u32 = 64;

fn irradiance_source() -> Option<&'static str> {
    let start = AREA.find("fn area_irradiance(")?;
    let end = start + AREA[start..].find("\n}\n")? + 3;
    Some(&AREA[start..end])
}

fn unclipped_bit() -> Option<&'static str> {
    COLORED
        .lines()
        .find(|line| line.starts_with("const AREA_UNCLIPPED:"))
}

fn shader() -> Option<String> {
    Some(format!(
        "const PI: f32 = 3.14159265358979;
{}
fn colored_planted(bit: u32) -> bool {{ return false; }}
struct Light {{ pos: vec4<f32>, right: vec4<f32>, up: vec4<f32> }}
@group(0) @binding(0) var<storage, read> cases: array<f32>;
@group(0) @binding(1) var<storage, read_write> sums: array<f32>;
{}
fn at(k: u32) -> vec3<f32> {{
    return vec3<f32>(cases[k], cases[k + 1u], cases[k + 2u]);
}}
@compute @workgroup_size({GROUP})
fn main(@builtin(global_invocation_id) g: vec3<u32>) {{
    let i = g.x;
    if i >= arrayLength(&sums) {{ return; }}
    let b = i * {CASE}u;
    let li = Light(vec4<f32>(at(b), 0.0), vec4<f32>(at(b + 3u), 0.0), vec4<f32>(at(b + 6u), 0.0));
    sums[i] = dot(area_irradiance(li, at(b + 9u), at(b + 12u)), at(b + 12u));
}}
",
        unclipped_bit()?,
        irradiance_source()?
    ))
}

pub fn edge_integrals(device: &Device, cases: &[[f32; CASE]]) -> Option<Vec<f32>> {
    let d = &device.device;
    let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("area edge integrals"),
        source: wgpu::ShaderSource::Wgsl(shader()?.into()),
    });
    let pipeline = d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some("area edge integrals"),
        layout: None,
        module: &module,
        entry_point: Some("main"),
        compilation_options: Default::default(),
        cache: None,
    });
    let flat: Vec<f32> = cases.iter().flatten().copied().collect();
    let input = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: Some("area edge cases"),
        contents: bytemuck::cast_slice(&flat),
        usage: wgpu::BufferUsages::STORAGE,
    });
    let size = (cases.len().max(1) * 4) as u64;
    let output = d.create_buffer(&wgpu::BufferDescriptor {
        label: Some("area edge sums"),
        size,
        usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
        mapped_at_creation: false,
    });
    let group = d.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("area edge integrals"),
        layout: &pipeline.get_bind_group_layout(0),
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: input.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: output.as_entire_binding(),
            },
        ],
    });
    let read = crate::readback::read_back(device, "area edge sums", size, |encoder, staging| {
        {
            let mut pass = encoder.begin_compute_pass(&Default::default());
            pass.set_pipeline(&pipeline);
            pass.set_bind_group(0, &group, &[]);
            pass.dispatch_workgroups((cases.len() as u32).div_ceil(GROUP), 1, 1);
        }
        encoder.copy_buffer_to_buffer(&output, 0, staging, 0, size);
    })?;
    let sums = read
        .as_chunks::<4>()
        .0
        .iter()
        .map(|b| f32::from_le_bytes(*b));
    Some(sums.take(cases.len()).collect())
}
