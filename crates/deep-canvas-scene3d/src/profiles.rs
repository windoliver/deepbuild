use deep_canvas::document::elements_in;
use deep_canvas::registry::lists::RegistryDef;
use deep_canvas::registry::Registrar;
use serde_json::{json, Map, Value};

pub const ENGINE: &str = "profile.engine@1";
const SINCE: &str = "R6";
const ROWS: &str = include_str!("profiles.json");

const AXES: [&str; 6] = ["+X", "-X", "+Y", "-Y", "+Z", "-Z"];
const FORMATS: [&str; 10] = [
    "glb", "gltf", "fbx", "usdz", "usda", "usdc", "3mf", "stl", "obj", "ply",
];

enum Form {
    Words(&'static [&'static str]),
    Axis,
    Count,
    Flag,
    Text,
    Texts,
    Options,
}

const FIELDS: &[(&str, Form)] = &[
    ("reader", Form::Text),
    ("up", Form::Axis),
    ("front", Form::Axis),
    ("units", Form::Words(&["m", "cm", "mm"])),
    ("textures.format", Form::Words(&["png", "ktx2", "jpeg"])),
    ("textures.color", Form::Words(&["etc1s", "uastc"])),
    ("textures.data", Form::Words(&["etc1s", "uastc"])),
    ("textures.max_size", Form::Count),
    ("textures.size_rule", Form::Words(&["any", "pow2"])),
    (
        "textures.orm",
        Form::Words(&["rgb", "mask_map", "separate"]),
    ),
    ("textures.normal", Form::Words(&["+y", "-y"])),
    (
        "geometry.compress",
        Form::Words(&["none", "meshopt", "draco"]),
    ),
    ("geometry.quantize", Form::Flag),
    ("geometry.tangents", Form::Flag),
    ("geometry.max_influences", Form::Count),
    ("geometry.max_triangles", Form::Count),
    ("geometry.refuses", Form::Texts),
    (
        "lods",
        Form::Words(&[
            "lod0_only",
            "named",
            "from_file",
            "generated_on_import",
            "as_objects",
        ]),
    ),
    (
        "collision",
        Form::Words(&[
            "none",
            "extras",
            "prefix",
            "suffix",
            "mesh_colliders",
            "omi_physics",
        ]),
    ),
    ("omi.radius", Form::Flag),
    ("omi.capsule_height", Form::Words(&["full", "mid"])),
    ("sockets", Form::Words(&["empty_nodes", "prefix"])),
    ("clips", Form::Words(&["sampled", "legacy", "loop_suffix"])),
    ("skin.humanoid", Form::Flag),
    ("skin.min_bones", Form::Count),
    ("skin.pose", Form::Words(&["rest", "bind", "t_pose"])),
    (
        "sequences",
        Form::Words(&["morph_targets", "vertex_texture", "none"]),
    ),
    ("sequence_cap", Form::Count),
    ("import", Form::Options),
];

const META: [&str; 6] = ["name", "format", "check", "sources", "unknowns", "import"];

fn at<'v>(row: &'v Value, path: &str) -> Option<&'v Value> {
    path.split('.').try_fold(row, |v, k| v.get(k))
}

fn stated(row: &Value) -> Vec<&'static str> {
    FIELDS
        .iter()
        .filter(|(path, _)| *path != "import" && at(row, path).is_some())
        .map(|(path, _)| *path)
        .collect()
}

fn word_ok(v: &Value, words: &[&str]) -> bool {
    v.as_str().is_some_and(|w| words.contains(&w))
}

fn in_form(v: &Value, form: &Form) -> bool {
    match form {
        Form::Words(words) => word_ok(v, words),
        Form::Axis => word_ok(v, &AXES),
        Form::Count => v.as_u64().is_some_and(|n| n > 0),
        Form::Flag => v.is_boolean(),
        Form::Text => v.as_str().is_some_and(|t| !t.trim().is_empty()),
        Form::Texts => v
            .as_array()
            .is_some_and(|a| a.iter().all(|t| t.as_str().is_some_and(|t| !t.is_empty()))),
        Form::Options => v.as_object().is_some_and(|o| !o.is_empty()),
    }
}

