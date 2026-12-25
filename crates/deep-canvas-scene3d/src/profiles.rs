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

struct Field {
    path: &'static str,
    form: Form,
}

enum Form {
    Words(&'static [&'static str]),
    Axis,
    Count,
    Flag,
    Text,
    Texts,
    Options,
}

const FIELDS: &[Field] = &[
    Field {
        path: "reader",
        form: Form::Text,
    },
    Field {
        path: "up",
        form: Form::Axis,
    },
    Field {
        path: "front",
        form: Form::Axis,
    },
    Field {
        path: "units",
        form: Form::Words(&["m", "cm", "mm"]),
    },
    Field {
        path: "textures.format",
        form: Form::Words(&["png", "ktx2", "jpeg"]),
    },
    Field {
        path: "textures.color",
        form: Form::Words(&["etc1s", "uastc"]),
    },
    Field {
        path: "textures.data",
        form: Form::Words(&["etc1s", "uastc"]),
    },
    Field {
        path: "textures.max_size",
        form: Form::Count,
    },
    Field {
        path: "textures.size_rule",
        form: Form::Words(&["any", "pow2"]),
    },
    Field {
        path: "textures.orm",
        form: Form::Words(&["rgb", "mask_map", "separate"]),
    },
    Field {
        path: "textures.normal",
        form: Form::Words(&["+y", "-y"]),
    },
    Field {
        path: "geometry.compress",
        form: Form::Words(&["none", "meshopt", "draco"]),
    },
    Field {
        path: "geometry.quantize",
        form: Form::Flag,
    },
    Field {
        path: "geometry.tangents",
        form: Form::Flag,
    },
    Field {
        path: "geometry.max_influences",
        form: Form::Count,
    },
    Field {
        path: "geometry.max_triangles",
        form: Form::Count,
    },
    Field {
        path: "geometry.refuses",
        form: Form::Texts,
    },
    Field {
        path: "lods",
        form: Form::Words(&[
            "lod0_only",
            "named",
            "from_file",
            "generated_on_import",
            "as_objects",
        ]),
    },
    Field {
        path: "collision",
        form: Form::Words(&[
            "none",
            "extras",
            "prefix",
            "suffix",
            "mesh_colliders",
            "omi_physics",
        ]),
    },
    Field {
        path: "omi.radius",
        form: Form::Flag,
    },
    Field {
        path: "omi.capsule_height",
        form: Form::Words(&["full", "mid"]),
    },
    Field {
        path: "sockets",
        form: Form::Words(&["empty_nodes", "prefix"]),
    },
    Field {
        path: "clips",
        form: Form::Words(&["sampled", "legacy", "loop_suffix"]),
    },
    Field {
        path: "skin.humanoid",
        form: Form::Flag,
    },
    Field {
        path: "skin.min_bones",
        form: Form::Count,
    },
    Field {
        path: "skin.pose",
        form: Form::Words(&["rest", "bind", "t_pose"]),
    },
    Field {
        path: "sequences",
        form: Form::Words(&["morph_targets", "vertex_texture", "none"]),
    },
    Field {
        path: "sequence_cap",
        form: Form::Count,
    },
    Field {
        path: "import",
        form: Form::Options,
    },
];

const META: [&str; 6] = ["name", "format", "check", "sources", "unknowns", "import"];

fn at<'v>(row: &'v Value, path: &str) -> Option<&'v Value> {
    path.split('.').try_fold(row, |v, k| v.get(k))
}

fn stated(row: &Value) -> Vec<&'static str> {
    FIELDS
        .iter()
        .filter(|f| f.path != "import" && at(row, f.path).is_some())
        .map(|f| f.path)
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
        .map(|f| f.path.split('.').next().unwrap_or(f.path))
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
            if !FIELDS.iter().any(|f| f.path == path) {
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
    for f in FIELDS {
        if let Some(v) = at(row, f.path) {
            if !in_form(v, &f.form) {
                return Err(format!("`{}` holds {v}, outside its form", f.path));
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
    let sources: Vec<&Value> = row
        .get("sources")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .collect();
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
    let unknown: Vec<&str> = row
        .get("unknowns")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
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
    }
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
