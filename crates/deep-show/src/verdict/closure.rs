use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::Path;

use deep_canvas::closure::{
    distinct, is_listing_of, listing, unlisted, Entry, ASSET, JOB_OUTPUT, KIND, PACK, UNLISTED,
};
use deep_canvas::document::elements_in;
use deep_canvas::stored::is_name;
use serde_json::{json, Value};

use crate::evidence;
use crate::hub::{Claim, Hub, Requirement, Show};

const LISTS_EVERY_REVISION: bool = cfg!(feature = "test-closure-listing-every-revision");
const LISTER_FOLLOWS_REFERENCES: bool = !cfg!(feature = "test-closure-lister-follows-nothing");

fn issue_of(doc: &str, entry: &Entry) -> Value {
    json!({"check": KIND, "code": UNLISTED, "severity": "error", "doc": doc, "ids": [],
           "role": entry.role, "name": entry.name, "sha256": entry.sha256,
           "what": format!("the revision needs the {} {}, and its closure listing lacks it", entry.role, entry.sha256),
           "fix": "List the entry by its role and hash: show the revision again, or name a listing that holds it."})
}

fn last_named_in(state: &Path, doc: &str) -> Vec<String> {
    let record = fs::read_to_string(state.join("record.jsonl")).unwrap_or_default();
    let subject = format!("doc:{doc}");
    let lines = record.lines().rev();
    let mut events = lines.filter_map(|line| serde_json::from_str::<Value>(line).ok());
    let newest = events.find(|line| {
        let event = &line["event"];
        event["kind"] == "doc.patched" && event["data"]["doc"] == *subject
    });
    let named = newest
        .as_ref()
        .and_then(|line| line["event"].get("evidence"));
    crate::strings_in(named)
}

