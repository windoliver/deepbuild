//! Issue #403: a verdict on a claim whose deliverables are documents (canvas primitives: What
//! holds a document to its rules, Check input; technical design: Document check, What done
//! means). Each requirement of the claim's definition is one check input, whose `kind` is read
//! against the document check registry: `document.validate` runs the core's check, a kind a
//! canvas module in the build registers runs that module's, and a kind no module registers is
//! BLOCKED with `module_missing` naming the kind and its module, never PASS and never skipped.
//! An item of a kind the build doesn't know blocks the checks of its document, naming the kind.
//! The verdict's key names each deliverable's revision by hash, so any writer's patch that makes
//! a new revision leaves it stale, as a new commit would.

use std::collections::{BTreeMap, BTreeSet};

use deep_canvas::document::{check_packed, Issue, Notice, CHECK};
use deep_canvas::registry::{Raised, CORE_CHECK_KINDS};
use deep_canvas_media::profiles::MIX_LOUDNESS;
use serde_json::{json, Map, Value};

use crate::hub::{Hub, Planted, Requirement, Show};
use crate::kit::catalog::fix_of;
use crate::{evidence::keep_pictures, shared::knows};

mod certainty;
mod changes;
mod missing;
mod stylized;
use missing::{blocked_rows, missing_packs, missing_rows};

/// A document the hub holds, at its current revision.
pub(crate) struct Current<'h> {
    pub(crate) rev: u64,
    pub(crate) hash: &'h str,
    pub(crate) doc: &'h Value,
}

/// #405: a determinism check's canonical renders' wall time and their pixel hashes', in ms.
#[derive(Clone, Copy, Debug, Default)]
struct Timing {
    render_ms: f64,
    hash_ms: f64,
}

/// The core's honest-numbers check kind (canvas primitives: Honest numbers, the check).
const HONEST: &str = "honest_numbers";
const HIDDEN_CLAMP: &str = "hidden_clamp";

/// The core's determinism check kind (Check input).
const DETERMINISM: &str = "document.determinism";
/// The core's check of pack kinds' rules (#202).
const KIND_RULES: &str = "kind_rules";
const PLUGIN_CHECK_KINDS: [(&str, &str); 1] = [("asset.import", "deepbuild/asset-tools")];

/// The verdicts a claim can get, worst first: the claim's is the worst of its requirements'.
const WORST_FIRST: [&str; 5] = ["INVALID", "BLOCKED", "FAIL", "INCONCLUSIVE", "PASS"];

fn unread(
    out: deep_canvas::registry::Report,
    why: Value,
    blocked: &mut Vec<Value>,
    results: &mut Vec<Value>,
) -> deep_canvas::registry::Report {
    if out.raised.iter().any(|(_, r, _)| r.severity == "error") {
        results.push(json!({"unread": why}));
    } else {
        blocked.push(why);
    }
    out
}

/// The items of a kind this build doesn't know among `notices`, by kind: the check's
fn unknown_by_kind(notices: &[Notice], particles: bool, into: &mut BTreeMap<String, Vec<String>>) {
    for n in notices.iter().filter(|n| n.code == "unknown_kind") {
        let kind = n.actual.as_str().unwrap_or_default();
        if knows(kind) || (particles && kind == "particles@1") {
            continue;
        }
        let ids = into.entry(kind.to_string()).or_default();
        for id in &n.ids {
            if !ids.contains(id) {
                ids.push(id.clone());
            }
        }
    }
}

/// The items of a kind this build doesn't know, and the instances of a pack it lacks (#1958),
/// which the check skipped (sorted).
pub fn unknown_items(notices: &[Notice]) -> Vec<String> {
    let mut by_kind = BTreeMap::new();
    unknown_by_kind(notices, false, &mut by_kind);
    let mut ids: Vec<String> = by_kind.into_values().flatten().collect();
    ids.extend(missing_packs(notices).flat_map(|n| n.ids.iter().cloned()));
    ids.sort();
    ids.dedup();
    ids
}

/// `doc` without the items `skipped`: what the frame evaluates and draws, so the rest of a
/// document still draws around an item of a kind this build doesn't know.
pub fn without(doc: &Value, skipped: &[String]) -> Value {
    if skipped.is_empty() {
        return doc.clone();
    }
    let mut out = doc.clone();
    if let Some(Value::Object(items)) = out.get_mut("items") {
        for id in skipped {
            items.remove(id);
        }
    }
    out
}

/// A requirement's row, decided.
fn done(mut row: Map<String, Value>, result: &str, blocked: Vec<Value>) -> Value {
    row.insert("result".into(), json!(result));
    if !blocked.is_empty() {
        row.insert("blocked".into(), Value::Array(blocked));
    }
    Value::Object(row)
}

fn list_of(v: &Value) -> Vec<Value> {
    v.as_array().cloned().unwrap_or_default()
}

impl<'a> Hub<'a> {
    /// #2450's planted check, by the scenario's `planted`: `issues` less each refusal of a 3D
    /// axis's title that names an item of `doc`, which the data module's check refuses for
    /// every kind but a vector.
    pub fn plant_axis_titles(&self, doc: &Value, issues: &mut Vec<Issue>) {
        let name = deep_canvas_marks::axes3d::TAKES_ANY_KIND;
        if self.scenario.module_planted.as_deref() != Some(name) {
            return;
        }
        let names_item = |path: &str| {
            let named = doc.pointer(&format!("/{path}")).and_then(Value::as_str);
            named.is_some_and(|id| doc.get("items").is_some_and(|i| i.get(id).is_some()))
        };
        issues.retain(|i| {
            !(i.code == "bad_axis" && i.path.contains("/params/titles/") && names_item(&i.path))
        });
    }

    /// What blocks a `deep show --check`'s claim on this revision: the items of a kind the
    /// build doesn't know, when the claim names the document among its deliverables. Outside a
    /// claim they stay notices (#389).
    pub fn blocked_in_claim(&self, show: &Show, notices: &[Notice]) -> Vec<Value> {
        // A check of a document touches every item, so a pack version it lacks blocks it, claim
        // or not (#1958).
        let mut rows = if show.check {
            missing_rows(notices)
        } else {
            Vec::new()
        };
        let in_claim = show.check
            && show
                .claim
                .as_ref()
                .and_then(|h| self.scenario.claims.get(h))
                .is_some_and(|c| c.deliverables.contains(&show.doc));
        if !in_claim || self.planted(Planted::ChecksSkipUnknownKind) {
            return rows;
        }
        let mut by_kind = BTreeMap::new();
        unknown_by_kind(notices, false, &mut by_kind);
        rows.extend(blocked_rows(by_kind));
        rows
    }

    /// What a canvas module this build lacks blocks in a `deep show --check` whose claim names
    /// the document (#1162): each item of a kind that module evaluates is kept as written and
    /// never drawn, as an unknown kind's is (#403), and blocks the claim naming its kind; the
    /// rest still draws. The module's own `requires` entry stops refusing once its items are set
    /// apart. Outside such a claim the document is refused with `module_missing` (#305).
    pub fn missing_in_claim(
        &self,
        show: &Show,
        issues: &mut Vec<Issue>,
        skipped: &mut Vec<String>,
    ) -> Vec<Value> {
        let in_claim = show.check
            && show
                .claim
                .as_ref()
                .and_then(|h| self.scenario.claims.get(h))
                .is_some_and(|c| c.deliverables.contains(&show.doc));
        if !in_claim {
            return Vec::new();
        }
        let item_kind = |i: &Issue| {
            (i.code == "module_missing"
                && i.path.starts_with("items/")
                && i.path.ends_with("/kind"))
            .then(|| i.actual.as_str().map(str::to_string))
            .flatten()
        };
        let mut by_kind: BTreeMap<String, Vec<String>> = BTreeMap::new();
        for i in issues.iter() {
            if let Some(kind) = item_kind(i) {
                by_kind
                    .entry(kind)
                    .or_default()
                    .extend(i.ids.iter().cloned());
            }
        }
        if by_kind.is_empty() {
            return Vec::new();
        }
        issues.retain(|i| {
            item_kind(i).is_none()
                && !(i.code == "module_missing" && i.path.starts_with("requires/modules/"))
        });
        let mut rows = Vec::new();
        for (kind, ids) in by_kind {
            skipped.extend(ids.iter().cloned());
            rows.push(json!({"code": "module_missing", "kind": kind, "ids": ids}));
        }
        skipped.sort();
        skipped.dedup();
        rows
    }

