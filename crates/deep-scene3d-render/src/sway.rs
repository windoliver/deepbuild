//! Modifier: sway on the GPU (#2016). A swaying solid's mesh keeps its rest vertices and its
//! weights on the device, and its per-instance params (its place, the wind, amount, hz, phase,
//! the document's seed and t) go to a small buffer of its own at every frame; one compute pass
//! then writes the vertices every other pass draws from (sway.wgsl). The mesh is never built
//! again as t moves, and nothing is read from an earlier frame, so seeking equals playing.

use std::collections::BTreeMap;

use deep_canvas_scene3d::geom::Mesh;
use deep_canvas_scene3d::scene::{Layer3, Shape};
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;

const SOURCE: &str = include_str!("sway.wgsl");
/// Vertices a workgroup moves.
const WORKGROUP: u32 = 64;

deep_gpu::paired! { params: "sway.wgsl", Params;
#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct Params {
    rows: [[f32; 4]; 3],
    inverse: [[f32; 4]; 3],
    wind: [f32; 4],
    sway: [f32; 4],
    time: [f32; 4],
    counts: [u32; 4],
}
}

/// One swaying solid's buffers: its params, and the gust the pass last used.
struct Mover {
    params: wgpu::Buffer,
    /// The params its buffer holds.
    moved: Option<Params>,
    reading: wgpu::Buffer,
    bind: wgpu::BindGroup,
    vertices: u32,
}

#[derive(Default)]
pub struct Sways {
    pipeline: Option<(wgpu::ComputePipeline, wgpu::BindGroupLayout)>,
    movers: BTreeMap<Shape, Mover>,
    /// Whether the pass has run, for #2657's planted `sway_first_frame_only`.
    ran: bool,
}

impl Sways {
    /// #1431: lets go of `shape`'s sway once its mesh is freed.
    pub fn remove(&mut self, shape: Shape) {
        self.movers.remove(&shape);
    }

