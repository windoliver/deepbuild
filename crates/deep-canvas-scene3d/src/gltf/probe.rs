use std::collections::{BTreeMap, BTreeSet};
use std::sync::OnceLock;

use serde_json::{json, Value};

mod contents;

use super::{
    accessor_in, conformance, data_uri, import_from, index_rows, local, picture, reads, skinned,
    split, texcoords, topology, unread_required, world, Animation, Fault, Imported, Rows, LOBES,
    READ,
};

pub const IMPORTER: &str = "deep-gltf@1.0.0";

pub const PLANTED: [&str; 64] = [
    "admits_required_extension",
    "instancing_ignored",
    "instancing_outside_node",
    "pointers_ignored",
    "pointers_all_dropped",
    "matrix_row_major",
    "trusts_count",
    "duplicate_names_joined",
    "renames_segment",
    "quantized_unnormalized",
    "drops_iridescence_thickness_texture",
    "unlit_unread",
    "basisu_unread",
    "skips_clearcoat_normal",
    "variants_ignored",
    "drops_lobe_texture",
    "probe-counts-instances",
    "unkeyed_joints_identity",
    "channels_by_position",
    "bone_channel_add_replaces",
    "bone_channel_replace_adds",
    "skin_pose_ignored",
    "skin_pose_always_bind",
    "from_asset_by_position",
    "skeleton_mismatch_unchecked",
    "skeleton_mismatch_names_by_position",
    "bone_map_ignored",
    "tangent_sign_flipped",
    "pointer_light_applied",
    "reach2_keeps_previous_bend_side",
    "reach2_iterates_to_tolerance",
    "look_at_camera_reads_document_camera",
    "bones_scheduled_per_item",
    "influence_zero_drops_reads",
    "reach2_raw_cross_product",
    "constraints_sorted_by_kind",
    "prop_scales_after_rotating",
    "copy_target_in_bone_space",
    "add_ignores_only",
    "limit_before_add",
    "span_includes_end",
    "mask_bits_by_joint_index",
    "mirror_without_reflected_rotations",
    "mirror_writes_second_clip",
    "blend2_inverse_distance",
    "blend2_extrapolates",
    crate::skinning::BLEND2_OWN_PHASES,
    "morph_bounds_bind_pose",
    "morph_weights_kept_between_frames",
    "targets_count_strict",
    "untargeted_primitive_morphed",
    "unequal_targets_admitted",
    "viseme_others_held",
    "weights_second_writer",
    "visemes_ignore_influence",
    "except_mouth_ignored",
    "pose_in_joint_order",
    "pose_from_off_by_one",
    "clip_after_pose",
    "blend_toward_next_step",
    "pose_normalizes_long_quat",
    "bone_boxes_ungrown",
    "drops_app_attributes",
    "admits_posed_proxy",
];

// fixed: the one planted program a run names, set once at its start
static PLANTED_NOW: OnceLock<String> = OnceLock::new();

pub fn plant(name: &str) {
    let _ = PLANTED_NOW.set(name.to_string());
}

pub(crate) fn planted(name: &str) -> bool {
    PLANTED_NOW.get().is_some_and(|p| p == name)
}

pub struct Refusal {
    pub code: &'static str,
    pub path: String,
    pub what: String,
    pub issues: Vec<conformance::Issue>,
    pub count: Option<usize>,
}

fn refuse(code: &'static str, path: impl Into<String>, what: impl Into<String>) -> Refusal {
    Refusal {
        code,
        path: path.into(),
        what: what.into(),
        issues: Vec::new(),
        count: None,
    }
}

fn refusal_of(fault: &str) -> Refusal {
    let what = fault.strip_prefix("params/sha256: ").unwrap_or(fault);
    let after = |word: &str| -> Option<String> {
        let at = what.find(word)? + word.len();
        let tail: String = what[at..]
            .chars()
            .take_while(|c| c.is_ascii_digit() || *c == '/')
            .collect();
        let tail = tail.trim_end_matches('/');
        (!tail.is_empty() && tail.chars().next().is_some_and(|c| c.is_ascii_digit()))
            .then(|| tail.to_string())
    };
    let path = if let Some(a) = after("accessor ") {
        format!("/accessors/{a}")
    } else if let Some(p) = after("primitive ") {
        match p.split_once('/') {
            Some((m, k)) => format!("/meshes/{m}/primitives/{k}"),
            None => String::new(),
        }
    } else if let Some(i) = after("image ") {
        format!("/images/{i}")
    } else if let Some(n) = after("node ") {
        format!("/nodes/{n}")
    } else {
        String::new()
    };
    refuse(super::code(fault), path, what)
}

