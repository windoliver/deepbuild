use std::collections::{BTreeMap, BTreeSet};
use std::hash::{Hash, Hasher};
use std::sync::Arc;

use bytemuck::{Pod, Zeroable};
use deep_canvas_effects::check::{self, Checked};
use deep_canvas_effects::{emit, interp};
use deep_canvas_scene3d::light::{AlphaMode, InsetMap, MapSlot, Texels, Wrap};
use deep_canvas_scene3d::scene::{Scene, Solid};
use deep_gpu::counted::Wgpu;
use deep_gpu::device::Device;
use deep_gpu::seam::TEXTURES_AT_HITS;

use crate::op::{self, MatOp, TexIn};
use crate::path::{storage, v4};
use crate::{buffer_entry, Renderer};

pub(crate) const SOURCE: &str = include_str!("hit.wgsl");
const ARRIVED: &str = include_str!("arrived.wgsl");
const KEEPS_VIEWER: &str = include_str!("viewer_kept.wgsl");
const DROPS_VIEWER: &str = include_str!("viewer_dropped.wgsl");
const SAMPLERS: [(&str, [Wrap; 2]); 4] = [
    ("op_smp", [Wrap::Clamp, Wrap::Clamp]),
    ("hit_repeat", [Wrap::Repeat, Wrap::Repeat]),
    ("hit_clamp_repeat", [Wrap::Clamp, Wrap::Repeat]),
    ("hit_repeat_clamp", [Wrap::Repeat, Wrap::Clamp]),
];
const SAMPLERS_AT: u32 = 3;
const INPUTS_AT: u32 = SAMPLERS_AT + SAMPLERS.len() as u32;
const OWN_BUFFERS: usize = 2;
const FEWEST_TEXTURES: usize = 16;
const UV1: u32 = 1;
const NEAREST: u32 = 2;
const TWO_CHANNELS: u32 = 4;
const OVER: u32 = 8;
const MODE_SHIFT: u32 = 8;
const ALPHA_CUTOFF: f32 = 0.5;
pub(crate) const ITS_OWN_GRAPH: u64 = 0x1000_0000;
const RAMP: &str = "fn hit_ramp(lo: f32, hi: f32, x: f32) -> f32 {
    return clamp((x - lo) / (hi - lo), 0.0, 1.0);
}
";
const COPIED: wgpu::BufferUsages = wgpu::BufferUsages::COPY_DST;

deep_gpu::paired! { hit_map: "hit.wgsl", HitMap;
#[repr(C)]
#[derive(Clone, Copy, Default, Pod, Zeroable)]
pub(crate) struct HitMap {
    u: [f32; 4],
    v: [f32; 4],
    info: [u32; 4],
}
}

deep_gpu::paired! { hit_row: "hit.wgsl", HitRow;
#[repr(C)]
#[derive(Clone, Copy, Default, Pod, Zeroable)]
pub(crate) struct HitRow {
    maps: [HitMap; 5],
    values: [f32; 4],
    op: [u32; 4],
    sheen: [f32; 4],
}
}

#[derive(Clone, Copy, Default, PartialEq)]
pub(crate) struct Reads {
    maps: u32,
    all_repeat: bool,
    through: bool,
    planted: u64,
}

#[derive(Default)]
pub(crate) struct Hits {
    rows: Vec<HitRow>,
    ops: Vec<u64>,
    textures: Vec<String>,
    reads: Reads,
}

pub(crate) struct Program {
    pub text: String,
    pub key: u64,
    pub layout: wgpu::BindGroupLayout,
    pub films: bool,
    ops: Vec<u64>,
    textures: usize,
    reads: Reads,
    inputs: wgpu::Buffer,
}

struct Bound {
    inputs: wgpu::Buffer,
    views: Vec<wgpu::TextureView>,
    rows: wgpu::Buffer,
    group: wgpu::BindGroup,
}