    /// A document's current revision: a shared document's, or a session's. A view of the record
    /// has no revisions (Revision), so it is no deliverable a verdict can be keyed by.
    pub(crate) fn current_of(&self, doc: &str) -> Option<Current<'_>> {
        if let Some(shared) = self.shared.get(doc) {
            if shared.doc.get("source").is_some() {
                return None;
            }
            let k = shared.revs.len().checked_sub(1)?;
            return Some(Current {
                rev: shared.current().rev,
                hash: shared.hash(k, &self.startup.sealed),
                doc: &shared.doc,
            });
        }
        let row = self.current(doc)?;
        Some(Current {
            rev: row.rev,
            hash: &row.hash,
            doc: &row.doc,
        })
    }

    /// `{"call": "verdict", "claim"}`: judges the claim on its deliverables' current revisions
    /// and records the verdict, keyed by those revisions' hashes.
    pub fn verdict_call(&mut self, claim: &str, against: Option<&Value>) -> Value {
        let scenario = self.scenario;
        let Some(c) = scenario.claims.get(claim) else {
            return json!({"result": "INVALID", "key": {"revisions": []}, "stale": false, "requirements": []});
        };
        // Planted (#504): the documents the agent showed on the claim judged beside its deliverables.
        let fed;
        let c = if self.planted(Planted::FigureFeedsVerdict) {
            let mut x = c.clone();
            x.deliverables.extend(
                scenario
                    .docs_for
                    .iter()
                    .filter(|(_, f)| *f == claim)
                    .map(|(d, _)| d.clone()),
            );
            fed = x;
            &fed
        } else {
            c
        };
        let mut read = self.evaluated_reads(c);
        let balanced = |r: &Requirement| r.check["kind"] == crate::physics::LAB_BALANCE;
        if c.requirements.iter().any(balanced) {
            let allowed = c.brief.as_ref().and_then(|b| b.pointer("/balance/within"));
            let most = allowed.and_then(Value::as_f64).unwrap_or(0.01);
            let judged: Vec<Vec<Value>> = (c.deliverables.iter())
                .filter_map(|d| self.balances_judged(d, most))
                .collect();
            if !judged.is_empty() {
                let raised = Value::Array(judged.concat());
                read.insert(crate::physics::LAB_BALANCE.into(), raised);
            }
        }
        // #1938: the frames each pixel check reads, drawn before judging.
        let pixels = self.pixel_runs(c);
        let determinism = self.determinism_runs(c);
        let layout = self.film_layout_runs(c);
        self.media.mix_read = self.mix_runs(c);
        let audits = self.geometry_audit_runs(claim, c);
        let mut shapes = self.geometry_shape_runs(c);
        // #1781: each attribute table read back.
        shapes.extend(self.geometry_attributes_runs(c));
        shapes.extend(self.scene_relations_runs(c));
        shapes.extend(self.film_motion_runs(c));
        shapes.extend(self.document_changes_runs(c));
        shapes.extend(self.chamfer_rows(c, &mut read));
        // #456: render.review's readings, each from its model in a fresh context.
        let reviews = self.review_rows(claim, c);
        // #407: the film audit and the flicker check on every deliverable, the brief's own checks,
        // and the frame each honest-numbers subject first shows in.
        let films = self.film_audit_runs(c);
        let flickers = self.film_flicker_runs(c);
        let mut briefed = self.brief_rows(claim, c);
        briefed.extend(self.heard_rows(claim, c));
        // #1518: each cut recording's result heard back.
        briefed.extend(self.cut_rows(claim, c));
        let shown = self.first_shown_by_doc(c);
        let mut docs: Vec<(String, Current)> = Vec::new();
        let mut missing = false;
        for d in &c.deliverables {
            match self.current_of(d) {
                Some(cur) => docs.push((d.clone(), cur)),
                None => missing = true,
            }
        }
        let keyed_by_doc = self.planted(Planted::VerdictKeyedByDoc);
        let revisions: Vec<Value> = docs
            .iter()
            .map(|(d, cur)| {
                if keyed_by_doc {
                    json!({"doc": d})
                } else {
                    json!({"doc": d, "rev": cur.rev, "hash": cur.hash})
                }
            })
            .collect();
        // A document check passes a claim only when the definition names the document among its
        // deliverables: a claim naming none is checked on nothing.
        let none = docs.is_empty() && !missing;
        let rows: Vec<Value> = c
            .requirements
            .iter()
            .map(|r| {
                let laid = layout.get(&r.id);
                let timed = determinism.get(&r.id);
                let compared = timed.map(|(i, _)| i).or(laid.map(|(i, _)| i));
                let mut row = match (audits.get(&r.id), films.get(&r.id), flickers.get(&r.id)) {
                    (Some(j), _, _) if !missing && !docs.is_empty() => self.judge_audit(r, j),
                    _ if !missing && !docs.is_empty() && shapes.contains_key(&r.id) => {
                        shapes[&r.id].clone()
                    }
                    _ if !missing && !docs.is_empty() && reviews.contains_key(&r.id) => {
                        reviews[&r.id].clone()
                    }
                    (_, Some(a), _) if !missing && !docs.is_empty() => {
                        let mut row = film_row(r, &a.issues, &a.blocked, &a.not_run);
                        if !a.lens.is_empty() {
                            row["lens"] = json!(a.lens);
                        }
                        row
                    }
                    (_, _, Some((f, counters))) if !missing && !docs.is_empty() => {
                        let mut row = match f {
                            Ok(issues) => film_row(r, issues, &[], &[]),
                            Err(b) => film_row(r, &[], std::slice::from_ref(b), &[]),
                        };
                        // #1399: the frames it judged beside those it analyzed.
                        row["counters"] = json!(counters);
                        row
                    }
                    _ => self.judge(
                        &c.provenance_of(with_brief_sweeps(r, c.brief.as_ref())),
                        &docs,
                        missing,
                        &read,
                        &c.session,
                        compared,
                        pixels.get(&r.id),
                    ),
                };
                // #407: an unsourced number in a film names the frame its item first shows in.
                if r.check["kind"] == HONEST {
                    if let Some(list) = row.get_mut("issues").and_then(Value::as_array_mut) {
                        for i in list.iter_mut().filter(|i| i["code"] == "number_unsourced") {
                            let doc = i["doc"].as_str().unwrap_or_default();
                            let id = i["ids"][0].as_str().unwrap_or_default();
                            if let Some(t) = shown.get(doc).and_then(|m| m.get(id)) {
                                i["t"] = json!(t);
                            }
                        }
                    }
                }
                // #405: what hashing adds to the canonical renders, both in ms.
                if let (Some((_, t)), Some(map)) = (timed, row.as_object_mut()) {
                    if t.render_ms > 0.0 {
                        map.insert(
                            "timing".into(),
                            json!({"render_ms": t.render_ms, "hash_ms": t.hash_ms}),
                        );
                    }
                }
                // #408: film.layout's own time on the requirement.
                if let (Some((_, ms)), Some(map)) = (laid, row.as_object_mut()) {
                    map.insert("timing".into(), json!({"check_ms": ms}));
                }
                row
            })
            .collect();
        let mut rows = rows;
        // #1938: read against another run's verdict, a pixel row holds only on its machine.
        if let Some(against) = against {
            self.read_against(&mut rows, against);
        }
        // Planted (#1941): each requirement's first row on the claim, whatever revision it's on.
        if self.planted(Planted::LoopChecksCachedByDoc) {
            if let Some(first) = self.verdicts_made.get(claim).and_then(|v| v.first()) {
                for r in &mut rows {
                    let old = first["requirements"].as_array().into_iter().flatten();
                    if let Some(old) = old.into_iter().find(|o| o["id"] == r["id"]) {
                        *r = old.clone();
                    }
                }
            }
        }
        if !missing && !docs.is_empty() {
            rows.extend(briefed);
        }
        self.ask_stylized_once(&mut rows);
        self.returned(claim, &revisions, &mut rows);
        // A deliverable the hub doesn't hold is INVALID; a definition with no requirement checks
        // nothing, so it never passes.
        // #409: craft checks never pass a film on their own.
        let craft_passes = rows.iter().all(|r| {
            (r["from"]["craft"].is_string() || r["from"]["default"].is_string())
                && r["result"] == "PASS"
        });
        let result = if missing {
            "INVALID"
        } else if none || craft_passes {
            "INCONCLUSIVE"
        } else {
            WORST_FIRST
                .iter()
                .copied()
                .find(|w| rows.iter().any(|r| r["result"] == *w))
                .unwrap_or("INCONCLUSIVE")
        };
        // #200: the approvals asked for, one per requirement only the working agent's own entry
        // covers.
        let asks: Vec<Value> = rows
            .iter()
            .flat_map(|r| r["asks"].as_array().cloned().unwrap_or_default())
            .collect();
        let mut recorded =
            json!({"result": result, "key": {"revisions": revisions}, "requirements": rows});
        if !asks.is_empty() {
            recorded["asks"] = Value::Array(asks);
        }
        self.verdicts_made
            .entry(claim.to_string())
            .or_default()
            .push(recorded.clone());
        self.with_stale(recorded)
    }

    /// #1941: an issue the loop already fixed, raised again, stops the loop. It was fixed when an
    /// earlier verdict on the claim named it with a fix as patch ops and a later one no longer
    /// raised it where it judged (PASS or FAIL) the requirement that did. Raised again on another
    /// revision, the verdict asks you once, naming it and the patches since, and names no fix as
    /// patch ops until you say yes; a later verdict lists the ask as pending, never asking again.
    fn returned(&mut self, claim: &str, revisions: &[Value], rows: &mut [Value]) {
        type Key = (String, String, Vec<String>);
        let sole = match revisions {
            [only] => only["doc"].as_str().unwrap_or_default(),
            _ => "",
        };
        let rev_of = |revisions: &Value, doc: &str| {
            revisions
                .as_array()?
                .iter()
                .find(|r| r["doc"] == doc)
                .and_then(|r| r["rev"].as_u64())
        };
        // Each issue a judged row holds, by key, with its requirement and whether it names ops.
        let judged = |rows: &[Value]| -> Vec<(Key, String, bool)> {
            let mut out = Vec::new();
            for r in rows
                .iter()
                .filter(|r| r["result"] == "PASS" || r["result"] == "FAIL")
            {
                for i in r["issues"].as_array().into_iter().flatten() {
                    let mut ids: Vec<String> = i["ids"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter_map(|x| x.as_str().map(str::to_string))
                        .collect();
                    ids.sort();
                    let doc = i["doc"].as_str().unwrap_or(sole).to_string();
                    let code = i["code"].as_str().unwrap_or_default().to_string();
                    let ops = i["fix_ops"].is_array() || i["fix"].is_array();
                    out.push((
                        (doc, code, ids),
                        r["id"].as_str().unwrap_or_default().into(),
                        ops,
                    ));
                }
            }
            out
        };
        // Each issue named with ops, the requirements that raised it, and the revision it was
        // last fixed at.
        let mut named: BTreeMap<Key, BTreeSet<String>> = BTreeMap::new();
        let mut fixed: BTreeMap<Key, u64> = BTreeMap::new();
        for v in self.verdicts_made.get(claim).into_iter().flatten() {
            let past = v["requirements"]
                .as_array()
                .map(Vec::as_slice)
                .unwrap_or_default();
            let held = judged(past);
            let judging: BTreeSet<&str> = past
                .iter()
                .filter(|r| r["result"] == "PASS" || r["result"] == "FAIL")
                .filter_map(|r| r["id"].as_str())
                .collect();
            for (k, reqs) in &named {
                let gone = !held.iter().any(|(h, _, _)| h == k)
                    && reqs.iter().any(|r| judging.contains(r.as_str()));
                if let Some(rev) = rev_of(&v["key"]["revisions"], &k.0).filter(|_| gone) {
                    fixed.insert(k.clone(), rev);
                }
            }
            for (k, req, ops) in held {
                if ops {
                    named.entry(k).or_default().insert(req);
                }
            }
        }
        let now = Value::Array(revisions.to_vec());
        let mut back: Vec<(Key, String, u64)> = Vec::new();
        for (k, req, _) in judged(rows) {
            let Some(&at) = fixed.get(&k) else { continue };
            if rev_of(&now, &k.0).is_some_and(|rev| rev != at) && !back.iter().any(|b| b.0 == k) {
                back.push((k, req, at));
            }
        }
        let Some(((doc, _, _), req, at)) = back.first().cloned() else {
            return;
        };
        let mut id = format!("{claim}/{req}/returned:{doc}@{at}");
        // Planted (#1941): a new ask from every verdict that finds the issue back.
        if self.planted(Planted::RegressionAsksEveryVerdict) {
            let n = self.verdicts_made.get(claim).map_or(0, Vec::len);
            id = format!("{id}#{n}");
        }
        let fresh = !self.audit_asks.contains_key(&id);
        if fresh {
            self.audit_asks.insert(id.clone(), None);
        }
        if self.audit_asks.get(&id) == Some(&Some(true)) {
            return;
        }
        // The loop stops: no fix as patch ops anywhere in this verdict.
        for r in rows.iter_mut() {
            for i in r["issues"].as_array_mut().into_iter().flatten() {
                if let Some(m) = i.as_object_mut() {
                    m.remove("fix_ops");
                    m.remove("chosen");
                    if m.get("fix").is_some_and(Value::is_array) {
                        m.insert("fix".into(), json!(format!("answer `{id}` first")));
                    }
                }
            }
        }
        let Some(row) = rows.iter_mut().find(|r| r["id"] == req.as_str()) else {
            return;
        };
        if fresh {
            let patches: Vec<Value> = self
                .shared
                .get(&doc)
                .into_iter()
                .flat_map(|s| s.revs.iter().filter(|r| r.rev > at))
                .map(|r| json!({"rev": r.rev, "patch": r.patch, "writer": r.writer.as_ref().map(|w| w.to_json())}))
                .collect();
            let returned: Vec<Value> = back
                .iter()
                .map(|((d, code, ids), _, at)| json!({"doc": d, "code": code, "ids": ids, "fixed_at": at}))
                .collect();
            let what = back
                .iter()
                .map(|((_, code, ids), _, _)| format!("{code} on {}", ids.join(", ")))
                .collect::<Vec<_>>()
                .join("; ");
            let ask = json!({"kind": "approval", "id": id, "requirement": req, "returned": returned, "patches": patches,
                "why": format!("{what} was fixed at revision {at} and is back: the loop stopped here. Go on fixing?")});
            match row["asks"].as_array_mut() {
                Some(list) => list.push(ask),
                None => row["asks"] = json!([ask]),
            }
        }
        match row["pending"].as_array_mut() {
            Some(list) => list.push(json!(id)),
            None => row["pending"] = json!([id]),
        }
    }

    /// `{"call": "verdicts", "claim"}`: every verdict made on the claim, in the order made.
    pub fn verdicts_call(&self, claim: &str) -> Value {
        let list: Vec<Value> = self
            .verdicts_made
            .get(claim)
            .into_iter()
            .flatten()
            .map(|v| self.with_stale(v.clone()))
            .collect();
        json!({"verdicts": list})
    }

    /// A recorded verdict with `stale` as of now: a document in its key whose current revision
    /// is not the one the key names, by revision and hash (Pinned to a commit). A key with no
    /// revision (the planted one) can't go stale; a key with no hash always has.
    fn with_stale(&self, mut verdict: Value) -> Value {
        let stale = verdict["key"]["revisions"]
            .as_array()
            .into_iter()
            .flatten()
            .any(|r| {
                let Some(rev) = r["rev"].as_u64() else {
                    return false;
                };
                let hash = r["hash"].as_str().unwrap_or_default();
                let doc = r["doc"].as_str().unwrap_or_default();
                hash.is_empty()
                    || self
                        .current_of(doc)
                        .is_none_or(|c| c.rev != rev || c.hash != hash)
            });
        verdict["stale"] = json!(stale);
        verdict
    }

    /// Every array a claim's check kinds read beside the lowered document (#411), evaluated on
    /// each deliverable's current revision: doc → array → item → its value's canonical bytes, hex.
    fn evaluated_reads(&mut self, c: &crate::hub::Claim) -> BTreeMap<String, Value> {
        let sealed = &self.startup.sealed;
        let arrays: Vec<String> = c
            .requirements
            .iter()
            .filter_map(|r| sealed.check_kind(r.check["kind"].as_str()?))
            .flat_map(|(_, check)| check.reads.clone())
            .collect();
        let mut out = BTreeMap::new();
        if arrays.is_empty() {
            return out;
        }
        for doc in &c.deliverables {
            let Some(revision) = self.query_revision(doc, None) else {
                continue;
            };
            let session = self.evaluated(&revision.drawn, 0);
            let ids: Vec<String> = revision
                .drawn
                .get("items")
                .and_then(Value::as_object)
                .map(|i| i.keys().cloned().collect())
                .unwrap_or_default();
            let mut by_array = Map::new();
            for array in &arrays {
                let values: Map<String, Value> = ids
                    .iter()
                    .filter_map(|id| {
                        let (v, _) = session.read(&self.sched, array, Some(id))?;
                        let hex: String = v.bytes().iter().map(|b| format!("{b:02x}")).collect();
                        Some((id.clone(), json!(hex)))
                    })
                    .collect();
                by_array.insert(array.clone(), Value::Object(values));
            }
            out.insert(doc.clone(), Value::Object(by_array));
        }
        out
    }

    /// The core's `document.determinism` on each requirement that names it: every deliverable's
    /// current revision played to and seeked to each of the input's `at_times` (#488's
    /// comparison on a 60 Hz display), an error for each time whose GPU pixel hashes differ
    /// (#1897) or that couldn't be drawn; a requirement this machine can't run alone (no GPU, or
    /// a `compare` other than `same_machine`) is BLOCKED instead. Requirement ID → its issues.
    fn determinism_runs(
        &mut self,
        c: &crate::hub::Claim,
    ) -> BTreeMap<String, (Vec<Value>, Timing)> {
        let mut out = BTreeMap::new();
        for r in c
            .requirements
            .iter()
            .filter(|r| r.check["kind"] == DETERMINISM)
        {
            let at_times: Option<Vec<i64>> = r.check["at_times"].as_array().map(|ts| {
                ts.iter()
                    .filter_map(|t| {
                        t.as_str()
                            .and_then(crate::hub::flicks)
                            .or_else(|| t.as_i64())
                    })
                    .collect()
            });
            let mut issues = Vec::new();
            let mut timing = Timing::default();
            match r.check["compare"].as_str() {
                None | Some("same_machine") => {}
                Some("shards") => {
                    for doc in &c.deliverables {
                        let compared = self.shards_check(doc);
                        match compared["outcome"].as_str() {
                            Some("compared") => issues.extend(list_of(&compared["issues"])),
                            _ if compared["code"] == "gpu_unavailable" => issues.push(json!({"code": "gpu_unavailable",
                                "blocked": true, "doc": doc, "ask": "run the check on a machine with a GPU to export on"})),
                            _ => issues.push(json!({"check": DETERMINISM, "code": "not_drawn", "severity": "error",
                                "ids": [], "doc": doc, "what": format!("the revision couldn't be exported: {}", compared["code"])})),
                        }
                    }
                    out.insert(r.id.clone(), (issues, timing));
                    continue;
                }
                Some(other) => {
                    // Another machine's record: nothing this hub runs alone.
                    issues.push(json!({"code": "not_run", "blocked": true, "kind": DETERMINISM, "compare": other,
                        "ask": "make this document's record on the other CPU architecture and compare it with determinism's against"}));
                    out.insert(r.id.clone(), (issues, timing));
                    continue;
                }
            }
            for doc in &c.deliverables {
                let d = crate::time::Determinism {
                    doc: doc.clone(),
                    display_hz: 60,
                    play: crate::time::PlayPath::Warm,
                    at_times: at_times.clone(),
                    compare: crate::determinism::Compare::SameMachine,
                    session: false,
                    track: None,
                };
                let compared = self.determinism(&d);
                if compared["code"] == "gpu_unavailable" {
                    issues.push(json!({"code": "gpu_unavailable", "blocked": true, "doc": doc,
                        "ask": "run the check on a machine with a GPU to hash the canonical renders on"}));
                    continue;
                }
                let Some(frames) = compared["frames"].as_array() else {
                    issues.push(json!({"check": DETERMINISM, "code": "not_drawn", "severity": "error",
                        "ids": [], "doc": doc, "what": format!("the revision couldn't be drawn: {}", compared["code"])}));
                    continue;
                };
                for f in frames {
                    // #405: the canonical renders' and their pixel hashes' wall time, summed.
                    for side in [&f["play"], &f["seek"]] {
                        timing.render_ms += side["timing"]["render_ms"].as_f64().unwrap_or(0.0);
                        timing.hash_ms += side["timing"]["hash_ms"].as_f64().unwrap_or(0.0);
                    }
                    let (play, seek) = (&f["play"]["pixel_hash"], &f["seek"]["pixel_hash"]);
                    if play.is_null() || play != seek {
                        issues.push(json!({"check": DETERMINISM, "code": "seek_differs", "severity": "error",
                            "ids": [], "doc": doc, "t": f["t"],
                            "what": format!("playing to {} draws {play}, seeking to it {seek}", f["t"])}));
                    }
                }
            }
            out.insert(r.id.clone(), (issues, timing));
        }
        out
    }

    /// #405: a geometry audit's row: FAIL on any failure; BLOCKED where a state wasn't run or a
    /// range was only sampled; INCONCLUSIVE, asking once, where only the document's own exception
    /// lets a failure go; else PASS.
    fn judge_audit(&self, r: &Requirement, j: &crate::geometry_audit::Judged) -> Value {
        let mut row = Map::new();
        row.insert("id".into(), json!(r.id));
        row.insert("kind".into(), json!(crate::geometry_audit::GEOMETRY_AUDIT));
        row.insert("machines".into(), json!("any"));
        row.insert("determinism".into(), json!("exact"));
        row.insert("issues".into(), json!(j.issues));
        row.insert("timing".into(), json!({"check_ms": j.ms}));
        if !j.estimates.is_empty() {
            row.insert("estimates".into(), json!(j.estimates));
        }
        if !j.issues.is_empty() {
            return done(row, "FAIL", Vec::new());
        }
        // Refused at check: a range a sweep could only sample decides nothing (Control sweep).
        if !j.refused.is_empty() {
            return done(row, "INVALID", j.refused.clone());
        }
        if !j.blocked.is_empty() {
            return done(row, "BLOCKED", j.blocked.clone());
        }
        if !j.pending.is_empty() {
            let asks: Vec<Value> = j
                .pending
                .iter()
                .filter(|(_, _, fresh)| *fresh)
                .map(|(id, x, _)| json!({
                    "kind": "approval", "id": id, "requirement": r.id,
                    "exception": match x.split_once('~') {
                        Some((a, b)) => json!({"contact": [a, b]}),
                        None => json!({"floating": x}),
                    },
                    "why": format!("`{x}` is excused only by the document's own checks (floating, or an allowed contact), which narrow its writer's own checks: approve it for this requirement?"),
                }))
                .collect();
            if !asks.is_empty() {
                row.insert("asks".into(), Value::Array(asks));
            }
            row.insert(
                "pending".into(),
                json!(j.pending.iter().map(|(id, _, _)| id).collect::<Vec<_>>()),
            );
            return done(row, "INCONCLUSIVE", Vec::new());
        }
        done(row, "PASS", Vec::new())
    }

    fn import_question(&self, kind: &str, check: &Value) -> Option<String> {
        let profile = check["profile"]
            .as_str()
            .filter(|_| kind == "asset.import")?;
        let sealed = &self.startup.sealed;
        let row = &sealed
            .registry(deep_canvas_scene3d::profiles::ENGINE)?
            .entry(profile)?
            .value;
        if check["format"] == "fbx" {
            return Some(format!("The {profile} import reads an FBX, and no export writes one: convert the {profile} glb to FBX yourself, or check the glb?"));
        }
        (row["check"]["decision"] == true).then(|| {
            format!(
                "The {profile} import runs {}, which waits for a person ({}): run it yourself, or leave {profile} unchecked?",
                row["check"]["tool"].as_str().unwrap_or("its importer"),
                row["check"]["why"].as_str().unwrap_or("its check says so")
            )
        })
    }

    /// One requirement's row: its check input's kind run on every deliverable, with the machines
    /// its result holds on and the determinism class of what it read (#411).
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn judge(
        &self,
        r: &Requirement,
        docs: &[(String, Current)],
        missing: bool,
        read: &BTreeMap<String, Value>,
        author: &str,
        compared: Option<&Vec<Value>>,
        drawn: Option<&BTreeMap<String, crate::pixels::Drawn>>,
    ) -> Value {
        let kind = r.check["kind"].as_str().unwrap_or_default().to_string();
        let sealed = &self.startup.sealed;
        let mut row = Map::new();
        row.insert("id".into(), json!(r.id));
        row.insert("kind".into(), json!(kind));
        row.insert("issues".into(), json!([]));
        // The core's own document checks read the lowered document on the CPU: exact, any machine.
        let (machines, determinism) = match sealed.check_kind(&kind) {
            Some((_, check)) => (check.machines.as_str(), sealed.check_determinism(check)),
            None => ("any", "exact"),
        };
        row.insert("machines".into(), json!(machines));
        row.insert("determinism".into(), json!(determinism));
        if missing {
            return done(row, "INVALID", Vec::new());
        }
        if docs.is_empty() {
            return done(row, "INCONCLUSIVE", Vec::new());
        }
        // #464: a check that would read a display-only snapshot is refused: it never counts.
        if let Some(sha) = r.check["snapshot"]
            .as_str()
            .filter(|s| self.display_only.contains(*s))
        {
            let refusal = json!({"code": "display_only", "snapshot": sha});
            return done(row, "INVALID", vec![refusal]);
        }
        if kind == crate::physics::LAB_BALANCE {
            let raised: Vec<Value> = read
                .get(crate::physics::LAB_BALANCE)
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            if read.get(crate::physics::LAB_BALANCE).is_none() {
                return done(row, "INCONCLUSIVE", Vec::new());
            }
            let failed = raised.iter().any(|i| i["severity"] == "error");
            row.insert("issues".into(), Value::Array(raised));
            return done(row, if failed { "FAIL" } else { "PASS" }, Vec::new());
        }
        if let Some(judged) = self.material_plausible(r, docs, &row) {
            return judged;
        }
        if let Some(question) = self.import_question(&kind, &r.check) {
            let b = json!({"code": "decision_needed", "question": question});
            return done(row, "BLOCKED", vec![b]);
        }
        let core = CORE_CHECK_KINDS.contains(&kind.as_str());
        let registered = if core { None } else { sealed.check_kind(&kind) };
        if !core && registered.is_none() {
            // No module in the build registers the kind: BLOCKED, naming it and its module.
            if self.planted(Planted::MissingKindInconclusive) {
                return done(row, "INCONCLUSIVE", Vec::new());
            }
            let mut b = json!({"code": "module_missing", "kind": kind, "ids": []});
            if let Some(m) = sealed.module_of_check(&kind) {
                b["module"] = json!(m);
            } else if let Some((_, p)) = PLUGIN_CHECK_KINDS.iter().find(|(k, _)| *k == kind) {
                b["plugin"] = json!(p);
            }
            return done(row, "BLOCKED", vec![b]);
        }
        if let (true, Some(raised)) = (kind == DETERMINISM, compared) {
            // Run on every deliverable before judging (`determinism_runs`): each time where
            // playing to it and seeking to it hash different pixels is an error. GPU pixel
            // hashes hold on this machine only (#1897).
            row.insert("machines".into(), json!("same"));
            let (blocked, raised): (Vec<Value>, Vec<Value>) =
                raised.iter().cloned().partition(|i| i["blocked"] == true);
            if !blocked.is_empty() {
                return done(row, "BLOCKED", blocked);
            }
            let result = if raised.is_empty() { "PASS" } else { "FAIL" };
            row.insert("issues".into(), Value::Array(raised));
            return done(row, result, Vec::new());
        }
        if let (true, Some(raised)) = (kind == crate::film_layout::FILM_LAYOUT, compared) {
            // Run on every deliverable before judging (`film_layout_runs`): a text cut,
            // overlapping, crossed or covered is an error; a notice decides nothing (#408).
            let errors = raised.iter().any(|i| i["severity"] == "error");
            let result = if errors { "FAIL" } else { "PASS" };
            row.insert("issues".into(), Value::Array(raised.clone()));
            return done(row, result, Vec::new());
        }
        let honest = kind == HONEST;
        let rules = kind == KIND_RULES;
        let budget = kind == crate::extended::BUDGET;
        if core && kind != CHECK && !budget && !honest && !rules {
            // The core's other kinds land with R6 (Check input: Lands); unrun, they never pass.
            let b = json!({"code": "not_run", "kind": kind, "ids": []});
            return done(row, "BLOCKED", vec![b]);
        }
        let mut issues: Vec<Value> = Vec::new();
        let mut blocked: Vec<Value> = Vec::new();
        let mut by_kind = BTreeMap::new();
        let mut own: Vec<(String, String)> = Vec::new();
        // #202: each pack rule kind_rules ran, with its pack, and whether one failed.
        let mut ran: std::collections::BTreeSet<(String, String)> = Default::default();
        let mut broken = false;
        let mut unbounded: Vec<Value> = Vec::new();
        let mut refused: Vec<Value> = Vec::new();
        // Honest numbers (canvas primitives: Honest numbers, the check): every number each
        // deliverable shows, with what it traces to.
        let mut numbers: Vec<Value> = Vec::new();
        // #1183: each length mapping with the ratio it is drawn at, and whether any went unread.
        let (mut lengths, mut unchecked, mut marks) = (Vec::new(), false, Vec::new());
        let mut results: Vec<Value> = Vec::new();
        let mut timing = Map::new();
        // #1938: pixels that hold on another machine than the run's.
        let mut elsewhere: Vec<Value> = Vec::new();
        // #1938: the environment each deliverable's pixels were drawn in, by document.
        let mut prints: Vec<(String, String)> = Vec::new();
        for (doc, cur) in docs {
            // Checked with the pack store, so a deliverable that names an installed pack resolves
            // it, as its show did (#200).
            let checked = check_packed(cur.doc, sealed, &self.packs);
            let lists_gltf = kind == "export" && r.check["target"] == "gltf";
            if !self.planted(Planted::ChecksSkipUnknownKind) {
                let reads_particles =
                    kind == deep_canvas_effects::audit::KIND && crate::probe::draws_3d(cur.doc);
                if !lists_gltf {
                    unknown_by_kind(&checked.notices, reads_particles, &mut by_kind);
                }
                blocked.extend(missing_rows(&checked.notices));
            }
            // A document that requires a canvas module the build lacks is BLOCKED, never a
            // FAIL (#305), naming the module where the `requires/modules/<module>` path does.
            for i in checked.issues.iter().filter(|i| i.code == "module_missing") {
                // An item of a kind whose module the build lacks names that kind (#1162).
                let item_kind = (i.path.ends_with("/kind") && i.path.starts_with("items/"))
                    .then(|| i.actual.as_str())
                    .flatten();
                let mut b = json!({"code": "module_missing", "kind": item_kind.unwrap_or(&kind), "ids": i.ids});
                if let Some(module) = i.path.strip_prefix("requires/modules/") {
                    b["module"] = json!(module);
                }
                blocked.push(b);
            }
            // A check that decides a verdict counts every issue of the revision (Revision), the
            // document's own validation among them whatever kind runs; each names its document,
            // since item IDs are one document's.
            let mut raised: Vec<Value> = checked.issues.iter().map(Issue::to_json).collect();
            // #1938: document.validate's `assets`, against the evidence store.
            if let (true, Some(assets)) = (kind == CHECK, r.check.get("assets")) {
                raised.extend(self.asset_issues(cur.doc, assets));
            }
            // #1938: document.budget runs the class budget: a document that names no class is
            // checked against none, and a scene over its class names its fix as patch ops.
            if budget {
                if deep_canvas::budget::of(&checked.lowered).is_none() {
                    blocked.push(
                        json!({"code": "not_run", "kind": kind, "ids": [], "path": "budget/class"}),
                    );
                }
                let over = raised.iter().position(|i| i["code"] == "over_budget");
                if let Some(k) = over {
                    raised[k]["check"] = json!(kind);
                    if let Some((ops, chosen)) = self.over_class_fix(cur.doc) {
                        raised[k]["fix_ops"] = Value::Array(ops);
                        raised[k]["chosen"] = chosen;
                    }
                }
            }
            if rules {
                ran.extend(checked.rules_ran.iter().cloned());
                for i in &checked.issues {
                    match i.code {
                        deep_canvas::document::packs::KIND_RULE if i.severity == "error" => {
                            let mut refusal = i.to_json();
                            refusal["doc"] = json!(doc);
                            refused.push(refusal);
                        }
                        deep_canvas::document::packs::KIND_RULE => broken = true,
                        // A rule the check can't read or bound is never passed.
                        "sweep_unbounded" | "not_run" if i.actual.get("rule").is_some() => {
                            unbounded.push(json!({"code": i.code, "doc": doc, "ids": i.ids, "rule": i.actual["rule"]}))
                        }
                        _ => {}
                    }
                }
                let built = self
                    .sandbox
                    .provided
                    .get(doc.as_str())
                    .cloned()
                    .unwrap_or_default();
                for issue in
                    crate::mech::follower_contact(&checked.lowered, &built, &checked.issues)
                {
                    ran.insert((
                        crate::mech::FOLLOWER_CONTACT.to_string(),
                        "mech".to_string(),
                    ));
                    broken = true;
                    raised.push(issue.to_json());
                }
                // #1219, #1825: the building module's kind rules on its items, each run listed
                // with whether it holds; a rule that fails raises its issue.
                if sealed.modules.iter().any(|m| m.name == "building") {
                    let planted = self.scenario.module_planted.as_deref();
                    let runs =
                        deep_canvas_scene3d::building::rules::runs(&checked.lowered, planted);
                    for run in runs {
                        ran.insert((run.rule.to_string(), "building".to_string()));
                        results.push(json!({"doc": doc, "item": run.item, "rule": run.rule, "holds": run.issue.is_none()}));
                        if let Some(issue) = run.issue {
                            broken = true;
                            raised.push(issue.to_json());
                        }
                    }
                }
            }
            if let Some((m, check)) = registered {
                let mut input = r.check.clone();
                if let (true, Some(map)) = (kind == MIX_LOUDNESS, input.as_object_mut()) {
                    map.retain(|k, _| !["resolved", "loudness", "unmixed"].contains(&k.as_str()));
                }
                if let (Some(map), Some(values)) = (input.as_object_mut(), read.get(doc)) {
                    map.insert("read".into(), values.clone());
                }
                // #200: the entry a check input names, resolved through the deliverable's pinned
                // packs in a registry the check's module declares.
                if let Some(name) = r.check["entry"].as_str() {
                    let found = sealed
                        .registries
                        .iter()
                        .filter(|reg| reg.owner == m.name)
                        .find_map(|reg| {
                            self.entry_for(cur.doc, &reg.def.name, name)
                                .map(|e| (reg, e))
                        });
                    if let Some((reg, e)) = found {
                        // With binds author, an entry the working agent wrote binds only its own
                        // claims: it can't make this claim's PASS.
                        let by_author = e.origin == "agent"
                            && self.pack_authors.get(&e.pack).is_some_and(|s| s == author);
                        let cover = (reg.def.name.clone(), e.name.clone());
                        if reg.def.binds == "author" && by_author && !own.contains(&cover) {
                            own.push(cover);
                        }
                        if let Some(map) = input.as_object_mut() {
                            map.insert("resolved".into(), e.to_json());
                        }
                    }
                }
                if check.report.is_some() || check.frames.is_some() {
                    // #453: a check that measures reads the assets its items name, and only the
                    // proof surface plants its wrong program.
                    if let Some(map) = input.as_object_mut() {
                        let from = r.check["from"].as_str();
                        let named = [map.get("facts").and_then(Value::as_str), from];
                        let assets = self.assets_of(&checked.lowered, &named);
                        map.insert("assets".into(), assets);
                        map.insert("catalogs".into(), self.catalogs_of(&checked.lowered));
                        map.remove("planted");
                        if let Some(p) = &self.scenario.module_planted {
                            map.insert("planted".into(), json!(p));
                        }
                    }
                    if kind == deep_logic::provenance::KIND {
                        input["rebuilds"] = match (
                            input["claim"]["repo"].as_str(),
                            input["claim"]["commit"].as_str(),
                        ) {
                            (Some(repo), Some(commit)) => {
                                deep_logic::provenance::readings(&checked.lowered, repo, commit)
                            }
                            _ => Value::Null,
                        };
                        let planted = self.scenario.logic_planted.as_ref();
                        if planted.is_some_and(|p| p.provenance_passes_sourceless) {
                            input["planted"] = json!("provenance_passes_sourceless");
                        }
                    }
                    if kind == MIX_LOUDNESS {
                        match self.media.mix_read.get(doc) {
                            Some(Ok(read)) => input["loudness"] = read.clone(),
                            Some(Err(why)) => input["unmixed"] = why.clone(),
                            None => {}
                        }
                    }
                    let in_doc = |mut v: Value| {
                        v["doc"] = json!(doc);
                        v
                    };
                    // #457: the check's own time on the requirement, and its parts' times.
                    let started = std::time::Instant::now();
                    let undrawn = || {
                        check
                            .report
                            .map(|run| run(&checked.lowered, &input))
                            .unwrap_or_default()
                    };
                    // #1938: a pixel check runs on the frames drawn for it here, or not at all.
                    let mut out = match (check.frames, drawn.and_then(|d| d.get(doc))) {
                        (_, Some(crate::pixels::Drawn::Refused(issue))) => {
                            let mut issue = issue.clone();
                            issue["requirement_check"] = json!(kind);
                            raised.push(issue);
                            Default::default()
                        }
                        (Some((draws, run)), Some(crate::pixels::Drawn::Frames(f, fp))) => {
                            if let Ok(mut c) = self.light_cost.lock() {
                                *c = [0.0; 3];
                            }
                            add_timing(
                                &mut timing,
                                "times",
                                (f.len() / usize::from(draws.max(1))) as f64,
                            );
                            prints.push((doc.clone(), fp.clone()));
                            // #466: the captions the frames drew, read as texts by their names.
                            let picks: Vec<&str> = f
                                .iter()
                                .flat_map(|fr| fr.picks.values().map(String::as_str))
                                .collect();
                            let out = run(
                                &self.with_caption_texts(&checked.lowered, &picks),
                                &input,
                                f,
                            );
                            // What its reductions added on the GPU and read back.
                            if let Ok(c) = self.light_cost.lock() {
                                if c[2] > 0.0 {
                                    add_timing(&mut timing, "gpu_ms", c[0]);
                                    add_timing(&mut timing, "readback_bytes", c[1]);
                                }
                            }
                            out
                        }
                        (Some(_), Some(crate::pixels::Drawn::Elsewhere(e))) => {
                            elsewhere.push(in_doc(e.clone()));
                            undrawn()
                        }
                        (Some(_), Some(crate::pixels::Drawn::Blocked(b))) => {
                            let mut b = in_doc(b.clone());
                            b["kind"] = json!(kind);
                            unread(undrawn(), b, &mut blocked, &mut results)
                        }
                        (Some(_), None) => {
                            let b = in_doc(json!({"code": "not_drawn", "kind": kind}));
                            unread(undrawn(), b, &mut blocked, &mut results)
                        }
                        // #1164: a report reads the revision as played, its input track inlined.
                        (None, _) => check
                            .report
                            .map(|run| {
                                let track = self.track_json(doc);
                                let played = crate::played::with_track(&checked.lowered, &track);
                                let played = self.with_logic_arrays(played, &track);
                                // #457: camera.framing times its occluded share and its camera
                                // paths through this clock; the loop reads none of its own.
                                if kind == deep_canvas_loop::framing::KIND {
                                    let clock = || started.elapsed().as_secs_f64() * 1000.0;
                                    let timer = deep_canvas_loop::framing::Timer::new(Some(&clock));
                                    let out = deep_canvas_loop::framing::report_with(
                                        &played, &input, &timer,
                                    );
                                    for (k, v) in timer.timing() {
                                        add_timing(&mut timing, &k, v.as_f64().unwrap_or(0.0));
                                    }
                                    return out;
                                }
                                run(&played, &input)
                            })
                            .unwrap_or_default(),
                    };
                    add_timing(
                        &mut timing,
                        "check_ms",
                        started.elapsed().as_secs_f64() * 1000.0,
                    );
                    for (id, r, actual) in out.raised {
                        let mut issue = raised_json(self, &kind, &m.name, &id, r);
                        issue["actual"] = actual;
                        raised.push(issue);
                    }
                    keep_pictures(&self.scenario.evidence, &kind, &mut out.results);
                    results.extend(out.results.into_iter().map(in_doc));
                    blocked.extend(out.blocked.into_iter().map(in_doc));
                    refused.extend(out.refused.into_iter().map(in_doc));
                    elsewhere.extend(out.inconclusive.into_iter().map(in_doc));
                } else {
                    raised.extend(run_check(
                        self,
                        check,
                        &kind,
                        &m.name,
                        &checked.lowered,
                        &input,
                    ));
                    if lists_gltf {
                        let unheld = self.gltf_deliverable(doc, cur.doc, &input);
                        raised.extend(
                            unheld
                                .into_iter()
                                .map(|(id, r)| raised_json(self, &kind, &m.name, &id, r)),
                        );
                    }
                }
            }
            if honest {
                match self.honest_numbers(cur.doc) {
                    Ok((found, raised_here)) => {
                        numbers.extend(found);
                        raised.extend(raised_here.iter().map(Issue::to_json));
                    }
                    Err(b) => blocked.push(b),
                }
                let found = self.lengths(doc, cur.doc);
                lengths.extend(found.record);
                unchecked |= found.unchecked;
                numbers.extend(found.numbers);
                raised.extend(found.issues);
                blocked.extend(found.blocked);
                let m = self.certainty_marks(doc, cur.doc, read);
                marks.extend(m.record);
                raised.extend(m.issues);
                blocked.extend(m.blocked);
            }
            for i in &mut raised {
                i["doc"] = json!(doc);
            }
            issues.extend(raised);
        }
        let errors = issues.iter().any(|i| i["severity"] == "error") || broken;
        blocked.extend(blocked_rows(by_kind));
        // #202: a rule from a pack the claim's author wrote binds only its own claims, so when
        // every rule that ran is the author's, none covers this requirement.
        let own_rules: Vec<&(String, String)> = ran
            .iter()
            .filter(|(_, pack)| self.pack_authors.get(pack).is_some_and(|s| s == author))
            .collect();
        let only_own = rules
            && !own_rules.is_empty()
            && own_rules.len() == ran.len()
            && !self.planted(Planted::OwnRuleCountsAsCover);
        if !refused.is_empty() && blocked.is_empty() {
            row.insert("issues".into(), Value::Array(issues));
            row.extend((!results.is_empty()).then(|| ("results".into(), Value::Array(results))));
            return done(row, "INVALID", refused);
        }
        if !unbounded.is_empty() && blocked.is_empty() && !errors {
            row.insert("issues".into(), Value::Array(issues));
            return done(row, "INVALID", unbounded);
        }
        let result = if !blocked.is_empty() {
            "BLOCKED"
        } else if errors {
            "FAIL"
        } else if !elsewhere.is_empty() {
            // #1938: pixels hold on the machine that drew them; read for another, they decide
            // nothing.
            row.insert("inconclusive".into(), Value::Array(elsewhere));
            "INCONCLUSIVE"
        } else if unchecked {
            // #1183: a length mapping the check couldn't read is never passed.
            "INCONCLUSIVE"
        } else if only_own {
            let asks: Vec<Value> = own_rules
                .iter()
                .map(|(rule, pack)| json!({
                    "kind": "approval", "requirement": r.id, "rule": rule, "pack": pack,
                    "why": format!("`{rule}` is a rule of `{pack}`, which the working agent wrote: it binds only its own claims, and no requirement passes on it alone"),
                }))
                .collect();
            row.insert("asks".into(), Value::Array(asks));
            "INCONCLUSIVE"
        } else if rules && ran.is_empty() {
            // No rule ran: nothing covers the requirement.
            "INCONCLUSIVE"
        } else if !own.is_empty() {
            // Its only cover is the working agent's own entry: INCONCLUSIVE, with your approval
            // asked for, never PASS.
            let asks: Vec<Value> = own
                .iter()
                .map(|(registry, entry)| json!({
                    "kind": "approval", "requirement": r.id, "registry": registry, "entry": entry,
                    "why": format!("`{entry}` is the working agent's own entry in `{registry}`, which binds author: it binds only its own claims"),
                }))
                .collect();
            row.insert("asks".into(), Value::Array(asks));
            "INCONCLUSIVE"
        } else {
            "PASS"
        };
        row.insert("issues".into(), Value::Array(issues));
        if honest {
            row.insert("numbers".into(), Value::Array(numbers));
            row.extend((!marks.is_empty()).then(|| ("certainty".into(), Value::Array(marks))));
            if !lengths.is_empty() {
                row.insert("lengths".into(), Value::Array(lengths));
            }
        }
        if registered.is_some_and(|(_, c)| c.report.is_some() || c.frames.is_some()) {
            row.insert("results".into(), Value::Array(results));
            row.insert("timing".into(), Value::Object(timing));
        } else if rules && !results.is_empty() {
            row.insert("results".into(), Value::Array(results));
        }
        // #1938: a pixel row names the environment it holds in: one fingerprint, or one a
        // deliverable where they differ.
        if let Some((_, first)) = prints.first() {
            let one = prints.iter().all(|(_, p)| p == first);
            let fingerprint = if one {
                json!(first)
            } else {
                Value::Object(prints.iter().map(|(d, p)| (d.clone(), json!(p))).collect())
            };
            row.insert("fingerprint".into(), fingerprint);
        }
        done(row, result, blocked)
    }

    /// The honest-numbers check on one deliverable: its mark sets' table columns read from the
    /// evidence store with their traces (#397), then every number it shows and the issues
    /// tracing them raises, a table an agent wrote where status can show among them. A table it
    /// can't read blocks the check, naming the column.
    fn honest_numbers(&self, doc: &Value) -> Result<(Vec<Value>, Vec<Issue>), Value> {
        let mut doc = doc.clone();
        if let Err(r) = self.inline_tables(&mut doc) {
            return Err(json!({"code": r.code, "kind": HONEST, "ids": [], "path": r.path}));
        }
        if std::env::var("DEEP_1371_PLANT").as_deref() == Ok(HIDDEN_CLAMP) {
            for item in doc["items"]
                .as_object_mut()
                .into_iter()
                .flat_map(|i| i.values_mut())
            {
                if let Some(clamp) = item
                    .pointer_mut("/params/height/clamp")
                    .and_then(Value::as_object_mut)
                {
                    clamp.remove("disclose");
                }
            }
        }
        let empty = serde_json::Map::new();
        let (mut numbers, issues) =
            deep_canvas_marks::check::numbers(doc.as_object().unwrap_or(&empty));
        // #1967: a cell grid that plays a recording quotes it, so its digits are quotation.
        for (id, item) in doc["items"].as_object().into_iter().flatten() {
            let played = (item["kind"] == "cells@1")
                .then(|| item.pointer("/params/play/asset")?.as_str())
                .flatten();
            let Some(sha) = played else { continue };
            for d in self
                .media
                .recordings
                .get(&format!("terminal:{sha}"))
                .and_then(|c| c.downcast_ref::<deep_canvas_cells::recording::Converted>())
                .map(deep_canvas_cells::recording::digits)
                .unwrap_or_default()
            {
                numbers.push(json!({"item": id, "text": d["text"],
                    "source": {"quotation": {"source": sha}, "at": d["at"], "row": d["row"], "x": d["x"]}}));
            }
        }
        Ok((numbers, issues))
    }

    /// The bytes of every asset a lowered document's items name by hash that the evidence store
    /// holds, in base64 by hash (#453).
    pub(crate) fn assets_of(&self, lowered: &Value, named: &[Option<&str>]) -> Value {
        let mut shas: Vec<&str> = Vec::new();
        for item in lowered
            .get("items")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
            .map(|(_, v)| v)
        {
            // #548: a logic item's program and its debug sidecar, beside a media item's bytes.
            // #457: an image's or a video's own pixels, which camera.framing's raster reads.
            for at in [
                "/params/sha256",
                "/params/program",
                "/params/debug",
                "/params/asset",
                "/params/image",
            ] {
                shas.extend(item.pointer(at).and_then(Value::as_str));
            }
            // #194: a logic item's data assets, a catalog among them.
            shas.extend(data_assets(item));
        }
        let rigs = lowered.get("assets").and_then(Value::as_object);
        shas.extend((rigs.into_iter().flatten()).filter_map(|(_, a)| a.get("bone_map")?.as_str()));
        shas.extend(named.iter().copied().flatten());
        let bytes = |sha: &str| crate::evidence::read(&self.scenario.evidence, sha);
        let read = |sha: &str| Some((sha.to_string(), deep_canvas::base64::encode(&bytes(sha)?)));
        let encoded = shas.into_iter().filter_map(read);
        Value::Object(encoded.map(|(s, b)| (s, json!(b))).collect())
    }

    /// #194: the record of each catalog among the data assets a lowered document's logic items
    /// name, by hash, as `catalog_import` kept it beside the bytes (`catalogs/<sha256>.json`).
    fn catalogs_of(&self, lowered: &Value) -> Value {
        let items = lowered
            .get("items")
            .and_then(Value::as_object)
            .into_iter()
            .flatten();
        let dir = self.scenario.evidence.join("catalogs");
        let records = items.flat_map(|(_, i)| data_assets(i)).filter_map(|sha| {
            let text = std::fs::read_to_string(dir.join(format!("{sha}.json"))).ok()?;
            Some((sha.to_string(), serde_json::from_str::<Value>(&text).ok()?))
        });
        Value::Object(records.collect())
    }
}

