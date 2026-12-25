use std::collections::BTreeMap;

use deep_canvas_marks::places::heat::{Cells, Deposit, Heat, Lattice, Limits, Plan, Window, STOPS};
use deep_gpu::counted::{CountedView as _, Wgpu};
use wgpu::BufferUsages as B;

const SOURCE: &str = include_str!("heat.wgsl");
const EVERY: usize = 16;
const BLOCK: i64 = 32;
const LOST: f32 = -1e9;
const FIXED: f64 = 2_147_483_648.0;
const LANE: u32 = 256;

struct Pipelines {
    layout: wgpu::BindGroupLayout,
    passes: [wgpu::ComputePipeline; 5],
}

struct Points {
    of: (String, Lattice),
    buffer: wgpu::Buffer,
    count: u32,
    fixed: f64,
}

struct Nodes {
    window: Window,
    margin: [u32; 2],
    laid: wgpu::Buffer,
    middle: wgpu::Buffer,
    nodes: wgpu::Buffer,
    kernels: wgpu::Buffer,
    rows: wgpu::Buffer,
    down: u32,
}

#[derive(Default)]
struct Kept {
    points: Option<Points>,
    nodes: Option<Nodes>,
    image: Option<([usize; 2], wgpu::Texture)>,
    shown: Option<(String, Cells)>,
}

#[derive(Default)]
pub(crate) struct Heats {
    pipelines: Option<Pipelines>,
    kept: BTreeMap<String, Kept>,
}

fn bytes<const N: usize>(words: impl IntoIterator<Item = [u32; N]>) -> Vec<u8> {
    let words = words.into_iter().flatten();
    words.flat_map(u32::to_le_bytes).collect()
}

fn init(device: &Wgpu, contents: &[u8], usage: B) -> wgpu::Buffer {
    device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: Some("heat"),
        contents,
        usage,
    })
}

fn points(device: &Wgpu, heat: &Heat, lattice: Lattice) -> Points {
    let deposits = heat.field.deposits(&lattice);
    let word = |d: &Deposit| {
        [
            d.cell[0] as u32,
            d.cell[1] as u32,
            d.into[0].to_bits(),
            d.into[1].to_bits(),
            d.weight.to_bits(),
            0,
        ]
    };
    let held = bytes(deposits.iter().map(word));
    Points {
        of: (heat.field.id(), lattice),
        buffer: init(device, &held, B::STORAGE),
        count: deposits.len() as u32,
        fixed: FIXED / heat.field.whole().max(f64::MIN_POSITIVE),
    }
}

fn nodes(device: &Wgpu, lattice: &Lattice, window: Window) -> Nodes {
    let margin = lattice.margins(&window).map(|m| m as u32);
    let kernels = lattice.kernels(&window);
    let [w, h] = window.size.map(|n| n as u64);
    let wide = w + 2 * u64::from(margin[0]);
    let held = |cells: u64| {
        device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("heat nodes"),
            size: 4 * cells,
            usage: B::STORAGE,
            mapped_at_creation: false,
        })
    };
    let rows = kernels.rows.iter();
    let rows = bytes(rows.map(|(from, len, per)| [*from as u32, *len as u32, per.to_bits(), 0]));
    let taps = bytes(kernels.taps.iter().map(|v| [v.to_bits()]));
    Nodes {
        window,
        margin,
        laid: held(wide * (h + 2 * u64::from(margin[1]))),
        middle: held(wide * h),
        nodes: held(w * h),
        kernels: init(device, &taps, B::STORAGE),
        rows: init(device, &rows, B::STORAGE),
        down: kernels.down as u32,
    }
}

