use std::collections::BTreeMap;

use deep_canvas_scene3d::light;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::pattern;
use serde_json::{json, Value};

use crate::interp::{self, Env, Point};
use crate::{check, module};

const READ: &[&str] = &[
    "base_color",
    "metallic",
    "roughness",
    "alpha",
    "emission",
    "emission_strength",
    "pattern",
    "pattern_scale",
    "pattern_seed",
    "op",
];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Surface {
    pub base_color: [f64; 3],
    pub alpha: f64,
    pub metallic: f64,
    pub roughness: f64,
    pub normal: [f64; 3],
    pub emission: [f64; 3],
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Tile {
    pub size: Option<[f64; 2]>,
    pub clamps: bool,
}

pub fn item_seed(doc_seed: u64, id: &str) -> u32 {
    let mut h =
        interp::hash1(doc_seed as u32) ^ interp::hash1((doc_seed >> 32) as u32 ^ 0x9e37_79b9);
    for b in id.bytes() {
        h = interp::hash1(h ^ u32::from(b));
    }
    h
}

fn f32s<const N: usize>(v: [f64; N]) -> [f32; N] {
    v.map(|x| x as f32)
}

fn issues(found: Vec<crate::graph::Issue>) -> String {
    found
        .into_iter()
        .map(|i| match i.step {
            Some(s) => format!("{} at step {s}: {}", i.code, i.message),
            None => format!("{}: {}", i.code, i.message),
        })
        .collect::<Vec<_>>()
        .join("; ")
}

fn unit(v: [f64; 3]) -> [f64; 3] {
    let n = deep_canvas::ops::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    if n > 0.0 {
        v.map(|x| x / n)
    } else {
        [0.0, 0.0, 1.0]
    }
}

pub fn material_at(
    doc: &Value,
    material: &str,
    t: f64,
    tile: Tile,
    points: &[(Point, [f64; 3])],
) -> Result<Vec<Surface>, String> {
    let items = doc
        .get("items")
        .and_then(Value::as_object)
        .ok_or("the document holds no items")?;
    let named = |id: &str| items.get(id);
    let item = named(material)
        .filter(|m| m.get("kind").and_then(Value::as_str) == Some("material@1"))
        .ok_or_else(|| format!("{material} names no material@1 item"))?;
    if let Some(params) = item.get("params").and_then(Value::as_object) {
        if let Some(k) = params.keys().find(|k| !READ.contains(&k.as_str())) {
            return Err(format!(
                "{material}'s {k} is a field the bake doesn't evaluate"
            ));
        }
    }
    let probe = json!({ "material": material });
    let refused = |r: deep_canvas_scene3d::scene::Refused| format!("{}: {}", r.code, r.path);
    let m = light::material(&probe, named, &Look3::from_roles(BTreeMap::new()), "bake")
        .map_err(refused)?
        .ok_or("no material")?;
    let op = match light::material_op(&probe, named).map_err(refused)? {
        None => None,
        Some((id, item)) => {
            let item = deep_canvas_scene3d::gpu::grouped(item, named);
            let read = module::operator_of(id, &item).ok_or("the op is no operator item")?;
            let c = check::read_and_check(&read).map_err(issues)?;
            Some((id, c))
        }
    };
    let ran = match &op {
        None => vec![BTreeMap::new(); points.len()],
        Some((id, c)) => {
            let map = doc.as_object().cloned().unwrap_or_default();
            let env = Env {
                t,
                seed: item_seed(deep_canvas::document::seed(&map), id),
                clip: [0.0; 16],
                inverse_clip: [0.0; 16],
                eye: [0.0; 4],
                inputs: interp::inputs(c, &BTreeMap::new(), &BTreeMap::new()),
                textures: BTreeMap::new(),
                normals: [[0.0, 0.0, 1.0]; 3],
            };
            let at: Vec<Point> = points.iter().map(|(p, _)| *p).collect();
            interp::material_points(c, &env, &at, tile.clamps)?
        }
    };
    let scale = m.pattern_scale as f32;
    let wrap = tile.size.map(|s| f32s(s).map(|v| v / scale));
    points
        .iter()
        .zip(ran)
        .map(|((p, face), o)| {
            let get = |k: &str| o.get(k);
            let mut base = get("base_color").map_or([m.base[0], m.base[1], m.base[2]], |v| {
                [v[0].max(0.0), v[1].max(0.0), v[2].max(0.0)]
            });
            let alpha = get("alpha").map_or(m.base[3], |v| v[0].clamp(0.0, 1.0));
            let metallic = get("metallic").map_or(m.metallic, |v| v[0].clamp(0.0, 1.0));
            let mut roughness = get("roughness").map_or(m.roughness, |v| v[0].clamp(0.0, 1.0));
            if m.pattern != 0 {
                let q = f32s(p.position).map(|v| v / scale);
                let [tone, rough] =
                    pattern::pattern(m.pattern, q, f32s(*face), m.pattern_seed & 0xffff, wrap)?;
                base = base.map(|c| f64::from((c as f32) * tone));
                roughness = f64::from(((roughness as f32) + rough).clamp(0.0, 1.0));
            }
            Ok(Surface {
                base_color: base,
                alpha,
                metallic,
                roughness,
                normal: get("normal").map_or([0.0, 0.0, 1.0], |v| unit([v[0], v[1], v[2]])),
                emission: get("emission").map_or(m.emission, |v| [v[0], v[1], v[2]]),
            })
        })
        .collect()
}