#[derive(Default)]
pub(crate) struct Store {
    programs: Vec<Arc<Program>>,
    samplers: Vec<wgpu::Sampler>,
    bound: Option<Bound>,
}

fn blends_or_masks(s: &Solid) -> bool {
    (s.material.as_ref())
        .is_some_and(|m| matches!(m.alpha_mode, AlphaMode::Blend | AlphaMode::Mask))
}

fn wrapped(w: Wrap) -> u32 {
    match w {
        Wrap::Repeat => 0,
        Wrap::Clamp => 1,
        Wrap::Mirror => 2,
    }
}

fn no_map(white: usize) -> HitMap {
    HitMap {
        u: [0.0, 0.0, 0.0, 1.0],
        v: [0.0, 0.0, 0.0, 1.0],
        info: [white as u32, 0, 0, 1],
    }
}

fn map_row(m: &MapSlot, t: &Texels, texture: usize, flags: u32) -> HitMap {
    let row = |r: usize| {
        let [a, b, c] = m.transform[r].map(|x| x as f32);
        [a, b, c, t.size[r] as f32]
    };
    let flags = flags
        | if m.uv == 1 { UV1 } else { 0 }
        | if m.nearest { NEAREST } else { 0 }
        | match t.format.starts_with("bc5") {
            true => TWO_CHANNELS,
            false => 0,
        };
    HitMap {
        u: row(0),
        v: row(1),
        info: [
            texture as u32,
            wrapped(m.wrap[0]) | wrapped(m.wrap[1]) << 2,
            flags,
            t.mips,
        ],
    }
}

pub(crate) fn arrived(sees: bool) -> String {
    let viewer = if sees { KEEPS_VIEWER } else { DROPS_VIEWER };
    format!("{ARRIVED}{viewer}")
}

fn inputs_of(c: &Checked) -> Vec<u8> {
    let values = interp::inputs(c, &BTreeMap::new(), &BTreeMap::new());
    emit::input_bytes(c, &values)
}