fn known_keys(row: &Map<String, Value>) -> Result<(), String> {
    let tops: Vec<&str> = FIELDS
        .iter()
        .map(|(path, _)| path.split('.').next().unwrap_or(path))
        .chain(META)
        .collect();
    if let Some(k) = row.keys().find(|k| !tops.contains(&k.as_str())) {
        return Err(format!(
            "a profile row holds `{k}`, which no profile field is"
        ));
    }
    for (top, inner) in row.iter().filter(|(_, v)| v.is_object()) {
        if top == "import" || top == "check" {
            continue;
        }
        for k in inner.as_object().into_iter().flatten().map(|(k, _)| k) {
            let path = format!("{top}.{k}");
            if !FIELDS.iter().any(|(p, _)| *p == path) {
                return Err(format!(
                    "a profile row holds `{path}`, which no profile field is"
                ));
            }
        }
    }
    Ok(())
}

fn formats(row: &Value) -> Vec<&str> {
    match row.get("format") {
        Some(Value::String(f)) => vec![f.as_str()],
        Some(Value::Array(a)) => a.iter().filter_map(Value::as_str).collect(),
        _ => Vec::new(),
    }
}

pub fn form(row: &Value) -> Result<(), String> {
    let Some(fields) = row.as_object() else {
        return Err("a profile row is an object".into());
    };
    known_keys(fields)?;
    let named = formats(row);
    if named.is_empty() || named.iter().any(|f| !FORMATS.contains(f)) {
        return Err(format!(
            "`format` is one of {} or a list of them",
            FORMATS.join(", ")
        ));
    }
    for (path, form) in FIELDS {
        if let Some(v) = at(row, path) {
            if !in_form(v, form) {
                return Err(format!("`{path}` holds {v}, outside its form"));
            }
        }
    }
    let check = row.get("check").and_then(Value::as_object);
    let flag = |k: &str| check.and_then(|c| c.get(k)).and_then(Value::as_bool);
    if check
        .and_then(|c| c.get("tool"))
        .and_then(Value::as_str)
        .is_none()
        || flag("free").is_none()
        || flag("decision").is_none()
    {
        return Err("`check` is {tool, free, decision}".into());
    }
    Ok(())
}

fn calendar_date(text: &str) -> bool {
    let parts: Vec<&str> = text.split('-').collect();
    let [year, month, day] = parts.as_slice() else {
        return false;
    };
    let digits = |p: &str, len: usize| p.len() == len && p.bytes().all(|b| b.is_ascii_digit());
    let month: u32 = month.parse().unwrap_or(0);
    let day: u32 = day.parse().unwrap_or(0);
    digits(year, 4) && (1..=12).contains(&month) && (1..=31).contains(&day)
}

pub fn sourced(row: &Value) -> Result<(), String> {
    let sources: Vec<&Value> = elements_in(row.get("sources")).collect();
    let text = |s: &Value, k: &str| s.get(k).and_then(Value::as_str).map(str::to_string);
    for s in &sources {
        if text(s, "page").is_none_or(|p| p.trim().is_empty()) {
            return Err(format!(
                "the source of `{}` names no page",
                text(s, "value").unwrap_or_default()
            ));
        }
        if !text(s, "read").is_some_and(|d| calendar_date(&d)) {
            return Err(format!(
                "the source of `{}` has no date it was read, as YYYY-MM-DD",
                text(s, "value").unwrap_or_default()
            ));
        }
    }
    let covers = |path: &str| {
        sources.iter().any(|s| {
            text(s, "value").is_some_and(|v| path == v || path.starts_with(&format!("{v}.")))
        })
    };
    if let Some(path) = stated(row).into_iter().find(|p| !covers(p)) {
        return Err(format!(
            "`{path}` has no source: no entry of `sources` names it"
        ));
    }
    let unknown: Vec<&str> = elements_in(row.get("unknowns"))
        .filter_map(Value::as_str)
        .collect();
    if let Some(u) = unknown
        .iter()
        .find(|u| stated(row).iter().any(|p| u.starts_with(&format!("{p}:"))))
    {
        return Err(format!(
            "`{u}` is listed unknown, yet the row states a value for it"
        ));
    }
    Ok(())
}

pub fn decided(row: &Value) -> Result<(), String> {
    let flag = |k: &str| row.pointer(&format!("/check/{k}")).and_then(Value::as_bool);
    match (flag("free"), flag("decision")) {
        (Some(false), Some(false)) => Err(format!(
            "`{}`'s import check needs a paid seat, an account or a signed-in install, yet runs by default",
            row.get("name").and_then(Value::as_str).unwrap_or("?")
        )),
        _ => Ok(()),
    }
}

