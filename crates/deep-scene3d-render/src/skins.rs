use std::collections::{BTreeMap, BTreeSet};

use deep_canvas_scene3d::scene::{Camera, Layer3, Scene, Shape, Solid};
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;
use deep_gpu::stamps::Stamps;

pub mod bind;
pub mod strands;

const SOURCE: &str = include_str!("skins.wgsl");
const WORKGROUP: u32 = 64;
pub const PASS: &str = "preskin";
pub const PALETTE_ROW_BYTES: u64 = 48;
pub const PLANTED: [&str; 9] = [
    "preskin_per_pass",
    "preskin_previous_palette",
    "preskin_tangent_xyz_only",
    "vertex_steps_per_pass",
    "normal_invalid_written",
    "lid_unscaled_space",
    "lid_object_space_after_skin",
    "lid_normals_unturned",
    "disc_posed_position",
];
pub const UPLOADS_EVERY_ITEM: &str = "palette_uploads_every_item";

deep_gpu::paired! { params: "skins.wgsl", Params;
#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct Params {
    counts: [u32; 4],
}
}

deep_gpu::paired! { moving: "skins.wgsl", Moving;
#[repr(C)]
#[derive(Clone, Copy, PartialEq, bytemuck::Pod, bytemuck::Zeroable)]
struct Moving {
    shape: u32,
    weight: f32,
}
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Planted {
    pub per_pass: bool,
    pub previous_palette: bool,
    pub tangent_xyz_only: bool,
    pub skin_roots: bool,
    pub previous_pose: bool,
    pub drawn_16: bool,
    pub uploads_every_item: bool,
    pub steps_per_pass: bool,
    pub invalid_written: bool,
    pub unscaled: bool,
    pub after_skin: bool,
    pub unturned: bool,
    pub posed_bind: bool,
}

type Held = (Vec<[[f32; 4]; 3]>, Vec<Moving>, Option<bind::State>);

struct Skinner {
    item: String,
    drawn: wgpu::Buffer,
    first: Shape,
    levels: BTreeSet<Shape>,
    params: wgpu::Buffer,
    bind_pose: wgpu::Buffer,
    joints: wgpu::Buffer,
    weights: wgpu::Buffer,
    palette: wgpu::Buffer,
    active: wgpu::Buffer,
    targets: usize,
    bones: u64,
    bind: wgpu::BindGroup,
    vertices: u32,
    held: Option<Held>,
    steps: Option<bind::Steps>,
}

const DELTA: usize = 9;

fn deltas(targets: &[deep_canvas_scene3d::gltf::morph::Delta], vertices: usize) -> Vec<f32> {
    let mut out = vec![0.0f32; (targets.len() * vertices * DELTA).max(DELTA)];
    for (t, d) in targets.iter().enumerate() {
        for (part, list) in [&d.positions, &d.normals, &d.tangents]
            .into_iter()
            .enumerate()
        {
            for (k, x) in list.iter().enumerate().take(vertices) {
                let at = (t * vertices + k) * DELTA + part * 3;
                out[at..at + 3].copy_from_slice(&x.map(|v| v as f32));
            }
        }
    }
    out
}

#[derive(Clone, Debug, PartialEq)]
pub struct Row {
    pub pass: String,
    pub item: String,
    pub vertices: u32,
}

#[derive(Clone, Debug, PartialEq)]
pub struct StepsRow {
    pub pass: String,
    pub item: String,
    pub op: String,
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
    pub grooms: strands::Grooms,
    pub stamps: [Option<Stamp>; 2],
    pub steps_rows: Vec<StepsRow>,
    pub raised: Vec<bind::Raised>,
    pub refused: Vec<(String, String)>,
}

pub type Stamp = (wgpu::QuerySet, u32);

pub(crate) fn stamped(s: &Option<Stamp>) -> Option<wgpu::ComputePassTimestampWrites<'_>> {
    s.as_ref().map(|(set, i)| wgpu::ComputePassTimestampWrites {
        query_set: set,
        beginning_of_pass_write_index: Some(*i),
        end_of_pass_write_index: Some(*i + 1),
    })
}

