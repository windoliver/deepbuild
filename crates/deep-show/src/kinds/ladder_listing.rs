use std::collections::BTreeSet;

use deep_canvas::schedule::sha256_hex;
use serde_json::{json, Value};

use super::{ladder, ladder_files, ladder_skin, Corpus, Example, Planted};
use crate::hub::Hub;

const BODY_KIND: &str = "body@1.";

pub(crate) struct Held<'a> {
    pub(crate) example: &'a Example,
    pub(crate) name: &'a str,
    pub(crate) module: String,
    pub(crate) number: u32,
    pub(crate) lines: usize,
    pub(crate) uses: BTreeSet<String>,
    pub(crate) document: Value,
    pub(crate) programs: Vec<Vec<u8>>,
    pub(crate) packed: Vec<&'static [u8]>,
}

fn program_of(corpus: &Corpus, example: &Example, sha: &str) -> Option<Vec<u8>> {
    let beside = example.source.as_deref().and_then(|source| {
        let stem = source.rsplit_once('.').map_or(source, |(stem, _)| stem);
        corpus.bytes(&format!("{stem}.wasm"))
    });
    beside
        .filter(|bytes| sha256_hex(bytes) == sha)
        .or_else(|| deep_logic::first_party::asset(sha).map(<[u8]>::to_vec))
}

fn refusal(name: &str, lines: Option<usize>, what: String) -> Value {
    json!({"name": name, "lines": lines, "what": what})
}

pub(crate) fn held(corpus: &Corpus) -> (Vec<Held<'_>>, Vec<Value>) {
    let interfaces = ladder::interfaces();
    let mut kept = Vec::new();
    let mut refused = Vec::new();
    for example in &corpus.examples {
        let Some(l) = &example.ladder else { continue };
        let Some(named) = ladder::name(&l.name) else {
            let what = format!("{} is not named <module>_<number>_<idea>", l.name);
            refused.push(refusal(&l.name, None, what));
            continue;
        };
        let stored = corpus.bytes(&example.file);
        let Some(text) = stored.filter(|bytes| sha256_hex(bytes) == example.hash) else {
            let what = format!("{}'s stored document doesn't hash to its hash", l.name);
            refused.push(refusal(&l.name, None, what));
            continue;
        };
        let source = example.source.as_deref().and_then(|s| corpus.bytes(s));
        let lines = ladder::lines(&text) + source.as_deref().map_or(0, ladder::lines);
        if lines > ladder::LINE_LIMIT {
            let what = format!(
                "{} holds {lines} lines in its document and logic source, over the ladder's {}",
                l.name,
                ladder::LINE_LIMIT
            );
            refused.push(refusal(&l.name, Some(lines), what));
            continue;
        }
        let document: Value = serde_json::from_slice(&text).unwrap_or(Value::Null);
        let items = document["items"].as_object().into_iter().flatten();
        let programs: Vec<Vec<u8>> = items
            .filter(|(_, item)| item["kind"] == "logic@1")
            .filter_map(|(_, item)| {
                program_of(corpus, example, item["params"]["program"].as_str()?)
            })
            .collect();
        let uses = ladder::uses(&document, &programs, &interfaces);
        let mut hashes: BTreeSet<&str> = BTreeSet::new();
        crate::evidence::named(&document, &mut hashes);
        let packed = hashes
            .into_iter()
            .filter_map(deep_logic::first_party::asset)
            .collect();
        kept.push(Held {
            example,
            name: &l.name,
            module: named.module.to_string(),
            number: named.number,
            lines,
            uses,
            document,
            programs,
            packed,
        });
    }
    kept.sort_by(|a, b| (&a.module, a.number).cmp(&(&b.module, b.number)));
    (kept, refused)
}

