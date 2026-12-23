//! Material operators in the 3D renderer (issue #429; canvas primitives: GPU operator, Operator
//! output): a solid whose material names a `gpu.material@1` draws through a pipeline of its own,
//! compiled once per operator when a scene that holds it is prepared, whose fragment stage runs
//! the core's WGSL for the checked operator and lays its outputs over the material's values.

use std::collections::BTreeMap;
use std::hash::{Hash, Hasher};
use std::sync::Arc;

use deep_canvas_effects::graph::{From, Ty};
use deep_canvas_effects::{check, emit, graph, interp, module};
use deep_canvas_scene3d::scene::SolidOp;

use crate::{buffer_entry, culled, draw_pipeline, mesh_buffers, target, IDS, IDS_MS};

fn op_blend_pipeline(
    d: &deep_gpu::counted::Wgpu,
    samples: u32,
    linear: wgpu::TextureFormat,
    module: &wgpu::ShaderModule,
    layout: &wgpu::PipelineLayout,
    forward_z: bool,
    after_resolve: bool,
) -> wgpu::RenderPipeline {
    let (samples, ids) = if after_resolve {
        (1, IDS)
    } else {
        (samples, IDS_MS)
    };
    let depth = wgpu::DepthStencilState {
        depth_write_enabled: Some(false),
        ..crate::forward_draw::nearest(forward_z)
    };
    let targets = [
        target(linear, Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING)),
        Some(wgpu::ColorTargetState {
            format: ids,
            blend: None,
            write_mask: wgpu::ColorWrites::empty(),
        }),
    ];
    culled(
        d,
        samples,
        "scene3d material operator see-through",
        Some(layout),
        module,
        ("mesh_vs", &mesh_buffers()),
        Some(("op_mesh_fs", &targets)),
        Some(depth),
        None,
    )
}

/// The bind group the operator's inputs take, after the frame, the lights and ambient occlusion:
/// the texture maps' (#423), at bindings after theirs.
const INPUTS_GROUP: u32 = 3;
const INPUTS_BINDING: u32 = 1 + 2 * crate::maps::SLOTS as u32;
/// A group no layout holds: the operator's frame there becomes a private the entry fills.
const FRAME_GROUP: u32 = 9;
pub(crate) const OVERLAY: &str = concat!(
    include_str!("op_slabs.wgsl"),
    include_str!("op_overlay.wgsl")
);
const ENTRY: &str = include_str!("op.wgsl");
const ENTRIES: &str = include_str!("op_entries.wgsl");
const OFFSET_ENTRIES: &str = include_str!("op_offset.wgsl");
const MOVED: &str = include_str!("op_vertex.wgsl");
const STILL: &str = "fn op_note_clamped(in: MeshOut) {}\n";
const BOUND: &str = include_str!("op_bound.wgsl");
const POSED_LOCAL: &str =
    "    out.local = vec3<f32>(op_bound[b], op_bound[b + 1u], op_bound[b + 2u]);\n";

/// What one of a material operator's texture inputs binds (#431): an image by its hash, decoded
/// as a map is with its mips, or the copy of the opaque scene `backdrop` reads.
#[derive(Clone, Debug, PartialEq)]
pub(crate) enum TexIn {
    Asset(String),
    Backdrop,
    Layers(Vec<String>),
}

type Words = Arc<Vec<u32>>;

/// One material operator on the GPU: its pipeline, and its group's layout and inputs, which
/// bind with each solid's maps.
pub(crate) struct MatOp {
    pub pipeline: wgpu::RenderPipeline,
    /// Its pipeline as a see-through part draws it, blending over what's behind (#431), at the
    /// frame's samples, and after the resolve at one, as the parts after the opaque copy draw.
    pub blend: wgpu::RenderPipeline,
    pub blend_late: wgpu::RenderPipeline,
    /// A fade's depth pass and its color where that depth is equal, through it (#432).
    pub fade: [wgpu::RenderPipeline; 2],
    /// Its depth pipeline for a shadow map, when it writes its coverage (#446).
    pub shadow: Option<[wgpu::RenderPipeline; 2]>,
    pub colored: Option<wgpu::RenderPipeline>,
    /// Its pipelines as a transmissive part draws it and as a subsurface part's share takes it
    /// (#486), each made the first time a prepared scene holds such a part.
    pub glass: Option<wgpu::RenderPipeline>,
    pub share: Option<wgpu::RenderPipeline>,
    module: wgpu::ShaderModule,
    pipeline_layout: wgpu::PipelineLayout,
    pub layout: wgpu::BindGroupLayout,
    /// Its texture inputs in binding order, after its uniform and sampler.
    pub textures: Vec<TexIn>,
    pub(crate) buffer: wgpu::Buffer,
    sampler: wgpu::Sampler,
    /// With a light response (#485): the flag its returns raise when one is negative or not
    /// finite, bound after its textures.
    pub range: Option<wgpu::Buffer>,
    pub offset_max: Option<f64>,
    clocked: bool,
    clamped: Option<wgpu::Buffer>,
    bound: Option<wgpu::Buffer>,
    id: String,
    arrays: Vec<(String, wgpu::Buffer, Option<Words>)>,
    pub checked: check::Checked,
}

