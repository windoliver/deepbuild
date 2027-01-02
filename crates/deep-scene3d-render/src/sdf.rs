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
    reach: [f32; 4],
}
}

deep_gpu::paired! { sdf_placed: "sdf.wgsl", Placed;
#[repr(C)]
#[derive(Clone, Copy, Default, Pod, Zeroable)]
struct Placed {
    lo: [f32; 4],
    hi: [f32; 4],
    at: [u32; 4],
}
}

const MODEL: u64 = 48;
const PLANS_KEPT: u64 = 8;

type Named = (String, Arc<Field>);

type Meshed = Option<(String, [f64; 3], [f64; 3], Vec<f32>)>;

#[derive(Default)]
pub struct Sdf {
    pub(crate) on: bool,
    planned: u64,
    meshed: BTreeMap<(Shape, [u64; 3]), (Meshed, u64)>,
    baked: BTreeMap<String, (Option<Arc<Field>>, u64)>,
    rows: Vec<Placed>,
    models: Vec<(usize, usize, [u8; MODEL as usize])>,
    fields: Vec<Named>,
    lift: f32,
    reach: [f32; 4],
    built: Option<(wgpu::ComputePipeline, wgpu::BindGroupLayout)>,
    uploaded: Option<(Vec<Named>, wgpu::Buffer)>,
    placed: Option<(usize, wgpu::Buffer, wgpu::Buffer)>,
    loose: Vec<Option<[u8; MODEL as usize]>>,
    copies: Vec<(wgpu::Buffer, u64, u64)>,
    unrecorded: Vec<bool>,
    uniform: Option<wgpu::Buffer>,
    rows_written: Vec<u8>,
    uniform_written: Vec<u8>,
    bound: Option<Bound>,
    pub(crate) frame: Option<Frame>,
}

type Bound = ([wgpu::TextureView; 4], [wgpu::Buffer; 4]);

#[derive(Clone)]
pub struct Frame {
    pipeline: wgpu::ComputePipeline,
    group: wgpu::BindGroup,
    size: wgpu::Extent3d,
    models: wgpu::Buffer,
    copies: Arc<[(wgpu::Buffer, u64, u64)]>,
}

