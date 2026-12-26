use std::collections::BTreeMap;

use deep_canvas_scene3d::scene::{Camera, Shape, Solid};
use deep_canvas_scene3d::strands::Strands;
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;

use super::{Drawn, Row, Skinner};

const SOURCE: &str = include_str!("strands.wgsl");
const WORKGROUP: u32 = 64;
pub const PASS: &str = "strands";
pub const MARK: &str = "scene3d.strands";
pub const PLANTED: [&str; 5] = [
    "strands_skin_roots_in_vertex_stage",
    "strands_previous_pose",
    "strands_drawn_16_times",
    "strand_roots_previous_time",
    "strands_previous_preskin",
];
const LEAST_PX: f32 = 0.75;
pub const MOST_TRACED: usize = 8192;

deep_gpu::paired! { strand_params: "skins/strands.wgsl", Params;
#[repr(C)]
#[derive(Clone, Copy, PartialEq, bytemuck::Pod, bytemuck::Zeroable)]
struct Params {
    counts: [u32; 4],
    eye: [f32; 4],
    forward: [f32; 4],
    px: [f32; 4],
}
}

deep_gpu::paired! { strand_roots: "skins/strands.wgsl", Root;
#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct Root {
    tri: [u32; 4],
    bary: [f32; 4],
}
}

struct Ribbons {
    params: wgpu::Buffer,
    roots: wgpu::Buffer,
    points: wgpu::Buffer,
    mesh: crate::mesh::Mesh,
    count: u32,
    for_each: usize,
    bind: Option<(wgpu::Buffer, bool, wgpu::BindGroup)>,
    held: Option<(Params, u64)>,
}

struct Groom {
    scalp: Shape,
    strands: u32,
    drawn: Ribbons,
    traced: Option<Ribbons>,
}

#[derive(Default)]
pub struct Grooms {
    pipelines: Option<[wgpu::ComputePipeline; 2]>,
    grooms: BTreeMap<Shape, Groom>,
    pub planted: bool,
    pub traces: bool,
    pub drawn_times: u32,
    pub stamp: Option<super::Stamp>,
    pub rows: Vec<Row>,
    pub posed: u32,
}

pub fn deformed(s: &Solid) -> bool {
    s.skin.is_some() || s.strands.is_some()
}

