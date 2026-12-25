use std::collections::BTreeSet;
use std::sync::Arc;

use serde_json::{json, Value};

use super::{
    accessor_in, bad, buffer, data_uri, import_ids, listed, lobe_map, lobe_params, local, mul,
    primitive, probe, reads, topology, trs, wrap_name, Fault, Imported, ImportedMaterial, LobeMap,
    Node, Primitive, Rows, LOBES, READ,
};

pub(super) fn import_from(
    doc: &Value,
    bin: &[u8],
    sha: &str,
    roots: &Value,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
    keep_lines: bool,
) -> Result<Imported, Fault> {
    let list = |k: &str| {
        doc.get(k)
            .and_then(Value::as_array)
            .map_or(&[][..], Vec::as_slice)
    };
    let external = |uri: &str| -> Result<Vec<u8>, Fault> {
        read(&format!("{sha}/{uri}"))
            .ok_or_else(|| format!("params/sha256: {uri} isn't resolved by hash"))
    };
    let mut ext = Vec::new();
    for b in list("buffers") {
        ext.push(match b.get("uri").and_then(Value::as_str) {
            Some(uri) if !uri.starts_with("data:") => Some(external(uri)?),
            Some(uri) => data_uri(uri),
            None => None,
        });
    }
    let view_bytes = |i: usize| -> Result<Vec<u8>, Fault> {
        let v = doc
            .pointer(&format!("/bufferViews/{i}"))
            .ok_or_else(|| bad("a missing buffer view"))?;
        let data = buffer(
            doc,
            bin,
            &ext,
            v.get("buffer").and_then(Value::as_u64).unwrap_or(0) as usize,
        )?;
        let off = v.get("byteOffset").and_then(Value::as_u64).unwrap_or(0) as usize;
        let len = v.get("byteLength").and_then(Value::as_u64).unwrap_or(0) as usize;
        off.checked_add(len)
            .and_then(|end| data.get(off..end))
            .map(<[u8]>::to_vec)
            .ok_or_else(|| bad("a buffer view past its buffer"))
    };
    let mut images = Vec::new();
    for (i, im) in list("images").iter().enumerate() {
        let b = match (
            im.get("uri").and_then(Value::as_str),
            im.get("bufferView").and_then(Value::as_u64),
        ) {
            (Some(uri), _) if uri.starts_with("data:") => uri
                .split_once(";base64,")
                .and_then(|(_, d)| deep_canvas::base64::decode(d))
                .ok_or_else(|| bad(&format!("image {i}'s base64")))?,
            (Some(uri), _) => external(uri)?,
            (None, Some(v)) => view_bytes(v as usize).map_err(|f| {
                bad(&format!(
                    "image {i}'s {}",
                    f.trim_start_matches("params/sha256: a ")
                ))
            })?,
            _ => return Err(bad(&format!("image {i} without its bytes"))),
        };
        images.push((deep_canvas::canon::sha256_hex(&b), b));
    }
    let textures = list("textures");
    let samplers = list("samplers");
    let map = |info: &Value| -> Option<Value> {
        let t = textures.get(info.get("index")?.as_u64()? as usize)?;
        let basisu = t
            .pointer("/extensions/KHR_texture_basisu/source")
            .filter(|_| reads("KHR_texture_basisu"));
        let source = basisu.or_else(|| t.get("source"))?.as_u64()? as usize;
        let sha = &images.get(source)?.0;
        let tt = info.pointer("/extensions/KHR_texture_transform");
        let tex_coord = tt
            .and_then(|t| t.get("texCoord"))
            .or_else(|| info.get("texCoord"))
            .and_then(Value::as_u64)
            .unwrap_or(0);
        let pair = |k: &str, d: [f64; 2]| -> Value {
            tt.and_then(|t| t.get(k))
                .cloned()
                .unwrap_or_else(|| json!(d))
        };
        let rotation = tt
            .and_then(|t| t.get("rotation"))
            .and_then(Value::as_f64)
            .unwrap_or(0.0)
            .to_degrees();
        let sampler = t
            .get("sampler")
            .and_then(Value::as_u64)
            .and_then(|i| samplers.get(i as usize));
        let (ws, wt) = (
            wrap_name(sampler.and_then(|s| s.get("wrapS"))),
            wrap_name(sampler.and_then(|s| s.get("wrapT"))),
        );
        let magnified = sampler.and_then(|s| s.get("magFilter"));
        let nearest = magnified.and_then(Value::as_u64) == Some(9728);
        Some(json!({
            "sha256": sha,
            "uv": if tex_coord == 1 { "uv1" } else { "uv0" },
            "transform": {"offset": pair("offset", [0.0, 0.0]), "scale": pair("scale", [1.0, 1.0]), "rotation": rotation},
            "wrap": if ws == wt { json!(ws) } else { json!([ws, wt]) },
            "filter": if nearest { "nearest" } else { "linear" },
        }))
    };
    let mut materials = Vec::new();
    let mut dropped = Vec::new();
    let mut kept = Vec::new();
    for (i, m) in list("materials").iter().enumerate() {
        let pbr = m.get("pbrMetallicRoughness");
        let at = |k: &str| pbr.and_then(|p| p.get(k));
        let mut maps = serde_json::Map::new();
        for (field, key, info) in [
            ("base_color", "baseColorTexture", at("baseColorTexture")),
            (
                "metallic_roughness",
                "metallicRoughnessTexture",
                at("metallicRoughnessTexture"),
            ),
            ("emission", "emissiveTexture", m.get("emissiveTexture")),
            ("occlusion", "occlusionTexture", m.get("occlusionTexture")),
        ] {
            if let Some(v) = info.and_then(map) {
                maps.insert(field.into(), v);
                kept.push((i, key.to_string(), field));
            }
        }
        let mut p = json!({
            "base_color": at("baseColorFactor").cloned().unwrap_or(json!([1.0, 1.0, 1.0, 1.0])),
            "metallic": at("metallicFactor").and_then(Value::as_f64).unwrap_or(1.0),
            "roughness": at("roughnessFactor").and_then(Value::as_f64).unwrap_or(1.0),
            "emission": m.get("emissiveFactor").cloned().unwrap_or(json!([0.0, 0.0, 0.0])),
            "emission_strength": m.pointer("/extensions/KHR_materials_emissive_strength/emissiveStrength").and_then(Value::as_f64).unwrap_or(1.0),
            "alpha_mode": m.get("alphaMode").and_then(Value::as_str).unwrap_or("OPAQUE").to_lowercase(),
            "alpha_cutoff": m.get("alphaCutoff").and_then(Value::as_f64).unwrap_or(0.5),
            "double_sided": m.get("doubleSided").and_then(Value::as_bool).unwrap_or(false),
            "unlit": reads("KHR_materials_unlit") && m.pointer("/extensions/KHR_materials_unlit").is_some(),
            "maps": maps,
        });
        if let Some(n) = m.get("normalTexture") {
            if let Some(v) = map(n) {
                p["normal_map"] = v;
                kept.push((i, "normalTexture".to_string(), "normal_map"));
            }
            p["normal_scale"] = json!(n.get("scale").and_then(Value::as_f64).unwrap_or(1.0));
        }
        if let Some(o) = m.get("occlusionTexture") {
            p["occlusion_strength"] =
                json!(o.get("strength").and_then(Value::as_f64).unwrap_or(1.0));
        }
        lobe_params(m, &mut p);
        let mut lobes = Vec::new();
        let mut first_lobe = true;
        for (name, body) in m
            .get("extensions")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
        {
            if READ.contains(&name.as_str()) && reads(name) {
                continue;
            }
            let lobe = LOBES.contains(&name.as_str());
            if !lobe {
                dropped.push((i, name.clone()));
            }
            for (k, v) in body.as_object().into_iter().flatten() {
                if !v.get("index").is_some_and(Value::is_u64) {
                    continue;
                }
                let input = format!("{name}/{k}");
                if probe::planted("skips_clearcoat_normal") && k == "clearcoatNormalTexture" {
                    continue;
                }
                let mapped = lobe.then(|| lobe_map(name, k)).flatten();
                match mapped.zip(map(v)) {
                    Some((_, mv)) if mv["uv"] == "uv1" => dropped.push((i, input)),
                    Some(_) if first_lobe && probe::planted("drops_lobe_texture") => {
                        first_lobe = false;
                        dropped.push((i, input));
                    }
                    Some(((output, channels), mut mv)) => {
                        first_lobe = false;
                        if let Some(s) = v.get("scale").and_then(Value::as_f64) {
                            mv["scale"] = json!(s);
                        }
                        if output == "iridescence_thickness" {
                            let least = body.get("iridescenceThicknessMinimum");
                            mv["minimum"] = json!(least.and_then(Value::as_f64).unwrap_or(100.0));
                        }
                        kept.push((i, input.clone(), output));
                        lobes.push(LobeMap {
                            output,
                            input,
                            map: mv,
                            channels,
                        });
                    }
                    None => dropped.push((i, input)),
                }
            }
        }
        materials.push(ImportedMaterial {
            name: m.get("name").cloned().unwrap_or(Value::Null),
            params: p,
            lobes,
        });
    }
    let nodes_json = list("nodes");
    let ids = import_ids(doc)?;
    let mut reached = BTreeSet::new();
    let roots = listed(Some(roots), &mut reached)?;
    let identity = [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
    ];
    let mut stack: Vec<(usize, [[f64; 4]; 3], usize)> =
        roots.iter().rev().map(|r| (*r, identity, 0)).collect();
    let mut nodes = Vec::new();
    let mut lights = Vec::new();
    let mut left_out = BTreeSet::new();
    let mut dropped_targets: Vec<(String, String)> = Vec::new();
    while let Some((i, parent, depth)) = stack.pop() {
        let n = nodes_json.get(i).ok_or_else(|| bad("a missing node"))?;
        if depth > 64 {
            return Err(bad("a node tree deeper than 64"));
        }
        let world = mul(&parent, &local(n, i)?);
        if let Some(l) = n
            .pointer("/extensions/KHR_lights_punctual/light")
            .and_then(Value::as_u64)
            .and_then(|l| doc.pointer(&format!("/extensions/KHR_lights_punctual/lights/{l}")))
        {
            lights.push((world, l.clone()));
        }
        for c in listed(n.get("children"), &mut reached)?.into_iter().rev() {
            stack.push((c, world, depth + 1));
        }
        let Some(mesh_i) = n.get("mesh").and_then(Value::as_u64) else {
            continue;
        };
        let mut primitives = Vec::new();
        for (p, prim) in doc
            .pointer(&format!("/meshes/{mesh_i}/primitives"))
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .enumerate()
        {
            if let Some(input) = topology::left_out(prim)? {
                if !(keep_lines && input == "mode/lines") {
                    left_out.insert((mesh_i, p, input));
                }
                continue;
            }
            topology::read_by_import(doc, prim, &format!("{mesh_i}/{p}"))?;
            let variants = prim
                .pointer("/extensions/KHR_materials_variants/mappings")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(|m| {
                    let material = m.get("material")?.as_u64()? as usize;
                    let vs = m.get("variants")?.as_array()?;
                    Some((
                        material,
                        vs.iter()
                            .filter_map(Value::as_u64)
                            .map(|v| v as usize)
                            .collect(),
                    ))
                })
                .collect();
            for (k, name) in super::morph::dropped(prim) {
                let row = (format!("{mesh_i}/{p}"), format!("targets/{k}/{name}"));
                if !dropped_targets.contains(&row) {
                    dropped_targets.push(row);
                }
            }
            primitives.push(Primitive {
                index: p,
                mesh: Arc::new(primitive(doc, bin, &ext, prim)?),
                material: prim
                    .get("material")
                    .and_then(Value::as_u64)
                    .map(|m| m as usize),
                variants,
            });
        }
        let only = left_out.iter().find(|(mesh, ..)| *mesh == mesh_i);
        if let (true, Some((mesh, p, input))) = (primitives.is_empty(), only) {
            return Err(topology::mode_unread(&format!("{mesh}/{p}"), input));
        }
        nodes.push(Node {
            index: i,
            name: n
                .get("name")
                .and_then(Value::as_str)
                .map_or_else(|| i.to_string(), str::to_string),
            id: ids.get(i).cloned().unwrap_or_else(|| i.to_string()),
            instances: instance_rows(doc, bin, &ext, n, i, &world)?,
            world,
            primitives,
        });
    }
    let animations = probe::animations(doc, &kept);
    Ok(Imported {
        nodes,
        lights,
        materials,
        images,
        dropped,
        dropped_primitives: left_out
            .into_iter()
            .map(|(mesh, p, input)| (format!("{mesh}/{p}"), input))
            .collect(),
        dropped_targets,
        kept,
        variants: probe::variants(doc),
        animations,
    })
}

