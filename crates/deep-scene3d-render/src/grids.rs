use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::bake::{Ready, CELL, TRACED};
use deep_canvas_scene3d::scene::Scene;
use deep_gpu::counted::CountedView as _;
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;

pub(crate) const CELLS: u32 = 18;
const WIDTH: u32 = 2048;
pub(crate) const HEADS: u32 = 6;
const MOST: usize = 4;

pub(crate) fn entries() -> [wgpu::BindGroupLayoutEntry; 2] {
    [
        wgpu::BindGroupLayoutEntry {
            binding: CELLS,
            visibility: wgpu::ShaderStages::FRAGMENT | wgpu::ShaderStages::COMPUTE,
            ty: wgpu::BindingType::Texture {
                sample_type: wgpu::TextureSampleType::Float { filterable: false },
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: false,
            },
            count: None,
        },
        crate::buffer_entry(
            HEADS,
            wgpu::ShaderStages::FRAGMENT | wgpu::ShaderStages::COMPUTE,
            wgpu::BufferBindingType::Uniform,
        ),
    ]
}

deep_gpu::paired! { probe_grids: "grid.wgsl", ProbeGrids;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub(crate) struct Heads {
    count: [u32; 4],
    heads: [Head; MOST],
}
}

deep_gpu::paired! { probe_grid_head: "grid.wgsl", ProbeGridHead;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Head {
    lo: [f32; 4],
    hi: [f32; 4],
    cells: [u32; 4],
}
}

pub struct Store {
    cells: wgpu::Texture,
    pub view: wgpu::TextureView,
    pub heads: wgpu::Buffer,
    held: Vec<String>,
    no_visibility: bool,
    kit: Option<Kit>,
    pub(crate) traced: Vec<(u32, String, u32, u32)>,
}

struct Kit {
    points: wgpu::BindGroupLayout,
    grid: wgpu::BindGroupLayout,
    pipeline: wgpu::ComputePipeline,
}

const POINTS: &str = "scene3d probe points";
const SOURCE: &str = concat!(include_str!("grid.wgsl"), include_str!("grid_points.wgsl"));

fn kit(d: &deep_gpu::counted::Wgpu) -> Kit {
    let storage = |binding, read_only| {
        crate::buffer_entry(
            binding,
            wgpu::ShaderStages::COMPUTE,
            wgpu::BufferBindingType::Storage { read_only },
        )
    };
    let points = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some(POINTS),
        entries: &[storage(0, true), storage(1, false)],
    });
    let grid = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some(POINTS),
        entries: &entries(),
    });
    let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some(POINTS),
        source: wgpu::ShaderSource::Wgsl(SOURCE.into()),
    });
    let layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some(POINTS),
        bind_group_layouts: &[Some(&points), Some(&grid)],
        immediate_size: 0,
    });
    let pipeline = d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some(POINTS),
        layout: Some(&layout),
        module: &module,
        entry_point: Some("probe_points"),
        compilation_options: Default::default(),
        cache: None,
    });
    Kit {
        points,
        grid,
        pipeline,
    }
}

fn cells_texture(d: &deep_gpu::counted::Wgpu, rows: u32) -> (wgpu::Texture, wgpu::TextureView) {
    let t = d.create_texture(&wgpu::TextureDescriptor {
        label: Some("scene3d probe grids"),
        size: wgpu::Extent3d {
            width: WIDTH,
            height: rows.max(1),
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        // wide-target: a cell's visibility distances reach bake.rs's OPEN, 1e4 m, where a half float steps
        // by 8 m, and its irradiance must match the CPU bake within 3% (#447)
        format: wgpu::TextureFormat::Rgba32Float,
        usage: wgpu::TextureUsages::TEXTURE_BINDING
            | wgpu::TextureUsages::COPY_SRC
            | wgpu::TextureUsages::COPY_DST,
        view_formats: &[],
    });
    let view = t.counted_view(&Default::default());
    (t, view)
}

fn merged<'a>(grids: &[(&'a Ready, f32)]) -> Vec<(&'a Ready, f32, Vec<f32>)> {
    let mut out: Vec<(&Ready, f32, Vec<f32>)> = Vec::new();
    for &(g, share) in grids {
        let same = |(h, _, _): &&mut (&Ready, f32, Vec<f32>)| {
            h.id == g.id && h.grid == g.grid && h.bias == g.bias && h.cells.len() == g.cells.len()
        };
        match out.iter_mut().find(same) {
            Some((_, total, cells)) if *total + share > 0.0 => {
                let k = share / (*total + share);
                for (c, v) in cells
                    .as_chunks_mut::<CELL>()
                    .0
                    .iter_mut()
                    .zip(g.cells.as_chunks::<CELL>().0)
                {
                    for i in 0..12 {
                        c[i] += k * (v[i] - c[i]);
                    }
                }
                *total += share;
            }
            _ => out.push((g, share, g.cells.clone())),
        }
    }
    out
}

impl Store {
    pub fn new(d: &deep_gpu::counted::Wgpu, no_visibility: bool) -> Store {
        let heads = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some("scene3d probe grid heads"),
            size: std::mem::size_of::<Heads>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let (cells, view) = cells_texture(d, 1);
        Store {
            cells,
            view,
            heads,
            held: Vec::new(),
            no_visibility,
            kit: None,
            traced: Vec::new(),
        }
    }

