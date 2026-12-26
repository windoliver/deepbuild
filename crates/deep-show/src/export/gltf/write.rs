use std::collections::BTreeMap;

use serde_json::{json, Map, Value};

use super::plan::{Plan, Prim, Typed, FLOAT};
use super::trs::{self, Rows, Trs};

pub(super) const ARRAY_BUFFER: u32 = 34962;
pub(super) const ELEMENT_ARRAY_BUFFER: u32 = 34963;
const UNSIGNED_INT: u32 = 5125;

#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) enum Role {
    Vertex { position: bool },
    Index,
    Other,
}

#[derive(Clone)]
pub(super) struct View {
    pub bytes: Vec<u8>,
    pub role: Role,
    pub stride: usize,
    pub count: usize,
    pub mesh: Option<usize>,
    pub accessor: usize,
}

#[derive(Clone)]
pub(super) struct Gltf {
    pub json: Map<String, Value>,
    pub views: Vec<View>,
}

pub(super) struct Writing {
    pub quaternion_wxyz: bool,
    pub alternates_sign: bool,
    pub matrix_on_animated: bool,
}

pub(super) struct Counts {
    pub triangles: usize,
    pub vertices: usize,
    pub uv_sets: usize,
}

fn component_size(c: u32) -> usize {
    match c {
        5120 | 5121 => 1,
        5122 | 5123 => 2,
        _ => 4,
    }
}

fn encoded(t: &Typed) -> (Vec<u8>, usize) {
    let size = component_size(t.component);
    let element = t.width * size;
    let stride = element.div_ceil(4) * 4;
    let mut out = Vec::with_capacity(stride * t.rows());
    for row in t.values.chunks(t.width.max(1)) {
        for v in row {
            let v = *v;
            match (t.component, t.normalized) {
                (5126, _) => out.extend((v as f32).to_le_bytes()),
                (5120, true) => out.push(((v * 127.0).round().clamp(-128.0, 127.0) as i8) as u8),
                (5121, true) => out.push((v * 255.0).round().clamp(0.0, 255.0) as u8),
                (5122, true) => out
                    .extend(((v * 32767.0).round().clamp(-32768.0, 32767.0) as i16).to_le_bytes()),
                (5123, true) => {
                    out.extend(((v * 65535.0).round().clamp(0.0, 65535.0) as u16).to_le_bytes())
                }
                (5120, false) => out.push((v as i8) as u8),
                (5121, false) => out.push(v as u8),
                (5122, false) => out.extend((v as i16).to_le_bytes()),
                (5123, false) => out.extend((v as u16).to_le_bytes()),
                _ => out.extend((v as u32).to_le_bytes()),
            }
        }
        out.resize(out.len() + stride - element, 0);
    }
    (out, stride)
}

const QUANTIZATION: &str = "KHR_mesh_quantization";

fn core_format(semantic: &str, t: &Typed) -> bool {
    let unsigned = matches!(t.component, 5121 | 5123);
    t.component == FLOAT
        || semantic.starts_with('_')
        || match semantic.split('_').next().unwrap_or(semantic) {
            "TEXCOORD" | "COLOR" | "WEIGHTS" => t.normalized && unsigned,
            "JOINTS" => !t.normalized && unsigned,
            _ => false,
        }
}

fn type_of(width: usize) -> &'static str {
    match width {
        1 => "SCALAR",
        2 => "VEC2",
        3 => "VEC3",
        16 => "MAT4",
        _ => "VEC4",
    }
}

fn bounds(t: &Typed) -> (Vec<f64>, Vec<f64>) {
    let mut lo = vec![f64::INFINITY; t.width];
    let mut hi = vec![f64::NEG_INFINITY; t.width];
    for row in t.values.chunks(t.width.max(1)) {
        for (c, v) in row.iter().enumerate() {
            let v = f64::from(*v as f32);
            lo[c] = lo[c].min(v);
            hi[c] = hi[c].max(v);
        }
    }
    (lo, hi)
}

struct Builder {
    views: Vec<View>,
    accessors: Vec<Value>,
    zeros: BTreeMap<usize, usize>,
}