impl Ribbons {
    fn new(device: &Device, st: &Strands, for_each: usize, times: u32) -> Ribbons {
        let d = &device.device;
        let b = &st.bound;
        let rays = crate::rays::input_usage(device);
        let kept = || (0..b.count()).step_by(for_each);
        let (mut indices, mut roots) = (Vec::new(), Vec::with_capacity(kept().count()));
        let mut points: Vec<[f32; 4]> = Vec::new();
        for (k, strand) in kept().enumerate() {
            let [from, to] = [b.offsets[strand], b.offsets[strand + 1]].map(|o| o as usize);
            let (first, own) = (points.len() as u32, (to - from) as u32);
            for i in first..first + own.saturating_sub(1) {
                let v = 2 * i;
                indices.extend([v, v + 1, v + 2, v + 1, v + 3, v + 2]);
            }
            let [t0, t1, t2] = b.tris[strand];
            let w = b.bary[strand].map(|x| x as f32);
            roots.push(Root {
                tri: [t0, t1, t2, first],
                bary: [w[0], w[1], w[2], own as f32],
            });
            for p in &b.local[from..to] {
                points.push([p[0] as f32, p[1] as f32, p[2] as f32, k as f32]);
            }
        }
        let once = indices.len();
        for _ in 1..times {
            indices.extend_from_within(..once);
        }
        let count = points.len() as u32;
        let vertices = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some("scene3d strand ribbons"),
            size: (u64::from(count) * 2 * crate::mesh::FLOATS as u64 * 4).max(4),
            usage: wgpu::BufferUsages::VERTEX
                | wgpu::BufferUsages::STORAGE
                | wgpu::BufferUsages::COPY_SRC
                | rays,
            mapped_at_creation: false,
        });
        let made = |label, contents: &[u8], usage| {
            d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some(label),
                contents,
                usage,
            })
        };
        let storage = wgpu::BufferUsages::STORAGE;
        Ribbons {
            params: d.create_buffer(&wgpu::BufferDescriptor {
                label: Some("scene3d strand params"),
                size: std::mem::size_of::<Params>() as u64,
                usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            }),
            roots: made(
                "scene3d strand roots",
                bytemuck::cast_slice(&roots),
                storage,
            ),
            points: made(
                "scene3d strand points",
                bytemuck::cast_slice(&points),
                storage,
            ),
            mesh: crate::mesh::Mesh {
                vertices,
                indices: made(
                    "scene3d strand ribbon indices",
                    bytemuck::cast_slice(&indices),
                    wgpu::BufferUsages::INDEX | rays,
                ),
                count: indices.len() as u32,
                chunk: None,
                cycle: None,
            },
            count,
            for_each,
            bind: None,
            held: None,
        }
    }

    fn bound(
        &mut self,
        d: &deep_gpu::counted::Wgpu,
        pipeline: &wgpu::ComputePipeline,
        scalp: &wgpu::Buffer,
        skinner: Option<&Skinner>,
    ) -> bool {
        let stale = (self.bind.as_ref())
            .is_none_or(|(buffer, twin, _)| buffer != scalp || *twin != skinner.is_some());
        if stale {
            let mut entries = vec![
                (0, &self.params),
                (1, &self.roots),
                (2, &self.points),
                (3, &self.mesh.vertices),
            ];
            match skinner {
                Some(k) => entries.extend([
                    (5, &k.bind_pose),
                    (6, &k.joints),
                    (7, &k.weights),
                    (8, &k.palette),
                ]),
                None => entries.push((4, scalp)),
            }
            let entries: Vec<_> = (entries.iter())
                .map(|(binding, b)| wgpu::BindGroupEntry {
                    binding: *binding,
                    resource: b.as_entire_binding(),
                })
                .collect();
            let bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("scene3d strands"),
                layout: &pipeline.get_bind_group_layout(0),
                entries: &entries,
            });
            self.bind = Some((scalp.clone(), skinner.is_some(), bind));
        }
        stale
    }
}

impl Grooms {
    pub fn remove(&mut self, shape: Shape) {
        self.grooms.remove(&shape);
    }

    pub fn holds(&self, shape: &Shape) -> bool {
        self.grooms.contains_key(shape)
    }

    pub fn traced(&self, shape: &Shape) -> Option<&crate::mesh::Mesh> {
        Some(&self.grooms.get(shape)?.traced.as_ref()?.mesh)
    }

    pub fn upload(&mut self, device: &Device, s: &Solid, st: &Strands) -> crate::mesh::Mesh {
        let drawn = Ribbons::new(device, st, 1, self.drawn_times.max(1));
        let mesh = drawn.mesh.clone();
        self.grooms.insert(
            s.shape,
            Groom {
                scalp: st.scalp,
                strands: st.bound.count() as u32,
                drawn,
                traced: None,
            },
        );
        mesh
    }

