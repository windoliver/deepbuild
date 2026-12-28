#![allow(dead_code)]

use std::collections::BTreeMap;

use deep_canvas_effects::check::read_and_check;
use deep_canvas_effects::fx;
use deep_canvas_effects::interp::{self, Env, Image};
use serde_json::{json, Map, Value};

pub const SIDE: u32 = 16;
pub const SEEDED_SETS: u64 = 16;
pub const IMAGE_SEED: u64 = 3799;
pub const GROUP_SIDE_LO: f64 = 1.0 / 64.0;

pub struct Seeded(u64);

impl Seeded {
    pub fn new(seed: u64) -> Seeded {
        Seeded(seed)
    }

    pub fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    pub fn unit(&mut self) -> f64 {
        (self.next() >> 11) as f64 / (1u64 << 53) as f64
    }
}

pub fn f32r(x: f64) -> f64 {
    x as f32 as f64
}

pub fn fnv(bytes: &[u8], mut h: u64) -> u64 {
    for b in bytes {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x0000_0100_0000_01B3);
    }
    h
}

pub const FNV_START: u64 = 0xCBF2_9CE4_8422_2325;

pub fn premultiplied_image() -> Image {
    let mut rng = Seeded::new(IMAGE_SEED);
    let mut img = Image::new(SIDE, SIDE);
    for px in img.px.iter_mut() {
        let pick = rng.next() % 8;
        let drawn = f32r(rng.unit());
        let a = match pick {
            0 => 0.0,
            1 => 1.0,
            _ => drawn,
        };
        let r = f32r(a * rng.unit());
        let g = f32r(a * rng.unit());
        let b = f32r(a * rng.unit());
        *px = [r, g, b, a];
    }
    img
}

pub fn param_spec(graph: &Value) -> Value {
    let mut params = Map::new();
    let mut inputs: Vec<(&String, &Value)> = graph["inputs"]
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(_, i)| i["from"].get("param").is_some())
        .collect();
    inputs.sort_by(|a, b| a.0.cmp(b.0));
    for (name, i) in inputs {
        params.insert(
            name.clone(),
            json!({"type": i["type"], "range": i["range"], "default": i["default"]}),
        );
    }
    let mut rising: Vec<Value> = Vec::new();
    let mut points: Vec<Value> = Vec::new();
    for step in graph["steps"].as_object().into_iter().flatten().map(|(_, s)| s) {
        for shape in step.get("params").and_then(Value::as_object).into_iter().flatten().map(|(_, s)| s) {
            match shape {
                Value::String(name) if !points.contains(&json!(name)) => points.push(json!(name)),
                Value::Array(pairs) => {
                    let xs: Vec<Value> = pairs.iter().map(|p| p[0].clone()).collect();
                    let group = Value::Array(xs);
                    if !rising.contains(&group) {
                        rising.push(group);
                    }
                }
                _ => {}
            }
        }
    }
    json!({"params": params, "rising": rising, "points": points})
}

fn shaped(default: &Value, integer: bool, lo: f64, hi: f64, rng: &mut Seeded) -> Value {
    match default {
        Value::Array(a) => Value::Array(a.iter().map(|d| shaped(d, integer, lo, hi, rng)).collect()),
        _ if integer => {
            let span = (hi - lo) as u64 + 1;
            json!(lo as u64 + rng.next() % span)
        }
        _ => json!(f32r(lo + (hi - lo) * rng.unit()).clamp(lo, hi)),
    }
}

fn group_rect(rng: &mut Seeded) -> Value {
    let w = f32r(GROUP_SIDE_LO + (1.0 - GROUP_SIDE_LO) * rng.unit());
    let h = f32r(GROUP_SIDE_LO + (1.0 - GROUP_SIDE_LO) * rng.unit());
    let x = f32r((1.0 - w) * rng.unit());
    let y = f32r((1.0 - h) * rng.unit());
    json!([x, y, w, h])
}

fn set_seed(operator: &str, set: u64) -> u64 {
    fnv(operator.as_bytes(), FNV_START) ^ set.wrapping_mul(0xD1B5_4A32_D192_ED03)
}