pub(crate) type Drawn<'a> = (&'a Camera, &'a Layer3);

pub(crate) fn full(s: &Solid) -> Shape {
    s.skin.as_ref().map_or(s.shape, |k| k.shape)
}

impl Skins {
    pub fn remove(&mut self, shape: Shape) {
        self.skinners.retain(|_, k| {
            k.levels.remove(&shape);
            !k.levels.is_empty()
        });
        self.last.retain(|full, _| self.skinners.contains_key(full));
        self.grooms.remove(shape);
    }

    fn holds(&self, s: &Solid) -> bool {
        self.skinner(s).is_some_and(|k| k.levels.contains(&s.shape))
    }

    fn skinner(&self, s: &Solid) -> Option<&Skinner> {
        let key = bind::wanted(s).map_or(0, crate::op::key);
        (self.skinners.get(&full(s))).filter(|k| k.steps.as_ref().map_or(0, |st| st.key) == key)
    }

    fn level(&mut self, s: &Solid) -> Option<wgpu::Buffer> {
        let drawn = self.skinner(s)?.drawn.clone();
        self.skinners.get_mut(&full(s))?.levels.insert(s.shape);
        Some(drawn)
    }

    pub(crate) fn bound(&self, s: &Solid) -> Option<wgpu::Buffer> {
        let steps = self.skinners.get(&full(s))?.steps.as_ref()?;
        Some(steps.bound.clone())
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
        let weights: Vec<[f32; 4]> = held.weights.iter().map(|w| w.map(|x| x as f32)).collect();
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
        let vertices = s.mesh.as_ref().map_or(0, |m| m.positions.len());
        let targets = held.targets.len();
        let deltas = storage(
            "scene3d preskin morph deltas",
            bytemuck::cast_slice(&deltas(&held.targets, vertices)),
            wgpu::BufferUsages::empty(),
        );
        let active = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some("scene3d preskin morph weights"),
            size: (targets.max(1) * 8) as u64,
            usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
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
                (6, &deltas),
                (7, &active),
            ]
            .map(|(binding, b)| wgpu::BindGroupEntry {
                binding,
                resource: b.as_entire_binding(),
            }),
        });
        let steps = bind::wanted(s).and_then(|o| {
            let stock = [
                &params, &bind_pose, &joints, &weights, &palette, drawn, &deltas, &active,
            ];
            bind::Steps::new(device, (s, o, self.planted), stock, vertices as u32)
                .map_err(|e| self.refused.push((o.id.clone(), e)))
                .ok()
        });
        self.skinners.insert(
            skin.shape,
            Skinner {
                item: skin.item.clone(),
                drawn: drawn.clone(),
                first: s.shape,
                levels: BTreeSet::from([s.shape]),
                params,
                bind_pose,
                joints,
                weights,
                palette,
                active,
                targets,
                bones,
                bind,
                vertices: vertices as u32,
                held: None,
                steps,
            },
        );
    }

    fn preskin(&mut self, device: &Device, layers: &[Drawn]) {
        self.rows.clear();
        self.steps_rows.clear();
        self.raised.clear();
        self.palette_bytes = 0;
        self.gpu_ms = 0.0;
        let Some((pipeline, _)) = &self.pipeline else {
            return;
        };
        let mut skinning = Vec::new();
        for s in layers.iter().flat_map(|(_, l)| &l.solids) {
            let (Some(skin), Some(skinner)) = (&s.skin, self.skinners.get_mut(&full(s))) else {
                continue;
            };
            let rows: Vec<[[f32; 4]; 3]> = skin
                .palette
                .iter()
                .map(|m| m.map(|r| r.map(|x| x as f32)))
                .collect();
            let uploaded = match self.planted.previous_palette {
                true => self.last.insert(skin.shape, rows.clone()).unwrap_or(rows),
                false => rows,
            };
            let active: Vec<Moving> = (skin.weights.iter().enumerate())
                .take(skinner.targets)
                .filter(|(_, w)| **w != 0.0)
                .map(|(i, w)| Moving {
                    shape: i as u32,
                    weight: *w as f32,
                })
                .collect();
            let state = skinner.steps.as_ref().map(|st| st.state(s));
            let next = (uploaded, active, state);
            if !self.planted.uploads_every_item && skinner.held.as_ref() == Some(&next) {
                continue;
            }
            let (uploaded, active, state) = next;
            let bytes: &[u8] = bytemuck::cast_slice(&uploaded);
            let p = Params {
                counts: [
                    skinner.vertices,
                    u32::from(self.planted.tangent_xyz_only),
                    active.len() as u32,
                    0,
                ],
            };
            deep_gpu::alloc::outside(|| {
                let q = &device.queue;
                q.write_buffer(&skinner.params, 0, bytemuck::bytes_of(&p));
                if !active.is_empty() {
                    q.write_buffer(&skinner.active, 0, bytemuck::cast_slice(&active));
                }
                q.write_buffer(
                    &skinner.palette,
                    0,
                    &bytes[..bytes
                        .len()
                        .min((skinner.bones * PALETTE_ROW_BYTES) as usize)],
                );
            });
            self.palette_bytes += bytes.len() as u64;
            self.rows.push(Row {
                pass: PASS.to_string(),
                item: skinner.item.clone(),
                vertices: skinner.vertices,
            });
            if let (Some(st), Some(state)) = (&mut skinner.steps, &state) {
                st.upload(&device.queue, state, skinner.vertices);
                self.steps_rows.push(StepsRow {
                    pass: PASS.to_string(),
                    item: skinner.item.clone(),
                    op: st.op.clone(),
                    vertices: skinner.vertices,
                });
            }
            skinning.push((skin.shape, skinner.vertices));
            skinner.held = Some((uploaded, active, state));
        }
        if skinning.is_empty() {
            return;
        }
        let given = self.stamps[0].take();
        let period = device
            .timestamps
            .period_ns
            .filter(|_| self.timed && device.timestamps.query);
        let stamps = period
            .filter(|_| given.is_none())
            .map(|_| Stamps::new(&device.device, PASS, 2));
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
                    timestamp_writes: stamped(&given).or_else(|| {
                        stamps.as_ref().map(|s| wgpu::ComputePassTimestampWrites {
                            query_set: &s.set,
                            beginning_of_pass_write_index: Some(0),
                            end_of_pass_write_index: Some(1),
                        })
                    }),
                });
                let (stock, stepped): (Vec<_>, Vec<_>) = (skinning.iter())
                    .map(|(shape, vertices)| (&self.skinners[shape], *vertices))
                    .partition(|(k, _)| k.steps.is_none());
                if !stock.is_empty() {
                    pass.uses(pipeline);
                }
                for (k, vertices) in stock {
                    pass.set_bind_group(0, &k.bind, &[]);
                    pass.dispatch_workgroups(vertices.div_ceil(WORKGROUP).max(1), 1, 1);
                }
                for (k, vertices) in stepped {
                    k.steps
                        .as_ref()
                        .expect("partitioned")
                        .dispatch(&mut pass, vertices);
                }
            }
            device.queue.submit([encoder.finish()]);
        });
        for (shape, _) in &skinning {
            let k = &self.skinners[shape];
            if let Some(raised) = k.steps.as_ref().and_then(|st| st.raised(device, &k.item)) {
                self.raised.push(raised);
            }
        }
        if let (Some(stamps), Some(ns)) = (stamps, period) {
            let spans = stamps.spans(&device.device, &device.queue, 1, PASS);
            if let Some(Some([begin, end])) = spans.as_ref().and_then(|s| s.first().copied()) {
                self.gpu_ms = (end - begin) as f64 * f64::from(ns) / 1e6;
            }
        }
    }
}

