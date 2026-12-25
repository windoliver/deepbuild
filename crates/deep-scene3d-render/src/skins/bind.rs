use std::collections::BTreeMap;

use deep_canvas_effects::graph::{self, From};
use deep_canvas_effects::{check, emit, interp, module};
use deep_canvas_scene3d::scene::{Solid, SolidOp};

use crate::buffer_entry;

const STEPS: &str = include_str!("bind.wgsl");
const BEFORE_PALETTE: &str = "    let p = vec4<f32>(bp, 1.0);";
const FRAME: &str = "@group(9) @binding(0) var<uniform> op_frame: OpFrame;";
const AFTER_SKIN: &str = "    if params.counts.y == 1u {";

fn call(after_skin: bool) -> &'static str {
    match after_skin {
        false => "    op_bind_steps(k, &bp, &bn, &bt);\n",
        true => "    var sp = vec3<f32>(skinned[o], skinned[o + 1u], skinned[o + 2u]);\n    var sn = vec3<f32>(skinned[o + 3u], skinned[o + 4u], skinned[o + 5u]);\n    var st = vec3<f32>(skinned[o + TANGENT], skinned[o + TANGENT + 1u], skinned[o + TANGENT + 2u]);\n    op_bind_steps(k, &sp, &sn, &st);\n    skinned[o] = sp.x;\n    skinned[o + 1u] = sp.y;\n    skinned[o + 2u] = sp.z;\n    skinned[o + 3u] = sn.x;\n    skinned[o + 4u] = sn.y;\n    skinned[o + 5u] = sn.z;\n",
    }
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct State {
    t: u64,
    seed: u32,
    matrices: Vec<f32>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Raised {
    pub op: String,
    pub item: String,
    pub t: f64,
    pub clamped: bool,
    pub vertex: Option<u32>,
}

pub(crate) struct Steps {
    pub key: u64,
    pub op: String,
    pub t: f64,
    pipeline: wgpu::ComputePipeline,
    pub group0: wgpu::BindGroup,
    group1: wgpu::BindGroup,
    frame: wgpu::Buffer,
    bones: wgpu::Buffer,
    bone_ranges: Vec<[f64; 2]>,
    flags: wgpu::Buffer,
    pub bound: wgpu::Buffer,
    pub reports: bool,
}

pub(crate) fn wanted(s: &Solid) -> Option<&SolidOp> {
    s.skin.as_ref()?;
    s.op.as_ref()
        .filter(|o| deep_canvas_scene3d::skinning::bind::in_bind_space(o))
}

fn storage(read_only: bool) -> wgpu::BufferBindingType {
    wgpu::BufferBindingType::Storage { read_only }
}

fn layout(
    d: &wgpu::Device,
    label: &str,
    kinds: &[(u32, wgpu::BufferBindingType)],
) -> wgpu::BindGroupLayout {
    let entries: Vec<wgpu::BindGroupLayoutEntry> = (kinds.iter())
        .map(|(b, ty)| buffer_entry(*b, wgpu::ShaderStages::COMPUTE, *ty))
        .collect();
    d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some(label),
        entries: &entries,
    })
}

fn group(
    d: &wgpu::Device,
    layout: &wgpu::BindGroupLayout,
    buffers: &[(u32, &wgpu::Buffer)],
) -> wgpu::BindGroup {
    let entries: Vec<wgpu::BindGroupEntry> = (buffers.iter())
        .map(|(binding, b)| wgpu::BindGroupEntry {
            binding: *binding,
            resource: b.as_entire_binding(),
        })
        .collect();
    d.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("scene3d preskin vertex steps"),
        layout,
        entries: &entries,
    })
}

fn held(x: f64, [lo, hi]: [f64; 2]) -> f32 {
    let x = if x.is_finite() { x } else { 0.0 };
    x.max(lo).min(hi) as f32
}

fn attributes(c: &check::Checked, s: &Solid, vertices: usize) -> Vec<[f32; 4]> {
    let mesh = s.skin.as_ref().map(|k| &k.mesh);
    let mut out = Vec::new();
    for input in c.op.inputs.values().filter(|i| i.bind_read()) {
        let From::Attribute { name, lanes, .. } = &input.from else {
            continue;
        };
        let lane = |k: usize| {
            let held = mesh.and_then(|m| match (k, *lanes) {
                (0, 1) => m.attributes.get(name.as_str()),
                _ => m
                    .attributes
                    .get(&format!("{name}.{}", ["x", "y", "z", "w"][k])),
            });
            held.cloned().unwrap_or_default()
        };
        let columns: Vec<Vec<f64>> = (0..usize::from(*lanes).min(4)).map(lane).collect();
        let range = input.bind_range().unwrap_or([0.0; 2]);
        out.extend((0..vertices).map(|v| {
            let mut row = [0.0f32; 4];
            for (k, c) in columns.iter().enumerate() {
                row[k] = held(c.get(v).copied().unwrap_or(0.0), range);
            }
            row
        }));
    }
    if out.is_empty() {
        out.push([0.0; 4]);
    }
    out
}

