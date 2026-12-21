use std::collections::{BTreeMap, BTreeSet};

use deep_canvas::color::srgb_decode;
use deep_canvas::ops::atan;
use deep_canvas_scene3d::gltf::decoded::{self, Attribute, Decoded};
use deep_canvas_scene3d::light::{LightKind, Material};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Camera, Scene, Shape, Solid};
use serde_json::{json, Map, Value};

use super::trs::{self, Rows, Trs, M3};
use super::{attrs, material};

pub(super) const FLOAT: u32 = 5126;
pub(super) const HOLDS: &str =
    "the glTF export holds meshes, materials, punctual lights, the view's camera and instancers";

#[derive(Clone, Debug, PartialEq)]
pub(super) struct Typed {
    pub component: u32,
    pub normalized: bool,
    pub width: usize,
    pub values: Vec<f64>,
}

impl Typed {
    pub fn float(width: usize, values: Vec<f64>) -> Typed {
        Typed {
            component: FLOAT,
            normalized: false,
            width,
            values,
        }
    }

    pub fn rows(&self) -> usize {
        self.values.len() / self.width.max(1)
    }
}

#[derive(Clone, Debug, Default)]
pub(super) struct Prim {
    pub indices: Vec<u32>,
    pub attributes: BTreeMap<String, Typed>,
    pub targets: Vec<BTreeMap<String, Typed>>,
    pub zero_targets: usize,
    pub material: Option<usize>,
    pub hashed: BTreeSet<String>,
    pub extras: Option<Value>,
}

impl Prim {
    pub fn decoded(&self) -> Decoded {
        let plain = |m: &BTreeMap<String, Typed>| {
            m.iter()
                .map(|(k, t)| {
                    let a = Attribute {
                        width: t.width,
                        values: t.values.clone(),
                    };
                    (k.clone(), a)
                })
                .collect()
        };
        Decoded {
            indices: self.indices.clone(),
            attributes: plain(&self.attributes),
            targets: self.targets.iter().map(plain).collect(),
        }
    }

    pub fn hash(&self) -> String {
        decoded::geometry_hash(&self.decoded(), Some(&self.hashed))
    }

    fn key(&self, positions_only: bool) -> String {
        let d = self.decoded();
        let all = decoded::keys(&d);
        let kept: BTreeSet<String> = match positions_only {
            true => ["POSITION".to_string()].into(),
            false => all,
        };
        format!(
            "{}:{:?}:{}",
            decoded::geometry_hash(&d, Some(&kept)),
            self.material,
            self.zero_targets
        )
    }
}

pub(super) struct MeshOut {
    pub name: String,
    pub item: String,
    pub prims: Vec<Prim>,
    pub extras: Option<Value>,
    pub weights: Option<Value>,
}

pub(super) struct NodeOut {
    pub name: String,
    pub item: String,
    pub trs: Trs,
    pub residual: M3,
    pub world: Rows,
    pub mesh: Option<usize>,
    pub camera: Option<usize>,
    pub light: Option<usize>,
    pub rows: Vec<Rows>,
    pub local: Rows,
    pub prims: Vec<Prim>,
    pub extras: Map<String, Value>,
    pub children: Vec<usize>,
    pub skin: Option<usize>,
    pub attrs: Vec<(String, usize, Vec<f64>)>,
    pub source: Option<usize>,
}

pub(super) struct SkinOut {
    pub joints: Vec<usize>,
    pub inverse: Option<Vec<f64>>,
    pub skeleton: Option<usize>,
    pub own: Map<String, Value>,
}

pub(super) enum Source {
    Evaluated {
        material: Box<Material>,
        unwritten: Vec<&'static str>,
    },
    Asset {
        sha: String,
        index: usize,
    },
    Paint,
}

pub(super) struct MatOut {
    pub name: String,
    pub json: Value,
    pub source: Source,
}

pub(super) struct Channel {
    pub node: usize,
    pub worlds: Vec<Rows>,
    pub paths: [bool; 3],
}

#[derive(Clone, Debug)]
pub(super) struct ClipAsk {
    pub name: String,
    pub from: f64,
    pub to: f64,
    pub num: u64,
    pub den: u64,
    pub looping: bool,
    pub joints: Option<String>,
}

impl ClipAsk {
    pub fn keys(&self, num: u64, den: u64) -> Vec<u64> {
        let span = self.to - self.from;
        let mut k = 0u64;
        let mut out = Vec::new();
        loop {
            let at = k as f64 * den as f64 / num as f64;
            let inside = match self.looping {
                true => at < span - 1e-12,
                false => at <= span + 1e-12,
            };
            if !inside {
                break out;
            }
            out.push(k);
            k += 1;
        }
    }
}

pub(super) struct ClipOut {
    pub ask: ClipAsk,
    pub times: Vec<f64>,
    pub channels: Vec<Channel>,
    pub grid: Vec<f64>,
    pub truth: Vec<(usize, Vec<Rows>)>,
    pub delivered: Vec<super::joints::Delivered>,
    pub baked: Option<Vec<String>>,
}

#[derive(Default)]
pub(super) struct Plan {
    pub nodes: Vec<NodeOut>,
    pub meshes: Vec<MeshOut>,
    pub materials: Vec<MatOut>,
    pub cameras: Vec<Value>,
    pub lights: Vec<Value>,
    pub clips: Vec<ClipOut>,
    pub passed: Vec<super::passed::Passed>,
    pub passed_nodes: Vec<super::passed::Placed>,
    pub skins: Vec<SkinOut>,
    pub warnings: Vec<Value>,
    pub extensions: BTreeSet<String>,
    pub assets: BTreeMap<String, Vec<u8>>,
    pub contents: Vec<Value>,
    pub attrs_written: BTreeSet<(String, String)>,
    pub images: Vec<(Vec<u8>, String)>,
    pub textures: Vec<Value>,
    by_texture: BTreeMap<String, usize>,
    by_key: BTreeMap<String, usize>,
    by_material: BTreeMap<String, usize>,
}

pub(super) struct Plants {
    pub drops_unlisted_item: bool,
    pub teeth_without_targets: bool,
    pub shares_matching_mesh: bool,
    pub drops_volume: bool,
    pub instances_as_meshes: bool,
    pub drops_shift: bool,
}

pub(super) fn shown(x: f64) -> f64 {
    (x * 1e6).round() / 1e6 + 0.0
}

fn item_of(id: &str) -> &str {
    id.split('#').next().unwrap_or(id)
}

fn kind_of<'a>(doc: &'a Value, item: &str) -> &'a str {
    doc.pointer(&format!("/items/{}/kind", pointer_escape(item)))
        .and_then(Value::as_str)
        .unwrap_or("item")
}

pub(super) fn pointer_escape(s: &str) -> String {
    s.replace('~', "~0").replace('/', "~1")
}