pub(crate) fn words(s: &deep_canvas_scene3d::scene::Solid) -> [u32; 4] {
    s.op.as_ref().map_or([0; 4], |o| {
        let alpha = s.material().map_or(1.0, |m| m.base[3]);
        let opacity = if alpha > 0.0 {
            (s.alpha / alpha).min(1.0)
        } else {
            1.0
        };
        [
            (o.t as f32).to_bits(),
            deep_canvas_effects::surface::item_seed(o.doc_seed, &s.id),
            (opacity as f32).to_bits(),
            0,
        ]
    })
}

impl MatOp {
    pub fn aov(&self, d: &deep_gpu::counted::Wgpu, forward_z: bool) -> wgpu::RenderPipeline {
        crate::aov::pipeline(
            &d.programs(),
            &self.module,
            &self.pipeline_layout,
            forward_z,
            None,
            "op_aov_fs",
        )
    }

    pub fn arrays(&self) -> impl Iterator<Item = &wgpu::Buffer> {
        self.arrays.iter().map(|(_, b, _)| b)
    }

    /// Its inputs as entries after the maps' own: `views` one per texture input, in order.
    pub fn entries<'a>(&'a self, views: &[&'a wgpu::TextureView]) -> Vec<wgpu::BindGroupEntry<'a>> {
        let mut out = vec![
            wgpu::BindGroupEntry {
                binding: INPUTS_BINDING,
                resource: self.buffer.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: INPUTS_BINDING + 1,
                resource: wgpu::BindingResource::Sampler(&self.sampler),
            },
        ];
        for (k, v) in views.iter().enumerate() {
            out.push(wgpu::BindGroupEntry {
                binding: INPUTS_BINDING + 2 + k as u32,
                resource: wgpu::BindingResource::TextureView(v),
            });
        }
        let mut at = INPUTS_BINDING + 2 + self.textures.len() as u32;
        for (_, b, _) in &self.arrays {
            out.push(wgpu::BindGroupEntry {
                binding: at,
                resource: b.as_entire_binding(),
            });
            at += 1;
        }
        for (k, b) in [&self.range, &self.clamped, &self.bound]
            .into_iter()
            .enumerate()
        {
            if let Some(b) = b {
                out.push(wgpu::BindGroupEntry {
                    binding: at + k as u32,
                    resource: b.as_entire_binding(),
                });
            }
        }
        out
    }

    pub fn write_arrays(
        &mut self,
        queue: &wgpu::Queue,
        arrays: &BTreeMap<String, deep_canvas_scene3d::scene::OpArray>,
    ) {
        for (name, buffer, held) in &mut self.arrays {
            let Some(a) = arrays.get(&format!("{}/{name}", self.id)) else {
                continue;
            };
            let whole = [[0, a.words.len() as u32]];
            let is = |w: &Words| held.as_ref().is_some_and(|h| Arc::ptr_eq(h, w));
            let ranges: &[[u32; 2]] = if is(&a.words) {
                &[]
            } else if a.since.as_ref().is_some_and(is) {
                &a.ranges
            } else {
                &whole
            };
            *held = Some(Arc::clone(&a.words));
            for &[start, end] in ranges {
                let words = &a.words[start as usize..(end as usize).min(a.words.len())];
                let bytes: Vec<u8> = words.iter().flat_map(|w| w.to_le_bytes()).collect();
                deep_gpu::alloc::outside(|| {
                    queue.write_buffer(buffer, u64::from(start) * 4, &bytes)
                });
            }
        }
    }

    pub fn reports(&self) -> bool {
        self.range.is_some() || self.clamped.is_some()
    }

    pub fn grows(&self, planted: &crate::Planted) -> Option<f64> {
        let g = self.offset_max?;
        Some(if planted.cull_ignores_offset_max {
            0.0
        } else {
            g
        })
    }

    /// Clears its light responses' range flag before a frame (#485).
    pub fn clear_range(&self, queue: &wgpu::Queue) {
        for b in [&self.range, &self.clamped].into_iter().flatten() {
            deep_gpu::alloc::outside(|| queue.write_buffer(b, 0, &[0; 4]));
        }
    }

    /// Whether a light response of its returned a negative or non-finite value in the frame
    /// just drawn: its flag, read back.
    pub fn range_raised(&self, device: &deep_gpu::device::Device) -> bool {
        raised(device, self.range.as_ref(), "scene3d light response range")
    }

    pub fn clamped_raised(&self, device: &deep_gpu::device::Device) -> bool {
        raised(
            device,
            self.clamped.as_ref(),
            "scene3d vertex offset clamped",
        )
    }

    /// Whether it reads the opaque scene's copy.
    pub fn reads_backdrop(&self) -> bool {
        self.textures.contains(&TexIn::Backdrop)
    }

    /// Makes its glass pipeline, or its share pipeline with `share`, unless it has it; whether
    /// it made one.
    pub fn make(
        &mut self,
        d: &deep_gpu::counted::Wgpu,
        samples: u32,
        linear: wgpu::TextureFormat,
        forward_z: bool,
        share: bool,
    ) -> bool {
        let programs = d.programs();
        let d = &programs;
        if share && self.share.is_none() {
            self.share = Some(crate::sss::share_pipeline(
                d,
                samples,
                &self.pipeline_layout,
                &self.module,
                "op_sss_fs",
            ));
            return true;
        }
        if !share && self.glass.is_none() {
            let planted = crate::Planted {
                forward_z,
                ..Default::default()
            };
            let glass = usize::from(crate::GLASS);
            self.glass = Some(crate::shaded_clear_pipeline(
                d,
                samples,
                linear,
                &self.module,
                &self.pipeline_layout,
                &planted,
                glass,
                true,
                "op_glass_fs",
            ));
            return true;
        }
        false
    }
}

fn raised(device: &deep_gpu::device::Device, flag: Option<&wgpu::Buffer>, label: &str) -> bool {
    let Some(flag) = flag else {
        return false;
    };
    crate::read_back(device, label, 4, |e, staging| {
        e.copy_buffer_to_buffer(flag, 0, staging, 0, 4);
    })
    .is_some_and(|b| b[..4] != [0; 4])
}

pub const SCENE_FRAGMENT_SAMPLED_TEXTURES: u32 = 16;
pub const SCENE_FRAGMENT_STORAGE_BUFFERS: u32 = 8;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct FragmentBindings {
    pub sampled_textures: u32,
    pub storage_buffers: u32,
}

impl FragmentBindings {
    fn with(textures: usize, arrays: usize, flags: [bool; 2]) -> FragmentBindings {
        FragmentBindings {
            sampled_textures: SCENE_FRAGMENT_SAMPLED_TEXTURES + textures as u32,
            storage_buffers: SCENE_FRAGMENT_STORAGE_BUFFERS
                + arrays as u32
                + flags.map(u32::from).iter().sum::<u32>(),
        }
    }

