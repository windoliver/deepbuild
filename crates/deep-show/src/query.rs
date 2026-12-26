//! `deep_query` (issue #411; the #411 acceptance README: deep_query): a revision's evaluated rows
//! and values by stable ID, with a coverage block; its summary; and the why behind one value.
//! `deep.canvas.read` is the same call made for a check plug-in, under its grant.
//!
//! A query evaluates its revision in a session of its own, so it reads exactly the revision it
//! names at the times it names, never the live session's frame. A value read through a handle
//! the reader may not read is `ref_unresolved`, never the value; an answer cut to its cap is cut
//! depth first, so every row it keeps has its parent, and its coverage block names the cut.

use std::cell::OnceCell;
use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use deep_canvas::document::{check_packed, Expansion};
use deep_canvas::schedule::core_ops::{Fields, Transform};
use deep_canvas::schedule::{default_view, Hasher, Key, Session as DocSession};
use deep_canvas::show::{Writer, WriterKind};
use deep_canvas_motion::program::{Program, Traced};
use serde_json::{json, Map, Value};

pub(crate) mod input_read;

use crate::hub::{Hub, Planted, Via};

/// The rows an answer keeps when the call names no cap.
pub const DEFAULT_CAP: usize = 200;

/// No reply passes this many bytes of JSON without a cursor (#412).
const REPLY_CAP: usize = 65_536;

/// The room the call being answered names, in bytes; 0 while it names none.
static ROOM: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);

/// Takes the room a hub call names (#2896): the hub gives each call a fifth under what its
/// client keeps of one tool result, so every page of its reply fits that client. None, the cap.
pub fn set_room(room: Option<usize>) {
    ROOM.store(room.unwrap_or(0), std::sync::atomic::Ordering::Relaxed);
}

/// The bytes the reply being built may take: the call's room, never past the cap.
pub fn reply_cap() -> usize {
    match ROOM.load(std::sync::atomic::Ordering::Relaxed) {
        0 => REPLY_CAP,
        n => n.min(REPLY_CAP),
    }
}

/// Room for the fields every reply carries: 8 KB of the 64 KB cap, an eighth of a smaller room.
pub fn margin() -> usize {
    (reply_cap() / 8).min(8_192)
}

/// The bytes a reply's list may take: the cap less the rest of the reply and room for the fields
/// every reply carries.
pub fn reply_room(reply: &Value) -> usize {
    reply_cap().saturating_sub(reply.to_string().len() + margin())
}

