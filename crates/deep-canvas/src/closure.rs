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
    pub made_from: Vec<Input>,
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
            first.made_from.append(&mut later.made_from);
            first.made_from.sort();
            first.made_from.dedup();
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
            if e.role == JOB_OUTPUT {
                let inputs = e.made_from.iter();
                row["made_from"] = inputs
                    .map(|i| json!({"name": i.name, "sha256": i.sha256}))
                    .collect();
            }
            row
        })
        .collect();
    let bytes: u64 = entries.iter().map(|e| e.bytes).sum();
    json!({"doc": doc, "rev": rev, "entries": rows, "count": entries.len(), "bytes": bytes})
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
                e.made_from.iter().any(|i| {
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
            .partition(|e| e.made_from.iter().any(|i| unrun.contains(i.name.as_str())));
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
        for input in &entry.made_from {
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
            made_from: Vec::new(),
        }
    }

    fn made(name: &str, sha: &str, input: &str, was: &str) -> Entry {
        Entry {
            made_from: vec![Input {
                name: input.into(),
                sha256: was.into(),
            }],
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
    fn a_changed_source_marks_every_output_of_a_cycle_it_feeds() {
        let mut fed = made("b", "b1", "a", "a1");
        fed.made_from.extend(made("b", "b1", "src", "s1").made_from);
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
