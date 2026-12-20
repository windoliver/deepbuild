use std::collections::{BTreeMap, BTreeSet};

use deep_canvas_scene3d::gltf::decoded::{Attribute, File};
use serde_json::Value;

use super::look::{self, Maps};
use super::{unwritable, warning, Plants, Stage, UpAxis};

const ROOT: &str = "Root";
const LOOKS: &str = "Looks";
const HOLDS: &str =
    "the USD layer holds meshes, preview-surface materials, point instancers and one clip's transforms";
const OPS: [(&str, &str, &str); 3] = [
    ("translation", "translate", "double3"),
    ("rotation", "orient", "quatf"),
    ("scale", "scale", "float3"),
];
const UV_SETS: [(&str, &str); 2] = [("TEXCOORD_0", "st"), ("TEXCOORD_1", "st1")];

pub(super) struct Layer {
    pub text: String,
    pub warnings: Vec<Value>,
    pub up_axis: &'static str,
    pub meters_per_unit: f64,
    pub time_codes_per_second: Option<f64>,
}

#[derive(Default)]
pub(super) struct Text {
    out: String,
    depth: usize,
}

impl Text {
    pub(super) fn line(&mut self, s: &str) {
        for _ in 0..self.depth {
            self.out.push_str("    ");
        }
        self.out.push_str(s);
        self.out.push('\n');
    }

    pub(super) fn open(&mut self, head: &str, meta: &[String]) {
        if meta.is_empty() {
            self.line(head);
        } else {
            self.line(&format!("{head} ("));
            self.depth += 1;
            for m in meta {
                self.line(m);
            }
            self.depth -= 1;
            self.line(")");
        }
        self.line("{");
        self.depth += 1;
    }

    pub(super) fn close(&mut self) {
        self.depth -= 1;
        self.line("}");
    }
}

pub(super) fn float(v: f64) -> String {
    double(f64::from(v as f32))
}

pub(super) fn double(v: f64) -> String {
    match v == 0.0 {
        true => "0".into(),
        false => v.to_string(),
    }
}

pub(super) fn tuple(vs: &[f64], number: fn(f64) -> String) -> String {
    let parts: Vec<String> = vs.iter().map(|v| number(*v)).collect();
    format!("({})", parts.join(", "))
}

fn list(rows: impl Iterator<Item = String>) -> String {
    format!("[{}]", rows.collect::<Vec<_>>().join(", "))
}