pub(crate) fn written(ops: &[(&Checked, &[TexIn])], textures: usize, reads: Reads) -> String {
    let mut helpers = BTreeSet::new();
    let (mut structs, mut fields, mut functions) = (String::new(), String::new(), String::new());
    let mut bindings = String::new();
    let (mut shades, mut covers) = (String::new(), String::new());
    let mut differenced = vec!["false".to_string()];
    let mut texture = 0;
    let mut at = INPUTS_AT;
    for (slot, (c, inputs)) in ops.iter().enumerate() {
        let mut read = Vec::new();
        for (name, t) in c.textures.iter().zip(*inputs) {
            let ident = emit::input_ident(name);
            if let TexIn::Layers(_) = t {
                bindings.push_str(&format!(
                    "@group(HIT_GROUP) @binding({at}) var h{slot}_{ident}: texture_2d_array<f32>;\n"
                ));
                read.push((ident.clone(), format!("h{slot}_{ident}")));
                at += 1;
            } else {
                read.push((ident, format!("hit_textures[{texture}u]")));
                texture += 1;
            }
        }
        for (ident, ty) in emit::storage_types(c) {
            bindings.push_str(&format!(
                "@group(HIT_GROUP) @binding({at}) var<storage, read> h{slot}_{ident}: {ty};\n"
            ));
            read.push((ident.clone(), format!("h{slot}_{ident}")));
            at += 1;
        }
        let hit = emit::at_hit(c, slot, &read);
        structs.push_str(&hit.inputs);
        fields.push_str(&format!("    h{slot}: h{slot}_Inputs,\n"));
        functions.push_str(&match reads.planted & ITS_OWN_GRAPH {
            0 => hit.functions,
            _ => hit.functions.replace("smoothstep(", "hit_ramp("),
        });
        helpers.extend(hit.helpers);
        for (cases, kind) in [(&mut shades, "shade"), (&mut covers, "cover")] {
            cases.push_str(&format!(
                "        case {slot}u: {{\n            return h{slot}_{kind}(g, gx, gy);\n        }}\n"
            ));
        }
        if !c.hit.beside.is_empty() {
            differenced.push(format!("slot == {slot}u"));
        }
    }
    if fields.is_empty() {
        fields.push_str("    unused: vec4<f32>,\n");
    }
    let sees = (ops.iter()).any(|(c, _)| !c.hit.beside.is_empty() || check::reads_view(&c.op));
    let mut text = format!(
        "const HIT_OPERATORS: bool = {};\n\
         const HIT_MAPS: u32 = {}u;\n\
         const HIT_ALL_REPEAT: bool = {};\n\
         const HIT_THROUGH: bool = {};\n\
         const HIT_PLANTED: u32 = {}u;\n",
        !ops.is_empty(),
        reads.maps,
        reads.all_repeat,
        reads.through,
        reads.planted as u32
    );
    text.push_str(&emit::shared_at_hits(&helpers));
    text.push_str(&structs);
    text.push_str(&format!(
        "struct HitInputs {{\n{fields}}};\n\
         @group(HIT_GROUP) @binding(0) var<storage, read> hit_rows: array<HitRow>;\n\
         @group(HIT_GROUP) @binding(1) var<storage, read> hit_inputs: HitInputs;\n\
         @group(HIT_GROUP) @binding(2) var hit_textures: binding_array<texture_2d<f32>, {textures}>;\n"
    ));
    for (k, (name, _)) in SAMPLERS.iter().enumerate() {
        text.push_str(&format!(
            "@group(HIT_GROUP) @binding({}) var {name}: sampler;\n",
            SAMPLERS_AT + k as u32
        ));
    }
    text.push_str(&bindings);
    if reads.planted & ITS_OWN_GRAPH != 0 {
        text.push_str(RAMP);
    }
    text.push_str(&functions);
    for (kind, cases) in [("shade", shades), ("cover", covers)] {
        text.push_str(&format!(
            "fn hit_{kind}(slot: u32, g: MatGeom, gx: MatGeom, gy: MatGeom) -> MatOut {{\n    switch slot {{\n{cases}        default: {{\n            var o: MatOut;\n            return o;\n        }}\n    }}\n}}\n"
        ));
    }
    text.push_str(&format!(
        "fn hit_differences(slot: u32) -> bool {{\n    return {};\n}}\n",
        differenced.join(" || ")
    ));
    text.push_str(&arrived(sees));
    text.push_str(SOURCE);
    text
}

pub(crate) fn text_for(scene: &Scene) -> Option<String> {
    let solids = || scene.layers.iter().flat_map(|l| &l.solids);
    let ops: BTreeMap<u64, _> = solids()
        .filter_map(|s| s.op.as_ref())
        .map(|o| (op::key(o), o))
        .collect();
    let read: Vec<(Checked, Vec<TexIn>)> = (ops.values())
        .filter_map(|o| op::read(o, check::Flattening::default()).ok())
        .filter(|(_, reads)| !reads.contains(&TexIn::Backdrop))
        .collect();
    if read.is_empty() && solids().all(|s| s.maps.is_none()) {
        return None;
    }
    let ops: Vec<(&Checked, &[TexIn])> = read.iter().map(|(c, t)| (c, &t[..])).collect();
    Some(written(&ops, FEWEST_TEXTURES, Reads::default()))
}

pub(crate) fn read_at_hits(scene: &Scene) -> u64 {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    let mut moves = BTreeMap::new();
    for s in scene.layers.iter().flat_map(|l| &l.solids) {
        if let Some(m) = (s.maps.as_ref()).filter(|m| m.inset != InsetMap::AtPixel) {
            (&s.id, &m.key).hash(&mut h);
        }
        if let Some(o) = &s.op {
            let (key, mut words) = (op::key(o), op::words(s));
            if !*(moves.entry(key)).or_insert_with(|| op::coverage_moves(o, true)) {
                words[0] = 0;
            }
            (&s.id, key, words).hash(&mut h);
        }
    }
    for (name, a) in &scene.op_arrays {
        (name, &a.words).hash(&mut h);
    }
    h.finish()
}

