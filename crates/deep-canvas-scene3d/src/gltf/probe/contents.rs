use std::collections::BTreeSet;

use serde_json::{json, Value};

use crate::gltf::{reads, Imported, Rows};

const KEPT_ATTRIBUTES: [&str; 8] = [
    "POSITION",
    "NORMAL",
    "TANGENT",
    "TEXCOORD_0",
    "TEXCOORD_1",
    "COLOR_0",
    "JOINTS_0",
    "WEIGHTS_0",
];

const KEPT_ON: [(&str, &[&str]); 4] = [
    ("", &["KHR_lights_punctual", "KHR_materials_variants"]),
    ("node", &["KHR_lights_punctual", "EXT_mesh_gpu_instancing"]),
    ("primitive", &["KHR_materials_variants"]),
    ("texture", &["KHR_texture_basisu"]),
];
fn segment(name: &str) -> String {
    name.replace('~', "~0").replace('/', "~1")
}

fn row(path: String, kind: &str, state: &str, why: impl Into<String>) -> Value {
    json!({"path": path, "kind": kind, "state": state, "why": why.into()})
}

fn list<'a>(doc: &'a Value, k: &str) -> &'a [Value] {
    doc.get(k)
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice)
}
fn sixteen_bit_png(bytes: &[u8]) -> bool {
    bytes.starts_with(b"\x89PNG\r\n\x1a\n") && bytes.get(24) == Some(&16)
}
struct Done<'a> {
    scene: usize,
    reached: BTreeSet<usize>,
    primitives: BTreeSet<(usize, usize)>,
    im: &'a Imported,
    rows: &'a [Rows],
}

