//! A canvas module's own item kind expanded at check, never per frame (Cue list `cues@1`; #222):
//! the module registers a function for its kind, the check calls it on each item of that kind
//! after recipes expand, and what it returns joins the lowered document as ordinary items and
//! section entries (channels, markers, constraints), so everything downstream reads plain data.
//! The core imports no module: the function comes through the registrar, as a builder's elements
//! do (#2015), and it reads registry entries through [`Entries`], the sealed ones and those the
//! document's pinned packs fill.

use std::collections::BTreeMap;

use serde_json::{json, Map, Value};

use super::packs::{Derived, Expansion, Packs, Resolved};
use super::{kind_text, member, Issue};
use crate::registry::{Registrar, Sealed};
use crate::schedule::{canonical, Hasher};

/// The sections an expansion may write besides items: `strips` for a media kind's (#1518).
pub const SECTIONS: [&str; 4] = ["channels", "markers", "constraints", "strips"];

/// What a module's expansion reads.
pub struct Request<'a> {
    /// The document as written, with the sections earlier expansions wrote merged in.
    pub doc: &'a Value,
    /// The items as the check holds them so far: migrated, recipes expanded.
    pub items: &'a Map<String, Value>,
    pub id: &'a str,
    pub item: &'a Value,
    pub entries: &'a Entries<'a>,
    /// A planted wrong program of the module's, by name, off by default.
    pub planted: Option<&'static str>,
    pub module: Option<&'static str>,
    /// What the host reads for it, when the host gave a reader (#1518).
    pub reads: Option<&'a dyn Reads>,
}

/// An asset's sound as the host's decode worker reads it, every channel interleaved (#1518).
pub struct Sound {
    pub rate: i64,
    pub channels: usize,
    pub samples: Vec<f32>,
    /// SHA-256 of the samples as interleaved f32 little-endian: the PCM a record names.
    pub sha256: String,
    /// Whether the asset holds a video stream too.
    pub video: bool,
}

/// What the host reads for a module's expansion at check (#1518): an asset's sound and a record
/// of the evidence store, each by hash, and bytes it keeps there for a job. The core reads no
/// file, so an expansion that needs one asks the host through this, and refuses without it.
pub trait Reads: Send + Sync {
    fn sound(&self, asset: &str) -> Result<std::sync::Arc<Sound>, Value>;
    fn record(&self, sha: &str) -> Option<Value>;
    fn keep(&self, bytes: &[u8]) -> Option<String>;
}

/// The host's reader, as the packs a check runs with hold it.
#[derive(Clone)]
pub struct Reader(pub std::sync::Arc<dyn Reads>);

impl std::fmt::Debug for Reader {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Reader")
    }
}

/// The registry entries a document can use: those canvas modules filled at the seal, then those
/// its pinned packs fill (Registry and seal: registries).
pub struct Entries<'a> {
    sealed: &'a Sealed,
    resolved: &'a Resolved<'a>,
}

impl<'a> Entries<'a> {
    pub fn new(sealed: &'a Sealed, resolved: &'a Resolved<'a>) -> Self {
        Entries { sealed, resolved }
    }

    /// The value of `registry`'s entry `name`, with the pack that filled it (empty for a module's).
    pub fn get(&self, registry: &str, name: &str) -> Option<(&'a Value, &'a str)> {
        if let Some(e) = self.sealed.registry(registry).and_then(|r| r.entry(name)) {
            return Some((&e.value, e.pack.as_str()));
        }
        self.resolved
            .by_name
            .values()
            .flat_map(|p| p.entries.iter())
            .find(|e| e.registry == registry && e.name == name)
            .map(|e| (&e.value, e.pack.as_str()))
    }
}

/// What an expansion wrote: derived items by ID, section entries by section, then ID, and what
/// its row in a reply reports beside them (#1518: a cut's `removed`, `fragments` and `cuts`).
#[derive(Default)]
pub struct Lowered {
    pub items: Map<String, Value>,
    pub sections: Map<String, Value>,
    pub report: Map<String, Value>,
}

/// Why an expansion refused its item: a code of the module's catalog, at a path in the document.
pub struct Refusal {
    pub code: &'static str,
    pub path: String,
    pub actual: Box<Value>,
    pub what: String,
}

