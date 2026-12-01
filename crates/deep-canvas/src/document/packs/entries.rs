//! How a pack's registry entries read beside the pack (Registry and seal: registries): a
//! first-party pack's entries keep their bare names, as a reopened list's first entries do, in a
//! registry that takes first-party packs' entries; and an entry that is a pack kind (Pack: kinds
//! in any pack), naming one of the pack's recipes, carries that recipe for its kit and its use
//! (#222's cue verbs, `{name, class, recipe}`).

use serde_json::{json, Value};

use super::{Issue, PackId};
use crate::canon::CanonError;
use crate::registry::lists::{
    admitted_digest, schema_fault, KitResult, SealedEntry, SealedRegistry,
};

pub fn ships(id: &PackId, digest: &str) -> bool {
    let listed: Value = serde_json::from_str(include_str!("shipped.json")).unwrap_or_default();
    listed.get(id.text()).and_then(Value::as_str) == Some(digest)
}

pub(super) fn misnamed(
    (id, shipped): (&PackId, bool),
    reg: &SealedRegistry,
    entry: &str,
) -> Option<String> {
    let (own, name) = (format!("{}.", id.name), &reg.def.name);
    if entry.starts_with(&own) || bare(shipped, reg, entry) {
        return None;
    }
    Some(match reg.entry(entry) {
        Some(first) => format!(
            "`{entry}` would take the first-party entry `{entry}` of `{name}` (`{}`'s); a pack's entry is named `{own}{entry}`",
            first.module
        ),
        None => format!("a pack's entry is named `<pack>.<name>`: `{own}{entry}`, not `{entry}`"),
    })
}

pub(super) fn provided(
    path: &str,
    pack: (&PackId, bool),
    reg: &SealedRegistry,
    (list, providers): (&[Value], Option<&Value>),
) -> Vec<Issue> {
    let name = &reg.def.name;
    let refuse = |actual: Value, what: String| {
        Issue::envelope("out_of_range", path.to_string(), actual, &what)
    };
    let mut seen: Vec<&str> = Vec::new();
    let mut issues = Vec::new();
    for value in list {
        let Some(entry) = value.get("name").and_then(Value::as_str) else {
            issues.push(refuse(
                value.clone(),
                format!("an entry of `{name}` has no name"),
            ));
            continue;
        };
        let named = value.get("provider").and_then(Value::as_str);
        let fault = misnamed(pack, reg, entry)
            .or_else(|| {
                seen.contains(&entry)
                    .then(|| format!("`{name}` has two entries named `{entry}`"))
            })
            .or_else(|| {
                schema_fault(&reg.def.entry, value, "")
                    .map(|why| format!("`{entry}` doesn't meet `{name}`'s entry schema: {why}"))
            })
            .or_else(|| {
                let held = named.is_some_and(|p| providers.is_some_and(|all| all.get(p).is_some()));
                (!held).then(|| format!("`{entry}` names no provider of the pack's `providers`"))
            });
        match fault {
            Some(what) => issues.push(refuse(json!({"registry": name, "entry": entry}), what)),
            None => seen.push(entry),
        }
    }
    issues
}

fn bare(shipped: bool, reg: &SealedRegistry, entry: &str) -> bool {
    shipped
        && reg.def.fill.contains(&"first_party_pack")
        && !entry.is_empty()
        && !entry.contains('.')
        && reg.entry(entry).is_none()
}

/// `value` with the recipe its `recipe` names, and the one its planted `twin` names, as
/// `recipe_body` and `twin_body`, each as the pack wrote it.
pub(super) fn with_recipes(value: &Value, recipes: Option<&Value>) -> Value {
    let mut out = value.clone();
    for (field, body) in [("recipe", "recipe_body"), ("twin", "twin_body")] {
        let named = value.get(field).and_then(Value::as_str);
        if let Some(recipe) = named
            .and_then(|k| recipes?.get(k))
            .filter(|r| r.is_object())
        {
            out[body] = recipe.clone();
        }
    }
    out
}

pub(super) fn admitted(
    pack: &str,
    reg: &SealedRegistry,
    entry: &str,
    value: &Value,
    since: String,
    (kit, twin): (KitResult, Option<KitResult>),
) -> Result<SealedEntry, CanonError> {
    Ok(SealedEntry {
        name: entry.to_string(),
        registry: reg.def.name.clone(),
        origin: "pack",
        module: String::new(),
        pack: pack.to_string(),
        value: value.clone(),
        digest: admitted_digest(&reg.def.name, entry, value, &since)?,
        since,
        twin,
        kit,
    })
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;
    use std::fs;
    use std::path::Path;

    use super::super::{digest, manifest_of};

    #[test]
    fn the_shipped_list_holds_the_digest_of_each_pack_under_packs_that_fills_a_registry() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packs");
        let mut found = BTreeMap::new();
        for folder in fs::read_dir(&root).expect("packs/").flatten() {
            let dir = folder.path();
            let Ok(text) = fs::read_to_string(dir.join("pack.json")) else {
                continue;
            };
            let written: serde_json::Value = serde_json::from_str(&text).expect("pack.json");
            if written.get("entries").is_none() {
                continue;
            }
            let id = format!("deepbuild/{}", written["name"].as_str().expect("a name"));
            let manifest = manifest_of(&id, &|file| {
                fs::read(dir.join(file)).map_err(|e| e.to_string())
            })
            .expect("the pack's files");
            let version = written["version"].as_str().expect("a version");
            found.insert(format!("{id}@{version}"), digest(&manifest));
        }
        let listed = Path::new(env!("CARGO_MANIFEST_DIR")).join("src/document/packs/shipped.json");
        if std::env::var_os("DEEP_SHIPPED_WRITE").is_some() {
            let text = serde_json::to_string_pretty(&found).expect("a list");
            fs::write(&listed, format!("{text}\n")).expect("shipped.json");
        }
        let held: BTreeMap<String, String> =
            serde_json::from_str(&fs::read_to_string(&listed).expect("shipped.json"))
                .expect("a list");
        assert_eq!(
            held, found,
            "shipped.json is stale: run this test once with DEEP_SHIPPED_WRITE=1 after a first-party pack changes"
        );
    }
}
