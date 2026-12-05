use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::bake::{CELL, Ready};
use deep_canvas_scene3d::scene::Scene;
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;

pub(crate) const CELLS: u32 = 25;
pub(crate) const HEADS: u32 = 26;
const MOST: usize = 4;

pub(crate) fn entries() -> [wgpu::BindGroupLayoutEntry; 2] {
    [
        crate::buffer_entry(
            CELLS,
            wgpu::ShaderStages::FRAGMENT | wgpu::ShaderStages::COMPUTE,
            wgpu::BufferBindingType::Storage { read_only: true },
        ),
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
    pub cells: wgpu::Buffer,
    pub heads: wgpu::Buffer,
    held: Vec<String>,
    no_visibility: bool,
    kit: Option<Kit>,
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

fn cells_buffer(d: &deep_gpu::counted::Wgpu, floats: usize) -> wgpu::Buffer {
    d.create_buffer(&wgpu::BufferDescriptor {
        label: Some("scene3d probe grids"),
        size: (floats.max(4) * 4) as u64,
        usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    })
}

impl Store {
    pub fn new(d: &deep_gpu::counted::Wgpu, no_visibility: bool) -> Store {
        let heads = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some("scene3d probe grid heads"),
            size: std::mem::size_of::<Heads>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        Store {
            cells: cells_buffer(d, 0),
            heads,
            held: Vec::new(),
            no_visibility,
            kit: None,
        }
    }

    pub fn upload(&mut self, device: &Device, scene: &Scene) -> bool {
        let grids: Vec<&Ready> = scene.grids.iter().take(MOST).map(|g| g.as_ref()).collect();
        let held: Vec<String> = grids
            .iter()
            .map(|g| format!("{}:{}", g.id, g.sha))
            .collect();
        if held == self.held {
            return false;
        }
        let mut u = Heads::zeroed();
        u.count = [grids.len() as u32, u32::from(self.no_visibility), 0, 0];
        let mut floats: Vec<f32> = Vec::new();
        for (slot, g) in grids.iter().enumerate() {
            let lo = g.grid.lo.map(|v| v as f32);
            let hi = g.grid.hi.map(|v| v as f32);
            u.heads[slot] = Head {
                lo: [lo[0], lo[1], lo[2], 0.0],
                hi: [hi[0], hi[1], hi[2], g.bias as f32],
                cells: [
                    g.grid.cells[0],
                    g.grid.cells[1],
                    g.grid.cells[2],
                    (floats.len() / CELL) as u32,
                ],
            };
            floats.extend_from_slice(&g.cells);
        }
        let remade = (floats.len() * 4) as u64 > self.cells.size();
        if remade {
            self.cells = cells_buffer(&device.device, floats.len());
        }
        deep_gpu::alloc::outside(|| {
            if !floats.is_empty() {
                device
                    .queue
                    .write_buffer(&self.cells, 0, bytemuck::cast_slice(&floats));
            }
            device
                .queue
                .write_buffer(&self.heads, 0, bytemuck::bytes_of(&u));
        });
        self.held = held;
        remade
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
                    resource: self.cells.as_entire_binding(),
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
                .chunks_exact(4)
                .map(|v| [f64::from(v[0]), f64::from(v[1]), f64::from(v[2])])
                .collect(),
        )
    }
}