fn status_bound(doc: &Value, item: &str) -> bool {
    let prefix = format!("items/{item}/");
    doc.get("status_bindings")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .any(|(_, b)| {
            b.get("target")
                .and_then(Value::as_str)
                .is_some_and(|t| t.trim_start_matches('/').starts_with(&prefix))
        })
}

fn unit_shape(shape: Shape) -> Prim {
    let (v, i) = deep_scene3d_render::mesh::geometry(shape);
    let stride = deep_scene3d_render::mesh::FLOATS;
    let pick = |from: usize, n: usize| -> Vec<f64> {
        v.chunks(stride)
            .flat_map(|r| r[from..from + n].iter().map(|x| f64::from(*x)))
            .collect()
    };
    let mut normals = pick(3, 3);
    for n in normals.chunks_mut(3) {
        let u = trs::unit([n[0], n[1], n[2]]);
        n.copy_from_slice(&u);
    }
    let mut prim = Prim {
        indices: i,
        ..Prim::default()
    };
    prim.attributes
        .insert("POSITION".into(), Typed::float(3, pick(0, 3)));
    prim.attributes
        .insert("NORMAL".into(), Typed::float(3, normals));
    prim.attributes
        .insert("TEXCOORD_0".into(), Typed::float(2, pick(7, 2)));
    prim.hashed = prim.attributes.keys().cloned().collect();
    prim
}

fn built(m: &deep_canvas_scene3d::geom::Mesh) -> Prim {
    let n = m.positions.len();
    let flat2 = |v: &[[f64; 2]]| v.iter().flatten().copied().collect::<Vec<f64>>();
    let mut prim = Prim {
        indices: m.indices.clone(),
        ..Prim::default()
    };
    prim.attributes.insert(
        "POSITION".into(),
        Typed::float(3, m.positions.iter().flatten().copied().collect()),
    );
    if m.normals.len() == n {
        let normals = m.normals.iter().flat_map(|v| trs::unit(*v)).collect();
        prim.attributes
            .insert("NORMAL".into(), Typed::float(3, normals));
    }
    if m.uv0.len() == n {
        prim.attributes
            .insert("TEXCOORD_0".into(), Typed::float(2, flat2(&m.uv0)));
    }
    if m.uv1.len() == n {
        prim.attributes
            .insert("TEXCOORD_1".into(), Typed::float(2, flat2(&m.uv1)));
    }
    let tangents_whole = m.tangents.len() == n
        && m.normals.len() == n
        && m.tangents
            .iter()
            .all(|t| t[0].hypot(t[1]).hypot(t[2]) > 1e-9 && t[3].abs() == 1.0);
    if tangents_whole {
        let values = m
            .tangents
            .iter()
            .flat_map(|t| {
                let u = trs::unit([t[0], t[1], t[2]]);
                [u[0], u[1], u[2], t[3]]
            })
            .collect();
        prim.attributes
            .insert("TANGENT".into(), Typed::float(4, values));
    }
    let channel = |c: &str| {
        m.attributes
            .get(&format!("color.{c}"))
            .filter(|v| v.len() == n)
    };
    if let (Some(r), Some(g), Some(b)) = (channel("r"), channel("g"), channel("b")) {
        let a = channel("a");
        let width = if a.is_some() { 4 } else { 3 };
        let values = (0..n)
            .flat_map(|k| {
                let mut c = vec![srgb_decode(r[k]), srgb_decode(g[k]), srgb_decode(b[k])];
                if let Some(a) = a {
                    c.push(a[k]);
                }
                c
            })
            .collect();
        prim.attributes
            .insert("COLOR_0".into(), Typed::float(width, values));
    }
    prim.hashed = prim.attributes.keys().cloned().collect();
    if prim.attributes.contains_key("TEXCOORD_1") && !prim.attributes.contains_key("TEXCOORD_0") {
        prim.attributes
            .insert("TEXCOORD_0".into(), Typed::float(2, vec![0.0; 2 * n]));
    }
    prim
}

fn bake(prim: &mut Prim, m: &Rows) {
    if *m == IDENTITY_ROWS {
        return;
    }
    let linear: M3 = [0, 1, 2].map(|r| [m[r][0], m[r][1], m[r][2]]);
    let inverse = deep_canvas_scene3d::cut::inverse(m);
    let normal_map =
        trs::transpose(&[0, 1, 2].map(|r| [inverse[r][0], inverse[r][1], inverse[r][2]]));
    let mut each = |name: &str, width: usize, f: &dyn Fn([f64; 3]) -> [f64; 3]| {
        if let Some(a) = prim.attributes.get_mut(name) {
            for v in a.values.chunks_mut(width) {
                let r = f([v[0], v[1], v[2]]);
                v[..3].copy_from_slice(&r);
            }
        }
    };
    each("POSITION", 3, &|p| trs::point(m, p));
    each("NORMAL", 3, &|n| trs::unit(trs::apply(&normal_map, n)));
    each("TANGENT", 4, &|t| trs::unit(trs::apply(&linear, t)));
    for target in &mut prim.targets {
        if let Some(a) = target.get_mut("POSITION") {
            for v in a.values.chunks_mut(3) {
                let r = trs::apply(&linear, [v[0], v[1], v[2]]);
                v.copy_from_slice(&r);
            }
        }
    }
}

fn camera_json(cam: &Camera, id: &str, warnings: &mut Vec<Value>) -> (Value, Rows) {
    let [w, h] = cam.size;
    let [c, s] = cam.roll;
    let along = |a: [f64; 3], k: f64, b: [f64; 3], l: f64| -> [f64; 3] {
        [
            a[0] * k + b[0] * l,
            a[1] * k + b[1] * l,
            a[2] * k + b[2] * l,
        ]
    };
    let right = along(cam.right, c, cam.up, s);
    let up = along(cam.right, -s, cam.up, c);
    let back = cam.forward.map(|x| -x);
    let world = [
        [right[0], up[0], back[0], cam.eye[0]],
        [right[1], up[1], back[1], cam.eye[1]],
        [right[2], up[2], back[2], cam.eye[2]],
    ];
    let gltf = if cam.perspective {
        json!({"name": id, "type": "perspective", "perspective": {
            "yfov": 2.0 * atan((h / 2.0) / cam.scale), "aspectRatio": w / h, "znear": cam.near, "zfar": cam.far}})
    } else {
        if cam.near < 0.0 {
            warnings.push(json!({"item": id, "what": format!(
                "near plane {} m behind the eye dropped: glTF's orthographic znear is 0 or more", shown(-cam.near))}));
        }
        json!({"name": id, "type": "orthographic", "orthographic": {
            "xmag": (w / 2.0) / cam.scale, "ymag": (h / 2.0) / cam.scale, "znear": cam.near.max(0.0), "zfar": cam.far}})
    };
    (gltf, world)
}

fn frame_shift(cam: &Camera) -> [f64; 2] {
    let [w, h] = cam.size;
    [
        shown((cam.centre[0] - w / 2.0) / w),
        shown((cam.centre[1] - h / 2.0) / h),
    ]
}