fn laid(d: &Wgpu, ops: &[&MatOp], textures: usize) -> wgpu::BindGroupLayout {
    let seen = wgpu::ShaderStages::COMPUTE | wgpu::ShaderStages::FRAGMENT;
    let read = wgpu::BufferBindingType::Storage { read_only: true };
    let texture = |binding, view_dimension, count| wgpu::BindGroupLayoutEntry {
        binding,
        visibility: seen,
        ty: wgpu::BindingType::Texture {
            sample_type: wgpu::TextureSampleType::Float { filterable: true },
            view_dimension,
            multisampled: false,
        },
        count,
    };
    let mut entries = vec![
        buffer_entry(0, seen, read),
        buffer_entry(1, seen, read),
        texture(
            2,
            wgpu::TextureViewDimension::D2,
            std::num::NonZeroU32::new(textures as u32),
        ),
    ];
    for k in 0..SAMPLERS.len() as u32 {
        entries.push(wgpu::BindGroupLayoutEntry {
            binding: SAMPLERS_AT + k,
            visibility: seen,
            ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
            count: None,
        });
    }
    let mut at = INPUTS_AT;
    for m in ops {
        for _ in m.textures.iter().filter(|t| matches!(t, TexIn::Layers(_))) {
            entries.push(texture(at, wgpu::TextureViewDimension::D2Array, None));
            at += 1;
        }
        for _ in m.arrays() {
            entries.push(buffer_entry(at, seen, read));
            at += 1;
        }
    }
    d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("scene3d hits"),
        entries: &entries,
    })
}

impl Renderer {
    pub(crate) fn pixels_a_meter(&self, scene: &Scene) -> f64 {
        scene.camera.scale * f64::from(self.internal()[0]) / f64::from(scene.size[0].max(1))
    }

    fn made(&self, op: u64) -> Option<&MatOp> {
        self.materials.get(&op)?.as_ref().ok()
    }

    pub(crate) fn op_at_hit(&self, s: &Solid) -> Option<u64> {
        let o = s.op.as_ref()?;
        let key = match self.skins.bound(&s.shape) {
            Some(_) => op::key_on(o, s.shape),
            None => op::key(o),
        };
        (!self.made(key)?.reads_backdrop()).then_some(key)
    }

    pub(crate) fn covered_at_hit(&self, s: &Solid, op: Option<u64>) -> bool {
        let thins = blends_or_masks(s);
        let mapped =
            (s.maps.as_ref()).is_some_and(|m| m.base_color.is_some() && m.inset == InsetMap::Map);
        thins && mapped
            || op.and_then(|k| self.made(k)).is_some_and(|m| {
                let o = &m.checked.op;
                check::discards(o) || thins && o.outputs.contains_key("alpha")
            })
    }

    fn read_in_passing(&self, s: &Solid, op: Option<u64>) -> bool {
        self.covered_at_hit(s, op)
            || crate::colored::colors(s) && (op.is_some() || s.maps.is_some())
    }