pub fn import_ids(doc: &Value) -> Result<Vec<String>, Fault> {
    let nodes = doc
        .get("nodes")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    let mut parent: Vec<Option<usize>> = vec![None; nodes.len()];
    for (p, n) in nodes.iter().enumerate() {
        for c in n
            .get("children")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            let c = c
                .as_u64()
                .map(|c| c as usize)
                .filter(|c| *c < nodes.len())
                .ok_or_else(|| super::bad(&format!("node {p}'s child {c}, which isn't a node")))?;
            match parent[c] {
                Some(_) => {
                    return Err(super::bad(&format!(
                        "node_two_parents: node {c} is reached twice"
                    )))
                }
                None => parent[c] = Some(p),
            }
        }
    }
    let mut kids: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
    for (c, p) in parent.iter().enumerate() {
        if let Some(p) = p {
            kids.entry(*p).or_default().push(c);
        }
    }
    let mut reached = vec![false; nodes.len()];
    let mut walk: Vec<usize> = (0..nodes.len()).filter(|i| parent[*i].is_none()).collect();
    while let Some(i) = walk.pop() {
        if !std::mem::replace(&mut reached[i], true) {
            walk.extend(kids.get(&i).into_iter().flatten());
        }
    }
    let roots: Vec<usize> = (0..nodes.len())
        .filter(|i| parent[*i].is_none() || !reached[*i])
        .collect();
    let name = |i: usize| nodes[i].get("name").and_then(Value::as_str).unwrap_or("");
    let mut ids = vec![String::new(); nodes.len()];
    let mut groups: Vec<(Option<usize>, Vec<usize>)> = vec![(None, roots)];
    let mut done = vec![false; nodes.len()];
    while let Some((above, group)) = groups.pop() {
        let mut shared: BTreeMap<&str, usize> = BTreeMap::new();
        for i in &group {
            *shared.entry(name(*i)).or_default() += 1;
        }
        let mut rank: BTreeMap<&str, usize> = BTreeMap::new();
        for i in group {
            if std::mem::replace(&mut done[i], true) {
                continue;
            }
            let key = name(i);
            let k = rank.entry(key).or_default();
            let mut segment = match (shared[key], key.is_empty()) {
                (1, false) => key.to_string(),
                (_, false) if planted("duplicate_names_joined") => key.to_string(),
                _ => format!("{key}~{k}"),
            };
            *k += 1;
            if planted("renames_segment") {
                segment.push('_');
            }
            ids[i] = match above {
                Some(p) => format!("{}/{segment}", ids[p]),
                None => segment,
            };
            if let Some(children) = kids.get(&i) {
                groups.push((Some(i), children.clone()));
            }
        }
    }
    Ok(ids)
}

pub(super) fn splats(doc: &Value) -> Option<(usize, usize)> {
    let meshes = doc.get("meshes").and_then(Value::as_array)?;
    meshes.iter().enumerate().find_map(|(m, mesh)| {
        let prims = mesh.get("primitives").and_then(Value::as_array)?;
        prims
            .iter()
            .position(|p| p.pointer("/extensions/KHR_gaussian_splatting").is_some())
            .map(|p| (m, p))
    })
}

pub(super) fn splat_what(m: usize, p: usize) -> String {
    format!("splat_kind: primitive {m}/{p} holds KHR_gaussian_splatting splats, which come in as splat@1 (#1393), never as a mesh drawn as points")
}

pub(super) fn variants(doc: &Value) -> Vec<String> {
    doc.pointer("/extensions/KHR_materials_variants/variants")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .enumerate()
        .map(|(i, v)| {
            v.get("name")
                .and_then(Value::as_str)
                .map_or_else(|| i.to_string(), str::to_string)
        })
        .collect()
}

const MATERIAL_NUMBERS: [&str; 7] = [
    "pbrMetallicRoughness/baseColorFactor",
    "pbrMetallicRoughness/metallicFactor",
    "pbrMetallicRoughness/roughnessFactor",
    "emissiveFactor",
    "alphaCutoff",
    "normalTexture/scale",
    "occlusionTexture/strength",
];

