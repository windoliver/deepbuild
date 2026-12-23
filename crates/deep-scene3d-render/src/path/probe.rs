use std::collections::BTreeMap;

use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::light::Material;
use deep_gpu::device::Device;
use serde_json::Value;

use super::{blank, material_row, read_back, shader, storage, tables, unpacked, Mat, Params, Uses};

const PROBE: &str = include_str!("../path_probe.wgsl");

pub(crate) fn probe_shader(uses: Uses) -> String {
    format!("{}{PROBE}", shader(uses))
}

pub const LOBE_NAMES: [(&str, u32); 6] = [
    ("diffuse", 0),
    ("specular", 2),
    ("coat", 3),
    ("sheen", 4),
    ("transmission", 5),
    ("fiber", 7),
];

pub fn probe_material(lobe: &str, roughness: f64, anisotropy: &Value) -> Option<(u32, Mat)> {
    let index = LOBE_NAMES.iter().find(|(n, _)| *n == lobe)?.1;
    let r = roughness;
    let mut params = match lobe {
        "diffuse" => {
            serde_json::json!({"base_color": [1, 1, 1, 1], "metallic": 0, "specular_level": 0, "diffuse_roughness": r})
        }
        "specular" => {
            serde_json::json!({"base_color": [1, 1, 1, 1], "metallic": 1, "roughness": r})
        }
        "coat" => serde_json::json!({"base_color": [1, 1, 1, 1], "coat": 1, "coat_roughness": r}),
        "sheen" => {
            serde_json::json!({"base_color": [1, 1, 1, 1], "sheen": {"weight": 1, "color": [1, 1, 1], "roughness": r}})
        }
        "transmission" => {
            serde_json::json!({"base_color": [1, 1, 1, 1], "metallic": 0, "roughness": r, "transmission": 1, "ior": 1.5})
        }
        _ => {
            serde_json::json!({"base_color": [1, 1, 1, 1], "hair": {"melanin": 0, "roughness": r, "azimuthal_roughness": r}})
        }
    };
    if !anisotropy.is_null() {
        params["anisotropy"] = anisotropy.clone();
    }
    let material = serde_json::json!({"kind": "material@1", "params": params});
    let item = serde_json::json!({"material": "probe"});
    let look = deep_canvas_scene3d::look::Look3::from_roles(BTreeMap::new());
    let m =
        deep_canvas_scene3d::light::material(&item, |_| Some(&material), &look, "probe").ok()??;
    Some((index, material_row([255; 3], [0.0; 3], 1.0, Some(&m))))
}

deep_gpu::paired! { probe_args: "path_probe.wgsl", Probe;
#[repr(C)]
#[derive(Clone, Copy, Default, Pod, Zeroable)]
struct ProbeArgs {
    count: [u32; 4],
    view: [f32; 4],
}
}

#[allow(clippy::too_many_arguments)]
fn probe_run(
    device: &Device,
    entry: &str,
    seed: (u64, u32, u32),
    args: ProbeArgs,
    mat: Mat,
    dirs: &[[f32; 4]],
    out_len: u64,
    invocations: u32,
) -> Vec<u8> {
    let d = &device.device;
    let uses = Uses {
        anisotropy: mat.film[3] != 0.0,
        ..Uses::default()
    };
    let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("scene3d.path.probe"),
        source: wgpu::ShaderSource::Wgsl(probe_shader(uses).into()),
    });
    let pipeline = d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some("scene3d.path.probe"),
        layout: None,
        module: &module,
        entry_point: Some(entry),
        compilation_options: Default::default(),
        cache: None,
    });
    let params = Params {
        seed: [seed.0 as u32, (seed.0 >> 32) as u32, seed.1, seed.2],
        ..Params::default()
    };
    let uniform = |contents: &[u8]| {
        d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("scene3d.path.probe"),
            contents,
            usage: wgpu::BufferUsages::UNIFORM,
        })
    };
    let params = uniform(bytemuck::bytes_of(&params));
    let probe = uniform(bytemuck::bytes_of(&args));
    let tables = storage(
        d,
        "scene3d path tables",
        bytemuck::cast_slice(tables()),
        wgpu::BufferUsages::empty(),
    );
    let mat = storage(
        d,
        "scene3d path probe material",
        bytemuck::bytes_of(&mat),
        wgpu::BufferUsages::empty(),
    );
    let dirs = storage(
        d,
        "scene3d path probe directions",
        bytemuck::cast_slice(dirs),
        wgpu::BufferUsages::empty(),
    );
    let out = blank(
        d,
        "scene3d path probe out",
        out_len,
        wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
    );
    let wanted = |group: u32| -> Vec<(u32, wgpu::BindingResource)> {
        match (entry, group) {
            ("sampler_cs", 0) => vec![(0, params.as_entire_binding())],
            ("sampler_cs", _) => vec![
                (0, probe.as_entire_binding()),
                (2, out.as_entire_binding()),
                (3, dirs.as_entire_binding()),
            ],
            (_, 0) => vec![
                (0, params.as_entire_binding()),
                (7, tables.as_entire_binding()),
            ],
            ("lobe_cs", _) => vec![
                (0, probe.as_entire_binding()),
                (1, mat.as_entire_binding()),
                (2, out.as_entire_binding()),
            ],
            _ => vec![
                (0, probe.as_entire_binding()),
                (1, mat.as_entire_binding()),
                (2, out.as_entire_binding()),
                (3, dirs.as_entire_binding()),
            ],
        }
    };
    let groups: Vec<wgpu::BindGroup> = (0..2)
        .map(|g| {
            let entries: Vec<wgpu::BindGroupEntry> = wanted(g)
                .into_iter()
                .map(|(binding, resource)| wgpu::BindGroupEntry { binding, resource })
                .collect();
            d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("scene3d.path.probe"),
                layout: &pipeline.get_bind_group_layout(g),
                entries: &entries,
            })
        })
        .collect();
    let mut encoder = d.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &groups[0], &[]);
        pass.set_bind_group(1, &groups[1], &[]);
        let blocks = invocations.div_ceil(64);
        pass.dispatch_workgroups(blocks.min(65_535), blocks.div_ceil(65_535), 1);
    }
    device.queue.submit([encoder.finish()]);
    read_back(device, &out, 0, out_len)
}

