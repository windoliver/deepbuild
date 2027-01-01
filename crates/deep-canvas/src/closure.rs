use std::collections::{BTreeMap, BTreeSet};

use serde_json::{json, Value};

pub const KIND: &str = "document.closure";
pub const DESCRIPTION: &str = "Compares what the revision needs to evaluate with its closure listing, or with the one listing names: an asset, a pack version or a job's output the listing lacks is raised by its role and its hash, and an output made from an input that has changed since is raised as derived_stale.";
pub const UNLISTED: &str = "document.closure_unlisted";
pub const STALE: &str = "derived_stale";
pub const MADE_FROM_UNKNOWN: &str = "made_from_unknown";

pub const ASSET: &str = "asset";
pub const PACK: &str = "pack";
pub const JOB_OUTPUT: &str = "job_output";

#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Input {
    pub name: String,
    pub sha256: String,
}

#[derive(Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Entry {
    pub role: &'static str,
    pub sha256: String,
    pub name: String,
    pub bytes: u64,
    pub made_from: Option<Vec<Input>>,
}

impl Entry {
    fn inputs(&self) -> impl Iterator<Item = &Input> {
        self.made_from.iter().flatten()
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Stale {
    pub entry: String,
    pub input: String,
    pub was: String,
    pub now: String,
}

pub fn distinct(mut entries: Vec<Entry>) -> Vec<Entry> {
    let made: BTreeSet<String> = entries
        .iter()
        .filter(|e| e.role == JOB_OUTPUT)
        .map(|e| e.sha256.clone())
        .collect();
    entries.retain(|e| e.role != ASSET || !made.contains(&e.sha256));
    entries.sort();
    entries.dedup_by(|later, first| {
        let same = later.role == first.role && later.sha256 == first.sha256;
        if same {
            let both = first.made_from.take().zip(later.made_from.take());
            first.made_from = both.map(|(mut inputs, more)| {
                inputs.extend(more);
                inputs.sort();
                inputs.dedup();
                inputs
            });
        }
        same
    });
    entries
}

pub fn listing(doc: &str, rev: u64, entries: &[Entry]) -> Value {
    let rows: Vec<Value> = entries
        .iter()
        .map(|e| {
            let mut row =
                json!({"role": e.role, "name": e.name, "sha256": e.sha256, "bytes": e.bytes});
            if let Some(inputs) = &e.made_from {
                let named = inputs.iter();
                row["made_from"] = named
                    .map(|i| json!({"name": i.name, "sha256": i.sha256}))
                    .collect();
            }
            row
        })
        .collect();
    let bytes: u64 = entries.iter().map(|e| e.bytes).sum();
    json!({"doc": doc, "rev": rev, "entries": rows, "count": entries.len(), "bytes": bytes})
}

pub fn listed_inputs(row: &Value) -> Option<Vec<Input>> {
    let input = |i: &Value| {
        Some(Input {
            name: i["name"].as_str()?.to_string(),
            sha256: i["sha256"].as_str()?.to_string(),
        })
    };
    row["made_from"].as_array()?.iter().map(input).collect()
}

pub fn is_listing_of(doc: &str, read: &Value) -> bool {
    let Some(rows) = read["entries"].as_array() else {
        return false;
    };
    let whole = |row: &Value| {
        let named = ["role", "name", "sha256"];
        named.iter().all(|field| row[*field].is_string()) && row["bytes"].is_u64()
    };
    read["doc"] == *doc
        && read["rev"].is_u64()
        && read["bytes"].is_u64()
        && read["count"].as_u64() == Some(rows.len() as u64)
        && rows.iter().all(whole)
}

pub fn unlisted<'e>(needed: &'e [Entry], listing: &Value) -> Vec<&'e Entry> {
    let rows = listing["entries"].as_array();
    let listed: BTreeSet<(&str, &str)> = rows
        .into_iter()
        .flatten()
        .filter_map(|e| Some((e["role"].as_str()?, e["sha256"].as_str()?)))
        .collect();
    needed
        .iter()
        .filter(|e| !listed.contains(&(e.role, e.sha256.as_str())))
        .collect()
}