impl Builder {
    fn typed(&mut self, t: &Typed, role: Role, mesh: Option<usize>, bounded: bool) -> usize {
        let (bytes, stride) = encoded(t);
        let accessor = self.accessors.len();
        self.views.push(View {
            bytes,
            role,
            stride,
            count: t.rows(),
            mesh,
            accessor,
        });
        let mut a = json!({"bufferView": self.views.len() - 1, "componentType": t.component, "count": t.rows(), "type": type_of(t.width)});
        if t.normalized {
            a["normalized"] = json!(true);
        }
        if bounded {
            let (lo, hi) = bounds(t);
            a["min"] = json!(lo);
            a["max"] = json!(hi);
        }
        self.accessors.push(a);
        accessor
    }

    fn indices(&mut self, i: &[u32], mesh: usize) -> usize {
        let accessor = self.accessors.len();
        self.views.push(View {
            bytes: i.iter().flat_map(|x| x.to_le_bytes()).collect(),
            role: Role::Index,
            stride: 4,
            count: i.len(),
            mesh: Some(mesh),
            accessor,
        });
        self.accessors.push(json!({"bufferView": self.views.len() - 1, "componentType": UNSIGNED_INT, "count": i.len(), "type": "SCALAR"}));
        accessor
    }

    fn zero(&mut self, count: usize) -> usize {
        if let Some(a) = self.zeros.get(&count) {
            return *a;
        }
        self.accessors.push(json!({"componentType": FLOAT, "count": count, "type": "VEC3", "min": [0, 0, 0], "max": [0, 0, 0]}));
        self.zeros.insert(count, self.accessors.len() - 1);
        self.accessors.len() - 1
    }

    fn floats(&mut self, width: usize, values: Vec<f64>, bounded: bool) -> usize {
        self.typed(&Typed::float(width, values), Role::Other, None, bounded)
    }

    fn primitive(&mut self, p: &Prim, mesh: usize) -> Value {
        let mut attributes = Map::new();
        for (name, t) in &p.attributes {
            let position = name == "POSITION";
            let a = self.typed(t, Role::Vertex { position }, Some(mesh), position);
            attributes.insert(name.clone(), json!(a));
        }
        let rows = p.attributes.get("POSITION").map_or(0, Typed::rows);
        let mut out = json!({"attributes": attributes, "mode": 4});
        if !p.indices.is_empty() {
            out["indices"] = json!(self.indices(&p.indices, mesh));
        }
        if let Some(m) = p.material {
            out["material"] = json!(m);
        }
        let mut targets: Vec<Value> = Vec::new();
        for t in &p.targets {
            let mut set = Map::new();
            for (name, a) in t {
                let bounded = name == "POSITION";
                let i = self.typed(a, Role::Vertex { position: false }, Some(mesh), bounded);
                set.insert(name.clone(), json!(i));
            }
            targets.push(Value::Object(set));
        }
        if p.zero_targets > 0 {
            let z = self.zero(rows);
            targets.extend((0..p.zero_targets).map(|_| json!({"POSITION": z})));
        }
        if !targets.is_empty() {
            out["targets"] = Value::Array(targets);
        }
        if let Some(e) = &p.extras {
            out["extras"] = e.clone();
        }
        out
    }
}

fn rotation_out(r: [f64; 4], w: &Writing) -> [f64; 4] {
    match w.quaternion_wxyz {
        true => [r[3], r[0], r[1], r[2]],
        false => r,
    }
}

fn column_major(m: &Rows) -> Vec<f64> {
    (0..4)
        .flat_map(|c| [m[0][c], m[1][c], m[2][c], if c == 3 { 1.0 } else { 0.0 }])
        .collect()
}