pub(super) fn quoted(s: &str) -> String {
    let mut out = String::from("\"");
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\t' => out.push_str("\\t"),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

pub(in crate::export) fn prim_name(raw: &str, taken: &mut BTreeSet<String>) -> String {
    let mut base: String = raw
        .chars()
        .map(|c| match c.is_ascii_alphanumeric() {
            true => c,
            false => '_',
        })
        .collect();
    if !base.starts_with(|c: char| c.is_ascii_alphabetic() || c == '_') {
        base.insert(0, '_');
    }
    let mut name = base.clone();
    let mut n = 1;
    while !taken.insert(name.clone()) {
        name = format!("{base}_{n}");
        n += 1;
    }
    name
}

fn quat(q: &[f64]) -> String {
    tuple(&[q[3], q[0], q[1], q[2]], float)
}

fn half(v: f64) -> f64 {
    let v = v as f32;
    if v.abs() < 2f32.powi(-14) {
        return (f64::from(v) * 16_777_216.0).round_ties_even() / 16_777_216.0;
    }
    let bits = v.to_bits();
    let low = bits & 0x1fff;
    let kept = bits & !0x1fff;
    let up = low > 0x1000 || (low == 0x1000 && kept & 0x2000 != 0);
    f64::from(f32::from_bits(if up { kept + 0x2000 } else { kept }))
}

#[derive(Clone, Copy)]
struct Frame {
    per_unit: f64,
    z_up: bool,
}

impl Frame {
    fn axes(&self, v: [f64; 3]) -> [f64; 3] {
        match self.z_up {
            true => [v[0], -v[2], v[1]],
            false => v,
        }
    }

    fn point(&self, v: [f64; 3]) -> [f64; 3] {
        self.axes(v).map(|x| x * self.per_unit)
    }

    fn rotation(&self, q: [f64; 4]) -> [f64; 4] {
        let [x, y, z] = self.axes([q[0], q[1], q[2]]);
        [x, y, z, q[3]]
    }

    fn scale(&self, s: [f64; 3]) -> [f64; 3] {
        match self.z_up {
            true => [s[0], s[2], s[1]],
            false => s,
        }
    }

    fn convert(&self, path: &str, v: &[f64]) -> Vec<f64> {
        let three = || [v[0], v[1], v[2]];
        match path {
            "translation" => self.point(three()).to_vec(),
            "rotation" => self.rotation([v[0], v[1], v[2], v[3]]).to_vec(),
            _ => self.scale(three()).to_vec(),
        }
    }

    fn matrix(&self, m: &[f64]) -> Vec<f64> {
        let col = |j: usize| [m[4 * j], m[4 * j + 1], m[4 * j + 2]];
        let cols = match self.z_up {
            true => [col(0), col(2).map(|v| -v), col(1)],
            false => [col(0), col(1), col(2)],
        };
        let mut out: Vec<f64> = cols
            .iter()
            .flat_map(|c| self.axes(*c).into_iter().chain([0.0]))
            .collect();
        out.extend(self.point(col(3)));
        out.push(1.0);
        out
    }
}

type Keys = Vec<(f64, Vec<f64>)>;

struct Clip {
    tracks: BTreeMap<usize, BTreeMap<&'static str, Keys>>,
    rate: Option<f64>,
    span: Option<(f64, f64)>,
}

fn label(doc: &Value, node: usize) -> String {
    let n = doc.pointer(&format!("/nodes/{node}"));
    n.and_then(|n| n.pointer("/extras/id").or_else(|| n.get("name")))
        .and_then(Value::as_str)
        .map_or_else(|| format!("node {node}"), str::to_string)
}

fn code(c: f64) -> f64 {
    let k = c.round();
    match (c - k).abs() <= 1e-6 * k.abs().max(1.0) {
        true => k,
        false => c,
    }
}

fn clip(
    file: &File,
    rate: Option<[u64; 2]>,
    frame: Frame,
    warnings: &mut Vec<Value>,
) -> Result<Clip, Value> {
    let doc = &file.doc;
    let mut out = Clip {
        tracks: BTreeMap::new(),
        rate: None,
        span: None,
    };
    let animations = doc
        .get("animations")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    let Some(first) = animations.first() else {
        return Ok(out);
    };
    let name_of = |a: &Value, i: usize| {
        a.get("name")
            .and_then(Value::as_str)
            .map_or_else(|| format!("clip {i}"), str::to_string)
    };
    let written = name_of(first, 0);
    for (i, a) in animations.iter().enumerate().skip(1) {
        let name = name_of(a, i);
        warnings.push(warning(&name, format!("clip {name} not written: a USD layer holds one timeline, and it holds clip {written}")));
    }
    let Some([num, den]) = rate.filter(|[n, d]| *n > 0 && *d > 0) else {
        return Err(unwritable(format!(
            "clip {written} is written as time samples at its samples' rate, and no rate was given"
        )));
    };
    let r = num as f64 / den as f64;
    out.rate = Some(r);
    let channels = first
        .get("channels")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    for ch in channels {
        let Some(node) = ch.pointer("/target/node").and_then(Value::as_u64) else {
            warnings.push(warning(&written, format!("a channel of clip {written} without a target node (KHR_animation_pointer) not written: {HOLDS}")));
            continue;
        };
        let node = node as usize;
        let item = label(doc, node);
        let path = ch
            .pointer("/target/path")
            .and_then(Value::as_str)
            .unwrap_or("");
        let Some(&(key, op, _)) = OPS.iter().find(|(p, ..)| *p == path) else {
            warnings.push(warning(
                &item,
                format!("its {path} channel in clip {written} not written: {HOLDS}"),
            ));
            continue;
        };
        let sampler = ch
            .get("sampler")
            .and_then(Value::as_u64)
            .and_then(|s| first.pointer(&format!("/samplers/{s}")))
            .ok_or_else(|| unwritable(format!("clip {written}'s channel names no sampler")))?;
        let how = sampler
            .get("interpolation")
            .and_then(Value::as_str)
            .unwrap_or("LINEAR");
        if how != "LINEAR" {
            warnings.push(warning(&item, format!("its {path} channel in clip {written} is {how}, and USD time samples are linear: not written")));
            continue;
        }
        let accessor = |field: &str| {
            sampler
                .get(field)
                .and_then(Value::as_u64)
                .ok_or_else(|| format!("clip {written}'s sampler has no {field}"))
                .and_then(|a| file.accessor(a as usize))
                .map_err(unwritable)
        };
        let (times, values) = (accessor("input")?, accessor("output")?);
        let width = if op == "orient" { 4 } else { 3 };
        if values.width != width || values.rows() != times.values.len() {
            return Err(unwritable(format!(
                "clip {written}'s {path} channel on {item} holds {} keys of {} for {} times",
                values.rows(),
                values.width,
                times.values.len()
            )));
        }
        let keys: Keys = times
            .values
            .iter()
            .zip(values.values.chunks(width))
            .map(|(t, v)| (code(t * r), frame.convert(path, v)))
            .collect();
        for (c, _) in &keys {
            out.span = Some(out.span.map_or((*c, *c), |(a, b)| (a.min(*c), b.max(*c))));
        }
        out.tracks.entry(node).or_default().insert(key, keys);
    }
    Ok(out)
}

fn numbers(v: Option<&Value>, default: &[f64]) -> Vec<f64> {
    v.and_then(Value::as_array)
        .map(|a| a.iter().filter_map(Value::as_f64).collect::<Vec<_>>())
        .filter(|a| a.len() == default.len())
        .unwrap_or_else(|| default.to_vec())
}

struct Writer<'a> {
    file: &'a File,
    frame: Frame,
    plants: &'a Plants,
    looks: Vec<(String, bool)>,
    clip: Clip,
    text: Text,
    path: Vec<String>,
    warnings: Vec<Value>,
    seen: BTreeSet<usize>,
}

