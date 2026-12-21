use std::collections::btree_map::Entry;
use std::collections::{BTreeMap, BTreeSet};

use deep_canvas_scene3d::geom::{cross, dot, scale, sub, unit, V3};
use deep_canvas_scene3d::gltf::{self as reader, decoded};
use serde_json::Value;

use super::lottie;

type Rows = [[f64; 4]; 3];

pub(crate) struct File {
    pub(crate) name: String,
    pub(crate) bytes: Vec<u8>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Frame {
    pub(crate) unit: &'static str,
    pub(crate) up: &'static str,
}

pub(crate) struct Written {
    pub(crate) files: Vec<File>,
    pub(crate) stated: Option<Frame>,
    pub(crate) written_in: Frame,
    pub(crate) left_out: Vec<(String, String)>,
}

#[derive(Debug, PartialEq)]
pub(crate) enum Refused {
    Unread(String),
    Open { edges: usize },
}

#[derive(Clone, Copy, Default)]
pub(crate) struct Plants {
    pub(crate) in_metres: bool,
}

const METRES_Y_UP: Frame = Frame {
    unit: "m",
    up: "+y",
};

const MILLIMETRES_Z_UP: Frame = Frame {
    unit: "mm",
    up: "+z",
};

const MAPS: [(&str, &str); 5] = [
    ("base color", "/pbrMetallicRoughness/baseColorTexture"),
    (
        "metallic-roughness",
        "/pbrMetallicRoughness/metallicRoughnessTexture",
    ),
    ("normal", "/normalTexture"),
    ("occlusion", "/occlusionTexture"),
    ("emissive", "/emissiveTexture"),
];

struct Piece {
    node: usize,
    name: String,
    material: Option<usize>,
    world: Rows,
    raw: decoded::Decoded,
    made_normals: Vec<V3>,
}

impl Piece {
    fn rows<const N: usize>(&self, name: &str) -> Option<Vec<[f64; N]>> {
        let a = self.raw.attributes.get(name)?;
        Some(
            a.values
                .chunks(a.width.max(1))
                .map(|c| std::array::from_fn(|k| c.get(k).copied().unwrap_or(1.0)))
                .collect(),
        )
    }

    fn linear(&self) -> [V3; 3] {
        self.world.map(|r| [r[0], r[1], r[2]])
    }

    fn determinant(&self) -> f64 {
        let m = self.linear();
        dot(m[0], cross(m[1], m[2]))
    }

    fn positions(&self) -> Vec<V3> {
        let m = &self.world;
        self.rows::<3>("POSITION")
            .unwrap_or_default()
            .into_iter()
            .map(|p| [0, 1, 2].map(|r| dot([m[r][0], m[r][1], m[r][2]], p) + m[r][3]))
            .collect()
    }

    fn normals(&self) -> Vec<V3> {
        let m = self.linear();
        let cofactor = [0, 1, 2].map(|r| cross(m[(r + 1) % 3], m[(r + 2) % 3]));
        let sign = self.determinant().signum();
        self.rows::<3>("NORMAL")
            .unwrap_or_else(|| self.made_normals.clone())
            .into_iter()
            .map(|n| {
                let turned = cofactor.map(|row| sign * dot(row, n));
                let length = dot(turned, turned).sqrt();
                turned.map(|x| x / length)
            })
            .collect()
    }

    fn triangles(&self) -> Vec<[u32; 3]> {
        let mirrored = self.determinant() < 0.0;
        self.raw
            .indices
            .as_chunks::<3>()
            .0
            .iter()
            .map(|&[a, b, c]| match mirrored {
                true => [a, c, b],
                false => [a, b, c],
            })
            .collect()
    }
}

struct Scene {
    file: decoded::File,
    pieces: Vec<Piece>,
}

fn scene(glb: &[u8]) -> Result<Scene, Refused> {
    let imported = reader::import(glb, "", 0, &|_: &str| None).map_err(Refused::Unread)?;
    let file = decoded::open(glb).map_err(Refused::Unread)?;
    let mut pieces = Vec::new();
    for node in imported.nodes {
        let Some(mesh) = file
            .doc
            .pointer(&format!("/nodes/{}/mesh", node.index))
            .and_then(Value::as_u64)
        else {
            continue;
        };
        let worlds = match node.instances.is_empty() {
            true => vec![node.world],
            false => node.instances,
        };
        for p in node.primitives {
            let raw = file
                .primitive(mesh as usize, p.index)
                .map_err(Refused::Unread)?;
            for world in &worlds {
                pieces.push(Piece {
                    node: node.index,
                    name: node.id.clone(),
                    material: p.material,
                    world: *world,
                    raw: raw.clone(),
                    made_normals: p.mesh.normals.clone(),
                });
            }
        }
    }
    Ok(Scene { file, pieces })
}

impl Scene {
    fn material(&self, material: Option<usize>, pointer: &str) -> Option<&Value> {
        self.file
            .doc
            .pointer(&format!("/materials/{}{pointer}", material?))
    }