impl crate::Renderer {
    pub(crate) fn skinned_mesh(
        &mut self,
        device: &Device,
        s: &Solid,
        m: &deep_canvas_scene3d::geom::Mesh,
        scene: &deep_canvas_scene3d::scene::Scene,
    ) {
        if let Some(skinner) = self.skins.skinner(s) {
            self.meshes.touch(&skinner.first);
        }
        let alone = self.mirrorer.is_none() && self.views.is_empty();
        let for_each = match &s.strands {
            Some(st) if self.drawn_below() && alone => {
                let drawn = f64::from(self.internal()[1]) / f64::from(self.size[1].max(1));
                strands::strands_a_ribbon_stands_for(&scene.camera, s, st, drawn)
            }
            _ => 1,
        };
        let held = self.skins.holds(s) || self.skins.grooms.holds(&s.shape, for_each);
        if self.meshes.touch(&s.shape) && held {
            return;
        }
        if let Some(st) = &s.strands {
            self.skins.grooms.drawn_times = if self.planted.skins.drawn_16 { 16 } else { 1 };
            if self.skins.grooms.holds(&s.shape, usize::MAX) {
                self.forget_encodings();
                self.rays.forget(&s.shape);
                for (key, set) in self.batches.values_mut().flat_map(|b| &mut b.solids) {
                    set.cull = set.cull.take().filter(|_| key.0 != s.shape);
                }
            }
            let mesh = self.skins.grooms.upload(device, s, st, for_each);
            let bytes = mesh.bytes();
            self.meshes.insert(s.shape, mesh, bytes);
            self.counts.meshes_built += 1;
            return;
        }
        let (mesh, bytes) = match self.skins.level(s) {
            Some(drawn) => {
                let mesh = crate::mesh::Mesh::over(device, drawn, &m.indices);
                let bytes = mesh.indices.size();
                (mesh, bytes)
            }
            None => {
                let v = match &s.skin {
                    Some(skin) => crate::mesh::vertices_of_all_levels(&skin.mesh),
                    None => crate::mesh::vertices(m),
                };
                let mesh = crate::mesh::Mesh::swaying(device, &v, &m.indices);
                self.skins.planted = self.planted.skins;
                self.skins.add(device, s, &v, &mesh.vertices);
                let bytes = mesh.bytes();
                (mesh, bytes)
            }
        };
        self.meshes.insert(s.shape, mesh, bytes);
        self.counts.meshes_built += 1;
    }

