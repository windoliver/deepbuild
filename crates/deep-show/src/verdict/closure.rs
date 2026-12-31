use std::collections::{BTreeMap, BTreeSet};
use std::fs;

use deep_canvas::closure::{
    distinct, listing, stale, unlisted, Entry, Input, Stale, ASSET, JOB_OUTPUT, KIND,
    MADE_FROM_UNKNOWN, PACK, STALE, UNLISTED,
};
use deep_canvas::document::elements_in;
use deep_canvas::stored::is_name;
use serde_json::{json, Value};

use crate::evidence;
use crate::hub::{whole_of, Claim, Hub, Requirement, Show};

const LISTER_FOLLOWS_REFERENCES: bool = !cfg!(feature = "test-closure-lister-follows-nothing");
const CHECK_COMPARES_INPUTS: bool = !cfg!(feature = "test-closure-check-reads-back-only");
const CHECK_FOLLOWS_OUTPUTS: bool = !cfg!(feature = "test-closure-check-direct-inputs-only");
const CHECK_STORES_ITS_MARKS: bool = cfg!(feature = "test-closure-check-stores-stale-flag");

const READ_THE_FIELDS_ALONE: [&str; 3] = [KIND, "document.validate", "document.changes"];

type Named = (String, String);
type Entered = Vec<(Named, Input)>;

#[derive(Default)]
pub(crate) struct Closures {
    replayed: bool,
    listed: Option<String>,
    entered: BTreeMap<Named, Input>,
    unknown: BTreeSet<Named>,
    marks: Vec<Stale>,
}

fn held_by(doc: &Value) -> BTreeMap<String, String> {
    let records = doc["assets"].as_object().into_iter().flatten();
    records
        .filter_map(|(id, r)| Some((id.clone(), r["sha256"].as_str()?.to_string())))
        .collect()
}

fn input_references(record: &Value) -> Vec<String> {
    match &record["made_by"]["input"] {
        Value::String(one) => vec![one.clone()],
        Value::Object(by_name) => {
            let one_or_many = by_name.values().flat_map(|given| match given {
                Value::Array(many) => many.iter().collect::<Vec<_>>(),
                one => vec![one],
            });
            let hashes = one_or_many.filter_map(Value::as_str);
            hashes.filter(|s| is_name(s)).map(String::from).collect()
        }
        _ => Vec::new(),
    }
}

fn references_in(doc: &Value) -> Vec<(&String, Named)> {
    let mut out = Vec::new();
    for (name, record) in doc["assets"].as_object().into_iter().flatten() {
        let sha = record["sha256"].as_str().unwrap_or_default();
        let references = input_references(record).into_iter();
        out.extend(references.map(|reference| (name, (sha.to_string(), reference))));
    }
    out
}

fn named_by_id(doc: &Value) -> BTreeSet<Named> {
    let named = references_in(doc).into_iter().map(|(_, named)| named);
    named.filter(|(_, reference)| !is_name(reference)).collect()
}

fn input_held(doc: &Value, output: &str, reference: &str) -> Option<Input> {
    let assets = doc["assets"].as_object()?;
    let by_id = assets.get_key_value(reference);
    let (name, record) = by_id.or_else(|| {
        let mut others = assets.iter().filter(|(id, _)| *id != output);
        others.find(|(_, r)| r["sha256"] == reference)
    })?;
    Some(Input {
        name: name.clone(),
        sha256: record["sha256"].as_str()?.to_string(),
    })
}

fn stale_issue(doc: &str, mark: &Stale) -> Value {
    json!({"check": KIND, "code": STALE, "severity": "error", "doc": doc, "ids": [],
           "entry": mark.entry, "input": mark.input, "was": mark.was, "now": mark.now,
           "what": format!("{} was made from {}, which has changed or is stale itself", mark.entry, mark.input),
           "fix": "Run its job again on the input the document holds now and enter the new output, or put the first bytes back."})
}

