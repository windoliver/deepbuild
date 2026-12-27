use std::hash::{Hash, Hasher};

use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::atmosphere::{
    Atmosphere, Tables, AERIAL, AERIAL_FAR, MULTI, SKY_VIEW, TRANSMITTANCE,
};
use deep_canvas_scene3d::sky::{AirSun, Sky};
use deep_gpu::counted::CountedView as _;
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

// wide-target: multi_fs divides the gathered sums by 1 - fms, so a half float's rounding of
// fms, up to 2.4e-4 near 0.9, grows by 1 / (1 - fms): at fms = 0.9 the multiple scattering moves 0.24%
const TABLE: wgpu::TextureFormat = wgpu::TextureFormat::Rgba32Float;
const FILTERED: wgpu::TextureFormat = wgpu::TextureFormat::Rgba16Float;
const DIRS: usize = 8;
const GATHERED: [usize; 2] = [MULTI[0] * DIRS, MULTI[1] * DIRS];
const ROWS: [usize; 2] = [MULTI[0] * DIRS, MULTI[1]];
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
    gathered: ([wgpu::TextureView; 2], wgpu::BindGroup),
    rows: ([wgpu::TextureView; 2], wgpu::BindGroup),
    transmittance_pipe: wgpu::RenderPipeline,
    gather_pipe: wgpu::RenderPipeline,
    rows_pipe: wgpu::RenderPipeline,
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
    let texture_entry = |binding| wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::FRAGMENT,
        ty: wgpu::BindingType::Texture {
            sample_type: wgpu::TextureSampleType::Float { filterable: false },
            view_dimension: wgpu::TextureViewDimension::D2,
            multisampled: false,
        },
        count: None,
    };
    let table_layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some(label),
        entries: &[
            wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Texture {
                    sample_type: wgpu::TextureSampleType::Float { filterable: true },
                    view_dimension: wgpu::TextureViewDimension::D2,
                    multisampled: false,
                },
                count: None,
            },
            wgpu::BindGroupLayoutEntry {
                binding: 1,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                count: None,
            },
        ],
    });
    let gathered_layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some(label),
        entries: &[texture_entry(0), texture_entry(1)],
    });
    let sum_layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some(label),
        bind_group_layouts: &[None, None, None, Some(&gathered_layout)],
        immediate_size: 0,
    });
    let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some(label),
        source: wgpu::ShaderSource::Wgsl(SOURCE.into()),
    });
    let layouts = [1, 2, 3].map(|n| {
        let groups = [&uniform_layout, &table_layout, &table_layout];
        let groups: Vec<Option<&wgpu::BindGroupLayout>> =
            groups[..n].iter().map(|g| Some(*g)).collect();
        d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some(label),
            bind_group_layouts: &groups,
            immediate_size: 0,
        })
    });
    let pipes = |layout: &wgpu::PipelineLayout, fs: &str, formats: &[wgpu::TextureFormat]| {
        let targets: Vec<_> = formats.iter().map(|f| crate::target(*f, None)).collect();
        crate::pipeline(
            d,
            label,
            Some(layout),
            &module,
            ("air_vs", &[]),
            Some((fs, &targets)),
            None,
        )
    };
    let pipe = |layout: &wgpu::PipelineLayout, fs: &str, format| pipes(layout, fs, &[format]);
    let uniform = d.create_buffer(&wgpu::BufferDescriptor {
        label: Some(label),
        size: std::mem::size_of::<Params>() as u64,
        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let params = crate::bind_group(d, label, &uniform_layout, [uniform.as_entire_binding()]);
    let target = |size: [usize; 2], format| {
        crate::texture2d(
            d,
            label,
            size.map(|v| v as u32),
            format,
            wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
        )
        .counted_view(&Default::default())
    };
    let sampler = d.create_sampler(&wgpu::SamplerDescriptor {
        label: Some(label),
        mag_filter: wgpu::FilterMode::Linear,
        min_filter: wgpu::FilterMode::Linear,
        ..Default::default()
    });
    let table = |size: [usize; 2]| {
        let view = target(size, FILTERED);
        let group = crate::bind_group(
            d,
            label,
            &table_layout,
            [
                wgpu::BindingResource::TextureView(&view),
                wgpu::BindingResource::Sampler(&sampler),
            ],
        );
        (view, group)
    };
    let pair = |size: [usize; 2]| {
        let views = [0; 2].map(|_| target(size, TABLE));
        let group = crate::bind_group(
            d,
            label,
            &gathered_layout,
            views.each_ref().map(wgpu::BindingResource::TextureView),
        );
        (views, group)
    };
    Kit {
        uniform,
        params,
        through: table(TRANSMITTANCE),
        multi: table(MULTI),
        gathered: pair(GATHERED),
        rows: pair(ROWS),
        transmittance_pipe: pipe(&layouts[0], "transmittance_fs", FILTERED),
        gather_pipe: pipes(&layouts[1], "multi_dir_fs", &[TABLE; 2]),
        rows_pipe: pipes(&sum_layout, "multi_rows_fs", &[TABLE; 2]),
        multi_pipe: pipe(&sum_layout, "multi_fs", FILTERED),
        sky_pipe: pipe(&layouts[2], "sky_view_fs", FORMAT),
        aerial_pipe: pipe(&layouts[2], "aerial_fs", FORMAT),
    }
}

fn whole(s: [usize; 2]) -> [u32; 4] {
    [0, 0, s[0] as u32, s[1] as u32]
}

impl Kit {
    fn planet_tables(&self, encoder: &mut wgpu::CommandEncoder, profiler: &Option<Profiler>) {
        let (params, through) = (Some(&self.params), Some(&self.through.1));
        let [lum, f] = &self.gathered.0;
        let clear = wgpu::LoadOp::Clear(wgpu::Color::BLACK);
        let t = &self.transmittance_pipe;
        let trans = [(whole(TRANSMITTANCE), t, &[params][..])];
        table_pass(encoder, profiler, &[&self.through.0], clear, &trans);
        let gather = [(whole(GATHERED), &self.gather_pipe, &[params, through][..])];
        table_pass(encoder, profiler, &[lum, f], clear, &gather);
        let [row_lum, row_f] = &self.rows.0;
        let gathered = [None, None, None, Some(&self.gathered.1)];
        let rows = [(whole(ROWS), &self.rows_pipe, &gathered[..])];
        table_pass(encoder, profiler, &[row_lum, row_f], clear, &rows);
        let sum = [None, None, None, Some(&self.rows.1)];
        let multi = [(whole(MULTI), &self.multi_pipe, &sum[..])];
        table_pass(encoder, profiler, &[&self.multi.0], clear, &multi);
    }

    fn view_groups(&self) -> [Option<&wgpu::BindGroup>; 3] {
        [
            Some(&self.params),
            Some(&self.through.1),
            Some(&self.multi.1),
        ]
    }
}

fn params(a: &Atmosphere, s: &AirSun, (inv, eye): (&[f64; 16], [f64; 3]), azimuth: f64) -> Params {
    let f = |v: f64| v as f32;
    Params {
        planet: [
            f(a.ground_radius),
            f(a.top),
            f(a.multi_scattering),
            f(a.mie_g),
        ],
        rayleigh: [
            f(a.rayleigh[0]),
            f(a.rayleigh[1]),
            f(a.rayleigh[2]),
            f(a.rayleigh_height),
        ],
        mie: [
            f(a.mie_scattering),
            f(a.mie_absorption),
            f(a.mie_height),
            f(a.aerial_start),
        ],
        ozone: [
            f(a.ozone[0]),
            f(a.ozone[1]),
            f(a.ozone[2]),
            f(a.ozone_center),
        ],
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

type Draw<'a> = (
    [u32; 4],
    &'a wgpu::RenderPipeline,
    &'a [Option<&'a wgpu::BindGroup>],
);

fn table_pass(
    encoder: &mut wgpu::CommandEncoder,
    profiler: &Option<Profiler>,
    targets: &[&wgpu::TextureView],
    load: wgpu::LoadOp<wgpu::Color>,
    draws: &[Draw],
) {
    timed(profiler, TIMED, encoder, |encoder, timestamps| {
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some(TIMED),
            color_attachments: &targets
                .iter()
                .map(|view| {
                    Some(wgpu::RenderPassColorAttachment {
                        view,
                        resolve_target: None,
                        depth_slice: None,
                        ops: wgpu::Operations {
                            load,
                            store: wgpu::StoreOp::Store,
                        },
                    })
                })
                .collect::<Vec<_>>(),
            timestamp_writes: timestamps,
            ..Default::default()
        });
        for ([x, y, w, h], pipeline, groups) in draws {
            pass.set_viewport(*x as f32, *y as f32, *w as f32, *h as f32, 0.0, 1.0);
            pass.set_scissor_rect(*x, *y, *w, *h);
            pass.uses(pipeline);
            for (i, g) in groups.iter().enumerate() {
                if let Some(g) = g {
                    pass.set_bind_group(i as u32, *g, &[]);
                }
            }
            pass.draw(0..3, 0..1);
        }
    });
}