pub fn rows() -> Vec<Value> {
    serde_json::from_str::<Vec<Value>>(ROWS).unwrap_or_default()
}

pub fn row(name: &str) -> Option<Value> {
    rows()
        .into_iter()
        .find(|r| r.get("name").and_then(Value::as_str) == Some(name))
}

fn planted_rows() -> [(&'static str, Value); 3] {
    let mut malformed = row("godot").unwrap_or_default();
    malformed["format"] = json!("scene");
    let mut unsourced = row("godot").unwrap_or_default();
    if let Some(sources) = unsourced["sources"].as_array_mut() {
        sources.retain(|s| s["value"] != "collision");
    }
    let mut paid = row("unreal").unwrap_or_default();
    paid["check"]["decision"] = json!(false);
    [
        ("planted.malformed", malformed),
        ("planted.unsourced", unsourced),
        ("planted.paid_default", paid),
    ]
}

pub fn registry() -> RegistryDef {
    let schema = json!({"type": "object", "required": ["name", "format", "check", "sources"],
        "properties": {"name": {"type": "string"}, "check": {"type": "object"}, "sources": {"type": "array"}}});
    let mut def = RegistryDef::new(ENGINE, schema, &["module"], SINCE)
        .rule("form", "every field is one of an engine profile's, in its form", form)
        .rule(
            "sourced",
            "every value a row states has a source naming it, with a page and the date it was read, and no value is both stated and unknown",
            sourced,
        )
        .rule(
            "decided",
            "an import check that needs a paid seat, an account or a signed-in install runs only after a decision",
            decided,
        );
    for (name, value) in planted_rows() {
        def = def.planted(name, value);
    }
    def.resolve = "check";
    def.binds = "author";
    def
}

pub fn register(r: &mut Registrar) {
    r.registry(registry());
    for row in rows() {
        let name = row
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        r.entry(ENGINE, &name, row, SINCE);
        if let Some(text) = description(&name) {
            r.entry_described(text);
        }
    }
}

fn description(name: &str) -> Option<&'static str> {
    Some(match name {
        "gltf" => "plain glTF 2.0 as a GLB file, held to the core specification by the Khronos validator: +Y up, in m, with PNG textures",
        "godot" => "a GLB file for Godot 4.5's scene importer, which takes at most 8 bone influences a vertex: +Y up, in m, KTX2 textures and OMI physics collision",
        "blender" => "a GLB file for Blender 5.3's glTF importer, which turns it +Z up, in m, with PNG textures and LODs as objects of their own",
        "unity" => "a GLB file for glTFast on Unity 6000.0 or newer: +Y up, in m, PNG textures, no collision; its import check waits for a person's decision",
        "unreal" => "a GLB file for Unreal Engine 5.9's Interchange importer, the engine being +Z up, in cm; its import check waits for a person's decision",
        "usdz" => "a USDZ file for AR viewers: +Y up, in m, with PNG textures and sampled clips, each mesh cut to at most 100,000 triangles",
        "usd" => "USD as text (USDA) or binary (USDC), written for USD 26.11 and checked by usdchecker: +Y up, in m, with sampled clips",
        "print" => "3MF or STL files for 3D printing: +Z up, front toward -Y, in mm",
        "obj" => "a Wavefront OBJ mesh with its MTL materials: +Y up, in m, with base color, roughness and metallic in separate maps",
        "ply" => "a mesh in the PLY polygon format, written +Y up and in m, neither of which the file itself states",
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn failed(row: &Value) -> Vec<&'static str> {
        registry()
            .run_kit("row", row)
            .rules
            .iter()
            .filter(|r| !r.pass)
            .map(|r| r.rule)
            .collect()
    }

    #[test]
    fn every_shipped_row_passes_the_registrys_kit() {
        let shipped = rows();
        assert!(shipped.len() >= 10, "{} rows", shipped.len());
        for row in &shipped {
            assert_eq!(failed(row), Vec::<&str>::new(), "{}", row["name"]);
        }
    }

    #[test]
    fn each_planted_row_breaks_its_own_rule_and_no_other() {
        let broken = planted_rows().map(|(_, row)| failed(&row));
        assert_eq!(broken, [vec!["form"], vec!["sourced"], vec!["decided"]]);
    }
}