impl Hub<'_> {
    fn closure_entry(&self, role: &'static str, name: &str, sha: &str) -> Entry {
        let kept = fs::metadata(evidence::file_of(&self.scenario.evidence, sha));
        Entry {
            role,
            sha256: sha.to_string(),
            name: name.to_string(),
            bytes: kept.map_or(0, |file| file.len()),
        }
    }

    fn closure_needs(&self, doc: &Value, follows_references: bool) -> Vec<Entry> {
        let mut out = Vec::new();
        let mut recorded = BTreeSet::new();
        for (id, record) in doc["assets"].as_object().into_iter().flatten() {
            let Some(sha) = record["sha256"].as_str().filter(|s| is_name(s)) else {
                continue;
            };
            let made = record.get("made_by").is_some();
            let role = if made { JOB_OUTPUT } else { ASSET };
            recorded.insert(sha.to_string());
            out.push(self.closure_entry(role, id, sha));
        }
        if follows_references {
            let named_by_items = crate::extended::hashes(doc, false)
                .into_iter()
                .filter(|(item, _, sha)| !item.is_empty() && !recorded.contains(sha));
            for (_, path, sha) in named_by_items {
                out.push(self.closure_entry(ASSET, &path, &sha));
            }
        }
        let mut reached = BTreeSet::new();
        let mut next: Vec<String> = elements_in(doc.get("packs"))
            .filter_map(|p| p.as_str().map(str::to_string))
            .collect();
        while let Some(reference) = next.pop() {
            let Some(manifest) = crate::packs::manifest_of(&reference) else {
                continue;
            };
            let id = manifest["id"].as_str().unwrap_or_default();
            let version = manifest["version"].as_str().unwrap_or_default();
            let name = format!("{id}@{version}");
            if !reached.insert(name.clone()) {
                continue;
            }
            let digest = deep_canvas::document::packs::digest(&manifest);
            out.push(Entry {
                role: PACK,
                sha256: digest.trim_start_matches("d1:").to_string(),
                bytes: manifest.to_string().len() as u64,
                name: name.clone(),
            });
            if !follows_references {
                continue;
            }
            for asset in elements_in(manifest.get("assets")) {
                let path = asset["path"].as_str().unwrap_or_default();
                if let Some(sha) = asset["sha256"].as_str().filter(|s| is_name(s)) {
                    out.push(self.closure_entry(ASSET, &format!("{name}:{path}"), sha));
                }
            }
            let requires = elements_in(manifest["requires"].get("packs"));
            next.extend(requires.filter_map(|p| p.as_str().map(str::to_string)));
        }
        distinct(out)
    }

    pub(crate) fn show_with_closure(&mut self, show: &Show) -> Value {
        let mut reply = self.show_call(show);
        if reply["outcome"] == "presented" {
            if let Some(listing) = self.closure_listed(&show.doc) {
                reply["closure"] = json!(listing);
            }
        }
        reply
    }

    fn closure_named(&self, doc: &str) -> Option<String> {
        let beside = match &self.scenario.state {
            Some(state) => last_named_in(state, doc),
            None => {
                let newest = self.scenario.recorded.get(doc)?.last()?;
                newest.beside_the_document().map(String::from).collect()
            }
        };
        let mut listings = beside.iter().filter(|sha| {
            let read = self.closure_read(sha);
            read.is_some_and(|read| is_listing_of(doc, &read))
        });
        let named = listings.next()?;
        listings.next().is_none().then(|| named.clone())
    }

    fn closure_listing(&self, id: &str, rev: u64, doc: &Value) -> Option<String> {
        if self.scenario.evidence.as_os_str().is_empty() {
            return None;
        }
        let entries = self.closure_needs(doc, LISTER_FOLLOWS_REFERENCES);
        let last = self.listings.get(id).cloned();
        let last = last.or_else(|| self.closure_named(id));
        let kept = last.filter(|sha| {
            self.closure_read(sha).is_some_and(|read| {
                let first = read["rev"].as_u64().unwrap_or(rev);
                !LISTS_EVERY_REVISION && listing(id, first, &entries) == read
            })
        });
        kept.or_else(|| {
            let bytes = serde_json::to_vec(&listing(id, rev, &entries)).ok()?;
            evidence::put(&self.scenario.evidence, &bytes).ok()
        })
    }

    pub(crate) fn closure_beside_layers(
        &self,
        layers: &Path,
        (id, rev): (&str, u64),
        doc: &Value,
    ) -> std::io::Result<Option<String>> {
        let Some(sha) = self.closure_listing(id, rev, doc) else {
            return Ok(None);
        };
        let bytes = fs::read(evidence::file_of(&self.scenario.evidence, &sha))?;
        evidence::put(layers, &bytes).map(Some)
    }

    pub(crate) fn closure_listed(&mut self, doc: &str) -> Option<String> {
        let current = self.current_of(doc)?;
        let sha = self.closure_listing(doc, current.rev, current.doc)?;
        self.listings.insert(doc.to_string(), sha.clone());
        Some(sha)
    }

    fn closure_read(&self, sha: &str) -> Option<Value> {
        let bytes = evidence::read(&self.scenario.evidence, sha)?;
        let listed: Value = serde_json::from_slice(&bytes).ok()?;
        listed["entries"].is_array().then_some(listed)
    }

    pub(crate) fn document_closure_runs(&mut self, c: &Claim) -> BTreeMap<String, Value> {
        let named = c.requirements.iter().filter(|r| r.check["kind"] == KIND);
        named
            .map(|r| (r.id.clone(), self.document_closure_row(c, r)))
            .collect()
    }

    fn document_closure_row(&mut self, c: &Claim, r: &Requirement) -> Value {
        let (mut issues, mut blocked, mut read) = (Vec::new(), Vec::new(), 0);
        for doc in &c.deliverables {
            if self.current_of(doc).is_none() {
                continue;
            }
            let named = r.check["listing"].as_str().map(str::to_string);
            let listed = named.or_else(|| self.closure_listed(doc));
            let Some(listed) = listed.and_then(|sha| self.closure_read(&sha)) else {
                blocked.push(json!({"code": "asset_missing", "kind": KIND, "doc": doc,
                                    "path": "listing", "listing": r.check["listing"]}));
                continue;
            };
            read += 1;
            let Some(current) = self.current_of(doc) else {
                continue;
            };
            let needed = self.closure_needs(current.doc, true);
            let lacking = unlisted(&needed, &listed);
            issues.extend(lacking.into_iter().map(|e| issue_of(doc, e)));
        }
        let result = match (blocked.is_empty() && read > 0, issues.is_empty()) {
            (false, _) => "BLOCKED",
            (true, false) => "FAIL",
            (true, true) => "PASS",
        };
        let mut row = json!({"id": r.id, "kind": KIND, "machines": "any", "determinism": "exact",
                             "result": result, "issues": issues});
        if !blocked.is_empty() {
            row["blocked"] = Value::Array(blocked);
        }
        row
    }
}