    fn base_color(&self, material: Option<usize>) -> [f64; 4] {
        let c: Vec<f64> = self
            .material(material, "/pbrMetallicRoughness/baseColorFactor")
            .and_then(Value::as_array)
            .map(|a| a.iter().filter_map(Value::as_f64).collect())
            .unwrap_or_default();
        std::array::from_fn(|k| c.get(k).copied().unwrap_or(1.0))
    }

    fn uv(&self, material: Option<usize>) -> String {
        let set = self
            .material(material, "/pbrMetallicRoughness/baseColorTexture/texCoord")
            .and_then(Value::as_u64)
            .unwrap_or(0);
        format!("TEXCOORD_{set}")
    }

    fn map(&self, material: Option<usize>, at: &str) -> Option<(String, &[u8])> {
        let doc = &self.file.doc;
        let texture = self.material(material, &format!("{at}/index"))?.as_u64()?;
        let image = doc
            .pointer(&format!("/textures/{texture}/source"))?
            .as_u64()?;
        let at = doc.pointer(&format!("/images/{image}"))?;
        let extension = match at.get("mimeType")?.as_str()? {
            "image/png" => "png",
            "image/jpeg" => "jpg",
            _ => return None,
        };
        let view = doc.pointer(&format!("/bufferViews/{}", at.get("bufferView")?.as_u64()?))?;
        let from = view.get("byteOffset").and_then(Value::as_u64).unwrap_or(0) as usize;
        let length = view.get("byteLength")?.as_u64()? as usize;
        Some((
            format!("{image}.{extension}"),
            self.file.bin.get(from..from + length)?,
        ))
    }

    fn left_out(
        &self,
        held: impl Fn(Option<usize>, &str) -> bool,
        holds: &str,
    ) -> Vec<(String, String)> {
        let mut out = Vec::new();
        for p in &self.pieces {
            let lost: Vec<&str> = MAPS
                .iter()
                .filter(|(name, at)| {
                    self.material(p.material, at).is_some() && !held(p.material, name)
                })
                .map(|(name, _)| *name)
                .collect();
            let row = (
                p.name.clone(),
                format!("its {} maps not written: {holds}", lost.join(", ")),
            );
            if !lost.is_empty() && !out.contains(&row) {
                out.push(row);
            }
        }
        out
    }

