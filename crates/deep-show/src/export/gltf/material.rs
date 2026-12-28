use deep_canvas_scene3d::light::{AlphaMode, Material};
use serde_json::{json, Map, Value};

use super::plan::shown;

fn num(v: Option<&Value>) -> Option<f64> {
    v.and_then(Value::as_f64)
}

fn color3(v: Option<&Value>) -> Option<[f64; 3]> {
    let a = v?.as_array()?;
    Some([num(a.first())?, num(a.get(1))?, num(a.get(2))?])
}

pub(super) fn write(
    name: &str,
    m: &Material,
    raw: &Value,
    drops_volume: bool,
) -> (Value, Vec<&'static str>, Vec<String>) {
    let mut unwritten = Vec::new();
    let mut warnings = Vec::new();
    let mut ext = Map::new();
    let l = &m.lobes;
    let mut out = json!({"name": name, "pbrMetallicRoughness": {
        "baseColorFactor": m.base, "metallicFactor": m.metallic, "roughnessFactor": m.roughness}});
    let bright = m.emission.iter().copied().fold(0.0, f64::max);
    if bright > 0.0 {
        let factor = m.emission.map(|c| c / bright.max(1.0));
        out["emissiveFactor"] = json!(factor);
        if bright > 1.0 {
            ext.insert(
                "KHR_materials_emissive_strength".into(),
                json!({"emissiveStrength": bright}),
            );
        }
    }
    match m.alpha_mode {
        AlphaMode::Opaque => {}
        AlphaMode::Mask => {
            out["alphaMode"] = json!("MASK");
            out["alphaCutoff"] = json!(num(raw.get("alpha_cutoff")).unwrap_or(0.5));
        }
        AlphaMode::Blend => out["alphaMode"] = json!("BLEND"),
        AlphaMode::Add => {
            out["alphaMode"] = json!("BLEND");
            unwritten.push("alpha_mode");
            warnings.push("alpha_mode add written as BLEND: glTF has no additive blend".into());
        }
    }
    if m.double_sided {
        out["doubleSided"] = json!(true);
    }
    if m.unlit {
        ext.insert("KHR_materials_unlit".into(), json!({}));
    }
    if m.coat > 0.0 {
        ext.insert(
            "KHR_materials_clearcoat".into(),
            json!({"clearcoatFactor": m.coat, "clearcoatRoughnessFactor": m.coat_roughness}),
        );
    }
    if l.sheen_weight > 0.0 {
        ext.insert(
            "KHR_materials_sheen".into(),
            json!({"sheenColorFactor": l.sheen, "sheenRoughnessFactor": l.sheen_roughness}),
        );
    }
    if l.anisotropy != 0.0 {
        ext.insert("KHR_materials_anisotropy".into(), json!({"anisotropyStrength": l.anisotropy, "anisotropyRotation": l.anisotropy_rotation}));
    }
    if l.transmission > 0.0 {
        ext.insert(
            "KHR_materials_transmission".into(),
            json!({"transmissionFactor": l.transmission}),
        );
    }
    if l.ior != 1.5 {
        ext.insert("KHR_materials_ior".into(), json!({"ior": l.ior}));
    }
    let absorption = raw.get("absorption");
    let attenuation = absorption.and_then(|a| a.get("attenuation"));
    let distance = num(attenuation.and_then(|a| a.get("distance")));
    let tint = color3(attenuation.and_then(|a| a.get("color")));
    if (l.thickness > 0.0 || distance.is_some()) && !drops_volume {
        let mut v = json!({"thicknessFactor": l.thickness});
        if let Some(d) = distance.filter(|d| *d > 0.0) {
            v["attenuationDistance"] = json!(d);
        }
        if let Some(c) = tint {
            v["attenuationColor"] = json!(c);
        }
        ext.insert("KHR_materials_volume".into(), v);
    }
    if l.dispersion > 0.0 {
        ext.insert(
            "KHR_materials_dispersion".into(),
            json!({"dispersion": l.dispersion}),
        );
    }
    if l.iridescence > 0.0 {
        ext.insert(
            "KHR_materials_iridescence".into(),
            json!({"iridescenceFactor": l.iridescence, "iridescenceIor": l.film_ior,
            "iridescenceThicknessMinimum": l.film_nm, "iridescenceThicknessMaximum": l.film_nm}),
        );
    }
    if m.specular_level != 0.5 || m.specular_color != [1.0; 3] {
        let factor = 2.0 * m.specular_level;
        if factor > 1.0 {
            unwritten.push("specular_level");
            warnings.push(format!(
                "specular_level {} written as specularFactor 1: KHR_materials_specular's factor is 2 × specular_level and at most 1",
                shown(m.specular_level)
            ));
        }
        ext.insert(
            "KHR_materials_specular".into(),
            json!({"specularFactor": factor.min(1.0), "specularColorFactor": m.specular_color}),
        );
    }
    if l.amount > 0.0 {
        ext.insert("KHR_materials_diffuse_transmission".into(), json!({"diffuseTransmissionFactor": l.amount, "diffuseTransmissionColorFactor": l.translucency}));
        if l.wrap.is_some() {
            unwritten.push("translucency");
            warnings.push("translucency kind wrap written as thin diffuse transmission".into());
        }
    }
    if l.diffuse_roughness > 0.0 {
        ext.insert(
            "KHR_materials_diffuse_roughness".into(),
            json!({"diffuseRoughnessFactor": l.diffuse_roughness}),
        );
    }
    for (field, on) in [
        ("retroreflection", l.retroreflection > 0.0),
        ("flakes", l.flake_weight > 0.0),
        ("subsurface", l.subsurface > 0.0),
        ("hair", l.hair.is_some()),
        ("slabs", l.slabs.is_some()),
        ("pattern", m.pattern != 0),
        ("ink", m.ink.is_some()),
        ("catch", m.catch.is_some()),
    ] {
        if on {
            unwritten.push(field);
            warnings.push(format!(
                "{field} not written: no glTF material extension holds it"
            ));
        }
    }
    if !ext.is_empty() {
        out["extensions"] = Value::Object(ext);
    }
    (out, unwritten, warnings)
}