    fn past(&self, limits: &wgpu::Limits) -> bool {
        self.sampled_textures > limits.max_sampled_textures_per_shader_stage
            || self.storage_buffers > limits.max_storage_buffers_per_shader_stage
    }
}

pub fn fragment_bindings(op: &SolidOp) -> Option<FragmentBindings> {
    let item = module::operator_of(&op.id, &op.item)?;
    let checked = graph::read(&item)
        .and_then(|o| check::check_with(&o, check_options(op)))
        .ok()?;
    (checked.op.kind == graph::Kind::Material).then(|| {
        FragmentBindings::with(
            checked.textures.len(),
            checked.storage_inputs.len(),
            flags(&checked),
        )
    })
}

pub(crate) fn check_options(op: &SolidOp) -> check::CheckOptions {
    check::CheckOptions {
        wide_fetches: op.wide_fetches,
        ..Default::default()
    }
}

fn flags(c: &check::Checked) -> [bool; 2] {
    [
        !c.responses.is_empty(),
        c.op.outputs.contains_key(emit::vertex::OUTPUT),
    ]
}

/// What a solid's operator is keyed by: its item as the operator check reads it, so equal
/// operators share one pipeline. Never 0, which the solids without one take.
pub(crate) fn key(op: &SolidOp) -> u64 {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    op.id.hash(&mut h);
    op.item.to_string().hash(&mut h);
    op.wide_fetches.hash(&mut h);
    h.finish() | 1
}

pub(crate) fn key_on(op: &SolidOp, shape: deep_canvas_scene3d::scene::Shape) -> u64 {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    key(op).hash(&mut h);
    format!("{shape:?}").hash(&mut h);
    h.finish() | 1
}

/// Whether an operator's coverage reads t, so a shadow map it casts into is keyed by t (Light
/// policy: local shadows); with `any_t`, the planted wrong program's question, whether it reads t
/// at all. `false` for an operator that doesn't read as one.
pub(crate) fn coverage_moves(op: &SolidOp, any_t: bool) -> bool {
    fn refs(a: &graph::Arg, out: &mut Vec<String>) {
        if let graph::Arg::Ref(name, _) = a {
            out.push(name.clone());
        }
    }
    let Some(o) = module::operator_of(&op.id, &op.item).and_then(|i| graph::read(&i).ok()) else {
        return false;
    };
    let time = |name: &str| {
        o.inputs
            .get(name)
            .is_some_and(|i| matches!(i.from, From::Time))
            || o.steps.get(name).is_some_and(|s| s.op == "t@1")
    };
    if !any_t {
        // What decides its coverage: its alpha, its discards' conditions and its vertex offset.
        let mut todo = Vec::new();
        for a in ["alpha", graph::VERTEX_OFFSET]
            .iter()
            .filter_map(|k| o.outputs.get(*k))
        {
            refs(a, &mut todo);
        }
        let discards = o.steps.iter().filter(|(_, s)| s.op == "discard_if@1");
        todo.extend(discards.map(|(name, _)| name.clone()));
        let mut seen = std::collections::BTreeSet::new();
        while let Some(name) = todo.pop() {
            if !seen.insert(name.clone()) {
                continue;
            }
            if time(&name) {
                return true;
            }
            if let Some(step) = o.steps.get(&name) {
                step.args.values().for_each(|a| refs(a, &mut todo));
                todo.extend(step.when.clone());
            }
        }
        return false;
    }
    check::reads_time(&o)
}

/// Whether `op` changes nothing its part shades with (#485): no step, no output and no light
/// response of its own, such as an operator that names only the defaults core.light@1 and
/// core.ambient@1; its part draws as its material's own.
pub(crate) fn changes_nothing(op: &SolidOp, preskinned: bool) -> bool {
    module::operator_of(&op.id, &op.item)
        .and_then(|i| graph::read(&i).ok())
        .is_some_and(|o| match preskinned {
            true => {
                let moved = [graph::VERTEX_OFFSET, graph::VERTEX_NORMAL];
                o.responses.is_empty()
                    && !check::discards(&o)
                    && o.outputs.keys().all(|k| moved.contains(&k.as_str()))
            }
            false => o.steps.is_empty() && o.outputs.is_empty() && o.responses.is_empty(),
        })
}

/// Whether a solid's material operator reads the opaque scene's copy (#431).
pub fn reads_backdrop(op: &SolidOp) -> bool {
    module::operator_of(&op.id, &op.item)
        .and_then(|i| graph::read(&i).ok())
        .is_some_and(|o| module::backdrop_step(&o.steps).is_some())
}

/// scene3d.wgsl's lines a material operator's light responses replace (#485): its defaults'
/// stubs, from this line to [`STUBS_END`].
const STUBS: &str = "// RESPONSES:";
const STUBS_END: &str = "// END RESPONSES";

/// What a response's return adds to the light loop (#485; Operator output: light response): as it
/// is, or, with a negative or non-finite component, 0 with the operator's range flag raised.
const ANSWERED: &str = "fn answered(c: vec3<f32>) -> vec3<f32> {
    let bits = bitcast<vec3<u32>>(c) & vec3<u32>(0x7f800000u);
    if all(bits != vec3<u32>(0x7f800000u)) && all(c >= vec3<f32>(0.0)) {
        return c;
    }
    atomicStore(&op_range, 1u);
    return vec3<f32>(0.0);
}
";