fn aimed(right: [f64; 3], toward: [f64; 3], at: [f64; 3]) -> Rows {
    let z = trs::unit(toward.map(|x| -x));
    let x0 = trs::unit(right);
    let d = x0[0] * z[0] + x0[1] * z[1] + x0[2] * z[2];
    let mut x = trs::unit([x0[0] - d * z[0], x0[1] - d * z[1], x0[2] - d * z[2]]);
    if !x.iter().any(|v| v.abs() > 1e-9) {
        x = trs::unit(if z[0].abs() < 0.9 {
            [1.0, 0.0, 0.0]
        } else {
            [0.0, 1.0, 0.0]
        });
        let d = x[0] * z[0] + x[1] * z[1] + x[2] * z[2];
        x = trs::unit([x[0] - d * z[0], x[1] - d * z[1], x[2] - d * z[2]]);
    }
    let y = [
        z[1] * x[2] - z[2] * x[1],
        z[2] * x[0] - z[0] * x[2],
        z[0] * x[1] - z[1] * x[0],
    ];
    [
        [x[0], y[0], z[0], at[0]],
        [x[1], y[1], z[1], at[1]],
        [x[2], y[2], z[2], at[2]],
    ]
}

pub(super) fn node_worlds(doc: &Value, scene: &Scene) -> BTreeMap<String, Rows> {
    let mut out = BTreeMap::new();
    for s in scene
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .filter(|s| !s.cast_only)
    {
        out.entry(s.id.clone()).or_insert(s.model);
    }
    if let Some(id) = view_camera(doc) {
        let (_, world) = camera_json(&scene.camera, id, &mut Vec::new());
        out.insert(id.to_string(), world);
    }
    for l in &scene.lights {
        out.entry(l.id.clone())
            .or_insert_with(|| aimed(l.axes[0], l.dir, l.pos));
    }
    out
}

pub(super) fn view_camera(doc: &Value) -> Option<&str> {
    doc.get("camera").and_then(Value::as_str).filter(|c| {
        doc.pointer(&format!("/items/{}", pointer_escape(c)))
            .is_some()
    })
}

pub(super) struct Inputs<'a> {
    pub doc: &'a Value,
    pub whole: &'a Value,
    pub scene: &'a Scene,
    pub look: &'a Look3,
    pub read: &'a dyn Fn(&str) -> Option<Vec<u8>>,
    pub plants: &'a Plants,
    pub delivered: bool,
    pub parts: &'a Parts<'a>,
    pub placed: &'a BTreeMap<String, Rows>,
}

impl Plan {
    fn warn(&mut self, item: &str, what: String) {
        self.warnings.push(json!({"item": item, "what": what}));
    }

    fn mesh_of(&mut self, name: &str, item: &str, prims: Vec<Prim>, plants: &Plants) -> usize {
        let key: Vec<String> = prims
            .iter()
            .map(|p| p.key(plants.shares_matching_mesh))
            .collect();
        let key = key.join("|");
        if let Some(i) = self.by_key.get(&key) {
            return *i;
        }
        self.meshes.push(MeshOut {
            name: name.to_string(),
            item: item.to_string(),
            prims,
            extras: None,
            weights: None,
        });
        self.by_key.insert(key, self.meshes.len() - 1);
        self.meshes.len() - 1
    }

    fn node(&mut self, name: &str, item: &str, kind: &str, world: Rows) -> &mut NodeOut {
        let (trs, residual) = trs::decompose(&world);
        let mut extras = Map::new();
        extras.insert("id".into(), json!(item));
        extras.insert("kind".into(), json!(kind));
        self.nodes.push(NodeOut {
            name: name.to_string(),
            item: item.to_string(),
            trs,
            residual,
            world,
            mesh: None,
            camera: None,
            light: None,
            rows: Vec::new(),
            local: IDENTITY_ROWS,
            prims: Vec::new(),
            extras,
            children: Vec::new(),
            skin: None,
            attrs: Vec::new(),
            source: None,
        });
        self.nodes.last_mut().expect("pushed")
    }

    fn material_for(&mut self, inp: &Inputs, s: &Solid, item: &str) -> Option<usize> {
        let named = inp
            .doc
            .pointer(&format!("/items/{}/material", pointer_escape(item)))
            .and_then(Value::as_str);
        if let (Some(name), Some(m)) = (named, s.material.as_deref()) {
            if let Some(i) = self.by_material.get(name) {
                return Some(*i);
            }
            let raw = inp
                .doc
                .pointer(&format!("/items/{}/params", pointer_escape(name)))
                .cloned()
                .unwrap_or(Value::Null);
            let (json, unwritten, warnings) =
                material::write(name, m, &raw, inp.plants.drops_volume);
            for w in warnings {
                self.warn(name, w);
            }
            self.extensions.extend(material::extensions(&json));
            self.materials.push(MatOut {
                name: name.to_string(),
                json,
                source: Source::Evaluated {
                    material: Box::new(*m),
                    unwritten,
                },
            });
            self.by_material
                .insert(name.to_string(), self.materials.len() - 1);
            return Some(self.materials.len() - 1);
        }
        let key = format!("{item}\u{0}paint");
        if let Some(i) = self.by_material.get(&key) {
            return Some(*i);
        }
        let params = inp
            .doc
            .pointer(&format!("/items/{}/params", pointer_escape(item)))
            .cloned()
            .unwrap_or(Value::Null);
        let role = params
            .pointer("/paint/fill/role")
            .or_else(|| params.pointer("/paint/stroke/role"))
            .and_then(Value::as_str);
        let status = |r: &str| r.starts_with("status.");
        let color = match role {
            Some(r) if status(r) => None,
            Some(r) => inp.look.role(r),
            None if status_bound(inp.doc, item) => None,
            None => Some(s.color),
        };
        let color = match color {
            Some(c) => c,
            None => {
                self.warn(item, "its paint is a status color, which never leaves in an export: written with the default material's color".into());
                [204, 204, 204]
            }
        };
        let base: Vec<f64> = color
            .iter()
            .map(|c| srgb_decode(f64::from(*c) / 255.0))
            .chain([1.0])
            .collect();
        self.materials.push(MatOut {
            name: item.to_string(),
            json: json!({"name": item, "pbrMetallicRoughness": {"baseColorFactor": base, "metallicFactor": 0.0, "roughnessFactor": 0.5}}),
            source: Source::Paint,
        });
        self.by_material.insert(key, self.materials.len() - 1);
        Some(self.materials.len() - 1)
    }

    fn solid_prim(&mut self, s: &Solid) -> Option<Prim> {
        match (&s.shape, &s.mesh) {
            (Shape::Built(_), Some(m)) if !m.indices.is_empty() => Some(built(m)),
            (Shape::Built(_), _) => None,
            (shape, _) => Some(unit_shape(*shape)),
        }
    }