pub struct Air {
    tables: Option<Tables>,
    pub writes: u64,
    atlas: Option<(
        wgpu::Texture,
        wgpu::TextureView,
        wgpu::TextureView,
        [u32; 2],
    )>,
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

pub(crate) fn bytes(froxels: [u32; 2]) -> u64 {
    let [w, h] = size(Some(froxels)).map(u64::from);
    w * h * 8
}

pub fn size(froxels: Option<[u32; 2]>) -> [u32; 2] {
    froxels.map_or(ATLAS, |f| [ATLAS[0].max(f[0]), ATLAS[1] + 2 * f[1]])
}

fn atlas(
    d: &deep_gpu::counted::Wgpu,
    size: [u32; 2],
) -> (
    wgpu::Texture,
    wgpu::TextureView,
    wgpu::TextureView,
    [u32; 2],
) {
    let t = crate::texture2d(
        d,
        "scene3d air",
        size,
        FORMAT,
        wgpu::TextureUsages::TEXTURE_BINDING
            | wgpu::TextureUsages::RENDER_ATTACHMENT
            | wgpu::TextureUsages::COPY_SRC,
    );
    let v = t.counted_view(&wgpu::TextureViewDescriptor {
        dimension: Some(wgpu::TextureViewDimension::D2Array),
        ..Default::default()
    });
    let target = t.counted_view(&wgpu::TextureViewDescriptor {
        dimension: Some(wgpu::TextureViewDimension::D2),
        ..Default::default()
    });
    (t, v, target, size)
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
        self.atlas.as_ref().map_or(&self.stub, |(_, v, ..)| v)
    }