/// A module's expansion of one item of its kind.
pub type Expand = fn(&Request<'_>) -> Result<Lowered, Vec<Refusal>>;

/// What a reading of a cue list's times takes, for a pack kind's rule over it (#142).
pub struct RowsRequest<'a> {
    pub doc: &'a Value,
    pub items: &'a Map<String, Value>,
    /// The cue list, as the instance's input holds it.
    pub cues: &'a Value,
    pub entries: &'a Entries<'a>,
    pub planted: Option<&'static str>,
}

/// A module's reading of a cue list (#142): each cue's row, in list order, `{id, index, start,
/// end, class, targets, …}`, its times in seconds from the list's start.
pub type CueRows = fn(&RowsRequest<'_>) -> Result<Vec<Map<String, Value>>, Refusal>;

pub type ParamAt = fn(&Value, &str, &str, &[i64]) -> Result<Vec<f64>, String>;

#[derive(Clone, Debug, Default)]
pub struct RuleReads {
    pub cue_rows: Vec<CueRows>,
    pub param_at: Vec<ParamAt>,
    pub together: Vec<String>,
    pub whole: Vec<String>,
}

impl Registrar {
    /// Reads a cue list's times for the core's rules over it (#142).
    pub fn cue_rows(&mut self, rows: CueRows) -> &mut Self {
        self.rule_reads.cue_rows.push(rows);
        self
    }

    pub fn param_at(&mut self, read: ParamAt) -> &mut Self {
        self.rule_reads.param_at.push(read);
        self
    }

    pub fn reads_together(&mut self, kinds: &[&str]) -> &mut Self {
        let kinds = kinds.iter().map(|k| k.to_string());
        self.rule_reads.together.extend(kinds);
        self
    }

    pub fn reads_whole(&mut self, kinds: &[&str]) -> &mut Self {
        let kinds = kinds.iter().map(|k| k.to_string());
        self.rule_reads.whole.extend(kinds);
        self
    }

    /// Expands each item of the kind `family.name` at check (#222).
    pub fn expands(&mut self, kind: &str, expand: Expand) -> &mut Self {
        self.expands.push((kind.into(), expand));
        self
    }
}

/// Whether a sealed module expands items of the kind `text` (`family.name@major`) at check.
pub(super) fn expanded(sealed: &Sealed, text: &str) -> bool {
    let Some((full, _)) = crate::kinds::parse_kind(text) else {
        return false;
    };
    sealed
        .modules
        .iter()
        .any(|m| m.shapes.expands.iter().any(|(k, _)| *k == full))
}

/// Expands every item of a kind a sealed module expands, in document order, each seeing the
/// sections the ones before it wrote. A refused item writes nothing.
pub(super) fn run(
    doc: &Value,
    items: &mut Map<String, Value>,
    sealed: &Sealed,
    resolved: &Resolved<'_>,
    packs: &Packs,
    issues: &mut Vec<Issue>,
) -> Vec<Expansion> {
    let planted = packs.planted.expander;
    let fns: Vec<&(String, Expand)> = sealed
        .modules
        .iter()
        .flat_map(|m| m.shapes.expands.iter())
        .collect();
    let mut out = Vec::new();
    if fns.is_empty() {
        return out;
    }
    let of = |item: &Value| {
        let (full, _) = crate::kinds::parse_kind(kind_text(item)?)?;
        fns.iter().find(|(k, _)| *k == full).map(|(_, f)| *f)
    };
    let ids: Vec<String> = items
        .iter()
        .filter(|(_, item)| of(item).is_some())
        .map(|(id, _)| id.clone())
        .collect();
    let entries = Entries::new(sealed, resolved);
    let mut seen = doc.clone();
    for id in ids {
        let item = items[&id].clone();
        let Some(expand) = of(&item) else { continue };
        let request = Request {
            doc: &seen,
            items,
            id: &id,
            item: &item,
            entries: &entries,
            planted,
            module: packs.planted.module,
            reads: packs.reads.as_ref().map(|r| r.0.as_ref()),
        };
        let lowered = match expand(&request) {
            Ok(l) => l,
            Err(refusals) => {
                issues.extend(refusals.into_iter().map(|r| Issue {
                    ids: vec![id.clone()],
                    ..Issue::envelope(r.code, r.path, *r.actual, &r.what)
                }));
                continue;
            }
        };
        if let Some(clash) = clash(&seen, items, &lowered) {
            issues.push(Issue {
                ids: vec![id.clone(), clash.1.clone()],
                ..Issue::envelope(
                    "out_of_range",
                    format!("items/{id}"),
                    json!(clash.1),
                    &format!(
                        "`{id}` would write {} `{}`, which the document already holds",
                        clash.0, clash.1
                    ),
                )
            });
            continue;
        }
        merge_into(&mut seen, &lowered.sections);
        let mut key = Hasher::v1("expands.key");
        key.text(&id)
            .bytes(&canonical(&item))
            .bytes(&canonical(&Value::Object(lowered.sections.clone())))
            .bytes(&canonical(&Value::Object(lowered.items.clone())));
        let derived = lowered
            .items
            .keys()
            .map(|d| Derived {
                id: d.clone(),
                seed: super::packs::seed_of(&id, d, None),
            })
            .collect();
        // Each derived item sits in the expanded item's layer, as a recipe's do.
        let mut derived_items = lowered.items;
        if let Some(layer) = item.get("layer") {
            for v in derived_items.values_mut() {
                v["layer"] = layer.clone();
            }
        }
        for (d, v) in &derived_items {
            items.insert(d.clone(), v.clone());
        }
        out.push(Expansion {
            instance: id.clone(),
            kind: kind_text(&item).unwrap_or_default().to_string(),
            pack: String::new(),
            key: key.finish().hex(),
            items: derived,
            derived: derived_items,
            broken_out: Vec::new(),
            orphaned: Vec::new(),
            channels: Map::new(),
            sections: lowered.sections,
            placed: Vec::new(),
            report: lowered.report,
            passed: Vec::new(),
        });
    }
    out
}

/// The first derived item or section entry whose ID the document already holds.
fn clash(doc: &Value, items: &Map<String, Value>, l: &Lowered) -> Option<(&'static str, String)> {
    if let Some(id) = l.items.keys().find(|k| items.contains_key(*k)) {
        return Some(("the item", id.clone()));
    }
    for section in SECTIONS {
        let (Some(held), Some(Value::Object(new))) = (
            member(doc, section).and_then(Value::as_object),
            l.sections.get(section),
        ) else {
            continue;
        };
        if let Some(id) = new.keys().find(|k| held.contains_key(*k)) {
            return Some((section, id.clone()));
        }
    }
    None
}

fn merge_into(doc: &mut Value, sections: &Map<String, Value>) {
    let Some(doc) = doc.as_object_mut() else {
        return;
    };
    for (section, entries) in sections {
        let Value::Object(entries) = entries else {
            continue;
        };
        let at = doc
            .entry(section.clone())
            .or_insert_with(|| Value::Object(Map::new()));
        if let Some(map) = at.as_object_mut() {
            map.extend(entries.clone());
        }
    }
}

/// The document as it draws: each recipe instance replaced by the derived items its expansion
/// made, which draw in its place, and each cue list by what it expanded to, the sections every
/// expansion wrote merged in, `fw` and `fh` lengths in u; everything else as the writer sent it.
pub fn drawn(doc: &Value, expansions: &[Expansion]) -> Value {
    let mut out = doc.clone();
    lower_frame_lengths(doc, out.get_mut("items"));
    if let Some(Value::Object(items)) = out.get_mut("items") {
        let mut roots = BTreeMap::new();
        for e in expansions {
            let hangs = |d: &Value| d.get("parent").and_then(Value::as_str) == Some(&e.instance);
            let carries = e.derived.values().any(hangs);
            match items.get_mut(&e.instance).and_then(Value::as_object_mut) {
                Some(instance) if carries => {
                    instance.insert("kind".into(), json!("group@1"));
                    instance.shift_remove("params");
                }
                _ => {
                    items.shift_remove(&e.instance);
                    if let Some(root) = root_of(e) {
                        roots.insert(e.instance.clone(), root);
                    }
                }
            }
            for (id, item) in &e.derived {
                items.insert(id.clone(), item.clone());
            }
        }
        for item in items.values_mut() {
            let parent = item.get("parent").and_then(Value::as_str);
            if let Some(root) = parent.and_then(|p| roots.get(p)) {
                item["parent"] = json!(root);
            }
        }
    }
    // #222: a cue list's channels and markers join the document's, so the frames play them.
    merge(&mut out, expansions);
    for e in expansions.iter().filter(|e| !e.passed.is_empty()) {
        forward(&mut out, e);
    }
    if let Some(Value::Object(items)) = out.get_mut("items") {
        crate::page::lower(items);
    }
    out
}

pub fn lower_frame_lengths(doc: &Value, items: Option<&mut Value>) {
    if let (Some(size), Some(Value::Object(items))) = (super::check::frame_of(doc), items) {
        for item in items.values_mut() {
            if let Some(params) = item.get_mut("params") {
                crate::grammar::lower_frame_literals(params, size);
            }
        }
    }
}

fn root_of(e: &Expansion) -> Option<String> {
    let mut roots = e.derived.iter().filter(|(_, d)| {
        d.get("parent")
            .and_then(Value::as_str)
            .is_none_or(|p| !e.derived.contains_key(p))
    });
    match (roots.next(), roots.next()) {
        (Some((root, _)), None) => Some(root.clone()),
        _ => None,
    }
}

fn forward(doc: &mut Value, e: &Expansion) {
    let instance = format!("items/{}/params/", e.instance);
    let retarget = |target: &str| -> Option<String> {
        let rest = target.strip_prefix(&instance)?;
        e.passed.iter().find_map(|(input, derived, param)| {
            let tail = rest.strip_prefix(input.as_str())?;
            (tail.is_empty() || tail.starts_with('/'))
                .then(|| format!("items/{derived}/params/{param}{tail}"))
        })
    };
    for section in ["channels", "drivers", "bound_values"] {
        let entries = doc.get_mut(section).and_then(Value::as_object_mut);
        for entry in entries.into_iter().flat_map(|m| m.values_mut()) {
            let moved = entry
                .get("target")
                .and_then(Value::as_str)
                .and_then(retarget);
            if let Some(target) = moved {
                entry["target"] = json!(target);
            }
        }
    }
    let (anchor, rows) = (
        format!("items/{}#", e.instance),
        format!("items/{}#", e.passed[0].1),
    );
    let items = doc.get_mut("items").and_then(Value::as_object_mut);
    for item in items.into_iter().flat_map(|m| m.values_mut()) {
        let Some(source) = item.pointer_mut("/params/text/counter/source") else {
            continue;
        };
        if let Some(rest) = source.as_str().and_then(|s| s.strip_prefix(&anchor)) {
            *source = json!(format!("{rows}{rest}"));
        }
    }
}

/// The sections each expansion wrote, merged into `doc`: what the check's lowered document and a
/// session's drawn form both hold, so the motion program, film.layout and every reader of
/// markers see plain entries.
pub fn merge(doc: &mut Value, expansions: &[Expansion]) {
    for e in expansions {
        merge_into(doc, &e.sections);
    }
    own_drivers(doc);
}

fn own_drivers(doc: &mut Value) {
    let mut lowered = Map::new();
    let items = doc.get("items").and_then(Value::as_object);
    for (id, item) in items.into_iter().flatten() {
        let own = item.get("drivers").and_then(Value::as_object);
        for (name, driver) in own.into_iter().flatten() {
            let mut entry = driver.clone();
            if let Some(target) = driver.get("target").and_then(Value::as_str) {
                entry["target"] = json!(format!("items/{id}/{target}"));
            }
            lowered.insert(format!("{id}.{name}"), entry);
        }
    }
    let Some(doc) = doc.as_object_mut().filter(|_| !lowered.is_empty()) else {
        return;
    };
    let held = doc
        .entry("drivers")
        .or_insert_with(|| Value::Object(Map::new()));
    if let Some(held) = held.as_object_mut() {
        for (id, entry) in lowered {
            held.entry(id).or_insert(entry);
        }
    }
}

pub(super) fn join_channels(doc: &mut Value, expansions: &[Expansion], issues: &mut Vec<Issue>) {
    let Some(doc) = doc.as_object_mut() else {
        return;
    };
    for e in expansions.iter().filter(|e| !e.channels.is_empty()) {
        let held = doc
            .entry("channels")
            .or_insert_with(|| Value::Object(Map::new()));
        let Some(held) = held.as_object_mut() else {
            continue;
        };
        for (id, channel) in &e.channels {
            if held.contains_key(id) {
                issues.push(Issue::error(
                    "bad_id",
                    &e.instance,
                    format!("channels/{id}"),
                    json!(id),
                    "the document holds a channel at the ID a recipe's channel expands to",
                ));
            } else {
                held.insert(id.clone(), channel.clone());
            }
        }
    }
}

/// A film recipe's shots, markers, strips and transitions with every time resolved (#142): a
/// time anchored on a marker (`@cues.c3`, `@cues.c3.end`) reads the markers the document and
/// every expansion wrote, so cue lists' markers time the shots built on them; a shot written
/// without an end runs to the next shot of its camera, the last to the transport's span; a
/// transition written without `from` comes from the shot that ends where its `to` starts.
pub(super) fn resolve_times(doc: &Value, expansions: &mut [Expansion], issues: &mut Vec<Issue>) {
    use crate::grammar::{Time, TimeContext};
    if !expansions
        .iter()
        .any(|e| !e.pack.is_empty() && !e.sections.is_empty())
    {
        return;
    }
    let frame_rate = member(doc, "transport")
        .and_then(super::check::frame_rate_of)
        .unwrap_or((60, 1));
    let mut ctx = TimeContext {
        frame_rate,
        markers: Default::default(),
    };
    let flicks = |v: &Value| v.as_i64();
    let mark = |ctx: &mut TimeContext, name: &str, m: &Value| {
        if let Some(t) = member(m, "t").and_then(flicks) {
            let span = member(m, "span").and_then(flicks).unwrap_or(0);
            ctx.markers.insert(name.to_string(), (t, t + span));
        }
    };
    for (name, m) in member(doc, "markers")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        mark(&mut ctx, name, m);
    }
    for e in expansions.iter() {
        for (name, m) in e
            .sections
            .get("markers")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
        {
            mark(&mut ctx, name, m);
        }
    }
    let span = member(doc, "transport")
        .and_then(|t| member(t, "span"))
        .and_then(|s| match s {
            Value::String(text) => Time::parse(text).ok()?.resolve(&ctx).ok(),
            v => v.as_i64(),
        });
    for e in expansions.iter_mut().filter(|e| !e.pack.is_empty()) {
        let instance = e.instance.clone();
        let mut resolve = |section: &str, field: &str, entry: &mut Value, id: &str| {
            let Some(Value::String(text)) = entry.get(field) else {
                return;
            };
            if !text.starts_with('@') {
                return;
            }
            match Time::parse(text).and_then(|t| t.resolve(&ctx)) {
                Ok(t) => entry[field] = json!(t),
                Err(r) => issues.push(Issue {
                    ids: vec![instance.clone()],
                    ..Issue::envelope(
                        "time_unresolved",
                        format!("{section}/{id}/{field}"),
                        json!(text),
                        &r.what,
                    )
                }),
            }
        };
        for (section, fields) in [
            ("shots", &["start", "end"][..]),
            ("markers", &["t"][..]),
            ("strips", &["start"][..]),
        ] {
            if let Some(map) = e.sections.get_mut(section).and_then(Value::as_object_mut) {
                for (id, entry) in map.iter_mut() {
                    for f in fields {
                        resolve(section, f, entry, id);
                    }
                }
            }
        }
        // Shots in time order: one without an end runs to the next of its camera.
        let starts: Vec<(String, i64, Value)> = e
            .sections
            .get("shots")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
            .filter_map(|(id, s)| {
                let start = member(s, "start")?.as_i64()?;
                Some((
                    id.clone(),
                    start,
                    member(s, "camera").cloned().unwrap_or(Value::Null),
                ))
            })
            .collect();
        if let Some(map) = e.sections.get_mut("shots").and_then(Value::as_object_mut) {
            for (id, start, camera) in &starts {
                let next = starts
                    .iter()
                    .filter(|(_, s, c)| s > start && c == camera)
                    .map(|(_, s, _)| *s)
                    .min()
                    .or(span);
                if let (Some(shot), Some(end)) = (map.get_mut(id), next) {
                    if shot.get("end").is_none() {
                        shot["end"] = json!(end);
                    }
                }
            }
        }
        let shots = e.sections.get("shots").cloned().unwrap_or(Value::Null);
        if let Some(map) = e
            .sections
            .get_mut("transitions")
            .and_then(Value::as_object_mut)
        {
            for tr in map.values_mut() {
                if tr.get("from").is_some() {
                    continue;
                }
                let to_start = member(tr, "to")
                    .and_then(Value::as_str)
                    .and_then(|to| member(&shots, to))
                    .and_then(|s| member(s, "start"))
                    .cloned();
                let from = shots.as_object().into_iter().flatten().find(|(_, s)| {
                    member(s, "end").is_some() && member(s, "end").cloned() == to_start
                });
                if let Some((from, _)) = from {
                    tr["from"] = json!(from);
                }
            }
        }
    }
}