    fn extra_warnings(&mut self, s: &Solid, item: &str) {
        if s.maps.is_some() {
            self.warn(
                item,
                "its texture maps not written: the glTF export writes no textures".into(),
            );
        }
        if s.lod.is_some() {
            self.warn(
                item,
                "its levels of detail not written: the glTF export writes the drawn mesh".into(),
            );
        }
    }
}

fn instancer_of<'a>(doc: &Value, id: &'a str) -> Option<(&'a str, usize)> {
    let mut parts = id.split('#');
    let first = parts.next()?;
    if kind_of(doc, first) != "instance@1" {
        return None;
    }
    let _element = parts.next()?;
    let k = parts.next().and_then(|k| k.parse().ok()).unwrap_or(0);
    Some((first, k))
}

pub(super) struct Part<'s> {
    pub members: Vec<(&'s Solid, Rows)>,
    pub local: Rows,
}

pub(super) type Parts<'s> = BTreeMap<(String, usize, usize), Part<'s>>;

fn element_places(doc: &Value, inst: &str, placed: &BTreeMap<String, Rows>) -> Option<Places> {
    let params = doc.pointer(&format!("/items/{}/params", pointer_escape(inst)))?;
    if params.get("from").is_some_and(|f| !f.is_null()) {
        return None;
    }
    let at = placed.get(inst)?;
    let (_, elements) = deep_canvas_scene3d::cut::elements(params, "").ok()?;
    Some(
        elements
            .iter()
            .map(|e| (e.id, (e.proto, trs::times(at, &e.at))))
            .collect(),
    )
}

fn fits(a: &Rows, b: &Rows) -> bool {
    (0..3).all(|r| (0..4).all(|c| (a[r][c] - b[r][c]).abs() <= 1e-9 * b[r][c].abs().max(1.0)))
}

pub(super) fn placed_worlds(doc: &Value, t: i64) -> BTreeMap<String, Rows> {
    deep_canvas_scene3d::scene::placed_at(doc, t)
        .map(|all| all.into_iter().map(|(id, _, m)| (id, m)).collect())
        .unwrap_or_default()
}

fn item_split(item: Option<&Rows>, model: &Rows) -> (Rows, Rows) {
    if let Some(w) = item {
        let local = trs::times(&deep_canvas_scene3d::cut::inverse(w), model);
        if fits(&trs::times(w, &local), model) {
            return (*w, local);
        }
    }
    (*model, IDENTITY_ROWS)
}

type Places = BTreeMap<u64, (usize, Rows)>;

pub(super) fn instanced<'s>(
    doc: &Value,
    scene: &'s Scene,
    placed: &BTreeMap<String, Rows>,
) -> Parts<'s> {
    let mut known: BTreeMap<String, Option<Places>> = BTreeMap::new();
    let mut shapes: BTreeMap<String, Vec<Shape>> = BTreeMap::new();
    let mut parts: Parts = BTreeMap::new();
    for s in scene
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .filter(|s| !s.cast_only)
    {
        let Some((inst, k)) = instancer_of(doc, &s.id) else {
            continue;
        };
        let places = known
            .entry(inst.to_string())
            .or_insert_with(|| element_places(doc, inst, placed));
        let element = s.id.split('#').nth(1).and_then(|e| e.parse::<u64>().ok());
        let (proto, row) = match (places.as_ref(), element) {
            (Some(m), Some(e)) if m.contains_key(&e) => m[&e],
            _ => {
                let list = shapes.entry(inst.to_string()).or_default();
                let at = list.iter().position(|x| *x == s.shape).unwrap_or_else(|| {
                    list.push(s.shape);
                    list.len() - 1
                });
                (usize::MAX - at, s.model)
            }
        };
        parts
            .entry((inst.to_string(), proto, k))
            .or_insert_with(|| Part {
                members: Vec::new(),
                local: IDENTITY_ROWS,
            })
            .members
            .push((s, row));
    }
    for part in parts.values_mut() {
        if part.members.iter().any(|(s, _)| s.batch > 0) {
            part.members.sort_by_key(|(s, _)| s.row);
        }
        let (first, row) = part.members[0];
        let local = trs::times(&deep_canvas_scene3d::cut::inverse(&row), &first.model);
        if part
            .members
            .iter()
            .all(|(s, r)| fits(&trs::times(r, &local), &s.model))
        {
            part.local = local;
        } else {
            part.members.iter_mut().for_each(|(s, r)| *r = s.model);
        }
    }
    parts
}

pub(super) type Sources = (BTreeMap<String, usize>, BTreeMap<String, Vec<Vec<Rows>>>);

pub(super) fn instanced_sources(parts: &Parts) -> Sources {
    let mut count: BTreeMap<String, usize> = BTreeMap::new();
    let mut models: BTreeMap<String, Vec<Vec<Rows>>> = BTreeMap::new();
    for ((inst, _, _), part) in parts {
        *count.entry(inst.clone()).or_default() += 1;
        models
            .entry(inst.clone())
            .or_default()
            .push(part.members.iter().map(|(s, _)| s.model).collect());
    }
    (count, models)
}

fn prototypes(doc: &Value, inst: &str) -> Vec<String> {
    let params = doc.pointer(&format!("/items/{}/params", pointer_escape(inst)));
    let of = params.and_then(|p| p.get("of"));
    match of {
        Some(Value::String(s)) => vec![s.clone()],
        Some(Value::Array(a)) => a
            .iter()
            .filter_map(Value::as_str)
            .map(str::to_string)
            .collect(),
        _ => Vec::new(),
    }
}

fn asset_material(json: &Value, item: &str, warnings: &mut Vec<Value>) -> Value {
    fn strip(v: &mut Value, at: &str, item: &str, warnings: &mut Vec<Value>) {
        if let Some(o) = v.as_object_mut() {
            let textures: Vec<String> = o
                .keys()
                .filter(|k| k.ends_with("Texture") && *k != "extras")
                .cloned()
                .collect();
            for k in textures {
                o.remove(&k);
                warnings.push(json!({"item": item, "what": format!("{at}{k} not written: the glTF export writes no textures")}));
            }
            for (k, child) in o.iter_mut().filter(|(k, _)| *k != "extras") {
                strip(child, &format!("{at}{k}/"), item, warnings);
            }
        }
    }
    let mut out = json.clone();
    strip(&mut out, "material ", item, warnings);
    out
}

fn image_bytes(file: &decoded::File, image: &Value) -> Option<(Vec<u8>, String)> {
    if let Some(view) = image.get("bufferView").and_then(Value::as_u64) {
        let v = file.doc.pointer(&format!("/bufferViews/{view}"))?;
        let at = v.get("byteOffset").and_then(Value::as_u64).unwrap_or(0) as usize;
        let len = v.get("byteLength").and_then(Value::as_u64)? as usize;
        let mime = image.get("mimeType").and_then(Value::as_str)?.to_string();
        return Some((file.bin.get(at..at + len)?.to_vec(), mime));
    }
    let uri = image.get("uri").and_then(Value::as_str)?;
    let (head, data) = uri.strip_prefix("data:")?.split_once(";base64,")?;
    Some((deep_canvas::base64::decode(data)?, head.to_string()))
}