    pub fn view_made(&self) -> Option<wgpu::TextureView> {
        self.atlas.as_ref().map(|(_, v, ..)| v.clone())
    }

    pub fn target(&self) -> Option<wgpu::TextureView> {
        self.atlas.as_ref().map(|(_, _, t, _)| t.clone())
    }

    pub fn texture(&self) -> Option<(&wgpu::Texture, u64)> {
        self.atlas.as_ref().map(|(t, ..)| (t, self.writes))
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
        froxels: Option<[u32; 2]>,
    ) -> bool {
        self.ms = None;
        let air = sky.and_then(|k| k.atmosphere.as_ref().zip(k.air_sun.as_ref()));
        if air.is_none() {
            self.report = None;
            self.key = None;
            self.keys = [None; 2];
        }
        if air.is_none() && froxels.is_none() {
            return self.atlas.take().is_some();
        }
        let size = size(froxels);
        let rebind = self.atlas.as_ref().is_none_or(|a| a.3 != size);
        if rebind {
            self.atlas = Some(atlas(&device.device, size));
            self.keys = [None; 2];
        }
        let Some((a, s)) = air else {
            return rebind;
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
        let d = &device.device;
        let (_, _, target, _) = self.atlas.as_ref().expect("made above");
        if built.iter().any(|b| *b) {
            if timing && self.timer.is_none() {
                self.timer = wgpu_profiler::GpuProfiler::new(d, Default::default())
                    .ok()
                    .map(|t| std::sync::Arc::new(std::sync::Mutex::new(t)));
            }
            let profiler = self.timer.clone().filter(|_| timing);
            let k = self.kit.get_or_insert_with(|| kit(d));
            let u = params(a, s, view, azimuth);
            device
                .queue
                .write_buffer(&k.uniform, 0, bytemuck::bytes_of(&u));
            let mut encoder = d.create_command_encoder(&Default::default());
            if built[0] {
                k.planet_tables(&mut encoder, &profiler);
            }
            let groups = k.view_groups();
            let aerial = [0, SKY_VIEW[1] as u32, ATLAS[0], AERIAL[1] as u32];
            let draws: Vec<Draw> = [
                (built[2], (whole(SKY_VIEW), &k.sky_pipe, &groups[..])),
                (built[3], (aerial, &k.aerial_pipe, &groups[..])),
            ]
            .into_iter()
            .filter_map(|(on, draw)| on.then_some(draw))
            .collect();
            if !draws.is_empty() {
                table_pass(
                    &mut encoder,
                    &profiler,
                    &[target],
                    wgpu::LoadOp::Load,
                    &draws,
                );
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

#[cfg(test)]
mod tests {
    use super::*;
    use deep_canvas_scene3d::atmosphere::sky_view;
    use deep_gpu::device::{Backend, Gpu};

    fn gpu_sky_view(device: &Device, a: &Atmosphere, s: &AirSun) -> Vec<[f32; 3]> {
        let d = &device.device;
        let k = kit(d);
        let identity: [f64; 16] = std::array::from_fn(|i| f64::from(u8::from(i % 5 == 0)));
        let u = params(a, s, (&identity, [0.0, s.height, 0.0]), 0.0);
        device
            .queue
            .write_buffer(&k.uniform, 0, bytemuck::bytes_of(&u));
        let atlas = crate::texture2d(
            d,
            "sky view read",
            ATLAS,
            FORMAT,
            wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
        );
        let target = atlas.counted_view(&Default::default());
        let mut encoder = d.create_command_encoder(&Default::default());
        k.planet_tables(&mut encoder, &None);
        let groups = k.view_groups();
        let sky = [(whole(SKY_VIEW), &k.sky_pipe, &groups[..])];
        table_pass(&mut encoder, &None, &[&target], wgpu::LoadOp::Load, &sky);
        device.queue.submit([encoder.finish()]);
        let bytes = crate::read_texture(device, &atlas, ATLAS, 8).expect("the atlas reads back");
        let half = |i: usize| crate::f16_to_f32(u16::from_le_bytes([bytes[i], bytes[i + 1]]));
        (0..SKY_VIEW[1])
            .flat_map(|j| (0..SKY_VIEW[0]).map(move |i| (j * ATLAS[0] as usize + i) * 8))
            .map(|o| [half(o), half(o + 2), half(o + 4)])
            .collect()
    }

    #[test]
    fn the_gpu_sky_view_matches_the_cpu_tables_at_noon_and_at_sunset() {
        let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
        let device = gpu.device();
        let a = Atmosphere::default();
        for elevation in [30.0f64, 0.5] {
            let e = elevation.to_radians();
            let s = AirSun {
                id: "sun".into(),
                toward: [0.0, e.sin(), -e.cos()],
                light: [1.0; 3],
                tint: [1.0; 3],
                angle: 0.5,
                height: 2.0,
            };
            let gpu = gpu_sky_view(&device, &a, &s);
            let cpu = sky_view(&Tables::build(&a), s.height, s.toward, 0.0);
            let worst = gpu
                .iter()
                .zip(&cpu)
                .flat_map(|(g, c)| {
                    (0..3).map(move |k| (f64::from(g[k]) - c[k]).abs() / c[k].max(1e-4))
                })
                .fold(0.0, f64::max);
            assert!(
                worst < 0.01,
                "sun at {elevation}°: worst relative gap {worst}"
            );
        }
    }
}