    pub(crate) fn preskin(&mut self, device: &Device, scene: &Scene) {
        self.skins.timed = self.profiler.is_some();
        self.skins.grooms.traces = self.traces(device, scene);
        self.skins.planted = self.planted.skins;
        let previous = self.planted.skins.previous_pose;
        let layers: Vec<Drawn> = (scene.layers.iter().map(|l| (&scene.camera, l)))
            .chain(self.in_hand.seen.iter().map(|s| (&s.camera, &s.layer)))
            .collect();
        if previous {
            let (grooms, skinners) = (&mut self.skins.grooms, &self.skins.skinners);
            grooms.stamp = self.skins.stamps[1].take();
            grooms.pose(device, &layers, &self.meshes, skinners);
        }
        self.skins.preskin(device, &layers);
        self.skins.grooms.planted = self.planted.skins.skin_roots;
        if !previous {
            let (grooms, skinners) = (&mut self.skins.grooms, &self.skins.skinners);
            grooms.stamp = self.skins.stamps[1].take();
            grooms.pose(device, &layers, &self.meshes, skinners);
        }

        self.counts.skinning.clone_from(&self.skins.rows);
        self.counts.vertex_steps.clone_from(&self.skins.steps_rows);
        self.counts
            .operators_refused
            .append(&mut self.skins.refused);
        for r in &self.skins.raised {
            if r.clamped {
                self.counts.offset_clamped.push((r.op.clone(), r.t));
            }
            if let Some(vertex) = r.vertex {
                (self.counts.normal_invalid).push((r.op.clone(), r.item.clone(), vertex, r.t));
            }
        }
        (self.counts.skinning).extend(self.skins.grooms.rows.iter().cloned());
        self.counts.skinning_gpu_ms = self.skins.gpu_ms;
        self.counts.palette_bytes = self.skins.palette_bytes;
    }