fn delivered_material(json: &Value, file: &decoded::File, sha: &str, plan: &mut Plan) -> Value {
    fn walk(v: &mut Value, file: &decoded::File, sha: &str, plan: &mut Plan) {
        let Some(o) = v.as_object_mut() else { return };
        for (k, child) in o.iter_mut() {
            let index = child.get("index").and_then(Value::as_u64);
            match (k.ends_with("Texture"), index) {
                (true, Some(i)) => {
                    let key = format!("{sha}\u{0}{i}");
                    let mapped = match plan.by_texture.get(&key) {
                        Some(t) => Some(*t),
                        None => {
                            let texture = file.doc.pointer(&format!("/textures/{i}"));
                            let image = texture
                                .and_then(|t| t.get("source"))
                                .and_then(Value::as_u64)
                                .and_then(|s| file.doc.pointer(&format!("/images/{s}")))
                                .and_then(|img| image_bytes(file, img));
                            image.map(|img| {
                                plan.images.push(img);
                                let mut t = json!({"source": plan.images.len() - 1});
                                if let Some(sampler) = texture
                                    .and_then(|t| t.get("sampler"))
                                    .and_then(Value::as_u64)
                                    .and_then(|s| file.doc.pointer(&format!("/samplers/{s}")))
                                {
                                    t["sampler"] = sampler.clone();
                                }
                                plan.textures.push(t);
                                plan.by_texture.insert(key, plan.textures.len() - 1);
                                plan.textures.len() - 1
                            })
                        }
                    };
                    match mapped {
                        Some(t) => child["index"] = json!(t),
                        None => *child = Value::Null,
                    }
                }
                _ => walk(child, file, sha, plan),
            }
        }
        o.retain(|_, v| !v.is_null());
    }
    let mut out = json.clone();
    walk(&mut out, file, sha, plan);
    out
}

pub(super) fn typed_of(
    file: &decoded::File,
    accessor: usize,
    position: bool,
) -> Result<Typed, String> {
    let a = file.accessor(accessor).map_err(|e| e.to_string())?;
    let json = file.doc.pointer(&format!("/accessors/{accessor}"));
    let component = json
        .and_then(|j| j.get("componentType"))
        .and_then(Value::as_u64)
        .unwrap_or(u64::from(FLOAT)) as u32;
    let normalized = json
        .and_then(|j| j.get("normalized"))
        .and_then(Value::as_bool)
        .unwrap_or(false);
    Ok(match position || component == FLOAT {
        true => Typed::float(a.width, a.values),
        false => Typed {
            component,
            normalized,
            width: a.width,
            values: a.values,
        },
    })
}

fn asset_prims(
    file: &decoded::File,
    mesh: usize,
    item: &str,
    plants: &Plants,
    warnings: &mut Vec<Value>,
) -> Result<Vec<(Prim, Option<usize>)>, String> {
    let prims = file
        .doc
        .pointer(&format!("/meshes/{mesh}/primitives"))
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let mut out = Vec::new();
    for (k, p) in prims.iter().enumerate() {
        let mode = p.get("mode").and_then(Value::as_u64).unwrap_or(4);
        if !matches!(mode, 4..=6) {
            warnings.push(json!({"item": item, "what": format!("mesh {mesh}'s primitive {k} (mode {mode}) not written: the glTF export writes triangles")}));
            continue;
        }
        let d = file.primitive(mesh, k).map_err(|e| e.to_string())?;
        let mut prim = Prim {
            indices: d.indices.clone(),
            hashed: decoded::keys(&d),
            extras: p.get("extras").cloned(),
            ..Prim::default()
        };
        let read = |set: &Value| -> Result<BTreeMap<String, Typed>, String> {
            let mut m = BTreeMap::new();
            for (name, i) in set.as_object().into_iter().flatten() {
                let i = i.as_u64().ok_or("an attribute without its accessor")? as usize;
                m.insert(name.clone(), typed_of(file, i, name == "POSITION")?);
            }
            Ok(m)
        };
        prim.attributes = read(p.get("attributes").unwrap_or(&Value::Null))?;
        for t in p
            .get("targets")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            prim.targets.push(read(t)?);
        }
        let material = p
            .get("material")
            .and_then(Value::as_u64)
            .map(|m| m as usize);
        out.push((prim, material));
    }
    let most = out.iter().map(|(p, _)| p.targets.len()).max().unwrap_or(0);
    if !plants.teeth_without_targets {
        for (p, _) in out.iter_mut().filter(|(p, _)| p.targets.is_empty()) {
            p.zero_targets = most;
        }
    }
    Ok(out)
}