fn maps_pointer(doc: &Value, pointer: &str, kept: &[(usize, String, &str)]) -> bool {
    let parts: Vec<&str> = pointer.split('/').skip(1).collect();
    let held = |list: &str, i: &str| {
        i.parse::<usize>().ok().is_some_and(|i| {
            doc.get(list)
                .and_then(Value::as_array)
                .is_some_and(|l| i < l.len())
        })
    };
    match parts.as_slice() {
        ["nodes", n, "translation" | "rotation" | "scale" | "weights"] => held("nodes", n),
        ["meshes", m, "weights"] => held("meshes", m),
        ["materials", m, rest @ ..] if held("materials", m) => {
            let Ok(m) = m.parse::<usize>() else {
                return false;
            };
            let rest = rest.join("/");
            if MATERIAL_NUMBERS.contains(&rest.as_str()) {
                return true;
            }
            if let Some(texture) = ["offset", "scale", "rotation"]
                .iter()
                .find_map(|k| rest.strip_suffix(&format!("/extensions/KHR_texture_transform/{k}")))
            {
                let input = texture
                    .strip_prefix("extensions/")
                    .or_else(|| texture.strip_prefix("pbrMetallicRoughness/"))
                    .unwrap_or(texture);
                return kept.iter().any(|(k, i, _)| *k == m && i == input);
            }
            match rest
                .strip_prefix("extensions/")
                .and_then(|e| e.split_once('/'))
            {
                Some((e, key)) => {
                    let read = READ.contains(&e) || LOBES.contains(&e);
                    read && reads(e) && !key.contains('/') && !key.ends_with("Texture")
                }
                None => false,
            }
        }
        _ => false,
    }
}

pub(super) fn animations(doc: &Value, kept: &[(usize, String, &str)]) -> Vec<Animation> {
    doc.get("animations")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .enumerate()
        .map(|(a, anim)| {
            let channels = anim.get("channels").and_then(Value::as_array);
            let dropped = channels
                .into_iter()
                .flatten()
                .filter_map(|c| {
                    c.pointer("/target/extensions/KHR_animation_pointer/pointer")
                        .and_then(Value::as_str)
                })
                .filter(|p| match () {
                    _ if planted("pointers_ignored") => false,
                    _ if planted("pointers_all_dropped") => true,
                    _ => !maps_pointer(doc, p, kept),
                })
                .map(str::to_string)
                .collect();
            Animation {
                name: anim
                    .get("name")
                    .and_then(Value::as_str)
                    .map_or_else(|| a.to_string(), str::to_string),
                channels: channels.map_or(0, Vec::len),
                dropped,
            }
        })
        .collect()
}

fn width(kind: Option<&str>) -> Option<usize> {
    Some(match kind? {
        "SCALAR" => 1,
        "VEC2" => 2,
        "VEC3" => 3,
        "VEC4" | "MAT2" => 4,
        "MAT3" => 9,
        "MAT4" => 16,
        _ => return None,
    })
}

fn column_major(m: &[[f64; 4]; 3]) -> Value {
    json!([
        m[0][0], m[1][0], m[2][0], 0.0, m[0][1], m[1][1], m[2][1], 0.0, m[0][2], m[1][2], m[2][2],
        0.0, m[0][3], m[1][3], m[2][3], 1.0
    ])
}

pub fn probe(
    bytes: &[u8],
    sha: &str,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
    image: &dyn Fn(&[u8]) -> Result<(), String>,
) -> Value {
    match probed(bytes, sha, read, image) {
        Ok(v) => v,
        Err(r) => {
            let issues: Vec<Value> = r
                .issues
                .iter()
                .map(|(code, path)| json!({"code": code, "path": path}))
                .collect();
            let rows = split(bytes).map_or_else(
                |_| Vec::new(),
                |(doc, _)| contents::refused(&doc, &format!("the file is refused: {}", r.what)),
            );
            let mut v = json!({"sha256": sha, "importer": IMPORTER, "code": r.code, "path": r.path,
                               "what": r.what, "errors": [r.what], "issues": issues,
                               "contents": rows});
            if let Some(n) = r.count {
                v["count"] = json!(n);
            }
            v
        }
    }
}

fn curve_tangents(doc: &Value, rows: &[Rows]) -> usize {
    let count = |a: Option<&Value>| {
        a.and_then(Value::as_u64)
            .and_then(|i| rows.get(i as usize))
            .map_or(0, Rows::len)
    };
    doc.get("animations")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .flat_map(|a| {
            a.get("samplers")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
        })
        .filter(|s| s.get("interpolation").and_then(Value::as_str) == Some("CUBICSPLINE"))
        .map(|s| (count(s.get("input")), count(s.get("output"))))
        .filter(|(keys, values)| *values == 3 * *keys)
        .map(|(keys, _)| keys)
        .sum()
}