    pub(crate) fn forget(&mut self) {
        self.held.clear();
    }

    pub fn upload(&mut self, device: &Device, scene: &Scene) -> bool {
        let grids: Vec<(&Ready, f32)> = scene
            .grids
            .iter()
            .take(MOST)
            .map(|(g, w)| (g.as_ref(), *w))
            .collect();
        let mut held: Vec<String> = grids
            .iter()
            .map(|(g, w)| format!("{}:{}:{}", g.id, g.sha, w.to_bits()))
            .collect();
        if grids.iter().any(|(g, _)| g.sha.starts_with(TRACED)) {
            held.push(crate::hits::read_at_hits(scene).to_string());
        }
        self.traced.clear();
        if held == self.held {
            return false;
        }
        let merged = merged(&grids);
        for (slot, (g, _, _)) in merged.iter().enumerate() {
            let probe = scene.probes.iter().find(|p| p.id == g.id);
            let params = probe.and_then(|p| p.irradiance.as_ref());
            if let (true, Some(i)) = (g.sha.starts_with(TRACED), params) {
                self.traced
                    .push((slot as u32, g.id.clone(), i.rays, i.bounces));
            }
        }
        let mut u = Heads::zeroed();
        u.count = [merged.len() as u32, u32::from(self.no_visibility), 0, 0];
        let mut floats: Vec<f32> = Vec::new();
        for (slot, (g, share, cells)) in merged.iter().enumerate() {
            let lo = g.grid.lo.map(|v| v as f32);
            let hi = g.grid.hi.map(|v| v as f32);
            u.heads[slot] = Head {
                lo: [lo[0], lo[1], lo[2], *share],
                hi: [hi[0], hi[1], hi[2], g.bias as f32],
                cells: [
                    g.grid.cells[0],
                    g.grid.cells[1],
                    g.grid.cells[2],
                    (floats.len() / CELL) as u32,
                ],
            };
            floats.extend_from_slice(cells);
        }
        let row = 4 * WIDTH as usize;
        let rows = floats.len().div_ceil(row) as u32;
        floats.resize(rows as usize * row, 0.0);
        let remade = rows > self.cells.height();
        if remade {
            (self.cells, self.view) = cells_texture(&device.device, rows);
        }
        deep_gpu::alloc::outside(|| {
            if rows > 0 {
                device.queue.write_texture(
                    self.cells.as_image_copy(),
                    bytemuck::cast_slice(&floats),
                    wgpu::TexelCopyBufferLayout {
                        offset: 0,
                        bytes_per_row: Some(WIDTH * 16),
                        rows_per_image: Some(rows),
                    },
                    wgpu::Extent3d {
                        width: WIDTH,
                        height: rows,
                        depth_or_array_layers: 1,
                    },
                );
            }
            device
                .queue
                .write_buffer(&self.heads, 0, bytemuck::bytes_of(&u));
        });
        self.held = held;
        remade
    }

    pub(crate) fn cells(&self) -> &wgpu::Texture {
        &self.cells
    }

    pub fn irradiance(
        &mut self,
        device: &Device,
        at: &[([f64; 3], [f64; 3])],
    ) -> Option<Vec<[f64; 3]>> {
        if at.is_empty() {
            return Some(Vec::new());
        }
        let d = &device.device;
        let kit = self.kit.get_or_insert_with(|| kit(d));
        let input: Vec<f32> = at
            .iter()
            .flat_map(|(p, n)| [p[0], p[1], p[2], 0.0, n[0], n[1], n[2], 0.0])
            .map(|v| v as f32)
            .collect();
        let inputs = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some(POINTS),
            contents: bytemuck::cast_slice(&input),
            usage: wgpu::BufferUsages::STORAGE,
        });
        let bytes = (at.len() * 16) as u64;
        let out = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some(POINTS),
            size: bytes,
            usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
            mapped_at_creation: false,
        });
        let points = crate::bind_group(
            d,
            POINTS,
            &kit.points,
            [inputs.as_entire_binding(), out.as_entire_binding()],
        );
        let grid = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some(POINTS),
            layout: &kit.grid,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: CELLS,
                    resource: wgpu::BindingResource::TextureView(&self.view),
                },
                wgpu::BindGroupEntry {
                    binding: HEADS,
                    resource: self.heads.as_entire_binding(),
                },
            ],
        });
        let read = crate::read_back(device, POINTS, bytes, |encoder, staging| {
            {
                deep_gpu::counted::compute_pass();
                let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                    label: Some(POINTS),
                    timestamp_writes: None,
                });
                pass.uses(&kit.pipeline);
                pass.set_bind_group(0, &points, &[]);
                pass.set_bind_group(1, &grid, &[]);
                pass.dispatch_workgroups((at.len() as u32).div_ceil(64), 1, 1);
            }
            encoder.copy_buffer_to_buffer(&out, 0, staging, 0, bytes);
        })?;
        Some(
            bytemuck::cast_slice::<u8, f32>(&read)
                .as_chunks::<4>()
                .0
                .iter()
                .map(|v| [f64::from(v[0]), f64::from(v[1]), f64::from(v[2])])
                .collect(),
        )
    }
}