/// scene3d.wgsl with `c`'s light responses in place of the defaults' stubs, its range flag at
/// `binding` of the operator's group; as it is for an operator with none.
fn answering(scene: &str, c: &check::Checked, binding: u32) -> Result<String, String> {
    if c.responses.is_empty() {
        return Ok(scene.into());
    }
    let (Some(a), Some(b)) = (scene.find(STUBS), scene.find(STUBS_END)) else {
        return Err("scene3d.wgsl's response stubs moved".into());
    };
    let mut text = format!(
        "@group({INPUTS_GROUP}) @binding({binding}) var<storage, read_write> op_range: atomic<u32>;\n{ANSWERED}"
    );
    for (name, port) in [("light", "LightIn"), ("ambient", "AmbientIn")] {
        let has = c.responses.contains_key(name);
        let body = if has {
            format!("answered(op_{name}(a))")
        } else {
            "vec3<f32>(0.0)".into()
        };
        text.push_str(&format!(
            "const HAS_{}: bool = {has};\nfn response_{name}(a: {port}) -> vec3<f32> {{\n    return {body};\n}}\n",
            name.to_uppercase()
        ));
    }
    Ok(format!("{}{text}{}", &scene[..a], &scene[b..]))
}

/// A light's `light_hash` for a light response (#485): its ID's bytes folded through the CPU's
/// fixed hash, as [`deep_canvas_effects::surface::item_seed`] keys a solid, with no document seed, so a light keeps its hash in
/// every document.
pub(crate) fn light_hash(id: &str) -> u32 {
    id.bytes()
        .fold(interp::hash1(0), |h, b| interp::hash1(h ^ u32::from(b)))
}