pub fn sampler_values(
    device: &Device,
    seed: u64,
    frame: u32,
    pixels: &[[u32; 2]],
    samples: u32,
    groups: u32,
    planted: u32,
) -> Vec<u32> {
    let n = pixels.len() as u32 * samples * groups;
    let dirs: Vec<[f32; 4]> = pixels
        .iter()
        .map(|p| [p[0] as f32, p[1] as f32, 0.0, 0.0])
        .collect();
    let args = ProbeArgs {
        count: [pixels.len() as u32, samples, groups, 0],
        view: [0.0; 4],
    };
    let bytes = probe_run(
        device,
        "sampler_cs",
        (seed, frame, planted),
        args,
        Mat::default(),
        &dirs,
        u64::from(n) * 16,
        n,
    );
    let words: Vec<u32> = unpacked(&bytes);
    words.chunks(4).flat_map(|w| [w[0], w[1]]).collect()
}

pub fn view_of(degrees: f64) -> [f32; 4] {
    let t = degrees.to_radians();
    [t.sin() as f32, 0.0, t.cos() as f32, 0.0]
}

pub fn material_values(
    device: &Device,
    m: &Material,
    view: [f32; 4],
    toward: &[[f32; 4]],
    planted: u32,
) -> Vec<[f32; 4]> {
    let args = ProbeArgs {
        count: [0, toward.len() as u32, 0, planted],
        view,
    };
    let row = material_row([255; 3], [0.0; 3], 1.0, Some(m));
    let (n, seed) = (toward.len() as u32, (0, 0, planted));
    let (entry, bytes) = ("bsdf_eval_cs", u64::from(n) * 16);
    unpacked(&probe_run(device, entry, seed, args, row, toward, bytes, n))
}

pub fn lobe_draws(
    device: &Device,
    lobe: (u32, Mat),
    view: f64,
    count: u32,
    seed: u32,
    planted: u32,
) -> Vec<[f32; 5]> {
    let args = ProbeArgs {
        count: [lobe.0, count, seed, planted],
        view: view_of(view),
    };
    let bytes = probe_run(
        device,
        "lobe_cs",
        (0, 0, planted),
        args,
        lobe.1,
        &[[0.0; 4]],
        u64::from(count) * 32,
        count,
    );
    let v: Vec<f32> = unpacked(&bytes);
    v.chunks(8)
        .map(|c| {
            let w = (c[4] + c[5] + c[6]) / 3.0;
            if c[3] > 0.0 {
                [c[0], c[1], c[2], c[3], w]
            } else {
                [0.0, 0.0, 0.0, 0.0, 0.0]
            }
        })
        .collect()
}

pub fn lobe_values(
    device: &Device,
    lobe: (u32, Mat),
    view: f64,
    dirs: &[[f32; 3]],
    planted: u32,
) -> Vec<[f32; 2]> {
    let n = dirs.len() as u32;
    let args = ProbeArgs {
        count: [lobe.0, n, 0, planted],
        view: view_of(view),
    };
    let padded: Vec<[f32; 4]> = dirs.iter().map(|d| [d[0], d[1], d[2], 0.0]).collect();
    let bytes = probe_run(
        device,
        "lobe_eval_cs",
        (0, 0, planted),
        args,
        lobe.1,
        &padded,
        u64::from(n) * 16,
        n,
    );
    let v: Vec<f32> = unpacked(&bytes);
    v.chunks(4)
        .map(|c| [c[3], (c[0] + c[1] + c[2]) / 3.0])
        .collect()
}