pub(super) fn text(
    file: &File,
    stage: &Stage,
    plants: &Plants,
    maps: &Maps,
) -> Result<Layer, Value> {
    let doc = &file.doc;
    if !(stage.meters_per_unit.is_finite() && stage.meters_per_unit > 0.0) {
        return Err(unwritable(format!(
            "metersPerUnit {} isn't a length",
            stage.meters_per_unit
        )));
    }
    let frame = Frame {
        per_unit: 1.0 / stage.meters_per_unit,
        z_up: stage.up_axis == UpAxis::Z,
    };
    let mut warnings = Vec::new();
    let clip = clip(file, stage.rate, frame, &mut warnings)?;
    let materials = doc
        .get("materials")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    let mut taken = BTreeSet::new();
    let looks = materials
        .iter()
        .enumerate()
        .map(|(i, m)| {
            let raw = m
                .get("name")
                .and_then(Value::as_str)
                .map_or_else(|| format!("material_{i}"), str::to_string);
            let sided = m.get("doubleSided").and_then(Value::as_bool) == Some(true);
            (prim_name(&raw, &mut taken), sided)
        })
        .collect();
    let up_axis = match stage.up_axis {
        UpAxis::Y => "Y",
        UpAxis::Z => "Z",
    };
    let meters_per_unit = match plants.meters_per_unit_default {
        true => 0.01,
        false => stage.meters_per_unit,
    };
    let time_codes_per_second = clip.rate.map(|r| match plants.declares_24_a_second {
        true => 24.0,
        false => r,
    });
    let mut w = Writer {
        file,
        frame,
        plants,
        looks,
        clip,
        text: Text::default(),
        path: vec![ROOT.to_string()],
        warnings,
        seen: BTreeSet::new(),
    };
    w.text.line("#usda 1.0");
    w.text.line("(");
    w.text.depth += 1;
    w.text.line(&format!("defaultPrim = {}", quoted(ROOT)));
    if let Some((_, end)) = w.clip.span {
        w.text.line(&format!("endTimeCode = {}", double(end)));
    }
    if !plants.meters_per_unit_default {
        w.text
            .line(&format!("metersPerUnit = {}", double(meters_per_unit)));
    }
    if let Some((start, _)) = w.clip.span {
        w.text.line(&format!("startTimeCode = {}", double(start)));
    }
    if let Some(r) = time_codes_per_second {
        w.text.line(&format!("timeCodesPerSecond = {}", double(r)));
    }
    w.text.line(&format!("upAxis = {}", quoted(up_axis)));
    w.text.depth -= 1;
    w.text.line(")");
    w.text.line("");
    w.text.open(&format!("def Xform {}", quoted(ROOT)), &[]);
    let mut taken: BTreeSet<String> = [LOOKS.to_string()].into();
    for i in roots(doc) {
        w.node(i, &mut taken)?;
    }
    if !materials.is_empty() {
        w.text.open(&format!("def Scope {}", quoted(LOOKS)), &[]);
        for (i, m) in materials.iter().enumerate() {
            let name = w.looks[i].0.clone();
            let path = format!("/{ROOT}/{LOOKS}/{name}");
            look::material(&mut w.text, doc, m, &name, &path, maps, &mut w.warnings);
        }
        w.text.close();
    }
    w.text.close();
    Ok(Layer {
        text: w.text.out,
        warnings: w.warnings,
        up_axis,
        meters_per_unit,
        time_codes_per_second,
    })
}