fn changed_names<'e>(
    outputs: &[&'e Entry],
    held: &BTreeMap<String, String>,
    follows_outputs: bool,
) -> BTreeSet<&'e str> {
    let mut changed: BTreeSet<&str> = BTreeSet::new();
    loop {
        let more: Vec<&str> = outputs
            .iter()
            .filter(|e| !changed.contains(e.name.as_str()))
            .filter(|e| {
                e.inputs().any(|i| {
                    let now = held.get(&i.name);
                    now.is_some_and(|now| *now != i.sha256)
                        || (follows_outputs && changed.contains(i.name.as_str()))
                })
            })
            .map(|e| e.name.as_str())
            .collect();
        if more.is_empty() {
            return changed;
        }
        changed.extend(more);
    }
}

fn in_run_order(mut waiting: Vec<&Entry>) -> Vec<&Entry> {
    let mut out = Vec::new();
    while !waiting.is_empty() {
        let unrun: BTreeSet<&str> = waiting.iter().map(|e| e.name.as_str()).collect();
        let (later, ready): (Vec<&Entry>, Vec<&Entry>) = waiting
            .into_iter()
            .partition(|e| e.inputs().any(|i| unrun.contains(i.name.as_str())));
        let in_a_cycle = ready.is_empty();
        out.extend(ready);
        if in_a_cycle {
            out.extend(later);
            break;
        }
        waiting = later;
    }
    out
}

