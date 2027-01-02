//! #1938: the loop's extensions of two of the core's kinds (canvas primitives: Check input: loop
//! kinds), which read what the core can't: `document.validate`'s `assets`, against the evidence
//! store, and `document.budget`'s fix for a scene over its class, from the scene as evaluated
//! and the class budget's own estimate, measured again on the patched document.

use std::borrow::Cow;

use deep_canvas::document::packs::Resolved;
use deep_canvas::document::{check_packed, elements_in};
use deep_canvas::refs::is_sha256;
use deep_canvas::stored::is_name;
use serde_json::{json, Map, Value};

use crate::hub::Hub;

pub const BUDGET: &str = "document.budget";

pub(crate) fn texts<'v>(v: &'v Value, out: &mut Vec<&'v str>) {
    match v {
        Value::String(s) => out.push(s),
        Value::Object(m) => m.values().for_each(|x| texts(x, out)),
        Value::Array(a) => a.iter().for_each(|x| texts(x, out)),
        _ => {}
    }
}

type Steps<'a> = Vec<Cow<'a, str>>;

fn strings_under<'a>(
    v: &'a Value,
    wanted: &dyn Fn(&str) -> bool,
    at: &mut Steps<'a>,
    out: &mut Vec<(Steps<'a>, &'a str)>,
) {
    let mut below = |step: Cow<'a, str>, x: &'a Value| {
        at.push(step);
        strings_under(x, wanted, at, out);
        at.pop();
    };
    match v {
        Value::String(s) if wanted(s) => out.push((at.clone(), s)),
        Value::Object(m) => m.iter().for_each(|(k, x)| below(Cow::Borrowed(k), x)),
        Value::Array(a) => {
            for (k, x) in a.iter().enumerate().filter(|(_, x)| !x.is_number()) {
                below(Cow::Owned(k.to_string()), x);
            }
        }
        _ => {}
    }
}

fn names_a_state_layout<S: AsRef<str>>(steps: &[S]) -> bool {
    let layout = ["params", "carry_in", "accepts"];
    (steps.windows(3)).any(|at| at.iter().zip(layout).all(|(step, of)| step.as_ref() == of))
}

pub(crate) fn hashes_in_items(doc: &Value) -> Vec<(String, String, String)> {
    let mut out = Vec::new();
    for (id, item) in doc["items"].as_object().into_iter().flatten() {
        let mut at = vec!["items".into(), id.into(), "params".into()];
        let mut found = Vec::new();
        strings_under(&item["params"], &is_name, &mut at, &mut found);
        found.retain(|(steps, _)| !names_a_state_layout(steps));
        let named = found.into_iter();
        out.extend(named.map(|(steps, sha)| (id.clone(), steps.join("/"), sha.to_string())));
    }
    out
}

const HOLD_NO_FILES: [&str; 6] = ["audit", "brief", "checks", "data", "record", "source"];

const WORDS: [&str; 11] = [
    "caption",
    "credit",
    "description",
    "id",
    "label",
    "name",
    "notes",
    "say",
    "template",
    "text",
    "title",
];

fn is_words(doc: &Value, steps: &[&str], varied: &PictureColumns) -> bool {
    if let Some(at) = (2..steps.len()).find(|&at| steps[at] == "params") {
        let (params, field) = steps.split_at(at + 1);
        return names_a_state_layout(steps) || is_words_in_params(doc, params, field, varied);
    }
    match steps {
        ["assets", _, "license" | "made_by" | "source", ..] | ["worlds", .., "source"] => true,
        ["sounds", _, "stems", _] => false,
        ["controls", id, "default"] => doc["controls"][*id]["kind"] == "text",
        [.., "certainty", "cite", _] => true,
        [.., last] => WORDS.contains(last),
        [] => false,
    }
}

fn is_words_in_params(
    doc: &Value,
    params: &[&str],
    field: &[&str],
    varied: &PictureColumns,
) -> bool {
    let draws_pictures = |column: &str| {
        let read = value_at(doc, params).and_then(|p| p.pointer("/encode/asset/column"));
        column == "asset"
            || read.and_then(Value::as_str) == Some(column)
            || (varied.iter()).any(|(at, picked)| *at == params && *picked == column)
    };
    match field {
        ["text" | "alt" | "domain", ..] | ["raw"] | ["graph", .., "a" | "b"] => true,
        ["columns", column, "const"] => !draws_pictures(column),
        ["columns", column, "data", row] => row.parse::<usize>().is_ok() && !draws_pictures(column),
        ["stems", _] => false,
        [.., last] => WORDS.contains(last),
        [] => false,
    }
}