pub fn param_set(operator: &str, spec: &Value, set: u64) -> Map<String, Value> {
    let params = spec["params"].as_object().cloned().unwrap_or_default();
    let mut out = Map::new();
    if set == 0 {
        for (name, p) in &params {
            out.insert(name.clone(), p["default"].clone());
        }
        return out;
    }
    let mut rng = Seeded::new(set_seed(operator, set));
    for (name, p) in &params {
        let lo = p["range"][0].as_f64().unwrap_or(0.0);
        let hi = p["range"][1].as_f64().unwrap_or(1.0);
        let integer = p["type"].as_str().is_some_and(|t| t.contains("u32") || t.contains("i32"));
        let v = if name == "bounds" {
            group_rect(&mut rng)
        } else {
            shaped(&p["default"], integer, lo, hi, &mut rng)
        };
        out.insert(name.clone(), v);
    }
    for group in spec["rising"].as_array().into_iter().flatten() {
        let names: Vec<String> = group
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|n| n.as_str().map(str::to_string))
            .collect();
        let mut values: Vec<f64> = names.iter().filter_map(|n| out.get(n).and_then(Value::as_f64)).collect();
        values.sort_by(f64::total_cmp);
        for (n, v) in names.iter().zip(values) {
            out.insert(n.clone(), json!(v));
        }
    }
    for name in spec["points"].as_array().into_iter().flatten().filter_map(Value::as_str) {
        if let Some(Value::Array(pairs)) = out.get_mut(name) {
            pairs.sort_by(|a, b| a[0].as_f64().unwrap_or(0.0).total_cmp(&b[0].as_f64().unwrap_or(0.0)));
        }
    }
    out
}

fn leaves(v: &Value, out: &mut Vec<f64>) {
    match v {
        Value::Array(a) => a.iter().for_each(|x| leaves(x, out)),
        x => out.extend(x.as_f64()),
    }
}

pub enum Scope {
    Inside,
    Outside(String),
    Gone(String),
}

pub fn declared_scope(graph: &Value, params: &Map<String, Value>) -> Scope {
    for (name, v) in params {
        let input = &graph["inputs"][name];
        if input.is_null() || input["from"].get("param").is_none() {
            return Scope::Gone(format!("its param {name} is no longer an input"));
        }
        let (Some(lo), Some(hi)) = (input["range"][0].as_f64(), input["range"][1].as_f64()) else {
            continue;
        };
        let mut lanes = Vec::new();
        leaves(v, &mut lanes);
        if let Some(x) = lanes.iter().find(|x| **x < lo || **x > hi) {
            return Scope::Outside(format!("{name} = {x} is outside its declared range [{lo}, {hi}]"));
        }
    }
    Scope::Inside
}

pub fn pixels(graph: &Value, params: &Map<String, Value>, img: &Image) -> Result<Vec<[f64; 4]>, String> {
    let baked = fx::baked(graph, params);
    let c = read_and_check(&baked).map_err(|e| {
        format!(
            "the check refuses it: {:?}",
            e.iter().map(|i| i.code).collect::<Vec<_>>()
        )
    })?;
    let mut by_path = BTreeMap::new();
    let mut textures = BTreeMap::new();
    for (name, input) in graph["inputs"].as_object().into_iter().flatten() {
        if let (Some(path), Some(v)) = (input["from"]["param"].as_str(), params.get(name)) {
            by_path.insert(path.to_string(), v.clone());
        }
        if input["type"] == "texture" {
            textures.insert(name.clone(), img);
        }
    }
    let env = Env {
        t: 0.0,
        seed: 7,
        clip: [0.0; 16],
        inverse_clip: [0.0; 16],
        eye: [0.0; 4],
        inputs: interp::inputs(&c, &by_path, &BTreeMap::new()),
        textures,
        normals: [[0.0; 3]; 3],
    };
    interp::pass(&c, &env, [SIDE, SIDE]).map(|out| out.px)
}

pub fn finite_mask(px: &[[f64; 4]]) -> Vec<bool> {
    px.iter().map(|p| p.iter().all(|v| v.is_finite())).collect()
}

pub fn mask_hex(mask: &[bool]) -> String {
    mask.chunks(4)
        .map(|c| {
            let n = c.iter().enumerate().fold(0u32, |n, (i, b)| n | (u32::from(*b) << i));
            char::from_digit(n, 16).unwrap_or('0')
        })
        .collect()
}

pub fn mask_of_hex(hex: &str) -> Vec<bool> {
    hex.chars()
        .flat_map(|ch| {
            let n = ch.to_digit(16).unwrap_or(0);
            (0..4).map(move |i| n & (1 << i) != 0)
        })
        .collect()
}

pub fn hash_where(px: &[[f64; 4]], mask: &[bool]) -> String {
    let mut h = FNV_START;
    for (i, (p, keep)) in px.iter().zip(mask).enumerate() {
        if !keep {
            continue;
        }
        h = fnv(&(i as u32).to_le_bytes(), h);
        for v in p {
            h = fnv(&v.to_bits().to_le_bytes(), h);
        }
    }
    format!("{h:016x}")
}

pub fn record(px: &[[f64; 4]]) -> String {
    let mask = finite_mask(px);
    format!("{}:{}", mask_hex(&mask), hash_where(px, &mask))
}
