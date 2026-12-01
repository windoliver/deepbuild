use std::borrow::Cow;
use std::collections::BTreeMap;
use std::time::Instant;

use deep_canvas::changes::{
    changes_since, held_in, layers_written_by, Bound, Change, Outside, CHANGED_OUTSIDE, KIND,
};
use serde_json::{json, Value};

use crate::hub::{Claim, Hub, Requirement, Via};
use crate::shared::Owners;

const BY_WORKING_AGENT: &str = "agent";

struct Input<'c> {
    since: &'c str,
    within: Vec<String>,
    refuses_created: bool,
}

enum Base<'h> {
    Held(Cow<'h, Value>, Option<Cow<'h, Owners>>),
    Gone(Option<u64>),
}

struct Read {
    issues: Vec<Value>,
    results: Vec<Value>,
    lists: [Vec<String>; 4],
}

fn refusal(path: &str, why: &str) -> Value {
    json!({"code": "bad_input", "kind": KIND, "path": path, "why": why})
}

fn parse(check: &Value) -> Result<Input<'_>, Value> {
    if check["by"] == BY_WORKING_AGENT {
        let why = "the working agent's session wrote this bound; `since`, `within` and `created` come from the definition alone";
        return Err(
            json!({"code": "bound_edited", "kind": KIND, "path": "within", "by": BY_WORKING_AGENT, "why": why}),
        );
    }
    let since = check["since"]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| refusal("since", "a revision hash"))?;
    let within: Vec<String> = check["within"]
        .as_array()
        .and_then(|names| {
            names
                .iter()
                .map(|n| n.as_str().map(str::to_string))
                .collect()
        })
        .ok_or_else(|| refusal("within", "a list of IDs and collections"))?;
    let refuses_created = match check["created"].as_str() {
        Some("allow") => false,
        Some("refuse") => true,
        _ => return Err(refusal("created", "allow or refuse")),
    };
    Ok(Input {
        since,
        within,
        refuses_created,
    })
}

fn issue_of(doc: &str, outside: Outside) -> Value {
    let (what, fix) = match outside.change {
        Change::Changed => (
            "the entry changed since the bound's revision, and the bound doesn't name it",
            "Set the entry back to what it held at the bound's revision; a change the task needs there is the definition's to allow.",
        ),
        Change::Removed => (
            "the entry was removed since the bound's revision, and the bound doesn't name it",
            "Create the entry again as it was at the bound's revision; a removal the task needs is the definition's to allow.",
        ),
        Change::Created => (
            "the entry was created since the bound's revision, and the bound refuses new entries",
            "Remove the entry; a new entry the task needs is the definition's to allow.",
        ),
    };
    let mut issue = json!({"check": KIND, "code": CHANGED_OUTSIDE, "severity": "error", "doc": doc,
                           "ids": [outside.id], "path": outside.path, "actual": outside.change.name(),
                           "what": what, "fix": fix});
    if let Some(ops) = outside.fix_ops {
        issue["fix_ops"] = Value::Array(ops);
    }
    issue
}