pub(crate) fn parts(run: &Value) -> [(&'static str, &Value); 6] {
    let mode = &run["determinism"];
    [
        ("seek", &run["seek"]["verdict"]),
        ("golden", &run["golden"]["verdict"]),
        ("bot", &run["bot"]["verdict"]),
        ("logic.determinism", &mode["same_machine"]["verdict"]),
        ("cross_machine", &mode["cross_machine"]["verdict"]),
        ("web", &mode["web"]["verdict"]),
    ]
}

pub(super) fn blocked(ask: &str) -> Value {
    json!({"verdict": "BLOCKED", "ask": ask})
}

impl Hub<'_> {
    pub(super) fn ladder_row(&self, held: &Held<'_>) -> Value {
        let here = &self.startup.sealed.set_digest;
        let example = held.example;
        let written = example.ladder.as_ref().map(|l| &l.written_grade);
        let grade = match written {
            Some(g)
                if !g.is_null() && self.kinds_planted() == Some(Planted::LadderGradeAsWritten) =>
            {
                g.clone()
            }
            _ => json!(ladder::grade(held.uses.len())),
        };
        let mut row = json!({"hash": example.hash, "title": example.title, "steps": example.steps,
            "name": held.name, "grade": grade, "lines": held.lines});
        let runs = self.scenario.corpus_runs.iter().rev();
        let last = runs
            .clone()
            .find(|r| r["example"] == example.hash.as_str() && r["module_set"] == here.as_str());
        let Some(run) = last else {
            row["status"] = json!("not_run");
            row["verdict"] = json!("INCONCLUSIVE");
            row["reason"] = json!("no corpus run on this core's module-set digest");
            row["determinism"] = json!({"cross_machine": blocked(ladder::CROSS_MACHINE_ISSUE), "web": blocked(ladder::WEB_ISSUE)});
            return row;
        };
        let played = run["played"].as_u64().unwrap_or(0);
        row["played"] = json!(played);
        let mode = |key: &str, ask: &str| match &run["determinism"][key] {
            listed if listed["verdict"].is_string() => listed.clone(),
            _ => blocked(ask),
        };
        row["determinism"] = json!({"cross_machine": mode("cross_machine", ladder::CROSS_MACHINE_ISSUE), "web": mode("web", ladder::WEB_ISSUE)});
        let open: Vec<(&str, &Value)> = parts(run)
            .into_iter()
            .filter(|(_, v)| *v != "PASS")
            .collect();
        let by_exit = self.kinds_planted() == Some(Planted::VerifiedByExit) && run["exit"] == 0;
        let (status, verdict, reason) = if by_exit || (played >= example.steps && open.is_empty()) {
            ("verified", "PASS", None)
        } else if played < example.steps {
            let count = format!("{played} of {} steps", example.steps);
            (
                "unverified",
                "INCONCLUSIVE",
                Some(format!("its last corpus run played {count}")),
            )
        } else {
            let verdict = if open.iter().any(|(_, v)| *v == "FAIL") {
                "FAIL"
            } else if open.iter().any(|(_, v)| *v == "BLOCKED") {
                "BLOCKED"
            } else {
                "INCONCLUSIVE"
            };
            let named: Vec<String> = open
                .iter()
                .map(|(part, v)| format!("{part} reads {}", v.as_str().unwrap_or("nothing")))
                .collect();
            (
                "unverified",
                verdict,
                Some(format!("its last corpus run's {}", named.join(", "))),
            )
        };
        row["status"] = json!(status);
        row["verdict"] = json!(verdict);
        if let Some(reason) = reason {
            row["reason"] = json!(reason);
        }
        row
    }

    pub(super) fn kinds_coverage(&self) -> Value {
        let set = &self.startup.sealed.set_digest;
        let Some(corpus) = self.corpus() else {
            return json!({"module_set": set, "verdict": "FAIL", "uncovered": [], "modules": [], "entries": []});
        };
        let (held, _) = held(&corpus);
        let by_number = self.kinds_planted() == Some(Planted::LadderSmallestByNumber);
        let mut counted = BTreeSet::new();
        let mut modules = Vec::new();
        for module in &self.startup.sealed.modules {
            let (state, issue) = ladder::module_state(&module.name, &corpus.batches);
            if state == "counted" {
                counted.insert(module.name.as_str());
            }
            let mut row = json!({"name": module.name, "state": state});
            if let Some(issue) = issue {
                row["issue"] = json!(issue);
            }
            modules.push(row);
        }
        let listing = self.kinds_listing();
        let kind_rows = listing.rows.iter().filter(|row| row["name"] == "kind@1");
        let mut named: Vec<(String, &str)> = kind_rows
            .flat_map(|row| row["entries"].as_array().into_iter().flatten())
            .filter(|e| {
                e["available"] == true && e["module"].as_str().is_some_and(|m| counted.contains(m))
            })
            .filter_map(|e| Some((e["name"].as_str()?.to_string(), "kind")))
            .collect();
        for (interface, exports) in ladder::interfaces() {
            named.extend(
                exports
                    .iter()
                    .map(|e| (format!("{interface}.{e}"), "export")),
            );
        }
        let mut uncovered = Vec::new();
        let mut entries = Vec::new();
        for (entry, of) in named {
            let users: Vec<&Held<'_>> = held.iter().filter(|h| h.uses.contains(&entry)).collect();
            let smallest = users
                .iter()
                .min_by_key(|h| (if by_number { 0 } else { h.lines }, h.number, h.name))
                .map(|h| h.name);
            let mut examples: Vec<&str> = users.iter().map(|h| h.name).collect();
            examples.sort_unstable();
            if users.is_empty() {
                uncovered.push(entry.clone());
            }
            entries.push(
                json!({"entry": entry, "of": of, "examples": examples, "smallest": smallest}),
            );
        }
        let verdict = if uncovered.is_empty() { "PASS" } else { "FAIL" };
        json!({"module_set": set, "verdict": verdict, "uncovered": uncovered, "modules": modules, "entries": entries})
    }

    pub(super) fn kinds_part_coverage(&self, part: &str) -> Value {
        let Some((_, issue)) = ladder::PARTS.iter().find(|(m, _)| *m == part) else {
            let names: Vec<&str> = ladder::PARTS.iter().map(|(m, _)| *m).collect();
            let how = format!("Give part as one of {}.", names.join(", "));
            return super::refused("enum", "/part", &how, part);
        };
        let set = &self.startup.sealed.set_digest;
        let corpus = self.corpus();
        let (held, _) = corpus.as_ref().map(held).unwrap_or_default();
        let own = |held: &Held<'_>| -> BTreeSet<String> {
            let document = &held.document;
            let tables = [&document["controls"], &document["items"]];
            let all = tables.into_iter().filter_map(Value::as_object).flatten();
            let kinds = all.filter_map(|(_, v)| v["kind"].as_str().map(str::to_string));
            let worlds = document["worlds"].as_object().into_iter().flatten();
            let bodies = worlds.flat_map(|(_, w)| w["bodies"].as_object().into_iter().flatten());
            let body_kinds =
                bodies.filter_map(|(_, b)| Some(format!("{BODY_KIND}{}", b["kind"].as_str()?)));
            let skin = (part == ladder_skin::SKIN).then(|| {
                let files = ladder_files::named(document);
                let read = |sha: &str| {
                    let file = files.iter().find(|(named, _)| named == sha);
                    file.map(|(_, bytes)| bytes.to_vec())
                };
                ladder_skin::uses(document, &read)
            });
            kinds
                .chain(body_kinds)
                .chain(skin.into_iter().flatten())
                .collect()
        };
        let users: Vec<(&Held<'_>, BTreeSet<String>)> = held
            .iter()
            .filter(|h| h.module == part)
            .map(|h| (h, own(h)))
            .collect();
        let listing = self.kinds_listing();
        let registries = [deep_canvas_input::kit::REGISTRY, "kind@1"];
        let rows = listing.rows.iter().filter(|row| {
            row["name"]
                .as_str()
                .is_some_and(|name| registries.contains(&name))
        });
        let modules = listing.header["modules"].as_array().into_iter().flatten();
        let body_kinds = modules
            .filter(|m| m["name"] == part)
            .flat_map(|m| m["lists"].as_array().into_iter().flatten())
            .filter_map(|e| e["name"].as_str())
            .filter(|name| name.starts_with(BODY_KIND));
        let skin = (part == ladder_skin::SKIN).then(ladder_skin::features);
        let named: BTreeSet<&str> = rows
            .flat_map(|row| row["entries"].as_array().into_iter().flatten())
            .filter(|e| e["available"] == true && e["module"] == part)
            .filter_map(|e| e["name"].as_str())
            .chain(body_kinds)
            .chain(skin.into_iter().flatten())
            .collect();
        let mut uncovered = Vec::new();
        let mut entries = Vec::new();
        for entry in named {
            let mut using: Vec<&Held<'_>> = users
                .iter()
                .filter(|(_, uses)| uses.contains(entry))
                .map(|(h, _)| *h)
                .collect();
            let smallest = using
                .iter()
                .min_by_key(|h| (h.lines, h.number))
                .map(|h| h.name);
            using.sort_by_key(|h| h.name);
            let examples: Vec<&str> = using.iter().map(|h| h.name).collect();
            if examples.is_empty() {
                uncovered.push(entry);
            }
            entries.push(json!({"entry": entry, "examples": examples, "smallest": smallest}));
        }
        let verdict = match (entries.is_empty(), uncovered.is_empty()) {
            (true, _) => "BLOCKED",
            (false, true) => "PASS",
            (false, false) => "FAIL",
        };
        json!({"module_set": set, "part": part, "issue": issue, "verdict": verdict,
            "uncovered": uncovered, "entries": entries})
    }
}
