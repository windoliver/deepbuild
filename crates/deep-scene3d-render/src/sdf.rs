use std::collections::BTreeMap;
use std::sync::Arc;

use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::scene::{Scene, Shape};
use deep_canvas_scene3d::sdf::{self as baked, Field};
use deep_gpu::device::Device;

use crate::module::{compute_pipeline, dispatched, written};
use crate::Renderer;

pub const PASS: &str = "scene3d.sdf_fallback";
const CONES: u32 = 64;
const STEPS: u32 = 48;

deep_gpu::paired! { sdf_uniform: "sdf.wgsl", Sdf;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Uniform {
    inv: [[f32; 4]; 4],
    size: [f32; 4],
    counts: [u32; 4],
}
}

deep_gpu::paired! { sdf_placed: "sdf.wgsl", Placed;
#[repr(C)]
#[derive(Clone, Copy, Default, Pod, Zeroable)]
struct Placed {
    row0: [f32; 4],
    row1: [f32; 4],
    row2: [f32; 4],
    lo: [f32; 4],
    hi: [f32; 4],
    at: [u32; 4],
}
}

type Meshed = Option<(String, [f64; 3], [f64; 3], Vec<f32>)>;

#[derive(Default)]
pub struct Sdf {
    pub(crate) on: bool,
    meshed: BTreeMap<(Shape, [u64; 3]), Meshed>,
    baked: BTreeMap<String, Option<Arc<Field>>>,
    rows: Vec<Placed>,
    fields: Vec<(String, Arc<Field>)>,
    lift: f32,
    reach: f32,
    built: Option<(wgpu::ComputePipeline, wgpu::BindGroupLayout)>,
    uploaded: Option<(Vec<String>, wgpu::Buffer)>,
    placed: Option<(usize, wgpu::Buffer)>,
    uniform: Option<wgpu::Buffer>,
    rows_written: Vec<u8>,
    uniform_written: Vec<u8>,
    bound: Option<Bound>,
    pub(crate) frame: Option<Frame>,
}

type Bound = ([wgpu::TextureView; 4], [wgpu::Buffer; 3]);

#[derive(Clone)]
pub struct Frame {
    pipeline: wgpu::ComputePipeline,
    group: wgpu::BindGroup,
    size: wgpu::Extent3d,
}

impl Frame {
    pub(crate) fn record(&self, clock: &mut dyn crate::Clock, encoder: &mut wgpu::CommandEncoder) {
        clock.timed(PASS, encoder, &mut |encoder, timestamps| {
            dispatched(
                encoder,
                PASS,
                (&self.pipeline, self.size),
                &[Some(&self.group)],
                timestamps,
            );
        });
    }
}

fn corners(lo: [f64; 3], hi: [f64; 3]) -> impl Iterator<Item = [f64; 3]> {
    (0..8).map(move |k| std::array::from_fn(|a| if (k >> a) & 1 == 1 { hi[a] } else { lo[a] }))
}

