use std::collections::{BTreeMap, BTreeSet};

use deep_canvas::canon::sha256_hex;
use deep_canvas::closure::{listing, KIND, PACK};
use deep_canvas::document::packs::resolve;
use deep_canvas::document::variants::{applied, class_of, picks_at};
use deep_canvas::document::{elements_in, entries_in};
use deep_canvas::refs::is_sha256;
use deep_canvas_media::doc::{strip_asset, time};
use serde_json::{json, Value};

use crate::evidence;
use crate::extended::{drawn_from, named_by_hash, named_in};
use crate::hub::Hub;

fn forms_picked(doc: &Value, track: &[Value]) -> Vec<Value> {
    let first = picks_at(doc, i64::MIN);
    let mut picked = BTreeSet::from([first.clone()]);
    for entry in track {
        let control = &doc["controls"][entry["control"].as_str().unwrap_or_default()];
        if class_of(control) != "document" {
            continue;
        }
        if let (Some(set), Some(option)) = (control["variant"].as_str(), entry["value"].as_str()) {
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

fn records_with_files(form: &Value) -> Vec<(&String, &str)> {
    let records = form["assets"].as_object().into_iter().flatten();
    let records = records.filter_map(|(name, record)| {
        let sha = record["sha256"].as_str().filter(|s| is_sha256(s))?;
        Some((name, sha))
    });
    records.collect()
}

fn without_undrawn_records(mut form: Value) -> Value {
    loop {
        let all: BTreeSet<String> = records_with_files(&form)
            .into_iter()
            .map(|(name, _)| name.clone())
            .collect();
        let drawn: BTreeSet<String> = drawn_from(&form, records_with_files(&form))
            .into_iter()
            .map(|(name, _)| name.clone())
            .collect();
        if drawn == all {
            return form;
        }
        if let Some(records) = form.get_mut("assets").and_then(Value::as_object_mut) {
            records.retain(|name, _| drawn.contains(name) || !all.contains(name));
        }
    }
}

fn missing_issue(id: &str, doc: &Value, row: &Value) -> Value {
    let name = row["name"].as_str().unwrap_or_default();
    let path = match doc["assets"].get(name) {
        Some(_) => format!("assets/{name}/sha256"),
        None => name.to_string(),
    };
    let mut issue = json!({"check": KIND, "code": "asset_missing", "severity": "error",
           "doc": id, "ids": [], "role": row["role"], "name": name, "path": path, "sha256": row["sha256"],
           "what": format!("the revision lists this file at {path}, and the evidence store holds no whole file with its sha256"),
           "fix": "Store the same bytes again with deep_evidence."});
    let sha = row["sha256"].as_str();
    let mut strips = entries_in(doc.get("strips"));
    if let Some((strip, plays)) = strips.find(|(_, strip)| strip_asset(strip) == sha) {
        issue["strip"] = json!(strip);
        issue["asset"] = json!(sha);
        issue["start"] = json!(time(doc, plays.get("start")));
    }
    issue
}

impl Hub<'_> {
    fn files_read_by(&self, doc: &Value, track: &[Value]) -> BTreeSet<String> {
        let mut out = BTreeSet::new();
        let packs = resolve(doc, &self.packs, None, &mut Vec::new());
        for mut form in forms_picked(doc, track) {
            let drawing = self.drawing_form(&form).0;
            if let Some(items) = form.get_mut("items").and_then(Value::as_object_mut) {
                items.retain(|_, item| {
                    let kind = item["kind"].as_str().unwrap_or_default();
                    packs.recipe(kind).is_none()
                });
            }
            for read in [form, drawing].map(without_undrawn_records) {
                let named = named_by_hash(&read);
                let files = self.closure_files(&read, &named).into_iter();
                out.extend(files.map(|(_, sha)| sha.to_string()));
                let records = records_with_files(&read).into_iter();
                out.extend(records.map(|(_, sha)| sha.to_ascii_lowercase()));
            }
        }
        out
    }

    fn files_read_to_the_last(&self, doc: &Value, track: &[Value]) -> BTreeSet<String> {
        let mut read = self.files_read_by(doc, track);
        let mut next: Vec<String> = read.iter().cloned().collect();
        while let Some(sha) = next.pop() {
            if self.closure_inside(&sha).names_nothing() {
                continue;
            }
            let file = self.file_followed(&sha);
            let inner = match file["items"].is_object() {
                true => self.files_read_by(&file, &[]),
                false => named_in(&file).files.into_iter().map(|f| f.1).collect(),
            };
            next.extend(inner.into_iter().filter(|sha| read.insert(sha.clone())));
        }
        read
    }

    fn file_followed(&self, sha: &str) -> Value {
        let bytes = evidence::read(&self.scenario.evidence, sha).unwrap_or_default();
        serde_json::from_slice(&bytes).unwrap_or_default()
    }

    fn reads_back(&self, sha: &str) -> bool {
        let mut read = self.closures.read_back.borrow_mut();
        *read
            .entry(sha.to_string())
            .or_insert_with(|| evidence::read(&self.scenario.evidence, sha).is_some())
    }

    fn is_kept(&self, name: &str, sha: &str) -> bool {
        let last = name.rsplit(':').next().unwrap_or(name);
        let record = last.strip_prefix("assets/").unwrap_or(last);
        let record = record.strip_suffix("/sha256").unwrap_or(record);
        self.reads_back(sha)
            || deep_logic::first_party::asset(sha).is_some()
            || crate::kinds::installed_look(record).is_some_and(|look| sha256_hex(&look) == sha)
    }

    fn documents_followed(&self, listed: &Value) -> Vec<Value> {
        let rows = elements_in(listed.get("entries")).filter(|row| row["role"] != PACK);
        let files = rows.filter_map(|row| row["sha256"].as_str());
        let naming = files.filter(|sha| !self.closure_inside(sha).names_nothing());
        let documents = naming.map(|sha| self.file_followed(sha));
        documents.filter(|file| file["items"].is_object()).collect()
    }

    pub(super) fn entries_gone(
        &self,
        (id, doc): (&str, &Value),
        listed: &Value,
        track: &[Value],
        evaluated_alone: bool,
    ) -> Vec<Value> {
        let text = |row: &Value, k: &str| row[k].as_str().unwrap_or_default().to_string();
        let rows = elements_in(listed.get("entries")).filter(|row| row["role"] != PACK);
        let mut gone: Vec<&Value> = rows
            .filter(|row| !self.is_kept(&text(row, "name"), &text(row, "sha256")))
            .collect();
        if gone.is_empty() {
            return Vec::new();
        }
        let root = &self.scenario.evidence;
        let mut documents = self.documents_followed(listed);
        documents.push(doc.clone());
        gone.retain(|row| {
            let sha = text(row, "sha256");
            !(documents.iter()).any(|document| crate::maps::embedded(document, &sha, root))
        });
        let read = self.files_read_to_the_last(doc, track);
        gone.retain(|row| {
            let (name, sha) = (text(row, "name"), text(row, "sha256"));
            read.contains(&sha) || !evaluated_alone && !crate::packs::holds(&name, &sha)
        });
        let gone = gone.into_iter();
        gone.map(|row| missing_issue(id, doc, row)).collect()
    }

    pub(super) fn evaluated_entries_gone(&self, id: &str, track: &[Value]) -> Vec<Value> {
        let Some((rev, doc)) = self.current_unhashed(id) else {
            return Vec::new();
        };
        if self.scenario.evidence.as_os_str().is_empty() {
            return Vec::new();
        }
        let needed = self.closure_needs(id, doc, true);
        self.entries_gone((id, doc), &listing(id, rev, &needed), track, true)
    }
}