fn value_at<'a>(doc: &'a Value, steps: &[&str]) -> Option<&'a Value> {
    steps.iter().try_fold(doc, |v, step| match v {
        Value::Array(a) => a.get(step.parse::<usize>().ok()?),
        _ => v.get(step),
    })
}

fn set_by_a_variant<'a>(doc: &'a Value, steps: &[&'a str]) -> Option<Vec<&'a str>> {
    let ["variants", _, "options", _, "patch", _, "value", below @ ..] = steps else {
        return None;
    };
    let path = value_at(doc, &steps[..6])?.get("path")?.as_str()?;
    let set = path.split('/').filter(|step| !step.is_empty());
    Some(set.chain(below.iter().copied()).collect())
}

type PictureColumns<'a> = [(Steps<'a>, &'a str)];

fn picture_columns_in<'a>(v: &'a Value, at: &mut Steps<'a>, out: &mut Vec<(Steps<'a>, &'a str)>) {
    let mut below = |step: Cow<'a, str>, x: &'a Value| {
        at.push(step);
        picture_columns_in(x, at, out);
        at.pop();
    };
    match v {
        Value::Object(m) => m.iter().for_each(|(k, x)| below(Cow::Borrowed(k), x)),
        Value::Array(a) => {
            let all = a.iter().enumerate();
            for (k, x) in all.filter(|(_, x)| x.is_object() || x.is_array()) {
                below(Cow::Owned(k.to_string()), x);
            }
        }
        Value::String(column) => {
            if let [params @ .., encode, asset, last] = &at[..] {
                if [encode, asset, last] == ["encode", "asset", "column"] {
                    out.push((params.to_vec(), column));
                }
            }
        }
        _ => {}
    }
}

fn picture_columns_variants_pick(doc: &Value) -> Vec<(Steps<'_>, &str)> {
    let mut out = Vec::new();
    for variant in doc["variants"].as_object().into_iter().flatten() {
        let options = elements_in(variant.1.get("options"));
        for op in options.flat_map(|option| elements_in(option.get("patch"))) {
            let (Some(path), Some(value)) = (op["path"].as_str(), op.get("value")) else {
                continue;
            };
            let set = path.split('/').filter(|step| !step.is_empty());
            picture_columns_in(value, &mut set.map(Cow::Borrowed).collect(), &mut out);
        }
    }
    out
}

fn strings_that_may_name_files<'a>(
    doc: &'a Value,
    wanted: &dyn Fn(&str) -> bool,
) -> Vec<(Steps<'a>, &'a str)> {
    let mut out = Vec::new();
    for (section, v) in doc.as_object().into_iter().flatten() {
        if !HOLD_NO_FILES.contains(&section.as_str()) {
            strings_under(v, wanted, &mut vec![section.into()], &mut out);
        }
    }
    out
}

fn named_but_in_words<'a>(
    doc: &'a Value,
    wanted: &dyn Fn(&str) -> bool,
) -> Vec<(Steps<'a>, &'a str)> {
    let mut out = strings_that_may_name_files(doc, wanted);
    out.retain(|(steps, _)| {
        let steps: Vec<&str> = steps.iter().map(|step| &**step).collect();
        let is_a_records_own = matches!(steps[..], ["assets", _, "sha256"]);
        let set = set_by_a_variant(doc, &steps);
        !is_a_records_own && !is_words(doc, set.as_ref().unwrap_or(&steps), &[])
    });
    out
}

pub(crate) fn files_that_must_be_stored(doc: &Value) -> Vec<(String, String)> {
    let named = named_but_in_words(doc, &is_name).into_iter();
    named
        .map(|(steps, sha)| (steps.join("/"), sha.to_string()))
        .collect()
}

fn without<'a>(prefix: &str, spelled: &'a str) -> &'a str {
    spelled.strip_prefix(prefix).unwrap_or(spelled)
}

fn spells_a_hash(s: &str) -> bool {
    is_sha256(without("ev:", without("sha256:", s)))
}