impl Sdf {
    fn plan(&mut self, scene: &Scene) {
        let r = &scene.shadowing.rays;
        self.rows.clear();
        self.fields.clear();
        let (mut lo, mut hi) = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]);
        let mut widest: f64 = 0.0;
        for s in scene.traced_solids().filter(|s| baked::holds_still(s)) {
            let Some((size, turn, at)) = baked::rigid(s) else {
                continue;
            };
            let key = (s.shape, size.map(f64::to_bits));
            let meshed = self
                .meshed
                .entry(key)
                .or_insert_with(|| baked::place(s).map(|p| (p.mesh, p.lo, p.hi, p.positions)));
            let Some((mesh, mesh_lo, mesh_hi, positions)) = meshed.as_ref() else {
                continue;
            };
            let (mesh, mesh_lo, mesh_hi) = (mesh.clone(), *mesh_lo, *mesh_hi);
            let given = scene.fields.get(&mesh).cloned();
            let Some(field) = given.or_else(|| {
                (self.baked.entry(mesh.clone()))
                    .or_insert_with(|| baked::bake(positions, baked::RESOLUTION).map(Arc::new))
                    .clone()
            }) else {
                continue;
            };
            let offset = match self.fields.iter().position(|(m, _)| *m == mesh) {
                Some(k) => self.fields[..k].iter().map(|(_, f)| f.values.len()).sum(),
                None => {
                    let at: usize = self.fields.iter().map(|(_, f)| f.values.len()).sum();
                    self.fields.push((mesh, field.clone()));
                    at
                }
            };
            let (flo, fhi) = baked::bounds(mesh_lo, mesh_hi, field.n);
            let row = |k: usize| {
                let t = turn[k];
                let w = -(t[0] * at[0] + t[1] * at[1] + t[2] * at[2]);
                [t[0] as f32, t[1] as f32, t[2] as f32, w as f32]
            };
            for c in corners(flo, fhi) {
                let p: [f64; 3] = std::array::from_fn(|a| {
                    at[a] + turn[0][a] * c[0] + turn[1][a] * c[1] + turn[2][a] * c[2]
                });
                for a in 0..3 {
                    lo[a] = lo[a].min(p[a]);
                    hi[a] = hi[a].max(p[a]);
                }
            }
            widest = (0..3).fold(widest, |w, a| w.max((fhi[a] - flo[a]) / f64::from(field.n)));
            self.rows.push(Placed {
                row0: row(0),
                row1: row(1),
                row2: row(2),
                lo: [flo[0] as f32, flo[1] as f32, flo[2] as f32, 0.0],
                hi: [fhi[0] as f32, fhi[1] as f32, fhi[2] as f32, 0.0],
                at: [offset as u32, field.n, 0, 0],
            });
        }
        let across = (0..3).map(|a| (hi[a] - lo[a]).powi(2)).sum::<f64>().sqrt();
        self.reach = if r.gi { across } else { r.ao_length } as f32;
        self.lift = (0.5 * widest) as f32;
    }

    fn upload(&mut self, device: &Device) {
        let d = &device.device;
        let keys: Vec<String> = self.fields.iter().map(|(m, _)| m.clone()).collect();
        if self.uploaded.as_ref().is_none_or(|(k, _)| *k != keys) {
            let values: Vec<f32> = (self.fields.iter())
                .flat_map(|(_, f)| f.values.iter().copied())
                .collect();
            let buffer = deep_gpu::alloc::outside(|| {
                d.create_buffer(&wgpu::BufferDescriptor {
                    label: Some("scene3d sdf fields"),
                    size: (values.len() * 4) as u64,
                    usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                })
            });
            deep_gpu::alloc::outside(|| {
                device
                    .queue
                    .write_buffer(&buffer, 0, bytemuck::cast_slice(&values))
            });
            self.uploaded = Some((keys, buffer));
        }
        if self
            .placed
            .as_ref()
            .is_none_or(|(n, _)| *n < self.rows.len())
        {
            let rows = self.rows.len().next_power_of_two();
            self.rows_written.clear();
            self.placed = Some((
                rows,
                deep_gpu::alloc::outside(|| {
                    d.create_buffer(&wgpu::BufferDescriptor {
                        label: Some("scene3d sdf placed"),
                        size: (rows * std::mem::size_of::<Placed>()) as u64,
                        usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
                        mapped_at_creation: false,
                    })
                }),
            ));
        }
        let rows: &[u8] = bytemuck::cast_slice(&self.rows);
        if let Some((_, b)) = self.placed.as_ref().filter(|_| self.rows_written != rows) {
            deep_gpu::alloc::outside(|| device.queue.write_buffer(b, 0, rows));
            self.rows_written = rows.to_vec();
        }
    }
}

impl Renderer {
    pub(crate) fn plan_sdf(&mut self, device: &Device, scene: &Scene) -> bool {
        let r = &scene.shadowing.rays;
        let asked =
            !crate::rays::supported(device) && !self.volumes_off && r.asked() && (r.ao || r.gi);
        if asked {
            self.sdf.plan(scene);
        }
        self.sdf.on = asked && !self.sdf.rows.is_empty();
        self.rays.receipt.sdf = self.sdf.on && !self.planted.rays.sdf_omits_light;
        self.sdf.on
    }