pub(super) fn build(inp: &Inputs) -> Result<Plan, String> {
    let doc = inp.doc;
    let scene = inp.scene;
    let mut plan = Plan::default();
    let mut written: BTreeSet<String> = BTreeSet::new();
    let cam_id = view_camera(doc);
    if let Some(id) = cam_id {
        let (gltf, world) = camera_json(&scene.camera, id, &mut plan.warnings);
        let [x, y] = frame_shift(&scene.camera);
        if [x, y] != [0.0, 0.0] && !inp.plants.drops_shift {
            plan.warn(id, format!(
                "lens shift [{x}, {y}] (fractions of the frame) dropped: glTF cameras carry no shift, so the file's camera looks along the unshifted axis"));
        }
        plan.cameras.push(gltf);
        let n = plan.node(id, id, "camera@1", world);
        n.camera = Some(0);
        written.insert(id.to_string());
    }
    let mut lit: BTreeSet<String> = BTreeSet::new();
    for l in &scene.lights {
        let item = item_of(&l.id).to_string();
        if l.kind == LightKind::Area {
            plan.warn(
                &item,
                "area light not written: KHR_lights_punctual holds no area lights".into(),
            );
            continue;
        }
        let color = l.color;
        let mut light = json!({"name": l.id, "color": color, "intensity": l.intensity});
        match l.kind {
            LightKind::Sun => light["type"] = json!("directional"),
            LightKind::Point => light["type"] = json!("point"),
            _ => {
                light["type"] = json!("spot");
                light["spot"] = json!({"innerConeAngle": l.cone[1].clamp(-1.0, 1.0).acos(), "outerConeAngle": l.cone[0].clamp(-1.0, 1.0).acos()});
            }
        }
        if l.kind != LightKind::Sun && l.range.is_finite() && l.range > 0.0 && !l.auto_range {
            light["range"] = json!(l.range);
        }
        plan.lights.push(light);
        let index = plan.lights.len() - 1;
        let kind = kind_of(doc, &item).to_string();
        let n = plan.node(&l.id, &item, &kind, aimed(l.axes[0], l.dir, l.pos));
        n.light = Some(index);
        lit.insert(l.id.clone());
        written.insert(item);
    }
    if let Some(sun) = scene.sun.as_ref().filter(|s| !lit.contains(&s.id)) {
        let item = item_of(&sun.id).to_string();
        plan.lights.push(json!({"name": sun.id, "type": "directional", "color": [1.0, 1.0, 1.0], "intensity": sun.illuminance}));
        let index = plan.lights.len() - 1;
        let kind = kind_of(doc, &item).to_string();
        let toward = sun.toward.map(|x| -x);
        let right = if toward[1].abs() < 0.9 {
            [0.0, 1.0, 0.0]
        } else {
            [1.0, 0.0, 0.0]
        };
        let right = [
            right[1] * toward[2] - right[2] * toward[1],
            right[2] * toward[0] - right[0] * toward[2],
            right[0] * toward[1] - right[1] * toward[0],
        ];
        let n = plan.node(&sun.id, &item, &kind, aimed(right, toward, [0.0; 3]));
        n.light = Some(index);
        written.insert(item);
    }
    if !plan.lights.is_empty() {
        plan.extensions.insert("KHR_lights_punctual".into());
    }
    let solids: Vec<&Solid> = scene
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .filter(|s| !s.cast_only)
        .collect();
    let mut assets: BTreeMap<String, Vec<&Solid>> = BTreeMap::new();
    let mut plain: Vec<(String, Vec<&Solid>)> = Vec::new();
    for s in solids.iter().copied() {
        if instancer_of(doc, &s.id).is_some() {
            continue;
        }
        let item = item_of(&s.id);
        if kind_of(doc, item) == "mesh.asset@1" {
            assets.entry(item.to_string()).or_default().push(s);
            continue;
        }
        match plain
            .iter_mut()
            .find(|(id, group)| *id == s.id && group[0].model == s.model)
        {
            Some((_, group)) => group.push(s),
            None => plain.push((s.id.clone(), vec![s])),
        }
    }
    let items = doc.get("items").and_then(Value::as_object);
    let protos: BTreeSet<String> = items
        .into_iter()
        .flat_map(|m| m.keys())
        .filter(|id| kind_of(doc, id) == "instance@1")
        .flat_map(|id| prototypes(doc, id))
        .collect();
    for id in items.into_iter().flat_map(|m| m.keys()) {
        if kind_of(doc, id) == "mesh.asset@1" && !protos.contains(id) && !hidden(doc, id) {
            assets.entry(id.clone()).or_default();
        }
    }
    for (id, group) in plain {
        let item = item_of(&id).to_string();
        let kind = kind_of(doc, &item).to_string();
        let (world, local) = item_split(inp.placed.get(&item), &group[0].model);
        let (_, residual) = trs::decompose(&world);
        let baked = trs::times(&trs::with_residual(&IDENTITY_ROWS, &residual), &local);
        let mut prims = Vec::new();
        for s in &group {
            let Some(mut prim) = plan.solid_prim(s) else {
                continue;
            };
            bake(&mut prim, &baked);
            prim.material = plan.material_for(inp, s, &item);
            plan.extra_warnings(s, &item);
            prims.push(prim);
        }
        if prims.is_empty() {
            continue;
        }
        let mesh = plan.mesh_of(&id, &item, prims.clone(), inp.plants);
        let n = plan.node(&id, &item, &kind, world);
        n.mesh = Some(mesh);
        n.local = local;
        n.prims = prims;
        written.insert(item);
    }
    for (item, group) in &assets {
        place_asset(&mut plan, inp, item, group)?;
        written.insert(item.clone());
    }
    let mut count: BTreeMap<&str, usize> = BTreeMap::new();
    for (inst, _, _) in inp.parts.keys() {
        *count.entry(inst.as_str()).or_default() += 1;
    }
    let mut ordinal: BTreeMap<&str, usize> = BTreeMap::new();
    for ((inst, proto, _), part) in inp.parts {
        let n = ordinal.entry(inst.as_str()).or_default();
        let name = match count.get(inst.as_str()) {
            Some(1) => inst.clone(),
            _ => format!("{inst}#{n}"),
        };
        *n += 1;
        let (first, _) = part.members[0];
        let Some(mut prim) = plan.solid_prim(first) else {
            continue;
        };
        let of = prototypes(doc, inst);
        let owner = of.get(*proto).map_or(inst.as_str(), String::as_str);
        prim.material = plan.material_for(inp, first, owner);
        plan.extra_warnings(first, inst);
        if inp.plants.instances_as_meshes {
            for (r, (s, _)) in part.members.iter().enumerate() {
                let mut own = prim.clone();
                own.extras = Some(json!({"row": r}));
                let mesh = plan.meshes.len();
                plan.meshes.push(MeshOut {
                    name: format!("{name}#{r}"),
                    item: inst.clone(),
                    prims: vec![own],
                    extras: None,
                    weights: None,
                });
                let n = plan.node(&format!("{name}#{r}"), inst, "instance@1", s.model);
                n.mesh = Some(mesh);
                n.prims = vec![prim.clone()];
                n.extras.insert("of".into(), json!(of));
            }
            written.insert(inst.clone());
            continue;
        }
        bake(&mut prim, &part.local);
        let rows: Vec<Rows> = part.members.iter().map(|(_, r)| *r).collect();
        let mesh = plan.mesh_of(&name, inst, vec![prim.clone()], inp.plants);
        let n = plan.node(&name, inst, "instance@1", IDENTITY_ROWS);
        n.mesh = Some(mesh);
        n.prims = vec![prim];
        n.local = part.local;
        n.extras.insert("of".into(), json!(of));
        let sheared = rows.iter().any(|r| !trs::is_identity(&trs::decompose(r).1));
        n.rows = rows;
        n.attrs = attrs::element_attrs(doc, inst, &part.members);
        let names: Vec<String> = n.attrs.iter().map(|(name, ..)| name.clone()).collect();
        plan.attrs_written
            .extend(names.into_iter().map(|a| (inst.clone(), a)));
        if sheared {
            plan.warn(inst, "a row's shear not written: EXT_mesh_gpu_instancing holds translation, rotation and scale".into());
        }
        plan.extensions.insert("EXT_mesh_gpu_instancing".into());
        written.insert(inst.clone());
    }
    let empty = Map::new();
    let items = inp
        .whole
        .get("items")
        .and_then(Value::as_object)
        .unwrap_or(&empty);
    let used: BTreeSet<&str> = plan
        .materials
        .iter()
        .filter(|m| matches!(m.source, Source::Evaluated { .. }))
        .map(|m| m.name.as_str())
        .collect();
    let mut dropped_one = false;
    let mut listed = Vec::new();
    for (id, item) in items {
        let kind = item.get("kind").and_then(Value::as_str).unwrap_or("item");
        let hidden = item.get("visible").and_then(Value::as_bool) == Some(false);
        let instanced_proto = plan.nodes.iter().any(|n| {
            n.extras
                .get("of")
                .and_then(Value::as_array)
                .is_some_and(|of| of.contains(&json!(id)))
        });
        let row = |state: &str, why: &str| json!({"path": id, "kind": "item", "state": state, "why": why});
        let held = match () {
            _ if written.contains(id) => Some(row("written", "")),
            _ if used.contains(id.as_str()) => {
                Some(row("written", "a material a written item draws with"))
            }
            _ if instanced_proto => Some(row(
                "written",
                "an instancer's element, written as its instanced mesh",
            )),
            _ if hidden => Some(row(
                "listed",
                "hidden (visible: false), so nothing of it is drawn or written",
            )),
            _ if kind == "group@1" => Some(row(
                "listed",
                "a group: its members are written as nodes of their own",
            )),
            _ => None,
        };
        if let Some(r) = held {
            plan.contents.push(r);
            continue;
        }
        if inp.plants.drops_unlisted_item && !dropped_one {
            dropped_one = true;
            continue;
        }
        let what = match kind {
            "material@1" => format!("material@1 not written: no written item names it; {HOLDS}"),
            "camera@1" => format!("camera@1 not written: it isn't the view's camera; {HOLDS}"),
            _ => format!("{kind} not written: {HOLDS}"),
        };
        plan.contents
            .push(json!({"path": id, "kind": "item", "state": "listed", "why": what}));
        listed.push(json!({"item": id, "what": what}));
    }
    plan.warnings.extend(listed);
    Ok(plan)
}