    /// The swaying mesh `m` of `shape`, whose rest vertices `v` the pass reads and whose drawn
    /// vertices it writes into `drawn`.
    pub fn add(
        &mut self,
        device: &Device,
        shape: Shape,
        m: &Mesh,
        v: &[f32],
        drawn: &wgpu::Buffer,
    ) {
        let d = &device.device;
        let (_, layout) = self.pipeline.get_or_insert_with(|| {
            let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: Some("scene3d sway"),
                source: wgpu::ShaderSource::Wgsl(SOURCE.into()),
            });
            let pipeline = d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                label: Some("scene3d sway"),
                layout: None,
                module: &module,
                entry_point: Some("sway"),
                compilation_options: Default::default(),
                cache: None,
            });
            let layout = pipeline.get_bind_group_layout(0);
            (pipeline, layout)
        });
        let weights: Vec<f32> = m
            .sway
            .as_ref()
            .map(|s| s.weights.iter().map(|w| *w as f32).collect())
            .unwrap_or_default();
        let storage = |label, contents: &[u8], usage| {
            d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some(label),
                contents,
                usage: wgpu::BufferUsages::STORAGE | usage,
            })
        };
        let rest = storage(
            "scene3d sway rest",
            bytemuck::cast_slice(v),
            wgpu::BufferUsages::empty(),
        );
        let weights = storage(
            "scene3d sway weights",
            bytemuck::cast_slice(&weights),
            wgpu::BufferUsages::empty(),
        );
        let reading = storage(
            "scene3d sway reading",
            &[0; 4],
            wgpu::BufferUsages::COPY_SRC,
        );
        let params = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some("scene3d sway params"),
            size: std::mem::size_of::<Params>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("scene3d sway"),
            layout,
            entries: &[
                (0, &params),
                (1, &rest),
                (2, &weights),
                (3, drawn),
                (4, &reading),
            ]
            .map(|(binding, b)| wgpu::BindGroupEntry {
                binding,
                resource: b.as_entire_binding(),
            }),
        });
        let vertices = m.positions.len() as u32;
        self.movers.insert(
            shape,
            Mover {
                params,
                moved: None,
                reading,
                bind,
                vertices,
            },
        );
    }

    /// The gust the pass last used for `shape`'s solid, read back.
    pub fn gust(&self, device: &Device, shape: Shape) -> Option<f32> {
        let mover = self.movers.get(&shape)?;
        let bytes = crate::read_back(device, "scene3d sway reading", 4, |e, staging| {
            e.copy_buffer_to_buffer(&mover.reading, 0, staging, 0, 4)
        })?;
        Some(f32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]))
    }

    /// Writes every swaying solid's vertices at this frame's t, in one submission. A solid whose
    /// params hold uploads none again and keeps the vertices its pass last wrote, so a frame in
    /// which every one holds records no pass and submits nothing (#2657).
    pub fn move_all<'a>(
        &mut self,
        device: &Device,
        layers: impl Iterator<Item = &'a Layer3>,
        first_frame_only: bool,
    ) {
        let Some((pipeline, _)) = &self.pipeline else {
            return;
        };
        if first_frame_only && self.ran {
            return;
        }
        let mut moving = Vec::new();
        for s in layers.flat_map(|l| &l.solids) {
            let (Some(at), Some(sway), Some(mover)) = (
                s.sway,
                s.mesh.as_ref().and_then(|m| m.sway.as_ref()),
                self.movers.get_mut(&s.shape),
            ) else {
                continue;
            };
            let rows = s.model.map(|r| r.map(|x| x as f32));
            let (cos, sin) = (
                sway.direction.to_radians().cos(),
                sway.direction.to_radians().sin(),
            );
            let p = Params {
                rows,
                inverse: inverse(&s.model),
                wind: [cos as f32, sway.speed as f32, sin as f32, sway.scale as f32],
                sway: [
                    sway.amount as f32,
                    sway.hz as f32,
                    sway.phase as f32,
                    sway.strength as f32,
                ],
                time: [at.t as f32, 0.0, 0.0, 0.0],
                counts: [mover.vertices, at.seed as u32, (at.seed >> 32) as u32, 0],
            };
            let held = mover.moved.as_ref();
            if held.is_some_and(|m| bytemuck::bytes_of(m) == bytemuck::bytes_of(&p)) {
                continue;
            }
            mover.moved = Some(p);
            deep_gpu::alloc::outside(|| {
                device
                    .queue
                    .write_buffer(&mover.params, 0, bytemuck::bytes_of(&p))
            });
            moving.push((mover.bind.clone(), mover.vertices));
        }
        if moving.is_empty() {
            return;
        }
        self.ran = true;
        deep_gpu::alloc::outside(|| {
            let mut encoder =
                device
                    .device
                    .create_command_encoder(&wgpu::CommandEncoderDescriptor {
                        label: Some("scene3d sway"),
                    });
            {
                deep_gpu::counted::compute_pass();
                let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                    label: Some("scene3d sway"),
                    timestamp_writes: None,
                });
                pass.uses(pipeline);
                for (bind, vertices) in moving {
                    pass.set_bind_group(0, &bind, &[]);
                    pass.dispatch_workgroups(vertices.div_ceil(WORKGROUP).max(1), 1, 1);
                }
            }
            device.queue.submit([encoder.finish()]);
        });
    }
}

/// The inverse of a model's linear part, rows (zeros where it has none).
fn inverse(m: &[[f64; 4]; 3]) -> [[f32; 4]; 3] {
    let a = |r: usize, c: usize| m[r][c];
    let cof = |r: usize, c: usize| {
        let (r0, r1) = ((r + 1) % 3, (r + 2) % 3);
        let (c0, c1) = ((c + 1) % 3, (c + 2) % 3);
        a(r0, c0) * a(r1, c1) - a(r0, c1) * a(r1, c0)
    };
    let det = a(0, 0) * cof(0, 0) + a(0, 1) * cof(0, 1) + a(0, 2) * cof(0, 2);
    let mut out = [[0.0f32; 4]; 3];
    if det.abs() > 1e-300 {
        for (r, row) in out.iter_mut().enumerate() {
            for (c, x) in row.iter_mut().take(3).enumerate() {
                // The inverse is the adjugate (the cofactors transposed) over the determinant.
                *x = (cof(c, r) / det) as f32;
            }
        }
    }
    out
}

