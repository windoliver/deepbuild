use std::collections::BTreeMap;

use serde_json::Value;

use crate::document::{member, Issue};

pub const KINDS: [&str; 5] = [
    "measured",
    "documented",
    "photo_rebuilt",
    "inferred",
    "generated",
];

pub const BADGED: [&str; 2] = ["inferred", "generated"];

pub const METHODS: [&str; 3] = ["survey", "scan", "reference_chamfer"];

pub const MAX_CITES: usize = 8;

pub const MIN_COVER: f64 = 0.005;

pub fn real(doc: &Value) -> bool {
    member(doc, "depicts").and_then(Value::as_str) == Some("real")
}

pub struct Disclosure<'d> {
    pub show: &'d str,
    pub min_cover: f64,
    pub anchor: Option<&'d Value>,
}

impl Disclosure<'_> {
    pub fn line(&self) -> bool {
        self.show != "badges"
    }

    pub fn badges(&self) -> bool {
        self.show != "line"
    }
}

pub fn disclosure(doc: &Value) -> Disclosure<'_> {
    let d = member(doc, "disclosure");
    let field = |f: &str| d.and_then(|d| member(d, f));
    Disclosure {
        show: field("show").and_then(Value::as_str).unwrap_or("both"),
        min_cover: field("min_cover")
            .and_then(Value::as_f64)
            .unwrap_or(MIN_COVER),
        anchor: field("anchor"),
    }
}

pub struct Mark<'d> {
    pub kind: &'d str,
    pub mark: &'d Value,
    pub from: String,
}

fn kind_of(certainty: &Value) -> Option<&str> {
    member(certainty, "kind")
        .and_then(Value::as_str)
        .filter(|k| KINDS.contains(k))
}

fn creator<'d>(doc: &'d Value, id: &str) -> Option<(String, Option<&'d Value>)> {
    let sets = member(doc, "variants").and_then(Value::as_object)?;
    for (set, spec) in sets {
        let options = member(spec, "options").and_then(Value::as_array);
        for (i, option) in options.into_iter().flatten().enumerate() {
            let creates = member(option, "patch")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .any(|op| op["op"] == "create" && op["item"]["id"] == id);
            if creates {
                return Some((
                    format!("variants/{set}/options/{i}"),
                    member(option, "certainty"),
                ));
            }
        }
    }
    None
}

pub fn mark<'d>(doc: &'d Value, id: &str) -> Option<Mark<'d>> {
    let (items, assemblies) = (member(doc, "items"), member(doc, "assemblies"));
    let mut chain = Vec::new();
    let mut at = id.to_string();
    for _ in 0..64 {
        let (section, entry) = match items.and_then(|i| member(i, &at)) {
            Some(e) => ("items", Some(e)),
            None => ("assemblies", assemblies.and_then(|a| member(a, &at))),
        };
        chain.push(at.clone());
        let Some(entry) = entry else { break };
        if let Some(c) = member(entry, "certainty") {
            if let Some(kind) = kind_of(c) {
                return Some(Mark {
                    kind,
                    mark: c,
                    from: format!("{section}/{at}"),
                });
            }
        }
        match member(entry, "parent").and_then(Value::as_str) {
            Some(p) => at = p.to_string(),
            None => break,
        }
    }
    chain.iter().find_map(|link| {
        let (from, c) = creator(doc, link)?;
        let c = c?;
        Some(Mark {
            kind: kind_of(c)?,
            mark: c,
            from,
        })
    })
}

pub fn shown(doc: &Value, cover: &BTreeMap<String, f64>) -> Vec<&'static str> {
    let min = disclosure(doc).min_cover;
    let found: Vec<&str> = cover
        .iter()
        .filter(|(_, share)| **share >= min)
        .filter_map(|(id, _)| mark(doc, id).map(|m| m.kind))
        .collect();
    KINDS.into_iter().filter(|k| found.contains(k)).collect()
}

pub fn label(kind: &str) -> &'static str {
    match kind {
        "measured" => "Measured",
        "documented" => "Documented",
        "photo_rebuilt" => "Rebuilt from photos",
        "inferred" => "Inferred",
        _ => "Generated",
    }
}

pub fn line_text(kinds: &[&str]) -> String {
    kinds
        .iter()
        .map(|k| label(k))
        .collect::<Vec<_>>()
        .join(" · ")
}