fn probed(
    bytes: &[u8],
    sha: &str,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
    image: &dyn Fn(&[u8]) -> Result<(), String>,
) -> Result<Value, Refusal> {
    let (doc, bin) = split(bytes).map_err(|f| refusal_of(&f))?;
    if let Some((m, p)) = splats(&doc) {
        return Err(refuse(
            "splat_kind",
            format!("/meshes/{m}/primitives/{p}"),
            splat_what(m, p),
        ));
    }
    let admitted = unread_required(&doc).filter(|_| planted("admits_required_extension"));
    if let Some((i, e)) = unread_required(&doc).filter(|_| admitted.is_none()) {
        return Err(refuse(
            "extension_required",
            format!("/extensionsRequired/{i}"),
            format!("the file requires {e}, which the probe doesn't read; convert it in with the convert job, whose pinned tool decodes it"),
        ));
    }
    let list = |k: &str| {
        doc.get(k)
            .and_then(Value::as_array)
            .map_or(&[][..], Vec::as_slice)
    };
    let ids = import_ids(&doc).map_err(|f| refusal_of(&f))?;
    let mut ext = Vec::new();
    for (i, b) in list("buffers").iter().enumerate() {
        ext.push(match b.get("uri").and_then(Value::as_str) {
            Some(uri) if !uri.starts_with("data:") => {
                Some(read(&format!("{sha}/{uri}")).ok_or_else(|| {
                    refuse(
                        "out_of_range",
                        format!("/buffers/{i}"),
                        format!("buffer {i}'s {uri} isn't resolved by hash"),
                    )
                })?)
            }
            Some(uri) => data_uri(uri),
            None => None,
        });
    }
    let issues = conformance::errors(&doc, bin, &ext);
    if let Some((code, path)) = issues.first().cloned() {
        let what = format!(
            "{code} at {path}{}: the file breaks glTF's rules ({} errors in all)",
            mesh_named(&doc, &path),
            issues.len()
        );
        return Err(Refusal {
            code,
            path,
            what,
            issues,
            count: None,
        });
    }
    let mut rows: Vec<Rows> = Vec::new();
    for (i, a) in list("accessors").iter().enumerate() {
        let w = width(a.get("type").and_then(Value::as_str)).ok_or_else(|| {
            refuse(
                "out_of_range",
                format!("/accessors/{i}"),
                format!("accessor {i}'s type"),
            )
        })?;
        let read = accessor_in(&doc, bin, &ext, i, w).map_err(|f| {
            let r = refusal_of(&f);
            refuse(r.code, format!("/accessors/{i}"), r.what)
        })?;
        rows.push(read);
    }
    let rows_of = |i: Option<u64>, what: &str| -> Result<&Rows, Refusal> {
        let i = i.ok_or_else(|| refusal_of(&format!("{what} names no accessor")))?;
        rows.get(i as usize).ok_or_else(|| {
            refuse(
                "out_of_range",
                format!("/accessors/{i}"),
                format!("{what} names accessor {i}, which the file doesn't hold"),
            )
        })
    };
    let mut meshes = Vec::new();
    let mut counts = Counts::default();
    let mut placing = vec![0usize; list("meshes").len()];
    for node in list("nodes") {
        let placed = node.get("mesh").and_then(Value::as_u64);
        if let Some(p) = placed.and_then(|m| placing.get_mut(m as usize)) {
            *p += 1;
        }
    }
    for (m, mesh) in list("meshes").iter().enumerate() {
        let (mut held, mut mesh_vertices) = (0, 0);
        let (mut uv_sets, mut vertex_colors) = (0usize, 0usize);
        for (p, prim) in mesh
            .get("primitives")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .enumerate()
        {
            counts.primitives += 1;
            let here = format!("/meshes/{m}/primitives/{p}");
            let at = |k: &str| {
                prim.pointer(&format!("/attributes/{k}"))
                    .and_then(Value::as_u64)
            };
            let positions = rows_of(at("POSITION"), &format!("primitive {m}/{p}'s POSITION"))
                .map_err(|r| {
                    if r.path.is_empty() {
                        refuse(r.code, here.clone(), r.what)
                    } else {
                        r
                    }
                })?;
            let n = positions.len();
            mesh_vertices += n;
            let sets = |prefix: &str| {
                prim.get("attributes")
                    .and_then(Value::as_object)
                    .map_or(0, |a| a.keys().filter(|k| k.starts_with(prefix)).count())
            };
            uv_sets = uv_sets.max(sets("TEXCOORD_"));
            vertex_colors = vertex_colors.max(sets("COLOR_"));
            for (name, a) in prim
                .get("attributes")
                .and_then(Value::as_object)
                .into_iter()
                .flatten()
                .chain(
                    prim.get("targets")
                        .and_then(Value::as_array)
                        .into_iter()
                        .flatten()
                        .filter_map(Value::as_object)
                        .flatten(),
                )
            {
                let r = rows_of(a.as_u64(), &format!("primitive {m}/{p}'s {name}"))?;
                if r.len() != n {
                    let a = a.as_u64().unwrap_or(0);
                    return Err(refuse("out_of_range", format!("/accessors/{a}"),
                        format!("accessor {a}, primitive {m}/{p}'s {name}, holds {} rows beside {n} positions", r.len())));
                }
            }
            let mode = topology::left_out(prim).map_err(|f| {
                let r = refusal_of(&f);
                refuse(r.code, here.clone(), r.what)
            })?;
            let indices: Vec<u32> = match prim.get("indices").and_then(Value::as_u64) {
                Some(i) => {
                    let read = index_rows(&doc, bin, &ext, i as usize).map_err(|f| {
                        let r = refusal_of(&f);
                        refuse(r.code, format!("/accessors/{i}"), r.what)
                    })?;
                    if !planted("trusts_count") {
                        if let Some((row, v)) =
                            read.iter().enumerate().find(|(_, v)| **v as usize >= n)
                        {
                            return Err(refuse("out_of_range", format!("/accessors/{i}"),
                                format!("accessor {i}'s index {v} at row {row} is at or past primitive {m}/{p}'s {n} vertices")));
                        }
                    }
                    read
                }
                None => (0..n as u32).collect(),
            };
            topology::read_by_import(&doc, prim, &format!("{m}/{p}")).map_err(|f| {
                let r = refusal_of(&f);
                refuse(r.code, here.clone(), r.what)
            })?;
            if mode.is_none() {
                held += topology::triangles(prim, indices).len() / 3;
            }
            counts.uv_sets = counts.uv_sets.max(texcoords(prim).len());
            counts.tangents |= at("TANGENT").is_some();
            let weights: Vec<&Rows> = prim
                .get("attributes")
                .and_then(Value::as_object)
                .into_iter()
                .flatten()
                .filter(|(name, _)| name.starts_with("WEIGHTS_"))
                .filter_map(|(_, a)| rows.get(a.as_u64()? as usize))
                .collect();
            let sets: Vec<[&Rows; 2]> = (0..)
                .map_while(|k| {
                    let set = |name: &str| rows.get(at(&format!("{name}_{k}"))? as usize);
                    Some([set("JOINTS")?, set("WEIGHTS")?])
                })
                .collect();
            for v in 0..n {
                let slots: Vec<(u32, f64)> = sets
                    .iter()
                    .flat_map(|[joints, weights]| joints[v].iter().zip(&weights[v]))
                    .filter(|(_, w)| **w != 0.0)
                    .map(|(j, w)| (*j as u32, *w))
                    .collect();
                let repeated = slots.len() - skinned::merged(&slots).len();
                let carried = weights
                    .iter()
                    .flat_map(|set| &set[v])
                    .filter(|w| **w != 0.0)
                    .count()
                    - repeated;
                counts.max_influences = counts.max_influences.max(carried);
                if carried > skinned::MAX_INFLUENCES {
                    if let Some(set) = past_first_set(prim, &rows, v) {
                        return Err(Refusal {
                            code: "skin_influences",
                            path: format!("{here}/attributes/{set}"),
                            what: format!("{set} gives vertex {v} of primitive {m}/{p} {carried} influences, past the {} a skinned vertex may carry", skinned::MAX_INFLUENCES),
                            issues: Vec::new(),
                            count: Some(carried),
                        });
                    }
                }
            }
        }
        let times = match planted("probe-counts-instances") {
            true => placing[m],
            false => 1,
        };
        counts.triangles += held * times;
        counts.vertices += mesh_vertices * times;
        let name = mesh
            .get("name")
            .and_then(Value::as_str)
            .map_or_else(|| m.to_string(), str::to_string);
        meshes.push(json!({"name": name, "triangles": held, "uv_sets": uv_sets, "vertex_colors": vertex_colors}));
    }
    let scene = doc.get("scene").and_then(Value::as_u64).unwrap_or(0);
    let roots = match doc.pointer(&format!("/scenes/{scene}/nodes")) {
        Some(r) if r.is_array() => r.clone(),
        _ => {
            let children: BTreeSet<u64> = list("nodes")
                .iter()
                .flat_map(|n| {
                    n.get("children")
                        .and_then(Value::as_array)
                        .into_iter()
                        .flatten()
                })
                .filter_map(Value::as_u64)
                .collect();
            json!((0..list("nodes").len() as u64)
                .filter(|i| !children.contains(i))
                .collect::<Vec<_>>())
        }
    };
    let im = import_from(&doc, bin, sha, &roots, read, false).map_err(|f| {
        let r = refusal_of(&f);
        match r.path.starts_with("/images/") {
            true => refuse("unreadable_image", r.path, r.what),
            false => r,
        }
    })?;
    for (i, (_, b)) in im.images.iter().enumerate() {
        image(b).map_err(|why| {
            refuse(
                "unreadable_image",
                format!("/images/{i}"),
                format!("image {i}: {why}"),
            )
        })?;
    }
    let skeleton = skinned::skeleton_from(&doc, bin, &ext).map_err(|r| Refusal {
        code: r.code,
        path: r.path,
        what: r.what,
        issues: Vec::new(),
        count: r.count,
    })?;
    let mut report = report(&doc, sha, &ids, &im, meshes, counts);
    skeleton_report(&skeleton, &mut report);
    report["probe"]["mesh"]["targets"] = json!(super::morph::probed(&doc));
    report["probe"]["mesh"]["attributes"] = json!(own_attribute_rows(&doc));
    let warned: Vec<Value> = (conformance::warnings(&doc).into_iter())
        .map(|(code, path)| {
            let what = format!(
                "{code} at {path}{}: a primitive with no targets beside primitives with targets, which glTF's text allows since its September 2026 revision; the mesh imports",
                mesh_named(&doc, &path)
            );
            json!({"code": code, "path": path, "what": what})
        })
        .collect();
    if !warned.is_empty() {
        report["warnings"] = json!(warned);
    }
    report["contents"] = json!(contents::admitted(
        &doc,
        scene as usize,
        (&roots, &im),
        &rows
    ));
    report["curve_tangents"] = json!(curve_tangents(&doc, &rows));
    if let (Some((_, e)), Some(dropped)) = (admitted, report["dropped"].as_array_mut()) {
        dropped.push(json!({"input": e}));
    }
    Ok(report)
}