pub(super) fn sampled(worlds: &[Rows], alternates_sign: bool) -> Vec<Trs> {
    let decomposed: Vec<Trs> = worlds.iter().map(|w| trs::decompose(w).0).collect();
    let shown: Vec<usize> = (0..decomposed.len())
        .filter(|k| decomposed[*k].s != [0.0; 3])
        .collect();
    let mut out: Vec<Trs> = Vec::with_capacity(worlds.len());
    for (k, d) in decomposed.iter().enumerate() {
        let mut t = *d;
        if let Some(near) = (t.s == [0.0; 3])
            .then(|| shown.iter().min_by_key(|j| j.abs_diff(k)))
            .flatten()
        {
            t.r = decomposed[*near].r;
        }
        if let Some(prev) = out.last() {
            if trs::dot4(prev.r, t.r) < 0.0 {
                t.r = t.r.map(|x| -x);
            }
        }
        out.push(t);
    }
    if alternates_sign {
        for t in out.iter_mut().skip(1).step_by(2) {
            t.r = t.r.map(|x| -x);
        }
    }
    out
}

pub(super) fn gltf(plan: &Plan, w: &Writing) -> (Gltf, Counts) {
    let mut b = Builder {
        views: Vec::new(),
        accessors: Vec::new(),
        zeros: BTreeMap::new(),
    };
    let mut counts = Counts {
        triangles: 0,
        vertices: 0,
        uv_sets: 0,
    };
    let mut meshes = Vec::new();
    for (i, m) in plan.meshes.iter().enumerate() {
        let prims: Vec<Value> = m.prims.iter().map(|p| b.primitive(p, i)).collect();
        for p in &m.prims {
            counts.triangles += p.indices.len() / 3;
            counts.vertices += p.attributes.get("POSITION").map_or(0, Typed::rows);
            let uv = p
                .attributes
                .keys()
                .filter(|k| k.starts_with("TEXCOORD_"))
                .count();
            counts.uv_sets = counts.uv_sets.max(uv);
        }
        let mut mesh = json!({"name": m.name, "primitives": prims});
        if let Some(e) = &m.extras {
            mesh["extras"] = e.clone();
        }
        let most = m
            .prims
            .iter()
            .map(|p| p.targets.len().max(p.zero_targets))
            .max()
            .unwrap_or(0);
        if let Some(weights) = m
            .weights
            .as_ref()
            .filter(|w| w.as_array().is_some_and(|a| a.len() == most))
        {
            mesh["weights"] = weights.clone();
        }
        meshes.push(mesh);
    }
    let animated: std::collections::BTreeSet<usize> = plan
        .clips
        .iter()
        .flat_map(|c| c.channels.iter().map(|ch| ch.node))
        .collect();
    let mut nodes = Vec::new();
    for (i, n) in plan.nodes.iter().enumerate() {
        let mut node = json!({"name": n.name, "extras": Value::Object(n.extras.clone())});
        if w.matrix_on_animated && animated.contains(&i) {
            node["matrix"] = json!(column_major(&trs::matrix(&n.trs)));
        } else {
            if n.trs.t != [0.0; 3] {
                node["translation"] = json!(n.trs.t);
            }
            if n.trs.r != [0.0, 0.0, 0.0, 1.0] {
                node["rotation"] = json!(rotation_out(n.trs.r, w));
            }
            if n.trs.s != [1.0; 3] {
                node["scale"] = json!(n.trs.s);
            }
        }
        if let Some(m) = n.mesh {
            node["mesh"] = json!(m);
        }
        if let Some(k) = n.skin {
            node["skin"] = json!(k);
        }
        if !n.children.is_empty() {
            node["children"] = json!(n.children);
        }
        if let Some(c) = n.camera {
            node["camera"] = json!(c);
        }
        if let Some(l) = n.light {
            node["extensions"] = json!({"KHR_lights_punctual": {"light": l}});
        }
        if !n.rows.is_empty() {
            let rows: Vec<Trs> = n.rows.iter().map(|r| trs::decompose(r).0).collect();
            let t = b.floats(3, rows.iter().flat_map(|r| r.t).collect(), false);
            let r = b.floats(
                4,
                rows.iter().flat_map(|x| rotation_out(x.r, w)).collect(),
                false,
            );
            let s = b.floats(3, rows.iter().flat_map(|r| r.s).collect(), false);
            let mut attributes = json!({"TRANSLATION": t, "ROTATION": r, "SCALE": s});
            for (name, width, values) in &n.attrs {
                attributes[super::attrs::instance_attribute(name)] =
                    json!(b.floats(*width, values.clone(), false));
            }
            node["extensions"] = json!({"EXT_mesh_gpu_instancing": {"attributes": attributes}});
        }
        nodes.push(node);
    }
    let mut skins = Vec::new();
    for k in &plan.skins {
        let mut skin = Value::Object(k.own.clone());
        skin["joints"] = json!(k.joints);
        if let Some(m) = &k.inverse {
            skin["inverseBindMatrices"] = json!(b.floats(16, m.clone(), false));
        }
        if let Some(root) = k.skeleton {
            skin["skeleton"] = json!(root);
        }
        skins.push(skin);
    }
    let mut animations = Vec::new();
    for clip in &plan.clips {
        let times = clip.times.iter().map(|t| f64::from(*t as f32)).collect();
        let input = match clip.channels.is_empty() {
            true => 0,
            false => b.floats(1, times, true),
        };
        let (mut samplers, mut channels) = (Vec::new(), Vec::new());
        for ch in &clip.channels {
            let keys = sampled(&ch.worlds, w.alternates_sign);
            let paths: [(&str, usize, Vec<f64>); 3] = [
                ("translation", 3, keys.iter().flat_map(|k| k.t).collect()),
                (
                    "rotation",
                    4,
                    keys.iter().flat_map(|k| rotation_out(k.r, w)).collect(),
                ),
                ("scale", 3, keys.iter().flat_map(|k| k.s).collect()),
            ];
            for ((path, width, values), _) in paths.into_iter().zip(ch.paths).filter(|(_, on)| *on)
            {
                let output = b.floats(width, values, false);
                samplers.push(json!({"input": input, "output": output, "interpolation": "LINEAR"}));
                channels.push(json!({"sampler": samplers.len() - 1, "target": {"node": ch.node, "path": path}}));
            }
        }
        for d in clip.delivered.iter().filter(|_| clip.channels.is_empty()) {
            let input = b.typed(&d.input, Role::Other, None, true);
            let output = b.typed(&d.output, Role::Other, None, false);
            samplers
                .push(json!({"input": input, "output": output, "interpolation": d.interpolation}));
            channels.push(
                json!({"sampler": samplers.len() - 1, "target": {"node": d.node, "path": d.path}}),
            );
        }
        if !channels.is_empty() {
            animations
                .push(json!({"name": clip.ask.name, "samplers": samplers, "channels": channels}));
        }
    }
    for p in &plan.passed {
        let (mut samplers, mut channels) = (Vec::new(), Vec::new());
        for ch in &p.channels {
            let input = b.floats(1, ch.input.clone(), true);
            let output = b.floats(ch.width, ch.output.clone(), false);
            samplers
                .push(json!({"input": input, "output": output, "interpolation": ch.interpolation}));
            channels.push(json!({"sampler": samplers.len() - 1, "target": {"node": ch.node, "path": ch.path}}));
        }
        if !channels.is_empty() {
            animations.push(json!({"name": p.name, "samplers": samplers, "channels": channels}));
        }
    }
    let mut json = Map::new();
    json.insert(
        "asset".into(),
        json!({"version": "2.0", "generator": "deep-show export"}),
    );
    let mut used: Vec<String> = plan.extensions.iter().cloned().collect();
    let quantized = plan.meshes.iter().flat_map(|m| &m.prims).any(|p| {
        p.attributes
            .iter()
            .chain(p.targets.iter().flatten())
            .any(|(name, t)| !core_format(name, t))
    });
    if quantized {
        used.push(QUANTIZATION.into());
        json.insert("extensionsRequired".into(), json!([QUANTIZATION]));
    }
    used.sort();
    if !used.is_empty() {
        json.insert("extensionsUsed".into(), json!(used));
    }
    json.insert("scene".into(), json!(0));
    let children: std::collections::BTreeSet<usize> = plan
        .nodes
        .iter()
        .flat_map(|n| n.children.iter().copied())
        .collect();
    json.insert(
        "scenes".into(),
        json!([{"nodes": (0..nodes.len()).filter(|i| !children.contains(i)).collect::<Vec<_>>()}]),
    );
    let mut samplers: Vec<Value> = Vec::new();
    let mut textures = Vec::new();
    for t in &plan.textures {
        let mut out = json!({"source": t["source"]});
        if let Some(s) = t.get("sampler") {
            let at = samplers.iter().position(|x| x == s).unwrap_or_else(|| {
                samplers.push(s.clone());
                samplers.len() - 1
            });
            out["sampler"] = json!(at);
        }
        textures.push(out);
    }
    let images: Vec<Value> = plan
        .images
        .iter()
        .map(|(bytes, mime)| {
            b.views.push(View {
                bytes: bytes.clone(),
                role: Role::Other,
                stride: 0,
                count: 0,
                mesh: None,
                accessor: usize::MAX,
            });
            json!({"bufferView": b.views.len() - 1, "mimeType": mime})
        })
        .collect();
    for (key, list) in [
        ("images", images),
        ("samplers", samplers),
        ("textures", textures),
        ("nodes", nodes),
        ("meshes", meshes),
        ("skins", skins),
        (
            "materials",
            plan.materials.iter().map(|m| m.json.clone()).collect(),
        ),
        ("cameras", plan.cameras.clone()),
        ("animations", animations),
    ] {
        if !list.is_empty() {
            json.insert(key.into(), Value::Array(list));
        }
    }
    if !plan.lights.is_empty() {
        json.insert(
            "extensions".into(),
            json!({"KHR_lights_punctual": {"lights": plan.lights}}),
        );
    }
    if !b.accessors.is_empty() {
        json.insert("accessors".into(), Value::Array(b.accessors));
    }
    (
        Gltf {
            json,
            views: b.views,
        },
        counts,
    )
}