pub(super) const IDENTITY_ROWS: Rows = [
    [1.0, 0.0, 0.0, 0.0],
    [0.0, 1.0, 0.0, 0.0],
    [0.0, 0.0, 1.0, 0.0],
];

fn place_asset(plan: &mut Plan, inp: &Inputs, item: &str, group: &[&Solid]) -> Result<(), String> {
    let params = inp
        .doc
        .pointer(&format!("/items/{}/params", pointer_escape(item)))
        .cloned()
        .unwrap_or(Value::Null);
    let sha = params
        .get("sha256")
        .and_then(Value::as_str)
        .ok_or_else(|| format!("items/{item}/params/sha256"))?
        .to_string();
    let bytes =
        (inp.read)(&sha).ok_or_else(|| format!("items/{item}/params/sha256: asset_missing"))?;
    let file = decoded::open(&bytes).map_err(|e| e.to_string())?;
    let ids = deep_canvas_scene3d::gltf::import_ids(&file.doc).map_err(|e| e.to_string())?;
    let named = super::joints::node_ids(&file.doc, &ids);
    let nodes = file
        .doc
        .get("nodes")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let one = params
        .get("node")
        .filter(|n| n.get("scene").is_none())
        .cloned();
    let kind = kind_of(inp.doc, item).to_string();
    let item_world = || inp.placed.get(item).copied().unwrap_or(IDENTITY_ROWS);
    let scene_i = params
        .pointer("/node/scene")
        .and_then(Value::as_u64)
        .unwrap_or(0) as usize;
    let tree = asset_tree(&file.doc, scene_i);
    let mut asset_world: BTreeMap<usize, Rows> = BTreeMap::new();
    for (i, parent, local) in &tree {
        let w = parent
            .and_then(|p| asset_world.get(&p))
            .map_or(*local, |p| trs::times(p, local));
        asset_world.insert(*i, w);
    }
    let drawn: BTreeMap<&str, Rows> = group
        .iter()
        .map(|s| (s.id.split_once('#').map_or("", |(_, n)| n), s.model))
        .collect();
    let model = tree
        .iter()
        .filter(|(i, _, _)| nodes[*i].get("skin").is_none())
        .find_map(|(i, _, _)| {
            Some(trs::times(
                drawn.get(ids.get(*i)?.as_str())?,
                &deep_canvas_scene3d::cut::inverse(&asset_world[i]),
            ))
        })
        .unwrap_or_else(item_world);
    let mut placed: Vec<(String, usize, Rows)> = Vec::new();
    match &one {
        Some(n) => {
            let index = match n {
                Value::Number(i) => i.as_u64().map(|i| i as usize),
                Value::String(s) => nodes
                    .iter()
                    .position(|x| x.get("name").and_then(Value::as_str) == Some(s)),
                _ => None,
            };
            let index = index.ok_or_else(|| format!("items/{item}/params/node"))?;
            placed.push((
                item.to_string(),
                index,
                group.first().map_or_else(item_world, |s| s.model),
            ));
        }
        None => {
            for (i, _, _) in &tree {
                let (Some(id), node) = (ids.get(*i), &nodes[*i]) else {
                    continue;
                };
                if node.get("mesh").is_none()
                    || node
                        .pointer("/extensions/EXT_mesh_gpu_instancing")
                        .is_some()
                {
                    continue;
                }
                let world = drawn
                    .get(id.as_str())
                    .copied()
                    .unwrap_or_else(|| trs::times(&model, &asset_world[i]));
                placed.push((format!("{item}#{id}"), *i, world));
            }
        }
    }
    if one.is_some()
        && file
            .doc
            .get("skins")
            .and_then(Value::as_array)
            .is_some_and(|s| !s.is_empty())
    {
        plan.warn(item, "its skins not written: the glTF export writes the mesh in its bind pose, joints and weights as delivered".into());
    }
    let materials = file
        .doc
        .get("materials")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let mut written: BTreeMap<usize, usize> = BTreeMap::new();
    for (name, index, world) in placed {
        let node_json = &nodes[index];
        let Some(mesh_i) = node_json
            .get("mesh")
            .and_then(Value::as_u64)
            .map(|m| m as usize)
        else {
            continue;
        };
        let (_, residual) = trs::decompose(&world);
        let mut warnings = Vec::new();
        let prims = asset_prims(&file, mesh_i, item, inp.plants, &mut warnings)?;
        plan.warnings.extend(warnings);
        let mut out = Vec::new();
        for (mut prim, m) in prims {
            bake(&mut prim, &trs::with_residual(&IDENTITY_ROWS, &residual));
            prim.material = match m.and_then(|m| materials.get(m).map(|j| (m, j))) {
                Some((m, json)) => {
                    let key = format!("{sha}\u{0}{m}");
                    match plan.by_material.get(&key) {
                        Some(i) => Some(*i),
                        None => {
                            let mut warnings = Vec::new();
                            let json = match inp.delivered {
                                true => delivered_material(json, &file, &sha, plan),
                                false => asset_material(json, item, &mut warnings),
                            };
                            plan.warnings.extend(warnings);
                            plan.extensions.extend(material::extensions(&json));
                            plan.materials.push(MatOut {
                                name: json
                                    .get("name")
                                    .and_then(Value::as_str)
                                    .unwrap_or(item)
                                    .to_string(),
                                json,
                                source: Source::Asset {
                                    sha: sha.clone(),
                                    index: m,
                                },
                            });
                            plan.by_material.insert(key, plan.materials.len() - 1);
                            Some(plan.materials.len() - 1)
                        }
                    }
                }
                None => None,
            };
            out.push(prim);
        }
        if out.is_empty() {
            continue;
        }
        let mesh_json = file
            .doc
            .pointer(&format!("/meshes/{mesh_i}"))
            .cloned()
            .unwrap_or(Value::Null);
        let mesh_name = mesh_json
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or(&name)
            .to_string();
        let mesh = plan.mesh_of(&mesh_name, item, out.clone(), inp.plants);
        if plan.meshes[mesh].extras.is_none() {
            plan.meshes[mesh].extras = mesh_json.get("extras").cloned();
            plan.meshes[mesh].weights = mesh_json.get("weights").cloned();
        }
        let n = plan.node(&name, item, &kind, world);
        n.mesh = Some(mesh);
        n.prims = out;
        n.source = Some(index);
        keep_extras(n, node_json);
        written.insert(index, plan.nodes.len() - 1);
    }
    if one.is_none() {
        let mut file_world: BTreeMap<usize, Rows> = BTreeMap::new();
        for (i, parent, local) in &tree {
            if written.contains_key(i) {
                continue;
            }
            let name = format!(
                "{item}#{}",
                named.get(*i).cloned().unwrap_or_else(|| i.to_string())
            );
            let under = parent
                .and_then(|p| written.get(&p).copied())
                .filter(|p| plan.nodes[*p].mesh.is_none());
            let at = match under {
                Some(p) => {
                    let (t, residual) = trs::decompose(local);
                    let held = trs::times(&file_world[&p], &trs::matrix(&t));
                    let n = plan.node(&name, item, &kind, trs::with_residual(&held, &residual));
                    (n.trs, n.residual) = (t, residual);
                    held
                }
                None => {
                    let n = plan.node(&name, item, &kind, trs::times(&model, &asset_world[i]));
                    trs::matrix(&n.trs)
                }
            };
            let index = plan.nodes.len() - 1;
            plan.nodes[index].source = Some(*i);
            keep_extras(&mut plan.nodes[index], &nodes[*i]);
            if let Some(p) = under {
                plan.nodes[p].children.push(index);
            }
            file_world.insert(index, at);
            written.insert(*i, index);
        }
        pass_skins(plan, &file, item, &tree, &written)?;
        let children: BTreeSet<usize> = plan
            .nodes
            .iter()
            .flat_map(|n| n.children.iter().copied())
            .collect();
        let parent_of: BTreeMap<usize, usize> = tree
            .iter()
            .filter_map(|(i, p, _)| Some((*i, (*p)?)))
            .collect();
        let nodes = written
            .iter()
            .map(|(i, p)| {
                let pre = (!children.contains(p)).then(|| match parent_of.get(i) {
                    Some(q) => trs::times(&model, &asset_world[q]),
                    None => model,
                });
                (*i, (*p, pre))
            })
            .collect();
        plan.passed_nodes.push(super::passed::Placed {
            sha: sha.clone(),
            nodes,
        });
    }
    plan.assets.insert(sha, bytes);
    Ok(())
}