impl crate::Renderer {
    pub fn read_sway(
        &self,
        device: &Device,
        solid: &deep_canvas_scene3d::scene::Solid,
    ) -> Option<(Option<f32>, Vec<[f64; 3]>)> {
        let mesh = self.meshes.peek(&solid.shape)?;
        let size = mesh.vertices.size();
        let bytes = crate::read_back(device, "scene3d drawn vertices", size, |e, staging| {
            e.copy_buffer_to_buffer(&mesh.vertices, 0, staging, 0, size)
        })?;
        let m = &solid.model;
        let positions = bytemuck::cast_slice::<u8, f32>(&bytes)
            .as_chunks::<{ crate::mesh::FLOATS }>()
            .0
            .iter()
            .map(|v| {
                let p = [v[0], v[1], v[2]].map(f64::from);
                [0, 1, 2].map(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3])
            })
            .collect();
        let gust = solid
            .sway
            .and_then(|_| self.sways.gust(device, solid.shape));
        Some((gust, positions))
    }
}

#[cfg(test)]
mod tests {
    use crate::tests::{orbiting_camera, stamped};
    use crate::{Planted, Renderer};
    use deep_canvas_scene3d::frames::Frames;
    use deep_canvas_scene3d::look::Look3;
    use deep_canvas_scene3d::scene::Labels;
    use deep_gpu::device::{Backend, Gpu};
    use serde_json::json;

    /// A swaying tree and a subsurface slab under a still camera.
    fn doc() -> serde_json::Value {
        stamped(
            &[
                ("cam", orbiting_camera().0),
                (
                    "needles",
                    json!({"kind": "material@1", "params": {"base_color": [0.1, 0.4, 0.2, 1], "roughness": 0.8}}),
                ),
                (
                    "wax",
                    json!({"kind": "material@1", "params": {"base_color": [0.8, 0.7, 0.6, 1], "subsurface": {"weight": 1}}}),
                ),
                (
                    "tree",
                    json!({"kind": "lathe@1", "params": {"outline": [[0.15, 0, false], [0.15, 1, false], [1, 1, false], [0, 3, false]], "segments": 8}, "material": "needles", "modifiers": [{"kind": "mod.sway@1", "params": {"amount": 0.3, "wind": {"direction": 0, "speed": 5, "gust": {"scale": 20}}, "seed": 7}}], "at": {"pos": [0, 0, 0]}}),
                ),
                (
                    "slab",
                    json!({"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "at": {"pos": [3, 0.5, 0]}, "material": "wax"}),
                ),
            ],
            json!({}),
        )
    }

    fn look() -> Look3 {
        Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap()
    }

    /// Canvas primitives, Frame budget: a still view draws nothing. A frame whose scene holds,
    /// a swaying tree and a subsurface slab in it, writes nothing to the queue; a later t
    /// writes the tree's params again.
    #[test]
    fn a_frame_whose_scene_holds_writes_nothing_for_a_swaying_and_a_subsurface_part() {
        let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
        let device = gpu.device();
        let (doc, look) = (doc(), look());
        let mut labels = Labels::new();
        let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
        let mut renderer = Renderer::new(&device, Planted::default());
        let mut writes = |t: i64| {
            frames
                .at(t, [128, 96], &Default::default(), &mut labels)
                .unwrap();
            let before = device.device.counts().read();
            renderer.prepare(&device, frames.scene(), &look);
            device.device.counts().read().since(before).writes
        };
        let first = writes(0);
        assert!(first > 0, "the first frame writes its uniforms");
        assert_eq!(writes(0), 0, "the same frame again");
        assert!(writes(211_680_000) > 0, "the tree 0.3 s on");
        let raised = device.take_raised();
        assert!(raised.is_empty(), "the device raised: {raised:?}");
    }
}
