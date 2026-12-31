use std::collections::BTreeSet;

use serde_json::{json, Value};

pub const KIND: &str = "document.closure";
pub const DESCRIPTION: &str = "Compares what the revision needs to evaluate with its closure listing, or with the one listing names: an asset, a pack version or a job's output the listing lacks is raised by its role and its hash.";
pub const UNLISTED: &str = "document.closure_unlisted";

pub const ASSET: &str = "asset";
pub const PACK: &str = "pack";
pub const JOB_OUTPUT: &str = "job_output";

#[derive(Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Entry {
    pub role: &'static str,
    pub sha256: String,
    pub name: String,
    pub bytes: u64,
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
        .map(|e| json!({"role": e.role, "name": e.name, "sha256": e.sha256, "bytes": e.bytes}))
        .collect();
    let bytes: u64 = entries.iter().map(|e| e.bytes).sum();
    json!({"doc": doc, "rev": rev, "entries": rows, "count": entries.len(), "bytes": bytes})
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

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(role: &'static str, sha: &str, name: &str) -> Entry {
        Entry {
            role,
            sha256: sha.into(),
            name: name.into(),
            bytes: 3,
        }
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
}
