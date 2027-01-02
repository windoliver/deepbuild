use std::sync::Arc;

use super::*;
use crate::scene3d::look::PATCH_IN_HELD;
use crate::states::{keys_unchanged, taken_for_creates};
use entries::entry_deletes;
pub use paths::paths_of;
use paths::{merge_paths, written_paths};

mod entries;
mod history;
mod paths;

impl Hub<'_> {
    /// Opens every shared document: from the state folder's record when it has one (a restart),
    /// else at revision 0, the stored document; and each minted one the hub's record holds (#1721).
    pub fn open_shared(&mut self) {
        let scenario = self.scenario;
        for (id, seed) in &scenario.seeds {
            let mut doc = seed.clone();
            if let Some(fields) = doc.as_object_mut() {
                fields.insert("id".into(), json!(id.to_ascii_lowercase()));
            }
            let checked = check_packed(&doc, &self.startup.sealed, &self.packs);
            let mut issues = checked.issues;
            // #407: a film a claim's definition audits holds the film audit's issues too.
            if let Some(found) = self.admission_issues(id, &doc) {
                issues.extend(found);
            }
            let mut expansions = checked.expansions;
            let mut shared = Shared::open(id, doc, issues, checked.notices);
            if let Some(state) = &self.scenario.state {
                restore(
                    &mut shared,
                    &mut expansions,
                    state,
                    &self.startup.sealed,
                    &self.packs,
                    self.scenario.planted,
                );
            }
            shared.find_older();
            self.expansions.insert(id.clone(), expansions);
            self.shared.insert(id.clone(), shared);
            self.closure_history(id);
        }
        self.open_recorded();
    }

    /// The index of the revision a read shows: the newest one current at the hub's time.
    pub fn shown(&self, doc: &str) -> Option<usize> {
        let shared = self.shared.get(doc)?;
        shared
            .revs
            .iter()
            .rposition(|r| r.current_at.is_none_or(|t| t <= self.now))
    }

    /// The writer a call acts as, and the session it acts for.
    fn acting(&self, via: &Via) -> Option<(Writer, Option<String>)> {
        let (writer, _) = self.writer(via)?;
        let session = self.session_of(via, &writer);
        Some((writer, session))
    }

    /// `lost` for this writer on this document, reported once.
    fn take_lost(&mut self, doc: &str, writer: &Writer, reply: &mut Map<String, Value>) {
        let lost = self
            .shared
            .get_mut(doc)
            .and_then(|s| s.lost.remove(&writer.text()))
            .unwrap_or_default();
        if !lost.is_empty() {
            reply.insert("lost".into(), json!(lost));
        }
    }

    /// A patch or an undo, checked at `checked` (the clock's time, else 0) after arriving at
    /// `arrived`: its reply, the Patch result.
    pub fn patch(&mut self, call: &PatchCall, arrived: Option<i64>, checked: i64) -> Value {
        self.as_shared(&call.doc, |hub| {
            let shared = hub.shared.get(&call.doc);
            let Some(own) = shared.and_then(|s| hub.own_look(&s.doc, PATCH_IN_HELD)) else {
                return hub.patch_shared(call, arrived, checked);
            };
            let held = (hub.look.clone(), hub.look_def.clone());
            (hub.look, hub.look_def) = own;
            let reply = hub.patch_shared(call, arrived, checked);
            (hub.look, hub.look_def) = held;
            reply
        })
    }

    fn patch_shared(&mut self, call: &PatchCall, arrived: Option<i64>, checked: i64) -> Value {
        let mut reply = Map::new();
        let started = Instant::now();
        let outcome = self.check_patch(call, checked, &mut reply);
        let apply_ms = started.elapsed().as_secs_f64() * 1000.0;
        let current_rev = self.shared.get(&call.doc).map_or(0, |s| s.current().rev);
        let nothing = |name, issues| {
            let zero = json!({"created": {}, "updated": 0, "deleted": {}, "unchanged": true});
            (
                name,
                current_rev,
                zero,
                Vec::new(),
                issues,
                Map::new(),
                None,
            )
        };
        let (name, rev, achieved, undo, issues, ids, current) = match outcome {
            Outcome::Applied(a) => {
                let Applied {
                    rev,
                    achieved,
                    cost,
                    undo,
                    ids,
                    current_at,
                    carried,
                    notices,
                } = *a;
                reply.insert("cost_delta".into(), cost);
                if !notices.is_empty() {
                    reply.insert("notices".into(), Value::Array(notices));
                }
                ("applied", rev, achieved, undo, carried, ids, current_at)
            }
            Outcome::Refused(issues) => nothing("refused", issues),
            // #1415: nothing changed, so no revision: the code and the current revision's hash.
            Outcome::NoChange => {
                let shared = &self.shared[&call.doc];
                let hash = shared.hash(shared.revs.len() - 1, &self.startup.sealed);
                reply.insert("code".into(), json!("no_change"));
                reply.insert("hash".into(), json!(hash));
                nothing("no_change", Vec::new())
            }
            Outcome::Conflict { ids, writers } => {
                let writers: Vec<Value> = writers.iter().map(Writer::to_json).collect();
                reply.insert("conflict".into(), json!({"ids": ids, "writers": writers}));
                let issue = Issue {
                    ids: ids.clone(),
                    ..Issue::envelope(
                        "stale_base",
                        "base".into(),
                        json!(ids),
                        "another writer changed what this patch touches since its base",
                    )
                };
                nothing("conflict", vec![issue])
            }
        };
        reply.insert("outcome".into(), json!(name));
        reply.insert("rev".into(), json!(rev));
        reply.insert("ids".into(), Value::Object(ids));
        reply.insert("achieved".into(), achieved);
        // Errors first, inlined up to the read cap, with `truncated` when cut.
        let mut issues: Vec<Value> = issues.iter().map(Issue::to_json).collect();
        planted_fix(self.scenario.planted, &mut issues);
        order_issues(&mut issues);
        let shown = inline_count(&issues);
        if shown < issues.len() {
            reply.insert("truncated".into(), truncated(&issues, shown));
        }
        issues.truncate(shown);
        reply.insert("issues".into(), json!(issues));
        // Nothing applied changes nothing.
        if !reply.contains_key("cost_delta") {
            let none = json!({"cpu_ms": 0, "gpu_ms": 0, "vertices": 0, "lights": 0, "gpu_mb": 0});
            reply.insert("cost_delta".into(), none);
        }
        reply.insert("undo".into(), json!(undo));
        if call.timed {
            reply.insert("timing".into(), json!({"apply_ms": apply_ms}));
        }
        // The expansions of the revision current after the patch (#306), as its check made them.
        if let Some(expansions) = self.expansions.get(&call.doc) {
            crate::packs::reply(expansions, None, false, &mut reply);
        }
        if let Some(arrived) = arrived {
            reply.insert("arrived".into(), json!(arrived));
            reply.insert("checked".into(), json!(checked));
            reply.insert("current".into(), json!(current));
        }
        let reply = Value::Object(reply);
        self.note_outcome(&call.doc, &reply);
        reply
    }

    fn check_patch(
        &mut self,
        call: &PatchCall,
        checked: i64,
        reply: &mut Map<String, Value>,
    ) -> Outcome {
        let refused = |code: &'static str, path: &str, what: &str| {
            Outcome::Refused(vec![Issue::envelope(code, path.into(), Value::Null, what)])
        };
        let Some((writer, session)) = self.acting(&call.via) else {
            return refused("ref_unresolved", "session", "the call binds to no session");
        };
        if let Some(issue) = self.unread_issue(&call.doc) {
            return Outcome::Refused(vec![issue]);
        }
        if !self.shared.contains_key(&call.doc) {
            return refused("ref_unresolved", "doc", "no shared document has this ID");
        }
        // #1415: a patch or an undo its session's state refuses is answered with the cell's code.
        if let Some(issue) = self.patch_refused(&call.doc, &call.body, reply) {
            return Outcome::Refused(vec![issue]);
        }
        self.take_lost(&call.doc, &writer, reply);
        if call.refused {
            return Outcome::Refused(Vec::new());
        }
        // A writer's quota: patches applied in the second before this check, the bytes a message
        // carries and the documents it writes; the items its layer holds are counted below.
        let quota = session
            .as_ref()
            .and_then(|s| self.scenario.quotas.get(s))
            .copied()
            .unwrap_or_default();
        if let Some(cap) = quota.patches_per_s {
            let times = self.applied_at.entry(writer.text()).or_default();
            times.retain(|t| *t > checked - FLICKS);
            if times.len() >= cap as usize {
                let what = "this writer's patches a second are spent";
                return refused("over_quota", "patch", what);
            }
        }
        if let (Some(cap), Body::Patch(p)) = (quota.msg_bytes, &call.body) {
            let bytes = serde_json::to_vec(p).map_or(usize::MAX, |b| b.len());
            if bytes > cap as usize {
                let what = format!(
                    "the patch is {bytes} bytes; this writer's messages carry at most {cap}"
                );
                return refused("too_large", "patch", &what);
            }
        }
        let written = self.written.get(&writer.text());
        if let Some(cap) = quota.docs {
            let count = written.map_or(0, |w| w.len());
            if !written.is_some_and(|w| w.contains(&call.doc)) && count >= cap as usize {
                let what = format!("this writer writes at most {cap} shared documents");
                return refused("over_quota", "doc", &what);
            }
        }
        let shared = &self.shared[&call.doc];
        let (cur, next_rev) = (shared.current().rev, shared.next_rev());
        let minted = shared.numbers.is_some();
        let (patch, base, undoing) = match &call.body {
            Body::Patch(p) => (p.clone(), p["base"].as_u64().unwrap_or(cur), None),
            Body::Undo { patch, of } => {
                let Some(target) = shared
                    .revs
                    .iter()
                    .position(|r| r.patch.as_deref() == Some(of))
                else {
                    return refused(
                        "ref_unresolved",
                        "undo/of",
                        "no revision applied this patch",
                    );
                };
                let t = &shared.revs[target];
                // An agent can't undo your change, and nobody undoes over another writer's.
                if t.writer.as_ref() != Some(&writer) {
                    let what = "an undo is by the writer whose change it undoes";
                    return refused("undo_conflict", "undo/of", what);
                }
                if shared.revs[target + 1..]
                    .iter()
                    .any(|r| r.writer.as_ref() != Some(&writer) && overlaps(&r.paths, &t.paths))
                {
                    let what = "another writer changed what this undo would put back";
                    return refused("undo_conflict", "undo/of", what);
                }
                let p = json!({"patch": patch, "doc": call.doc, "base": cur,
                               "reason": format!("undo {of}"), "ops": []});
                (p, cur, Some(target))
            }
        };
        if base > cur {
            return refused("stale_base", "base", "no such revision yet");
        }
        // A stale base rebases when no ID the patch touches changed since; otherwise it's a
        // conflict naming both writers. (The planted path-granular rebase merges a patch whose
        // paths no later revision wrote, as computed on its base.)
        let mut base_doc = None;
        let mut path_merge: Option<Value> = None;
        if base < cur && undoing.is_none() {
            let targets_only = self.scenario.planted == Some(Planted::RebaseCountsOpTargetsOnly);
            let (base_items, _) = shared.at(base as usize);
            let touches = touched_in(&patch, &base_items, targets_only);
            let mut ids = BTreeSet::new();
            let mut writers = vec![writer.clone()];
            for r in &shared.revs[base as usize + 1..] {
                let hit: Vec<&String> = r.changed.intersection(&touches).collect();
                if !hit.is_empty() {
                    ids.extend(hit.into_iter().cloned());
                    if let Some(w) = r.writer.as_ref().filter(|w| !writers.contains(w)) {
                        writers.push(w.clone());
                    }
                }
            }
            // Planted (#1941): every stale patch a conflict, on all it touches.
            if ids.is_empty() && self.scenario.planted == Some(Planted::StaleFixNeverRebases) {
                ids = touches.clone();
            }
            if !ids.is_empty() {
                let by_path = self.scenario.planted == Some(Planted::RebaseByPath)
                    && written_paths(&patch).is_some_and(|written| {
                        !shared.revs[base as usize + 1..].iter().any(|r| {
                            r.paths
                                .iter()
                                .any(|p| p.1.is_empty() || written.contains(p))
                        })
                    });
                if !by_path {
                    let ids = ids.into_iter().collect();
                    return Outcome::Conflict { ids, writers };
                }
                path_merge = Some(shared.at(base as usize).0.into_owned());
            }
            // A reorder's key falls between its neighbors as the patch's base had them.
            let reorders = patch["ops"]
                .as_array()
                .is_some_and(|ops| ops.iter().any(|o| o["op"] == "reorder"));
            if reorders {
                base_doc = Some(shared.at(base as usize).0.into_owned());
            }
        }

        // #1801: a `delete` naming an entry of a map keyed by ID besides `items` (a constraint, a
        // driver) removes that entry, as it removes an item, for the writer whose layer holds it.
        let (patch, entries) = entry_deletes(patch, &shared.doc);
        let mine = layer_of(&shared.doc, &writer);
        if let Some((map, id)) = entries
            .iter()
            .find(|k| writer.kind != WriterKind::You && shared.owners.get(*k) != mine.as_ref())
        {
            let issue = Issue::error(
                "not_your_layer",
                id,
                format!("{map}/{id}"),
                Value::Null,
                "the entry is in another writer's layer",
            );
            return Outcome::Refused(vec![issue]);
        }
        // The writer's layer, added when it has none: a change to the envelope, so the whole
        // document is checked again.
        let layer_text = writer.text();
        let found = mine;
        let added = found.is_none().then(|| shared.envelope());
        let layer = match found {
            Some(l) => l,
            None => {
                let mut doc =
                    std::mem::take(&mut self.shared.get_mut(&call.doc).expect("open").doc);
                let l = self.add_layer(&mut doc, &writer);
                self.shared.get_mut(&call.doc).expect("open").doc = doc;
                l
            }
        };
        let shared = self.shared.get_mut(&call.doc).expect("open");
        // The patch applies to the writer's layer as the load migrated it (#1960), so an op
        // names a param by its current name: the layer's pack-kind items take their migrated
        // kind and params first, and come back as stored when the patch doesn't commit.
        let mut stored = pack_kinds::store_migrations(&mut shared.doc, &layer, &self.packs);
        if minted {
            minted::write_defaults(&mut shared.doc, &patch, &self.startup.sealed, &mut stored);
        }
        // An undo of a revision that deleted entries of this layer puts them back (#1801).
        let restores: Vec<(String, String, Value)> = undoing
            .and_then(|t| {
                let rev = &shared.revs[t];
                let (fields, owners) = rev.envelope_before.as_ref()?;
                let gone =
                    |map: &str, id: &str| shared.doc.get(map).and_then(|m| m.get(id)).is_none();
                Some(
                    owners
                        .iter()
                        .filter(|((map, id), l)| {
                            **l == layer && rev.changed.contains(id) && gone(map, id)
                        })
                        .filter_map(|((map, id), _)| {
                            let entry = fields.get(map.as_str())?.get(id.as_str())?.clone();
                            Some((map.clone(), id.clone(), entry))
                        })
                        .collect(),
                )
            })
            .unwrap_or_default();
        // The entries it deletes go now, and those it puts back come back, the envelope before
        // kept to undo them and to rebuild the revision before (#1801).
        let removed_entries =
            (!entries.is_empty() || !restores.is_empty()).then(|| shared.envelope());
        for (map, id) in &entries {
            if let Some(m) = shared
                .doc
                .get_mut(map.as_str())
                .and_then(Value::as_object_mut)
            {
                m.shift_remove(id.as_str());
            }
            shared.owners.remove(&(map.clone(), id.clone()));
        }
        for (map, id, entry) in &restores {
            if !shared.doc[map.as_str()].is_object() {
                shared.doc[map.as_str()] = json!({});
            }
            shared.doc[map.as_str()][id.as_str()] = entry.clone();
            shared
                .owners
                .insert((map.clone(), id.clone()), layer.clone());
        }
        let take_back = |shared: &mut Shared, patched: &Patched| {
            rollback(&mut shared.doc, patched);
            for (id, was) in &stored {
                shared.doc["items"][id.as_str()] = was.clone();
            }
            if let Some((fields, owners)) = added.as_ref().or(removed_entries.as_ref()) {
                let items = shared.doc["items"].take();
                shared.doc = Value::Object(fields.clone());
                shared.doc["items"] = items;
                shared.owners = owners.clone();
            }
        };
        // #280: a writer's patch to a net.feel's profile, items or bounds is refused (crate::net).
        let theirs = writer.kind != WriterKind::You && undoing.is_none();
        if let Some(issue) = crate::net::feel_patched(&shared.doc, &patch).filter(|_| theirs) {
            take_back(shared, &Patched::default());
            return Outcome::Refused(vec![issue]);
        }
        // Planted (#1415): a create of an ID the document holds replaces the item that holds it.
        let overwritten = match self.scenario.planted == Some(Planted::CreateOverwrites) {
            true if undoing.is_none() => taken_for_creates(&mut shared.doc, &patch),
            _ => Patched::default(),
        };
        let applied = match undoing {
            Some(target) => {
                // The pack versions it named in place of others, named back (#1961).
                let pins = shared.revs[target]
                    .envelope_before
                    .as_ref()
                    .map(|(fields, _)| fields.get("packs").cloned().unwrap_or(Value::Null))
                    .filter(|was| *was != shared.at(target).0["packs"]);
                let t = &shared.revs[target];
                put_back(&mut shared.doc, &t.before, &t.paths, &layer).map(|mut p| {
                    if let Some(was) = pins {
                        p.packs_before = Some(std::mem::replace(&mut shared.doc["packs"], was));
                    }
                    p
                })
            }
            None => {
                // The build knows the kinds its canvas modules register, too.
                let kinds = self.startup.sealed.kinds();
                let known = |kind: &str| {
                    knows(kind) || !matches!(lookup(&kinds, kind), Lookup::UnknownKind)
                };
                let writing = Writing {
                    layer: &layer,
                    writer: &layer_text,
                    you: writer.kind == WriterKind::You,
                    base: base_doc.as_ref(),
                    knows: &known,
                    packs: Some(&self.packs),
                };
                match path_merge.take() {
                    Some(mut on_base) => {
                        match apply_ops(&mut on_base, &patch, "patch", &call.doc, &writing) {
                            Ok(_) => Ok(merge_paths(&mut shared.doc, &on_base, &patch)),
                            Err(e) => Err(e),
                        }
                    }
                    None => apply_ops(&mut shared.doc, &patch, "patch", &call.doc, &writing),
                }
            }
        };
        let mut patched = match applied {
            Ok(p) => p,
            Err(issue) => {
                take_back(shared, &overwritten);
                return Outcome::Refused(vec![*issue]);
            }
        };
        patched.before.extend(overwritten.before);
        if let Some(row) = minted
            .then(|| crate::hub::current_in(&self.revisions, &call.doc))
            .flatten()
        {
            minted::break_outs(&row.doc, &mut shared.doc, &layer, &mut patched);
        }
        // #1415: ops that leave every item's content key and the envelope as they were change
        // nothing: no revision, no undo step. Planted: it commits a new revision, as the base did.
        let envelope =
            added.is_some() || removed_entries.is_some() || patched.packs_before.is_some();
        let commits = self.scenario.planted == Some(Planted::NoOpCommits);
        let same = keys_unchanged(&patched, &shared.doc, &self.startup.sealed, minted);
        if undoing.is_none() && !envelope && !commits && same {
            take_back(shared, &patched);
            return Outcome::NoChange;
        }
        let mut changed = patched.changed(&shared.doc);
        changed.extend(entries.iter().map(|(_, id)| id.clone()));
        changed.extend(restores.iter().map(|(_, id, _)| id.clone()));
        let last = Rc::clone(&shared.current().issues);
        // Re-checked incrementally where the patch reached only items; else in full, which
        // expands the recipe instances again (#306): the one check, never per frame.
        let mut expansions = None;
        let mut notices = Vec::new();
        let mut skipped = Vec::new();
        let mut costless = None;
        // A minted document's is checked in full, as its whole revision is (#1721).
        let issues = if added.is_some() || removed_entries.is_some() || minted {
            None
        } else {
            if shared.referrers.as_ref().is_none_or(|(rev, _)| *rev != cur) {
                shared.referrers = Some((cur, Referrers::of(&shared.doc)));
            }
            let (_, referrers) = shared.referrers.as_ref().expect("made above");
            recheck_with(
                &mut shared.doc,
                &last,
                &changed,
                &self.startup.sealed,
                referrers,
                &self.packs,
            )
        }
        .unwrap_or_else(|| {
            // #1801: the meter holds each asset's bytes on the device and a mesh's vertices.
            let sealed = &self.startup.sealed;
            let sizes = crate::sizes::of(
                &shared.doc,
                sealed,
                &self.scenario.evidence,
                &mut self.media.sizes,
            );
            let result = check_sized(&shared.doc, sealed, &self.packs, &sizes);
            expansions = Some(result.expansions);
            costless = Some(!result.costs);
            notices = crate::probe::notices_less_drawn(&shared.doc, &result.notices);
            skipped = crate::verdict::unknown_items(&notices);
            result.issues
        });
        let items_only =
            undoing.is_none() && added.is_none() && removed_entries.is_none() && !minted;
        let mut videos = match &shared.videos {
            Some((rev, videos)) if *rev == cur && items_only => {
                let mut videos = videos.clone();
                crate::video::revise_item_videos(&mut videos, &shared.doc, patched.before.keys());
                videos
            }
            _ => crate::video::item_videos(&shared.doc),
        };
        let drawn = crate::video::videos_named(&shared.doc, &videos);
        // #407: a film a claim's definition audits gets the film audit's issues at show time,
        // read afresh on the patched document; those its last good revision had come back
        // carried.
        let audited = if self.audits_film(&call.doc) {
            let now = self.shared[&call.doc].doc.clone();
            self.admission_issues(&call.doc, &now)
        } else {
            None
        };
        let transfers = self.transfer_issues(drawn);
        let shared = self.shared.get_mut(&call.doc).expect("open");
        let mut issues = match audited {
            Some(found) => {
                let mut kept: Vec<Issue> = issues
                    .into_iter()
                    .filter(|i| !crate::film_audit::audit_code(i.code))
                    .collect();
                kept.extend(found);
                kept
            }
            None => issues,
        };
        issues.extend(transfers);
        let (had, now) = (self.expansions.get(&call.doc), expansions.as_deref());
        let now = now.unwrap_or_default();
        issues.extend(foreign_expansions(&shared.doc, had, now, &layer));
        // An undo may put back an issue the revision it undoes was made on already held.
        let mut allowed = (*last).clone();
        if let Some(t) = undoing.filter(|t| *t > 0) {
            allowed.extend(shared.revs[t - 1].issues.iter().cloned());
        }
        let planted = self.scenario.planted;
        let mut refusals = blocking(&issues, &allowed, &shared.doc, &layer, &changed, planted);
        if !refusals.is_empty() {
            // #1801: a removed item that rows still name: its refusal lists every one of them.
            // #3379: so does a removed control a logic item still reads.
            let removed: Vec<Name> = patched
                .removed
                .iter()
                .map(|(id, _)| Name::Item(id.clone()))
                .chain(
                    entries
                        .iter()
                        .filter(|(map, _)| map == "controls")
                        .map(|(_, id)| Name::Control(id.clone())),
                )
                .collect();
            name_referrers(
                &mut refusals,
                &shared.doc,
                &removed,
                &self.startup.sealed,
                planted,
            );
            take_back(shared, &patched);
            return Outcome::Refused(refusals);
        }
        // #935: a strip or spawn template naming a generated sound's asset before its audio.gen
        // passes; only a document that declares `sounds` is read again.
        if shared.doc.get("sounds").is_some() {
            let now = std::mem::take(&mut shared.doc);
            let unpassed = self.unpassed_sounds(&now);
            let shared = self.shared.get_mut(&call.doc).expect("open");
            shared.doc = now;
            if !unpassed.is_empty() {
                take_back(shared, &patched);
                return Outcome::Refused(unpassed);
            }
        }
        let shared = self.shared.get_mut(&call.doc).expect("open");
        let kept = carried(&issues, &allowed, planted);
        let three = three_after(shared, &patched, cur, items_only);
        let checked_items = patched.before.len();
        // The marks module checks what the patch wrote, and counts what it costs.
        let cost = match marks_check(
            &shared.doc,
            &patched.before,
            &self.look.light,
            &self.startup.sealed,
            minted,
            three,
        ) {
            Ok(cost) => cost,
            Err(issue) => {
                take_back(shared, &patched);
                return Outcome::Refused(vec![*issue]);
            }
        };
        if let Some(cap) = quota.items {
            let mine =
                |i: Option<&Value>| i.is_some_and(|i| i["layer"].as_str() == Some(layer.as_str()));
            let now = shared.doc["items"]
                .as_object()
                .map_or(0, |i| i.values().filter(|v| mine(Some(v))).count());
            // What the patch added to the layer: what it created or took, less what it deleted.
            let added: i64 = patched
                .before
                .iter()
                .map(|(id, was)| {
                    i64::from(mine(shared.doc["items"].get(id))) - i64::from(mine(was.as_ref()))
                })
                .sum();
            if now > cap as usize && added > 0 {
                take_back(shared, &patched);
                let what =
                    format!("this writer's layer would hold {now} items; its quota is {cap}");
                return refused("over_quota", "items", &what);
            }
        }
        let achieved = patched.achieved(&shared.doc);
        let (undo, ids) = (patched.undo(&shared.doc), patched.ids.clone());
        if shared.older.contains(&layer) {
            for (id, was) in store_migrations(&mut shared.doc, &layer) {
                patched.before.entry(id).or_insert(Some(was));
            }
        }
        // A pack kind's items at an earlier major of their pinned pack's kind, too (#1956).
        for (id, was) in pack_kinds::store_migrations(&mut shared.doc, &layer, &self.packs) {
            patched.before.entry(id).or_insert(Some(was));
        }
        // Each item the layer's migration moved before the ops, as the revision before held it.
        for (id, was) in &stored {
            // Planted (#1960): the store keeps its migrated params under the major it was saved at.
            if planted == Some(Planted::StoreMigratedParamsUnderSavedMajor) {
                if let Some(item) = shared.doc["items"].get_mut(id) {
                    item["kind"] = was["kind"].clone();
                }
            }
            patched.before.insert(id.clone(), Some(was.clone()));
        }
        // #1721: a minted document's revision is its session's too: what it draws is checked as a
        // whole revision's is.
        let mut admitted = None;
        if minted {
            let (doc, drawn) = (shared.doc.clone(), expansions.get_or_insert_default());
            match self.admitted(&call.doc, doc, drawn, skipped, &issues) {
                Ok(made) => admitted = Some(made),
                Err(errors) => {
                    take_back(self.shared.get_mut(&call.doc).expect("open"), &patched);
                    return Outcome::Refused(errors);
                }
            }
        }
        let shared = self.shared.get_mut(&call.doc).expect("open");
        // A dry run returns what the commit would, and commits nothing.
        if patch.get("dry_run") == Some(&json!(true)) {
            take_back(shared, &patched);
            reply.insert("dry_run".into(), json!(true));
            return Outcome::Applied(Box::new(Applied {
                rev: cur,
                achieved,
                cost,
                undo: Vec::new(),
                ids,
                current_at: None,
                carried: kept,
                notices: self.notices_reply(&call.doc, &notices),
            }));
        }
        let patch_id = patch["patch"].as_str().unwrap_or_default().to_string();
        let current_at = self.scenario.clock.map(|c| c.latch_from(checked));
        let admitted = admitted.map(|made| made.into_shared(&mut shared.doc));
        let next = Rev {
            rev: next_rev,
            base_rev: base,
            writer: Some(writer.clone()),
            patch: Some(patch_id.clone()),
            reason: patch["reason"].as_str().unwrap_or_default().to_string(),
            changed,
            paths: paths_of(&patched.before, &shared.doc),
            before: patched.before.clone(),
            // A layer added, entries deleted (#1801), or another pack version named (#1961): the
            // envelope before.
            envelope_before: added
                .clone()
                .or_else(|| removed_entries.clone())
                .or_else(|| {
                    patched.packs_before.as_ref().map(|packs| {
                        let (mut fields, owners) = shared.envelope();
                        fields.insert("packs".into(), packs.clone());
                        (fields, owners)
                    })
                })
                .or_else(|| shared.requires_dropped(&admitted.as_ref()?.doc)),
            issues: Some(Rc::clone(&last))
                .filter(|l| **l == issues)
                .unwrap_or_else(|| Rc::new(issues)),
            // The check ran before the writer's layer was migrated and stored: `read` takes the
            // stored revision's notices when asked.
            notices: OnceCell::new(),
            hash: admitted.as_ref().map_or_else(OnceCell::new, minted::Admitted::hash),
            current_at,
        };
        if self.commit(&call.doc, next, session, &recorded_by(&call.via), &achieved) {
            if let Some(made) = admitted {
                self.adopt(&call.doc, made);
            }
            if let Some(expansions) = expansions {
                let doc = &self.shared[&call.doc].doc;
                let planted = self.scenario.planted;
                let cache = &mut self.expansion_cache;
                let expansions = crate::packs::planted_cache(planted, cache, doc, expansions);
                self.expansions.insert(call.doc.clone(), expansions);
            }
            // The writer's layer holds no older major now: this patch migrated it.
            let shared = self.shared.get_mut(&call.doc).expect("open");
            shared.older.remove(&layer);
            let now = shared.revs.last().expect("committed");
            crate::video::revise_item_videos(&mut videos, &shared.doc, now.before.keys());
            shared.videos = items_only.then_some((now.rev, videos));
            let unmigrated = stored.is_empty() && now.before.len() == checked_items;
            shared.three = unmigrated.then_some((now.rev, three));
            // Its referrers follow the items it changed to the revision it made.
            if let Some((rev, referrers)) = shared.referrers.as_mut().filter(|(r, _)| *r == cur) {
                let now = shared.revs.last().expect("committed");
                for (id, was) in &now.before {
                    referrers.update(id, was.as_ref(), shared.doc["items"].get(id));
                }
                if !unmigrated {
                    referrers.costless(false);
                } else if let Some(costless) = costless {
                    referrers.costless(costless);
                }
                *rev = now.rev;
            }
            self.applied_at
                .entry(writer.text())
                .or_default()
                .push(checked);
            self.written
                .entry(writer.text())
                .or_default()
                .insert(call.doc.clone());
        } else {
            // Acknowledged as applied here, and never current: the writer hears on its next call.
            let shared = self.shared.get_mut(&call.doc).expect("open");
            let _ = admitted.map(|made| made.into_shared(&mut shared.doc));
            take_back(shared, &patched);
            shared.lost.entry(writer.text()).or_default().push(patch_id);
        }
        Outcome::Applied(Box::new(Applied {
            rev: next_rev,
            achieved,
            cost,
            undo,
            ids,
            current_at,
            carried: kept,
            notices: self.notices_reply(&call.doc, &notices),
        }))
    }

    /// A layer for `writer` in `doc`, after every other: its ID from the writer, titled with the
    /// agent's name.
    pub fn add_layer(&self, doc: &mut Value, writer: &Writer) -> String {
        let id = writer.layer_id();
        let last = doc["layers"]
            .as_object()
            .and_then(|l| l.values().filter_map(|v| v["order"].as_str()).max())
            .map(str::to_string);
        let seed = writer.text();
        let order = deep_canvas::document::key_between(last.as_deref(), None, seed.as_bytes())
            .unwrap_or_else(|| "z".into());
        let title = self.agent_name(writer).unwrap_or_else(|| "You".into());
        if !doc["layers"].is_object() {
            doc["layers"] = json!({});
        }
        doc["layers"][&id] = json!({"writer": writer.text(), "title": title, "order": order});
        id
    }

    /// Commits `next`, already applied to the document: each layer it changed written to its
    /// file by hash, then its `doc.patched` event appended, which makes it current. False when a
    /// layer file couldn't be written: the revision never becomes current, nothing of it is
    /// recorded, and the caller takes it back out.
    fn commit(
        &mut self,
        doc: &str,
        next: Rev,
        session: Option<String>,
        recorded_by: &str,
        achieved: &Value,
    ) -> bool {
        let patch = next.patch.clone().unwrap_or_default();
        let fault = self.scenario.commit_fault.as_ref();
        if fault == Some(&CommitFault::LayerFileFails(patch.clone())) {
            return false;
        }
        let shared = &self.shared[doc];
        if let Some(state) = &self.scenario.state {
            // The layers it changed: its items' layers before and after (those it migrated
            // included, which only `before` lists), and every layer whose entry in `layers` or
            // whose other entries it changed.
            let mut layers: BTreeSet<String> = BTreeSet::new();
            for id in next.changed.iter().chain(next.before.keys()) {
                let now = shared.doc["items"][id]["layer"].as_str();
                let was = next.before.get(id).and_then(|w| w.as_ref());
                for l in [now, was.and_then(|w| w["layer"].as_str())]
                    .into_iter()
                    .flatten()
                {
                    layers.insert(l.to_string());
                }
            }
            if let Some((fields, owners)) = &next.envelope_before {
                let now = shared.doc["layers"].as_object();
                let was = fields.get("layers").and_then(Value::as_object);
                for id in now.into_iter().chain(was).flat_map(|l| l.keys()) {
                    if now.and_then(|l| l.get(id)) != was.and_then(|l| l.get(id)) {
                        layers.insert(id.clone());
                    }
                }
                for (k, l) in owners.iter().chain(shared.owners.iter()) {
                    if owners.get(k) != shared.owners.get(k) {
                        layers.insert(l.clone());
                    }
                }
            }
            let mut files: Vec<Vec<u8>> = layers
                .iter()
                .map(|layer| layer_file(doc, &shared.doc, &shared.owners, layer))
                .collect();
            // #1412: what no layer file holds, the document's own fields and the entries no
            // layer owns, when it changed them.
            let own_before = next
                .envelope_before
                .as_ref()
                .map(|(fields, owners)| own_fields(fields, owners));
            let own_now = shared
                .doc
                .as_object()
                .map(|f| own_fields(f, &shared.owners));
            if own_before.is_some_and(|was| own_now.as_ref() != Some(&was)) {
                files.push(envelope_file(doc, own_now.unwrap_or_default()));
            }
            let mut written = Vec::new();
            for bytes in &files {
                match evidence::put(&state.join("layers"), bytes) {
                    Ok(sha) => written.push(sha),
                    Err(_) => return false,
                }
            }
            let at = (doc, next.rev);
            let listed = self.closure_beside_layers(&state.join("layers"), at, &shared.doc);
            let Ok(listed) = listed else {
                return false;
            };
            written.extend(listed.clone());
            if fault == Some(&CommitFault::KillAfterLayerFile(patch.clone())) {
                // As SIGKILL would: no answer, nothing after.
                std::process::abort();
            }
            let record = state.join("record.jsonl");
            let log_pos = fs::read_to_string(&record).map_or(0, |t| t.lines().count()) + 1;
            let writer = next.writer.as_ref().expect("a commit has a writer");
            // #1412: the event carries the revision's hash, which a restart checks it against.
            let hash = canonical_in(&shared.doc, &self.startup.sealed.kinds())
                .map_or(String::new(), |c| c.sha256);
            let _ = next.hash.set(hash.clone());
            let thread = (writer.kind == WriterKind::Agent).then(|| writer.id.clone());
            let ts = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_or(0, |d| d.as_millis() as u64);
            let event = json!({
                "v": 2,
                "id": ulid_of(&format!("{doc}|{}|{patch}", next.rev)),
                "kind": "doc.patched",
                "subject": format!("doc:{doc}"),
                "writer": recorded_by,
                "actor": "you",
                "scope": "you",
                "ts": ts,
                "log_pos": log_pos,
                "data": {
                    "doc": format!("doc:{doc}"),
                    "rev": next.rev,
                    "patch": patch,
                    "writer": writer.kind.name(),
                    "achieved": achieved,
                    "hash": hash,
                    "layer": writer.layer_id(),
                    "thread": thread,
                },
                "evidence": written,
            });
            let line = json!({"log_pos": log_pos, "session": session, "event": event});
            let appended = fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(&record)
                .and_then(|mut f| writeln!(f, "{line}"));
            if appended.is_err() {
                return false;
            }
            if let Some(listed) = listed {
                self.closures.named.insert(doc.to_string(), listed);
            }
        }
        self.shared
            .get_mut(doc)
            .expect("committed to an open document")
            .push(next);
        true
    }

    /// A whole revision of a shared document: the writer's layer replaced by the payload's items
    /// and entries, diffed against what that layer held, so another writer's entries never count
    /// as removed and stay as they are.
    pub fn show_shared(&mut self, show: &Show) -> Value {
        let refused =
            |code: &str| json!({"outcome": "refused", "code": code, "issues": [], "snapshots": []});
        let Some((writer, session)) = self.acting(&show.via) else {
            return refused("no_session");
        };
        let Some(panel) = self
            .scenario
            .docs
            .get(&show.doc)
            .and_then(|p| self.scenario.panels.get(p))
        else {
            return refused("ref_unresolved");
        };
        let mut reply = Map::new();
        self.take_lost(&show.doc, &writer, &mut reply);
        let shared = &self.shared[&show.doc];
        let cur = shared.current().rev;
        let last = Rc::clone(&shared.current().issues);
        let (was_doc, was_owners) = (&shared.doc, &shared.owners);
        let mut doc = was_doc.clone();
        let mut owners = was_owners.clone();
        let layer = match layer_of(&doc, &writer) {
            Some(l) => l,
            None => self.add_layer(&mut doc, &writer),
        };

        // The payload: the layer and its writer come from the connection, never from it.
        let mut issues = Vec::new();
        let claimed = "the layer and its writer come from the connection, never the payload";
        let payload = show.document.as_object().cloned().unwrap_or_default();
        if let Some(source) = doc.get("source") {
            let what = "a view of the record is rebuilt from the record, never written";
            issues.push(Issue::envelope(
                "record_view",
                "source".into(),
                source.clone(),
                what,
            ));
        }
        // #280: and so is a writer's revision that changes one.
        if writer.kind != WriterKind::You {
            issues.extend(crate::net::feel_shown(was_doc, &show.document));
        }
        // The writer's quota: the bytes its message carries, the documents it writes and the
        // items its layer would hold.
        let quota = session
            .as_ref()
            .and_then(|s| self.scenario.quotas.get(s))
            .copied()
            .unwrap_or_default();
        let bytes = serde_json::to_vec(&show.document).map_or(usize::MAX, |b| b.len());
        if quota.msg_bytes.is_some_and(|cap| bytes > cap as usize) {
            let what = "the revision is larger than this writer's messages may be";
            issues.push(Issue::envelope(
                "too_large",
                String::new(),
                json!(bytes),
                what,
            ));
        }
        let written = self.written.get(&writer.text());
        let new_doc = !written.is_some_and(|w| w.contains(&show.doc));
        if quota
            .docs
            .is_some_and(|cap| new_doc && written.map_or(0, |w| w.len()) >= cap as usize)
        {
            let what = "this writer writes no more shared documents";
            issues.push(Issue::envelope(
                "over_quota",
                "doc".into(),
                json!(show.doc),
                what,
            ));
        }
        let count = payload
            .get("items")
            .and_then(Value::as_object)
            .map_or(0, Map::len);
        if quota.items.is_some_and(|cap| count > cap as usize) {
            let what = "this writer's layer would hold more items than its quota";
            issues.push(Issue::envelope(
                "over_quota",
                "items".into(),
                json!(count),
                what,
            ));
        }
        for key in ["layers", "writer"] {
            if let Some(v) = payload.get(key) {
                issues.push(Issue::envelope(
                    "unknown_field",
                    key.into(),
                    v.clone(),
                    claimed,
                ));
            }
        }
        let items = payload.get("items").and_then(Value::as_object);
        for (id, entry) in items.into_iter().flatten() {
            if let Some(l) = entry.get("layer") {
                let path = format!("items/{id}/layer");
                issues.push(Issue::error("unknown_field", id, path, l.clone(), claimed));
            }
        }
        // The writer's layer, emptied, then filled with the payload's entries.
        let view = fill_layer(&mut doc, &mut owners, &payload, &layer, &mut issues);

        // Diffed against what the writer's layer held; the planted twin against everything.
        let whole = self.scenario.planted == Some(Planted::DiffsWholeDocument);
        let held_by = |map: &str, id: &str, entry: &Value| {
            whole
                || if map == "items" {
                    entry["layer"].as_str() == Some(layer.as_str())
                } else {
                    was_owners.get(&(map.to_string(), id.to_string())) == Some(&layer)
                }
        };
        let diff = whole_diff_by(
            Some(was_doc),
            &view,
            &held_by,
            &|_, _, _| true,
            &show.removes,
        );
        let diff = match diff {
            Ok(diff) => Some(diff),
            Err(missing) => {
                issues.extend(missing);
                None
            }
        };
        let changed = changed_between(was_doc, &doc, &self.startup.sealed);
        let started = Instant::now();
        let result = check_packed(&doc, &self.startup.sealed, &self.packs);
        let check_ms = started.elapsed().as_secs_f64() * 1000.0;
        let planted = self.scenario.planted;
        issues.extend(blocking(
            &result.issues,
            &last,
            &doc,
            &layer,
            &changed,
            planted,
        ));
        issues.extend(carried(&result.issues, &last, planted));
        // #3379: an ID the revision removes that rows still name, such as a control a logic item
        // still reads: its refusal lists every one of them, as a patch's does (#1801).
        // Each by the map it left, both when it left both.
        let gone =
            |map: &str, id: &str| was_doc[map].get(id).is_some() && doc[map].get(id).is_none();
        let removed: Vec<Name> = show
            .removes
            .iter()
            .flat_map(|id| {
                let item = gone("items", id).then(|| Name::Item(id.clone()));
                let control = gone("controls", id).then(|| Name::Control(id.clone()));
                item.into_iter().chain(control)
            })
            .collect();
        name_referrers(&mut issues, &doc, &removed, &self.startup.sealed, planted);
        issues.extend(foreign_writes(&doc, &owners, &layer));
        let had = self.expansions.get(&show.doc);
        issues.extend(foreign_expansions(&doc, had, &result.expansions, &layer));
        let mine = |id: &String| {
            ["bound_values", "status_bindings"]
                .iter()
                .any(|m| owners.get(&(m.to_string(), id.clone())) == Some(&layer))
        };
        let unreadable = unreadable_handles(&doc, |h| self.can_read(&writer, h));
        issues.extend(unreadable.into_iter().filter(|i| i.ids.iter().any(mine)));
        issues.extend(self.unresolved_look(&doc));
        let mut drawn = None;
        // A revision with 3D writer layers renders back on the GPU (#378), as a sole writer's does,
        // with its 2D items over its 3D frame (#1722).
        let three = deep_canvas_scene3d::scene::has_3d(&doc);
        let fit = !issues.iter().any(|i| i.severity == "error" && !i.carried);
        let shown = fit.then(|| Arc::new(self.frame_anew(&show.doc, &doc, three, show.t)));
        if let Some(shown) = &shown {
            // #499: a video image item draws its frame at the revision's time.
            self.renderer.videos = self.videos_at(shown, show.t, false).1;
            let videos = self.renderer.videos.clone();
            let flat = match three {
                true => self.items2d(shown, show.t),
                false => {
                    let shown = Arc::clone(shown);
                    (self.flat_drawn(shown, &self.look, show.t, videos)).map(Some)
                }
            };
            match flat {
                Ok(d) => drawn = d,
                Err(Unfit { code, path }) => issues.push(unfit_issue(code, path)),
            }
            if three {
                crate::over3d::unpin(drawn.as_mut(), shown);
            }
        }
        reply.insert("rev".into(), json!(cur));
        let kept = crate::probe::notices_less_drawn(&doc, &result.notices);
        let notices = self.notices_reply(&show.doc, &kept);
        if !notices.is_empty() {
            reply.insert("notices".into(), Value::Array(notices));
        }
        let timing = show.include.iter().any(|i| matches!(i, Include::Timing));
        let rules_ms =
            timing.then(|| crate::packs::timings(&doc, &result, &self.startup.sealed, &self.packs));
        crate::packs::reply(
            &result.expansions,
            Some((check_ms, rules_ms)),
            timing,
            &mut reply,
        );
        // #403: in a claim that names the document, an item of a kind this build doesn't know
        // blocks its checks, naming the kind, as on a sole writer's revision.
        let blocked = self.blocked_in_claim(show, &result.notices);
        if !blocked.is_empty() {
            reply.insert("blocked".into(), Value::Array(blocked));
        }
        if self.issue_reply(&issues, &mut reply) || show.refused {
            return refused_reply(reply, &issues, show.check);
        }

        // Committed: the document becomes this revision, with its expansions (#306).
        self.expansions
            .insert(show.doc.clone(), result.expansions.clone());
        let shared = self.shared.get_mut(&show.doc).expect("open");
        let before = changed
            .iter()
            .filter(|id| shared.doc["items"].get(*id).is_some() || doc["items"].get(*id).is_some())
            .map(|id| (id.clone(), shared.doc["items"].get(id).cloned()))
            .collect();
        let patched = Patched {
            before,
            ..Patched::default()
        };
        let achieved = patched.achieved(&doc);
        let paths = paths_of(&patched.before, &doc);
        let envelope_before = Some(shared.envelope());
        let was = (
            std::mem::replace(&mut shared.doc, doc),
            std::mem::replace(&mut shared.owners, owners),
        );
        let rev = cur + 1;
        let next = Rev {
            rev,
            base_rev: cur,
            writer: Some(writer.clone()),
            patch: Some(ulid_of(&format!("{}|{rev}|whole", show.doc))),
            reason: "whole revision".into(),
            changed,
            before: patched.before,
            paths,
            envelope_before,
            issues: Rc::new(result.issues),
            notices: OnceCell::from(result.notices.clone()),
            hash: OnceCell::new(),
            current_at: None,
        };
        if !self.commit(&show.doc, next, session, &recorded_by(&show.via), &achieved) {
            let shared = self.shared.get_mut(&show.doc).expect("open");
            (shared.doc, shared.owners) = was;
            reply.insert("outcome".into(), json!("refused"));
            return Value::Object(reply);
        }
        self.written
            .entry(writer.text())
            .or_default()
            .insert(show.doc.clone());
        self.shared.get_mut(&show.doc).expect("open").find_older();
        reply.insert("rev".into(), json!(rev));
        if let Some(diff) = diff {
            diff_reply(diff, &mut reply);
        }
        let visible = panel.visible;
        let pixels = show.include.iter().any(|i| matches!(i, Include::Pixels));
        if let Some(shown) = shown.filter(|_| three && visible && pixels) {
            self.pending3d = Some(self.draw3d(&shown, show.t, show.size));
            self.pending_light = self.light3d(&shown, show.t, show.size);
        }
        self.present(show, visible, drawn.as_ref(), reply)
    }

    /// `read`: the revision shown, as the reader sees it.
    pub fn read(&mut self, doc: &str, via: Option<&Via>) -> Value {
        let reader = via.and_then(|v| self.acting(v)).map(|(w, _)| w);
        let (Some(k), Some(shared)) = (self.shown(doc), self.shared.get(doc)) else {
            return json!({"outcome": "refused", "code": "ref_unresolved"});
        };
        let (shown, owners) = shared.at(k);
        let layer = reader.as_ref().and_then(|w| layer_of(&shown, w));
        let in_layer = |id: &String| shown["items"][id]["layer"].as_str() == layer.as_deref();
        let issues: Vec<Value> = shared.revs[k]
            .issues
            .iter()
            .filter(|i| {
                reader.is_none()
                    || i.ids.iter().any(in_layer)
                    || shared.stopped.as_ref() == Some(*i)
            })
            .map(Issue::to_json)
            .collect();
        let mut reply = Map::new();
        reply.insert("rev".into(), json!(shared.revs[k].rev));
        reply.insert("hash".into(), json!(shared.hash(k, &self.startup.sealed)));
        // What draws: with each instance's derived items and the expansions where the document
        // names packs (#306), the current revision's as its check made them; an older revision
        // is checked again for its own.
        if shown["packs"].as_array().is_some_and(|p| !p.is_empty()) {
            let current = k + 1 == shared.revs.len();
            match self.expansions.get(doc).filter(|_| current) {
                Some(expansions) => {
                    let drawn = crate::packs::drawn(&shown, expansions);
                    reply.insert("draws".into(), json!(draws(&drawn)));
                    crate::packs::reply(expansions, None, false, &mut reply);
                }
                None => {
                    let checked = check_packed(&shown, &self.startup.sealed, &self.packs);
                    let planted = self.scenario.planted;
                    let cache = &mut self.expansion_cache;
                    let expansions =
                        crate::packs::planted_cache(planted, cache, &shown, checked.expansions);
                    reply.insert("draws".into(), json!(draws(&checked.lowered)));
                    crate::packs::reply(&expansions, None, false, &mut reply);
                }
            }
        } else {
            reply.insert("draws".into(), json!(draws(&shown)));
        }
        reply.insert("issues".into(), json!(issues));
        // The notices of the revision's check, `migrated` among them (#1959).
        let notices = self.shared[doc].revs[k]
            .notices
            .get_or_init(|| check_packed(&shown, &self.startup.sealed, &self.packs).notices);
        let kept = crate::probe::notices_less_drawn(&shown, notices);
        reply.insert("notices".into(), json!(self.notices_reply(doc, &kept)));
        reply.insert("files".into(), json!(files(doc, &shown, &owners)));
        // The document as the load's migration left it, before expansion (#1960).
        let opened = pack_kinds::loaded(&shown, &self.startup.sealed, &self.packs);
        reply.insert("opened".into(), opened);
        reply.insert("document".into(), shown.into_owned());
        if let Some(w) = reader {
            self.take_lost(doc, &w, &mut reply);
        }
        Value::Object(reply)
    }

    /// Runs the scenario's calls, one reply each in call order. On the clock, calls arrive at
    /// their `at`; each writer's patches wait in its own queue, and one checker takes them in
    /// turn across writers, one at a time, so one writer's flood never delays another's patch.
    pub fn run_calls(&mut self) -> Vec<Value> {
        // #499: the media module's own check reads its plant from here, and #1518's cuts a reader.
        crate::mixdown::cut::begin(self);
        let physics_first = crate::physics::physics_registered_first();
        deep_play::derive::plant_registration_order(self.physics_planted(), physics_first);
        self.open_shared();
        let calls = &self.scenario.calls;
        let Some(clock) = self.scenario.clock else {
            let written: Vec<String> = calls.iter().map(|c| self.call(c).to_string()).collect();
            let read = |text: &String| serde_json::from_str(text).unwrap_or(Value::Null);
            return written.iter().map(read).collect();
        };
        let mut replies = vec![Value::Null; calls.len()];
        let mut order: Vec<usize> = (0..calls.len()).collect();
        order.sort_by_key(|i| (self.scenario.at[*i], *i));
        let fifo = self.scenario.planted == Some(Planted::OneFifoCheckQueue);
        let mut queues: Vec<(String, VecDeque<usize>)> = Vec::new();
        let mut turn = 0usize;
        let mut free_at = 0i64;
        let mut next = 0usize;
        loop {
            let queued = queues.iter().any(|(_, q)| !q.is_empty());
            let arrival = order.get(next).map(|i| self.scenario.at[*i]);
            match arrival {
                // What arrives by the time the checker is free is queued before it takes one.
                Some(at) if !queued || at <= free_at => {
                    let i = order[next];
                    next += 1;
                    self.arrive(at);
                    let Call::Patch(p) = &calls[i] else {
                        replies[i] = self.call(&calls[i]);
                        continue;
                    };
                    let key = match (fifo, self.acting(&p.via)) {
                        (true, _) => String::new(),
                        (false, Some((w, _))) => w.text(),
                        (false, None) => {
                            replies[i] = self.patch(p, Some(at), at);
                            continue;
                        }
                    };
                    // A coalesce key keeps only the latest value: a waiting patch of this writer's
                    // with the same key is superseded by this one.
                    if let Some(c) = coalesce_key(p) {
                        let writer = self.acting(&p.via).map(|(w, _)| w.text());
                        for (_, q) in &mut queues {
                            let same = |j: &usize| match &calls[*j] {
                                Call::Patch(o) => {
                                    coalesce_key(o) == Some(c)
                                        && self.acting(&o.via).map(|(w, _)| w.text()) == writer
                                }
                                _ => false,
                            };
                            if let Some(k) = q.iter().position(same) {
                                let j = q.remove(k).expect("found");
                                let Call::Patch(o) = &calls[j] else { continue };
                                replies[j] = self.superseded(o, self.scenario.at[j], None, p);
                            }
                        }
                    }
                    let queued = queues.iter().any(|(_, q)| !q.is_empty());
                    if !queued {
                        free_at = free_at.max(at);
                    }
                    match queues.iter_mut().find(|(k, _)| *k == key) {
                        Some((_, q)) => q.push_back(i),
                        None => queues.push((key, VecDeque::from([i]))),
                    }
                }
                _ if queued => {
                    // The next writer in turn with a patch waiting.
                    let n = queues.len();
                    let w = (1..=n)
                        .map(|k| (turn + k) % n)
                        .find(|w| !queues[*w].1.is_empty())
                        .expect("a queue holds a patch");
                    turn = w;
                    let i = queues[w].1.pop_front().expect("not empty");
                    free_at += clock.check;
                    self.now = free_at;
                    let Call::Patch(p) = &calls[i] else {
                        unreachable!("only patches are queued")
                    };
                    replies[i] = self.patch_with_closure(p, Some(self.scenario.at[i]), free_at);
                    // Over its quota with a coalesce key, a patch whose key a later patch of its
                    // writer's carries is superseded by that one instead.
                    let over = replies[i]["issues"]
                        .as_array()
                        .is_some_and(|l| l.iter().any(|x| x["code"] == "over_quota"));
                    if let (true, Some(c)) = (over, coalesce_key(p)) {
                        let writer = self.acting(&p.via).map(|(w, _)| w.text());
                        let later = queues.iter().flat_map(|(_, q)| q.iter()).find(|j| {
                            matches!(&calls[**j], Call::Patch(o) if coalesce_key(o) == Some(c)
                                && self.acting(&o.via).map(|(w, _)| w.text()) == writer)
                        });
                        if let Some(Call::Patch(o)) = later.map(|j| &calls[*j]) {
                            replies[i] = self.superseded(p, self.scenario.at[i], Some(free_at), o);
                        }
                    }
                }
                _ => break,
            }
        }
        // A patch reply the queue built itself, or a superseded one, skipped `call`'s stamp.
        for reply in &mut replies {
            self.stamp(reply);
        }
        replies
    }
}