/// The elements of `all` from `from` that fit in `room` bytes of JSON (at least one), and where
/// the next page starts when the rest didn't fit.
pub fn fitted(all: &[Value], from: usize, room: usize) -> (Vec<Value>, Option<usize>) {
    let mut size = 0;
    let mut page = Vec::new();
    for (i, v) in all.iter().enumerate().skip(from) {
        let n = v.to_string().len() + 1;
        if size + n > room && !page.is_empty() {
            return (page, Some(i));
        }
        size += n;
        page.push(v.clone());
    }
    (page, None)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum What {
    Rows,
    Summary,
    Why,
    /// #548: logic items' arrays, fuel and traps at steps from their bake, and their region maps.
    Logic,
    /// #1801: the rows that name an item, a table row, a pack entry or an asset hash.
    RefsTo,
    /// #1801: the items and assets ranked by the meter's own terms.
    Cost,
    Operators,
    FrameCost,
    Input,
}

impl What {
    pub fn named(w: &str) -> Option<What> {
        match w {
            "cost" => Some(What::Cost),
            "operators" => Some(What::Operators),
            "frame_cost" => Some(What::FrameCost),
            "input" => Some(What::Input),
            _ => None,
        }
    }
}

pub(crate) fn evidence(dir: &str) -> std::path::PathBuf {
    let root = std::path::PathBuf::from(dir);
    let held = root.clone();
    deep_effects_source::set_reader(Box::new(move |sha: &str| {
        let (head, tail) = (sha.get(..2)?, sha.get(2..)?);
        std::fs::read_to_string(held.join(head).join(tail)).ok()
    }));
    let held = root.clone();
    deep_canvas_scene3d::terrain::set_reader(Box::new(move |sha: &str| {
        crate::evidence::read(&held, sha)
    }));
    root
}

fn operators_of(doc: &Value, items: &[String]) -> Value {
    let mut out = serde_json::Map::new();
    for id in items {
        let item = &doc["items"][id];
        let Some(op) = deep_canvas_effects::module::operator_of(id, item) else {
            continue;
        };
        let Some((dialect, sha)) = deep_canvas_effects::source::asset(&op) else {
            out.insert(
                id.clone(),
                json!({"lowered": deep_canvas_effects::source::canonical(&op)}),
            );
            continue;
        };
        let text = deep_effects_source::read_asset(sha);
        let lowered = text
            .as_deref()
            .map(|t| deep_effects_source::lower(&op, t, &Default::default()));
        let row = match lowered {
            Some(Ok(l)) => {
                let c = deep_canvas_effects::source::canonical_lined(&l.op, &l.lines);
                json!({"source": {dialect.name(): sha}, "lowered": {"steps": c["steps"], "outputs": c["outputs"]}})
            }
            Some(Err(issues)) => {
                json!({"source": {dialect.name(): sha}, "issues": issues.iter().map(|i| i.to_json()).collect::<Vec<_>>()})
            }
            None => json!({"source": {dialect.name(): sha}, "code": "asset_missing"}),
        };
        out.insert(id.clone(), row);
    }
    Value::Object(out)
}

/// A check plug-in reading through `deep.canvas.read`: its package ID and the documents its
/// grant covers.
#[derive(Clone, Debug)]
pub struct Plugin {
    pub id: String,
    pub docs: Vec<String>,
}

#[derive(Clone)]
pub struct Query {
    pub via: Via,
    pub plugin: Option<Plugin>,
    pub doc: String,
    pub rev: Option<u64>,
    pub what: What,
    pub items: Option<Vec<String>>,
    pub paths: Vec<String>,
    /// Flicks, in the call's order.
    pub at: Vec<i64>,
    pub cap: usize,
    /// #412: the row the page starts at, as an earlier answer's cursor gave it.
    pub cursor: usize,
    /// `expect: {none: {kind}}`: the kind the caller asks to conclude no row is of.
    pub none_of_kind: Option<String>,
    /// The why's path and time.
    pub path: Option<String>,
    pub t: i64,
    /// #504: the document's input track the reads replay.
    pub track: Vec<Value>,
    /// #548: the steps a logic read answers for.
    pub steps: Vec<i64>,
    /// #1801: what `refs_to` names.
    pub named: Option<deep_canvas::refs::Name>,
    /// #1801: the column `cost` ranks by.
    pub by: Option<String>,
    pub frame: Option<Value>,
    pub input: Option<input_read::Asked>,
}

/// One revision as a query reads it: the document as written, the form that draws, and the
/// recipe instances it expanded.
pub(crate) struct Revision {
    pub rev: u64,
    pub doc: Value,
    pub drawn: Value,
    pub expansions: Vec<Expansion>,
}

struct HeldRead {
    hub: usize,
    doc: String,
    rev: Option<u64>,
    revision: std::rc::Rc<Revision>,
    baked: Option<(Vec<Value>, Option<std::rc::Rc<Value>>)>,
}

thread_local! {
    static HELD: std::cell::RefCell<Option<HeldRead>> = const { std::cell::RefCell::new(None) };
}

pub(crate) fn drop_held_read() {
    HELD.with(|held| held.borrow_mut().take());
}

fn refused(code: &str) -> Value {
    json!({"code": code})
}

pub(crate) use deep_play::read::{at_field, item_path, item_value, values};

pub(crate) mod pixel_rows;
pub(crate) use pixel_rows::pixels;
mod plays;

/// A list of names (`eval`'s `arrays` and `paths`).
pub(crate) fn names(v: &Value) -> Option<Vec<String>> {
    v.as_array()?
        .iter()
        .map(|n| Some(n.as_str()?.to_string()))
        .collect()
}

/// One key for a value several nodes made: the node's own key when one made it.
fn one_key(keys: &[Key], v: deep_canvas::schedule::HashVersion) -> Key {
    match keys {
        [k] => *k,
        many => {
            let mut h = Hasher::of(v, "deep_query.value");
            many.iter().for_each(|k| {
                h.key(k);
            });
            h.finish()
        }
    }
}

impl Hub<'_> {
    /// A `deep_query` call's reply.
    pub fn scene_query(&mut self, q: &Query) -> Value {
        let reader = match &q.plugin {
            Some(p) => Writer {
                kind: WriterKind::Plugin,
                id: p.id.clone(),
            },
            None => match self.writer(&q.via) {
                Some((w, _)) => w,
                None => return refused("no_session"),
            },
        };
        // #1801: `refs_to` reads the document as written; `cost` checks it as a show does.
        if matches!(
            q.what,
            What::RefsTo | What::Cost | What::Operators | What::FrameCost
        ) {
            let Some((rev, doc)) = self.query_doc(&q.doc, q.rev) else {
                return refused("no_revision");
            };
            if q.plugin
                .as_ref()
                .is_some_and(|p| !p.docs.iter().any(|d| d.eq_ignore_ascii_case(&q.doc)))
            {
                return outside_grant(q, rev);
            }
            return match q.what {
                What::RefsTo => self.refs_reply(q, rev, &doc),
                What::FrameCost => self.frame_cost(
                    &q.doc,
                    rev,
                    &doc,
                    q.frame.clone().unwrap_or_default(),
                    q.cursor,
                ),
                What::Operators => {
                    json!({"rev": rev, "operators": operators_of(&doc, &q.items.clone().unwrap_or_default())})
                }
                _ => self.cost_reply(q, rev, &doc),
            };
        }
        let hub = std::ptr::from_ref(self) as usize;
        let held = HELD.with(|held| {
            let held = held.borrow();
            let held = held.as_ref();
            held.filter(|h| h.hub == hub && h.doc == q.doc && h.rev == q.rev)
                .map(|h| h.revision.clone())
        });
        let revision = match held {
            Some(revision) => revision,
            None => {
                let Some(revision) = self.query_revision(&q.doc, q.rev) else {
                    return refused("no_revision");
                };
                let revision = std::rc::Rc::new(revision);
                let held = HeldRead {
                    hub,
                    doc: q.doc.clone(),
                    rev: q.rev,
                    revision: revision.clone(),
                    baked: None,
                };
                HELD.with(|slot| *slot.borrow_mut() = Some(held));
                revision
            }
        };
        let revision = &*revision;
        let rev = revision.rev;
        // A plug-in reads only the documents its grant covers: anything else is unresolved.
        if q.plugin
            .as_ref()
            .is_some_and(|p| !p.docs.iter().any(|d| d.eq_ignore_ascii_case(&q.doc)))
        {
            return outside_grant(q, rev);
        }
        let hidden = self.hidden_items(&revision.doc, &reader);
        match q.what {
            What::Summary => json!({"rev": rev, "summary": self.summary(&revision.doc)}),
            What::Why => {
                let Some(path) = q.path.as_deref() else {
                    return refused("bad_input");
                };
                if item_path(path).is_some_and(|(id, _)| hidden.contains_key(id)) {
                    return json!({"rev": rev, "code": "ref_unresolved", "path": path});
                }
                match self.why(revision, path, q.t) {
                    Some(why) => json!({"rev": rev, "why": why}),
                    None => json!({"rev": rev, "code": "ref_unresolved", "path": path}),
                }
            }
            What::Rows => self.rows_reply(q, revision, &hidden),
            What::RefsTo | What::Cost | What::Operators | What::FrameCost => refused("bad_input"),
            What::Input => self.input_read(q, rev, &revision.drawn, &reader, &hidden),
            What::Logic => {
                let items = q.items.clone().unwrap_or_default();
                if let Some(id) = items.iter().find(|id| hidden.contains_key(id.as_str())) {
                    return json!({"rev": rev, "code": "ref_unresolved", "item": id});
                }
                let track = if q.track.is_empty() {
                    self.track_read(&q.doc)
                } else {
                    q.track.clone()
                };
                let mut out = self.logic_read(&revision.drawn, &items, &q.steps, &track);
                let rows = out.get_mut("logic").and_then(Value::as_object_mut);
                let rows = rows.into_iter().flatten();
                for (id, row) in rows {
                    row["program"] = crate::logic::pack_program(revision, id);
                }
                out["rev"] = json!(rev);
                out
            }
        }
    }

    /// The document and drawn form of `doc` at `rev` (its current revision without one).
    pub(crate) fn query_revision(&self, doc: &str, rev: Option<u64>) -> Option<Revision> {
        let (rev, document) = self.query_doc(doc, rev)?;
        let (mut drawn, expansions) = self.drawn_of(&document);
        let current = match self.shared.get(doc) {
            Some(shared) => shared.revs.last().map(|x| x.rev),
            None => self
                .revisions
                .get(doc)
                .and_then(|rows| rows.iter().find(|x| x.state == "current"))
                .map(|x| x.rev),
        };
        if current == Some(rev) {
            self.sandbox.inline_layouts(doc, &mut drawn);
        }
        Some(Revision {
            rev,
            doc: document,
            drawn,
            expansions,
        })
    }

    /// #1801: `refs_to`: every field of the revision that names what the call names, as the
    /// core and the registries declare them, each with the row that holds it, its path and its
    /// kind of reference, in path order, cut to the cap and to 64 KB a page (#412); the coverage
    /// block says the whole document was read, and how many rows there were.
    fn refs_reply(&self, q: &Query, rev: u64, doc: &Value) -> Value {
        let Some(name) = &q.named else {
            return refused("bad_input");
        };
        // #3379: a bare ID names an item or a control; the two may share it.
        let mut all = match name {
            deep_canvas::refs::Name::Item(id) => {
                let control = deep_canvas::refs::Name::Control(id.clone());
                deep_canvas::refs::refs_to_any(doc, &self.startup.sealed, &[name, &control])
            }
            _ => deep_canvas::refs::refs_to(doc, &self.startup.sealed, name),
        };
        let items = doc.get("items").and_then(Value::as_object);
        let total_items = items.map_or(0, Map::len);
        let mut read = total_items;
        match self.scenario.planted {
            Some(Planted::RefsParentsOnly) => {
                all.retain(|r| r.kind == deep_canvas::refs::kind::PARENT);
            }
            Some(Planted::RefsReadOneLayer) => {
                // The caller's own layer's items alone, and nothing else the document holds.
                let writer = self.writer(&q.via).map(|(w, _)| w.text());
                let mine = doc
                    .get("layers")
                    .and_then(Value::as_object)
                    .into_iter()
                    .flatten()
                    .find(|(_, l)| l.get("writer").and_then(Value::as_str) == writer.as_deref())
                    .map(|(id, _)| id.clone());
                let in_mine = |row: &str| {
                    let id = row.strip_prefix("items/").unwrap_or("");
                    let layer = items.and_then(|i| i.get(id)).and_then(|i| i.get("layer"));
                    mine.is_some() && layer.and_then(Value::as_str) == mine.as_deref()
                };
                all.retain(|r| in_mine(&r.row));
                read = items.map_or(0, |i| {
                    i.keys()
                        .filter(|id| in_mine(&format!("items/{id}")))
                        .count()
                });
            }
            _ => {}
        }
        let kept: Vec<Value> = all
            .iter()
            .skip(q.cursor)
            .take(q.cap)
            .map(|r| json!({"row": r.row, "path": r.path, "kind": r.kind}))
            .collect();
        // #412: rows past what fits under 64 KB come on the next page, from its cursor.
        let (rows, next) = fitted(&kept, 0, reply_room(&json!({"rev": rev})));
        let shown = rows.len();
        let complete = q.cursor == 0 && shown == all.len();
        // The rows hang from no parent: a cut is named at the top level, as #411's are.
        let cut = if complete {
            json!([])
        } else {
            json!([{"parent": null, "shown": shown, "total": all.len()}])
        };
        let mut reply = json!({
            "rev": rev,
            "rows": rows,
            "coverage": {"complete": complete, "rows_total": all.len(), "rows_shown": shown,
                         "cut": cut, "items_read": read, "items_total": total_items},
        });
        if let Some(n) = next {
            reply["next"] = json!((q.cursor + n).to_string());
        }
        reply
    }

    /// #1801: `cost`: the revision checked as a show checks it, its assets sized, and the meter's
    /// estimate for one frame split by item, by asset (each held once, however many items draw
    /// it) and by pass (its work per pixel and its targets), each row with every column and its
    /// share of each column's total, ranked by the column the call names, so the rows sum to the
    /// totals the meter refuses on.
    fn cost_reply(&mut self, q: &Query, rev: u64, doc: &Value) -> Value {
        let sizes = self.asset_sizes(doc);
        let sealed = &self.startup.sealed;
        let checked = deep_canvas::document::check_sized(doc, sealed, &self.packs, &sizes);
        let planted = match self.scenario.planted {
            Some(Planted::PricesPixelsAlone) => Some(sealed.costs.pixels_alone()),
            Some(Planted::ChargesEveryPass) => Some(sealed.costs.every_pass_charged()),
            _ => None,
        };
        let costs = planted.as_ref().unwrap_or(&sealed.costs);
        let e = deep_canvas::cost::estimate_sized(&checked.lowered, sealed, costs, &sizes);
        let kinds = checked.lowered.get("items");
        let share = |part: f64, total: f64| if total > 0.0 { part / total } else { 0.0 };
        // Each row's columns, in ms and MB, with its share of each.
        let columns = |cpu_ns: f64, gpu_ns: f64, bytes: f64, decoded: f64| {
            let (cpu, gpu, mb, dec) = (cpu_ns / 1e6, gpu_ns / 1e6, bytes / 1e6, decoded / 1e6);
            json!({
                "cpu_ms": cpu, "gpu_ms": gpu, "gpu_mb": mb, "decoded_mb": dec,
                "share": {"cpu_ms": share(cpu, e.cpu_ms), "gpu_ms": share(gpu, e.gpu_ms),
                          "gpu_mb": share(mb, e.gpu_mb), "decoded_mb": share(dec, e.decoded_mb)},
            })
        };
        let mut rows: Vec<Value> = Vec::new();
        for c in &e.items {
            let mut r = columns(c.cpu_ns, c.gpu_ns, c.bytes, 0.0);
            r["id"] = json!(c.id);
            r["kind"] = kinds
                .and_then(|k| k.get(&c.id))
                .and_then(|i| i.get("kind"))
                .cloned()
                .unwrap_or(Value::Null);
            rows.push(r);
        }
        // The planted table leaves the assets out: items share them by hash, so no item's row
        // holds their bytes.
        if self.scenario.planted != Some(Planted::CostWithoutSharedAssets) {
            for a in &e.assets {
                let mut r = columns(0.0, 0.0, a.bytes, a.decoded);
                r["asset"] = json!(a.sha256);
                r["items"] = json!(a.items);
                rows.push(r);
            }
        }
        for p in &e.passes {
            let mut r = columns(p.cpu_ns, p.gpu_ns, p.bytes, 0.0);
            r["pass"] = json!(p.id);
            rows.push(r);
        }
        let by = q.by.as_deref().unwrap_or("gpu_ms");
        let key = |r: &Value| r[by].as_f64().unwrap_or(0.0);
        let name = |r: &Value| {
            ["id", "asset", "pass"]
                .iter()
                .find_map(|k| r[*k].as_str())
                .unwrap_or("")
                .to_string()
        };
        // Ranked by the column, the costliest first; ties by the row's name, by code point.
        rows.sort_by(|a, b| {
            key(b)
                .total_cmp(&key(a))
                .then_with(|| name(a).cmp(&name(b)))
        });
        let total = rows.len();
        let kept: Vec<Value> = rows.into_iter().skip(q.cursor).take(q.cap).collect();
        // #412: rows past what fits under 64 KB come on the next page, from its cursor.
        let (shown, next) = fitted(&kept, 0, reply_room(&json!({"rev": rev})));
        let n = shown.len();
        let complete = q.cursor == 0 && n == total;
        let cut = if complete {
            json!([])
        } else {
            json!([{"parent": null, "shown": n, "total": total}])
        };
        let mut reply = json!({
            "rev": rev,
            "t": q.t,
            "by": by,
            "rows": shown,
            "totals": {"cpu_ms": e.cpu_ms, "gpu_ms": e.gpu_ms, "gpu_mb": e.gpu_mb,
                       "decoded_mb": e.decoded_mb},
            "coverage": {"complete": complete, "rows_total": total, "rows_shown": n, "cut": cut},
        });
        if let Some(k) = next {
            reply["next"] = json!((q.cursor + k).to_string());
        }
        reply
    }

    /// `doc` as written at `rev` (its current revision without one), with that revision's number.
    pub(crate) fn query_doc(&self, doc: &str, rev: Option<u64>) -> Option<(u64, Value)> {
        if let Some(shared) = self.shared.get(doc) {
            let k = match rev {
                Some(r) => shared.revs.iter().position(|x| x.rev == r)?,
                None => shared.revs.len() - 1,
            };
            return Some((shared.revs[k].rev, shared.at(k).0.into_owned()));
        }
        let rows = self.revisions.get(doc)?;
        let row = match rev {
            Some(r) => rows.iter().find(|x| x.rev == r && x.state != "refused")?,
            None => rows.iter().find(|x| x.state == "current")?,
        };
        Some((row.rev, crate::hub::whole_of(rows, row)?.into_owned()))
    }

    /// What a document draws: its recipe instances expanded and kept, items of a kind this build
    /// doesn't know left out, and its tables, vectors and logic programs inlined; with its
    /// expansions.
    pub(crate) fn drawn_of(&self, document: &Value) -> (Value, Vec<Expansion>) {
        // #1960: as its load opened it, each migrated item and each path a rename carried.
        let sealed = &self.startup.sealed;
        let opened = deep_canvas::document::pack_kinds::loaded(document, sealed, &self.packs);
        let (mut drawn, expansions) = self.drawing_form(&opened);
        self.keep_instances(&opened, &expansions, &mut drawn);
        let _ = self.inline_tables(&mut drawn);
        let _ = self.inline_vectors(&mut drawn);
        self.inline_programs(&mut drawn);
        (drawn, expansions)
    }

    /// The form a document's frames draw from, as the hub's own session loads it: each recipe
    /// instance's derived items in its place, less the items of a kind this build doesn't know.
    pub(crate) fn drawing_form(&self, document: &Value) -> (Value, Vec<Expansion>) {
        let result = check_packed(document, &self.startup.sealed, &self.packs);
        let kept = crate::probe::notices_less_drawn(document, &result.notices);
        let skipped = crate::verdict::unknown_items(&kept);
        let mut form =
            crate::verdict::without(&crate::packs::drawn(document, &result.expansions), &skipped);
        // #192: each provider's output by its hash, never the provider.
        self.sandbox.fill(&self.startup.sealed, &mut form);
        (form, result.expansions)
    }

    /// Puts each recipe instance back beside its derived items, its params filled with its
    /// recipe's defaults as the expansion filled them: a path into the instance, such as a driver's
    /// var or its own transform, then reads in the form the query evaluates.
    fn keep_instances(&self, doc: &Value, expansions: &[Expansion], drawn: &mut Value) {
        let mut issues = Vec::new();
        let resolved = deep_canvas::document::packs::resolve(
            doc,
            &self.packs,
            Some(&self.startup.sealed),
            &mut issues,
        );
        for e in expansions {
            let Some(mut item) = doc.get("items").and_then(|i| i.get(&e.instance)).cloned() else {
                continue;
            };
            if let (Some((_, recipe)), Some(map)) = (resolved.recipe(&e.kind), item.as_object_mut())
            {
                let params = map.entry("params").or_insert_with(|| json!({}));
                if let Some(params) = params.as_object_mut() {
                    for (name, input) in &recipe.inputs {
                        params
                            .entry(name.clone())
                            .or_insert_with(|| input.default.clone());
                    }
                }
            }
            if let Some(items) = drawn.get_mut("items").and_then(Value::as_object_mut) {
                items.insert(e.instance.clone(), item);
            }
        }
    }

    /// Each item a status binding or bound value writes from a handle `reader` can't read, with
    /// that handle: nothing read through it reaches the reader.
    fn hidden_items(&self, doc: &Value, reader: &Writer) -> BTreeMap<String, String> {
        let mut out = BTreeMap::new();
        for map in ["status_bindings", "bound_values"] {
            for (_, b) in doc
                .get(map)
                .and_then(Value::as_object)
                .into_iter()
                .flatten()
            {
                let (Some(target), Some(source)) = (
                    b.get("target").and_then(Value::as_str),
                    b.get("source").and_then(Value::as_str),
                ) else {
                    continue;
                };
                if source.starts_with("doc:") || self.can_read(reader, source) {
                    continue;
                }
                if let Some((id, _)) = item_path(target) {
                    out.insert(id.to_string(), source.to_string());
                }
            }
        }
        out
    }

    /// The document's own counts by kind, writer layer and canvas module.
    fn summary(&self, doc: &Value) -> Value {
        let mut by_kind: BTreeMap<String, u64> = BTreeMap::new();
        let mut by_layer: BTreeMap<String, u64> = BTreeMap::new();
        let mut by_module: BTreeMap<String, u64> = BTreeMap::new();
        let items = doc.get("items").and_then(Value::as_object);
        for item in items.into_iter().flatten().map(|(_, i)| i) {
            let kind = item.get("kind").and_then(Value::as_str).unwrap_or_default();
            *by_kind.entry(kind.to_string()).or_default() += 1;
            let layer = item
                .get("layer")
                .and_then(Value::as_str)
                .unwrap_or_default();
            *by_layer.entry(layer.to_string()).or_default() += 1;
            *by_module.entry(self.module_of(kind)).or_default() += 1;
        }
        json!({"items": items.map_or(0, Map::len), "by_kind": by_kind, "by_layer": by_layer,
               "by_module": by_module})
    }

    /// The canvas module a kind is: the one that registers it, else the module that owns one of
    /// R1's kinds marks2d draws without a registry entry (marks2d's or data's), else `core`.
    pub fn module_of(&self, kind: &str) -> String {
        let sealed = &self.startup.sealed;
        let full = kind.split('@').next().unwrap_or(kind);
        if let Some(m) = sealed.module_of_kind(full) {
            return m.to_string();
        }
        let owner = deep_canvas_marks::scene::module_of(kind);
        let held = sealed.modules.iter().any(|m| m.name == owner);
        if held && deep_canvas_marks::scene::KINDS.contains(&kind) {
            return owner.into();
        }
        "core".into()
    }

    /// A fresh session holding `drawn`, evaluated at `t`.
    pub(crate) fn evaluated(&mut self, drawn: &Value, t: i64) -> DocSession {
        self.evaluated_held(&Arc::new(drawn.clone()), t)
    }

    pub(crate) fn evaluated_held(&mut self, drawn: &Arc<Value>, t: i64) -> DocSession {
        let mut session = self.new_session(drawn);
        session.load_held(&mut self.sched, Arc::clone(drawn));
        let view = default_view(drawn);
        session.frame(&mut self.sched, t, &view);
        session
    }

    fn baked_held(&mut self, revision: &Revision, track: &[Value]) -> Option<std::rc::Rc<Value>> {
        let held = HELD.with(|held| {
            let held = held.borrow();
            let baked = held.as_ref().and_then(|h| h.baked.as_ref());
            baked.filter(|(t, _)| t == track).map(|(_, b)| b.clone())
        });
        if let Some(baked) = held {
            return baked;
        }
        let baked = self.baked_on(&revision.drawn, track).map(std::rc::Rc::new);
        HELD.with(|held| {
            if let Some(h) = held.borrow_mut().as_mut() {
                h.baked = Some((track.to_vec(), baked.clone()));
            }
        });
        baked
    }

    fn rows_reply(
        &mut self,
        q: &Query,
        revision: &Revision,
        hidden: &BTreeMap<String, String>,
    ) -> Value {
        let rev = revision.rev;
        let mut unresolved: Vec<Value> = Vec::new();
        // Values and keys, one per time, never cut.
        let times = if q.at.is_empty() {
            vec![0]
        } else {
            q.at.clone()
        };
        let mut values = Map::new();
        let mut keys = Map::new();
        // #504: the reads replay the input track the query names.
        let baked = (!q.track.is_empty() && deep_play::fires::drivers_read_logic(&revision.drawn))
            .then(|| self.baked_held(revision, &q.track))
            .flatten();
        let drawn =
            crate::played::with_track(baked.as_deref().unwrap_or(&revision.drawn), &q.track);
        let hidden_by: Vec<Option<&String>> = q
            .paths
            .iter()
            .map(|path| item_path(path).and_then(|(id, _)| hidden.get(id)))
            .collect();
        let media: Vec<Option<(Value, Key)>> = q
            .paths
            .iter()
            .zip(&hidden_by)
            .map(|(path, h)| match h {
                Some(_) => None,
                None => self.media_read(&drawn, path),
            })
            .collect();
        let mut reads: Vec<Vec<Option<(Value, Key)>>> = vec![Vec::new(); q.paths.len()];
        let read_all =
            |hub: &Self, s: &DocSession, t: i64, reads: &mut Vec<Vec<Option<(Value, Key)>>>| {
                let boxes = OnceCell::new();
                for (k, path) in q.paths.iter().enumerate() {
                    let read = match hidden_by[k] {
                        Some(_) => None,
                        None => media[k].clone().or_else(|| {
                            hub.text_at(s, &drawn, path, t)
                                .or_else(|| hub.read_path(s, &boxes, &revision.doc, path))
                        }),
                    };
                    reads[k].push(read);
                }
            };
        let mut first: Option<DocSession> = None;
        if !q.paths.is_empty() {
            if self.scenario.planted == Some(Planted::RelationFromPreviousBox) {
                let sessions = self.solved_from_previous_boxes(&drawn, &times);
                for (s, t) in sessions.iter().zip(&times) {
                    read_all(self, s, *t, &mut reads);
                }
                first = sessions.into_iter().next();
            } else {
                let mut s = self.new_session(&drawn);
                s.load(&mut self.sched, &drawn);
                let view = default_view(&drawn);
                let arrays = match self.scenario.module_planted.as_deref() {
                    Some(FRAME_SKIPS_NEEDED_OP) => Some(vec!["core.lowered", "motion.program"]),
                    _ => arrays_read(&q.paths),
                };
                let arrays = arrays.filter(|_| times.len() > 1);
                for t in &times {
                    match &arrays {
                        Some(arrays) => s.frame_reading(&mut self.sched, *t, &view, arrays),
                        None => s.frame(&mut self.sched, *t, &view),
                    };
                    read_all(self, &s, *t, &mut reads);
                }
                match &arrays {
                    Some(arrays) => s.frame_reading(&mut self.sched, times[0], &view, arrays),
                    None if times.len() > 1 => s.frame(&mut self.sched, times[0], &view),
                    None => 0,
                };
                first = Some(s);
            }
        }
        for ((path, read), h) in q.paths.iter().zip(reads).zip(&hidden_by) {
            let (vs, ks): (Vec<Value>, Vec<Value>) = read
                .into_iter()
                .map(|r| match r {
                    Some((v, k)) => (v, json!(k.hex())),
                    None => (Value::Null, Value::Null),
                })
                .unzip();
            if h.is_some() || vs.iter().all(Value::is_null) {
                let mut entry = json!({"path": path, "code": "ref_unresolved"});
                if let Some(h) = h {
                    entry["handle"] = json!(h);
                }
                unresolved.push(entry);
            }
            values.insert(path.clone(), Value::Array(vs));
            keys.insert(path.clone(), Value::Array(ks));
        }

        // Rows by stable ID, each after its parent, cut depth first to the cap.
        let items = revision
            .doc
            .get("items")
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();
        let matched: BTreeSet<&str> = match &q.items {
            Some(ids) => ids
                .iter()
                .filter(|id| items.contains_key(*id))
                .map(String::as_str)
                .collect(),
            None => items.keys().map(String::as_str).collect(),
        };
        let parent_of =
            |id: &str| -> Option<&str> { items[id].get("parent").and_then(Value::as_str) };
        let mut children: BTreeMap<Option<&str>, Vec<&str>> = BTreeMap::new();
        for id in &matched {
            let p = parent_of(id).filter(|p| matched.contains(p));
            children.entry(p).or_default().push(id);
        }
        let mut order: Vec<&str> = Vec::with_capacity(matched.len());
        let mut stack: Vec<&str> = children.get(&None).cloned().unwrap_or_default();
        stack.reverse();
        while let Some(id) = stack.pop() {
            order.push(id);
            if let Some(kids) = children.get(&Some(id)) {
                stack.extend(kids.iter().rev());
            }
        }
        let kept: Vec<&str> = if self.scenario.planted == Some(Planted::CutsByRowOrder) {
            // The planted cut: the first `cap` items by ID, parents or not.
            matched.iter().take(q.cap).copied().collect()
        } else {
            order.iter().skip(q.cursor).take(q.cap).copied().collect()
        };
        let row_session = if kept.is_empty() {
            None
        } else {
            Some(match first {
                Some(s) => s,
                None => self.evaluated(&revision.drawn, times[0]),
            })
        };
        let lowered = row_session
            .as_ref()
            .map(|s| self.lowered_keys(s))
            .unwrap_or_default();
        let mut rows = Vec::with_capacity(kept.len());
        for id in &kept {
            let item = &items[*id];
            let kind = item.get("kind").and_then(Value::as_str).unwrap_or_default();
            let mut row = json!({
                "id": id,
                "parent": parent_of(id),
                "kind": kind,
                "layer": item.get("layer").cloned().unwrap_or(Value::Null),
                "module": self.module_of(kind),
                "key": lowered.get(*id).map(Key::hex),
                "children_total": children.get(&Some(*id)).map_or(0, Vec::len),
            });
            if let Some(h) = hidden.get(*id) {
                row["code"] = json!("ref_unresolved");
                unresolved.push(json!({"id": id, "code": "ref_unresolved", "handle": h}));
            }
            rows.push(row);
        }
        // #412: rows past what fits under 64 KB come on the next page, from its cursor; the
        // coverage block names the cut of the rows this page keeps.
        let probe = json!({"values": values, "keys": keys, "unresolved": unresolved});
        let (rows, next) = fitted(&rows, 0, reply_room(&probe));
        let kept = &kept[..rows.len()];
        let kept_set: BTreeSet<&str> = kept.iter().copied().collect();
        let mut cut = Vec::new();
        let top = children.get(&None).map_or(0, Vec::len);
        let shown_top = kept
            .iter()
            .filter(|id| parent_of(id).filter(|p| matched.contains(p)).is_none())
            .count();
        if shown_top < top {
            cut.push(json!({"parent": null, "shown": shown_top, "total": top}));
        }
        for id in kept {
            let total = children.get(&Some(*id)).map_or(0, Vec::len);
            let shown = children
                .get(&Some(*id))
                .map_or(0, |k| k.iter().filter(|c| kept_set.contains(*c)).count());
            if shown < total {
                cut.push(json!({"parent": id, "shown": shown, "total": total}));
            }
        }
        let complete = cut.is_empty() && kept.len() == matched.len() && unresolved.is_empty();
        let mut reply = json!({
            "rev": rev,
            "rows": rows,
            "values": values,
            "keys": keys,
            "unresolved": unresolved,
            "coverage": {"complete": complete, "rows_total": matched.len(),
                         "rows_shown": rows.len(), "cut": cut},
        });
        if let Some(n) = next {
            reply["next"] = json!((q.cursor + n).to_string());
        }
        if let Some(kind) = &q.none_of_kind {
            let found = kept
                .iter()
                .any(|id| items[*id].get("kind").and_then(Value::as_str) == Some(kind));
            if found || complete {
                reply["absent"] = json!(!found);
            } else {
                // The rows left out may hold one: absence can't be concluded from this answer.
                reply["code"] = json!("partial_result");
            }
        }
        reply
    }

    /// Each item's key in a session: its lowered form's node, which reads its canonical bytes.
    fn lowered_keys(&self, s: &DocSession) -> BTreeMap<String, Key> {
        let l = &self.sched;
        let mut out = BTreeMap::new();
        for (id, _) in s
            .document()
            .and_then(|d| d.get("items"))
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
        {
            if let Some((_, keys)) = s.read(l, "core.lowered", Some(id)) {
                out.insert(id.clone(), one_key(&keys, s.hash()));
            }
        }
        out
    }

    /// #504: `items/<id>/params/text` of a text with a `template`: what it shows at `t`, each
    /// slot filled with the values that move the parts as the frame evaluates them (the same
    /// [`deep_canvas_motion::eval::shown_doc`] the 3D card and `see` fill from).
    fn text_at(&self, s: &DocSession, drawn: &Value, path: &str, t: i64) -> Option<(Value, Key)> {
        let id = path.strip_prefix("items/")?.strip_suffix("/params/text")?;
        let template = drawn
            .pointer(&format!("/items/{id}/params/template"))?
            .as_str()?;
        let shown = match crate::film::program_of(&self.sched, s) {
            Some(program) if self.scenario.planted != Some(Planted::ReadoutReadsDefaults) => {
                let mut state = program.state();
                program.evaluate(t, deep_canvas_motion::eval::Validity::Full, &mut state);
                deep_canvas_motion::eval::shown_doc(drawn.as_object()?, &program, &state)
            }
            _ => drawn.clone(),
        };
        let text = deep_play::read::readout_text(&shown, id, template)?;
        let key = Hasher::of(self.sched.hash(), "deep_query.text")
            .text(path)
            .text(&text)
            .finish();
        Some((json!(text), key))
    }

    /// The evaluated value at `path` in an evaluated session, with the content key of what made
    /// it; `None` for a path the revision doesn't hold.
    fn read_path(
        &self,
        s: &DocSession,
        boxes: &OnceCell<BTreeMap<String, [f64; 4]>>,
        doc: &Value,
        path: &str,
    ) -> Option<(Value, Key)> {
        // #1818: a bus's fields in the document's `buses` map read as written, and a field the
        // bus leaves out, such as its `loudness_target`, reads missing, never a default.
        if let Some(rest) = path.strip_prefix("buses/") {
            let value = match held_at(doc, path) {
                Some(v) => v,
                None if self.scenario.module_planted.as_deref()
                    == Some("loudness_target_defaults_to_zero")
                    && rest.split_once('/').is_some_and(|(bus, f)| {
                        f == "loudness_target" && doc["buses"].get(bus).is_some()
                    }) =>
                {
                    json!(0)
                }
                None => return None,
            };
            let key = Hasher::of(self.sched.hash(), "deep_query.bus")
                .text(path)
                .text(&value.to_string())
                .finish();
            return Some((value, key));
        }
        if let Some(t) = self.timeline_time(s, path) {
            let key = Hasher::of(self.sched.hash(), "deep_query.time")
                .text(path)
                .text(&t.to_string())
                .finish();
            return Some((json!(t), key));
        }
        if let Some(map) = deep_canvas::template::ratio_of(path) {
            let ratio = deep_play::read::map_ratio(s.document()?, map)?;
            let key = Hasher::of(self.sched.hash(), "deep_query.map_ratio")
                .text(path)
                .text(&ratio.to_string())
                .finish();
            return Some((json!(ratio), key));
        }
        let (id, field) = item_path(path)?;
        if field == "bounds" {
            return self.bounds(boxes.get_or_init(|| self.boxes(s)), id);
        }
        if field == "corners" {
            return self.corners(s, id);
        }
        if field == "routes" {
            let (params, keys) = item_value(&self.sched, s, id, "params")?;
            return Some((
                deep_canvas_graph::routes(&params)?,
                one_key(&keys, s.hash()),
            ));
        }
        if let Some(k) = field
            .strip_prefix("modifiers/")
            .and_then(|r| r.strip_suffix("#out"))
        {
            return self.prefix(s, id, k.parse().ok()?);
        }
        if let Some(read) = self.status_value(doc, path) {
            return read;
        }
        let read = item_value(&self.sched, s, id, field);
        if read.is_none() && field.starts_with("params/") {
            let value = held_at(doc, path)?;
            let key = Hasher::of(self.sched.hash(), "deep_query.written")
                .text(path)
                .text(&value.to_string())
                .finish();
            return Some((value, key));
        }
        let (value, keys) = read?;
        Some((value, one_key(&keys, s.hash())))
    }

    /// #1163: a timeline time as the motion program resolved it, in flicks: `shots/<id>/start`
    /// or `end`, `placements/<id>/start`, `markers/<id>/t`, whatever form the document wrote.
    fn timeline_time(&self, s: &DocSession, path: &str) -> Option<i64> {
        let parts = path.split('/').collect::<Vec<_>>();
        if !matches!(
            parts[..],
            ["shots", _, "start" | "end"] | ["placements", _, "start"] | ["markers", _, "t"]
        ) {
            return None;
        }
        let program = crate::film::program_of(&self.sched, s)?;
        let motion = &program.motion;
        match parts[..] {
            ["shots", id, field @ ("start" | "end")] => {
                let shot = program.shots.as_ref()?.shots.iter().find(|x| x.id == id)?;
                Some(if field == "start" {
                    shot.start
                } else {
                    shot.end
                })
            }
            ["placements", id, "start"] => motion
                .placements
                .iter()
                .find(|p| p.id == id)
                .map(|p| p.start),
            ["markers", id, "t"] => motion.markers.iter().find(|m| m.id == id).map(|m| m.start),
            _ => None,
        }
    }

    /// Every 2D item's evaluated box in an evaluated session: [`item_boxes`].
    fn boxes(&self, s: &DocSession) -> BTreeMap<String, [f64; 4]> {
        item_boxes(&self.sched, s)
    }

    /// `items/<id>/bounds`: the item's evaluated box as `[[x, y, 0], [x + w, y + h, 0]]`, in
    /// document units.
    fn bounds(&self, boxes: &BTreeMap<String, [f64; 4]>, id: &str) -> Option<(Value, Key)> {
        let [x, y, w, h] = *boxes.get(id)?;
        let value = json!([[x, y, 0.0], [x + w, y + h, 0.0]]);
        let key = Hasher::of(self.sched.hash(), "deep_query.bounds")
            .text(id)
            .text(&value.to_string())
            .finish();
        Some((value, key))
    }

    fn corners(&self, s: &DocSession, id: &str) -> Option<(Value, Key)> {
        let doc = s.document().and_then(Value::as_object)?;
        let items = evaluated_items(&self.sched, s, doc);
        let corners = deep_canvas_marks::scene::item_corners(doc, &items).ok()?;
        let value = json!(corners.get(id)?);
        let key = Hasher::of(self.sched.hash(), "deep_query.corners")
            .text(id)
            .text(&value.to_string())
            .finish();
        Some((value, key))
    }

    /// The planted `relation_from_previous_box`: at each time in turn, every `at.place`
    /// relation solved against a stand-in for its target holding the box the previous
    /// evaluation left (the box at time 0 before any), the rest evaluated as shipped.
    fn solved_from_previous_boxes(&mut self, drawn: &Value, times: &[i64]) -> Vec<DocSession> {
        let targets: Vec<String> = drawn
            .get("items")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
            .filter_map(|(_, i)| i.pointer("/at/place")?.as_object())
            .flat_map(|p| {
                ["beside", "onto"]
                    .into_iter()
                    .filter_map(|k| p.get(k)?.as_str())
            })
            .map(|t| t.split('#').next().unwrap_or(t).to_string())
            .collect();
        let start = self.evaluated(drawn, 0);
        let mut previous = self.boxes(&start);
        let mut out = Vec::new();
        for t in times {
            let mut stale = drawn.clone();
            for target in &targets {
                let Some(b) = previous.get(target) else {
                    continue;
                };
                let stand_in = format!("{target}-previous");
                let layer = stale["items"][target.as_str()].get("layer").cloned();
                let mut item = json!({"id": stand_in, "kind": "rect@1", "name": "Previous box",
                                      "order": "zz", "params": {"box": b}});
                if let Some(layer) = layer {
                    item["layer"] = layer;
                }
                stale["items"][stand_in.as_str()] = item;
                for i in stale["items"]
                    .as_object_mut()
                    .into_iter()
                    .flat_map(|m| m.values_mut())
                {
                    for k in ["beside", "onto"] {
                        if i.pointer(&format!("/at/place/{k}")).and_then(Value::as_str)
                            == Some(target)
                        {
                            i["at"]["place"][k] = json!(stand_in);
                        }
                    }
                }
            }
            let now = self.evaluated(drawn, *t);
            previous = self.boxes(&now);
            out.push(self.evaluated(&stale, *t));
        }
        out
    }

    /// A status binding's value at its target: the state its source holds and the color the
    /// look gives it. `None` for a path no binding writes; `Some(None)` for one whose source the
    /// record doesn't hold.
    fn status_value(&self, doc: &Value, path: &str) -> Option<Option<(Value, Key)>> {
        let bindings = doc.get("status_bindings").and_then(Value::as_object)?;
        let source = bindings
            .values()
            .find(|b| b.get("target").and_then(Value::as_str) == Some(path))?
            .get("source")
            .and_then(Value::as_str)?;
        let Some(state) = self
            .scenario
            .record
            .get(source)
            .and_then(|o| o.state.as_deref())
        else {
            return Some(None);
        };
        let theme = doc
            .as_object()
            .map_or("light", deep_canvas_marks::look::document_theme);
        let color = self
            .look
            .status
            .as_ref()
            .and_then(|s| s.in_theme(theme).get(state))
            .map(|[r, g, b]| format!("#{r:02x}{g:02x}{b:02x}"));
        let mut key = Hasher::of(self.sched.hash(), "deep_query.status");
        key.text(source).text(state);
        if theme == "dark" {
            key.text(theme);
        }
        let key = key.finish();
        Some(Some((json!({"status": state, "color": color}), key)))
    }

    /// `items/<id>/modifiers/<k>#out`: the stack's result after modifier k, from its prefix cache.
    fn prefix(&self, s: &DocSession, id: &str, k: usize) -> Option<(Value, Key)> {
        let (val, _) = s.read(&self.sched, "scene3d.stack", Some(id))?;
        let stack = val.as_typed::<deep_canvas_scene3d::modifiers::Stack>()?;
        let k = if self.scenario.planted == Some(Planted::PrefixReadsFinal) {
            stack.prefixes.len().checked_sub(1)?
        } else {
            k
        };
        let p = stack.prefixes.get(k)?;
        Some((p.to_json(), p.key))
    }

    /// The why for the value at `path` at `t`: every write to it in evaluation order, the canvas
    /// module and operator whose write stands with its reads, and the document fields and recipe
    /// defaults it traces to.
    fn why(&mut self, revision: &Revision, path: &str, t: i64) -> Option<Value> {
        let (id, field) = item_path(path)?;
        let session = self.evaluated(&revision.drawn, t);
        let (value, _) = self.read_path(&session, &OnceCell::new(), &revision.doc, path)?;
        let traced = self.traced(&revision.drawn, id, field, t);
        let operator = |key: &str| {
            self.startup
                .sealed
                .ops
                .iter()
                .find(|o| o.key == key)
                .map(|o| (format!("{}@{}", o.module, o.version), o.op.reads.clone()))
        };
        let (module, op_name, reads, read_paths): (
            String,
            String,
            Vec<String>,
            Vec<(String, f64)>,
        ) = match traced.last() {
            Some(w) => {
                let (m, r) = operator(&format!("motion.{}", w.operator))?;
                (m, w.operator.to_string(), r, w.reads.clone())
            }
            None => {
                let name = if field.starts_with("at/") {
                    "transform"
                } else {
                    "fields"
                };
                let (m, r) = operator(&format!("core.{name}"))?;
                let own = value
                    .as_f64()
                    .map(|v| vec![(path.to_string(), v)])
                    .unwrap_or_default();
                (m, name.to_string(), r, own)
            }
        };
        let mut writes: Vec<Value> = Vec::new();
        for (i, w) in traced.iter().enumerate() {
            let (m, _) = operator(&format!("motion.{}", w.operator))?;
            let mut row = json!({"entry": w.entry, "module": m, "operator": w.operator,
                                 "value": w.value, "status": "stands"});
            if let Some(next) = traced.get(i + 1) {
                row["status"] = json!(if next.limit {
                    "clamped_by"
                } else {
                    "overwritten_by"
                });
                row["by"] = json!({"entry": next.entry, "module": m, "operator": next.operator});
            }
            writes.push(row);
        }
        if self.scenario.planted == Some(Planted::WhyNamesKeyOnly) {
            writes.truncate(1);
            if let Some(w) = writes.first_mut() {
                w["status"] = json!("stands");
                w.as_object_mut().map(|o| o.remove("by"));
            }
        }
        // Each read the standing write made, nearest first: a field the document holds is a
        // source; one a recipe's input filled with its default names that recipe and default.
        let mut sources = Vec::new();
        let mut defaults = Vec::new();
        for (p, v) in &read_paths {
            if let Some(held) = held_at(&revision.doc, p) {
                sources.push(json!({"path": p, "value": held}));
            } else if let Some(d) = default_of(&revision.expansions, p, *v) {
                defaults.push(d);
            }
        }
        if self.scenario.planted == Some(Planted::WhyNamesOperatorOnly) {
            sources.clear();
            defaults.clear();
        }
        Some(json!({
            "path": path, "t": t, "value": value, "module": module, "operator": op_name,
            "reads": reads, "writes": writes, "sources": sources, "defaults": defaults,
        }))
    }

    /// Motion's writes to `field` of item `id` at `t`, in evaluation order.
    fn traced(&self, drawn: &Value, id: &str, field: &str, t: i64) -> Vec<Traced> {
        let Ok(canonical) =
            deep_canvas::canon::canonical_value(drawn, &deep_canvas::canon::NoShape)
        else {
            return Vec::new();
        };
        let Some(doc) = canonical.as_object() else {
            return Vec::new();
        };
        let Ok(program) = Program::compile(doc) else {
            return Vec::new();
        };
        let field: Vec<String> = field.split('/').map(str::to_string).collect();
        match program.slot_of(id, &field) {
            Some(slot) => program.trace(t, slot),
            None => Vec::new(),
        }
    }
}

