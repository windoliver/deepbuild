//! One checked operator on wgpu: its pipeline, built from the core's WGSL once per key with the
//! runtime checks on, and its bind groups, laid out as the emitter fixed them (group 0 the frame,
//! group 1 its inputs: the uniform, the core's one sampler, each texture, then each storage input
//! and output, in order).

use std::collections::BTreeMap;

use deep_canvas_effects::graph::{Kind, Tex, Ty};
use deep_canvas_effects::interp::Val;

use crate::compile::Compiled;
use crate::slot::{Bind, Slot};
use deep_gpu::degradations::Pipelined as _;

/// Every effects-chain and bloom target: linear, before tone mapping.
pub const LINEAR: wgpu::TextureFormat = wgpu::TextureFormat::Rgba16Float;

/// A compute texture output's format (Operator output: `texture`).
pub fn texture_format(name: &str) -> wgpu::TextureFormat {
    match name {
        "r32uint" => wgpu::TextureFormat::R32Uint,
        "r32float" => wgpu::TextureFormat::R32Float,
        "rgba16float" => wgpu::TextureFormat::Rgba16Float,
        _ => wgpu::TextureFormat::Rgba8Unorm,
    }
}

/// What the frame uniform holds (`emit::FRAME`).
#[derive(Clone, Copy, Debug, Default)]
pub struct Frame {
    /// Column-major.
    pub clip: [f32; 16],
    pub inverse_clip: [f32; 16],
    pub eye: [f32; 4],
    pub t: f32,
    pub seed: u32,
    pub lens: [f32; 3],
    pub window: Option<Window>,
}

pub(crate) fn with_lens(source: &str) -> std::borrow::Cow<'static, str> {
    [source, deep_canvas::lens::WGSL].concat().into()
}

pub fn lens_of([mapping, focal]: [f32; 2], size: [u32; 2]) -> [f32; 3] {
    let half = size.map(|n| 0.5 * n as f32 / focal);
    [mapping, half[0], half[1]]
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Window {
    pub at: [f32; 4],
    pub keep: [f32; 4],
    pub size: [f32; 2],
    pub inputs: u32,
}

impl Window {
    pub(crate) fn new(
        rect: deep_scene3d_render::rect::Rect,
        size: [u32; 2],
        views: &[wgpu::TextureView],
        framed: &[wgpu::TextureView],
        clamped: bool,
    ) -> Window {
        let inputs = (views.iter().enumerate())
            .filter(|(_, v)| framed.contains(v))
            .fold(0, |mask, (i, _)| mask | 1 << i);
        let ([x, y], [w, h]) = (rect.at.map(|n| n as f32), size.map(|n| n as f32));
        let target = rect.target.map(|n| n as f32);
        let keep = match clamped {
            true => [0.5, 0.5, target[0] - 0.5, target[1] - 0.5],
            false => [x + 0.5, y + 0.5, x + w - 0.5, y + h - 0.5],
        };
        Window {
            at: [x, y, w, h],
            keep,
            size: target,
            inputs,
        }
    }
}

impl Frame {
    fn bytes(&self, size: [u32; 2]) -> Vec<u8> {
        let mut b = Vec::with_capacity(192);
        for v in self.clip.iter().chain(&self.inverse_clip).chain(&self.eye) {
            b.extend_from_slice(&v.to_le_bytes());
        }
        let (w, h) = (size[0] as f32, size[1] as f32);
        let [mapping, x, y] = self.lens;
        for v in [w, h, 1.0 / w, 1.0 / h, self.t, mapping, x, y] {
            b.extend_from_slice(&v.to_le_bytes());
        }
        for v in [self.seed, 0, 0, 0] {
            b.extend_from_slice(&v.to_le_bytes());
        }
        if let Some(w) = &self.window {
            let [sw, sh] = w.size;
            for v in w.at.iter().chain(&w.keep).chain(&[sw, sh, 0.0, 0.0]) {
                b.extend_from_slice(&v.to_le_bytes());
            }
            for v in [w.inputs, 0, 0, 0] {
                b.extend_from_slice(&v.to_le_bytes());
            }
        }
        b
    }
}

/// The inputs' uniform as the emitter laid it out ([`deep_canvas_effects::emit::input_bytes`]).
pub fn input_bytes(c: &Compiled, values: &BTreeMap<String, Val>) -> Vec<u8> {
    deep_canvas_effects::emit::input_bytes(&c.checked, values)
}

/// Whether every step that reads the texture input `name`, in any body, loads it at a texel and
/// none samples it (#432).
pub fn only_loaded(c: &deep_canvas_effects::check::Checked, name: &str) -> bool {
    use deep_canvas_effects::graph::{Arg, Step};
    fn reads(steps: &BTreeMap<String, Step>, name: &str) -> bool {
        steps.values().all(|s| {
            let names = s
                .args
                .values()
                .any(|a| matches!(a, Arg::Ref(r, _) if r == name))
                || s.fields.get("tex").and_then(|v| v.as_str()) == Some(name)
                || (s.op == "backdrop@1" && name == deep_canvas_effects::graph::BACKDROP_INPUT);
            // A store's `tex` is the output of that name, never this input (#1993).
            (!names || s.op == "load@1" || s.op == "store@1")
                && s.body.as_ref().is_none_or(|b| reads(&b.steps, name))
        })
    }
    reads(&c.op.steps, name)
}

enum Pipeline {
    Render(wgpu::RenderPipeline),
    Compute(wgpu::ComputePipeline),
}

/// A checked operator's pipeline and layouts on one device: a pass's render pipeline, or a
/// compute operator's.
pub struct Runner {
    pub compiled: Compiled,
    pipeline: Pipeline,
    frame_layout: wgpu::BindGroupLayout,
    input_layout: wgpu::BindGroupLayout,
    sampler: wgpu::Sampler,
}

pub type Groups = (wgpu::BindGroup, wgpu::BindGroup);

/// What one pass bound last frame ([`Runner::rebind`]): its frame and inputs uniforms with what
/// was last written to each, the textures it reads, and its two groups.
pub type Bound = Slot<Groups>;

fn entry(
    binding: u32,
    visibility: wgpu::ShaderStages,
    ty: wgpu::BindingType,
) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding,
        visibility,
        ty,
        count: None,
    }
}