pub(super) fn extensions(json: &Value) -> Vec<String> {
    json.get("extensions")
        .and_then(Value::as_object)
        .map(|e| e.keys().cloned().collect())
        .unwrap_or_default()
}

fn near(a: f64, b: f64) -> bool {
    (a - b).abs() <= 1e-5 * a.abs().max(b.abs()).max(1.0)
}

fn near_all(a: &[f64], b: &[f64]) -> bool {
    a.len() == b.len() && a.iter().zip(b).all(|(x, y)| near(*x, *y))
}

pub(super) fn first_difference(
    a: &Material,
    b: &Material,
    unwritten: &[&str],
) -> Option<&'static str> {
    let (x, y) = (&a.lobes, &b.lobes);
    let rows: [(&'static str, &'static str, bool); 22] = [
        ("base_color", "base_color", near_all(&a.base, &b.base)),
        ("metallic", "metallic", near(a.metallic, b.metallic)),
        ("roughness", "roughness", near(a.roughness, b.roughness)),
        (
            "specular_level",
            "specular_level",
            near(a.specular_level, b.specular_level),
        ),
        (
            "specular_color",
            "specular_color",
            near_all(&a.specular_color, &b.specular_color),
        ),
        ("emission", "emission", near_all(&a.emission, &b.emission)),
        (
            "coat",
            "coat",
            near(a.coat, b.coat) && near(a.coat_roughness, b.coat_roughness),
        ),
        ("alpha_mode", "alpha_mode", a.alpha_mode == b.alpha_mode),
        ("unlit", "unlit", a.unlit == b.unlit),
        (
            "double_sided",
            "double_sided",
            a.double_sided == b.double_sided,
        ),
        (
            "sheen",
            "sheen",
            near_all(&x.sheen, &y.sheen)
                && (x.sheen_weight == 0.0 || near(x.sheen_roughness, y.sheen_roughness)),
        ),
        (
            "anisotropy",
            "anisotropy",
            near(x.anisotropy, y.anisotropy) && near(x.anisotropy_rotation, y.anisotropy_rotation),
        ),
        (
            "translucency",
            "translucency",
            near(x.amount, y.amount)
                && (x.amount == 0.0 || near_all(&x.translucency, &y.translucency)),
        ),
        (
            "transmission",
            "transmission",
            near(x.transmission, y.transmission),
        ),
        ("ior", "ior", near(x.ior, y.ior)),
        (
            "absorption",
            "absorption/thickness",
            near(x.thickness, y.thickness),
        ),
        (
            "absorption",
            "absorption/attenuation",
            near_all(&x.attenuation, &y.attenuation),
        ),
        ("dispersion", "dispersion", near(x.dispersion, y.dispersion)),
        (
            "iridescence",
            "iridescence/weight",
            near(x.iridescence, y.iridescence),
        ),
        (
            "iridescence",
            "iridescence/ior",
            x.iridescence == 0.0 || near(x.film_ior, y.film_ior),
        ),
        (
            "iridescence",
            "iridescence/thickness",
            x.iridescence == 0.0 || near(x.film_nm, y.film_nm),
        ),
        (
            "diffuse_roughness",
            "diffuse_roughness",
            near(x.diffuse_roughness, y.diffuse_roughness),
        ),
    ];
    rows.iter()
        .find(|(param, _, same)| !same && !unwritten.contains(param))
        .map(|(_, field, _)| *field)
}