    pub(crate) fn hit_rows(&self, solids: &[(&Solid, Option<u64>)], planted: u64) -> Option<Hits> {
        let ops: BTreeSet<u64> = solids.iter().filter_map(|(_, op)| *op).collect();
        if ops.is_empty() && solids.iter().all(|(s, _)| s.maps.is_none()) {
            return None;
        }
        let mut hits = Hits {
            ops: ops.into_iter().collect(),
            ..Hits::default()
        };
        for m in self.ops_of(&hits) {
            for t in &m.textures {
                if let TexIn::Asset(sha) = t {
                    hits.textures.push(sha.clone());
                }
            }
        }
        let white = hits.textures.len();
        hits.textures.push(String::new());
        hits.rows = (solids.iter())
            .map(|(s, op)| {
                let slot = op.and_then(|k| hits.ops.binary_search(&k).ok());
                self.hit_row(s, slot, white, &mut hits.textures)
            })
            .collect();
        let rows = &hits.rows;
        hits.reads = Reads {
            maps: rows.iter().fold(0, |all, r| all | r.op[3]) & ((1 << MODE_SHIFT) - 1),
            all_repeat: (rows.iter().flat_map(|r| &r.maps))
                .all(|m| m.info[1] == 0 && m.info[2] & NEAREST == 0),
            through: solids.iter().any(|(s, op)| self.read_in_passing(s, *op)),
            planted,
        };
        Some(hits)
    }

    fn ops_of(&self, hits: &Hits) -> Vec<&MatOp> {
        hits.ops.iter().filter_map(|k| self.made(*k)).collect()
    }

    fn hit_row(
        &self,
        s: &Solid,
        slot: Option<usize>,
        white: usize,
        textures: &mut Vec<String>,
    ) -> HitRow {
        let mut row = HitRow {
            maps: [no_map(white); 5],
            ..HitRow::default()
        };
        let Some(material) = &s.material else {
            return row;
        };
        let [t, seed, opacity, _] = op::words(s);
        let mode = match material.alpha_mode {
            AlphaMode::Mask => 1,
            AlphaMode::Blend => 2,
            _ => 0,
        };
        row.values = [1.0, 1.0, ALPHA_CUTOFF, f32::from_bits(opacity)];
        row.sheen = v4(material.lobes.sheen_color, material.lobes.sheen_weight);
        let mut has = 0;
        if let Some(maps) = &s.maps {
            row.values[0] = maps.normal_scale as f32;
            row.values[1] = maps.occlusion_strength as f32;
            row.values[2] = maps.alpha_cutoff as f32;
            for (k, (_, m)) in maps.slots().into_iter().enumerate() {
                let Some(m) = m
                    .as_ref()
                    .filter(|_| k > 0 || maps.inset != InsetMap::AtPixel)
                else {
                    continue;
                };
                let Some(texels) = self.maps.texels.get(m.key()) else {
                    continue;
                };
                let at = (textures.iter().position(|t| t == m.key())).unwrap_or_else(|| {
                    textures.push(m.key().to_string());
                    textures.len() - 1
                });
                let over = k == 0 && maps.inset == InsetMap::Over;
                row.maps[k] = map_row(m, texels, at, if over { OVER } else { 0 });
                has |= 1 << k;
            }
        }
        row.op = [
            slot.map_or(0, |k| k as u32 + 1),
            t,
            seed,
            has | mode << MODE_SHIFT,
        ];
        row
    }