fn uniform() -> wgpu::BindingType {
    wgpu::BindingType::Buffer {
        ty: wgpu::BufferBindingType::Uniform,
        has_dynamic_offset: false,
        min_binding_size: None,
    }
}

impl Runner {
    pub fn new(
        device: &deep_gpu::counted::Wgpu,
        compiled: Compiled,
        format: wgpu::TextureFormat,
    ) -> Runner {
        let (label, source) = (compiled.checked.op.id.clone(), compiled.wgsl.clone());
        Runner::labeled(device, compiled, format, &label, source)
    }

    pub fn labeled(
        device: &deep_gpu::counted::Wgpu,
        compiled: Compiled,
        format: wgpu::TextureFormat,
        label: &str,
        source: String,
    ) -> Runner {
        let c = &compiled.checked;
        let stage = match compiled.kind() {
            Kind::Compute => wgpu::ShaderStages::COMPUTE,
            _ => wgpu::ShaderStages::FRAGMENT,
        };
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some(label),
            source: wgpu::ShaderSource::Wgsl(source.into()),
        });
        let frame_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("operator frame"),
            entries: &[entry(0, stage, uniform())],
        });
        let mut entries = vec![
            entry(0, stage, uniform()),
            entry(
                1,
                stage,
                wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
            ),
        ];
        let textures = c.textures.iter().map(|name| {
            let ty = &c.op.inputs[name].ty;
            let sample_type = match ty {
                Ty::Tex(Tex::Uint) | Ty::Tex3(Tex::Uint) => wgpu::TextureSampleType::Uint,
                Ty::Tex(Tex::Depth) => wgpu::TextureSampleType::Depth,
                // A 3D texture is read by its texels' loads (sample3d), so r32float binds too.
                Ty::Tex3(_) => wgpu::TextureSampleType::Float { filterable: false },
                // An input the operator only loads, never samples, binds unfiltered, so a
                // full-precision intermediate can feed it (#432).
                _ => wgpu::TextureSampleType::Float {
                    filterable: !only_loaded(c, name),
                },
            };
            wgpu::BindingType::Texture {
                sample_type,
                view_dimension: match (ty, &c.op.inputs[name].from) {
                    (Ty::Tex3(_), _) => wgpu::TextureViewDimension::D3,
                    (_, deep_canvas_effects::graph::From::Layers(_)) => {
                        wgpu::TextureViewDimension::D2Array
                    }
                    _ => wgpu::TextureViewDimension::D2,
                },
                multisampled: false,
            }
        });
        let storage = |read_only| wgpu::BindingType::Buffer {
            ty: wgpu::BufferBindingType::Storage { read_only },
            has_dynamic_offset: false,
            min_binding_size: None,
        };
        let buffers = (c.storage_inputs.iter().map(|_| storage(true)))
            .chain(c.op.storage.iter().map(|_| storage(false)))
            .chain(
                c.op.textures
                    .values()
                    .map(|t| wgpu::BindingType::StorageTexture {
                        access: wgpu::StorageTextureAccess::WriteOnly,
                        format: texture_format(&t.format),
                        view_dimension: if t.dim3 {
                            wgpu::TextureViewDimension::D3
                        } else {
                            wgpu::TextureViewDimension::D2
                        },
                    }),
            );
        entries.extend(
            textures
                .chain(buffers)
                .zip(2..)
                .map(|(ty, b)| entry(b, stage, ty)),
        );
        let input_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("operator inputs"),
            entries: &entries,
        });
        let layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some(label),
            bind_group_layouts: &[Some(&frame_layout), Some(&input_layout)],
            immediate_size: 0,
        });
        // wgpu's runtime checks stay on: bounds checks, forced loop bounding and integer-division
        // guards.
        let pipeline = match compiled.kind() {
            Kind::Compute => Pipeline::Compute(device.create_compute_pipeline(
                &wgpu::ComputePipelineDescriptor {
                    label: Some(label),
                    layout: Some(&layout),
                    module: &module,
                    entry_point: Some("cs"),
                    compilation_options: Default::default(),
                    cache: None,
                },
            )),
            _ => Pipeline::Render(
                device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                    label: Some(label),
                    layout: Some(&layout),
                    vertex: wgpu::VertexState {
                        module: &module,
                        entry_point: Some("vs"),
                        compilation_options: Default::default(),
                        buffers: &[],
                    },
                    fragment: Some(wgpu::FragmentState {
                        module: &module,
                        entry_point: Some("fs"),
                        compilation_options: Default::default(),
                        targets: &[Some(wgpu::ColorTargetState {
                            format,
                            blend: None,
                            write_mask: wgpu::ColorWrites::ALL,
                        })],
                    }),
                    primitive: Default::default(),
                    depth_stencil: None,
                    multisample: Default::default(),
                    multiview_mask: None,
                    cache: None,
                }),
            ),
        };
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("operator sampler"),
            address_mode_u: wgpu::AddressMode::ClampToEdge,
            address_mode_v: wgpu::AddressMode::ClampToEdge,
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            // Trilinear between a compute texture's mips (#483); one level reads as before.
            mipmap_filter: wgpu::MipmapFilterMode::Linear,
            ..Default::default()
        });
        Runner {
            compiled,
            pipeline,
            frame_layout,
            input_layout,
            sampler,
        }
    }

    /// The bind groups for one run: the frame at the output's `size`, the inputs' values, a view
    /// for each texture input and a buffer for each storage input and output, in binding order.
    pub fn bind(
        &self,
        device: &deep_gpu::counted::Wgpu,
        frame: &Frame,
        size: [u32; 2],
        values: &BTreeMap<String, Val>,
        textures: &[&wgpu::TextureView],
        storage: &[&wgpu::Buffer],
    ) -> (wgpu::BindGroup, wgpu::BindGroup, [wgpu::Buffer; 2]) {
        let [frame, inputs] = self.blocks(frame, size, values);
        let [fb, ib] =
            [("operator frame", frame), ("operator inputs", inputs)].map(|(label, b)| {
                device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                    label: Some(label),
                    contents: &b,
                    usage: wgpu::BufferUsages::UNIFORM,
                })
            });
        let uniforms = [fb.as_entire_binding(), ib.as_entire_binding()];
        let (g0, g1) = self.groups(device, uniforms, textures, storage, &[]);
        (g0, g1, [fb, ib])
    }

    pub fn blocks(
        &self,
        frame: &Frame,
        size: [u32; 2],
        values: &BTreeMap<String, Val>,
    ) -> [Vec<u8>; 2] {
        [frame.bytes(size), input_bytes(&self.compiled, values)]
    }

    /// [`Runner::bind`] for a pass that runs every frame, `held` what this runner bound for it
    /// last frame: its uniforms are written where their words changed, and its groups are made
    /// again only when a texture it reads is another, so a frame after the first makes nothing.
    #[allow(clippy::too_many_arguments)]
    pub fn rebind(
        &self,
        device: &deep_gpu::device::Device,
        held: Option<Bound>,
        frame: &Frame,
        size: [u32; 2],
        values: &BTreeMap<String, Val>,
        textures: &[&wgpu::TextureView],
        storage: &[&wgpu::Buffer],
        outs: &[&wgpu::TextureView],
    ) -> Bound {
        let [f, i] = self.blocks(frame, size, values);
        let binds = (textures
            .iter()
            .chain(outs)
            .map(|v| Bind::View((*v).clone())))
        .chain(storage.iter().map(|b| Bind::Buffer((*b).clone())))
        .chain([Bind::Layout(self.input_layout.clone())])
        .collect();
        Slot::fill(
            device,
            held,
            &self.compiled.checked.op.id,
            &[&f, &i],
            binds,
            |w| {
                let uniforms = [w.binding(0), w.binding(1)];
                self.groups(&device.device, uniforms, textures, storage, outs)
            },
        )
    }

    /// The frame's group over `fb` and the inputs' over `ib`, each texture, storage buffer and
    /// texture output, in binding order.
    pub fn groups(
        &self,
        device: &deep_gpu::counted::Wgpu,
        [fb, ib]: [wgpu::BindingResource<'_>; 2],
        textures: &[&wgpu::TextureView],
        storage: &[&wgpu::Buffer],
        outs: &[&wgpu::TextureView],
    ) -> Groups {
        let g0 = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("operator frame"),
            layout: &self.frame_layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: fb,
            }],
        });
        let mut entries = vec![
            wgpu::BindGroupEntry {
                binding: 0,
                resource: ib,
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: wgpu::BindingResource::Sampler(&self.sampler),
            },
        ];
        let resources = (textures
            .iter()
            .map(|v| wgpu::BindingResource::TextureView(v)))
        .chain(storage.iter().map(|b| b.as_entire_binding()))
        .chain(outs.iter().map(|v| wgpu::BindingResource::TextureView(v)));
        entries.extend(
            resources
                .zip(2..)
                .map(|(resource, binding)| wgpu::BindGroupEntry { binding, resource }),
        );
        let g1 = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("operator inputs"),
            layout: &self.input_layout,
            entries: &entries,
        });
        (g0, g1)
    }

    /// Records the pass into `target`.
    pub fn encode(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
        groups: &(wgpu::BindGroup, wgpu::BindGroup),
        timestamps: Option<wgpu::RenderPassTimestampWrites<'_>>,
    ) {
        self.encode_within(encoder, target, groups, timestamps, None);
    }

    /// [`Runner::encode`] within `scissor`, `[x, y, w, h]` in the target's px.
    pub fn encode_within(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
        groups: &(wgpu::BindGroup, wgpu::BindGroup),
        timestamps: Option<wgpu::RenderPassTimestampWrites<'_>>,
        scissor: Option<[u32; 4]>,
    ) {
        let Pipeline::Render(pipeline) = &self.pipeline else {
            unreachable!("a pass operator encodes a render pass")
        };
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some(&self.compiled.checked.op.id),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: target,
                resolve_target: None,
                depth_slice: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                    store: wgpu::StoreOp::Store,
                },
            })],
            timestamp_writes: timestamps,
            ..Default::default()
        });
        pass.uses(pipeline);
        pass.set_bind_group(0, &groups.0, &[]);
        pass.set_bind_group(1, &groups.1, &[]);
        if let Some([x, y, w, h]) = scissor {
            pass.set_scissor_rect(x, y, w, h);
        }
        pass.draw(0..3, 0..1);
    }

    /// Records the compute operator's dispatch over `elements`.
    pub fn dispatch(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        elements: u32,
        groups: &(wgpu::BindGroup, wgpu::BindGroup),
        timestamps: Option<wgpu::ComputePassTimestampWrites<'_>>,
    ) {
        let Pipeline::Compute(pipeline) = &self.pipeline else {
            unreachable!("a compute operator dispatches")
        };
        deep_gpu::counted::compute_pass();
        let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
            label: Some(&self.compiled.checked.op.id),
            timestamp_writes: timestamps,
        });
        pass.uses(pipeline);
        pass.set_bind_group(0, &groups.0, &[]);
        pass.set_bind_group(1, &groups.1, &[]);
        pass.dispatch_workgroups(
            elements.div_ceil(self.compiled.checked.op.workgroup).max(1),
            1,
            1,
        );
    }

    /// An indirect dispatch (#484): the workgroups come from `args`, which the GPU wrote.
    pub fn dispatch_indirect(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        args: &wgpu::Buffer,
        groups: &(wgpu::BindGroup, wgpu::BindGroup),
        timestamps: Option<wgpu::ComputePassTimestampWrites<'_>>,
    ) {
        let Pipeline::Compute(pipeline) = &self.pipeline else {
            unreachable!("a compute operator dispatches")
        };
        deep_gpu::counted::compute_pass();
        let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
            label: Some(&self.compiled.checked.op.id),
            timestamp_writes: timestamps,
        });
        pass.uses(pipeline);
        pass.set_bind_group(0, &groups.0, &[]);
        pass.set_bind_group(1, &groups.1, &[]);
        pass.dispatch_workgroups_indirect(args, 0);
    }
}

