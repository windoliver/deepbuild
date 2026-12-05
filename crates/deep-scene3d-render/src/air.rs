use std::hash::{Hash, Hasher};

use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::atmosphere::{
    Atmosphere, Tables, AERIAL, AERIAL_FAR, MULTI, SKY_VIEW, TRANSMITTANCE,
};
use deep_canvas_scene3d::sky::{AirSun, Sky};
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;

use crate::env::{Prefilter, FORMAT};
use crate::module::{busy_ms, timed, Profiler};

pub const PLANTED: [&str; 2] = ["atmosphere_tables_every_frame", "prefilter_fast_always"];

pub const TIMED: &str = "scene3d.atmosphere_tables";

pub const ATLAS: [u32; 2] = [
    (AERIAL[0] * AERIAL[2]) as u32,
    (SKY_VIEW[1] + AERIAL[1]) as u32,
];

pub const TINT_FORMAT: wgpu::TextureFormat = FORMAT;

const TABLE: wgpu::TextureFormat = wgpu::TextureFormat::Rgba32Float;
const SOURCE: &str = include_str!("air.wgsl");

deep_gpu::paired! { air_params: "air.wgsl", AirParams;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Params {
    planet: [f32; 4],
    rayleigh: [f32; 4],
    mie: [f32; 4],
    ozone: [f32; 4],
    albedo: [f32; 4],
    sun: [f32; 4],
    view: [f32; 4],
    eye: [f32; 4],
    inverse_clip: [[f32; 4]; 4],
}
}

struct Kit {
    uniform: wgpu::Buffer,
    params: wgpu::BindGroup,
    through: (wgpu::TextureView, wgpu::BindGroup),
    multi: (wgpu::TextureView, wgpu::BindGroup),
    transmittance_pipe: wgpu::RenderPipeline,
    multi_pipe: wgpu::RenderPipeline,
    sky_pipe: wgpu::RenderPipeline,
    aerial_pipe: wgpu::RenderPipeline,
}

fn kit(d: &deep_gpu::counted::Wgpu) -> Kit {
    let label = "scene3d air tables";
    let uniform_layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some(label),
        entries: &[crate::buffer_entry(
            0,
            wgpu::ShaderStages::FRAGMENT,
            wgpu::BufferBindingType::Uniform,
        )],
    });
    let table_layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some(label),
        entries: &[wgpu::BindGroupLayoutEntry {
            binding: 0,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Texture {
                sample_type: wgpu::TextureSampleType::Float { filterable: false },
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: false,
            },
            count: None,
        }],
    });
    let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some(label),
        source: wgpu::ShaderSource::Wgsl(SOURCE.into()),
    });
    let layouts = [1, 2, 3].map(|n| {
        let groups = [&uniform_layout, &table_layout, &table_layout];
        let groups: Vec<Option<&wgpu::BindGroupLayout>> = groups[..n].iter().map(|g| Some(*g)).collect();
        d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some(label),
            bind_group_layouts: &groups,
            immediate_size: 0,
        })
    });
    let pipe = |layout: &wgpu::PipelineLayout, fs: &str, format| {
        crate::pipeline(
            d,
            label,
            Some(layout),
            &module,
            ("air_vs", &[]),
            Some((fs, &[crate::target(format, None)])),
            None,
        )
    };
    let uniform = d.create_buffer(&wgpu::BufferDescriptor {
        label: Some(label),
        size: std::mem::size_of::<Params>() as u64,
        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let params = crate::bind_group(d, label, &uniform_layout, [uniform.as_entire_binding()]);
    let table = |size: [usize; 2]| {
        let view = crate::texture2d(
            d,
            label,
            size.map(|v| v as u32),
            TABLE,
            wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
        )
        .create_view(&Default::default());
        let group = crate::bind_group(
            d,
            label,
            &table_layout,
            [wgpu::BindingResource::TextureView(&view)],
        );
        (view, group)
    };
    Kit {
        uniform,
        params,
        through: table(TRANSMITTANCE),
        multi: table(MULTI),
        transmittance_pipe: pipe(&layouts[0], "transmittance_fs", TABLE),
        multi_pipe: pipe(&layouts[1], "multi_fs", TABLE),
        sky_pipe: pipe(&layouts[2], "sky_view_fs", FORMAT),
        aerial_pipe: pipe(&layouts[2], "aerial_fs", FORMAT),
    }
}

fn params(a: &Atmosphere, s: &AirSun, (inv, eye): (&[f64; 16], [f64; 3]), azimuth: f64) -> Params {
    let f = |v: f64| v as f32;
    Params {
        planet: [f(a.ground_radius), f(a.top), f(a.multi_scattering), f(a.mie_g)],
        rayleigh: [f(a.rayleigh[0]), f(a.rayleigh[1]), f(a.rayleigh[2]), f(a.rayleigh_height)],
        mie: [f(a.mie_scattering), f(a.mie_absorption), f(a.mie_height), f(a.aerial_start)],
        ozone: [f(a.ozone[0]), f(a.ozone[1]), f(a.ozone[2]), f(a.ozone_center)],
        albedo: [
            f(a.ground_albedo[0]),
            f(a.ground_albedo[1]),
            f(a.ground_albedo[2]),
            f(a.ozone_width),
        ],
        sun: [f(s.toward[0]), f(s.toward[1]), f(s.toward[2]), f(s.height)],
        view: [f(azimuth), f(a.aerial_scale), f(AERIAL_FAR), 0.0],
        eye: [f(eye[0]), f(eye[1]), f(eye[2]), 1.0],
        inverse_clip: std::array::from_fn(|c| std::array::from_fn(|r| f(inv[c * 4 + r]))),
    }
}

fn table_pass(
    encoder: &mut wgpu::CommandEncoder,
    profiler: &Option<Profiler>,
    target: &wgpu::TextureView,
    rect: [u32; 4],
    pipeline: &wgpu::RenderPipeline,
    groups: &[&wgpu::BindGroup],
) {
    timed(profiler, TIMED, encoder, |encoder, timestamps| {
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some(TIMED),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: target,
                resolve_target: None,
                depth_slice: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Load,
                    store: wgpu::StoreOp::Store,
                },
            })],
            timestamp_writes: timestamps,
            ..Default::default()
        });
        let [x, y, w, h] = rect;
        pass.set_viewport(x as f32, y as f32, w as f32, h as f32, 0.0, 1.0);
        pass.set_scissor_rect(x, y, w, h);
        pass.uses(pipeline);
        for (i, g) in groups.iter().enumerate() {
            pass.set_bind_group(i as u32, *g, &[]);
        }
        pass.draw(0..3, 0..1);
    });
}