fn past_first_set(prim: &Value, rows: &[Rows], v: usize) -> Option<String> {
    let attributes = prim.get("attributes").and_then(Value::as_object)?;
    attributes
        .iter()
        .filter(|(name, _)| name.starts_with("WEIGHTS_") && name.as_str() != "WEIGHTS_0")
        .find(|(_, a)| {
            a.as_u64()
                .and_then(|a| rows.get(a as usize)?.get(v))
                .is_some_and(|w| w.iter().any(|x| *x != 0.0))
        })
        .map(|(name, _)| name.clone())
}

#[derive(Default)]
struct Counts {
    triangles: usize,
    vertices: usize,
    primitives: usize,
    uv_sets: usize,
    tangents: bool,
    max_influences: usize,
}

fn texture_role(field: &str) -> &str {
    match field {
        "emission" => "emissive",
        "normal_map" => "normal",
        other => other,
    }
}

fn textures(im: &Imported) -> Vec<Value> {
    let mut seen = BTreeSet::new();
    im.materials
        .iter()
        .flat_map(|m| {
            let maps = m.params["maps"].as_object().into_iter().flatten();
            let normal = m.params.get("normal_map").map(|v| ("normal_map", v));
            let lobes = m.lobes.iter().map(|l| (l.output, &l.map));
            maps.map(|(field, v)| (field.as_str(), v))
                .chain(normal)
                .chain(lobes)
        })
        .filter(|&(field, map)| seen.insert((texture_role(field), map["sha256"].as_str())))
        .map(|(field, map)| {
            let read = map["sha256"]
                .as_str()
                .and_then(|sha| im.images.iter().find(|(s, _)| s == sha))
                .and_then(|(_, bytes)| picture::format_and_size(bytes));
            json!({"role": texture_role(field), "size": read.map(|r| r.1), "format": read.map(|r| r.0)})
        })
        .collect()
}