    pub(crate) fn skinning_per_pass(&mut self, ao: bool) {
        self.counts
            .skinning
            .extend(self.rays.refits.iter().cloned());
        let skins = self.planted.skins;
        if !skins.per_pass && !skins.steps_per_pass {
            return;
        }
        let mut passes = vec!["color".to_string()];
        if ao {
            passes.push("prepass".into());
        }
        passes.extend((self.counts.cascades_drawn.iter()).map(|k| format!("cascade.{k}")));
        for &slot in &self.locals.stale {
            for &(offset, _) in &self.locals.list[slot].map.faces {
                passes.push(format!("local.{}.{offset}", self.locals.label(slot)));
            }
        }
        if skins.per_pass {
            let rows = std::mem::take(&mut self.counts.skinning);
            self.counts.skinning = (rows.iter())
                .flat_map(|r| {
                    passes.iter().map(|pass| Row {
                        pass: pass.clone(),
                        ..r.clone()
                    })
                })
                .collect();
        }
        if skins.steps_per_pass {
            let rows = std::mem::take(&mut self.counts.vertex_steps);
            self.counts.vertex_steps = (rows.iter())
                .flat_map(|r| {
                    passes.iter().map(|pass| StepsRow {
                        pass: pass.clone(),
                        ..r.clone()
                    })
                })
                .collect();
        }
    }

    pub fn stamp_compute(&mut self, stamps: [Option<Stamp>; 2]) {
        self.skins.stamps = stamps;
    }

    pub fn end_stamps(&mut self) -> [bool; 2] {
        let [skinned, posed] = std::mem::take(&mut self.skins.stamps);
        [skinned, posed.or(self.skins.grooms.stamp.take())].map(|unused| unused.is_some())
    }

    pub fn read_strand_roots(&self, device: &Device, solid: &Solid) -> Option<Vec<[f64; 3]>> {
        let st = solid.strands.as_ref()?;
        let mesh = self.meshes.peek(&solid.shape)?;
        let size = mesh.vertices.size();
        let bytes = crate::read_back(device, "scene3d strand ribbons", size, |e, staging| {
            e.copy_buffer_to_buffer(&mesh.vertices, 0, staging, 0, size)
        })?;
        let floats: &[f32] = bytemuck::cast_slice(&bytes);
        let m = &solid.model;
        let b = &st.bound;
        let roots = (0..b.count()).map(|k| {
            let o = 2 * b.offsets[k] as usize * crate::mesh::FLOATS;
            let side = |v: usize| f64::from(floats[o + v] + floats[o + crate::mesh::FLOATS + v]);
            let p = [0, 1, 2].map(|v| 0.5 * side(v));
            [0, 1, 2].map(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3])
        });
        Some(roots.collect())
    }

    pub fn read_skinned(
        &self,
        device: &Device,
        solid: &Solid,
    ) -> Option<deep_canvas_scene3d::gltf::skinned::SkinnedVertices> {
        use deep_canvas_scene3d::gltf::skinned::{skin_vertex, SkinnedVertices};
        solid.skin.as_ref()?;
        let mesh = self.meshes.peek(&solid.shape)?;
        let size = mesh.vertices.size();
        let bytes = crate::read_back(device, "scene3d preskinned vertices", size, |e, staging| {
            e.copy_buffer_to_buffer(&mesh.vertices, 0, staging, 0, size)
        })?;
        let mut out = SkinnedVertices {
            positions: Vec::new(),
            normals: Vec::new(),
            tangents: Some(Vec::new()),
        };
        for v in bytemuck::cast_slice::<u8, f32>(&bytes)
            .as_chunks::<{ crate::mesh::FLOATS }>()
            .0
        {
            let v = v.map(f64::from);
            let (p, n, t) = skin_vertex(
                &solid.model,
                [v[0], v[1], v[2]],
                [v[3], v[4], v[5]],
                Some([v[11], v[12], v[13], v[14]]),
            );
            out.positions.push(p);
            out.normals.push(n);
            out.tangents.as_mut()?.push(t?);
        }
        Some(out)
    }
}