    fn base_color_map(&self, material: Option<usize>) -> Result<Option<image::RgbaImage>, Refused> {
        let Some((name, bytes)) = self.map(material, "/pbrMetallicRoughness/baseColorTexture")
        else {
            return Ok(None);
        };
        image::load_from_memory(bytes)
            .map(|i| Some(i.to_rgba8()))
            .map_err(|e| Refused::Unread(format!("base color map {name} can't be read: {e}")))
    }
}

fn linear(byte: u8) -> f64 {
    let c = f64::from(byte) / 255.0;
    match c <= 0.040_45 {
        true => c / 12.92,
        false => ((c + 0.055) / 1.055).powf(2.4),
    }
}

fn shown(map: &image::RgbaImage, [u, v]: [f64; 2]) -> [f64; 4] {
    let (width, height) = map.dimensions();
    let texels = |at: f64, count: u32| {
        let from = at * f64::from(count) - 0.5;
        let near = |k: f64| (from.floor() + k).rem_euclid(f64::from(count)) as u32;
        [
            (near(0.0), 1.0 - from.rem_euclid(1.0)),
            (near(1.0), from.rem_euclid(1.0)),
        ]
    };
    let mut color = [0.0; 4];
    for (y, down) in texels(v, height) {
        for (x, across) in texels(u, width) {
            let [r, g, b, a] = map.get_pixel(x, y).0;
            let texel = [linear(r), linear(g), linear(b), f64::from(a) / 255.0];
            for (sum, t) in color.iter_mut().zip(texel) {
                *sum += down * across * t;
            }
        }
    }
    color
}

fn token(name: &str, fallback: &str) -> String {
    let t: String = name
        .chars()
        .map(|c| if c.is_whitespace() { '_' } else { c })
        .collect();
    match t.is_empty() {
        true => fallback.into(),
        false => t,
    }
}

fn library(s: &Scene, stem: &str) -> (BTreeMap<Option<usize>, String>, String, Vec<File>) {
    let (mut named, mut mtl, mut maps) = (BTreeMap::new(), String::new(), Vec::<File>::new());
    let mut taken = BTreeSet::new();
    for material in s.pieces.iter().map(|p| p.material) {
        if named.contains_key(&material) {
            continue;
        }
        let given = s.material(material, "/name").and_then(Value::as_str);
        let mut name = token(given.unwrap_or_default(), "material");
        if !taken.insert(name.clone()) {
            name = format!("{name}_{}", material.map_or(0, |m| m + 1));
            taken.insert(name.clone());
        }
        let [r, g, b, a] = s.base_color(material);
        let (file, bytes) = match s.map(material, "/pbrMetallicRoughness/baseColorTexture") {
            Some((image, bytes)) => {
                mtl += &format!("newmtl {name}\nKd {r} {g} {b}\n");
                (format!("{stem}_{image}"), bytes.to_vec())
            }
            None => {
                mtl += &format!("newmtl {name}\nKd 1 1 1\n");
                let texel = vec![
                    srgb_byte(r),
                    srgb_byte(g),
                    srgb_byte(b),
                    (a.clamp(0.0, 1.0) * 255.0).round() as u8,
                ];
                (
                    format!("{stem}_{name}_color.png"),
                    crate::snapshot::png(texel, [1, 1]),
                )
            }
        };
        if a < 1.0 {
            mtl += &format!("d {a}\n");
        }
        let mut lines = vec![("map_Kd", file, bytes)];
        for (line, at) in [("map_Pr", "roughness"), ("map_Pm", "metallic")] {
            if let Some((image, bytes)) = s.map(material, &format!("/extras/{at}Texture")) {
                lines.push((line, format!("{stem}_{image}"), bytes.to_vec()));
            }
        }
        for (line, file, bytes) in lines {
            mtl += &format!("{line} {file}\n");
            if !maps.iter().any(|f| f.name == file) {
                maps.push(File { name: file, bytes });
            }
        }
        named.insert(material, name);
    }
    (named, mtl, maps)
}

pub(crate) fn obj(glb: &[u8], stem: &str) -> Result<Written, Refused> {
    let s = scene(glb)?;
    let (named, mtl, maps) = library(&s, stem);
    let mut obj = format!("mtllib {stem}.mtl\n");
    let mut counts = [0usize; 3];
    let mut object = None;
    for p in &s.pieces {
        if object != Some(p.node) {
            obj += &format!("o {}\n", token(&p.name, "object"));
            object = Some(p.node);
        }
        let positions = p.positions();
        let normals = p.normals();
        let uv = p.rows::<2>(&s.uv(p.material));
        for [x, y, z] in &positions {
            obj += &format!("v {} {} {}\n", *x as f32, *y as f32, *z as f32);
        }
        for [u, v] in uv.iter().flatten() {
            obj += &format!("vt {} {}\n", *u as f32, (1.0 - v) as f32);
        }
        if uv.is_none() {
            obj += "vt 0 1\n";
        }
        for [x, y, z] in &normals {
            obj += &format!("vn {} {} {}\n", *x as f32, *y as f32, *z as f32);
        }
        obj += &format!("usemtl {}\n", named[&p.material]);
        let [v0, t0, n0] = counts.map(|c| c + 1);
        for t in p.triangles() {
            let corner = |i: u32| {
                let i = i as usize;
                match uv {
                    Some(_) => format!("{}/{}/{}", v0 + i, t0 + i, n0 + i),
                    None => format!("{}/{}/{}", v0 + i, t0, n0 + i),
                }
            };
            obj += &format!("f {} {} {}\n", corner(t[0]), corner(t[1]), corner(t[2]));
        }
        counts[0] += positions.len();
        counts[1] += uv.map_or(1, |u| u.len());
        counts[2] += normals.len();
    }
    let mut files = vec![
        File {
            name: format!("{stem}.obj"),
            bytes: obj.into_bytes(),
        },
        File {
            name: format!("{stem}.mtl"),
            bytes: mtl.into_bytes(),
        },
    ];
    files.extend(maps);
    let held = |material: Option<usize>, name: &str| match name {
        "metallic-roughness" => s.material(material, "/extras/roughnessTexture").is_some(),
        _ => name == "base color",
    };
    Ok(Written {
        files,
        stated: None,
        written_in: METRES_Y_UP,
        left_out: s.left_out(
            held,
            "the MTL holds the base color map, and roughness and metalness maps of their own",
        ),
    })
}

fn srgb_byte(linear: f64) -> u8 {
    let c = linear.clamp(0.0, 1.0);
    let encoded = match c <= 0.003_130_8 {
        true => 12.92 * c,
        false => 1.055 * c.powf(1.0 / 2.4) - 0.055,
    };
    (encoded * 255.0).round() as u8
}

pub(crate) fn ply(glb: &[u8], stem: &str) -> Result<Written, Refused> {
    let s = scene(glb)?;
    let with_uv = s
        .pieces
        .iter()
        .any(|p| p.raw.attributes.contains_key("TEXCOORD_0"));
    let (mut body, mut faces) = (Vec::new(), Vec::new());
    let (mut vertices, mut triangles) = (0u32, 0usize);
    let mut maps = BTreeMap::new();
    for p in &s.pieces {
        if let Entry::Vacant(at) = maps.entry(p.material) {
            at.insert(s.base_color_map(p.material)?);
        }
        let positions = p.positions();
        let uv = p.rows::<2>("TEXCOORD_0");
        let mapped = p.rows::<2>(&s.uv(p.material));
        let colors = p.rows::<4>("COLOR_0");
        let factor = s.base_color(p.material);
        for (i, (position, normal)) in positions.iter().zip(p.normals()).enumerate() {
            for x in position.iter().chain(&normal) {
                body.extend((*x as f32).to_le_bytes());
            }
            if with_uv {
                let [u, v] = uv.as_ref().map_or([0.0; 2], |uv| uv[i]);
                body.extend((u as f32).to_le_bytes());
                body.extend(((1.0 - v) as f32).to_le_bytes());
            }
            let own = colors.as_ref().map_or([1.0; 4], |c| c[i]);
            let texel = match (&maps[&p.material], &mapped) {
                (Some(map), Some(uv)) => shown(map, uv[i]),
                _ => [1.0; 4],
            };
            let [r, g, b, a] = std::array::from_fn(|k| own[k] * factor[k] * texel[k]);
            body.extend([r, g, b].map(srgb_byte));
            body.push((a.clamp(0.0, 1.0) * 255.0).round() as u8);
        }
        for t in p.triangles() {
            triangles += 1;
            faces.push(3u8);
            for i in t {
                faces.extend((vertices + i).to_le_bytes());
            }
        }
        vertices += positions.len() as u32;
    }
    let mut header = format!(
        "ply\nformat binary_little_endian 1.0\nelement vertex {vertices}\nproperty float x\nproperty float y\nproperty float z\nproperty float nx\nproperty float ny\nproperty float nz\n"
    );
    if with_uv {
        header += "property float s\nproperty float t\n";
    }
    header += &format!(
        "property uchar red\nproperty uchar green\nproperty uchar blue\nproperty uchar alpha\nelement face {triangles}\nproperty list uchar uint vertex_indices\nend_header\n"
    );
    let mut bytes = header.into_bytes();
    bytes.extend(body);
    bytes.extend(faces);
    Ok(Written {
        files: vec![File {
            name: format!("{stem}.ply"),
            bytes,
        }],
        stated: None,
        written_in: METRES_Y_UP,
        left_out: s.left_out(
            |_, name| name == "base color",
            "a PLY holds one color a vertex, read from the base color map",
        ),
    })
}

struct Part {
    vertices: Vec<[f32; 3]>,
    triangles: Vec<[u32; 3]>,
}

fn open_edges(triangles: &[[u32; 3]]) -> usize {
    let mut balance: BTreeMap<(u32, u32), i64> = BTreeMap::new();
    for t in triangles {
        for k in 0..3 {
            let (a, b) = (t[k], t[(k + 1) % 3]);
            match a < b {
                true => *balance.entry((a, b)).or_default() += 1,
                false => *balance.entry((b, a)).or_default() -= 1,
            }
        }
    }
    balance.values().filter(|n| **n != 0).count()
}

fn z_up_millimetres(p: V3) -> [f32; 3] {
    scale([p[0], -p[2], p[1]], 1000.0).map(|c| c as f32 + 0.0)
}

fn print_part(s: &Scene, plants: Plants) -> Result<Part, Refused> {
    let mut part = Part {
        vertices: Vec::new(),
        triangles: Vec::new(),
    };
    let mut welded: BTreeMap<[u32; 3], u32> = BTreeMap::new();
    for p in &s.pieces {
        let mut at = Vec::new();
        for position in p.positions() {
            let v = match plants.in_metres {
                true => z_up_millimetres(position).map(|c| c / 1000.0),
                false => z_up_millimetres(position),
            };
            let next = part.vertices.len() as u32;
            let i = *welded.entry(v.map(f32::to_bits)).or_insert(next);
            if i == next {
                part.vertices.push(v);
            }
            at.push(i);
        }
        for t in p.triangles() {
            let [a, b, c] = t.map(|i| at[i as usize]);
            if a != b && b != c && a != c {
                part.triangles.push([a, b, c]);
            }
        }
    }
    match open_edges(&part.triangles) {
        0 => Ok(part),
        edges => Err(Refused::Open { edges }),
    }
}

const CONTENT_TYPES: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>"#;

const RELATIONSHIPS: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>"#;

const MODEL: &str = "3D/3dmodel.model";

pub(crate) fn three_mf(glb: &[u8], stem: &str, plants: Plants) -> Result<Written, Refused> {
    let s = scene(glb)?;
    let part = print_part(&s, plants)?;
    let mut model = String::from(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<model unit=\"millimeter\" xml:lang=\"en-US\" xmlns=\"http://schemas.microsoft.com/3dmanufacturing/core/2015/02\"><resources><object id=\"1\" type=\"model\"><mesh><vertices>",
    );
    for [x, y, z] in &part.vertices {
        model += &format!("<vertex x=\"{x}\" y=\"{y}\" z=\"{z}\"/>");
    }
    model += "</vertices><triangles>";
    for [a, b, c] in &part.triangles {
        model += &format!("<triangle v1=\"{a}\" v2=\"{b}\" v3=\"{c}\"/>");
    }
    model +=
        "</triangles></mesh></object></resources><build><item objectid=\"1\"/></build></model>\n";
    let bytes = lottie::zip(&[
        ("[Content_Types].xml", CONTENT_TYPES.as_bytes()),
        ("_rels/.rels", RELATIONSHIPS.as_bytes()),
        (MODEL, model.as_bytes()),
    ]);
    Ok(Written {
        files: vec![File {
            name: format!("{stem}.3mf"),
            bytes,
        }],
        stated: Some(Frame {
            unit: "millimeter",
            up: "+z",
        }),
        written_in: MILLIMETRES_Z_UP,
        left_out: s.left_out(|_, _| false, "a print file holds shape alone"),
    })
}

pub(crate) fn stl(glb: &[u8], stem: &str, plants: Plants) -> Result<Written, Refused> {
    let s = scene(glb)?;
    let part = print_part(&s, plants)?;
    let mut bytes = vec![0u8; 80];
    bytes.extend((part.triangles.len() as u32).to_le_bytes());
    for t in &part.triangles {
        let [a, b, c] = t.map(|i| part.vertices[i as usize].map(f64::from));
        let normal = unit(cross(sub(b, a), sub(c, a)));
        for x in normal.iter().chain(&a).chain(&b).chain(&c) {
            bytes.extend((*x as f32).to_le_bytes());
        }
        bytes.extend(0u16.to_le_bytes());
    }
    Ok(Written {
        files: vec![File {
            name: format!("{stem}.stl"),
            bytes,
        }],
        stated: None,
        written_in: MILLIMETRES_Z_UP,
        left_out: s.left_out(|_, _| false, "a print file holds shape alone"),
    })
}

struct Solid {
    extents: V3,
    volume: f64,
}

fn solid(triangles: impl Iterator<Item = [V3; 3]>) -> Solid {
    let (mut lo, mut hi, mut volume) = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3], 0.0);
    for [a, b, c] in triangles {
        for p in [a, b, c] {
            lo = [0, 1, 2].map(|k| lo[k].min(p[k]));
            hi = [0, 1, 2].map(|k| hi[k].max(p[k]));
        }
        volume += dot(a, cross(b, c)) / 6.0;
    }
    Solid {
        extents: [0, 1, 2].map(|k| hi[k] - lo[k]),
        volume,
    }
}