pub struct Air {
    tables: Option<Tables>,
    pub writes: u64,
    atlas: Option<(wgpu::Texture, wgpu::TextureView, wgpu::TextureView)>,
    key: Option<u64>,
    keys: [Option<u64>; 2],
    stub: wgpu::TextureView,
    kit: Option<Kit>,
    timer: Option<Profiler>,
    pub report: Option<[(u64, bool); 4]>,
    pub ms: Option<f64>,
}

fn hashed(parts: &[f64], salt: u64) -> u64 {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    salt.hash(&mut h);
    for v in parts {
        v.to_bits().hash(&mut h);
    }
    h.finish()
}

fn at(inv: &[f64; 16], ndc: [f64; 2], eye: [f64; 3]) -> [f64; 3] {
    let v = [ndc[0], ndc[1], 0.5, 1.0];
    let p: [f64; 4] = [0, 1, 2, 3].map(|r| (0..4).map(|c| inv[c * 4 + r] * v[c]).sum());
    let d = [0, 1, 2].map(|k| p[k] / p[3] - eye[k]);
    let n = (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt().max(1e-12);
    d.map(|v| v / n)
}

impl Air {
    pub fn new(d: &deep_gpu::counted::Wgpu) -> Air {
        Air {
            tables: None,
            writes: 0,
            atlas: None,
            key: None,
            keys: [None; 2],
            stub: Prefilter::stub_of(d, wgpu::TextureViewDimension::D2Array),
            kit: None,
            timer: None,
            report: None,
            ms: None,
        }
    }

    pub fn view(&self) -> &wgpu::TextureView {
        self.atlas.as_ref().map_or(&self.stub, |(_, v, _)| v)
    }

    pub fn view_made(&self) -> Option<wgpu::TextureView> {
        self.atlas.as_ref().map(|(_, v, _)| v.clone())
    }

    pub fn texture(&self) -> Option<(&wgpu::Texture, u64)> {
        self.atlas.as_ref().map(|(t, _, _)| (t, self.writes))
    }

    pub fn cpu_tables(&mut self, a: &Atmosphere) -> &Tables {
        if self.tables.as_ref().map(|t| t.key) != Some(a.key()) {
            self.tables = Some(Tables::build(a));
        }
        self.tables.as_ref().expect("built above")
    }

    pub fn forward_azimuth(inv: &[f64; 16], eye: [f64; 3]) -> f64 {
        deep_canvas_scene3d::atmosphere::azimuth(at(inv, [0.0, 0.0], eye))
    }

    pub fn prepare(
        &mut self,
        device: &Device,
        sky: Option<&Sky>,
        view: (&[f64; 16], [f64; 3]),
        every_frame: bool,
        timing: bool,
    ) -> bool {
        self.ms = None;
        let Some((a, s)) = sky.and_then(|k| k.atmosphere.as_ref().zip(k.air_sun.as_ref())) else {
            self.report = None;
            self.key = None;
            self.keys = [None; 2];
            return self.atlas.take().is_some();
        };
        let (inv, eye) = view;
        let key = a.key();
        let mut built = [false; 4];
        if every_frame || self.key != Some(key) {
            built[0] = true;
            built[1] = true;
        }
        let azimuth = Self::forward_azimuth(inv, eye);
        let sun = [s.toward[0], s.toward[1], s.toward[2], s.height, azimuth];
        let view_key = hashed(&sun, key);
        let mut camera = inv.to_vec();
        camera.extend(eye);
        camera.extend(s.toward);
        let aerial_key = hashed(&camera, key);
        built[2] = every_frame || self.keys[0] != Some(view_key);
        built[3] = every_frame || self.keys[1] != Some(aerial_key);
        let rebind = self.atlas.is_none();
        let d = &device.device;
        let (_, _, target) = self.atlas.get_or_insert_with(|| {
            let t = crate::texture2d(
                d,
                "scene3d air",
                ATLAS,
                FORMAT,
                wgpu::TextureUsages::TEXTURE_BINDING
                    | wgpu::TextureUsages::RENDER_ATTACHMENT
                    | wgpu::TextureUsages::COPY_SRC,
            );
            let v = t.create_view(&wgpu::TextureViewDescriptor {
                dimension: Some(wgpu::TextureViewDimension::D2Array),
                ..Default::default()
            });
            let target = t.create_view(&wgpu::TextureViewDescriptor {
                dimension: Some(wgpu::TextureViewDimension::D2),
                ..Default::default()
            });
            (t, v, target)
        });
        if built.iter().any(|b| *b) {
            if timing && self.timer.is_none() {
                self.timer = wgpu_profiler::GpuProfiler::new(d, Default::default())
                    .ok()
                    .map(|t| std::sync::Arc::new(std::sync::Mutex::new(t)));
            }
            let profiler = self.timer.clone().filter(|_| timing);
            let k = self.kit.get_or_insert_with(|| kit(d));
            let u = params(a, s, view, azimuth);
            device.queue.write_buffer(&k.uniform, 0, bytemuck::bytes_of(&u));
            let mut encoder = d.create_command_encoder(&Default::default());
            let size = |s: [usize; 2]| [0, 0, s[0] as u32, s[1] as u32];
            if built[0] {
                table_pass(
                    &mut encoder,
                    &profiler,
                    &k.through.0,
                    size(TRANSMITTANCE),
                    &k.transmittance_pipe,
                    &[&k.params],
                );
                table_pass(
                    &mut encoder,
                    &profiler,
                    &k.multi.0,
                    size(MULTI),
                    &k.multi_pipe,
                    &[&k.params, &k.through.1],
                );
            }
            let groups = [&k.params, &k.through.1, &k.multi.1];
            if built[2] {
                let rect = size(SKY_VIEW);
                table_pass(&mut encoder, &profiler, target, rect, &k.sky_pipe, &groups);
            }
            if built[3] {
                let rect = [0, SKY_VIEW[1] as u32, ATLAS[0], AERIAL[1] as u32];
                table_pass(&mut encoder, &profiler, target, rect, &k.aerial_pipe, &groups);
            }
            device.queue.submit([encoder.finish()]);
            self.ms = profiler.and_then(|t| busy_ms(device, &t, TIMED));
            self.writes += 1;
        }
        self.key = Some(key);
        self.keys = [Some(view_key), Some(aerial_key)];
        self.report = Some([
            (key, built[0]),
            (key, built[1]),
            (view_key, built[2]),
            (aerial_key, built[3]),
        ]);
        rebind
    }
}