impl Done<'_> {
    fn weighs(&self, prim: Option<&Value>, name: &str) -> bool {
        let set = name.trim_start_matches(|c: char| !c.is_ascii_digit());
        let read = |of: &str| {
            let accessor = prim?.pointer(&format!("/attributes/{of}_{set}"))?;
            self.rows.get(accessor.as_u64()? as usize)
        };
        read("JOINTS").is_some()
            && read("WEIGHTS").is_some_and(|w| w.iter().flatten().any(|x| *x != 0.0))
    }

    fn extension(
        &self,
        owner: &str,
        name: &str,
        material: Option<usize>,
    ) -> (&'static str, String) {
        let kept = match material {
            Some(m) => {
                !self
                    .im
                    .dropped
                    .iter()
                    .any(|(i, input)| *i == m && input == name)
                    && reads(name)
            }
            None => KEPT_ON
                .iter()
                .any(|(on, names)| *on == owner && names.contains(&name) && reads(name)),
        };
        match kept {
            true => ("kept", String::new()),
            false => ("dropped", format!("the import doesn't read {name}")),
        }
    }
}
pub(super) fn refused(doc: &Value, why: &str) -> Vec<Value> {
    let mut out = Vec::new();
    walk(doc, &mut |path, kind| {
        out.push(row(path, kind, "refused", why))
    });
    out
}
fn walk(doc: &Value, visit: &mut dyn FnMut(String, &str)) {
    let extensions = |v: &Value, at: &str, visit: &mut dyn FnMut(String, &str)| {
        for name in v
            .get("extensions")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
            .map(|(k, _)| k)
        {
            visit(format!("{at}/extensions/{}", segment(name)), "extension");
        }
    };
    extensions(doc, "", visit);
    for (key, kind) in [
        ("scenes", "scene"),
        ("nodes", "node"),
        ("materials", "material"),
        ("textures", "texture"),
        ("images", "image"),
        ("skins", "skin"),
        ("cameras", "camera"),
    ] {
        for (i, v) in list(doc, key).iter().enumerate() {
            let at = format!("/{key}/{i}");
            visit(at.clone(), kind);
            extensions(v, &at, visit);
        }
    }
    for (m, mesh) in list(doc, "meshes").iter().enumerate() {
        for (p, prim) in list(mesh, "primitives").iter().enumerate() {
            let at = format!("/meshes/{m}/primitives/{p}");
            visit(at.clone(), "primitive");
            extensions(prim, &at, visit);
            let attributes = prim.get("attributes").and_then(Value::as_object);
            for name in attributes.into_iter().flatten().map(|(k, _)| k) {
                visit(format!("{at}/attributes/{}", segment(name)), "attribute");
            }
        }
    }
    for (a, anim) in list(doc, "animations").iter().enumerate() {
        for (c, channel) in list(anim, "channels").iter().enumerate() {
            let at = format!("/animations/{a}/channels/{c}");
            visit(at.clone(), "channel");
            extensions(channel, &at, visit);
        }
    }
    let lights = doc.pointer("/extensions/KHR_lights_punctual/lights");
    for i in 0..lights.and_then(Value::as_array).map_or(0, Vec::len) {
        visit(
            format!("/extensions/KHR_lights_punctual/lights/{i}"),
            "light",
        );
    }
}
pub(super) fn admitted(
    doc: &Value,
    scene: usize,
    (roots, im): (&Value, &Imported),
    rows: &[Rows],
) -> Vec<Value> {
    let nodes = list(doc, "nodes");
    let mut reached = BTreeSet::new();
    let mut stack: Vec<usize> = roots
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|r| r.as_u64().map(|r| r as usize))
        .collect();
    while let Some(n) = stack.pop() {
        if n < nodes.len() && reached.insert(n) {
            let children = list(&nodes[n], "children");
            stack.extend(
                children
                    .iter()
                    .filter_map(|c| c.as_u64().map(|c| c as usize)),
            );
        }
    }
    let primitives = im
        .nodes
        .iter()
        .filter_map(|n| Some((nodes.get(n.index)?.get("mesh")?.as_u64()? as usize, n)))
        .flat_map(|(m, n)| n.primitives.iter().map(move |p| (m, p.index)))
        .collect();
    let done = Done {
        scene,
        reached,
        primitives,
        im,
        rows,
    };
    let used: BTreeSet<&str> = im
        .materials
        .iter()
        .flat_map(|m| {
            let maps = m
                .params
                .get("maps")
                .and_then(Value::as_object)
                .into_iter()
                .flatten()
                .map(|(_, v)| v);
            let normal = m.params.get("normal_map").into_iter();
            maps.chain(normal).chain(m.lobes.iter().map(|l| &l.map))
        })
        .filter_map(|v| v.get("sha256").and_then(Value::as_str))
        .collect();
    let mut out = Vec::new();
    walk(doc, &mut |path, kind| {
        let (state, why) = state_of(doc, &done, &used, &path, kind);
        out.push(row(path, kind, state, why));
    });
    out
}

fn index_after(path: &str, key: &str) -> Option<usize> {
    path.strip_prefix(&format!("/{key}/"))?
        .split('/')
        .next()?
        .parse()
        .ok()
}