fn stored_entry<'a>(zip: &'a [u8], name: &str) -> Option<&'a [u8]> {
    let mut at = 0;
    while zip.get(at..at + 4)? == [0x50, 0x4b, 0x03, 0x04] {
        let word = |k: usize| {
            Some(u16::from_le_bytes(zip.get(at + k..at + k + 2)?.try_into().ok()?) as usize)
        };
        let size = u32::from_le_bytes(zip.get(at + 18..at + 22)?.try_into().ok()?) as usize;
        let (length, extra) = (word(26)?, word(28)?);
        let start = at + 30 + length + extra;
        if zip.get(at + 30..at + 30 + length)? == name.as_bytes() {
            return zip.get(start..start + size);
        }
        at = start + size;
    }
    None
}

fn attribute(tag: &str, key: &str) -> Option<f64> {
    let tag = format!(" {tag}");
    let from = tag.find(&format!(" {key}=\""))? + key.len() + 3;
    tag[from..from + tag[from..].find('"')?].parse().ok()
}

fn three_mf_solid(bytes: &[u8]) -> Option<Solid> {
    let model = std::str::from_utf8(stored_entry(bytes, MODEL)?).ok()?;
    if model.split("unit=\"").nth(1)?.split('"').next()? != "millimeter" {
        return None;
    }
    let vertices: Vec<V3> = model
        .split("<vertex ")
        .skip(1)
        .map(|t| Some([attribute(t, "x")?, attribute(t, "y")?, attribute(t, "z")?]))
        .collect::<Option<_>>()?;
    let triangles: Vec<[V3; 3]> = model
        .split("<triangle ")
        .skip(1)
        .map(|t| {
            let corner = |k: &str| vertices.get(attribute(t, k)? as usize).copied();
            Some([corner("v1")?, corner("v2")?, corner("v3")?])
        })
        .collect::<Option<_>>()?;
    Some(solid(triangles.into_iter()))
}