    pub(super) fn pose(
        &mut self,
        device: &Device,
        layers: &[Drawn],
        meshes: &deep_canvas::gauge::Kept<Shape, crate::mesh::Mesh>,
        skinners: &BTreeMap<Shape, Skinner>,
    ) {
        self.rows.clear();
        self.posed = 0;
        let given = self.stamp.take();
        let d = &device.device;
        let pipelines = self.pipelines.get_or_insert_with(|| {
            let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: Some("scene3d strands"),
                source: wgpu::ShaderSource::Wgsl(SOURCE.into()),
            });
            ["pose_strands", "pose_strands_skinning_roots"].map(|entry| {
                d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                    label: Some("scene3d strands"),
                    layout: None,
                    module: &module,
                    entry_point: Some(entry),
                    compilation_options: Default::default(),
                    cache: None,
                })
            })
        });
        let mut work = Vec::new();
        let solids = layers
            .iter()
            .flat_map(|(c, l)| l.solids.iter().map(move |s| (*c, s)));
        for (camera, s) in solids {
            let (Some(st), Some(g)) = (&s.strands, self.grooms.get_mut(&s.shape)) else {
                continue;
            };
            let Some(scalp) = meshes.peek(&g.scalp) else {
                continue;
            };
            let skinner = skinners.get(&g.scalp).filter(|_| self.planted);
            let strands = st.bound.count();
            if self.traces && g.traced.is_none() && strands > MOST_TRACED {
                let for_each = strands.div_ceil(MOST_TRACED);
                g.traced = Some(deep_gpu::alloc::outside(|| {
                    Ribbons::new(device, st, for_each, 1)
                }));
            } else if !self.traces {
                g.traced = None;
            }
            if let Some(k) = skinner {
                self.rows.push(Row {
                    pass: PASS.to_string(),
                    item: k.item.clone(),
                    vertices: 3 * g.strands,
                });
            }
            let pipeline = &pipelines[usize::from(skinner.is_some())];
            let traced = g.traced.as_mut();
            for (r, drawn) in
                std::iter::once((&mut g.drawn, true)).chain(traced.map(|r| (r, false)))
            {
                let stale = r.bound(d, pipeline, &scalp.vertices, skinner);
                let p = params(camera, s, st, r);
                if !stale && r.held == Some((p, st.moved)) {
                    continue;
                }
                r.held = Some((p, st.moved));
                deep_gpu::alloc::outside(|| {
                    device
                        .queue
                        .write_buffer(&r.params, 0, bytemuck::bytes_of(&p));
                });
                let bind = r.bind.as_ref().map(|(_, _, b)| b.clone());
                work.push((usize::from(skinner.is_some()), bind, r.count));
                if drawn {
                    self.posed += r.count;
                }
            }
        }
        if work.is_empty() {
            empty_pass(device, MARK, &given);
            return;
        }
        deep_gpu::alloc::outside(|| {
            let mut encoder = d.create_command_encoder(&wgpu::CommandEncoderDescriptor {
                label: Some("scene3d strands"),
            });
            {
                deep_gpu::counted::compute_pass();
                let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                    label: Some(MARK),
                    timestamp_writes: super::stamped(&given),
                });
                for (twin, bind, count) in work {
                    pass.uses(&pipelines[twin]);
                    pass.set_bind_group(0, bind.as_ref(), &[]);
                    pass.dispatch_workgroups(count.div_ceil(WORKGROUP).max(1), 1, 1);
                }
            }
            device.queue.submit([encoder.finish()]);
        });
    }
}

pub(super) fn empty_pass(device: &Device, label: &'static str, given: &Option<super::Stamp>) {
    if given.is_none() {
        return;
    }
    deep_gpu::alloc::outside(|| {
        let d = &device.device;
        let mut encoder =
            d.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some(label) });
        deep_gpu::counted::compute_pass();
        drop(encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
            label: Some(label),
            timestamp_writes: super::stamped(given),
        }));
        device.queue.submit([encoder.finish()]);
    });
}

fn params(camera: &Camera, s: &Solid, st: &Strands, ribbons: &Ribbons) -> Params {
    let wider = ribbons.for_each as f32;
    let inv = deep_canvas_scene3d::cut::inverse(&s.model);
    let m = &s.model;
    let det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
        - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
        + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    let scale = det.abs().cbrt().max(1e-12);
    let at = |p: [f64; 3], w: f64| {
        [0, 1, 2].map(|r| inv[r][0] * p[0] + inv[r][1] * p[1] + inv[r][2] * p[2] + inv[r][3] * w)
    };
    let eye = at(camera.eye, 1.0);
    let f = at(camera.forward, 0.0);
    let len = (f[0] * f[0] + f[1] * f[1] + f[2] * f[2]).sqrt().max(1e-12);
    let focal = match camera.perspective {
        true => camera.scale,
        false => camera.scale * scale,
    };
    Params {
        counts: [ribbons.count, 0, 0, 0],
        eye: [
            eye[0] as f32,
            eye[1] as f32,
            eye[2] as f32,
            f32::from(u8::from(camera.perspective)),
        ],
        forward: [
            (f[0] / len) as f32,
            (f[1] / len) as f32,
            (f[2] / len) as f32,
            (st.asked.width / scale) as f32 * wider,
        ],
        px: [focal as f32, LEAST_PX * wider, 0.0, 0.0],
    }
}