fn file_read_at(at: &[&str], spelled: &str) -> Option<String> {
    let (hash, takes_capitals) = match at {
        [.., "quote", "source"] => (without("ev:", spelled), false),
        ["worlds", ..] | [.., "doc"] => (spelled, false),
        _ => (spelled, true),
    };
    (is_name(hash) || takes_capitals && is_sha256(hash)).then(|| hash.to_ascii_lowercase())
}

pub(crate) struct Given {
    pub(crate) kind: String,
    pub(crate) input: String,
    pub(crate) path: String,
    pub(crate) sha256: String,
    pub(crate) as_an_asset: bool,
    pub(crate) as_a_file: bool,
}

fn given_to_an_input(
    doc: &Value,
    ways: [&[&str]; 2],
    spelled: &str,
    as_a_file: bool,
) -> Option<Given> {
    let hash = Some(without("sha256:", spelled)).filter(|hash| is_sha256(hash))?;
    let (kind, input) = ways.into_iter().find_map(|at| match at {
        [item @ .., "params", input] => Some((value_at(doc, item)?["kind"].as_str()?, *input)),
        _ => None,
    })?;
    Some(Given {
        kind: kind.to_string(),
        input: input.to_string(),
        path: ways[0].join("/"),
        sha256: hash.to_ascii_lowercase(),
        as_an_asset: is_name(hash),
        as_a_file,
    })
}

#[derive(Default)]
pub(crate) struct Named {
    pub(crate) files: Vec<(String, String)>,
    pub(crate) given: Vec<Given>,
}

pub(crate) fn named_by_hash(doc: &Value) -> Named {
    let varied = picture_columns_variants_pick(doc);
    let has_packs = elements_in(doc.get("packs")).next().is_some();
    let mut out = Named::default();
    for (steps, spelled) in strings_that_may_name_files(doc, &spells_a_hash) {
        let steps: Vec<&str> = steps.iter().map(|step| &**step).collect();
        if matches!(steps[..], ["assets", _, "sha256"]) {
            continue;
        }
        let set = set_by_a_variant(doc, &steps);
        let at = set.as_ref().unwrap_or(&steps);
        let file = file_read_at(at, spelled).filter(|_| !is_words(doc, at, &varied));
        let as_a_file = file.is_some();
        let given = has_packs.then(|| given_to_an_input(doc, [&steps, at], spelled, as_a_file));
        match (given.flatten(), file) {
            (Some(given), _) => out.given.push(given),
            (None, Some(sha)) => out.files.push((steps.join("/"), sha)),
            _ => {}
        }
    }
    out
}

pub(crate) fn file_at(doc: &Value, path: &str) -> Option<String> {
    let Named { files, given } = named_by_hash(doc);
    let given = given.into_iter().filter(|given| given.as_a_file);
    let mut files = files
        .into_iter()
        .chain(given.map(|given| (given.path, given.sha256)));
    let found = files.find(|(at, _)| matches!(at.strip_prefix(path), Some("" | "/sha256")));
    found.map(|(_, sha)| sha)
}

fn files_of_a_look(look: &Value) -> Vec<(String, String)> {
    let mut named = Vec::new();
    strings_under(look, &spells_a_hash, &mut Vec::new(), &mut named);
    let files = named.into_iter().filter_map(|(steps, spelled)| {
        let steps: Vec<&str> = steps.iter().map(|step| &**step).collect();
        let hash = match steps[..] {
            ["license", ..] => return None,
            ["color_transform", "asset"] => without("sha256:", spelled),
            [.., last] if WORDS.contains(&last) => return None,
            _ => spelled,
        };
        is_name(hash).then(|| (steps.join("/"), hash.to_string()))
    });
    files.collect()
}

pub(crate) fn named_in(file: &Value) -> Named {
    if !file["items"].is_object() {
        let files = match &file["roles"] {
            Value::Object(_) => files_of_a_look(file),
            _ => Vec::new(),
        };
        return Named {
            files,
            ..Named::default()
        };
    }
    let mut named = named_by_hash(file);
    let records = file["assets"].as_object().into_iter().flatten();
    named.files.extend(records.filter_map(|(name, record)| {
        let sha = record["sha256"].as_str().filter(|s| is_sha256(s))?;
        Some((format!("assets/{name}/sha256"), sha.to_ascii_lowercase()))
    }));
    named
}