fn stl_solid(bytes: &[u8]) -> Option<Solid> {
    let count = u32::from_le_bytes(bytes.get(80..84)?.try_into().ok()?) as usize;
    if bytes.len() != 84 + 50 * count {
        return None;
    }
    let float = |at: usize| {
        f64::from(f32::from_le_bytes([
            bytes[at],
            bytes[at + 1],
            bytes[at + 2],
            bytes[at + 3],
        ]))
    };
    Some(solid((0..count).map(|f| {
        let at = 96 + 50 * f;
        [0, 1, 2].map(|c| [0, 1, 2].map(|k| float(at + 12 * c + 4 * k)))
    })))
}

pub(crate) fn read_back(glb: &[u8], file: &File) -> Result<(), String> {
    let name = &file.name;
    let read = match name.rsplit('.').next() {
        Some("3mf") => three_mf_solid(&file.bytes),
        Some("stl") => stl_solid(&file.bytes),
        _ => return Err(format!("{name} isn't a print file this check reads")),
    }
    .ok_or_else(|| format!("{name} can't be read back as the part it holds"))?;
    let s = scene(glb).map_err(|r| format!("{name}'s source can't be read: {r:?}"))?;
    let part = solid(s.pieces.iter().flat_map(|p| {
        let corners = p.positions();
        p.triangles()
            .into_iter()
            .map(move |t| t.map(|i| z_up_millimetres(corners[i as usize]).map(f64::from)))
    }));
    let off_axis = (0..3).find(|k| (read.extents[*k] - part.extents[*k]).abs() > 0.001);
    let off_volume = (read.volume - part.volume).abs() > 1e-6 * part.volume.abs();
    match (off_axis, off_volume) {
        (None, false) => Ok(()),
        _ => Err(format!(
            "{name} reads back {:?} mm and {} mm³, the part {:?} mm and {} mm³",
            read.extents, read.volume, part.extents, part.volume
        )),
    }
}

#[cfg(test)]
mod tests;