pub(crate) fn read(
    op: &SolidOp,
    flattening: check::Flattening,
) -> Result<(check::Checked, Vec<TexIn>), String> {
    let item = module::operator_of(&op.id, &op.item).ok_or("not a gpu.material@1 item")?;
    let refused = |issues: Vec<graph::Issue>| {
        let first = issues
            .first()
            .map_or(String::new(), |i| format!("{}: {}", i.code, i.message));
        format!("the operator check refuses it: {first}")
    };
    let options = check::CheckOptions {
        flattening,
        ..check_options(op)
    };
    let checked = graph::read(&item)
        .and_then(|o| check::check_with(&o, options))
        .map_err(refused)?;
    if checked.op.kind != graph::Kind::Material {
        return Err("not a material operator".into());
    }
    let texture_of = |from: &From| match from {
        From::Asset(sha) => Some(TexIn::Asset(sha.clone())),
        From::Layers(shas) => Some(TexIn::Layers(shas.clone())),
        From::Target { op, output } if op == "core" && output == "backdrop" => {
            Some(TexIn::Backdrop)
        }
        _ => None,
    };
    if let Some((name, _)) = checked.op.inputs.iter().find(|(_, i)| {
        (matches!(i.ty, Ty::Storage(..)) && !matches!(i.from, From::Array { .. }))
            || matches!(i.ty, Ty::Tex3(_))
            || matches!(i.from, From::Storage { .. })
            || (matches!(i.from, From::Target { .. }) && texture_of(&i.from).is_none())
    }) {
        return Err(format!(
            "input {name}: a material operator's storage and target inputs don't draw in 3D yet"
        ));
    }
    let lobe_key = |n: &str, t: TexIn| match t {
        TexIn::Asset(sha) if op.lobe_inputs => {
            TexIn::Asset(deep_canvas_scene3d::light::lobe_texels(&sha, n).unwrap_or(sha))
        }
        t => t,
    };
    let textures: Vec<TexIn> = checked
        .textures
        .iter()
        .filter_map(|n| texture_of(&checked.op.inputs[n].from).map(|t| lobe_key(n, t)))
        .collect();
    Ok((checked, textures))
}

