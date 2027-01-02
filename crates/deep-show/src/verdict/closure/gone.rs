use std::collections::{BTreeMap, BTreeSet};

use deep_canvas::canon::sha256_hex;
use deep_canvas::closure::{listing, KIND, PACK};
use deep_canvas::document::elements_in;
use deep_canvas::document::variants::{applied, picks_at};
use deep_canvas::refs::is_sha256;
use serde_json::{json, Value};

use crate::evidence;
use crate::extended::{drawn_from, named_by_hash, named_in};
use crate::hub::Hub;

fn forms_picked(doc: &Value) -> Vec<Value> {
    let first = picks_at(doc, i64::MIN);
    let mut picked = BTreeSet::from([first.clone()]);
    for entry in elements_in(doc.get("track")) {
        let control = entry["control"].as_str().unwrap_or_default();
        let set = doc["controls"][control]["variant"].as_str();
        if let (Some(set), Some(option)) = (set, entry["value"].as_str()) {
            let mut picks = first.clone();
            picks.insert(set.to_string(), option.to_string());
            picked.insert(picks);
        }
    }
    let form = |picks: &BTreeMap<String, String>| {
        let mut form = applied(doc, picks).into_owned();
        if let Some(form) = form.as_object_mut() {
            form.remove("variants");
        }
        form
    };
    picked.iter().map(form).collect()
}

fn records_drawn(form: &Value) -> Vec<String> {
    let records = form["assets"].as_object().into_iter().flatten();
    let records = records.filter_map(|(name, record)| {
        let sha = record["sha256"].as_str().filter(|s| is_sha256(s))?;
        Some((name, sha))
    });
    let drawn = drawn_from(form, records.collect()).into_iter();
    drawn.map(|(_, sha)| sha.to_ascii_lowercase()).collect()
}

fn missing_issue(id: &str, doc: &Value, row: &Value) -> Value {
    let name = row["name"].as_str().unwrap_or_default();
    let path = match doc["assets"].get(name) {
        Some(_) => format!("assets/{name}/sha256"),
        None => name.to_string(),
    };
    json!({"check": KIND, "code": "asset_missing", "severity": "error", "doc": id, "ids": [],
           "role": row["role"], "name": name, "path": path, "sha256": row["sha256"],
           "what": format!("the revision lists this file at {path}, and the evidence store holds no whole file with its sha256"),
           "fix": "Store the same bytes again with deep_evidence."})
}

impl Hub<'_> {
    fn files_read_by(&self, doc: &Value) -> BTreeSet<String> {
        let mut out = BTreeSet::new();
        for form in forms_picked(doc) {
            let drawing = self.drawing_form(&form).0;
            let given = named_by_hash(&drawing).given.into_iter();
            out.extend(given.map(|given| given.sha256));
            for form in [&form, &drawing] {
                out.extend(named_by_hash(form).files.into_iter().map(|(_, sha)| sha));
                out.extend(records_drawn(form));
            }
        }
        out
    }

    fn files_read_to_the_last(&self, doc: &Value) -> BTreeSet<String> {
        let mut read = self.files_read_by(doc);
        let mut next: Vec<String> = read.iter().cloned().collect();
        while let Some(sha) = next.pop() {
            if self.closure_inside(&sha).files.is_empty() {
                continue;
            }
            let bytes = evidence::read(&self.scenario.evidence, &sha).unwrap_or_default();
            let file: Value = serde_json::from_slice(&bytes).unwrap_or_default();
            let inner = match file["items"].is_object() {
                true => self.files_read_by(&file),
                false => named_in(&file).files.into_iter().map(|f| f.1).collect(),
            };
            next.extend(inner.into_iter().filter(|sha| read.insert(sha.clone())));
        }
        read
    }

    fn is_kept(&self, doc: &Value, name: &str, sha: &str) -> bool {
        let root = &self.scenario.evidence;
        let last = name.rsplit(':').next().unwrap_or(name);
        let record = last.strip_prefix("assets/").unwrap_or(last);
        let record = record.strip_suffix("/sha256").unwrap_or(record);
        evidence::read(root, sha).is_some()
            || deep_logic::first_party::asset(sha).is_some()
            || crate::kinds::installed_look(record).is_some_and(|look| sha256_hex(&look) == sha)
            || crate::maps::embedded(doc, sha, root)
    }

    pub(super) fn entries_gone(
        &self,
        (id, doc): (&str, &Value),
        listed: &Value,
        evaluated_alone: bool,
    ) -> Vec<Value> {
        let text = |row: &Value, k: &str| row[k].as_str().unwrap_or_default().to_string();
        let rows = elements_in(listed.get("entries")).filter(|row| row["role"] != PACK);
        let mut gone: Vec<&Value> = rows
            .filter(|row| !self.is_kept(doc, &text(row, "name"), &text(row, "sha256")))
            .collect();
        if gone.is_empty() {
            return Vec::new();
        }
        let read = self.files_read_to_the_last(doc);
        gone.retain(|row| {
            let (name, sha) = (text(row, "name"), text(row, "sha256"));
            read.contains(&sha) || !evaluated_alone && !crate::packs::holds(&name, &sha)
        });
        let gone = gone.into_iter();
        gone.map(|row| missing_issue(id, doc, row)).collect()
    }

    pub(super) fn evaluated_entries_gone(&self, id: &str) -> Vec<Value> {
        let Some((rev, doc)) = self.current_unhashed(id) else {
            return Vec::new();
        };
        if self.scenario.evidence.as_os_str().is_empty() {
            return Vec::new();
        }
        let needed = self.closure_needs(id, doc, true);
        self.entries_gone((id, doc), &listing(id, rev, &needed), true)
    }
}