fn report(
    doc: &Value,
    sha: &str,
    ids: &[String],
    im: &Imported,
    meshes: Vec<Value>,
    counts: Counts,
) -> Value {
    let count = |k: &str| doc.get(k).and_then(Value::as_array).map_or(0, Vec::len);
    let nodes: Vec<Value> = doc
        .get("nodes")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .enumerate()
        .map(|(i, n)| {
            let w = world(doc, i).map_or(Value::Null, |w| column_major(&w));
            json!({"id": ids.get(i), "node": i, "name": n.get("name").and_then(Value::as_str),
                   "world": w, "mesh": n.get("mesh").and_then(Value::as_u64)})
        })
        .collect();
    let (mut lo, mut hi) = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]);
    for node in &im.nodes {
        let worlds = match node.instances.is_empty() {
            true => std::slice::from_ref(&node.world),
            false => node.instances.as_slice(),
        };
        for w in worlds {
            for p in node.primitives.iter().flat_map(|p| &p.mesh.positions) {
                for (r, row) in w.iter().enumerate() {
                    let v = row[0] * p[0] + row[1] * p[1] + row[2] * p[2] + row[3];
                    lo[r] = lo[r].min(v);
                    hi[r] = hi[r].max(v);
                }
            }
        }
    }
    let bounds = match lo[0].is_finite() {
        true => json!([lo, hi]),
        false => Value::Null,
    };
    let instances: Vec<Value> = im
        .nodes
        .iter()
        .filter(|n| !n.instances.is_empty())
        .map(|n| {
            json!({"node": n.id, "rows": n.instances.len(),
                        "world": n.instances.iter().map(column_major).collect::<Vec<_>>()})
        })
        .collect();
    let animations: Vec<Value> = im
        .animations
        .iter()
        .map(|a| json!({"name": a.name, "channels": a.channels, "dropped": a.dropped}))
        .collect();
    let joints: usize = doc
        .get("skins")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|s| s.get("joints").and_then(Value::as_array))
        .map(Vec::len)
        .sum();
    let dropped: Vec<Value> = im
        .dropped
        .iter()
        .map(|(m, input)| json!({"material": m, "input": input}))
        .chain(
            im.dropped_primitives
                .iter()
                .map(|(p, input)| json!({"primitive": p, "input": input})),
        )
        .chain(
            (im.dropped_targets.iter()).map(|(p, input)| json!({"primitive": p, "input": input})),
        )
        .collect();
    let kept: Vec<Value> = im
        .kept
        .iter()
        .map(|(m, input, field)| json!({"material": m, "input": input, "field": field}))
        .collect();
    json!({
        "sha256": sha,
        "importer": IMPORTER,
        "meshes": meshes,
        "materials": count("materials"),
        "skins": count("skins"),
        "animations": count("animations"),
        "errors": [],
        "kept": kept,
        "dropped": dropped,
        "probe": {"mesh": {
            "nodes": count("nodes"),
            "meshes": count("meshes"),
            "primitives": counts.primitives,
            "triangles": counts.triangles,
            "vertices": counts.vertices,
            "bounds": bounds,
            "uv_sets": counts.uv_sets,
            "tangents": counts.tangents,
            "materials": count("materials"),
            "textures": textures(im),
            "skins": count("skins"),
            "joints": joints,
            "max_influences": counts.max_influences,
            "extensions_used": doc.get("extensionsUsed").cloned().unwrap_or(json!([])),
            "ids": nodes,
            "instances": instances,
            "animations": animations,
            "variants": im.variants,
            "generator": doc.pointer("/asset/generator").and_then(Value::as_str),
        }},
    })
}