pub(crate) fn records_by_hash(doc: &Value) -> impl Iterator<Item = (&String, &str)> {
    let records = doc["assets"].as_object().into_iter().flatten();
    records.filter_map(|(name, record)| {
        let sha = record["sha256"].as_str().filter(|sha| is_name(sha))?;
        Some((name, sha))
    })
}

const NAMES_NO_RECORD: [&str; 6] = ["kind", "layer", "order", "parent", "profile", "role"];

pub(crate) fn drawn_from<'a>(
    doc: &Value,
    records: Vec<(&'a String, &'a str)>,
    packs: &Resolved<'_>,
) -> Vec<(&'a String, &'a str)> {
    let names = |s: &str, (name, sha): &(&String, &str)| {
        let rest = s.strip_prefix(name.as_str());
        s == *sha || rest.is_some_and(|rest| rest.is_empty() || rest.starts_with(['@', '#']))
    };
    let names_one = |s: &str| records.iter().any(|record| names(s, record));
    let mut named = named_but_in_words(doc, &names_one);
    named.retain(|(steps, _)| {
        let names_none = (steps.last()).is_some_and(|at| NAMES_NO_RECORD.contains(&&**at));
        !names_none && !is_given_as_words(doc, &steps.join("/"), packs)
    });
    let drawn = |record: &(&String, &str)| named.iter().any(|(_, s)| names(s, record));
    records.iter().copied().filter(drawn).collect()
}

pub(crate) fn is_given_as_words(doc: &Value, path: &str, packs: &Resolved<'_>) -> bool {
    let steps: Vec<&str> = path.split('/').collect();
    let set = set_by_a_variant(doc, &steps);
    let as_words = |steps: &[&str]| {
        let at = (2..steps.len()).find(|&at| steps[at] == "params")?;
        let kind = value_at(doc, &steps[..at])?["kind"].as_str()?;
        let (_, recipe) = packs.recipe(kind)?;
        let input = recipe.inputs.get(*steps.get(at + 1)?)?;
        Some(input.ty != "asset")
    };
    as_words(&steps)
        .or_else(|| as_words(&set?))
        .unwrap_or(false)
}

/// Every hash a document names, with the item that names it ("" for the envelope) and its path:
/// each item's by hash, and each envelope asset record's, all of them or (`all` false) only those
/// an item or the envelope's look names by the record's name, which the document draws from. A
/// logic item's `carry_in.accepts` lists state layouts, which are hashes but never assets (#189).
pub(crate) fn hashes(doc: &Value, all: bool) -> Vec<(String, String, String)> {
    let mut out = hashes_in_items(doc);
    let mut named: Vec<&str> = Vec::new();
    texts(&doc["items"], &mut named);
    texts(&doc["look"], &mut named);
    named.extend(deep_canvas_motion::looks::named(doc).into_keys());
    let used = |name: &str| {
        named.iter().any(|s| {
            s.strip_prefix(name)
                .is_some_and(|rest| rest.is_empty() || rest.starts_with(['@', '#']))
        })
    };
    for (name, a) in doc["assets"].as_object().into_iter().flatten() {
        if !all && !used(name) {
            continue;
        }
        if let Some(sha) = a["sha256"].as_str().filter(|s| is_name(s)) {
            out.push((
                String::new(),
                format!("assets/{name}/sha256"),
                sha.to_string(),
            ));
        }
    }
    out
}

/// A material map slot's path, `items/<id>/params/maps/<slot>` or `…/normal_map`, from the path
/// of a hash under it.
fn map_slot(path: &str) -> Option<String> {
    let (head, rest) = path.split_once("/params/")?;
    let mut steps = rest.split('/');
    match steps.next()? {
        "maps" => Some(format!("{head}/params/maps/{}", steps.next()?)),
        "normal_map" => Some(format!("{head}/params/normal_map")),
        _ => None,
    }
}

/// Whether an envelope asset's record names its license: an `id`, or where it came `from`.
fn licensed(asset: &Value) -> bool {
    let l = &asset["license"];
    l["id"].as_str().is_some_and(|s| !s.is_empty()) || l.get("from").is_some()
}

fn issue(code: &str, ids: Vec<String>, path: &str, what: String, fix: &str) -> Value {
    json!({"check": deep_canvas::document::CHECK, "code": code, "severity": "error", "ids": ids,
           "path": path, "what": what, "fix": fix})
}