fn unknown_issue(doc: &str, entry: &str, input: &str) -> Value {
    json!({"check": KIND, "code": MADE_FROM_UNKNOWN, "severity": "error", "doc": doc, "ids": [],
           "entry": entry, "input": input,
           "what": format!("{entry} is older than the oldest revision that can be read, so what {input} held when it was made can't be established"),
           "fix": "Run its job again on the input the document holds now, and enter its output with the made_by the job's reply gives."})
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

    fn closure_records(&self, id: &str, doc: &Value) -> Vec<Entry> {
        let mut out = Vec::new();
        for (name, record) in doc["assets"].as_object().into_iter().flatten() {
            let Some(sha) = record["sha256"].as_str().filter(|s| is_name(s)) else {
                continue;
            };
            let made = record.get("made_by").is_some();
            let role = if made { JOB_OUTPUT } else { ASSET };
            let inputs = self.closure_inputs(id, doc, name, record);
            out.push(Entry {
                made_from: inputs.into_iter().map(|(_, input)| input).collect(),
                ..self.closure_entry(role, name, sha)
            });
        }
        out
    }

    fn closure_needs(&self, id: &str, doc: &Value, follows_references: bool) -> Vec<Entry> {
        let mut out = self.closure_records(id, doc);
        let recorded: BTreeSet<String> = out.iter().map(|e| e.sha256.clone()).collect();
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
        self.closure_enter(&show.doc);
        let mut reply = self.show_call(show);
        self.closure_enter(&show.doc);
        if reply["outcome"] == "presented" {
            if let Some(listing) = self.closure_listed(&show.doc) {
                reply["closure"] = json!(listing);
            }
        }
        reply
    }

    fn closure_inputs(&self, id: &str, doc: &Value, output: &str, record: &Value) -> Entered {
        let sha = record["sha256"].as_str().unwrap_or_default();
        let closures = self.closures.get(id);
        let references = input_references(record).into_iter();
        references
            .filter_map(|reference| {
                let held = input_held(doc, output, &reference);
                let key = (sha.to_string(), reference);
                if closures.is_some_and(|c| c.unknown.contains(&key)) {
                    return None;
                }
                let first = closures.and_then(|c| c.entered.get(&key)).cloned();
                Some((key, first.or(held)?))
            })
            .collect()
    }

    fn closure_inputs_in(&self, id: &str, doc: &Value) -> Entered {
        let records = doc["assets"].as_object().into_iter().flatten();
        records
            .flat_map(|(name, record)| self.closure_inputs(id, doc, name, record))
            .collect()
    }

    fn closure_revision(&self, id: &str, k: usize) -> Option<(u64, Value)> {
        if let Some(shared) = self.shared.get(id) {
            return Some((0, shared.at(k).0.into_owned()));
        }
        let rows = self.revisions.get(id)?;
        let row = rows.get(k).filter(|row| row.state != "refused")?;
        Some((row.base_rev, whole_of(rows, row)?.into_owned()))
    }

    fn closure_replay(&mut self, id: &str) {
        let rows = self.revisions.get(id).map_or(0, Vec::len);
        let count = self.shared.get(id).map_or(rows, |shared| shared.revs.len());
        let mut oldest = true;
        for k in 0..count {
            let Some((base_rev, doc)) = self.closure_revision(id, k) else {
                continue;
            };
            if oldest && base_rev > 0 {
                let closures = self.closures.entry(id.to_string()).or_default();
                closures.unknown = named_by_id(&doc);
            }
            oldest = false;
            let inputs = self.closure_inputs_in(id, &doc);
            self.closure_keep(id, inputs);
        }
        self.closures.entry(id.to_string()).or_default().replayed = true;
    }

    fn closure_keep(&mut self, id: &str, inputs: Entered) {
        let closures = self.closures.entry(id.to_string()).or_default();
        for (key, input) in inputs {
            if !closures.unknown.contains(&key) {
                closures.entered.entry(key).or_insert(input);
            }
        }
    }

    fn closure_enter(&mut self, id: &str) {
        let Some(current) = self.current_of(id) else {
            return;
        };
        if references_in(current.doc).is_empty() {
            return;
        }
        if self.closures.get(id).is_some_and(|c| c.replayed) {
            let inputs = self.closure_inputs_in(id, current.doc);
            self.closure_keep(id, inputs);
        } else {
            self.closure_replay(id);
        }
        if CHECK_STORES_ITS_MARKS {
            let mut marks = self.closure_marks(id);
            let stored = &mut self.closures.entry(id.to_string()).or_default().marks;
            marks.retain(|m| !stored.contains(m));
            stored.append(&mut marks);
        }
    }

    fn closure_marks(&self, id: &str) -> Vec<Stale> {
        let Some(current) = self.current_of(id) else {
            return Vec::new();
        };
        let records = self.closure_records(id, current.doc);
        stale(&records, &held_by(current.doc), CHECK_FOLLOWS_OUTPUTS)
    }

    fn closure_listed(&mut self, doc: &str) -> Option<String> {
        if self.scenario.evidence.as_os_str().is_empty() {
            return None;
        }
        self.closure_enter(doc);
        let current = self.current_of(doc)?;
        let entries = self.closure_needs(doc, current.doc, LISTER_FOLLOWS_REFERENCES);
        let last = self.closures.get(doc).and_then(|c| c.listed.as_ref());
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
        closures.listed = Some(sha.clone());
        Some(sha)
    }

    fn closure_stale(&self, id: &str) -> Vec<Stale> {
        if !CHECK_COMPARES_INPUTS {
            return Vec::new();
        }
        let stored = self.closures.get(id).map(|c| c.marks.clone());
        let stored = stored.filter(|marks| !marks.is_empty());
        stored.unwrap_or_else(|| self.closure_marks(id))
    }

    fn closure_unknown(&self, id: &str) -> Vec<Value> {
        let (Some(current), Some(closures)) = (self.current_of(id), self.closures.get(id)) else {
            return Vec::new();
        };
        references_in(current.doc)
            .into_iter()
            .filter(|(_, named)| closures.unknown.contains(named))
            .filter(|(_, (_, reference))| current.doc["assets"].get(reference).is_some())
            .map(|(name, (_, reference))| unknown_issue(id, name, &reference))
            .collect()
    }

    fn closure_withholds(&self, id: &str) -> Vec<Value> {
        let stale = self.closure_stale(id);
        let mut out: Vec<Value> = stale.iter().map(|m| stale_issue(id, m)).collect();
        out.extend(self.closure_unknown(id));
        out
    }

    pub(crate) fn closure_blocks(&mut self, doc: &str) -> Option<Value> {
        self.closure_enter(doc);
        let issues = self.closure_withholds(doc);
        let code = issues.first()?["code"].clone();
        Some(json!({"outcome": "blocked", "state": "BLOCKED", "code": code, "issues": issues}))
    }

    pub(crate) fn withheld_marks(&mut self, c: &Claim) -> Vec<Value> {
        let mut out = Vec::new();
        for doc in &c.deliverables {
            self.closure_enter(doc);
            out.extend(self.closure_withholds(doc));
        }
        out
    }

    pub(super) fn withheld_from(&mut self, claim: &str, c: &Claim) -> (Vec<Value>, Option<Claim>) {
        let marks = self.withheld_marks(c);
        if marks.is_empty() {
            return (Vec::new(), None);
        }
        let blocked = |id: &str, kind: &Value| {
            json!({"id": id, "kind": kind, "machines": "any", "determinism": "exact",
                   "result": "BLOCKED", "issues": [], "blocked": marks})
        };
        let reads_the_fields_alone = |r: &Requirement| {
            let kind = r.check["kind"].as_str().unwrap_or_default();
            READ_THE_FIELDS_ALONE.contains(&kind)
        };
        let mut judged = c.clone();
        judged.requirements.retain(reads_the_fields_alone);
        let withheld = c.requirements.iter().filter(|r| !reads_the_fields_alone(r));
        let mut rows: Vec<Value> = withheld.map(|r| blocked(&r.id, &r.check["kind"])).collect();
        if judged.brief.take().is_some() {
            let mut brief = blocked(&format!("{claim}#brief"), &json!("film.audit"));
            brief["from"] = json!({"brief": claim});
            rows.push(brief);
        }
        (rows, Some(judged))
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
            let needed = self.closure_needs(doc, current.doc, true);
            let lacking = unlisted(&needed, &listed);
            issues.extend(lacking.into_iter().map(|e| issue_of(doc, e)));
            let marks = self.closure_stale(doc);
            issues.extend(marks.iter().map(|m| stale_issue(doc, m)));
            blocked.extend(self.closure_unknown(doc));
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