/// Checks and compiles `op` into the renderer's solid pipeline: `scene` is scene3d.wgsl, `groups`
/// the frame's, the lights' and ambient occlusion's layouts. Refused with the reason when the
/// operator check refuses it, it reads a texture or storage (which land with the 3D frame's
/// targets), or the device rejects its pipeline.
#[allow(clippy::too_many_arguments)]
pub(crate) fn compile(
    d: &deep_gpu::counted::Wgpu,
    scene: &str,
    groups: [&wgpu::BindGroupLayout; 4],
    planted: &crate::Planted,
    options: emit::Options,
    samples: u32,
    linear: wgpu::TextureFormat,
    (op, bound): (&SolidOp, Option<&wgpu::Buffer>),
) -> Result<MatOp, String> {
    let programs = d.programs();
    let d = &programs;
    let forward_z = planted.forward_z;
    let (checked, textures) = read(op, planted.flattening)?;
    let [responds, moves] = flags(&checked);
    let moves = moves && bound.is_none();
    let arrays = &checked.storage_inputs;
    let needs = FragmentBindings::with(textures.len(), arrays.len(), [responds, moves]);
    let limits = d.limits();
    if needs.past(&limits) {
        return Err(format!(
            "its fragment stage binds {} sampled textures and {} storage buffers with the scene's, past the device's {} and {}",
            needs.sampled_textures,
            needs.storage_buffers,
            limits.max_sampled_textures_per_shader_stage,
            limits.max_storage_buffers_per_shader_stage
        ));
    }
    let snippet = emit::material(&checked, options, [FRAME_GROUP, INPUTS_GROUP]);
    let frame = format!("@group({FRAME_GROUP}) @binding(0) var<uniform> op_frame: OpFrame;");
    if !snippet.contains(&frame) {
        return Err("the emitter's frame binding moved".into());
    }
    // Its inputs move after the maps' bindings, which share the group: the uniform, the
    // sampler, then each texture.
    let mut snippet = snippet.replace(&frame, "");
    let mut decls = vec![
        "var<uniform> op_inputs".to_string(),
        "var op_smp".to_string(),
    ];
    decls.extend(checked.textures.iter().map(|n| format!("var in_{n}")));
    decls.extend(arrays.iter().map(|n| format!("var<storage, read> in_{n}")));
    for (k, decl) in decls.iter().enumerate() {
        let at = format!("@group({INPUTS_GROUP}) @binding({k}) {decl}");
        if !snippet.contains(&at) {
            return Err("the emitter's input bindings moved".into());
        }
        snippet = snippet.replace(
            &at,
            &format!(
                "@group({INPUTS_GROUP}) @binding({}) {decl}",
                INPUTS_BINDING + k as u32
            ),
        );
    }
    // Its light responses beside its own function, in place of the defaults' stubs (#485).
    let answers = emit::responses(&checked, options, &snippet);
    let range_at = INPUTS_BINDING + 2 + (textures.len() + arrays.len()) as u32;
    let scene = answering(scene, &checked, range_at)?;
    let moved = match emit::vertex::offset(&checked, options).filter(|_| moves) {
        Some(f) => format!(
            "@group({INPUTS_GROUP}) @binding({}) var<storage, read_write> op_clamped: atomic<u32>;\nconst OP_OFFSET_MAX: f32 = {:?};\nconst OP_AT_REST: bool = {};\n{f}{MOVED}",
            range_at + 1,
            checked.op.offset_max.unwrap_or(0.0) as f32,
            planted.ids_without_offset
        ),
        None => STILL.into(),
    };
    let scene = match moves || bound.is_some() {
        true => scene.replacen("fn mesh_vs(", "fn rest_mesh_vs(", 1),
        false => scene,
    };
    let moved = match bound {
        Some(_) => format!(
            "{moved}@group({INPUTS_GROUP}) @binding({}) var<storage, read> op_bound: array<f32>;\n{}",
            range_at + 2,
            match planted.skins.posed_bind {
                true => BOUND.replace(POSED_LOCAL, ""),
                false => BOUND.into(),
            }
        ),
        None => moved,
    };
    let entries = match checked.op.outputs.contains_key(graph::DEPTH_OFFSET) {
        true => OFFSET_ENTRIES,
        false => ENTRIES,
    };
    let depth_max = checked.op.depth_max.unwrap_or(0.0) as f32;
    let source = format!(
        "{scene}\n{snippet}\n{answers}\nconst OP_DEPTH_MAX: f32 = {depth_max:?};\n{OVERLAY}\n{ENTRY}\n{entries}\n{moved}"
    );
    let seen = match moves {
        true => wgpu::ShaderStages::VERTEX_FRAGMENT,
        false => wgpu::ShaderStages::FRAGMENT,
    };
    let mut entries = crate::maps::layout_entries();
    entries.push(buffer_entry(
        INPUTS_BINDING,
        seen,
        wgpu::BufferBindingType::Uniform,
    ));
    entries.push(wgpu::BindGroupLayoutEntry {
        binding: INPUTS_BINDING + 1,
        visibility: seen,
        ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
        count: None,
    });
    for (k, t) in textures.iter().enumerate() {
        entries.push(wgpu::BindGroupLayoutEntry {
            binding: INPUTS_BINDING + 2 + k as u32,
            visibility: seen,
            ty: wgpu::BindingType::Texture {
                sample_type: wgpu::TextureSampleType::Float { filterable: true },
                view_dimension: match t {
                    TexIn::Layers(_) => wgpu::TextureViewDimension::D2Array,
                    _ => wgpu::TextureViewDimension::D2,
                },
                multisampled: false,
            },
            count: None,
        });
    }
    for k in 0..arrays.len() {
        entries.push(buffer_entry(
            INPUTS_BINDING + 2 + (textures.len() + k) as u32,
            seen,
            wgpu::BufferBindingType::Storage { read_only: true },
        ));
    }
    for (k, on) in [responds, moves].into_iter().enumerate() {
        if on {
            entries.push(buffer_entry(
                range_at + k as u32,
                wgpu::ShaderStages::FRAGMENT,
                wgpu::BufferBindingType::Storage { read_only: false },
            ));
        }
    }
    if bound.is_some() {
        entries.push(buffer_entry(
            range_at + 2,
            wgpu::ShaderStages::VERTEX,
            wgpu::BufferBindingType::Storage { read_only: true },
        ));
    }
    let inputs_layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("scene3d material operator"),
        entries: &entries,
    });
    let scope = pushed(d);
    let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("scene3d material operator"),
        source: wgpu::ShaderSource::Wgsl(crate::clear::own_triangle(d, source).into()),
    });
    let layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some("scene3d material operator"),
        bind_group_layouts: &[
            Some(groups[0]),
            Some(groups[1]),
            Some(groups[2]),
            Some(&inputs_layout),
        ],
        immediate_size: 0,
    });
    let pipeline = draw_pipeline(
        d,
        samples,
        linear,
        &module,
        &layout,
        forward_z,
        None,
        "mesh_vs",
        "op_mesh_fs",
        &mesh_buffers(),
    );
    // As a see-through part (#431): its premultiplied color over what's behind, depth-tested
    // and writing no depth or object ID, as the renderer's blend parts draw.
    let blend = op_blend_pipeline(d, samples, linear, &module, &layout, forward_z, false);
    let blend_late = op_blend_pipeline(d, samples, linear, &module, &layout, forward_z, true);
    let fade = crate::fade_pipelines(
        d,
        samples,
        linear,
        &module,
        &layout,
        forward_z,
        "op_mesh_fs",
    );
    // Its coverage holes let the light through (#446): the shadow passes' depth state, drawn
    // under the frame group and its own alone.
    let cuts = |o: &graph::Operator| {
        o.outputs.contains_key("alpha") || o.steps.values().any(|s| s.op == "discard_if@1")
    };
    let shadow = (cuts(&checked.op) || moves).then(|| {
        let layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("scene3d material operator shadow"),
            bind_group_layouts: &[Some(groups[0]), None, None, Some(&inputs_layout)],
            immediate_size: 0,
        });
        ["op_shadow_fs", "op_local_shadow_fs"].map(|fs| {
            crate::shadow_pipeline(
                d,
                "scene3d material operator shadow",
                &layout,
                &module,
                ("mesh_vs", &crate::mesh_buffers()),
                fs,
            )
        })
    });
    let colored = checked.op.outputs.contains_key("shadow_filter").then(|| {
        let layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some(crate::colored::PASS),
            bind_group_layouts: &[Some(groups[0]), Some(groups[3]), None, Some(&inputs_layout)],
            immediate_size: 0,
        });
        crate::colored::pipeline(d, &layout, &module, "op_colored_fs", planted.colored)
    });
    if let Some(e) = scope.and_then(|s| block_on(s.pop())) {
        return Err(format!("the device rejects its pipeline: {e}"));
    }
    let values = interp::inputs(&checked, &BTreeMap::new(), &BTreeMap::new());
    let buffer = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: Some("scene3d material operator inputs"),
        contents: &emit::input_bytes(&checked, &values),
        usage: wgpu::BufferUsages::UNIFORM,
    });
    let sampler = d.create_sampler(&wgpu::SamplerDescriptor {
        label: Some("scene3d material operator"),
        mag_filter: wgpu::FilterMode::Linear,
        min_filter: wgpu::FilterMode::Linear,
        // Trilinear between an image's mips (#431), as the operators' runner samples.
        mipmap_filter: wgpu::MipmapFilterMode::Linear,
        ..Default::default()
    });
    let flag = |on: bool| {
        on.then(|| {
            d.create_buffer(&wgpu::BufferDescriptor {
                label: Some("scene3d material operator flag"),
                size: 4,
                usage: wgpu::BufferUsages::STORAGE
                    | wgpu::BufferUsages::COPY_DST
                    | wgpu::BufferUsages::COPY_SRC,
                mapped_at_creation: false,
            })
        })
    };
    let arrays = arrays
        .iter()
        .map(|n| {
            let words = match &checked.op.inputs[n] {
                graph::Input {
                    from: From::Array { count, .. },
                    ..
                } => (*count as u64) * u64::from(checked.op.inputs[n].from.lanes()),
                _ => 1,
            };
            let buffer = d.create_buffer(&wgpu::BufferDescriptor {
                label: Some("scene3d material operator array"),
                size: words.max(1) * 4,
                usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            });
            (n.clone(), buffer, None)
        })
        .collect();
    Ok(MatOp {
        id: op.id.clone(),
        arrays,
        range: flag(responds),
        clamped: flag(moves),
        bound: bound.cloned(),
        offset_max: checked.op.offset_max.filter(|_| moves),
        clocked: deep_canvas_effects::light_function::reads_time(&checked),
        pipeline,
        blend,
        blend_late,
        fade,
        shadow,
        colored,
        glass: None,
        share: None,
        module,
        pipeline_layout: layout,
        textures,
        layout: inputs_layout,
        buffer,
        sampler,
        checked,
    })
}