impl Hub<'_> {
    /// `document.validate`'s `assets: {missing: 0, maps: present, licenses: present}` on `doc`:
    /// each hash it draws from that the evidence store lacks, past `missing`, or under a
    /// material's map, raises `asset_missing` naming it, its fix the map slot unset where it is
    /// one, so the surface draws by its factor (a record no item names draws nothing); and under
    /// `licenses: present`, each asset it names, records included, with no license on the record
    /// raises `license_missing`.
    pub(crate) fn asset_issues(&self, doc: &Value, assets: &Value) -> Vec<Value> {
        let allowed = assets["missing"].as_u64().unwrap_or(0) as usize;
        let maps = assets.get("maps").is_none_or(|m| m == "present");
        let licenses = assets.get("licenses").is_none_or(|l| l == "present");
        let drawn = hashes(doc, false);
        let named = hashes(doc, true);
        let mut gone: Vec<&(String, String, String)> = Vec::new();
        for h in &drawn {
            if !gone.iter().any(|g| g.2 == h.2)
                && crate::evidence::read(&self.scenario.evidence, &h.2).is_none()
            {
                gone.push(h);
            }
        }
        let mut out = Vec::new();
        for (id, path, sha) in &gone {
            let slot = map_slot(path);
            if !(gone.len() > allowed || maps && slot.is_some()) {
                continue;
            }
            let ids = if id.is_empty() {
                vec![]
            } else {
                vec![id.clone()]
            };
            let mut i = issue(
                "asset_missing",
                ids,
                path,
                format!("the asset {sha} isn't in the evidence store"),
                "Put the asset in the evidence store by its hash, or name one that is there.",
            );
            i["actual"] = json!({"sha256": sha});
            if let Some(slot) = slot {
                i["fix_ops"] = json!([{"op": "unset", "id": id, "path": slot}]);
            }
            out.push(i);
        }
        if licenses {
            let records = doc["assets"].as_object();
            let by_sha = |sha: &str| {
                records
                    .into_iter()
                    .flatten()
                    .find(|(_, a)| a["sha256"] == sha)
            };
            let mut seen: Vec<&str> = Vec::new();
            for (id, path, sha) in &named {
                if seen.contains(&sha.as_str()) {
                    continue;
                }
                seen.push(sha);
                let ok = by_sha(sha).is_some_and(|(_, a)| licensed(a));
                if ok {
                    continue;
                }
                let at = by_sha(sha).map_or(path.clone(), |(n, _)| format!("assets/{n}/license"));
                let ids = if id.is_empty() {
                    vec![]
                } else {
                    vec![id.clone()]
                };
                let mut i = issue(
                    "license_missing",
                    ids,
                    &at,
                    format!("the asset {sha} has no license on the record"),
                    "Name the asset in the document's assets with its license.",
                );
                i["actual"] = json!({"sha256": sha});
                out.push(i);
            }
        }
        out
    }

    /// `document.budget`'s fix for a scene over its class, chosen by measurement: the items it
    /// draws smallest on screen hidden, smallest first, until the class budget's own estimate of
    /// the patched document is within the class, as few as reach it, re-measured on that
    /// document, with the px of the picture they covered; where hiding can't reach it, those
    /// items removed. `None` where neither, over the items under 4 px, reaches it.
    pub(crate) fn over_class_fix(&self, doc: &Value) -> Option<(Vec<Value>, Value)> {
        let sealed = &self.startup.sealed;
        let over = |d: &Value| {
            check_packed(d, sealed, &self.packs)
                .issues
                .iter()
                .any(|i| i.code == "over_budget")
        };
        // Each item's box on screen at the start, from the scene as evaluated: where things are
        // reads no color, so marks with no paint take a stand-in role.
        let mut evaluated = doc.clone();
        for item in evaluated["items"]
            .as_object_mut()
            .into_iter()
            .flat_map(|m| m.values_mut())
        {
            let mark = item["kind"]
                .as_str()
                .is_some_and(|k| k.starts_with("mark."));
            if mark && item.get("material").is_none() && item.pointer("/params/paint").is_none() {
                item["params"]["paint"] = json!({"fill": {"role": "ink"}});
            }
        }
        let scene = self.lens_scene(&evaluated, 0)?;
        let keep: Vec<&str> = doc
            .get("camera")
            .and_then(Value::as_str)
            .and_then(|c| doc["items"][c].pointer("/params/fit/keep")?.as_array())
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .collect();
        let mut boxes: Map<String, Value> = Map::new();
        for s in scene.layers.iter().flat_map(|l| &l.solids) {
            let id = s.id.split('#').next().unwrap_or(&s.id).to_string();
            for p in s.points() {
                let Some([x, y, _]) = scene.camera.project(p) else {
                    continue;
                };
                let b = boxes.entry(id.clone()).or_insert(json!([x, y, x, y]));
                let v = |k: usize| b[k].as_f64().unwrap_or(0.0);
                *b = json!([v(0).min(x), v(1).min(y), v(2).max(x), v(3).max(y)]);
            }
        }
        let mut small: Vec<(f64, f64, String)> = boxes
            .iter()
            .filter(|(id, _)| !keep.contains(&id.as_str()))
            .filter_map(|(id, b)| {
                let v = |k: usize| b[k].as_f64().unwrap_or(0.0);
                let (w, h) = (v(2) - v(0), v(3) - v(1));
                let size = w.max(h);
                (size < 4.0).then(|| (size, (w.max(1.0)) * (h.max(1.0)), id.clone()))
            })
            .collect();
        small.sort_by(|a, b| a.0.total_cmp(&b.0).then_with(|| a.2.cmp(&b.2)));
        // Hiding an item saves what drawing it costs; its document's lowering and compiling
        // still read it, so where those are over, it takes removing it.
        let hide = |d: &mut Value, id: &str| d["items"][id]["visible"] = json!(false);
        let remove = |d: &mut Value, id: &str| {
            if let Some(items) = d["items"].as_object_mut() {
                items.remove(id);
            }
        };
        #[allow(clippy::type_complexity)]
        let fixes: [(&str, &dyn Fn(&mut Value, &str)); 2] = [("hide", &hide), ("remove", &remove)];
        for (how, apply) in fixes {
            let fixed = |k: usize| {
                let mut d = doc.clone();
                for (_, _, id) in &small[..k] {
                    apply(&mut d, id);
                }
                d
            };
            if small.is_empty() || over(&fixed(small.len())) {
                continue;
            }
            // The fewest smallest items that bring the estimate within the class.
            let (mut lo, mut hi) = (0, small.len());
            while lo < hi {
                let mid = (lo + hi) / 2;
                if over(&fixed(mid)) {
                    lo = mid + 1;
                } else {
                    hi = mid;
                }
            }
            let chosen = &small[..lo];
            let ops = chosen
                .iter()
                .map(|(_, _, id)| match how {
                    "hide" => json!({"op": "set", "id": id, "path": format!("items/{id}/visible"), "value": false}),
                    _ => json!({"op": "delete", "id": id}),
                })
                .collect();
            let px: f64 = chosen.iter().map(|(_, a, _)| a).sum();
            let frame = scene.camera.size[0] * scene.camera.size[1];
            let measured = deep_canvas::cost::estimate(&fixed(lo), sealed, &sealed.costs);
            return Some((
                ops,
                json!({"how": how, "items": lo, "largest_px": chosen.last().map(|c| c.0),
                       "picture_px": px, "picture_share": px / frame.max(1.0),
                       "cpu_ms": measured.cpu_ms, "gpu_ms": measured.gpu_ms}),
            ));
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use deep_canvas::kinds::ParamType;
    use deep_canvas::refs::Holds;

    use super::*;

    fn files_by_hash(doc: &Value) -> Vec<(String, String)> {
        named_by_hash(doc).files
    }

    fn paths(doc: &Value) -> Vec<String> {
        let found = files_by_hash(doc).into_iter();
        found.map(|(path, _)| path).collect()
    }

    #[test]
    fn a_file_named_by_hash_is_found_in_every_section_that_may_hold_one() {
        let sha = "a1".repeat(32);
        let doc = json!({
            "items": {
                "lamp": {"params": {"emission": sha}},
                "unit": {"lod": {"bands": [{"params": {"image": {"assets": [sha]}}}]}},
                "sky": {"params": {"environment": {"from": sha}}},
                "set": {"params": {"encode": {"asset": {"column": "pic"}},
                    "columns": {"pic": {"data": [sha]}, "asset": {"const": sha}, "x": {"data": {"sidecar": sha}}}}}},
            "worlds": {"yard": {"shapes": {"block": {"from": {"asset": sha}}},
                "ragdolls": {"doll": {"profile": sha}}, "breakables": {"pane": {"pieces": sha}}}},
            "assets": {"rig": {"sha256": sha, "bone_map": sha}, "voice": {"sha256": sha, "attached": [sha]}},
            "variants": {"night": {"options": [{"patch": [
                {"op": "set", "path": "items/lamp/params/emission", "value": sha},
                {"op": "set", "path": "assets/rig/sha256", "value": sha}]}]}},
            "sounds": {"score": {"stems": {"title": sha}}},
            "strips": {"voice": {"src": sha}},
        });
        let mut found = paths(&doc);
        found.sort();
        assert_eq!(
            found,
            [
                "assets/rig/bone_map",
                "assets/voice/attached/0",
                "items/lamp/params/emission",
                "items/set/params/columns/asset/const",
                "items/set/params/columns/pic/data/0",
                "items/set/params/columns/x/data/sidecar",
                "items/sky/params/environment/from",
                "items/unit/lod/bands/0/params/image/assets/0",
                "sounds/score/stems/title",
                "strips/voice/src",
                "variants/night/options/0/patch/0/value",
                "variants/night/options/0/patch/1/value",
                "worlds/yard/breakables/pane/pieces",
                "worlds/yard/ragdolls/doll/profile",
                "worlds/yard/shapes/block/from/asset",
            ]
        );
    }

    #[test]
    fn a_hash_that_is_words_or_said_of_a_record_or_judged_alone_is_no_file() {
        let sha = "a1".repeat(32);
        let doc = json!({
            "items": {
                "words": {"name": sha, "params": {"text": sha, "alt": sha, "label": sha, "caption": sha}},
                "code": {"params": {"raw": sha}},
                "scale": {"params": {"domain": [sha]}},
                "graph": {"params": {"graph": {"nodes": [{"id": sha}], "edges": [{"a": sha, "b": sha}]}}},
                "set": {"params": {"columns": {"sha256": {"data": [sha]}, "one": {"const": sha}}}},
                "piece": {"params": {"carry_in": {"accepts": [sha]}}}},
            "worlds": {"yard": {"shapes": {"block": {"from": {"item": "set"}, "source": sha}}}},
            "script": {"lines": {"l1": {"text": sha, "say": sha}}},
            "assets": {"image": {"title": sha, "sha256": sha, "made_by": {"input": sha}, "license": {"credit": sha}}},
            "variants": {"night": {"options": [{"patch": [
                {"op": "set", "path": "items/words/params/text", "value": sha}]}]}},
            "data": {"copy": [sha]},
            "title": sha,
            "checks": [{"golden": sha}],
        });
        assert_eq!(paths(&doc), Vec::<String>::new());
    }

    #[test]
    fn what_a_variant_sets_is_judged_where_it_sets_it() {
        let sha = "a1".repeat(32);
        let set = |path: &str, value: Value| json!({"op": "set", "path": path, "value": value});
        let doc = json!({"variants": {"night": {"options": [{"patch": [
            set("sounds/score/stems", json!({"title": sha})),
            set("items/score/params/stems", json!({"title": sha})),
            set("/assets/image/sha256", json!(sha)),
            set("items/code/params", json!({"raw": sha})),
            set("items/scale/params/domain", json!([sha])),
            set("assets/image/made_by", json!({"input": sha})),
            set("/assets/image/license/terms", json!(sha))]}]}}});
        assert_eq!(
            paths(&doc),
            [
                "variants/night/options/0/patch/0/value/title",
                "variants/night/options/0/patch/1/value/title",
                "variants/night/options/0/patch/2/value",
            ]
        );
    }

    #[test]
    fn a_key_someone_chose_neither_hides_a_file_nor_makes_words_one() {
        let sha = "a1".repeat(32);
        let doc = json!({
            "items": {"stems": {"name": sha}, "params": {"params": {"text": sha}}},
            "assets": {"rig/source": {"bone_map": sha}, "stems": {"title": sha}},
            "sounds": {"score": {"stems": {"a/title": sha}}}});
        let mut found = paths(&doc);
        found.sort();
        let files = ["assets/rig/source/bone_map", "sounds/score/stems/a/title"];
        assert_eq!(found, files);
    }

    #[test]
    fn a_hash_spelled_as_its_field_takes_it_is_a_file_under_its_small_letter_name() {
        let sha = "a1".repeat(32);
        let (capitals, cited) = (sha.to_ascii_uppercase(), format!("ev:{sha}"));
        let doc = json!({
            "items": {
                "shot": {"params": {"asset": capitals}},
                "unit": {"lod": {"bands": [{"params": {"image": {"assets": [capitals]}}}]}},
                "code": {"params": {"quote": {"source": cited}, "text": capitals, "asset": cited}},
                "grid": {"params": {"cells": {"[0,0]": {"doc": capitals}}}}},
            "worlds": {"yard": {"shapes": {"block": {"from": {"asset": capitals}}}}},
        });
        let expected = [
            "items/shot/params/asset",
            "items/unit/lod/bands/0/params/image/assets/0",
            "items/code/params/quote/source",
        ];
        assert_eq!(
            files_by_hash(&doc),
            expected.map(|path| (path.to_string(), sha.clone()))
        );
    }

    #[test]
    fn a_column_any_variant_makes_the_picture_column_holds_files() {
        let sha = "a1".repeat(32);
        let set = |path: &str, value: Value| json!([{"op": "set", "path": path, "value": value}]);
        let doc = json!({
            "items": {"set": {"params": {
                "encode": {"asset": {"column": "day"}},
                "columns": {"day": {"data": [sha]}, "night": {"data": [sha]},
                    "dusk": {"const": sha}, "key": {"data": [sha]}}}}},
            "variants": {"time": {"options": [
                {"patch": set("items/set/params/encode/asset/column", json!("night"))},
                {"patch": set("items/set/params/encode", json!({"asset": {"column": "dusk"}}))},
                {"patch": set("items/other/params/encode/asset/column", json!("key"))}]}},
        });
        assert_eq!(
            paths(&doc),
            [
                "items/set/params/columns/day/data/0",
                "items/set/params/columns/night/data/0",
                "items/set/params/columns/dusk/const",
            ]
        );
    }

    fn fields_declared_to_hold_an_asset() -> Vec<(String, String)> {
        let sealed = crate::tests::shipped();
        let mut out = Vec::new();
        for entry in sealed.kinds_ref().entries() {
            let version = entry.current();
            let kind = format!("{}@{}", entry.full_name(), version.major);
            for param in &version.params {
                let ParamType::Json(declared) = param.ty else {
                    continue;
                };
                if declared.contains("sha256") || declared.contains("asset") {
                    out.push((kind.clone(), param.name.to_string()));
                }
            }
            for declared in sealed.refs_of(&kind) {
                if declared.holds == Holds::Asset {
                    let field = declared.field.trim_start_matches("params/");
                    out.push((kind.clone(), field.replace('*', "any")));
                }
            }
        }
        out
    }

    #[test]
    fn every_field_a_kind_declares_to_hold_an_asset_is_read_for_files() {
        let declared = fields_declared_to_hold_an_asset();
        for (kind, field) in [("light.area@1", "emission"), ("sky@1", "environment")] {
            let named = (kind.to_string(), field.to_string());
            assert!(declared.contains(&named), "{kind} {field}: {declared:?}");
        }
        let held = json!({"held": "a1".repeat(32)});
        let unread: Vec<_> = (declared.iter())
            .filter(|(_, field)| {
                let steps = field.rsplit('/');
                let params = steps.fold(held.clone(), |v, step| json!({step: v}));
                paths(&json!({"items": {"one": {"params": params}}})).is_empty()
            })
            .collect();
        assert!(unread.is_empty(), "{unread:?}");
    }

    #[test]
    fn every_section_is_read_for_files_but_six_that_hold_none() {
        let held = json!({"one": {"two": {"held": "a1".repeat(32)}}});
        let mut unread: Vec<&str> = (deep_canvas::document::ENVELOPE_KEYS.iter())
            .filter(|section| paths(&json!({**section: held})).is_empty())
            .copied()
            .collect();
        unread.sort_unstable();
        let expected = ["audit", "brief", "checks", "data", "record", "source"];
        assert_eq!(unread, expected);
    }
}