/// The data assets a logic item names in `assets`, by hash.
fn data_assets(item: &Value) -> impl Iterator<Item = &str> {
    let list = item.pointer("/params/assets").and_then(Value::as_array);
    list.into_iter().flatten().filter_map(Value::as_str)
}

/// #457: camera.framing's `sweeps: from_brief` (its default) as the claim's brief's own
/// `sweeps`, which it runs across; a brief with none sweeps nothing.
fn with_brief_sweeps(r: &Requirement, brief: Option<&Value>) -> Requirement {
    let mut check = r.check.clone();
    if check["kind"] == deep_canvas_loop::framing::KIND
        && check.get("sweeps").is_none_or(|s| s == "from_brief")
    {
        if let Some(m) = check.as_object_mut() {
            match brief
                .and_then(|b| b.get("sweeps"))
                .filter(|s| s.is_object())
            {
                Some(s) => m.insert("sweeps".into(), s.clone()),
                None => m.remove("sweeps"),
            };
        }
    }
    Requirement {
        id: r.id.clone(),
        check,
    }
}

/// Adds `ms` (or a count) to a row's timing `key`, summed over its deliverables (#457).
fn add_timing(timing: &mut Map<String, Value>, key: &str, v: f64) {
    let was = timing.get(key).and_then(Value::as_f64).unwrap_or(0.0);
    timing.insert(key.into(), json!(was + v));
}

