use std::collections::{BTreeMap, BTreeSet};
use std::fs;

use deep_canvas::closure::{
    distinct, listing, made_from, stale, unlisted, Entry, Input, Stale, ASSET, JOB_OUTPUT, KIND,
    PACK, STALE, UNLISTED,
};
use deep_canvas::document::elements_in;
use deep_canvas::stored::is_name;
use serde_json::{json, Value};

use crate::evidence;
use crate::hub::{Claim, Hub, Requirement, Show};

const LISTER_FOLLOWS_REFERENCES: bool = !cfg!(feature = "test-closure-lister-follows-nothing");
const CHECK_COMPARES_INPUTS: bool = !cfg!(feature = "test-closure-check-reads-back-only");
const CHECK_FOLLOWS_OUTPUTS: bool = !cfg!(feature = "test-closure-check-direct-inputs-only");
const CHECK_STORES_ITS_MARKS: bool = cfg!(feature = "test-closure-check-stores-stale-flag");

#[derive(Default)]
pub(crate) struct Closures {
    listings: Vec<String>,
    marks: Vec<Stale>,
}

fn held_by(doc: &Value) -> BTreeMap<String, String> {
    let records = doc["assets"].as_object().into_iter().flatten();
    records
        .filter_map(|(id, r)| Some((id.clone(), r["sha256"].as_str()?.to_string())))
        .collect()
}

fn stale_issue(doc: &str, mark: &Stale) -> Value {
    json!({"check": KIND, "code": STALE, "severity": "error", "doc": doc, "ids": [],
           "entry": mark.entry, "input": mark.input, "was": mark.was, "now": mark.now,
           "what": format!("{} was made from {}, which has changed or is stale itself", mark.entry, mark.input),
           "fix": "Run its job again on the input the document holds now and enter the new output, or put the first bytes back."})
}

fn issue_of(doc: &str, entry: &Entry) -> Value {
    json!({"check": KIND, "code": UNLISTED, "severity": "error", "doc": doc, "ids": [],
           "role": entry.role, "name": entry.name, "sha256": entry.sha256,
           "what": format!("the revision needs the {} {}, and its closure listing lacks it", entry.role, entry.sha256),
           "fix": "List the entry by its role and hash: show the revision again, or name a listing that holds it."})
}

impl Hub<'_> {
    fn closure_entry(&self, role: &'static str, name: &str, sha: &str) -> Entry {
        let kept = fs::metadata(evidence::file_of(&self.scenario.evidence, sha));
        Entry {
            role,
            sha256: sha.to_string(),
            name: name.to_string(),
            bytes: kept.map_or(0, |file| file.len()),
            made_from: Vec::new(),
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
                made_from: Vec::new(),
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

    fn closure_inputs(&self, id: &str, doc: &Value, output: &Entry) -> Vec<Input> {
        let kept = self.closures.get(id).into_iter().flat_map(|c| &c.listings);
        let entered = kept
            .rev()
            .filter_map(|sha| self.closure_read(sha))
            .find_map(|listed| made_from(&listed, &output.name, &output.sha256));
        entered.unwrap_or_else(|| {
            let named = doc["assets"][&output.name]["made_by"]["input"].as_str();
            let held = named.and_then(|name| {
                Some(Input {
                    name: name.to_string(),
                    sha256: held_by(doc).remove(name)?,
                })
            });
            held.into_iter().collect()
        })
    }

    fn closure_entries(&self, id: &str, doc: &Value, follows_references: bool) -> Vec<Entry> {
        let mut entries = self.closure_needs(doc, follows_references);
        for entry in entries.iter_mut().filter(|e| e.role == JOB_OUTPUT) {
            entry.made_from = self.closure_inputs(id, doc, entry);
        }
        entries
    }

    fn closure_listed(&mut self, doc: &str) -> Option<String> {
        if self.scenario.evidence.as_os_str().is_empty() {
            return None;
        }
        let current = self.current_of(doc)?;
        let entries = self.closure_entries(doc, current.doc, LISTER_FOLLOWS_REFERENCES);
        let marks = stale(&entries, &held_by(current.doc), CHECK_FOLLOWS_OUTPUTS);
        let last = self.closures.get(doc).and_then(|c| c.listings.last());
        let kept = last.filter(|sha| {
            self.closure_read(sha).is_some_and(|listed| {
                let first = listed["rev"].as_u64().unwrap_or(current.rev);
                listing(doc, first, &entries) == listed
            })
        });
        let sha = match kept {
            Some(sha) => sha.clone(),
            None => {
                let bytes = serde_json::to_vec(&listing(doc, current.rev, &entries)).ok()?;
                evidence::put(&self.scenario.evidence, &bytes).ok()?
            }
        };
        let closures = self.closures.entry(doc.to_string()).or_default();
        if closures.listings.last() != Some(&sha) {
            closures.listings.push(sha.clone());
        }
        if CHECK_STORES_ITS_MARKS {
            let new = marks.into_iter().filter(|m| !closures.marks.contains(m));
            let new: Vec<Stale> = new.collect();
            closures.marks.extend(new);
        }
        Some(sha)
    }

    fn closure_stale(&self, id: &str) -> Vec<Stale> {
        let Some(current) = self.current_of(id).filter(|_| CHECK_COMPARES_INPUTS) else {
            return Vec::new();
        };
        let entries = self.closure_entries(id, current.doc, true);
        let marks = stale(&entries, &held_by(current.doc), CHECK_FOLLOWS_OUTPUTS);
        let stored = self.closures.get(id).map(|c| c.marks.clone());
        stored.filter(|m| !m.is_empty()).unwrap_or(marks)
    }

    pub(crate) fn closure_blocks(&self, doc: &str) -> Option<Value> {
        let marks = self.closure_stale(doc);
        let issues: Vec<Value> = marks.iter().map(|m| stale_issue(doc, m)).collect();
        (!issues.is_empty()).then(|| {
            json!({"outcome": "blocked", "state": "BLOCKED", "code": STALE, "issues": issues})
        })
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
            let marks = self.closure_stale(doc);
            issues.extend(marks.iter().map(|m| stale_issue(doc, m)));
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