    pub(crate) fn write_sdf(&mut self, device: &Device, clip: &[f64; 16], size: [u32; 2]) {
        if !self.sdf.on {
            return;
        }
        self.sdf.upload(device);
        let inv = crate::ao::invert(clip);
        let cos = 1.0 - 1.0 / f64::from(CONES);
        let wide = (1.0 - cos * cos).sqrt() / cos;
        let u = Uniform {
            inv: std::array::from_fn(|c| std::array::from_fn(|k| inv[c * 4 + k] as f32)),
            size: [size[0] as f32, size[1] as f32, wide as f32, self.sdf.reach],
            counts: [
                self.sdf.rows.len() as u32,
                CONES,
                STEPS,
                self.sdf.lift.to_bits(),
            ],
        };
        let buffer = self.sdf.uniform.get_or_insert_with(|| {
            deep_gpu::alloc::outside(|| {
                device.device.create_buffer(&wgpu::BufferDescriptor {
                    label: Some(PASS),
                    size: std::mem::size_of::<Uniform>() as u64,
                    usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                })
            })
        });
        if self.sdf.uniform_written != bytemuck::bytes_of(&u) {
            deep_gpu::alloc::outside(|| {
                device.queue.write_buffer(buffer, 0, bytemuck::bytes_of(&u))
            });
            self.sdf.uniform_written = bytemuck::bytes_of(&u).to_vec();
        }
    }

    pub(crate) fn prepare_sdf(&mut self, device: &Device) {
        let views = self.ao.sdf_views().filter(|_| self.sdf.on);
        let Some(([depth, normal, seen, out], size)) = views else {
            self.sdf.frame = None;
            return;
        };
        let d = &device.device;
        if self.sdf.built.is_none() {
            let compute = wgpu::ShaderStages::COMPUTE;
            let tex = |binding, sample_type| wgpu::BindGroupLayoutEntry {
                binding,
                visibility: compute,
                ty: wgpu::BindingType::Texture {
                    sample_type,
                    view_dimension: wgpu::TextureViewDimension::D2,
                    multisampled: false,
                },
                count: None,
            };
            let storage = |binding| {
                crate::buffer_entry(
                    binding,
                    compute,
                    wgpu::BufferBindingType::Storage { read_only: true },
                )
            };
            let layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                label: Some(PASS),
                entries: &[
                    tex(0, wgpu::TextureSampleType::Depth),
                    tex(1, wgpu::TextureSampleType::Float { filterable: false }),
                    crate::buffer_entry(2, compute, wgpu::BufferBindingType::Uniform),
                    storage(3),
                    storage(4),
                    written(5, crate::rays::light::FORMAT),
                    tex(6, wgpu::TextureSampleType::Float { filterable: false }),
                ],
            });
            let pipeline_layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some(PASS),
                bind_group_layouts: &[Some(&layout)],
                immediate_size: 0,
            });
            let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: Some(PASS),
                source: wgpu::ShaderSource::Wgsl(include_str!("sdf.wgsl").into()),
            });
            let pipeline = compute_pipeline(d, PASS, &pipeline_layout, &module, "sdf_main");
            self.sdf.built = Some((pipeline, layout));
            self.compiled += 1;
            self.names.push(PASS);
        }
        let (Some((pipeline, layout)), Some(uniform), Some((_, fields)), Some((_, placed))) = (
            &self.sdf.built,
            &self.sdf.uniform,
            &self.sdf.uploaded,
            &self.sdf.placed,
        ) else {
            self.sdf.frame = None;
            return;
        };
        let bound = (
            [depth, normal, seen, out].map(Clone::clone),
            [uniform, fields, placed].map(Clone::clone),
        );
        if self.sdf.frame.is_some() && self.sdf.bound.as_ref() == Some(&bound) {
            return;
        }
        let group = crate::bind_group(
            d,
            PASS,
            layout,
            [
                wgpu::BindingResource::TextureView(depth),
                wgpu::BindingResource::TextureView(normal),
                uniform.as_entire_binding(),
                fields.as_entire_binding(),
                placed.as_entire_binding(),
                wgpu::BindingResource::TextureView(out),
                wgpu::BindingResource::TextureView(seen),
            ],
        );
        self.sdf.bound = Some(bound);
        self.sdf.frame = Some(Frame {
            pipeline: pipeline.clone(),
            group,
            size: wgpu::Extent3d {
                width: size[0],
                height: size[1],
                depth_or_array_layers: 1,
            },
        });
    }
}