/// #1972's planted fixes: a full path's fix that names `items/<path>` without the item's ID, and
/// the envelope's fix without `reason`.
fn planted_fix(planted: Option<Planted>, issues: &mut [Value]) {
    let reason = deep_canvas::document::patch_schema::ENVELOPE
        .iter()
        .find(|f| f.name == "reason")
        .map(|f| format!("\"reason\": <{}>, ", f.takes))
        .unwrap_or_default();
    for issue in issues {
        let Some(fix) = issue["fix"].as_str() else {
            continue;
        };
        let fix = match planted {
            Some(Planted::PatchFixPathWithoutId) if fix.contains("items/<id>/") => {
                let actual = issue["actual"].as_str().unwrap_or_default();
                format!("Write the path from its section: items/{actual}.")
            }
            Some(Planted::PatchFixEnvelopeWithoutReason) => fix.replace(&reason, ""),
            _ => continue,
        };
        issue["fix"] = json!(fix);
    }
}

/// A patch's coalesce key.
fn coalesce_key(call: &PatchCall) -> Option<&str> {
    match &call.body {
        Body::Patch(p) => p["coalesce_key"].as_str(),
        Body::Undo { .. } => None,
    }
}

impl Hub<'_> {
    fn audits_film(&self, doc_id: &str) -> bool {
        self.scenario.claims.iter().any(|(_, c)| {
            c.deliverables.iter().any(|d| d == doc_id)
                && c.requirements
                    .iter()
                    .any(|r| r.check["kind"] == deep_canvas::film_audit::FILM_AUDIT)
        })
    }

    /// The reply of a patch a later one with its coalesce key superseded: nothing applied, and
    /// the patch that carries its value.
    fn superseded(
        &self,
        call: &PatchCall,
        arrived: i64,
        checked: Option<i64>,
        by: &PatchCall,
    ) -> Value {
        let rev = self.shared.get(&call.doc).map_or(0, |s| s.current().rev);
        let by = match &by.body {
            Body::Patch(p) => p["patch"].clone(),
            Body::Undo { patch, .. } => json!(patch),
        };
        json!({
            "outcome": "superseded",
            "rev": rev,
            "superseded_by": by,
            "ids": {},
            "achieved": {"created": {}, "updated": 0, "deleted": {}, "unchanged": true},
            "issues": [],
            "cost_delta": {"cpu_ms": 0, "gpu_ms": 0, "vertices": 0, "lights": 0, "gpu_mb": 0},
            "undo": [],
            "arrived": arrived,
            "checked": checked,
            "current": null,
        })
    }
}