pub(super) fn plain(g: &Gltf) -> Result<Vec<u8>, String> {
    let mut json = g.json.clone();
    let mut bin = Vec::new();
    let mut views = Vec::new();
    for v in &g.views {
        while bin.len() % 4 != 0 {
            bin.push(0);
        }
        let mut view = json!({"buffer": 0, "byteOffset": bin.len(), "byteLength": v.bytes.len()});
        match v.role {
            Role::Vertex { .. } => {
                view["byteStride"] = json!(v.stride);
                view["target"] = json!(ARRAY_BUFFER);
            }
            Role::Index => view["target"] = json!(ELEMENT_ARRAY_BUFFER),
            Role::Other => {}
        }
        views.push(view);
        bin.extend_from_slice(&v.bytes);
    }
    if !views.is_empty() {
        json.insert("bufferViews".into(), Value::Array(views));
        json.insert("buffers".into(), json!([{"byteLength": bin.len()}]));
    }
    glb(&Value::Object(json), &bin)
}

pub(super) fn glb(gltf: &Value, bin: &[u8]) -> Result<Vec<u8>, String> {
    let mut text = serde_json::to_vec(gltf).map_err(|e| e.to_string())?;
    while text.len() % 4 != 0 {
        text.push(b' ');
    }
    let mut data = bin.to_vec();
    while !data.len().is_multiple_of(4) {
        data.push(0);
    }
    let total = 12 + 8 + text.len() + if data.is_empty() { 0 } else { 8 + data.len() };
    let word = |n: usize| {
        u32::try_from(n)
            .map(u32::to_le_bytes)
            .map_err(|_| "larger than 4 GB".to_string())
    };
    let mut out = Vec::with_capacity(total);
    out.extend_from_slice(b"glTF");
    out.extend_from_slice(&2u32.to_le_bytes());
    out.extend_from_slice(&word(total)?);
    out.extend_from_slice(&word(text.len())?);
    out.extend_from_slice(b"JSON");
    out.extend_from_slice(&text);
    if !data.is_empty() {
        out.extend_from_slice(&word(data.len())?);
        out.extend_from_slice(b"BIN\0");
        out.extend_from_slice(&data);
    }
    Ok(out)
}