fn mesh_named(doc: &Value, path: &str) -> String {
    let Some(m) = path
        .strip_prefix("/meshes/")
        .and_then(|r| r.split('/').next())
        .and_then(|m| m.parse::<usize>().ok())
    else {
        return String::new();
    };
    match doc
        .pointer(&format!("/meshes/{m}/name"))
        .and_then(Value::as_str)
    {
        Some(name) => format!(" (mesh {m}, {name})"),
        None => format!(" (mesh {m})"),
    }
}

fn skeleton_report(sk: &skinned::Skeleton, report: &mut Value) {
    let bones: Vec<Value> = sk
        .bones
        .iter()
        .map(|b| json!({"id": b.id, "node": b.node, "name": b.name, "joint": b.joint}))
        .collect();
    let mut boxes: BTreeMap<usize, ([f64; 3], [f64; 3])> = BTreeMap::new();
    for b in sk.boxes.iter().filter(|b| !sk.skins[b.skin].rigid) {
        let e = boxes.entry(b.node).or_insert((b.min, b.max));
        for a in 0..3 {
            e.0[a] = e.0[a].min(b.min[a]);
            e.1[a] = e.1[a].max(b.max[a]);
        }
    }
    let bone_boxes: Vec<Value> = boxes
        .iter()
        .map(|(n, (lo, hi))| json!({"bone": sk.bones[*n].id, "min": lo, "max": hi}))
        .collect();
    let mesh = &mut report["probe"]["mesh"];
    mesh["bones"] = json!(bones);
    mesh["bone_boxes"] = json!(bone_boxes);
    for (a, clip) in mesh["animations"]
        .as_array_mut()
        .into_iter()
        .flatten()
        .zip(&sk.clips)
    {
        a["span"] = json!(clip.span());
    }
}