fn image(device: &Wgpu, size: [usize; 2]) -> wgpu::Texture {
    device.create_texture(&wgpu::TextureDescriptor {
        label: Some("heat image"),
        size: wgpu::Extent3d {
            width: size[0] as u32,
            height: size[1] as u32,
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: wgpu::TextureFormat::Rgba8Unorm,
        usage: wgpu::TextureUsages::STORAGE_BINDING | wgpu::TextureUsages::TEXTURE_BINDING,
        view_formats: &[],
    })
}

fn uniforms(heat: &Heat, cells: &Cells, plan: &Plan, points: &Points, nodes: &Nodes) -> Vec<u8> {
    let f = |v: f64| (v as f32).to_bits();
    let (domain, bounds, centre) = match plan.limits {
        Limits::None => (0, [0.0; 2], [0.0; 2]),
        Limits::Lat(lat) => (1, lat, [0.0; 2]),
        Limits::Cap { sin, cos, least } => (2, [least, 0.0], [sin, cos]),
    };
    let two = |v: [usize; 2]| v.map(|n| n as u32);
    let [out, mesh, window] = [cells.size, plan.mesh, nodes.window.size].map(two);
    let from = nodes.window.from.map(|v| f(v as f64));
    let [lo, hi] = heat.domain;
    bytes([
        [out[0], out[1], mesh[0], mesh[1]],
        [window[0], window[1], nodes.margin[0], nodes.margin[1]],
        [from[0], from[1], f(plan.lattice.step), f(EVERY as f64)],
        [f(bounds[0]), f(bounds[1]), 0, 0],
        [f(centre[0]), f(centre[1]), f(lo), f(1.0 / (hi - lo))],
        [
            f(points.fixed),
            f(heat.scaled),
            plan.lattice.ring.unwrap_or(0) as i32 as u32,
            points.count,
        ],
        [domain, nodes.down, 0, 0],
    ])
}

impl Heats {
    pub(crate) fn paint(
        &mut self,
        (device, encoder): (&Wgpu, &mut wgpu::CommandEncoder),
        item: &str,
        heat: &Heat,
        cells: &Cells,
        timed: impl FnOnce() -> Option<(wgpu::QuerySet, u32)>,
    ) -> Option<wgpu::TextureView> {
        let kept = self.kept.entry(item.to_string()).or_default();
        let shown = (heat.key.clone(), *cells);
        if let (Some((_, held)), true) = (&kept.image, kept.shown.as_ref() == Some(&shown)) {
            return Some(held.counted_view(&Default::default()));
        }
        let plan = heat.plan(cells, EVERY, BLOCK)?;
        let of = (heat.field.id(), plan.lattice);
        let same = kept.points.as_ref().is_some_and(|p| p.of == of);
        if !same {
            kept.points = Some(points(device, heat, plan.lattice));
            kept.nodes = None;
        }
        let laid = kept.nodes.as_ref().is_some_and(|n| n.window == plan.window);
        if !laid {
            kept.nodes = Some(nodes(device, &plan.lattice, plan.window));
        }
        if kept.image.as_ref().is_none_or(|(s, _)| *s != cells.size) {
            kept.image = Some((cells.size, image(device, cells.size)));
        }
        kept.shown = Some(shown);
        let (points, nodes) = (kept.points.as_ref()?, kept.nodes.as_ref()?);
        let view = kept.image.as_ref()?.1.counted_view(&Default::default());
        let p = self.pipelines.get_or_insert_with(|| pipelines(device));
        let corner = |c: &Option<[f64; 2]>| {
            let at = |p: [f64; 2]| {
                [0, 1].map(|k| (p[k] / plan.lattice.step - nodes.window.from[k] as f64) as f32)
            };
            c.map_or([LOST; 2], at).map(f32::to_bits)
        };
        let mesh = init(device, &bytes(plan.corners.iter().map(corner)), B::STORAGE);
        let stop = |c: &[u8; 4]| c.map(|v| (f32::from(v) / 255.0).to_bits());
        let last = heat.ramp.last().copied().unwrap_or_default();
        let ramp = heat.ramp.iter().chain(std::iter::repeat(&last)).take(STOPS);
        let ramp = init(device, &bytes(ramp.map(stop)), B::UNIFORM);
        let own = init(
            device,
            &uniforms(heat, cells, &plan, points, nodes),
            B::UNIFORM,
        );
        let held = [
            &own,
            &ramp,
            &points.buffer,
            &nodes.laid,
            &nodes.middle,
            &nodes.nodes,
            &nodes.kernels,
            &nodes.rows,
            &mesh,
        ];
        let mut entries: Vec<wgpu::BindGroupEntry<'_>> = (0..)
            .zip(held)
            .map(|(binding, buffer)| wgpu::BindGroupEntry {
                binding,
                resource: buffer.as_entire_binding(),
            })
            .collect();
        entries.push(wgpu::BindGroupEntry {
            binding: 9,
            resource: wgpu::BindingResource::TextureView(&view),
        });
        let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("heat"),
            layout: &p.layout,
            entries: &entries,
        });
        let timed = timed();
        let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
            label: Some("heat"),
            timestamp_writes: timed
                .as_ref()
                .map(|(set, at)| wgpu::ComputePassTimestampWrites {
                    query_set: set,
                    beginning_of_pass_write_index: Some(*at),
                    end_of_pass_write_index: Some(at + 1),
                }),
        });
        pass.set_bind_group(0, &group, &[]);
        let line = |n: u32| {
            let lanes = n.div_ceil(LANE);
            [lanes.min(LANE), lanes.div_ceil(LANE)]
        };
        let tile = |n: [u32; 2]| n.map(|v| v.div_ceil(8));
        let [w, h] = nodes.window.size.map(|n| n as u32);
        let wide = w + 2 * nodes.margin[0];
        let all = [
            line(wide * (h + 2 * nodes.margin[1])),
            line(points.count),
            tile([wide, h]),
            tile([w, h]),
            tile(cells.size.map(|n| n as u32)),
        ];
        for (k, (pipeline, [x, y])) in p.passes.iter().zip(all).enumerate() {
            if k + 1 == all.len() || !laid {
                pass.set_pipeline(pipeline);
                pass.dispatch_workgroups(x, y, 1);
            }
        }
        drop(pass);
        Some(view)
    }
}