pub(crate) fn check(doc: &Value, issues: &mut Vec<Issue>) {
    if let Some(d) = member(doc, "depicts").filter(|d| !matches!(d.as_str(), Some("real" | "none")))
    {
        issues.push(Issue::error(
            "out_of_range",
            "",
            "depicts".into(),
            d.clone(),
            "real | none",
        ));
    }
    if let Some(d) = member(doc, "disclosure") {
        check_disclosure(d, issues);
    }
    for section in ["items", "assemblies"] {
        for (id, entry) in member(doc, section)
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
        {
            if let Some(c) = member(entry, "certainty") {
                check_mark(c, id, &format!("{section}/{id}/certainty"), issues);
            }
        }
    }
    for (set, spec) in member(doc, "variants")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        let options = member(spec, "options").and_then(Value::as_array);
        for (i, o) in options.into_iter().flatten().enumerate() {
            if let Some(c) = member(o, "certainty") {
                let path = format!("variants/{set}/options/{i}/certainty");
                check_mark(c, set, &path, issues);
            }
        }
    }
}

fn check_disclosure(d: &Value, issues: &mut Vec<Issue>) {
    let mut bad = |code, field: &str, actual: &Value, what: &str| {
        issues.push(Issue::error(
            code,
            "",
            format!("disclosure/{field}"),
            actual.clone(),
            what,
        ));
    };
    let Some(fields) = d.as_object() else {
        bad("out_of_range", "", d, "not {show, min_cover, anchor}");
        return;
    };
    for (f, v) in fields {
        match f.as_str() {
            "show" if !matches!(v.as_str(), Some("line" | "badges" | "both")) => {
                bad("out_of_range", f, v, "line | badges | both");
            }
            "min_cover" if !v.as_f64().is_some_and(|c| (0.0..=1.0).contains(&c)) => {
                bad("out_of_range", f, v, "a share of the frame, 0 to 1");
            }
            "show" | "min_cover" | "anchor" => {}
            _ => bad("unknown_field", f, v, "not a field of a disclosure"),
        }
    }
}

fn check_mark(c: &Value, id: &str, path: &str, issues: &mut Vec<Issue>) {
    let mut bad = |code, field: &str, actual: &Value, what: &str| {
        let at = if field.is_empty() {
            path.to_string()
        } else {
            format!("{path}/{field}")
        };
        issues.push(Issue::error(code, id, at, actual.clone(), what));
    };
    let Some(fields) = c.as_object() else {
        bad("out_of_range", "", c, "not {kind, cite, accuracy}");
        return;
    };
    let kind = fields.get("kind").and_then(Value::as_str);
    if !kind.is_some_and(|k| KINDS.contains(&k)) {
        let k = fields.get("kind").unwrap_or(&Value::Null);
        bad(
            "out_of_range",
            "kind",
            k,
            "measured | documented | photo_rebuilt | inferred | generated",
        );
    }
    for (f, v) in fields {
        match f.as_str() {
            "kind" => {}
            "cite" => {
                let ok = v.as_array().is_some_and(|a| {
                    a.len() <= MAX_CITES
                        && a.iter().all(|s| s.as_str().is_some_and(|s| !s.is_empty()))
                });
                if !ok {
                    bad("out_of_range", f, v, "at most 8 citations, each a string");
                }
            }
            "accuracy" => {
                if !matches!(kind, Some("measured" | "photo_rebuilt")) {
                    bad(
                        "out_of_range",
                        f,
                        v,
                        "only a measured or photo_rebuilt part carries an accuracy",
                    );
                    continue;
                }
                let value = member(v, "value");
                if value.is_some_and(|m| !m.as_f64().is_some_and(|m| m.is_finite() && m >= 0.0)) {
                    bad("out_of_range", "accuracy/value", v, "metres, 0 or more");
                }
                match member(v, "method") {
                    None => bad(
                        "out_of_range",
                        "accuracy/method",
                        v,
                        "an accuracy names the method it was measured by: survey | scan | reference_chamfer",
                    ),
                    Some(m) if !m.as_str().is_some_and(|m| METHODS.contains(&m)) => bad(
                        "out_of_range",
                        "accuracy/method",
                        m,
                        "survey | scan | reference_chamfer",
                    ),
                    Some(_) => {}
                }
            }
            _ => bad("unknown_field", f, v, "not a field of a certainty mark"),
        }
    }
}

pub const UNMARKED: &str = "certainty.unmarked";
pub const GENERATED_AS_RECORD: &str = "certainty.generated_as_record";
pub const INPUTS_NOT_PHOTOS: &str = "certainty.inputs_not_photos";

fn is_sha(v: &Value) -> bool {
    v.as_str()
        .is_some_and(|s| s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()))
}

fn shas(v: &Value, out: &mut Vec<String>) {
    match v {
        Value::String(s) if is_sha(v) => out.push(s.clone()),
        Value::Array(a) => a.iter().for_each(|v| shas(v, out)),
        Value::Object(o) => o.values().for_each(|v| shas(v, out)),
        _ => {}
    }
}

