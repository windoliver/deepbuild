use std::collections::{BTreeMap, BTreeSet};

use serde_json::{json, Value};

pub const KIND: &str = "document.closure";
pub const DESCRIPTION: &str = "Compares what the revision needs to evaluate with its closure listing, or with the one listing names: an asset, a pack version or a job's output the listing lacks is raised by its role and its hash.";
pub const UNLISTED: &str = "document.closure_unlisted";
pub const STALE: &str = "derived_stale";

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
    entries.dedup_by(|later, first| later.role == first.role && later.sha256 == first.sha256);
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

pub fn made_from(listing: &Value, name: &str, sha256: &str) -> Option<Vec<Input>> {
    let rows = listing["entries"].as_array()?;
    let kept = rows
        .iter()
        .find(|e| e["role"] == JOB_OUTPUT && e["name"] == name && e["sha256"] == sha256)?;
    let inputs = kept["made_from"].as_array()?.iter();
    inputs
        .map(|i| {
            Some(Input {
                name: i["name"].as_str()?.to_string(),
                sha256: i["sha256"].as_str()?.to_string(),
            })
        })
        .collect()
}

pub fn stale(
    entries: &[Entry],
    held: &BTreeMap<String, String>,
    follows_outputs: bool,
) -> Vec<Stale> {
    let mut waiting: Vec<&Entry> = entries.iter().filter(|e| e.role == JOB_OUTPUT).collect();
    let (mut marked, mut out) = (BTreeSet::new(), Vec::new());
    while !waiting.is_empty() {
        let unread: BTreeSet<&str> = waiting.iter().map(|e| e.name.as_str()).collect();
        let (later, ready): (Vec<&Entry>, Vec<&Entry>) = waiting
            .into_iter()
            .partition(|e| e.made_from.iter().any(|i| unread.contains(i.name.as_str())));
        if ready.is_empty() {
            break;
        }
        for entry in ready {
            for input in &entry.made_from {
                let Some(now) = held.get(&input.name) else {
                    continue;
                };
                let through = follows_outputs && marked.contains(input.name.as_str());
                if *now == input.sha256 && !through {
                    continue;
                }
                marked.insert(entry.name.as_str());
                out.push(Stale {
                    entry: entry.name.clone(),
                    input: input.name.clone(),
                    was: input.sha256.clone(),
                    now: now.clone(),
                });
            }
        }
        waiting = later;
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
    fn a_listing_gives_back_what_each_output_was_made_from() {
        let listed = listing("doc", 1, &[made("out", "bb", "src", "aa")]);
        let inputs = made_from(&listed, "out", "bb");
        assert_eq!(inputs, Some(made("out", "bb", "src", "aa").made_from));
        assert_eq!(made_from(&listed, "out", "cc"), None);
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