pub fn stale(
    entries: &[Entry],
    held: &BTreeMap<String, String>,
    follows_outputs: bool,
) -> Vec<Stale> {
    let outputs: Vec<&Entry> = entries.iter().filter(|e| e.role == JOB_OUTPUT).collect();
    let changed = changed_names(&outputs, held, follows_outputs);
    let mut out = Vec::new();
    for entry in in_run_order(outputs) {
        for input in entry.inputs() {
            let Some(now) = held.get(&input.name) else {
                continue;
            };
            let through = follows_outputs && changed.contains(input.name.as_str());
            if *now != input.sha256 || through {
                out.push(Stale {
                    entry: entry.name.clone(),
                    input: input.name.clone(),
                    was: input.sha256.clone(),
                    now: now.clone(),
                });
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(role: &'static str, sha: &str, name: &str) -> Entry {
        Entry {
            role,
            sha256: sha.into(),
            name: name.into(),
            bytes: 3,
            made_from: None,
        }
    }

    fn made(name: &str, sha: &str, input: &str, was: &str) -> Entry {
        Entry {
            made_from: Some(vec![Input {
                name: input.into(),
                sha256: was.into(),
            }]),
            ..entry(JOB_OUTPUT, sha, name)
        }
    }

    fn stale_names(entries: &[Entry], held: &[(&str, &str)]) -> Vec<String> {
        let held = held.iter().map(|(n, s)| (n.to_string(), s.to_string()));
        let marks = stale(entries, &held.collect(), true);
        marks.into_iter().map(|m| m.entry).collect()
    }

    #[test]
    fn one_content_named_twice_is_one_entry_and_a_job_output_is_no_asset() {
        let entries = distinct(vec![
            entry(ASSET, "bb", "items/b/params/src"),
            entry(ASSET, "bb", "img"),
            entry(ASSET, "aa", "items/a/params/sha256"),
            entry(JOB_OUTPUT, "aa", "made"),
        ]);
        assert_eq!(
            entries,
            vec![entry(ASSET, "bb", "img"), entry(JOB_OUTPUT, "aa", "made")]
        );
        let listed = listing("doc", 4, &entries);
        assert_eq!(listed["count"], 2);
        assert_eq!(listed["bytes"], 6);
        assert_eq!(listed["rev"], 4);
    }

    #[test]
    fn only_a_whole_listing_of_the_same_document_is_its_listing() {
        let whole = listing("doc", 4, &[entry(ASSET, "aa", "img")]);
        assert!(is_listing_of("doc", &whole));
        assert!(!is_listing_of("another", &whole));
        for field in ["doc", "rev", "entries", "count", "bytes"] {
            let mut part = whole.clone();
            part[field] = Value::Null;
            assert!(!is_listing_of("doc", &part), "{field}");
        }
        let mut miscounted = whole.clone();
        miscounted["count"] = json!(2);
        assert!(!is_listing_of("doc", &miscounted));
        assert!(!is_listing_of("doc", &json!({"title": "a document"})));
    }

    #[test]
    fn an_entry_the_listing_lacks_is_unlisted_by_role_and_hash() {
        let needed = vec![entry(ASSET, "aa", "img"), entry(PACK, "aa", "acme/p@1.0.0")];
        let listed =
            json!({"entries": [{"role": "asset", "name": "other", "sha256": "aa", "bytes": 3}]});
        assert_eq!(unlisted(&needed, &listed), vec![&needed[1]]);
    }

    #[test]
    fn two_outputs_of_one_content_are_one_entry_made_from_both_inputs() {
        let two = vec![made("a", "bb", "x", "x1"), made("b", "bb", "y", "y1")];
        let held = [("a", "bb"), ("b", "bb"), ("x", "x1"), ("y", "y2")];
        assert_eq!(stale_names(&two, &held), ["b"]);
        let listed = listing("doc", 1, &distinct(two));
        assert_eq!(listed["count"], 1);
        assert_eq!(
            listed["entries"][0]["made_from"],
            json!([{"name": "x", "sha256": "x1"}, {"name": "y", "sha256": "y1"}])
        );
    }

    #[test]
    fn a_listing_gives_back_the_inputs_it_was_made_with_and_none_for_an_unknown_output() {
        let known = made("a", "aa", "x", "x1");
        let unknown = entry(JOB_OUTPUT, "bb", "b");
        let listed = listing("doc", 1, &[known, unknown]);
        let inputs = [0, 1].map(|k| listed_inputs(&listed["entries"][k]));
        assert_eq!(inputs, [made("a", "aa", "x", "x1").made_from, None]);
        let of_one_content = vec![made("a", "bb", "x", "x1"), entry(JOB_OUTPUT, "bb", "b")];
        assert_eq!(distinct(of_one_content)[0].made_from, None);
    }

    #[test]
    fn a_changed_source_marks_every_output_of_a_cycle_it_feeds() {
        let from = |entry: Entry| entry.made_from.unwrap_or_default();
        let fed = Entry {
            made_from: Some(
                [("a", "a1"), ("src", "s1")]
                    .into_iter()
                    .flat_map(|(input, was)| from(made("b", "b1", input, was)))
                    .collect(),
            ),
            ..entry(JOB_OUTPUT, "b1", "b")
        };
        let cycle = [made("a", "a1", "b", "b1"), fed];
        let held = [("a", "a1"), ("b", "b1"), ("src", "s1")];
        assert!(stale_names(&cycle, &held).is_empty());
        let held = [("a", "a1"), ("b", "b1"), ("src", "s2")];
        assert_eq!(stale_names(&cycle, &held), ["a", "b", "b"]);
    }

    #[test]
    fn a_changed_source_marks_every_output_after_it_in_the_order_the_jobs_run() {
        let chain = |a: [&str; 2], b: [&str; 2], c: [&str; 2]| {
            [
                made("a_last", c[0], "m_mid", c[1]),
                made("m_mid", b[0], "z_first", b[1]),
                made("z_first", a[0], "src", a[1]),
            ]
        };
        let before = chain(["f1", "s1"], ["m1", "f1"], ["l1", "m1"]);
        let held = [("src", "s1"), ("z_first", "f1"), ("m_mid", "m1")];
        assert!(stale_names(&before, &held).is_empty());
        let held = [("src", "s2"), ("z_first", "f1"), ("m_mid", "m1")];
        let marked = stale_names(&before, &held);
        assert_eq!(marked, ["z_first", "m_mid", "a_last"]);
        let first_ran = chain(["f2", "s2"], ["m1", "f1"], ["l1", "m1"]);
        let held = [("src", "s2"), ("z_first", "f2"), ("m_mid", "m1")];
        assert_eq!(stale_names(&first_ran, &held), ["m_mid", "a_last"]);
    }
}