pub(crate) fn clock(made: &BTreeMap<u64, Result<MatOp, String>>, op: u64, record: &mut [u32; 4]) {
    if !made
        .get(&op)
        .and_then(|m| m.as_ref().ok())
        .is_some_and(|m| m.clocked)
    {
        record[0] = 0;
    }
}

pub(crate) fn grows(
    made: &BTreeMap<u64, Result<MatOp, String>>,
    op: u64,
    planted: &crate::Planted,
) -> Option<f64> {
    made.get(&op)?.as_ref().ok()?.grows(planted)
}

/// An error scope's result, which resolves at once on a device whose work is polled. In the web
/// player (#172) a scope resolves only once the page's one thread yields, so it isn't waited for:
/// the device's uncaptured-error handler reports what it would have caught.
#[cfg(target_arch = "wasm32")]
pub(crate) fn pushed(_: &wgpu::Device) -> Option<wgpu::ErrorScopeGuard> {
    None
}

#[cfg(not(target_arch = "wasm32"))]
pub(crate) fn pushed(d: &wgpu::Device) -> Option<wgpu::ErrorScopeGuard> {
    Some(deep_gpu::device::push_scope(
        d,
        wgpu::ErrorFilter::Validation,
    ))
}

#[cfg(target_arch = "wasm32")]
pub(crate) fn block_on<T, F: std::future::Future<Output = Option<T>>>(_: F) -> Option<T> {
    None
}

