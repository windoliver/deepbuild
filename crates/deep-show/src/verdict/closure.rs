use std::borrow::Cow;
use std::cell::{Cell, RefCell};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs;
use std::io::Read;
use std::mem;
use std::path::Path;
use std::sync::Arc;

use deep_canvas::closure::{
    distinct, is_listing_of, listed_inputs, listing, stale, unlisted, Entry, Input, Stale, ASSET,
    JOB_OUTPUT, KIND, MADE_FROM_UNKNOWN, PACK, STALE, UNLISTED,
};
use deep_canvas::document::elements_in;
use deep_canvas::document::packs::resolve;
use deep_canvas::refs::is_sha256;
use deep_canvas::stored::is_name;
use serde_json::{json, Value};

use crate::evidence;
use crate::export::Job;
use crate::extended::{named_by_hash, named_in, Given, Named};
use crate::hub::{Claim, Hub, PatchCall, Planted, Requirement, Show};

mod gone;

const LISTS_EVERY_REVISION: bool = cfg!(feature = "test-closure-listing-every-revision");
const LISTER_FOLLOWS_REFERENCES: bool = !cfg!(feature = "test-closure-lister-follows-nothing");
const CHECK_COMPARES_INPUTS: bool = !cfg!(feature = "test-closure-check-reads-back-only");
const CHECK_FOLLOWS_OUTPUTS: bool = !cfg!(feature = "test-closure-check-direct-inputs-only");
const CHECK_STORES_ITS_MARKS: bool = cfg!(feature = "test-closure-check-stores-stale-flag");

const READ_THE_FIELDS_ALONE: [&str; 3] = [KIND, "document.validate", "document.changes"];

#[derive(Default)]
pub(crate) struct Closures {
    pub(crate) named: BTreeMap<String, String>,
    pub(crate) unwritten: Cell<bool>,
    pub(crate) held_to_files: Cell<bool>,
    histories: BTreeMap<String, History>,
    insides: RefCell<BTreeMap<String, Arc<Inside>>>,
    pub(super) read_back: RefCell<BTreeMap<String, bool>>,
}

#[derive(Default)]
struct Inside {
    named: Named,
    packs: Value,
}

impl Inside {
    fn names_nothing(&self) -> bool {
        let Named { files, given } = &self.named;
        files.is_empty() && given.is_empty() && packs_of(&self.packs).is_empty()
    }
}

#[derive(Default)]
struct History {
    entered: BTreeMap<String, Vec<Input>>,
    older: BTreeSet<String>,
    held: BTreeSet<String>,
    gap: bool,
    marks: Vec<Stale>,
}

impl History {
    fn enter(&mut self, output: String, inputs: Vec<Input>) {
        if self.older.contains(&output) {
            return;
        }
        let entered = self.entered.entry(output).or_default();
        for input in inputs {
            if !entered.contains(&input) {
                entered.push(input);
            }
        }
    }

    fn forget(&mut self, output: &str) {
        self.entered.remove(output);
        self.older.insert(output.to_string());
    }

    fn take_listing(&mut self, listing: &Value) {
        for row in elements_in(listing.get("entries")) {
            let sha = row["sha256"].as_str().unwrap_or_default();
            self.held.insert(sha.to_string());
            if row["role"] != JOB_OUTPUT {
                continue;
            }
            match listed_inputs(row) {
                Some(mut inputs) if !self.gap => {
                    for input in &mut inputs {
                        input.sha256.make_ascii_lowercase();
                    }
                    self.enter(sha.to_string(), inputs);
                }
                _ => self.forget(sha),
            }
        }
    }

    fn take_unlisted(&mut self, doc: &Value) {
        self.held.extend(held_by(doc).into_values());
        for (_, record) in outputs_in(doc) {
            self.forget(&hash_in(record).unwrap_or_default());
        }
    }

    fn take_a_gap(&mut self) {
        self.gap = true;
        self.older.extend(mem::take(&mut self.entered).into_keys());
    }
}