impl Frame {
    pub(crate) fn record(&self, clock: &mut dyn crate::Clock, encoder: &mut wgpu::CommandEncoder) {
        for (records, from, to) in self.copies.iter() {
            encoder.copy_buffer_to_buffer(records, *from, &self.models, *to, MODEL);
        }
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

impl Sdf {
    fn plan(&mut self, scene: &Scene) {
        let r = &scene.shadowing.rays;
        self.planned += 1;
        let planned = self.planned;
        self.rows.clear();
        self.models.clear();
        let mut used = 0;
        let mut widest: f64 = 0.0;
        let mut places = (scene.layers.iter().enumerate())
            .flat_map(|(l, layer)| (layer.solids.iter().enumerate()).map(move |(i, s)| (l, i, s)));
        for s in scene.traced_solids().filter(|s| baked::holds_still(s)) {
            let (Some((size, _, _)), Some((layer, index, _))) = (
                baked::rigid(s),
                places.find(|(_, _, t)| std::ptr::eq(*t, s)),
            ) else {
                continue;
            };
            let key = (s.shape, size.map(f64::to_bits));
            let (meshed, seen) = self.meshed.entry(key).or_insert_with(|| {
                let placed = baked::place(s).map(|p| (p.mesh, p.lo, p.hi, p.positions));
                (placed, planned)
            });
            *seen = planned;
            let Some((mesh, mesh_lo, mesh_hi, positions)) = meshed.as_ref() else {
                continue;
            };
            let field = match (scene.fields.get(mesh), self.baked.get_mut(mesh)) {
                (Some(given), _) => Some(given.clone()),
                (None, Some((kept, seen))) => {
                    *seen = planned;
                    kept.clone()
                }
                (None, None) => {
                    let made = baked::bake(positions, baked::RESOLUTION).map(Arc::new);
                    self.baked.insert(mesh.clone(), (made.clone(), planned));
                    made
                }
            };
            let Some(field) = field else {
                continue;
            };
            let length =
                |fields: &[Named]| -> usize { fields.iter().map(|(_, f)| f.values.len()).sum() };
            let offset = match self.fields[..used].iter().position(|(m, _)| m == mesh) {
                Some(k) => length(&self.fields[..k]),
                None => {
                    let at = length(&self.fields[..used]);
                    match self.fields.get_mut(used) {
                        Some((m, f)) if m == mesh => *f = field.clone(),
                        Some(slot) => *slot = (mesh.clone(), field.clone()),
                        None => self.fields.push((mesh.clone(), field.clone())),
                    }
                    used += 1;
                    at
                }
            };
            let (flo, fhi) = baked::bounds(*mesh_lo, *mesh_hi, field.n);
            let model: [[f32; 4]; 3] = s.model.map(|r| r.map(|v| v as f32));
            let mut bytes = [0; MODEL as usize];
            bytes.copy_from_slice(bytemuck::cast_slice(&model));
            self.models.push((layer, index, bytes));
            widest = (0..3).fold(widest, |w, a| w.max((fhi[a] - flo[a]) / f64::from(field.n)));
            self.rows.push(Placed {
                lo: [flo[0] as f32, flo[1] as f32, flo[2] as f32, 0.0],
                hi: [fhi[0] as f32, fhi[1] as f32, fhi[2] as f32, 0.0],
                at: [offset as u32, field.n, 0, 0],
            });
        }
        self.fields.truncate(used);
        let recent = |seen: u64| planned - seen < PLANS_KEPT * 1000;
        self.meshed.retain(|_, (_, seen)| recent(*seen));
        self.baked.retain(|_, (_, seen)| recent(*seen));
        self.reach = [r.ao_length as f32, if r.gi { 1.0 } else { 0.0 }, 0.0, 0.0];
        self.lift = (0.5 * widest) as f32;
    }

    pub(crate) fn rest(&mut self) {
        self.frame = None;
        self.bound = None;
    }

    fn upload(&mut self, device: &Device) {
        let d = &device.device;
        let same = |(m, f): &Named, (n, g): &Named| m == n && (Arc::ptr_eq(f, g) || f == g);
        if (self.uploaded.as_ref()).is_none_or(|(k, _)| {
            k.len() != self.fields.len() || !k.iter().zip(&self.fields).all(|(a, b)| same(a, b))
        }) {
            let keys = self.fields.clone();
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
            .is_none_or(|(n, ..)| *n < self.rows.len())
        {
            let rows = self.rows.len().next_power_of_two();
            self.rows_written.clear();
            self.loose.clear();
            let storage = |label, size: u64| {
                deep_gpu::alloc::outside(|| {
                    d.create_buffer(&wgpu::BufferDescriptor {
                        label: Some(label),
                        size: rows as u64 * size,
                        usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
                        mapped_at_creation: false,
                    })
                })
            };
            self.placed = Some((
                rows,
                storage("scene3d sdf placed", std::mem::size_of::<Placed>() as u64),
                storage("scene3d sdf models", MODEL),
            ));
        }
        let rows: &[u8] = bytemuck::cast_slice(&self.rows);
        if let Some((_, b, _)) = self.placed.as_ref().filter(|_| self.rows_written != rows) {
            deep_gpu::alloc::outside(|| device.queue.write_buffer(b, 0, rows));
            self.rows_written.clear();
            self.rows_written.extend_from_slice(rows);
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
            size: [size[0] as f32, size[1] as f32, wide as f32, 0.0],
            counts: [
                self.sdf.rows.len() as u32,
                CONES,
                STEPS,
                self.sdf.lift.to_bits(),
            ],
            reach: self.sdf.reach,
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
            self.sdf.uniform_written.clear();
            (self.sdf.uniform_written).extend_from_slice(bytemuck::bytes_of(&u));
        }
    }

    fn sdf_copies(
        &self,
        scene: &Scene,
        copies: &mut Vec<(wgpu::Buffer, u64, u64)>,
        loose: &mut Vec<bool>,
    ) {
        copies.clear();
        loose.clear();
        loose.resize(self.sdf.models.len(), false);
        for (k, (layer, index, _)) in self.sdf.models.iter().enumerate() {
            let record = scene.layers.get(*layer).and_then(|l| {
                let s = l.solids.get(*index)?;
                let batch = self.batches.get(&l.id)?;
                let &(key, at, _, _) = batch.solid_slots.get(*index)?;
                let sets = match scene.camera.draws(&s.id) {
                    true => &batch.solids,
                    false => &batch.casters,
                };
                let set = sets.get(&key)?;
                let from = u64::from(at) * set.stride as u64;
                let buffer =
                    (set.buffer.as_ref()).filter(|b| at != u32::MAX && from + MODEL <= b.size())?;
                Some((buffer.clone(), from))
            });
            match record {
                Some((buffer, from)) => copies.push((buffer, from, k as u64 * MODEL)),
                None => loose[k] = true,
            }
        }
    }

    pub(crate) fn prepare_sdf(&mut self, device: &Device, scene: &Scene) {
        let views = self.ao.sdf_views().filter(|_| self.sdf.on);
        let Some(([depth, normal, seen, out], size)) = views else {
            self.sdf.rest();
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
                    storage(7),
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
        let (Some((pipeline, layout)), Some(uniform), Some((_, fields)), Some((_, placed, models))) = (
            &self.sdf.built,
            &self.sdf.uniform,
            &self.sdf.uploaded,
            &self.sdf.placed,
        ) else {
            self.sdf.rest();
            return;
        };
        let bound = (
            [depth, normal, seen, out].map(Clone::clone),
            [uniform, fields, placed, models].map(Clone::clone),
        );
        let (mut copies, mut loose) = (
            std::mem::take(&mut self.sdf.copies),
            std::mem::take(&mut self.sdf.unrecorded),
        );
        self.sdf_copies(scene, &mut copies, &mut loose);
        self.sdf.loose.resize(self.sdf.models.len(), None);
        for (k, &is_loose) in loose.iter().enumerate() {
            if !is_loose {
                self.sdf.loose[k] = None;
                continue;
            }
            let bytes = self.sdf.models[k].2;
            if self.sdf.loose[k] != Some(bytes) {
                deep_gpu::alloc::outside(|| {
                    device.queue.write_buffer(models, k as u64 * MODEL, &bytes)
                });
                self.sdf.loose[k] = Some(bytes);
            }
        }
        let kept = (self.sdf.frame.as_mut()).filter(|_| self.sdf.bound.as_ref() == Some(&bound));
        if let Some(frame) = kept {
            if *frame.copies != *copies {
                frame.copies = Arc::from(copies.as_slice());
            }
            (self.sdf.copies, self.sdf.unrecorded) = (copies, loose);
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
                models.as_entire_binding(),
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
            models: models.clone(),
            copies: Arc::from(copies.as_slice()),
        });
        (self.sdf.copies, self.sdf.unrecorded) = (copies, loose);
    }
}

#[cfg(test)]
mod tests {
    use deep_canvas_scene3d::frames::Frames;
    use deep_canvas_scene3d::look::Look3;
    use deep_canvas_scene3d::scene::Labels;
    use deep_gpu::device::{Backend, Gpu};
    use serde_json::json;

    use super::{Arc, Field};
    use crate::tests::{orbiting_camera, stamped};
    use crate::{Planted, Renderer};

    #[test]
    fn a_renderer_at_rest_keeps_no_view_the_fallback_bound() {
        let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
        let device = gpu.device();
        let look =
            Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap();
        let cube = json!({"kind": "mark.box@1", "params": {"size": 1, "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, 0.5, 0]}});
        let doc = stamped(&[("cam", orbiting_camera().0), ("box", cube)], json!({}));
        let mut labels = Labels::new();
        let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
        frames
            .at(0, [128, 96], &Default::default(), &mut labels)
            .unwrap();
        let mut renderer = Renderer::new(&device, Planted::default());
        renderer.prepare(&device, frames.scene(), &look);
        assert!(
            renderer.sdf.on && renderer.sdf.frame.is_some() && renderer.sdf.bound.is_some(),
            "the fallback draws the box on a device without ray queries"
        );
        renderer.free_targets(&device);
        assert!(
            renderer.sdf.frame.is_none() && renderer.sdf.bound.is_none(),
            "at rest the fallback still holds views of the prepass depth and normals, the visibility and its own output"
        );
    }

    #[test]
    fn a_field_given_under_a_baked_mesh_name_is_uploaded_anew() {
        let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
        let device = gpu.device();
        let look =
            Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap();
        let cube = json!({"kind": "mark.box@1", "params": {"size": 1, "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, 0.5, 0]}});
        let doc = stamped(&[("cam", orbiting_camera().0), ("box", cube)], json!({}));
        let mut labels = Labels::new();
        let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
        frames
            .at(0, [128, 96], &Default::default(), &mut labels)
            .unwrap();
        let mut renderer = Renderer::new(&device, Planted::default());
        renderer.prepare(&device, frames.scene(), &look);
        let (mesh, baked) = renderer.sdf.fields[0].clone();
        let before = renderer.sdf.uploaded.as_ref().map(|(_, b)| b.clone());
        let given = Arc::new(Field {
            n: baked.n,
            values: baked.values.iter().map(|v| v + 0.25).collect(),
        });
        let mut scene = frames.scene().clone();
        scene.fields.insert(mesh, given.clone());
        renderer.prepare(&device, &scene, &look);
        assert!(
            Arc::ptr_eq(&renderer.sdf.fields[0].1, &given),
            "the plan takes the given field in place of the baked one"
        );
        assert!(
            renderer.sdf.uploaded.as_ref().map(|(_, b)| b.clone()) != before,
            "the GPU still holds the baked field's values under the same mesh name"
        );
    }

    #[test]
    fn a_sought_frame_plans_what_a_played_one_does_and_a_growing_solid_keeps_few_meshes() {
        let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
        let device = gpu.device();
        let look =
            Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap();
        let cube = |x: f64| json!({"kind": "mark.box@1", "params": {"size": 1, "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [x, 1, 0], "rot": [0, 25, 10], "scale": [0.7, 1.3, 0.9]}});
        let doc = stamped(
            &[
                ("cam", orbiting_camera().0),
                ("turner", cube(-1.5)),
                ("grower", cube(1.5)),
            ],
            json!({
                "turn": {"target": "items/turner/at/rot/0", "type": "f32", "keys": {"k0": {"t": "0s", "value": 0, "interp": "linear"}, "k1": {"t": "4s", "value": 330, "interp": "linear"}}},
                "grow": {"target": "items/grower/at/scale/0", "type": "f32", "keys": {"k0": {"t": "0s", "value": 0.7, "interp": "linear"}, "k1": {"t": "4s", "value": 2.7, "interp": "linear"}}},
            }),
        );
        let scene = |n: i64| {
            let mut labels = Labels::new();
            let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
            frames
                .at(
                    n * 705_600_000 / 60,
                    [128, 96],
                    &Default::default(),
                    &mut labels,
                )
                .unwrap();
            frames.scene().clone()
        };
        let mut played = Renderer::new(&device, Planted::default());
        for n in 0..24 {
            played.prepare(&device, &scene(n), &look);
        }
        let mut sought = Renderer::new(&device, Planted::default());
        sought.prepare(&device, &scene(23), &look);
        assert_eq!(
            played.sdf.rows.len(),
            2,
            "the turner and the grower are lit"
        );
        assert_eq!(
            bytemuck::cast_slice::<_, u8>(&played.sdf.rows),
            bytemuck::cast_slice::<_, u8>(&sought.sdf.rows),
            "the played frame places its solids where the sought one does"
        );
        assert!(
            played.sdf.fields == sought.sdf.fields,
            "the played frame reads the fields the sought one bakes"
        );
        let kept = (played.sdf.meshed.len(), played.sdf.baked.len());
        assert!(
            kept.0 <= 12 && kept.1 <= 12,
            "24 sizes of one solid leave {kept:?} meshes and fields held"
        );
    }
}