/// An error scope's result, which resolves at once on a device whose work is polled.
#[cfg(not(target_arch = "wasm32"))]
pub(crate) fn block_on<F: std::future::Future>(f: F) -> F::Output {
    let mut cx = std::task::Context::from_waker(std::task::Waker::noop());
    let mut f = std::pin::pin!(f);
    loop {
        if let std::task::Poll::Ready(v) = f.as_mut().poll(&mut cx) {
            return v;
        }
        std::thread::yield_now();
    }
}

/// The inverse of a 4 × 4 matrix (rows), by Gauss-Jordan elimination with partial pivoting; zero
/// when it is singular.
pub(crate) fn invert(m: &[[f64; 4]; 4]) -> [[f64; 4]; 4] {
    let mut a = *m;
    let mut out = [[0.0; 4]; 4];
    for (i, row) in out.iter_mut().enumerate() {
        row[i] = 1.0;
    }
    for c in 0..4 {
        let p = (c..4)
            .max_by(|&x, &y| a[x][c].abs().total_cmp(&a[y][c].abs()))
            .unwrap_or(c);
        if a[p][c].abs() < 1e-300 {
            return [[0.0; 4]; 4];
        }
        a.swap(c, p);
        out.swap(c, p);
        let k = a[c][c];
        for j in 0..4 {
            a[c][j] /= k;
            out[c][j] /= k;
        }
        for r in (0..4).filter(|&r| r != c) {
            let f = a[r][c];
            for j in 0..4 {
                a[r][j] -= f * a[c][j];
                out[r][j] -= f * out[c][j];
            }
        }
    }
    out
}