fn instance_rows(
    doc: &Value,
    bin: &[u8],
    ext: &[Option<Vec<u8>>],
    n: &Value,
    i: usize,
    world: &[[f64; 4]; 3],
) -> Result<Vec<[[f64; 4]; 3]>, Fault> {
    let Some(attrs) = n.pointer("/extensions/EXT_mesh_gpu_instancing/attributes") else {
        return Ok(Vec::new());
    };
    if probe::planted("instancing_ignored") {
        return Ok(Vec::new());
    }
    let column = |k: &str, width: usize| -> Result<Option<Rows>, Fault> {
        match attrs.get(k).and_then(Value::as_u64) {
            Some(a) => accessor_in(doc, bin, ext, a as usize, width).map(Some),
            None => Ok(None),
        }
    };
    let (t, r, s) = (
        column("TRANSLATION", 3)?,
        column("ROTATION", 4)?,
        column("SCALE", 3)?,
    );
    let counts: BTreeSet<usize> = [&t, &r, &s].into_iter().flatten().map(Rows::len).collect();
    if counts.len() > 1 {
        return Err(bad(&format!(
            "node {i}'s EXT_mesh_gpu_instancing accessors of {counts:?} rows, not one count"
        )));
    }
    let rows = counts.into_iter().next().unwrap_or(0);
    Ok((0..rows)
        .map(|k| {
            let row = trs(
                t.as_ref().map_or(&[0.0; 3][..], |c| &c[k]),
                r.as_ref().map_or(&[0.0, 0.0, 0.0, 1.0][..], |c| &c[k]),
                s.as_ref().map_or(&[1.0; 3][..], |c| &c[k]),
            );
            match probe::planted("instancing_outside_node") {
                true => row,
                false => mul(world, &row),
            }
        })
        .collect())
}