pub(crate) fn made_a_revision(reply: &Value) -> bool {
    let outcome = reply["outcome"].as_str().unwrap_or_default();
    reply.get("rev").is_some()
        && reply.get("dry_run").is_none()
        && !["refused", "no_change", "conflict", "superseded"].contains(&outcome)
}

fn packs_of(doc: &Value) -> Vec<String> {
    let packs = elements_in(doc.get("packs")).filter_map(Value::as_str);
    packs.map(str::to_string).collect()
}

fn hash_in(record: &Value) -> Option<String> {
    Some(record["sha256"].as_str()?.to_ascii_lowercase())
}

fn held_by(doc: &Value) -> BTreeMap<String, String> {
    let records = doc["assets"].as_object().into_iter().flatten();
    records
        .filter_map(|(id, r)| Some((id.clone(), hash_in(r)?)))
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

fn outputs_in(doc: &Value) -> impl Iterator<Item = (&String, &Value)> {
    let records = doc["assets"].as_object().into_iter().flatten();
    records.filter(|(_, record)| record.get("made_by").is_some())
}

fn input_held(doc: &Value, output: &str, reference: &str) -> Option<Input> {
    let assets = doc["assets"].as_object()?;
    let by_id = assets.get_key_value(reference);
    let (name, record) = by_id.or_else(|| {
        let mut others = assets.iter().filter(|(id, _)| *id != output);
        others.find(|(_, r)| hash_in(r) == Some(reference.to_ascii_lowercase()))
    })?;
    Some(Input {
        name: name.clone(),
        sha256: hash_in(record)?,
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
           "what": format!("no listing that can be read says what {entry}, or an output before it, was made from, so whether it still follows from {input} can't be established"),
           "fix": "Run its job again on the input the document holds now, and enter its output with the made_by the job's reply gives."})
}

fn issue_of(doc: &str, entry: &Entry) -> Value {
    json!({"check": KIND, "code": UNLISTED, "severity": "error", "doc": doc, "ids": [],
           "role": entry.role, "name": entry.name, "sha256": entry.sha256,
           "what": format!("the revision needs the {} {}, and its closure listing lacks it", entry.role, entry.sha256),
           "fix": "List the entry by its role and hash: show the revision again, or name a listing that holds it."})
}

fn events_in(state: &Path, doc: &str) -> Vec<(u64, Vec<String>)> {
    let record = fs::read_to_string(state.join("record.jsonl")).unwrap_or_default();
    let subject = format!("doc:{doc}");
    let lines = record.lines();
    let events = lines.filter_map(|line| serde_json::from_str::<Value>(line).ok());
    events
        .filter_map(|line| {
            let event = &line["event"];
            let data = &event["data"];
            let of_this = event["kind"] == "doc.patched" && data["doc"] == *subject;
            let rev = data["rev"].as_u64().filter(|_| of_this)?;
            Some((rev, crate::strings_in(event.get("evidence"))))
        })
        .collect()
}

impl Hub<'_> {
    pub(crate) fn current_unhashed(&self, doc: &str) -> Option<(u64, &Value)> {
        let Some(shared) = self.shared.get(doc) else {
            let row = self.current(doc)?;
            return Some((row.rev, row.doc.as_ref()));
        };
        let views_the_record = shared.doc.get("source").is_some();
        (!views_the_record).then(|| (shared.current().rev, &shared.doc))
    }

    fn closure_entry(&self, role: &'static str, name: &str, sha: &str) -> Entry {
        let kept = fs::metadata(evidence::file_of(&self.scenario.evidence, sha));
        Entry {
            role,
            sha256: sha.to_string(),
            name: name.to_string(),
            bytes: kept.map_or(0, |file| file.len()),
            made_from: None,
        }
    }

    fn closure_records(&self, id: &str, doc: &Value) -> Vec<Entry> {
        let mut out = Vec::new();
        for (name, record) in doc["assets"].as_object().into_iter().flatten() {
            let Some(sha) = hash_in(record).filter(|s| is_sha256(s)) else {
                continue;
            };
            out.push(match record.get("made_by") {
                None => self.closure_entry(ASSET, name, &sha),
                Some(_) => Entry {
                    made_from: self.closure_inputs(id, doc, (name, record)).ok(),
                    ..self.closure_entry(JOB_OUTPUT, name, &sha)
                },
            });
        }
        out
    }

    fn closure_files<'n>(&self, doc: &Value, named: &'n Named) -> Vec<(&'n str, &'n str)> {
        let files = named.files.iter();
        let mut files: Vec<(&str, &str)> = files.map(|(path, sha)| (&**path, &**sha)).collect();
        if named.given.is_empty() {
            return files;
        }
        let packs = resolve(doc, &self.packs, None, &mut Vec::new());
        let takes_a_file = |given: &&Given| {
            let recipe = packs.recipe(&given.kind).map(|(_, recipe)| recipe);
            match recipe.and_then(|recipe| recipe.inputs.get(&given.input)) {
                Some(input) => given.as_an_asset && input.ty == "asset",
                None => given.as_a_file,
            }
        };
        let given = named.given.iter().filter(takes_a_file);
        files.extend(given.map(|g| (&*g.path, &*g.sha256)));
        files
    }

    fn closure_list(
        &self,
        from: &str,
        files: Vec<(&str, &str)>,
        listed: &mut BTreeSet<String>,
        out: &mut Vec<Entry>,
    ) {
        let mut first: HashMap<&str, &str> = HashMap::new();
        for (path, sha) in files {
            if !listed.contains(sha) {
                let at = first.entry(sha).or_insert(path);
                *at = path.min(*at);
            }
        }
        for (sha, path) in first {
            listed.insert(sha.to_string());
            out.push(self.closure_entry(ASSET, &format!("{from}{path}"), sha));
        }
    }

    fn closure_inside(&self, sha: &str) -> Arc<Inside> {
        if let Some(known) = self.closures.insides.borrow().get(sha) {
            return known.clone();
        }
        let root = &self.scenario.evidence;
        let mut start = Vec::new();
        let file = fs::File::open(evidence::file_of(root, sha));
        if (file.and_then(|f| f.take(16).read_to_end(&mut start))).is_err() {
            return Arc::default();
        }
        let mut inside = Inside::default();
        if start.trim_ascii_start().starts_with(b"{") {
            let Some(bytes) = evidence::read(root, sha) else {
                return Arc::default();
            };
            let file: Value = serde_json::from_slice(&bytes).unwrap_or_default();
            inside.named = named_in(&file);
            inside.packs = json!({"packs": file["packs"]});
        }
        let inside = Arc::new(inside);
        let mut insides = self.closures.insides.borrow_mut();
        insides.insert(sha.to_string(), inside.clone());
        inside
    }

    fn closure_packs(
        &self,
        mut packs: Vec<String>,
        follows_references: bool,
        reached: &mut BTreeSet<String>,
        out: &mut Vec<Entry>,
    ) {
        while let Some(reference) = packs.pop() {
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
                made_from: None,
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
            packs.extend(requires.filter_map(|p| p.as_str().map(str::to_string)));
        }
    }

    fn closure_needs(&self, id: &str, doc: &Value, follows_references: bool) -> Vec<Entry> {
        let mut out = self.closure_records(id, doc);
        if follows_references {
            let mut recorded = out.iter().map(|e| e.sha256.clone()).collect();
            let named = named_by_hash(doc);
            let files = self.closure_files(doc, &named);
            self.closure_list("", files, &mut recorded, &mut out);
        }
        let mut reached = BTreeSet::new();
        self.closure_packs(packs_of(doc), follows_references, &mut reached, &mut out);
        if follows_references {
            self.closure_follow(&mut reached, &mut out);
        }
        distinct(out)
    }

    fn closure_follow(&self, reached: &mut BTreeSet<String>, out: &mut Vec<Entry>) {
        let mut listed = out.iter().map(|e| e.sha256.clone()).collect();
        let mut opened = BTreeSet::new();
        let mut from = 0;
        while from < out.len() {
            let mut naming = Vec::new();
            for entry in out[from..].iter().filter(|entry| entry.role != PACK) {
                let inside = self.closure_inside(&entry.sha256);
                if !inside.names_nothing() {
                    naming.push((entry.name.clone(), entry.sha256.clone(), inside));
                }
            }
            from = out.len();
            naming.sort_by(|a, b| a.0.cmp(&b.0));
            for (name, sha, inside) in naming {
                if !opened.insert(sha) {
                    continue;
                }
                let files = self.closure_files(&inside.packs, &inside.named);
                self.closure_list(&format!("{name}:"), files, &mut listed, out);
                self.closure_packs(packs_of(&inside.packs), true, reached, out);
            }
        }
    }

    pub(crate) fn show_with_closure(&mut self, show: &Show) -> Value {
        self.closure_enter(&show.doc);
        let mut reply = self.show_call(show);
        self.closure_enter(&show.doc);
        self.reply_with_closure(&show.doc, &mut reply);
        reply
    }

    pub(crate) fn patch_with_closure(
        &mut self,
        call: &PatchCall,
        arrived: Option<i64>,
        checked: i64,
    ) -> Value {
        let mut reply = self.patch(call, arrived, checked);
        self.reply_with_closure(&call.doc, &mut reply);
        reply
    }

    fn reply_with_closure(&mut self, doc: &str, reply: &mut Value) {
        let current = self.current_unhashed(doc);
        let was_not_kept = current.is_some_and(|(rev, _)| reply["rev"] != rev);
        if !made_a_revision(reply) || was_not_kept {
            return;
        }
        if let Some(listing) = self.closure_listed(doc) {
            reply["closure"] = json!(listing);
        }
        reply["stale"] = json!(self.closure_jobs_to_run(doc));
    }

    fn closure_inputs(
        &self,
        id: &str,
        doc: &Value,
        (name, record): (&String, &Value),
    ) -> Result<Vec<Input>, Vec<String>> {
        let sha = hash_in(record).unwrap_or_default();
        let history = self.closures.histories.get(id);
        let first = history.and_then(|h| h.entered.get(&sha));
        let (mut inputs, mut unknown) = (Vec::new(), Vec::new());
        for reference in input_references(record) {
            let by_hash = is_name(&reference);
            let names_it = |i: &&Input| {
                let named = if by_hash { &i.sha256 } else { &i.name };
                *named == reference
            };
            let entered = first.into_iter().flatten().find(names_it);
            let held = input_held(doc, name, &reference);
            let lost = history.is_some_and(|h| {
                let may_have_been_held = h.gap || h.held.contains(&reference);
                h.older.contains(&sha) && (!by_hash || (held.is_none() && may_have_been_held))
            });
            if lost {
                unknown.push(reference);
            } else {
                inputs.extend(entered.cloned().or(held));
            }
        }
        if unknown.is_empty() {
            Ok(inputs)
        } else {
            Err(unknown)
        }
    }

    fn closure_events(&self, doc: &str) -> Vec<(u64, Vec<String>)> {
        if let Some(state) = &self.scenario.state {
            return events_in(state, doc);
        }
        let recorded = self.scenario.recorded.get(doc).into_iter().flatten();
        recorded
            .map(|r| (r.rev(), r.beside_the_document().map(String::from).collect()))
            .collect()
    }

    fn closure_recorded(&self, doc: &str, rev: u64) -> Option<Cow<'_, Value>> {
        if let Some(recorded) = self.scenario.recorded.get(doc) {
            let row = recorded.iter().find(|r| r.rev() == rev)?;
            return row.document().map(Cow::Borrowed);
        }
        let shared = self.shared.get(doc)?;
        let k = shared.revs.iter().position(|r| r.rev == rev)?;
        Some(shared.at(k).0)
    }

    fn closure_among(&self, doc: &str, beside: &[String]) -> Option<(String, Value)> {
        let mut listings = beside.iter().filter_map(|sha| {
            let read = self.closure_read(sha)?;
            is_listing_of(doc, &read).then(|| (sha.clone(), read))
        });
        let named = listings.next()?;
        listings.next().is_none().then_some(named)
    }

    fn closure_named(&self, doc: &str) -> Option<String> {
        let (_, beside) = self.closure_events(doc).pop()?;
        Some(self.closure_among(doc, &beside)?.0)
    }

    pub(crate) fn closure_history(&mut self, id: &str) {
        let mut history = History::default();
        let mut taken = Vec::new();
        for (rev, beside) in self.closure_events(id) {
            if !taken.is_empty() && taken == beside {
                continue;
            }
            if let Some((_, listing)) = self.closure_among(id, &beside) {
                history.take_listing(&listing);
                taken = beside;
            } else if let Some(doc) = self.closure_recorded(id, rev) {
                history.take_unlisted(&doc);
            } else {
                history.take_a_gap();
            }
        }
        self.closures.histories.insert(id.to_string(), history);
    }

    fn closure_enter(&mut self, id: &str) {
        if !self.closures.histories.contains_key(id) {
            self.closure_history(id);
        }
        let Some((_, current)) = self.current_unhashed(id) else {
            return;
        };
        let mut known = Vec::new();
        for (name, record) in outputs_in(current) {
            let sha = hash_in(record).unwrap_or_default();
            if let Ok(inputs) = self.closure_inputs(id, current, (name, record)) {
                known.push((sha, inputs));
            }
        }
        let held = held_by(current).into_values();
        let Some(history) = self.closures.histories.get_mut(id) else {
            return;
        };
        history.held.extend(held);
        for (output, inputs) in known {
            history.enter(output, inputs);
        }
        if CHECK_STORES_ITS_MARKS {
            let mut marks = self.closure_marks(id);
            if let Some(history) = self.closures.histories.get_mut(id) {
                marks.retain(|m| !history.marks.contains(m));
                history.marks.append(&mut marks);
            }
        }
    }

    fn closure_marks(&self, id: &str) -> Vec<Stale> {
        let Some((_, current)) = self.current_unhashed(id) else {
            return Vec::new();
        };
        let records = self.closure_records(id, current);
        stale(&records, &held_by(current), CHECK_FOLLOWS_OUTPUTS)
    }

    fn closure_listing(&self, id: &str, rev: u64, doc: &Value) -> Option<String> {
        if self.scenario.evidence.as_os_str().is_empty() {
            return None;
        }
        let entries = self.closure_needs(id, doc, LISTER_FOLLOWS_REFERENCES);
        let last = self.closures.named.get(id).cloned();
        let last = last.or_else(|| self.closure_named(id));
        let kept = last.filter(|sha| {
            self.closure_read(sha).is_some_and(|read| {
                let first = read["rev"].as_u64().unwrap_or(rev);
                !LISTS_EVERY_REVISION && listing(id, first, &entries) == read
            })
        });
        kept.or_else(|| {
            let bytes = serde_json::to_vec(&listing(id, rev, &entries)).ok()?;
            self.kept(&bytes)
        })
    }

    pub(crate) fn kept(&self, bytes: &[u8]) -> Option<String> {
        let kept = evidence::put(&self.scenario.evidence, bytes);
        if kept.is_err() {
            self.closures.unwritten.set(true);
        }
        kept.ok()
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
        self.closure_enter(doc);
        let (rev, form) = self.current_unhashed(doc)?;
        let sha = self.closure_listing(doc, rev, form)?;
        self.closures.named.insert(doc.to_string(), sha.clone());
        Some(sha)
    }

    fn closure_stale(&self, id: &str) -> Vec<Stale> {
        if !CHECK_COMPARES_INPUTS {
            return Vec::new();
        }
        let stored = self.closures.histories.get(id).map(|h| h.marks.clone());
        let stored = stored.filter(|marks| !marks.is_empty());
        stored.unwrap_or_else(|| self.closure_marks(id))
    }

    fn closure_jobs_to_run(&self, id: &str) -> Vec<Value> {
        let Some((_, current)) = self.current_unhashed(id) else {
            return Vec::new();
        };
        let mut listed = BTreeSet::new();
        let mut out = Vec::new();
        for Stale { entry, .. } in self.closure_stale(id) {
            let job = &current["assets"][&entry]["made_by"];
            let row = json!({"entry": entry, "job": job});
            if listed.insert(entry) {
                out.push(row);
            }
        }
        out
    }

    fn closure_unknown(&self, id: &str) -> Vec<Value> {
        let Some((_, current)) = self.current_unhashed(id) else {
            return Vec::new();
        };
        let (mut out, mut unknown, mut known) = (Vec::new(), BTreeSet::new(), Vec::new());
        for (name, record) in outputs_in(current) {
            match self.closure_inputs(id, current, (name, record)) {
                Ok(inputs) => known.push((name, inputs)),
                Err(references) => {
                    for input in references {
                        if is_name(&input) || current["assets"].get(&input).is_some() {
                            out.push(unknown_issue(id, name, &input));
                            unknown.insert(name.clone());
                        }
                    }
                }
            }
        }
        loop {
            let from_unknown = |i: &&Input| unknown.contains(&i.name);
            let next = known.iter().find_map(|(name, inputs)| {
                let input = inputs.iter().find(from_unknown)?;
                (!unknown.contains(*name)).then_some((*name, input))
            });
            let Some((name, input)) = next else {
                return out;
            };
            out.push(unknown_issue(id, name, &input.name));
            unknown.insert(name.clone());
        }
    }

    fn closure_stale_issues(&self, id: &str) -> Vec<Value> {
        let stale = self.closure_stale(id);
        stale.iter().map(|m| stale_issue(id, m)).collect()
    }

    pub(crate) fn unproven_inputs(&mut self, id: &str) -> Vec<Value> {
        self.closure_enter(id);
        let mut unproven = self.closure_unknown(id);
        for warning in &mut unproven {
            warning["severity"] = json!("warning");
        }
        unproven
    }

    pub(super) fn naming_unproven(&mut self, docs: &[String], mut verdict: Value) -> Value {
        let mut named = Vec::new();
        for doc in docs {
            for unproven in self.unproven_inputs(doc) {
                let [entry, input] = ["entry", "input"].map(|k| &unproven[k]);
                named.push(json!({"doc": doc, "entry": entry, "input": input}));
            }
        }
        if !named.is_empty() {
            verdict["unproven"] = Value::Array(named);
        }
        verdict
    }

    pub(crate) fn closure_blocks(&mut self, doc: &str, job: Option<&Job>) -> Option<Value> {
        self.closure_enter(doc);
        self.closures.read_back.borrow_mut().clear();
        let mut issues = self.closure_stale_issues(doc);
        if job.is_none_or(|job| job.codec != "gltf") {
            let track = match job.map(|job| &job.track) {
                Some(given) if given.is_empty() => self.track_json(doc),
                Some(given) if *given != self.track_json(doc) => given.clone(),
                _ => self.track_drawn(doc),
            };
            issues.extend(self.evaluated_entries_gone(doc, &track));
        }
        let first = issues.first()?;
        let code = &first["code"];
        if *code != "asset_missing" {
            return Some(
                json!({"outcome": "blocked", "state": "BLOCKED", "code": code, "issues": issues}),
            );
        }
        let starts_anyway = self.scenario.planted == Some(Planted::ExportStartsThenStops);
        (!starts_anyway).then(|| {
            json!({"outcome": "stopped", "state": "BLOCKED", "gate": "readiness", "frames_drawn": 0,
                   "code": code, "path": first["path"], "sha256": first["sha256"], "issues": issues})
        })
    }

    pub(crate) fn withheld_marks(&mut self, c: &Claim) -> Vec<Value> {
        let mut out = Vec::new();
        for doc in &c.deliverables {
            self.closure_enter(doc);
            out.extend(self.closure_stale_issues(doc));
            out.extend(self.evaluated_entries_gone(doc, &self.track_drawn(doc)));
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
            let track = self.track_drawn(doc);
            blocked.extend(self.entries_gone((doc.as_str(), current.doc), &listed, &track, false));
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