/// Runs a checked compute operator on the GPU over `inputs` (one buffer of words each, in its
/// storage inputs' order) and reads back its first storage output.
pub fn dispatch(device: &deep_gpu::device::Device, c: &Compiled, inputs: &[Vec<u32>]) -> Vec<u32> {
    let d = &device.device;
    let runner = Runner::new(d, c.clone(), LINEAR);
    let ins: Vec<wgpu::Buffer> = inputs
        .iter()
        .map(|w| {
            let bytes: Vec<u8> = w.iter().flat_map(|x| x.to_le_bytes()).collect();
            d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some("op input"),
                contents: &bytes,
                usage: wgpu::BufferUsages::STORAGE,
            })
        })
        .collect();
    let n = c
        .checked
        .op
        .storage
        .values()
        .next()
        .map_or(1, |s| s.count.max(1));
    let out = d.create_buffer(&wgpu::BufferDescriptor {
        label: Some("op output"),
        size: u64::from(n) * 4,
        usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
        mapped_at_creation: false,
    });
    let back = d.create_buffer(&wgpu::BufferDescriptor {
        label: Some("op read back"),
        size: u64::from(n) * 4,
        usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
        mapped_at_creation: false,
    });
    let mut bufs: Vec<&wgpu::Buffer> = ins.iter().collect();
    bufs.push(&out);
    let values =
        deep_canvas_effects::interp::inputs(&c.checked, &BTreeMap::new(), &BTreeMap::new());
    let (g0, g1, _b) = runner.bind(d, &Frame::default(), [1, 1], &values, &[], &bufs);
    let mut enc = d.create_command_encoder(&Default::default());
    runner.dispatch(&mut enc, c.checked.op.elements, &(g0, g1), None);
    enc.copy_buffer_to_buffer(&out, 0, &back, 0, u64::from(n) * 4);
    device.queue.submit(
        [enc.finish()]
            .into_iter()
            .chain(deep_gpu::readback::to_host(&device.device)),
    );
    back.slice(..).map_async(wgpu::MapMode::Read, |_| {});
    let _ = deep_gpu::wait::poll(d, "runner::dispatch");
    let words = back
        .slice(..)
        .get_mapped_range()
        .map(|v| {
            v.as_chunks::<4>()
                .0
                .iter()
                .map(|b| u32::from_le_bytes(*b))
                .collect()
        })
        .unwrap_or_default();
    back.unmap();
    words
}

pub(crate) fn stage_key(id: &str, windowed: bool) -> String {
    match windowed {
        true => format!("{id}#windowed"),
        false => id.to_string(),
    }
}