pub struct Held {
    pub id: String,
    pub name: Option<String>,
    pub parent: Option<usize>,
    pub local: [[f64; 4]; 3],
    pub clip: String,
}

pub fn held(
    bytes: &[u8],
    sha: &str,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<Vec<Held>, Fault> {
    let (doc, bin) = split(bytes)?;
    let ids = import_ids(&doc)?;
    let list = |k: &str| {
        doc.get(k)
            .and_then(Value::as_array)
            .map_or(&[][..], Vec::as_slice)
    };
    let ext: Vec<Option<Vec<u8>>> = list("buffers")
        .iter()
        .map(|b| match b.get("uri").and_then(Value::as_str) {
            Some(uri) if !uri.starts_with("data:") => read(&format!("{sha}/{uri}")),
            Some(uri) => data_uri(uri),
            None => None,
        })
        .collect();
    let mut clips = vec![String::new(); ids.len()];
    for (a, anim) in list("animations").iter().enumerate() {
        let channels = anim.get("channels").and_then(Value::as_array);
        for c in channels.into_iter().flatten() {
            let pointer = c.pointer("/target/extensions/KHR_animation_pointer/pointer");
            let target = match (c.pointer("/target/node").and_then(Value::as_u64), pointer) {
                (Some(n), _) => Some((n as usize, c.pointer("/target/path").cloned())),
                (None, Some(p)) => p.as_str().and_then(|p| {
                    let (n, rest) = p.strip_prefix("/nodes/")?.split_once('/')?;
                    Some((n.parse().ok()?, Some(json!(rest))))
                }),
                _ => None,
            };
            let Some((node, path)) = target else { continue };
            let sampler = c.get("sampler").and_then(Value::as_u64);
            let s = sampler.and_then(|s| anim.pointer(&format!("/samplers/{s}")));
            let rows = |k: &str| -> Result<Rows, Fault> {
                let Some(i) = s.and_then(|s| s.get(k)?.as_u64()) else {
                    return Ok(Rows::default());
                };
                let kind = doc
                    .pointer(&format!("/accessors/{i}/type"))
                    .and_then(Value::as_str);
                accessor_in(&doc, bin, &ext, i as usize, width(kind).unwrap_or(1))
            };
            let interpolation = s.and_then(|s| s.get("interpolation"));
            let line = format!(
                "{a}:{path:?}:{interpolation:?}:{:?}:{:?};",
                rows("input")?,
                rows("output")?
            );
            if let Some(clip) = clips.get_mut(node) {
                clip.push_str(&line);
            }
        }
    }
    let nodes = list("nodes");
    let mut parent = vec![None; nodes.len()];
    for (p, n) in nodes.iter().enumerate() {
        let children = n.get("children").and_then(Value::as_array);
        for c in children.into_iter().flatten() {
            if let Some(slot) = c.as_u64().and_then(|c| parent.get_mut(c as usize)) {
                *slot = Some(p);
            }
        }
    }
    nodes
        .iter()
        .enumerate()
        .map(|(i, n)| {
            Ok(Held {
                id: ids[i].clone(),
                name: n.get("name").and_then(Value::as_str).map(str::to_string),
                parent: parent[i],
                local: local(n, i)?,
                clip: std::mem::take(&mut clips[i]),
            })
        })
        .collect()
}

fn own_attribute_rows(doc: &Value) -> Vec<Value> {
    let mut out: Vec<Value> = Vec::new();
    let meshes = doc.get("meshes").and_then(Value::as_array);
    for (m, mesh) in meshes.into_iter().flatten().enumerate() {
        let prims = mesh.get("primitives").and_then(Value::as_array);
        for prim in prims.into_iter().flatten() {
            for (name, lanes, _) in super::own_attributes(doc, prim) {
                let ty = ["f32", "vec2", "vec3", "vec4"][lanes - 1];
                let row = json!({"mesh": m, "name": name, "type": ty});
                if !out.contains(&row) {
                    out.push(row);
                }
            }
        }
    }
    out
}
