use std::collections::BTreeMap;

use deep_canvas_scene3d::scene::{Scene, Shape, Solid};
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;
use deep_gpu::stamps::Stamps;

const SOURCE: &str = include_str!("skins.wgsl");
const WORKGROUP: u32 = 64;
pub const PASS: &str = "preskin";
pub const PALETTE_ROW_BYTES: u64 = 48;

deep_gpu::paired! { params: "skins.wgsl", Params;
#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct Params {
    counts: [u32; 4],
}
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Planted {
    pub per_pass: bool,
    pub previous_palette: bool,
    pub tangent_xyz_only: bool,
}

struct Skinner {
    item: String,
    params: wgpu::Buffer,
    palette: wgpu::Buffer,
    bones: u64,
    bind: wgpu::BindGroup,
    vertices: u32,
    held: Option<Vec<[[f32; 4]; 3]>>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Row {
    pub pass: String,
    pub item: String,
    pub vertices: u32,
}

#[derive(Default)]
pub struct Skins {
    pipeline: Option<(wgpu::ComputePipeline, wgpu::BindGroupLayout)>,
    skinners: BTreeMap<Shape, Skinner>,
    last: BTreeMap<Shape, Vec<[[f32; 4]; 3]>>,
    pub planted: Planted,
    pub timed: bool,
    pub rows: Vec<Row>,
    pub palette_bytes: u64,
    pub gpu_ms: f64,
}

impl Skins {
    pub fn remove(&mut self, shape: Shape) {
        self.skinners.remove(&shape);
        self.last.remove(&shape);
    }

    pub fn holds(&self, shape: &Shape) -> bool {
        self.skinners.contains_key(shape)
    }

    pub fn add(&mut self, device: &Device, s: &Solid, v: &[f32], drawn: &wgpu::Buffer) {
        let Some(skin) = &s.skin else { return };
        let d = &device.device;
        let (_, layout) = self.pipeline.get_or_insert_with(|| {
            let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: Some("scene3d preskin"),
                source: wgpu::ShaderSource::Wgsl(SOURCE.into()),
            });
            let pipeline = d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                label: Some("scene3d preskin"),
                layout: None,
                module: &module,
                entry_point: Some("preskin"),
                compilation_options: Default::default(),
                cache: None,
            });
            let layout = pipeline.get_bind_group_layout(0);
            (pipeline, layout)
        });
        let held = skin.influences();
        let joints: Vec<[u32; 4]> = held.joints.clone();
        let weights: Vec<[f32; 4]> = held
            .weights
            .iter()
            .map(|w| w.map(|x| x as f32))
            .collect();
        let storage = |label, contents: &[u8], usage| {
            d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some(label),
                contents,
                usage: wgpu::BufferUsages::STORAGE | usage,
            })
        };
        let bind_pose = storage(
            "scene3d preskin bind pose",
            bytemuck::cast_slice(v),
            wgpu::BufferUsages::empty(),
        );
        let joints = storage(
            "scene3d preskin joints",
            bytemuck::cast_slice(&joints),
            wgpu::BufferUsages::empty(),
        );
        let weights = storage(
            "scene3d preskin weights",
            bytemuck::cast_slice(&weights),
            wgpu::BufferUsages::empty(),
        );
        let bones = skin.palette.len().max(1) as u64;
        let palette = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some("scene3d preskin palette"),
            size: bones * PALETTE_ROW_BYTES,
            usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let params = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some("scene3d preskin params"),
            size: std::mem::size_of::<Params>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("scene3d preskin"),
            layout,
            entries: &[
                (0, &params),
                (1, &bind_pose),
                (2, &joints),
                (3, &weights),
                (4, &palette),
                (5, drawn),
            ]
            .map(|(binding, b)| wgpu::BindGroupEntry {
                binding,
                resource: b.as_entire_binding(),
            }),
        });
        self.skinners.insert(
            s.shape,
            Skinner {
                item: skin.item.clone(),
                params,
                palette,
                bones,
                bind,
                vertices: s.mesh.as_ref().map_or(0, |m| m.positions.len()) as u32,
                held: None,
            },
        );
    }

    pub fn preskin(&mut self, device: &Device, scene: &Scene) {
        self.rows.clear();
        self.palette_bytes = 0;
        self.gpu_ms = 0.0;
        let Some((pipeline, _)) = &self.pipeline else {
            return;
        };
        let mut skinning = Vec::new();
        for s in scene.layers.iter().flat_map(|l| &l.solids) {
            let (Some(skin), Some(skinner)) = (&s.skin, self.skinners.get_mut(&s.shape)) else {
                continue;
            };
            let rows: Vec<[[f32; 4]; 3]> = skin
                .palette
                .iter()
                .map(|m| m.map(|r| r.map(|x| x as f32)))
                .collect();
            let uploaded = match self.planted.previous_palette {
                true => self.last.insert(s.shape, rows.clone()).unwrap_or(rows),
                false => rows,
            };
            if skinner.held.as_ref() == Some(&uploaded) {
                continue;
            }
            let bytes: &[u8] = bytemuck::cast_slice(&uploaded);
            let p = Params {
                counts: [skinner.vertices, u32::from(self.planted.tangent_xyz_only), 0, 0],
            };
            deep_gpu::alloc::outside(|| {
                let q = &device.queue;
                q.write_buffer(&skinner.params, 0, bytemuck::bytes_of(&p));
                q.write_buffer(&skinner.palette, 0, &bytes[..bytes.len().min((skinner.bones * PALETTE_ROW_BYTES) as usize)]);
            });
            self.palette_bytes += bytes.len() as u64;
            self.rows.push(Row {
                pass: PASS.to_string(),
                item: skinner.item.clone(),
                vertices: skinner.vertices,
            });
            skinning.push((skinner.bind.clone(), skinner.vertices));
            skinner.held = Some(uploaded);
        }
        if skinning.is_empty() {
            return;
        }
        let period = device
            .timestamps
            .period_ns
            .filter(|_| self.timed && device.timestamps.query);
        let stamps = period.map(|_| Stamps::new(&device.device, PASS, 2));
        deep_gpu::alloc::outside(|| {
            let mut encoder =
                device
                    .device
                    .create_command_encoder(&wgpu::CommandEncoderDescriptor {
                        label: Some("scene3d preskin"),
                    });
            {
                deep_gpu::counted::compute_pass();
                let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                    label: Some("scene3d preskin"),
                    timestamp_writes: stamps.as_ref().map(|s| wgpu::ComputePassTimestampWrites {
                        query_set: &s.set,
                        beginning_of_pass_write_index: Some(0),
                        end_of_pass_write_index: Some(1),
                    }),
                });
                pass.uses(pipeline);
                for (bind, vertices) in skinning {
                    pass.set_bind_group(0, &bind, &[]);
                    pass.dispatch_workgroups(vertices.div_ceil(WORKGROUP).max(1), 1, 1);
                }
            }
            device.queue.submit([encoder.finish()]);
        });
        if let (Some(stamps), Some(ns)) = (stamps, period) {
            let spans = stamps.spans(&device.device, &device.queue, 1, PASS);
            if let Some(Some([begin, end])) = spans.as_ref().and_then(|s| s.first().copied()) {
                self.gpu_ms = (end - begin) as f64 * f64::from(ns) / 1e6;
            }
        }
    }
}