impl Hub<'_> {
    pub(crate) fn document_changes_runs(&self, c: &Claim) -> BTreeMap<String, Value> {
        let named = c.requirements.iter().filter(|r| r.check["kind"] == KIND);
        named
            .map(|r| (r.id.clone(), self.document_changes_row(c, r)))
            .collect()
    }

    fn document_changes_row(&self, c: &Claim, r: &Requirement) -> Value {
        let started = Instant::now();
        let read = parse(&r.check)
            .map_err(|refused| ("INVALID", vec![refused]))
            .and_then(|input| self.changes_read(c, &input));
        let mut row = json!({"id": r.id, "kind": KIND, "machines": "any", "determinism": "exact", "issues": []});
        match read {
            Ok(read) => {
                row["result"] = json!(if read.issues.is_empty() {
                    "PASS"
                } else {
                    "FAIL"
                });
                row["issues"] = Value::Array(read.issues);
                row["results"] = Value::Array(read.results);
                let [changed, created, removed, unchanged] = read.lists;
                row["changed"] = json!(changed);
                row["created"] = json!(created);
                row["removed"] = json!(removed);
                row["unchanged"] = json!(unchanged);
            }
            Err((result, blocked)) => {
                row["result"] = json!(result);
                row["blocked"] = Value::Array(blocked);
            }
        }
        row["timing"] = json!({"check_ms": started.elapsed().as_secs_f64() * 1000.0});
        row
    }

    fn changes_read(
        &self,
        c: &Claim,
        input: &Input<'_>,
    ) -> Result<Read, (&'static str, Vec<Value>)> {
        let Some((writer, _)) = self.writer(&Via::Mcp(Some(c.session.clone()))) else {
            let none = json!({"code": "no_session", "kind": KIND, "session": c.session});
            return Err(("BLOCKED", vec![none]));
        };
        let writer = writer.text();
        let kinds = self.startup.sealed.kinds();
        let bound = Bound {
            within: &input.within,
            refuses_created: input.refuses_created,
        };
        let mut read = Read {
            issues: Vec::new(),
            results: Vec::new(),
            lists: Default::default(),
        };
        let (mut based, mut gone) = (false, Vec::new());
        for doc in &c.deliverables {
            let Some(current) = self.current_of(doc) else {
                continue;
            };
            let (since, owners_since) = match self.revision_hashed(doc, input.since) {
                Base::Held(since, owners) => (since, owners),
                Base::Gone(rev) => {
                    gone.push(
                        json!({"code": "asset_missing", "kind": KIND, "doc": doc, "path": "since",
                                     "revision": input.since, "rev": rev}),
                    );
                    continue;
                }
            };
            based = true;
            let owners_now = self.shared.get(doc).map(|shared| &shared.owners);
            let (layers_since, layers_now) = (
                layers_written_by(&since, &writer),
                layers_written_by(current.doc, &writer),
            );
            let found = changes_since(
                &since,
                current.doc,
                &held_in(&layers_since, owners_since.as_deref()),
                &held_in(&layers_now, owners_now),
                &kinds,
                &bound,
            );
            let found = found.map_err(|e| {
                let unread = json!({"code": "not_run", "kind": KIND, "doc": doc, "path": e.path, "why": e.what});
                ("BLOCKED", vec![unread])
            })?;
            for (id, path) in found.first_paths {
                read.results
                    .push(json!({"doc": doc, "id": id, "path": path}));
            }
            let diff = found.diff;
            for (list, ids) in read.lists.iter_mut().zip([
                diff.changed,
                diff.created,
                diff.removed,
                diff.unchanged,
            ]) {
                list.extend(ids);
            }
            read.issues
                .extend(found.outside.into_iter().map(|o| issue_of(doc, o)));
        }
        if !based {
            return Err(("BLOCKED", gone));
        }
        for list in &mut read.lists {
            list.sort();
        }
        Ok(read)
    }

    fn revision_hashed(&self, doc: &str, hash: &str) -> Base<'_> {
        if let Some(shared) = self.shared.get(doc) {
            let sealed = &self.startup.sealed;
            let at = (0..shared.revs.len()).find(|k| shared.hash(*k, sealed) == hash);
            return match at {
                Some(k) => {
                    let (document, owners) = shared.at(k);
                    Base::Held(document, Some(owners))
                }
                None => Base::Gone(None),
            };
        }
        let rows = self.revisions.get(doc).into_iter().flatten();
        let held = rows
            .filter(|row| row.state != "refused")
            .find(|row| row.hash == hash);
        match held {
            Some(row) => Base::Held(Cow::Borrowed(&row.doc), None),
            None => {
                let mut recorded = self.scenario.recorded.get(doc).into_iter().flatten();
                Base::Gone(recorded.find_map(|r| r.rev_hashed(hash)))
            }
        }
    }
}