    pub(crate) fn hit_program(
        &self,
        device: &Device,
        store: &mut Store,
        hits: &Hits,
        buffers_beside: usize,
    ) -> Result<Arc<Program>, String> {
        let d = &device.device;
        let count = (hits.textures.len())
            .next_power_of_two()
            .max(FEWEST_TEXTURES);
        let most = d.limits().max_binding_array_elements_per_shader_stage;
        if !d.features().contains(TEXTURES_AT_HITS) || count as u64 > u64::from(most) {
            return Err(format!(
                "{} binds no array of {count} textures, which the maps and operators its rays hit read",
                device.name
            ));
        }
        let ops = self.ops_of(hits);
        let arrays: usize = ops.iter().map(|m| m.arrays().count()).sum();
        let most = d
            .limits()
            .max_buffers_and_acceleration_structures_per_shader_stage;
        if buffers_beside + OWN_BUFFERS + arrays > most as usize {
            return Err(format!(
                "{} binds {most} buffers a pass, too few for the {arrays} arrays the operators its rays hit read",
                device.name
            ));
        }
        let mut made = store.programs.iter();
        if let Some(p) =
            made.find(|p| p.ops == hits.ops && p.textures == count && p.reads == hits.reads)
        {
            return Ok(p.clone());
        }
        let read: Vec<(&Checked, &[TexIn])> = (ops.iter())
            .map(|m| (&m.checked, &m.textures[..]))
            .collect();
        let text = written(&read, count, hits.reads);
        let mut h = std::collections::hash_map::DefaultHasher::new();
        text.hash(&mut h);
        let bytes: Vec<u8> = ops.iter().flat_map(|m| inputs_of(&m.checked)).collect();
        let program = Arc::new(Program {
            text,
            key: h.finish() | 1,
            layout: laid(d, &ops, count),
            films: (ops.iter()).any(|m| m.checked.op.outputs.contains_key("iridescence")),
            ops: hits.ops.clone(),
            textures: count,
            reads: hits.reads,
            inputs: storage(d, "scene3d hit inputs", &bytes, COPIED),
        });
        store.programs.push(program.clone());
        Ok(program)
    }

    pub(crate) fn hit_group(
        &mut self,
        device: &Device,
        store: &mut Store,
        hits: &Hits,
        program: &Program,
    ) -> wgpu::BindGroup {
        let d = &device.device;
        if store.samplers.is_empty() {
            store.samplers = (SAMPLERS.iter())
                .map(|(_, wrap)| crate::maps::sampler(d, *wrap, 1, false))
                .collect();
        }
        let mut views: Vec<wgpu::TextureView> = (hits.textures.iter())
            .map(String::as_str)
            .chain(std::iter::repeat(""))
            .take(program.textures)
            .map(|t| self.maps.view_of(d, &device.queue, t))
            .collect();
        let layered: Vec<Vec<String>> = (self.ops_of(hits).iter())
            .flat_map(|m| &m.textures)
            .filter_map(|t| match t {
                TexIn::Layers(shas) => Some(shas.clone()),
                _ => None,
            })
            .collect();
        for shas in layered {
            views.push(self.maps.layers_view(d, &device.queue, &shas));
        }
        let rows: &[u8] = bytemuck::cast_slice(&hits.rows);
        if let Some(b) = &store.bound {
            let same = b.inputs == program.inputs && b.views == views;
            if same && b.rows.size() == rows.len() as u64 {
                deep_gpu::alloc::outside(|| device.queue.write_buffer(&b.rows, 0, rows));
                return b.group.clone();
            }
        }
        let buffer = storage(d, "scene3d hits", rows, COPIED);
        let refs: Vec<&wgpu::TextureView> = views.iter().collect();
        let (textures, layers) = refs.split_at(program.textures);
        let mut layers = layers.iter();
        let mut resources = vec![
            buffer.as_entire_binding(),
            program.inputs.as_entire_binding(),
            wgpu::BindingResource::TextureViewArray(textures),
        ];
        resources.extend((store.samplers.iter()).map(wgpu::BindingResource::Sampler));
        for m in self.ops_of(hits) {
            for _ in m.textures.iter().filter(|t| matches!(t, TexIn::Layers(_))) {
                resources.extend((layers.next()).map(|v| wgpu::BindingResource::TextureView(v)));
            }
            resources.extend(m.arrays().map(|b| b.as_entire_binding()));
        }
        let entries: Vec<wgpu::BindGroupEntry> = (0..)
            .zip(resources)
            .map(|(binding, resource)| wgpu::BindGroupEntry { binding, resource })
            .collect();
        let group = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("scene3d hits"),
            layout: &program.layout,
            entries: &entries,
        });
        store.bound = Some(Bound {
            inputs: program.inputs.clone(),
            views,
            rows: buffer,
            group: group.clone(),
        });
        group
    }
}

#[cfg(test)]
mod tests;
