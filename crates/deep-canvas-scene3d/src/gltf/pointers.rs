use serde_json::{json, Value};

use super::skinned::Path;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Pointed {
    Material(usize, String),
    Light(usize),
}

pub enum Target {
    Node(usize, Path),
    Other(Pointed),
}

pub fn target(pointer: &str) -> Option<Target> {
    let parts: Vec<&str> = pointer.split('/').skip(1).collect();
    let index = |i: &str| i.parse::<usize>().ok();
    match parts.as_slice() {
        ["nodes", n, path] => Some(Target::Node(
            index(n)?,
            match *path {
                "translation" => Path::Translation,
                "rotation" => Path::Rotation,
                "scale" => Path::Scale,
                _ => return None,
            },
        )),
        ["materials", m, rest @ ..] if !rest.is_empty() => {
            Some(Target::Other(Pointed::Material(index(m)?, rest.join("/"))))
        }
        ["extensions", "KHR_lights_punctual", "lights", l, "intensity"]
            if super::probe::planted("pointer_light_applied") =>
        {
            Some(Target::Other(Pointed::Light(index(l)?)))
        }
        _ => None,
    }
}

pub fn numbers(v: &Value) -> Option<Vec<f64>> {
    match v {
        Value::Number(n) => Some(vec![n.as_f64()?]),
        Value::Array(a) => a.iter().map(Value::as_f64).collect(),
        _ => None,
    }
}

fn value(v: &[f64]) -> Value {
    match v {
        [x] => json!(x),
        _ => json!(v),
    }
}

const NUMBERS: [(&str, &str); 8] = [
    ("pbrMetallicRoughness/baseColorFactor", "base_color"),
    ("pbrMetallicRoughness/metallicFactor", "metallic"),
    ("pbrMetallicRoughness/roughnessFactor", "roughness"),
    ("emissiveFactor", "emission"),
    ("alphaCutoff", "alpha_cutoff"),
    ("normalTexture/scale", "normal_scale"),
    ("occlusionTexture/strength", "occlusion_strength"),
    (
        "extensions/KHR_materials_emissive_strength/emissiveStrength",
        "emission_strength",
    ),
];

pub fn material_params(
    (m, file, params): (usize, &Value, &Value),
    kept: &[(usize, String, &'static str)],
    keyed: &[(Pointed, Vec<f64>)],
) -> Value {
    let mut out = params.clone();
    let mut patched = file.clone();
    let mut lobes = false;
    for (p, v) in keyed {
        let Pointed::Material(k, rest) = p else {
            continue;
        };
        if *k != m {
            continue;
        }
        if let Some(slot) = patched.pointer_mut(&format!("/{rest}")) {
            *slot = value(v);
        }
        if let Some((_, field)) = NUMBERS.iter().find(|(path, _)| path == rest) {
            out[*field] = value(v);
            continue;
        }
        let transform = ["offset", "scale", "rotation"].iter().find_map(|key| {
            let texture = rest.strip_suffix(&format!("/extensions/KHR_texture_transform/{key}"))?;
            let input = texture
                .strip_prefix("extensions/")
                .or_else(|| texture.strip_prefix("pbrMetallicRoughness/"))
                .unwrap_or(texture);
            let (_, _, field) = kept.iter().find(|(i, n, _)| *i == m && n == input)?;
            Some((*field, *key))
        });
        match transform {
            Some((field, key)) => {
                let map = match field {
                    "normal_map" => &mut out["normal_map"],
                    _ => &mut out["maps"][field],
                };
                map["transform"][key] = match key {
                    "rotation" => json!(v.first().copied().unwrap_or(0.0).to_degrees()),
                    _ => value(v),
                };
            }
            None => lobes |= rest.starts_with("extensions/"),
        }
    }
    if lobes {
        super::lobe_params(&patched, &mut out);
    }
    out
}