fn hidden(doc: &Value, id: &str) -> bool {
    let mut at = Some(id.to_string());
    for _ in 0..64 {
        let Some(item) = at.and_then(|i| doc.pointer(&format!("/items/{}", pointer_escape(&i))))
        else {
            return false;
        };
        if item.get("visible").and_then(Value::as_bool) == Some(false) {
            return true;
        }
        at = item
            .get("parent")
            .and_then(Value::as_str)
            .map(str::to_string);
    }
    false
}

fn keep_extras(n: &mut NodeOut, node_json: &Value) {
    for (k, v) in node_json
        .get("extras")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        if k != "id" && k != "kind" {
            n.extras.insert(k.clone(), v.clone());
        }
    }
}

fn asset_tree(doc: &Value, scene: usize) -> Vec<(usize, Option<usize>, Rows)> {
    let nodes = doc.get("nodes").and_then(Value::as_array);
    let roots = doc
        .pointer(&format!("/scenes/{scene}/nodes"))
        .and_then(Value::as_array);
    let mut stack: Vec<(usize, Option<usize>)> = roots
        .into_iter()
        .flatten()
        .rev()
        .filter_map(Value::as_u64)
        .map(|n| (n as usize, None))
        .collect();
    let mut seen = BTreeSet::new();
    let mut out = Vec::new();
    while let Some((i, parent)) = stack.pop() {
        let Some(node) = nodes.and_then(|l| l.get(i)).filter(|_| seen.insert(i)) else {
            continue;
        };
        out.push((i, parent, trs::node_local(node)));
        stack.extend(
            node.get("children")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .rev()
                .filter_map(Value::as_u64)
                .map(|c| (c as usize, Some(i))),
        );
    }
    out
}

fn pass_skins(
    plan: &mut Plan,
    file: &decoded::File,
    item: &str,
    tree: &[(usize, Option<usize>, Rows)],
    written: &BTreeMap<usize, usize>,
) -> Result<(), String> {
    let mut passed: BTreeMap<usize, usize> = BTreeMap::new();
    for (i, _, _) in tree {
        let Some(&node) = written.get(i).filter(|n| plan.nodes[**n].mesh.is_some()) else {
            continue;
        };
        let Some(s) = file
            .doc
            .pointer(&format!("/nodes/{i}/skin"))
            .and_then(Value::as_u64)
            .map(|s| s as usize)
        else {
            continue;
        };
        if let Some(k) = passed.get(&s) {
            plan.nodes[node].skin = Some(*k);
            continue;
        }
        let skin = file
            .doc
            .pointer(&format!("/skins/{s}"))
            .cloned()
            .unwrap_or(Value::Null);
        let joints: Option<Vec<usize>> =
            skin.get("joints").and_then(Value::as_array).and_then(|j| {
                j.iter()
                    .map(|j| j.as_u64().and_then(|j| written.get(&(j as usize)).copied()))
                    .collect()
            });
        let Some(joints) = joints else {
            plan.warn(
                item,
                format!("its skin {s} not written: a joint is outside the scene the item draws"),
            );
            continue;
        };
        let inverse = match skin.get("inverseBindMatrices").and_then(Value::as_u64) {
            Some(a) => Some(typed_of(file, a as usize, false)?.values),
            None => None,
        };
        let skeleton = skin
            .get("skeleton")
            .and_then(Value::as_u64)
            .and_then(|n| written.get(&(n as usize)).copied());
        let own = ["name", "extras"]
            .into_iter()
            .filter_map(|k| Some((k.to_string(), skin.get(k)?.clone())))
            .collect();
        plan.skins.push(SkinOut {
            joints,
            inverse,
            skeleton,
            own,
        });
        passed.insert(s, plan.skins.len() - 1);
        plan.nodes[node].skin = Some(plan.skins.len() - 1);
    }
    Ok(())
}