fn pipelines(device: &Wgpu) -> Pipelines {
    let entry = |binding: u32, ty: wgpu::BindingType| wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::COMPUTE,
        ty,
        count: None,
    };
    let buffer = |ty| wgpu::BindingType::Buffer {
        ty,
        has_dynamic_offset: false,
        min_binding_size: None,
    };
    let storage = |read_only| buffer(wgpu::BufferBindingType::Storage { read_only });
    let uniform = || buffer(wgpu::BufferBindingType::Uniform);
    let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("heat"),
        entries: &[
            entry(0, uniform()),
            entry(1, uniform()),
            entry(2, storage(true)),
            entry(3, storage(false)),
            entry(4, storage(false)),
            entry(5, storage(false)),
            entry(6, storage(true)),
            entry(7, storage(true)),
            entry(8, storage(true)),
            entry(
                9,
                wgpu::BindingType::StorageTexture {
                    access: wgpu::StorageTextureAccess::WriteOnly,
                    format: wgpu::TextureFormat::Rgba8Unorm,
                    view_dimension: wgpu::TextureViewDimension::D2,
                },
            ),
        ],
    });
    let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some("heat"),
        bind_group_layouts: &[Some(&layout)],
        immediate_size: 0,
    });
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("heat"),
        source: wgpu::ShaderSource::Wgsl(SOURCE.into()),
    });
    let pipeline = |entry| {
        device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
            label: Some("heat"),
            layout: Some(&pipeline_layout),
            module: &module,
            entry_point: Some(entry),
            compilation_options: Default::default(),
            cache: None,
        })
    };
    let passes = ["clear", "deposit", "blur_down", "blur_along", "paint"].map(pipeline);
    Pipelines { layout, passes }
}