/// The value the document as written holds at a path.
fn held_at(doc: &Value, path: &str) -> Option<Value> {
    at_field(doc, path).filter(|v| !v.is_null()).cloned()
}

pub(crate) const FRAME_SKIPS_NEEDED_OP: &str = "frame_skips_needed_op";

fn arrays_read(paths: &[String]) -> Option<Vec<&'static str>> {
    let mut arrays = vec!["core.fields", "core.transform", "motion.program"];
    for path in paths {
        if path.starts_with("buses/") {
            continue;
        }
        let (_, field) = item_path(path)?;
        if field == "bounds" || field == "corners" {
            arrays.extend(["marks2d.at", "core.world"]);
        } else if field.starts_with("modifiers/") {
            arrays.push("scene3d.stack");
        }
    }
    Some(arrays)
}

/// A recipe default a read took: the read's path is an instance's param its document leaves out.
fn default_of(expansions: &[Expansion], path: &str, value: f64) -> Option<Value> {
    let (id, field) = item_path(path)?;
    let input = field.strip_prefix("params/")?;
    let e = expansions.iter().find(|e| e.instance == id)?;
    Some(json!({"recipe": e.kind, "pack": e.pack, "input": input, "value": value}))
}

/// A read of a document the plug-in's grant doesn't cover: every path unresolved, no value.
fn outside_grant(q: &Query, rev: u64) -> Value {
    let times = q.at.len().max(1);
    let nulls = Value::Array(vec![Value::Null; times]);
    let values: Map<String, Value> = q.paths.iter().map(|p| (p.clone(), nulls.clone())).collect();
    let unresolved: Vec<Value> = q
        .paths
        .iter()
        .map(|p| json!({"path": p, "code": "ref_unresolved"}))
        .collect();
    json!({"rev": rev, "rows": [], "values": values, "keys": values.clone(),
           "unresolved": unresolved,
           "coverage": {"complete": false, "rows_total": 0, "rows_shown": 0, "cut": []}})
}