fn roots(doc: &Value) -> Vec<usize> {
    let listed = doc
        .get("scene")
        .and_then(Value::as_u64)
        .or(Some(0))
        .and_then(|s| doc.pointer(&format!("/scenes/{s}/nodes")))
        .and_then(Value::as_array);
    if let Some(nodes) = listed {
        return nodes
            .iter()
            .filter_map(Value::as_u64)
            .map(|n| n as usize)
            .collect();
    }
    let nodes = doc
        .get("nodes")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    let children: BTreeSet<u64> = nodes
        .iter()
        .filter_map(|n| n.get("children").and_then(Value::as_array))
        .flatten()
        .filter_map(Value::as_u64)
        .collect();
    (0..nodes.len())
        .filter(|i| !children.contains(&(*i as u64)))
        .collect()
}

impl Writer<'_> {
    fn warn(&mut self, item: &str, what: String) {
        self.warnings.push(warning(item, what));
    }

    fn node(&mut self, i: usize, taken: &mut BTreeSet<String>) -> Result<(), Value> {
        let file = self.file;
        let Some(n) = file.doc.pointer(&format!("/nodes/{i}")) else {
            return Err(unwritable(format!("node {i} isn't in the file")));
        };
        if !self.seen.insert(i) {
            return Ok(());
        }
        let raw = n
            .pointer("/extras/id")
            .or_else(|| n.get("name"))
            .and_then(Value::as_str)
            .map_or_else(|| format!("node_{i}"), str::to_string);
        let name = prim_name(&raw, taken);
        let item = label(&file.doc, i);
        let meta: Vec<String> = match n.pointer("/extras/id").and_then(Value::as_str) {
            Some(id) => vec![
                "customData = {".into(),
                format!("    string id = {}", quoted(id)),
                "}".into(),
            ],
            None => Vec::new(),
        };
        let mesh = n.get("mesh").and_then(Value::as_u64).map(|m| m as usize);
        let instancing = n.pointer("/extensions/EXT_mesh_gpu_instancing");
        let instancer = mesh.is_some() && instancing.is_some();
        let kind = match instancer && !self.plants.instancer_as_meshes {
            true => "PointInstancer",
            false => "Xform",
        };
        self.text
            .open(&format!("def {kind} {}", quoted(&name)), &meta);
        self.path.push(name.clone());
        self.xform(i, n);
        for (held, what) in [
            (n.get("camera").is_some(), "its camera"),
            (
                n.pointer("/extensions/KHR_lights_punctual").is_some(),
                "its light",
            ),
            (
                n.get("skin").is_some(),
                "its skin (its mesh is written in its bind pose)",
            ),
        ] {
            if held {
                self.warn(&item, format!("{what} not written: {HOLDS}"));
            }
        }
        let mut inner = BTreeSet::new();
        match (mesh, instancing) {
            (Some(m), Some(ext)) => self.instancer(m, ext, &name, &item, &mut inner)?,
            (Some(m), None) => self.meshes(m, &item, &mut inner)?,
            _ => {}
        }
        for c in n
            .get("children")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(Value::as_u64)
        {
            self.node(c as usize, &mut inner)?;
        }
        self.path.pop();
        self.text.close();
        Ok(())
    }

    fn xform(&mut self, i: usize, n: &Value) {
        let tracks = self.clip.tracks.remove(&i).unwrap_or_default();
        if let (true, Some(m)) = (tracks.is_empty(), n.get("matrix")) {
            let m = self.frame.matrix(&numbers(Some(m), &[0.0; 16]));
            let rows: Vec<String> = m.chunks(4).map(|r| tuple(r, double)).collect();
            self.text.line(&format!(
                "matrix4d xformOp:transform = ({})",
                rows.join(", ")
            ));
            self.text
                .line("uniform token[] xformOpOrder = [\"xformOp:transform\"]");
            return;
        }
        let t = self.frame.point(
            numbers(n.get("translation"), &[0.0; 3])
                .try_into()
                .unwrap_or([0.0; 3]),
        );
        let r = self.frame.rotation(
            numbers(n.get("rotation"), &[0.0, 0.0, 0.0, 1.0])
                .try_into()
                .unwrap_or([0.0, 0.0, 0.0, 1.0]),
        );
        let s = self.frame.scale(
            numbers(n.get("scale"), &[1.0; 3])
                .try_into()
                .unwrap_or([1.0; 3]),
        );
        self.ops(
            &[
                (t.to_vec(), t != [0.0; 3]),
                (r.to_vec(), r != [0.0, 0.0, 0.0, 1.0]),
                (s.to_vec(), s != [1.0; 3]),
            ],
            &tracks,
        );
    }

    fn ops(&mut self, statics: &[(Vec<f64>, bool); 3], tracks: &BTreeMap<&str, Keys>) {
        let mut order = Vec::new();
        for ((path, op, ty), (value, moved)) in OPS.iter().zip(statics) {
            let shown = |v: &[f64]| match *op {
                "orient" => quat(v),
                "translate" => tuple(v, double),
                _ => tuple(v, float),
            };
            let name = format!("xformOp:{op}");
            if let Some(keys) = tracks.get(path) {
                self.text.line(&format!("{ty} {name}.timeSamples = {{"));
                self.text.depth += 1;
                for (c, v) in keys {
                    self.text.line(&format!("{}: {},", double(*c), shown(v)));
                }
                self.text.depth -= 1;
                self.text.line("}");
            } else if *moved {
                self.text.line(&format!("{ty} {name} = {}", shown(value)));
            } else {
                continue;
            }
            order.push(quoted(&name));
        }
        if !order.is_empty() {
            self.text.line(&format!(
                "uniform token[] xformOpOrder = [{}]",
                order.join(", ")
            ));
        }
    }

    fn instancer(
        &mut self,
        mesh: usize,
        ext: &Value,
        name: &str,
        item: &str,
        taken: &mut BTreeSet<String>,
    ) -> Result<(), Value> {
        let file = self.file;
        let attributes = ext.get("attributes").and_then(Value::as_object);
        let read = |key: &str| -> Result<Option<Attribute>, Value> {
            attributes
                .and_then(|a| a.get(key))
                .and_then(Value::as_u64)
                .map(|a| file.accessor(a as usize).map_err(unwritable))
                .transpose()
        };
        let (t, r, s) = (read("TRANSLATION")?, read("ROTATION")?, read("SCALE")?);
        for key in attributes.into_iter().flat_map(|a| a.keys()) {
            if !["TRANSLATION", "ROTATION", "SCALE"].contains(&key.as_str()) {
                self.warn(
                    item,
                    format!("its instance attribute {key} not written: {HOLDS}"),
                );
            }
        }
        let count = [&t, &r, &s]
            .iter()
            .filter_map(|a| a.as_ref().map(Attribute::rows))
            .max()
            .unwrap_or(0);
        let row = |a: &Option<Attribute>, k: usize, default: &[f64]| -> Vec<f64> {
            a.as_ref()
                .and_then(|a| a.values.get(k * a.width..(k + 1) * a.width))
                .filter(|v| v.len() == default.len())
                .map_or_else(|| default.to_vec(), <[f64]>::to_vec)
        };
        let rows: Vec<[Vec<f64>; 3]> = (0..count)
            .map(|k| {
                [
                    self.frame.convert("translation", &row(&t, k, &[0.0; 3])),
                    self.frame
                        .convert("rotation", &row(&r, k, &[0.0, 0.0, 0.0, 1.0])),
                    self.frame.convert("scale", &row(&s, k, &[1.0; 3])),
                ]
            })
            .collect();
        if self.plants.instancer_as_meshes {
            for (k, [t, r, s]) in rows.into_iter().enumerate() {
                let own = prim_name(&format!("{name}_{k}"), taken);
                self.text.open(&format!("def Xform {}", quoted(&own)), &[]);
                self.path.push(own);
                self.ops(&[(t, true), (r, true), (s, true)], &BTreeMap::new());
                self.meshes(mesh, item, &mut BTreeSet::new())?;
                self.path.pop();
                self.text.close();
            }
            return Ok(());
        }
        let column = |k: usize, shown: &dyn Fn(&[f64]) -> String| {
            list(rows.iter().map(|row| shown(&row[k])))
        };
        self.text.line(&format!(
            "int[] protoIndices = {}",
            list((0..count).map(|_| "0".to_string()))
        ));
        self.text.line(&format!(
            "point3f[] positions = {}",
            column(0, &|v| tuple(v, float))
        ));
        self.text.line(&format!(
            "quath[] orientations = {}",
            column(1, &|v| tuple(
                &[half(v[3]), half(v[0]), half(v[1]), half(v[2])],
                double
            ))
        ));
        self.text
            .line(&format!("quatf[] orientationsf = {}", column(1, &quat)));
        self.text.line(&format!(
            "float3[] scales = {}",
            column(2, &|v| tuple(v, float))
        ));
        let scope = prim_name("Prototypes", taken);
        let prototype = format!("{}/{scope}/prototype", self.at());
        self.text.line(&format!("rel prototypes = <{prototype}>"));
        self.text
            .open(&format!("def Scope {}", quoted(&scope)), &[]);
        self.text.open("def Xform \"prototype\"", &[]);
        self.path.extend([scope, "prototype".to_string()]);
        self.meshes(mesh, item, &mut BTreeSet::new())?;
        self.path.truncate(self.path.len() - 2);
        self.text.close();
        self.text.close();
        Ok(())
    }

    fn at(&self) -> String {
        format!("/{}", self.path.join("/"))
    }

    fn meshes(
        &mut self,
        mesh: usize,
        item: &str,
        taken: &mut BTreeSet<String>,
    ) -> Result<(), Value> {
        let file = self.file;
        let Some(m) = file.doc.pointer(&format!("/meshes/{mesh}")) else {
            return Err(unwritable(format!("mesh {mesh} isn't in the file")));
        };
        if m.get("weights").is_some() {
            self.warn(
                item,
                format!("its morph target weights not written: {HOLDS}"),
            );
        }
        let prims = m
            .get("primitives")
            .and_then(Value::as_array)
            .map_or(&[][..], Vec::as_slice);
        for (k, p) in prims.iter().enumerate() {
            let mode = p.get("mode").and_then(Value::as_u64).unwrap_or(4);
            if mode < 4 {
                self.warn(
                    item,
                    format!("its primitive {k}, of points or lines, not written: {HOLDS}"),
                );
                continue;
            }
            let d = file.primitive(mesh, k).map_err(unwritable)?;
            let Some(pos) = d.attributes.get("POSITION") else {
                continue;
            };
            if d.indices.is_empty() {
                continue;
            }
            for key in d.attributes.keys() {
                if key != "POSITION" && key != "NORMAL" && !UV_SETS.iter().any(|(a, _)| a == key) {
                    self.warn(
                        item,
                        format!("its primitive {k}'s {key} not written: {HOLDS}"),
                    );
                }
            }
            if !d.targets.is_empty() {
                self.warn(
                    item,
                    format!("its primitive {k}'s morph targets not written: {HOLDS}"),
                );
            }
            let material = p
                .get("material")
                .and_then(Value::as_u64)
                .and_then(|i| self.looks.get(i as usize).cloned());
            let meta = match material {
                Some(_) => vec!["prepend apiSchemas = [\"MaterialBindingAPI\"]".to_string()],
                None => Vec::new(),
            };
            let name = prim_name(&format!("mesh_{k}"), taken);
            self.text
                .open(&format!("def Mesh {}", quoted(&name)), &meta);
            if material.as_ref().is_some_and(|(_, sided)| *sided) {
                self.text.line("uniform bool doubleSided = true");
            }
            let points: Vec<[f64; 3]> = pos
                .values
                .chunks(3)
                .map(|p| {
                    self.frame
                        .point([p[0], p[1], p[2]])
                        .map(|v| f64::from(v as f32))
                })
                .collect();
            let (mut lo, mut hi) = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]);
            for p in &points {
                for c in 0..3 {
                    lo[c] = lo[c].min(p[c]);
                    hi[c] = hi[c].max(p[c]);
                }
            }
            self.text.line(&format!(
                "float3[] extent = [{}, {}]",
                tuple(&lo, float),
                tuple(&hi, float)
            ));
            self.text.line(&format!(
                "int[] faceVertexCounts = {}",
                list((0..d.indices.len() / 3).map(|_| "3".to_string()))
            ));
            self.text.line(&format!(
                "int[] faceVertexIndices = {}",
                list(d.indices.iter().map(u32::to_string))
            ));
            if let Some((look, _)) = &material {
                self.text
                    .line(&format!("rel material:binding = </{ROOT}/{LOOKS}/{look}>"));
            }
            if let Some(normals) = d.attributes.get("NORMAL") {
                self.text.line(&format!(
                    "normal3f[] normals = {} (interpolation = \"vertex\")",
                    list(
                        normals
                            .values
                            .chunks(3)
                            .map(|v| { tuple(&self.frame.axes([v[0], v[1], v[2]]), float) })
                    )
                ));
            }
            self.text.line(&format!(
                "point3f[] points = {}",
                list(points.iter().map(|p| tuple(p, float)))
            ));
            for (attribute, primvar) in UV_SETS {
                if let Some(uv) = d.attributes.get(attribute) {
                    self.text.line(&format!(
                        "texCoord2f[] primvars:{primvar} = {} (interpolation = \"vertex\")",
                        list(
                            uv.values
                                .chunks(2)
                                .map(|v| tuple(&[v[0], 1.0 - v[1]], float))
                        )
                    ));
                }
            }
            self.text.line("uniform token subdivisionScheme = \"none\"");
            self.text.close();
        }
        Ok(())
    }
}