fn state_of(
    doc: &Value,
    done: &Done,
    used: &BTreeSet<&str>,
    path: &str,
    kind: &str,
) -> (&'static str, String) {
    let kept = || ("kept", String::new());
    let image_sha = |i: usize| done.im.images.get(i).map(|(sha, _)| sha.as_str());
    let texture_used = |t: &Value| {
        let source = t
            .pointer("/extensions/KHR_texture_basisu/source")
            .filter(|_| reads("KHR_texture_basisu"))
            .or_else(|| t.get("source"))
            .and_then(Value::as_u64);
        source
            .and_then(|s| image_sha(s as usize))
            .is_some_and(|sha| used.contains(sha))
    };
    if kind == "extension" {
        let (owner_path, name) = path.rsplit_once("/extensions/").unwrap_or(("", path));
        let name = name.replace("~1", "/").replace("~0", "~");
        let owner = match owner_path {
            "" => "",
            p if p.starts_with("/nodes/") => "node",
            p if p.starts_with("/meshes/") => "primitive",
            p if p.starts_with("/textures/") => "texture",
            p if p.starts_with("/materials/") => "material",
            _ => "other",
        };
        return done.extension(
            owner,
            &name,
            index_after(owner_path, "materials").filter(|_| owner == "material"),
        );
    }
    match kind {
        "scene" => match index_after(path, "scenes") == Some(done.scene) {
            true => kept(),
            false => (
                "dropped",
                format!("the import reads scene {} alone", done.scene),
            ),
        },
        "node" => match index_after(path, "nodes").is_some_and(|n| done.reached.contains(&n)) {
            true => kept(),
            false => (
                "dropped",
                format!("no node of scene {} reaches it", done.scene),
            ),
        },
        "material" | "skin" | "light" => kept(),
        "camera" => (
            "dropped",
            "a camera from a file isn't imported; the document's camera@1 frames the scene".into(),
        ),
        "texture" => match doc.pointer(path).is_some_and(texture_used) {
            true => kept(),
            false => (
                "dropped",
                "no material map the import reads samples it".into(),
            ),
        },
        "image" => {
            let i = index_after(path, "images");
            let bytes = i
                .and_then(|i| done.im.images.get(i))
                .map(|(_, b)| b.as_slice())
                .unwrap_or_default();
            match i.and_then(image_sha).is_some_and(|sha| used.contains(sha)) {
                true if sixteen_bit_png(bytes) => (
                    "dropped",
                    "a PNG of 16 bits a channel, narrowed from 16 bits to 8 bits by the decoder"
                        .into(),
                ),
                true => kept(),
                false => (
                    "dropped",
                    "no material map the import reads samples it".into(),
                ),
            }
        }
        "primitive" => primitive_state(done, path),
        "attribute" => {
            let (prim, name) = path.rsplit_once("/attributes/").unwrap_or((path, ""));
            let (state, why) = primitive_state(done, prim);
            if state != "kept" {
                return ("dropped", format!("its primitive isn't imported: {why}"));
            }
            match name {
                n if KEPT_ATTRIBUTES.contains(&n) => kept(),
                n if n.starts_with("TEXCOORD_") => ("dropped", format!("{n}: the import reads the first two texture coordinate sets, TEXCOORD_0 and TEXCOORD_1")),
                n if n.starts_with("COLOR_") => ("dropped", format!("{n}: the import reads one color set, COLOR_0")),
                n if (n.starts_with("JOINTS_") || n.starts_with("WEIGHTS_"))
                    && done.weighs(doc.pointer(prim), n) =>
                {
                    kept()
                }
                n if n.starts_with("JOINTS_") || n.starts_with("WEIGHTS_") => ("dropped", format!("{n}: a second joint set whose weights are all 0; each vertex keeps the 4 influences of JOINTS_0 and WEIGHTS_0")),
                n => ("dropped", format!("{n}: the import doesn't read this attribute")),
            }
        }
        "channel" => {
            let a = index_after(path, "animations");
            let pointer = doc
                .pointer(&format!(
                    "{path}/target/extensions/KHR_animation_pointer/pointer"
                ))
                .and_then(Value::as_str);
            let dropped = a
                .and_then(|a| done.im.animations.get(a))
                .is_some_and(|an| pointer.is_some_and(|p| an.dropped.iter().any(|d| d == p)));
            match dropped {
                true => (
                    "dropped",
                    format!(
                        "the import doesn't map the pointer {}",
                        pointer.unwrap_or_default()
                    ),
                ),
                false => kept(),
            }
        }
        _ => ("dropped", "the import doesn't read it".into()),
    }
}

fn primitive_state(done: &Done, path: &str) -> (&'static str, String) {
    let m = index_after(path, "meshes");
    let p = path.rsplit('/').next().and_then(|p| p.parse().ok());
    let at = m.zip(p);
    if at.is_some_and(|mp| done.primitives.contains(&mp)) {
        return ("kept", String::new());
    }
    let left_out = at.and_then(|(m, p)| {
        done.im
            .dropped_primitives
            .iter()
            .find(|(at, _)| *at == format!("{m}/{p}"))
    });
    match left_out {
        Some((_, input)) => (
            "dropped",
            format!(
                "{input}: the import draws triangles, and a point or line primitive isn't drawn"
            ),
        ),
        None => (
            "dropped",
            format!("no node of scene {} places its mesh", done.scene),
        ),
    }
}