/// #407: a film audit's or flicker check's row: BLOCKED where it can't decide (a script with no
/// stated rate, a locale no caption profile covers), FAIL on any error, else PASS, with the parts
/// it didn't run listed and never passed.
fn film_row(r: &Requirement, issues: &[Value], blocked: &[Value], not_run: &[&str]) -> Value {
    let mut row = Map::new();
    row.insert("id".into(), json!(r.id));
    row.insert("kind".into(), r.check["kind"].clone());
    row.insert("machines".into(), json!("any"));
    row.insert("determinism".into(), json!("exact"));
    row.insert("issues".into(), json!(issues));
    if !not_run.is_empty() {
        row.insert("not_run".into(), json!(not_run));
    }
    if !blocked.is_empty() {
        return done(row, "BLOCKED", blocked.to_vec());
    }
    let result = if issues.iter().any(|i| i["severity"] == "error") {
        "FAIL"
    } else {
        "PASS"
    };
    done(row, result, Vec::new())
}

/// A module's check kind run on the lowered document for the check input `input`: its errors
/// and warnings as a reply carries them, naming the check kind and the module. A notice decides
/// nothing and is left out.
pub fn run_check(
    hub: &Hub<'_>,
    check: &deep_canvas::registry::Check,
    kind: &str,
    module: &str,
    lowered: &Value,
    input: &Value,
) -> Vec<Value> {
    (check.run)(lowered, input)
        .into_iter()
        .filter(|(_, raised)| raised.severity != "notice")
        .map(|(id, raised)| raised_json(hub, kind, module, &id, raised))
        .collect()
}

/// An issue a module's check raised, as a reply carries it, naming the check kind.
pub(crate) fn raised_json(
    hub: &Hub<'_>,
    kind: &str,
    module: &str,
    id: &str,
    raised: Raised,
) -> Value {
    let mut issue = Issue::error(raised.code, id, raised.path, Value::Null, &raised.what);
    issue.severity = raised.severity;
    issue.fix = fix_of(hub, module, raised.code);
    issue.fix_ops = raised.fix_ops;
    let mut out = issue.to_json();
    out["check"] = json!(kind);
    out["module"] = json!(module);
    out
}