pub fn generated(made_by: &Value) -> bool {
    member(made_by, "model")
        .and_then(Value::as_str)
        .is_some_and(|m| !m.is_empty())
        || member(made_by, "synthetic") == Some(&Value::Bool(true))
}

pub struct Made {
    pub asset: String,
    pub sha256: String,
    pub made_by: Value,
    pub receipt: Option<Value>,
}

impl Made {
    pub fn inputs(&self) -> Value {
        self.receipt
            .as_ref()
            .and_then(|r| member(r, "inputs"))
            .or_else(|| member(&self.made_by, "input"))
            .cloned()
            .unwrap_or(Value::Null)
    }

    pub fn prompt(&self) -> &str {
        member(&self.made_by, "prompt")
            .and_then(Value::as_str)
            .unwrap_or("")
    }
}

pub type Jobs<'j> = dyn Fn(&str) -> Option<Value> + 'j;

fn job_output<'v>(job: &'v Value, sha: &str) -> Option<&'v Value> {
    member(job, "outputs")?
        .as_object()?
        .values()
        .find(|o| member(o, "sha256").and_then(Value::as_str) == Some(sha))
}

fn made_of(doc: &Value, sha: &str, jobs: &Jobs<'_>) -> Option<Made> {
    let asset = member(doc, "assets")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .find(|(_, a)| member(a, "sha256").and_then(Value::as_str) == Some(sha));
    let job = jobs(sha);
    let from_job = job
        .as_ref()
        .and_then(|j| job_output(j, sha))
        .and_then(|o| member(o, "made_by"))
        .cloned();
    let made_by = asset
        .and_then(|(_, a)| member(a, "made_by"))
        .cloned()
        .or(from_job.clone())?;
    if !generated(&made_by) && !from_job.as_ref().is_some_and(generated) {
        return None;
    }
    Some(Made {
        asset: asset.map_or_else(|| sha.to_string(), |(name, _)| name.clone()),
        sha256: sha.to_string(),
        made_by,
        receipt: job.and_then(|j| member(&j, "receipt").cloned()),
    })
}

fn uses(doc: &Value, item: &Value, parts: &BTreeMap<String, (String, Value)>) -> Vec<String> {
    let mut named = Vec::new();
    if let Some(p) = member(item, "params") {
        shas(p, &mut named);
    }
    let mut materials: Vec<&str> = member(item, "material")
        .and_then(Value::as_str)
        .into_iter()
        .collect();
    materials.extend(
        member(item, "materials")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(Value::as_str),
    );
    for m in materials {
        let found = member(doc, "items")
            .and_then(|i| member(i, m))
            .or_else(|| parts.get(m).map(|(_, v)| v));
        if let Some(p) = found.and_then(|f| member(f, "params")) {
            shas(p, &mut named);
        }
    }
    named.dedup();
    named
}

fn from_photos(doc: &Value, made: &Made, jobs: &Jobs<'_>) -> bool {
    let inputs = made.inputs();
    let Some(fields) = inputs.as_object() else {
        return false;
    };
    let mut images = Vec::new();
    for (field, v) in fields {
        let given = !(v.is_null() || v == &Value::Array(Vec::new()) || v == "");
        match field.as_str() {
            "image" | "images" => match v {
                Value::Array(a) if a.iter().all(is_sha) => shas(v, &mut images),
                v if is_sha(v) => shas(v, &mut images),
                _ => return false,
            },
            _ if given => return false,
            _ => {}
        }
    }
    made.prompt().trim().is_empty()
        && !images.is_empty()
        && images.iter().all(|s| made_of(doc, s, jobs).is_none())
}

fn parts(doc: &Value) -> BTreeMap<String, (String, Value)> {
    let mut out: BTreeMap<String, (String, Value)> = member(doc, "items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .map(|(id, item)| (id.clone(), (format!("items/{id}"), item.clone())))
        .collect();
    for (set, spec) in member(doc, "variants")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        let options = member(spec, "options").and_then(Value::as_array);
        for (i, option) in options.into_iter().flatten().enumerate() {
            let patch = member(option, "patch").and_then(Value::as_array);
            for (k, op) in patch.into_iter().flatten().enumerate() {
                if let (Some("create"), Some(id)) = (op["op"].as_str(), op["item"]["id"].as_str()) {
                    let path = format!("variants/{set}/options/{i}/patch/{k}/item");
                    out.entry(id.to_string())
                        .or_insert((path, op["item"].clone()));
                }
            }
        }
    }
    out
}