/// Every 2D item's evaluated box in an evaluated session (#1162): its fields at its world
/// transform, a relation's place applied, frames laid out; `[x, y, w, h]` by ID. #732's deck
/// places each text box at its item's.
pub(crate) fn item_boxes(
    l: &deep_canvas::schedule::Scheduler<'_>,
    s: &DocSession,
) -> BTreeMap<String, [f64; 4]> {
    let Some(doc) = s.document().and_then(Value::as_object) else {
        return BTreeMap::new();
    };
    let items = evaluated_items(l, s, doc);
    deep_canvas_marks::scene::item_boxes(doc, &items).unwrap_or_default()
}

fn evaluated_items(
    l: &deep_canvas::schedule::Scheduler<'_>,
    s: &DocSession,
    doc: &Map<String, Value>,
) -> Map<String, Value> {
    let mut items = Map::new();
    for id in doc
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .map(|(id, _)| id)
    {
        let Some((fields, _)) = s.read(l, "core.fields", Some(id)) else {
            continue;
        };
        let Some(fields) = fields.as_typed::<Fields>() else {
            continue;
        };
        let world = s
            .read(l, "marks2d.at", Some(id))
            .or_else(|| s.read(l, "core.world", Some(id)))
            .and_then(|(w, _)| w.as_typed::<Transform>().map(|t| *t));
        items.insert(
            id.clone(),
            deep_canvas_marks::modules::item_json(&fields, world.as_ref()),
        );
    }
    items
}