impl Steps {
    pub(crate) fn new(
        device: &deep_gpu::device::Device,
        (s, o, planted): (&Solid, &SolidOp, super::Planted),
        stock: [&wgpu::Buffer; 8],
        vertices: u32,
    ) -> Result<Steps, String> {
        let d = &device.device;
        let item = module::operator_of(&o.id, &o.item).ok_or("not a gpu.material@1 item")?;
        let checked = graph::read(&item)
            .and_then(|op| check::check_with(&op, crate::op::check_options(o)))
            .map_err(|issues| {
                let first = issues
                    .first()
                    .map_or(String::new(), |i| format!("{}: {}", i.code, i.message));
                format!("the operator check refuses it: {first}")
            })?;
        let options = emit::Options {
            uniform_scale: planted.unscaled,
            ..Default::default()
        };
        let at = match planted.after_skin {
            true => AFTER_SKIN,
            false => BEFORE_PALETTE,
        };
        let snippet = emit::material(&checked, options, [9, 1]);
        if !snippet.contains(FRAME) || !super::SOURCE.contains(at) {
            return Err("the pre-skin's or the emitter's text moved".into());
        }
        let snippet = snippet.replace(FRAME, "").replace(emit::BIND_STUBS, "");
        let steps = emit::vertex::bind(&checked, options)?;
        let moves = checked.op.outputs.contains_key(graph::VERTEX_OFFSET);
        let turns = checked.op.outputs.contains_key(graph::VERTEX_NORMAL) && !planted.unturned;
        let keeps = !planted.invalid_written;
        let source = format!(
            "{}\n{snippet}\n{steps}\nconst OP_BIND_MOVES: bool = {moves};\nconst OP_BIND_TURNS: bool = {turns};\nconst OP_KEEPS_NORMAL: bool = {keeps};\nconst OP_OFFSET_MAX: f32 = {:?};\n{STEPS}",
            super::SOURCE.replacen(at, &format!("{}{at}", call(planted.after_skin)), 1),
            checked.op.offset_max.unwrap_or(0.0) as f32,
        );
        let read = storage(true);
        let stock_layout = layout(
            d,
            "scene3d preskin",
            &[
                (0, wgpu::BufferBindingType::Uniform),
                (1, read),
                (2, read),
                (3, read),
                (4, read),
                (5, storage(false)),
                (6, read),
                (7, read),
            ],
        );
        let steps_layout = layout(
            d,
            "scene3d preskin vertex steps",
            &[
                (0, wgpu::BufferBindingType::Uniform),
                (100, wgpu::BufferBindingType::Uniform),
                (101, read),
                (102, read),
                (103, storage(false)),
                (104, storage(false)),
            ],
        );
        let scope = crate::op::pushed(d);
        let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("scene3d preskin vertex steps"),
            source: wgpu::ShaderSource::Wgsl(source.into()),
        });
        let pipeline_layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("scene3d preskin vertex steps"),
            bind_group_layouts: &[Some(&stock_layout), Some(&steps_layout)],
            immediate_size: 0,
        });
        let pipeline = d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
            label: Some("scene3d preskin vertex steps"),
            layout: Some(&pipeline_layout),
            module: &module,
            entry_point: Some("preskin"),
            compilation_options: Default::default(),
            cache: None,
        });
        if let Some(e) = scope.and_then(|s| crate::op::block_on(s.pop())) {
            return Err(format!("the device rejects its vertex steps: {e}"));
        }
        let made = |label, size: u64, usage| {
            d.create_buffer(&wgpu::BufferDescriptor {
                label: Some(label),
                size,
                usage,
                mapped_at_creation: false,
            })
        };
        let copied = wgpu::BufferUsages::COPY_DST;
        let values = interp::inputs(&checked, &BTreeMap::new(), &BTreeMap::new());
        let inputs = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("scene3d preskin vertex steps inputs"),
            contents: &emit::input_bytes(&checked, &values),
            usage: wgpu::BufferUsages::UNIFORM,
        });
        let attrs = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("scene3d preskin vertex steps attributes"),
            contents: bytemuck::cast_slice(&attributes(&checked, s, vertices as usize)),
            usage: wgpu::BufferUsages::STORAGE,
        });
        let bone_ranges: Vec<[f64; 2]> = (checked.op.inputs.values())
            .filter(|i| matches!(i.from, From::Bone { .. }))
            .filter_map(graph::Input::bind_range)
            .collect();
        let frame = made(
            "scene3d preskin vertex steps frame",
            16,
            wgpu::BufferUsages::UNIFORM | copied,
        );
        let bones = made(
            "scene3d preskin vertex steps bones",
            bone_ranges.len().max(1) as u64 * 64,
            wgpu::BufferUsages::STORAGE | copied,
        );
        let flags = made(
            "scene3d preskin vertex steps flags",
            8,
            wgpu::BufferUsages::STORAGE | copied | wgpu::BufferUsages::COPY_SRC,
        );
        let bound = made(
            "scene3d preskin bind positions",
            u64::from(vertices.max(1)) * 24,
            wgpu::BufferUsages::STORAGE,
        );
        let group0 = group(
            d,
            &stock_layout,
            &stock
                .iter()
                .enumerate()
                .map(|(k, b)| (k as u32, *b))
                .collect::<Vec<_>>(),
        );
        let group1 = group(
            d,
            &steps_layout,
            &[
                (0, &inputs),
                (100, &frame),
                (101, &bones),
                (102, &attrs),
                (103, &flags),
                (104, &bound),
            ],
        );
        Ok(Steps {
            key: crate::op::key(o),
            op: o.id.clone(),
            t: o.t,
            pipeline,
            group0,
            group1,
            frame,
            bones,
            bone_ranges,
            flags,
            bound,
            reports: moves || turns,
        })
    }

    pub(crate) fn state(&self, s: &Solid) -> State {
        let (t, seed) = s.op.as_ref().map_or((0.0, 0), |o| {
            (
                o.t,
                deep_canvas_effects::surface::item_seed(o.doc_seed, &s.id),
            )
        });
        let matrices: Vec<f32> = (s.skin.iter().flat_map(|k| k.bones.iter()))
            .zip(&self.bone_ranges)
            .flat_map(|(m, &range)| {
                (0..4).flat_map(move |j| {
                    let w = if j == 3 { 1.0 } else { 0.0 };
                    [m[0][j], m[1][j], m[2][j], w].map(|x| held(x, range))
                })
            })
            .collect();
        State {
            t: t.to_bits(),
            seed,
            matrices,
        }
    }

    pub(crate) fn upload(&mut self, queue: &wgpu::Queue, state: &State, vertices: u32) {
        self.t = f64::from_bits(state.t);
        let t = self.t as f32;
        let frame = [t.to_bits(), state.seed, vertices, 0];
        deep_gpu::alloc::outside(|| {
            queue.write_buffer(&self.frame, 0, bytemuck::cast_slice(&frame));
            queue.write_buffer(&self.flags, 0, bytemuck::cast_slice(&[0u32, u32::MAX]));
            if !state.matrices.is_empty() {
                queue.write_buffer(&self.bones, 0, bytemuck::cast_slice(&state.matrices));
            }
        });
    }

    pub(crate) fn dispatch(&self, pass: &mut wgpu::ComputePass<'_>, vertices: u32) {
        use deep_gpu::degradations::Pipelined as _;
        pass.uses(&self.pipeline);
        pass.set_bind_group(0, &self.group0, &[]);
        pass.set_bind_group(1, &self.group1, &[]);
        pass.dispatch_workgroups(vertices.div_ceil(super::WORKGROUP).max(1), 1, 1);
    }

    pub(crate) fn raised(&self, device: &deep_gpu::device::Device, item: &str) -> Option<Raised> {
        if !self.reports {
            return None;
        }
        let bytes = crate::read_back(
            device,
            "scene3d preskin vertex steps flags",
            8,
            |e, staging| e.copy_buffer_to_buffer(&self.flags, 0, staging, 0, 8),
        )?;
        let word =
            |k: usize| u32::from_le_bytes([bytes[k], bytes[k + 1], bytes[k + 2], bytes[k + 3]]);
        let first = word(4);
        let raised = Raised {
            op: self.op.clone(),
            item: item.to_string(),
            t: self.t,
            clamped: word(0) != 0,
            vertex: (first != u32::MAX).then_some(first),
        };
        (raised.clamped || raised.vertex.is_some()).then_some(raised)
    }
}