pub fn refusals(doc: &Value, part: &dyn Fn(&str) -> bool, jobs: &Jobs<'_>) -> Vec<Issue> {
    let all = parts(doc);
    let mut issues = Vec::new();
    for (id, (path, item)) in &all {
        let kind = member(item, "kind").and_then(Value::as_str).unwrap_or("");
        if !part(kind) {
            continue;
        }
        let Some(m) = mark(doc, id) else {
            if real(doc) {
                issues.push(Issue::error(
                    UNMARKED,
                    id,
                    path.clone(),
                    serde_json::json!({"item": id, "kind": kind}),
                    "a drawn part of a document that depicts a real place carries no certainty mark, on it or on a marked ancestor",
                ));
            }
            continue;
        };
        for sha in uses(doc, item, &all) {
            let Some(made) = made_of(doc, &sha, jobs) else {
                continue;
            };
            let (code, what) = match m.kind {
                "measured" | "documented" => (
                    GENERATED_AS_RECORD,
                    "marks an asset a generation job made as a record: it may be marked only photo_rebuilt, from photographs, or generated",
                ),
                "photo_rebuilt" if !from_photos(doc, &made, jobs) => (
                    INPUTS_NOT_PHOTOS,
                    "marks as rebuilt from photos an asset whose generation job's inputs aren't photographs by hash",
                ),
                _ => continue,
            };
            let actual = serde_json::json!({
                "item": id, "kind": m.kind, "from": m.from, "asset": made.asset, "sha256": made.sha256,
                "receipt": made.receipt.as_ref().and_then(|r| member(r, "key")),
                "inputs": made.inputs(), "prompt": made.prompt(), "made_by": made.made_by,
            });
            let mut i = Issue::error(code, id, format!("{}/certainty/kind", m.from), actual, what);
            i.ids.push(made.asset.clone());
            issues.push(i);
        }
    }
    issues
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn site() -> Value {
        json!({
            "depicts": "real",
            "assemblies": {"hall": {"certainty": {"kind": "documented", "cite": ["Plan of the hall"]}}},
            "items": {
                "cliff": {"kind": "test.solid@1", "certainty": {"kind": "measured", "accuracy": {"value": 0.5, "method": "survey"}}},
                "front": {"kind": "test.solid@1", "parent": "hall"},
                "roof": {"kind": "test.solid@1", "parent": "hall", "certainty": {"kind": "inferred"}},
                "tile": {"kind": "test.solid@1", "parent": "roof"},
                "loose": {"kind": "test.solid@1"},
            },
            "variants": {"era": {"options": [
                {"name": "now", "patch": []},
                {"name": "restored", "certainty": {"kind": "inferred"},
                 "patch": [{"op": "create", "item": {"id": "spire", "kind": "test.solid@1"}}]},
            ]}},
        })
    }

    #[test]
    fn a_part_takes_its_own_mark_else_its_nearest_marked_ancestors_else_its_variant_options() {
        let doc = site();
        let kind = |id: &str| mark(&doc, id).map(|m| (m.kind, m.from));
        assert_eq!(kind("cliff"), Some(("measured", "items/cliff".into())));
        assert_eq!(
            kind("front"),
            Some(("documented", "assemblies/hall".into()))
        );
        assert_eq!(kind("tile"), Some(("inferred", "items/roof".into())));
        assert_eq!(
            kind("spire"),
            Some(("inferred", "variants/era/options/1".into()))
        );
        assert_eq!(kind("loose"), None);
    }

    #[test]
    fn the_line_lists_the_kinds_of_parts_at_or_above_min_cover_only() {
        let doc = site();
        let cover = |pairs: &[(&str, f64)]| -> BTreeMap<String, f64> {
            pairs.iter().map(|(k, v)| ((*k).to_string(), *v)).collect()
        };
        assert_eq!(shown(&doc, &cover(&[("cliff", 0.9)])), vec!["measured"]);
        assert_eq!(
            shown(&doc, &cover(&[("tile", 0.006), ("cliff", 0.5)])),
            vec!["measured", "inferred"]
        );
        assert!(shown(&doc, &cover(&[("tile", 0.004)])).is_empty());
    }

    #[test]
    fn an_accuracy_with_no_method_and_an_unknown_kind_are_refused() {
        let doc = json!({"items": {
            "statue": {"certainty": {"kind": "photo_rebuilt", "accuracy": {"value": 0.002}}},
            "wall": {"certainty": {"kind": "guessed"}},
        }});
        let mut issues = Vec::new();
        check(&doc, &mut issues);
        let paths: Vec<&str> = issues.iter().map(|i| i.path.as_str()).collect();
        assert_eq!(
            paths,
            [
                "items/statue/certainty/accuracy/method",
                "items/wall/certainty/kind"
            ]
        );
    }
}
