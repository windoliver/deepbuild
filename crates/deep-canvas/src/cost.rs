//! The cost model (issue #379; canvas primitives: The cost model). Every operator and render pass
//! declares terms, nanoseconds per item, vertex and glyph on the CPU and per pixel and vertex on
//! the GPU, plus bytes of GPU memory per item and per pixel, whose coefficients a micro-benchmark
//! measured on a reference Mac (`costs.json`, with that machine's environment fingerprint). The
//! check sums them over a document into CPU time, GPU time and GPU memory per frame from those
//! coefficients alone, so a refusal is the same on every machine, and names the items that cost
//! the most. A coefficient file names the build that measured it, its Cargo profile and its
//! toolchain, and is read only when that profile is optimized (issue #855): a debug build's
//! timings are of crates the shipped build optimizes.
//! Issue #856: shaping's glyphs are measured cold and warm apart, `ns_per_glyph` and
//! `ns_per_glyph_warm`: a frame is charged the warm cost, since a text is shaped once and its run
//! reused from the shaped-run cache, and the cold cost decides whether shaping leaves the UI thread.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{json, Map, Value};

use crate::registry::operators::AppliesIn;
use crate::registry::{Per, Sealed, SealedOp};
use crate::schedule::is_check_phase;

/// The coefficients the reference Mac measured (`node benchmarks/canvas.mjs costs --write`).
pub const REFERENCE: &str = include_str!("../costs.json");

/// One operator's or pass's terms.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Terms {
    pub ns_per_item: f64,
    pub ns_per_vertex: f64,
    pub ns_per_glyph: f64,
    /// A glyph whose run is already shaped; 0 where warm and cold aren't measured apart.
    pub ns_per_glyph_warm: f64,
    pub ns_per_px: f64,
    pub bytes_per_item: f64,
    pub bytes_per_px: f64,
    pub ns_per_pass: f64,
    pub rw_bytes_per_px: f64,
    pub us_per_mb: f64,
    pub step_mb: f64,
    pub us_per_mb_above: f64,
}

const TERMS: [&str; 12] = [
    "ns_per_item",
    "ns_per_vertex",
    "ns_per_glyph",
    "ns_per_glyph_warm",
    "ns_per_px",
    "bytes_per_item",
    "bytes_per_px",
    "ns_per_pass",
    "rw_bytes_per_px",
    "us_per_mb",
    "step_mb",
    "us_per_mb_above",
];

impl Terms {
    pub const fn declared(ns_per_px: f64, ns_per_pass: f64, bytes_per_px: f64) -> Terms {
        Terms {
            ns_per_item: 0.0,
            ns_per_vertex: 0.0,
            ns_per_glyph: 0.0,
            ns_per_glyph_warm: 0.0,
            ns_per_px,
            bytes_per_item: 0.0,
            bytes_per_px,
            ns_per_pass,
            rw_bytes_per_px: 0.0,
            us_per_mb: 0.0,
            step_mb: 0.0,
            us_per_mb_above: 0.0,
        }
    }

    fn read(v: &Value) -> Terms {
        let n = |k: &str| v.get(k).and_then(Value::as_f64).unwrap_or(0.0);
        Terms {
            ns_per_item: n(TERMS[0]),
            ns_per_vertex: n(TERMS[1]),
            ns_per_glyph: n(TERMS[2]),
            ns_per_glyph_warm: n(TERMS[3]),
            ns_per_px: n(TERMS[4]),
            bytes_per_item: n(TERMS[5]),
            bytes_per_px: n(TERMS[6]),
            ns_per_pass: n(TERMS[7]),
            rw_bytes_per_px: n(TERMS[8]),
            us_per_mb: n(TERMS[9]),
            step_mb: n(TERMS[10]),
            us_per_mb_above: n(TERMS[11]),
        }
    }

    pub fn pixels_ns(&self, px: f64) -> f64 {
        let mb = px * self.rw_bytes_per_px / 1e6;
        let us_per_mb = if self.step_mb > 0.0 && mb >= self.step_mb {
            self.us_per_mb_above
        } else {
            self.us_per_mb
        };
        self.ns_per_px * px + mb * us_per_mb * 1e3
    }

    pub fn priced_at_nothing(&self) -> bool {
        self.ns_per_px <= FLOOR_NS_PER_PX
            && self.ns_per_vertex == 0.0
            && self.ns_per_item == 0.0
            && self.ns_per_pass == 0.0
            && self.us_per_mb == 0.0
            && self.us_per_mb_above == 0.0
    }

    /// A glyph's cost in a frame: warm where it is measured apart, since a run is shaped once.
    pub fn ns_per_frame_glyph(&self) -> f64 {
        if self.ns_per_glyph_warm > 0.0 {
            self.ns_per_glyph_warm
        } else {
            self.ns_per_glyph
        }
    }

    /// The terms it declares, without the zeros.
    pub fn to_json(&self) -> Value {
        let values = [
            self.ns_per_item,
            self.ns_per_vertex,
            self.ns_per_glyph,
            self.ns_per_glyph_warm,
            self.ns_per_px,
            self.bytes_per_item,
            self.bytes_per_px,
            self.ns_per_pass,
            self.rw_bytes_per_px,
            self.us_per_mb,
            self.step_mb,
            self.us_per_mb_above,
        ];
        let map: Map<String, Value> = TERMS
            .iter()
            .zip(values)
            .filter(|(_, v)| *v != 0.0)
            .map(|(k, v)| (k.to_string(), json!(v)))
            .collect();
        Value::Object(map)
    }
}

pub const FLOOR_NS_PER_PX: f64 = 0.0001;

/// The Cargo profiles that optimize every crate: what a coefficient file's build must be.
pub const OPTIMIZED: [&str; 2] = ["release", "bench"];

/// Every operator's and pass's terms, the fingerprint of the machine they were measured on, and
/// the build that measured them: `{profile, toolchain}`.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Coefficients {
    pub fingerprint: Value,
    pub build: Value,
    pub terms: BTreeMap<String, Terms>,
    pub sources: BTreeMap<String, Value>,
    pub charges_every_pass: bool,
}

/// Why a coefficient file isn't read: the profile it names (`None` when it names none, or isn't
/// a coefficient file at all) and what is wrong.
#[derive(Clone, Debug, PartialEq)]
pub struct Refused {
    pub profile: Option<String>,
    pub what: String,
}

impl Coefficients {
    pub fn read(text: &str) -> Result<Coefficients, Refused> {
        let refused = |profile: Option<&str>, what: String| Refused {
            profile: profile.map(str::to_string),
            what,
        };
        let v: Value = serde_json::from_str(text).map_err(|e| refused(None, e.to_string()))?;
        let profile = v["build"]["profile"].as_str();
        match profile {
            Some(p) if OPTIMIZED.contains(&p) => {}
            Some(p) => {
                return Err(refused(
                    Some(p),
                    format!("costs: measured by a `{p}` build, which isn't optimized; measure with `release`"),
                ))
            }
            None => {
                return Err(refused(
                    None,
                    "costs: names no build profile, so nothing says it was measured optimized"
                        .into(),
                ))
            }
        }
        let listed = v["terms"]
            .as_object()
            .ok_or_else(|| refused(profile, "costs: no terms".into()))?;
        Ok(Coefficients {
            fingerprint: v["fingerprint"].clone(),
            build: v["build"].clone(),
            terms: listed
                .iter()
                .map(|(k, t)| (k.clone(), Terms::read(t)))
                .collect(),
            sources: listed
                .iter()
                .filter_map(|(k, t)| Some((k.clone(), t.get("source")?.clone())))
                .collect(),
            charges_every_pass: false,
        })
    }

    pub fn is_declared(&self, name: &str) -> bool {
        self.sources.get(name).and_then(Value::as_str) == Some("declared")
    }

    pub fn listed(&self, name: &str) -> Option<Value> {
        let mut listed = self.terms.get(name)?.to_json();
        if let Some(source) = self.sources.get(name) {
            listed["source"] = source.clone();
        }
        Some(listed)
    }

    pub fn every_pass_charged(&self) -> Coefficients {
        Coefficients {
            charges_every_pass: true,
            ..self.clone()
        }
    }

    /// The reference Mac's coefficients, which every check estimates with unless the process
    /// reads another file into its sealed set.
    pub fn reference() -> Coefficients {
        Coefficients::read(REFERENCE).expect("costs.json is the build's own, measured optimized")
    }

    /// Every term multiplied by `factor` (the planted check that estimates on its own machine).
    pub fn scaled(&self, factor: f64) -> Coefficients {
        let mut out = self.clone();
        for t in out.terms.values_mut() {
            t.ns_per_item *= factor;
            t.ns_per_vertex *= factor;
            t.ns_per_glyph *= factor;
            t.ns_per_glyph_warm *= factor;
            t.ns_per_px *= factor;
            t.ns_per_pass *= factor;
            t.us_per_mb *= factor;
            t.us_per_mb_above *= factor;
        }
        out
    }

    pub fn pixels_alone(&self) -> Coefficients {
        let mut out = self.clone();
        for t in out.terms.values_mut() {
            t.ns_per_pass = 0.0;
        }
        out
    }

    pub fn get(&self, name: &str) -> Terms {
        self.terms.get(name).copied().unwrap_or_default()
    }
}

/// What an item gives its operators to work on.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Counts {
    pub vertices: f64,
    pub glyphs: f64,
}

/// A path's vertices: the coordinate pairs of its `d`.
fn path_vertices(d: &str) -> f64 {
    let mut numbers = 0u64;
    let mut in_number = false;
    for c in d.chars() {
        let part = c.is_ascii_digit() || c == '.' || c == '-' || c == '+' || c == 'e';
        if part && !in_number {
            numbers += 1;
        }
        in_number = part && !(c == '-' && in_number);
    }
    (numbers / 2) as f64
}

/// What an item of its kind builds: a path its points, a mark its module's count, a text its
/// glyphs, a mark set its rows; anything else a quad.
pub fn counts(sealed: &Sealed, item: &Value) -> Counts {
    let kind = item.get("kind").and_then(Value::as_str).unwrap_or("");
    let p = &item["params"];
    let family = kind.split('@').next().unwrap_or("");
    let vertices = match family {
        "path" => p
            .get("d")
            .and_then(Value::as_str)
            .map_or(4.0, path_vertices),
        "marks" => p.get("n").and_then(Value::as_f64).unwrap_or(1.0) * 4.0,
        _ => sealed
            .modules
            .iter()
            .flat_map(|m| &m.shapes.mark_vertices)
            .find(|(k, _)| k == family)
            .map_or(4.0, |(_, v)| *v),
    };
    Counts {
        vertices,
        glyphs: glyphs(item),
    }
}

pub fn glyphs(item: &Value) -> f64 {
    ["text", "label", "body"]
        .iter()
        .find_map(|k| item["params"].get(*k).and_then(Value::as_str))
        .map_or(0.0, |t| t.chars().count() as f64)
}

/// A document's cost per frame, and each item's share of it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Estimate {
    pub cpu_ms: f64,
    pub gpu_ms: f64,
    pub gpu_mb: f64,
    /// Each item's nanoseconds of CPU and GPU together, in item order.
    pub by_item: Vec<(String, f64)>,
    /// Each item's share by term, in item order (#1801): what `deep_query`'s `cost` ranks.
    pub items: Vec<ItemCost>,
    /// What no one item costs: each pass's work per pixel of the frame and its targets' bytes,
    /// by pass, in plan order.
    pub passes: Vec<ItemCost>,
    /// The bytes the assets' decodes hold, in MB (Image `image@1`; Material: texture maps).
    pub decoded_mb: f64,
    /// Each asset the items draw whose size is known, in the order the items first name them.
    pub assets: Vec<AssetCost>,
    /// Each frame operator's ms of CPU over the items it evaluates, by key, in plan order (#1417).
    pub by_op: Vec<(String, f64)>,
    pub by_pass: Vec<(String, Vec<(String, f64)>)>,
}

/// An asset's size on the device (#1801; Image `image@1`, Material: texture maps, Cost): the
/// bytes it holds there once decoded, and the vertices it draws, read from its file by the
/// process that holds the evidence store; the pure check never reads a file.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct AssetSize {
    /// On the device: an image's levels, a mesh's vertex and index buffers.
    pub bytes: f64,
    /// What its decode holds: an image's pixels, a mesh's buffers.
    pub decoded: f64,
    pub vertices: f64,
}

/// The sizes of a document's assets, by SHA-256.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Sizes {
    pub assets: BTreeMap<String, AssetSize>,
    pub look: Value,
    pub unrecorded: Vec<&'static str>,
}

impl Sizes {
    pub fn new() -> Sizes {
        Sizes::default()
    }
}

/// One asset's part of the estimate (#1801): its bytes on the device, counted once however many
/// items draw it, and those items, in item order.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct AssetCost {
    pub sha256: String,
    pub bytes: f64,
    pub decoded: f64,
    pub items: Vec<String>,
}

/// One item's part of the estimate (#1801), or the frame's own: nanoseconds of CPU and of GPU per
/// frame, and bytes of GPU memory.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct ItemCost {
    pub id: String,
    pub cpu_ns: f64,
    pub gpu_ns: f64,
    pub bytes: f64,
}

impl Estimate {
    /// The operator that costs the most, and its ms; ties by key.
    pub fn costliest_op(&self) -> Option<&(String, f64)> {
        self.by_op
            .iter()
            .filter(|(_, ms)| *ms > 0.0)
            .min_by(|a, b| b.1.total_cmp(&a.1).then_with(|| a.0.cmp(&b.0)))
    }

    pub fn top_bytes(&self, n: usize) -> Vec<String> {
        let mut list: Vec<&ItemCost> = self
            .items
            .iter()
            .chain(&self.passes)
            .filter(|c| c.bytes > 0.0)
            .collect();
        list.sort_by(|a, b| b.bytes.total_cmp(&a.bytes).then_with(|| a.id.cmp(&b.id)));
        list.into_iter().take(n).map(|c| c.id.clone()).collect()
    }

    /// The `n` items and passes that cost the most, the costliest first, ties by name.
    pub fn top(&self, n: usize) -> Vec<String> {
        let passes = self.passes.iter().map(|p| (&p.id, p.cpu_ns + p.gpu_ns));
        let mut list: Vec<(&String, f64)> = self
            .by_item
            .iter()
            .map(|(id, ns)| (id, *ns))
            .chain(passes)
            .filter(|(_, ns)| *ns > 0.0)
            .collect();
        list.sort_by(|a, b| b.1.total_cmp(&a.1).then_with(|| a.0.cmp(b.0)));
        list.into_iter().take(n).map(|(id, _)| id.clone()).collect()
    }
}

/// The items a warm frame evaluates (canvas primitives: Invalidation and damage, "CPU O(dirty)"):
/// those an item operator reading the time or a document array written from it applies to, as a
/// channel moves them, with the items whose params name one of them or that hang from one, a flag
/// per item in item order. `None` when nothing moves: a still document draws only when it shows
/// or changes, and that frame evaluates every item.
fn moving(
    doc: &Value,
    sealed: &Sealed,
    item_ops: &[&SealedOp],
    facts: &Facts<'_>,
    ids: &[&str],
) -> Option<Vec<bool>> {
    let over_time = written_over_time(doc, sealed);
    let timed: Vec<usize> = item_ops
        .iter()
        .enumerate()
        .filter(|(_, o)| {
            o.op.reads
                .iter()
                .any(|r| r == "t" || over_time.contains(r.as_str()))
        })
        .map(|(k, _)| k)
        .collect();
    let n = item_ops.len();
    let mut dirty: Vec<bool> = (0..ids.len())
        .map(|i| timed.iter().any(|&k| facts.applies[i * n + k]))
        .collect();
    if !dirty.contains(&true) {
        return None;
    }
    // Each item an item names in its params or hangs from, with the items that do.
    let mut readers: BTreeMap<&str, Vec<usize>> = BTreeMap::new();
    for &(i, named) in &facts.named {
        readers.entry(named).or_default().push(i);
    }
    let mut next: Vec<usize> = (0..ids.len()).filter(|&i| dirty[i]).collect();
    while let Some(i) = next.pop() {
        for &r in readers.get(ids[i]).into_iter().flatten() {
            if !dirty[r] {
                dirty[r] = true;
                next.push(r);
            }
        }
    }
    Some(dirty)
}

fn written_over_time<'s>(doc: &Value, sealed: &'s Sealed) -> BTreeSet<&'s str> {
    let document_ops: Vec<&SealedOp> = sealed
        .ops
        .iter()
        .filter(|o| {
            o.op.per == Per::Document
                && o.op.run.is_some()
                && !is_check_phase(&o.op.phase)
                && o.op.applies.is_none_or(|a| a(doc, "", &Value::Null))
        })
        .collect();
    let mut arrays = BTreeSet::new();
    loop {
        let before = arrays.len();
        for o in &document_ops {
            if o.op
                .reads
                .iter()
                .any(|r| r == "t" || arrays.contains(r.as_str()))
            {
                arrays.extend(o.op.writes.iter().map(String::as_str));
            }
        }
        if arrays.len() == before {
            return arrays;
        }
    }
}

/// An item as the estimate reads it on its own: its place in the document, its ID and itself.
pub(crate) type Entry<'e> = (usize, &'e String, &'e Value);

/// What the estimate reads of a run of items, each on its own: its kind's family and name, its
/// counts, whether each frame operator over items applies to it (a row per item), and the items
/// it names in its params or hangs from.
pub(crate) struct Facts<'e> {
    fulls: Vec<&'e str>,
    counts: Vec<Counts>,
    applies: Vec<bool>,
    named: Vec<(usize, &'e str)>,
    /// Whether each item is `visible: false`, which no pass draws (#1938).
    hidden: Vec<bool>,
    /// The vertices each item's passes draw every frame (#1801): a builder's as its module
    /// counts them and a mesh asset's, where its operators' terms keep the item's own counts.
    drawn: Vec<f64>,
}

fn facts<'e>(
    doc: &Value,
    sealed: &Sealed,
    items: &Map<String, Value>,
    applies: &[AppliesIn<'_>],
    run: &[Entry<'e>],
) -> Facts<'e> {
    let mut f = Facts {
        fulls: Vec::with_capacity(run.len()),
        counts: Vec::with_capacity(run.len()),
        applies: Vec::with_capacity(run.len() * applies.len()),
        named: Vec::new(),
        hidden: Vec::with_capacity(run.len()),
        drawn: Vec::with_capacity(run.len()),
    };
    for &(i, id, item) in run {
        f.hidden
            .push(item.get("visible") == Some(&Value::Bool(false)));
        let full = item
            .get("kind")
            .and_then(Value::as_str)
            .and_then(|k| k.split('@').next())
            .unwrap_or("");
        f.fulls.push(full);
        let c = counts(sealed, item);
        // #1801: a kind whose module counts what it builds, such as a builder's mesh, is drawn
        // with those vertices; its build is kept by content key, so its operators keep their terms.
        let drawn = sealed
            .modules
            .iter()
            .flat_map(|m| &m.shapes.vertices)
            .find(|(k, _)| k == full)
            .and_then(|(_, v)| v(doc, id, item));
        f.drawn.push(drawn.unwrap_or(c.vertices));
        f.counts.push(match drawn {
            Some(vertices) if full == "marks" => Counts { vertices, ..c },
            _ => c,
        });
        f.applies.extend(applies.iter().map(|a| a(id, item)));
        let mut named = Vec::new();
        if let Some(p) = item.get("parent").and_then(Value::as_str) {
            named.push(p);
        }
        item_ids_in(&item["params"], items, &mut named);
        f.named.extend(named.into_iter().map(|n| (i, n)));
    }
    f
}

/// Each string at any depth of `v` that is an item's ID.
fn item_ids_in<'d>(v: &'d Value, items: &Map<String, Value>, out: &mut Vec<&'d str>) {
    match v {
        Value::String(s) if items.contains_key(s) => out.push(s),
        Value::Array(a) => a.iter().for_each(|x| item_ids_in(x, items, out)),
        Value::Object(m) => m.values().for_each(|x| item_ids_in(x, items, out)),
        _ => {}
    }
}

/// The estimate of `doc` (lowered) in the build `sealed` describes, from `coefficients`, for one
/// warm frame (The cost model: "Frame CPU" is warm frame times): each frame operator over the
/// items its own `applies` gives it (a document's operator over all of them) that the frame
/// evaluates, while a check phase's operators run once at check and cost no frame; each pass over
/// the frame and the items of its module's kinds; and the CPU each module's kinds register per
/// item. An operator that declares a cost (#1417) is charged it on each item it applies to, on
/// top of its terms, moving or not.
/// GPU memory holds every item, moving or not.
pub fn estimate(doc: &Value, sealed: &Sealed, coefficients: &Coefficients) -> Estimate {
    estimate_sized(doc, sealed, coefficients, &Sizes::new())
}

/// [`estimate`] with the sizes of the document's assets (#1801): each asset an item draws holds
/// its bytes of GPU memory once, and a mesh's vertices are its item's to draw.
pub fn estimate_sized(
    doc: &Value,
    sealed: &Sealed,
    coefficients: &Coefficients,
    sizes: &Sizes,
) -> Estimate {
    estimate_by(doc, sealed, coefficients, sizes, |entries, work| {
        vec![work(entries)]
    })
}

/// [`estimate`], reading the items on their own through `split`, which runs `work` over runs of
/// the entries and returns each run's facts in order: the check splits a big document's across
/// the cores.
pub(crate) fn estimate_by(
    doc: &Value,
    sealed: &Sealed,
    coefficients: &Coefficients,
    sizes: &Sizes,
    split: impl for<'e> FnOnce(
        &mut [Entry<'e>],
        &(dyn Fn(&mut [Entry<'e>]) -> Facts<'e> + Sync),
    ) -> Vec<Facts<'e>>,
) -> Estimate {
    let empty = Map::new();
    let items = doc
        .get("items")
        .and_then(Value::as_object)
        .unwrap_or(&empty);
    let px = doc
        .get("size")
        .and_then(Value::as_array)
        .map_or(0.0, |s| s.iter().filter_map(Value::as_f64).product::<f64>());
    let mut out = Estimate::default();
    let mut cpu_ns = 0.0;
    let mut gpu_ns = 0.0;
    let mut bytes = 0.0;
    // The frame operators over items, in plan order.
    let item_ops: Vec<&SealedOp> = sealed
        .ops
        .iter()
        .filter(|o| o.op.run.is_some() && !is_check_phase(&o.op.phase) && o.op.per != Per::Document)
        .collect();
    // Each item's facts, read once, not once per operator, pass and module.
    let mut entries: Vec<Entry<'_>> = items
        .iter()
        .enumerate()
        .map(|(i, (id, item))| (i, id, item))
        .collect();
    let mut f = Facts {
        fulls: Vec::with_capacity(items.len()),
        counts: Vec::with_capacity(items.len()),
        applies: Vec::with_capacity(items.len() * item_ops.len()),
        named: Vec::new(),
        hidden: Vec::with_capacity(items.len()),
        drawn: Vec::with_capacity(items.len()),
    };
    let applies: Vec<AppliesIn<'_>> = item_ops.iter().map(|o| o.op.applies_in(doc)).collect();
    for part in split(&mut entries, &|run| {
        facts(doc, sealed, items, &applies, run)
    }) {
        f.fulls.extend(part.fulls);
        f.counts.extend(part.counts);
        f.applies.extend(part.applies);
        f.named.extend(part.named);
        f.hidden.extend(part.hidden);
        f.drawn.extend(part.drawn);
    }
    let ids: Vec<&str> = items.keys().map(String::as_str).collect();
    // #1801: the assets each item draws, sized, each held once; a mesh's vertices are its item's.
    if !sizes.assets.is_empty() {
        let index: BTreeMap<&str, usize> = ids.iter().enumerate().map(|(i, id)| (*id, i)).collect();
        for r in crate::refs::refs(doc, sealed) {
            let crate::refs::Name::Asset(sha) = &r.name else {
                continue;
            };
            let (Some(size), Some(id)) = (sizes.assets.get(sha), r.row.strip_prefix("items/"))
            else {
                continue;
            };
            let Some(&i) = index.get(id) else { continue };
            match out.assets.iter_mut().find(|a| &a.sha256 == sha) {
                Some(a) if a.items.iter().any(|x| x == id) => continue,
                Some(a) => a.items.push(id.to_string()),
                None => {
                    bytes += size.bytes;
                    out.assets.push(AssetCost {
                        sha256: sha.clone(),
                        bytes: size.bytes,
                        decoded: size.decoded,
                        items: vec![id.to_string()],
                    });
                }
            }
            f.drawn[i] += size.vertices;
        }
    }
    let evaluated = moving(doc, sealed, &item_ops, &f, &ids);
    let mut by_item = vec![0.0; items.len()];
    let mut parts: Vec<ItemCost> = ids
        .iter()
        .map(|id| ItemCost {
            id: id.to_string(),
            ..ItemCost::default()
        })
        .collect();
    // The next item operator's row in `f.applies`.
    let mut k = 0;
    for op in &sealed.ops {
        if op.op.run.is_none() || is_check_phase(&op.op.phase) {
            continue;
        }
        let t = coefficients.get(&op.key);
        // A document's operator works over every item, so its terms are per item of the document.
        let document = op.op.per == Per::Document;
        if document && op.op.applies.is_some_and(|f| !f(doc, "", &Value::Null)) {
            continue;
        }
        let row = (!document).then(|| {
            k += 1;
            k - 1
        });
        let mut op_ns = 0.0;
        for (i, (id, item)) in items.iter().enumerate() {
            if row.is_some_and(|k| !f.applies[i * item_ops.len() + k]) {
                continue;
            }
            // A document's operator that says which items it works over costs nothing on the
            // rest (#1634: the 2D frame builds no mark from a light).
            if document && op.op.applies.is_some_and(|a| !a(doc, id, item)) {
                continue;
            }
            bytes += t.bytes_per_item;
            parts[i].bytes += t.bytes_per_item;
            // #1938: an item `visible: false` draws nothing, and the frame's evaluation skips
            // it; a document's operator still works over it.
            if f.hidden[i] && !document {
                continue;
            }
            // What it declares is work the frame that shows or changes its item holds, whatever
            // moves after (#1417); its terms only while the frame evaluates the item.
            let mut ns = op.op.cost.map_or(0.0, |cost| cost(item) * 1e6);
            if evaluated.as_ref().is_none_or(|e| e[i]) {
                let c = f.counts[i];
                ns += t.ns_per_item
                    + t.ns_per_vertex * c.vertices
                    + t.ns_per_frame_glyph() * c.glyphs;
            }
            cpu_ns += ns;
            op_ns += ns;
            by_item[i] += ns;
            parts[i].cpu_ns += ns;
        }
        out.by_op.push((op.key.clone(), op_ns / 1e6));
    }
    let mut spreads: Vec<(&str, f64, f64)> = Vec::new();
    for m in &sealed.modules {
        let kinds: Vec<String> = m
            .shapes
            .kinds
            .iter()
            // A core-named kind (`plate`, `material`) has no family: its full name is bare.
            .map(|k| k.entry.full_name())
            .collect();
        // A GPU operator item (`gpu.*`, #429) runs as its own pass, never as the module's
        // shipped ones, so it doesn't charge them; nor does an item `visible: false` (#1938),
        // which no pass draws.
        let drawn: Vec<usize> = (0..f.fulls.len())
            .filter(|&i| {
                !f.hidden[i]
                    && !f.fulls[i].starts_with("gpu.")
                    && kinds.iter().any(|x| x == f.fulls[i])
            })
            .collect();
        let further = m.shapes.further_views.map_or_else(Vec::new, |of| of(doc));
        for pass in &m.shapes.passes {
            let charged = match pass.on {
                Some(on) if !coefficients.charges_every_pass => {
                    on(doc, &sizes.look) && !sizes.unrecorded.contains(&pass.name.as_str())
                }
                _ => !drawn.is_empty(),
            };
            if !charged {
                continue;
            }
            let t = *coefficients
                .terms
                .get(&pass.name)
                .expect("the seal refuses a pass with no term");
            let own_ns = t.ns_per_pass + t.pixels_ns(px);
            gpu_ns += own_ns;
            bytes += t.bytes_per_px * px;
            out.passes.push(ItemCost {
                id: pass.name.clone(),
                cpu_ns: 0.0,
                gpu_ns: own_ns,
                bytes: t.bytes_per_px * px,
            });
            if let Some(spread) = &pass.spread {
                let more = (spread.times)(doc) - 1.0;
                spreads.push((
                    spread.by,
                    t.pixels_ns(px) * more,
                    t.bytes_per_px * px * more,
                ));
            }
            let mut charged = Vec::with_capacity(drawn.len());
            for &i in &drawn {
                let ns = t.ns_per_vertex * f.drawn[i] + t.ns_per_item;
                charged.push((ids[i].to_string(), ns));
                gpu_ns += ns;
                bytes += t.bytes_per_item;
                by_item[i] += ns;
                parts[i].gpu_ns += ns;
                parts[i].bytes += t.bytes_per_item;
            }
            for view in &further {
                let Some(at) = ids.iter().position(|id| *id == view.id) else {
                    continue;
                };
                let kept = |i: &&usize| view.keep.as_ref().is_none_or(|k| k.contains(ids[**i]));
                let items: f64 = (drawn.iter().filter(kept))
                    .map(|&i| t.ns_per_vertex * f.drawn[i] + t.ns_per_item)
                    .sum();
                let px = if pass.spread.is_some() {
                    view.flat_px
                } else {
                    view.px
                };
                let ns = t.ns_per_pass + t.pixels_ns(px) + items;
                gpu_ns += ns;
                bytes += t.bytes_per_px * px;
                by_item[at] += ns;
                parts[at].gpu_ns += ns;
                parts[at].bytes += t.bytes_per_px * px;
            }
            out.by_pass.push((pass.name.clone(), charged));
        }
    }
    for (by, ns, held) in spreads {
        if let Some(pass) = out.passes.iter_mut().find(|p| p.id == by) {
            pass.gpu_ns += ns;
            pass.bytes += held;
            gpu_ns += ns;
            bytes += held;
        }
    }
    let mut costs: BTreeMap<&str, Vec<_>> = BTreeMap::new();
    for (i, item) in items.values().enumerate() {
        if f.hidden[i] {
            continue;
        }
        let registered = costs
            .entry(f.fulls[i])
            .or_insert_with(|| sealed.costs_for(f.fulls[i]));
        for c in registered.iter() {
            let ns = c(item) * 1e6;
            cpu_ns += ns;
            by_item[i] += ns;
            parts[i].cpu_ns += ns;
        }
        for b in sealed.bytes_for(f.fulls[i]) {
            let held = b(item);
            bytes += held;
            parts[i].bytes += held;
        }
    }
    out.cpu_ms = cpu_ns / 1e6;
    out.gpu_ms = gpu_ns / 1e6;
    out.gpu_mb = bytes / 1e6;
    out.by_item = items.keys().cloned().zip(by_item).collect();
    out.items = parts;
    out.decoded_mb = out.assets.iter().map(|a| a.decoded).sum::<f64>() / 1e6;
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::registry::{BuildSet, Manifest, Module, Range, Registrar, Registry, Semver};
    use crate::schedule::Val;

    fn register_tick(r: &mut Registrar) {
        r.array("tick.at", "f64", "item", "geometry", "items");
        r.operator("move", "items", &["t"], &["tick.at"])
            .applies(|_, _, item| item.pointer("/params/moves") == Some(&json!(true)))
            .run(|v| v.write("tick.at", Val::typed(0.0f64)));
    }

    /// A module whose operator reads the time over the items marked `moves`, as a channel does.
    fn tick() -> Module {
        Module {
            manifest: Manifest {
                name: "tick".into(),
                version: Semver {
                    major: 1,
                    minor: 0,
                    patch: 0,
                },
                core: Range::parse("*").expect("a range"),
                depends_on: BTreeMap::new(),
                feature: "tick".into(),
                license: "Apache-2.0".into(),
                implements: "tick@1".into(),
                implementation: crate::registry::Implementation::reference(
                    "tick",
                    Semver {
                        major: 1,
                        minor: 0,
                        patch: 0,
                    },
                ),
            },
            register: register_tick,
        }
    }

    /// A board of `still` still rects, beside a moving one when `moves`, its child and a rect
    /// whose params name it.
    fn board(still: usize, moves: bool) -> Value {
        let rect = |params: Value| json!({"kind": "rect@1", "params": params});
        let mut items = Map::new();
        for i in 0..still {
            items.insert(format!("s{i}"), rect(json!({"box": [0, 0, 1, 1]})));
        }
        items.insert(
            "m".into(),
            rect(json!({"box": [0, 0, 1, 1], "moves": moves})),
        );
        let mut child = rect(json!({"box": [0, 0, 1, 1]}));
        child["parent"] = json!("m");
        items.insert("child".into(), child);
        items.insert(
            "namer".into(),
            rect(json!({"box": [0, 0, 1, 1], "near": "m"})),
        );
        json!({"format": 1, "size": [100, 100], "items": items})
    }

    #[test]
    fn a_frame_charges_its_moving_items_and_their_readers_and_no_check_phase() {
        let sealed = Registry::new(BuildSet::Core)
            .with(tick())
            .seal()
            .expect("seals");
        let per_item = |ns| Terms {
            ns_per_item: ns,
            ..Terms::default()
        };
        let coefficients = Coefficients {
            terms: BTreeMap::from([
                ("core.fields".to_string(), per_item(1000.0)),
                ("core.lower".to_string(), per_item(1e6)),
            ]),
            ..Coefficients::default()
        };
        // The moving rect, its child and the rect naming it, never the 100 still ones.
        let moving = estimate(&board(100, true), &sealed, &coefficients);
        assert_eq!(moving.cpu_ms, 0.003);
        assert_eq!(moving.top(5), ["child", "m", "namer"]);
        // Nothing moves: the frame that shows it evaluates every item.
        let still = estimate(&board(100, false), &sealed, &coefficients);
        assert_eq!(still.cpu_ms, 0.103);
    }

    fn register_sized(r: &mut Registrar) {
        r.array("sized.out", "f64", "item", "geometry", "items");
        r.operator("work", "items", &["core.fields"], &["sized.out"])
            .applies(|_, _, item| item.pointer("/params/rows").is_some())
            .cost(|item| {
                item.pointer("/params/rows")
                    .and_then(Value::as_f64)
                    .unwrap_or(0.0)
                    * 0.5
            })
            .run(|v| v.write("sized.out", Val::typed(0.0f64)));
    }

    #[test]
    fn an_operator_that_declares_a_cost_is_charged_it_on_each_item_it_applies_to() {
        let mut sized = tick();
        sized.manifest.name = "sized".into();
        sized.manifest.feature = "sized".into();
        sized.manifest.implements = "sized@1".into();
        sized.register = register_sized;
        let sealed = Registry::new(BuildSet::Core)
            .with(sized)
            .seal()
            .expect("seals");
        let coefficients = Coefficients {
            terms: BTreeMap::from([(
                "sized.work".to_string(),
                Terms {
                    ns_per_item: 1000.0,
                    ..Terms::default()
                },
            )]),
            ..Coefficients::default()
        };
        let mut doc = board(1, false);
        doc["items"]["s0"]["params"]["rows"] = json!(4);
        doc["items"]["m"]["params"]["rows"] = json!(10);
        let e = estimate(&doc, &sealed, &coefficients);
        // 2 ms and 5 ms declared, with 1 µs of terms on each of the two items it applies to.
        assert_eq!(e.cpu_ms, 7.002);
        assert_eq!(e.costliest_op(), Some(&("sized.work".to_string(), 7.002)));
        assert_eq!(e.top(1), ["m"]);
    }

    #[test]
    fn a_patch_that_adds_a_costly_item_is_checked_against_the_whole_documents_budget() {
        let mut sized = tick();
        sized.manifest.name = "sized".into();
        sized.manifest.feature = "sized".into();
        sized.manifest.implements = "sized@1".into();
        sized.register = register_sized;
        let sealed = Registry::new(BuildSet::Core)
            .with(sized)
            .seal()
            .expect("seals");
        let over =
            |issues: &[crate::document::Issue]| issues.iter().any(|i| i.code == "over_budget");
        // One item of 1.5 ms fits a data view's 2 ms; a second makes 3 ms, which doesn't.
        let mut before = board(0, false);
        before["budget"] = json!({"class": "data_view"});
        before["items"]["m"]["params"]["rows"] = json!(3);
        let prev = crate::document::check_in(&before, &sealed).issues;
        assert!(!over(&prev));
        let mut after = before.clone();
        after["items"]["s0"] =
            json!({"kind": "rect@1", "params": {"box": [0, 0, 1, 1], "rows": 3}});
        assert!(over(&crate::document::check_in(&after, &sealed).issues));
        let changed = std::collections::BTreeSet::from(["s0".to_string()]);
        let rechecked = crate::document::recheck(&mut after, &prev, &changed, &sealed);
        assert!(rechecked.is_none_or(|issues| over(&issues)));
    }

    #[test]
    fn a_refusal_names_the_costliest_operator_only_when_the_cpu_is_past_its_cap() {
        let mut sized = tick();
        sized.manifest.name = "sized".into();
        sized.manifest.feature = "sized".into();
        sized.manifest.implements = "sized@1".into();
        sized.register = register_sized;
        let sealed = Registry::new(BuildSet::Core)
            .with(sized)
            .seal()
            .expect("seals");
        let refusal = |rows: f64, bytes: f64| {
            let coefficients = Coefficients {
                terms: BTreeMap::from([(
                    "sized.work".to_string(),
                    Terms {
                        bytes_per_item: bytes,
                        ..Terms::default()
                    },
                )]),
                ..Coefficients::default()
            };
            let mut doc = board(0, false);
            doc["budget"] = json!({"class": "data_view"});
            doc["items"]["m"]["params"]["rows"] = json!(rows);
            let issues = crate::document::check_costed(&doc, &sealed, &coefficients).issues;
            issues
                .into_iter()
                .find(|i| i.code == "over_budget")
                .expect("refused")
        };
        // 5 ms of CPU: the operator that spent it is named.
        assert!(refusal(10.0, 0.0)
            .what
            .contains("the costliest operator is sized.work"));
        // Past only its GPU memory, at 0.5 ms of CPU: no operator's CPU is to blame.
        assert!(!refusal(1.0, 1e9).what.contains("costliest operator"));
    }

    fn sized_with_tick() -> crate::registry::Sealed {
        let mut sized = tick();
        sized.manifest.name = "sized".into();
        sized.manifest.feature = "sized".into();
        sized.manifest.implements = "sized@1".into();
        sized.register = register_sized;
        Registry::new(BuildSet::Core)
            .with(tick())
            .with(sized)
            .seal()
            .expect("seals")
    }

    #[test]
    fn a_declared_cost_is_charged_while_another_item_moves() {
        let sealed = sized_with_tick();
        let mut doc = board(1, true);
        doc["items"]["s0"]["params"]["rows"] = json!(4);
        // The still item's 2 ms land in the frame that shows it, whatever else moves.
        let e = estimate(&doc, &sealed, &Coefficients::reference());
        assert!(e.cpu_ms >= 2.0, "{}", e.cpu_ms);
    }

    #[test]
    fn a_patch_nothing_costly_applies_to_is_rechecked_incrementally_unless_a_budget_is_named() {
        let sealed = sized_with_tick();
        let before = board(2, false);
        let prev = crate::document::check_in(&before, &sealed).issues;
        let mut after = before.clone();
        after["items"]["s0"]["params"]["box"] = json!([0, 0, 2, 2]);
        let changed = std::collections::BTreeSet::from(["s0".to_string()]);
        assert!(crate::document::recheck(&mut after, &prev, &changed, &sealed).is_some());
        after["budget"] = json!({"class": "data_view"});
        assert!(crate::document::recheck(&mut after, &prev, &changed, &sealed).is_none());
    }

    #[test]
    fn a_document_with_no_budget_is_warned_when_an_operators_declared_cost_passes_the_frame() {
        let sealed = sized_with_tick();
        let warned = |rows: f64| {
            let mut doc = board(0, false);
            doc["items"]["m"]["params"]["rows"] = json!(rows);
            crate::document::check_in(&doc, &sealed)
                .issues
                .into_iter()
                .find(|i| i.code == "over_budget")
        };
        // 20 ms declared, past the 16 ms frame: a warning naming the item.
        let issue = warned(40.0).expect("warned");
        assert_eq!(issue.severity, "warning");
        assert_eq!(issue.ids, ["m"]);
        // 10 ms fits the frame.
        assert!(warned(20.0).is_none());
    }

    #[test]
    fn a_document_with_a_budget_class_is_judged_by_its_class_not_the_frames_warning() {
        let sealed = sized_with_tick();
        // An export has no frame cap: 20 ms declared is neither refused nor warned.
        let mut doc = board(0, false);
        doc["budget"] = json!({"class": "export"});
        doc["items"]["m"]["params"]["rows"] = json!(40);
        let issues = crate::document::check_in(&doc, &sealed).issues;
        assert!(
            !issues.iter().any(|i| i.code == "over_budget"),
            "{issues:?}"
        );
    }

    #[test]
    fn a_patch_to_one_costly_item_is_warned_on_what_the_whole_document_declares() {
        let sealed = sized_with_tick();
        // 1 ms and 10 ms fit the frame; the patch makes them 10 ms and 10 ms, which doesn't.
        let mut before = board(1, false);
        before["items"]["m"]["params"]["rows"] = json!(2);
        before["items"]["s0"]["params"]["rows"] = json!(20);
        let prev = crate::document::check_in(&before, &sealed).issues;
        assert!(!prev.iter().any(|i| i.code == "over_budget"));
        let mut after = before.clone();
        after["items"]["m"]["params"]["rows"] = json!(20);
        let changed = std::collections::BTreeSet::from(["m".to_string()]);
        let rechecked = crate::document::recheck(&mut after, &prev, &changed, &sealed);
        assert!(
            rechecked.is_none_or(|issues| issues.iter().any(|i| i.code == "over_budget")),
            "a recheck of the patched item alone misses the other's 10 ms"
        );
    }

    #[test]
    fn a_document_no_item_costs_in_is_rechecked_by_its_changed_items_until_one_costs() {
        use crate::document::{check_in, recheck_with, Packs, Referrers};
        let sealed = sized_with_tick();
        let mut doc = board(2, false);
        doc["items"]["s0"]["params"]["rows"] = json!(0);
        let whole = check_in(&doc, &sealed);
        assert!(!whole.costs);
        let mut referrers = Referrers::of(&doc);
        referrers.costless(true);
        let packs = Packs::default();
        let changed = std::collections::BTreeSet::from(["s0".to_string()]);
        doc["items"]["s0"]["params"]["box"] = json!([0, 0, 2, 2]);
        let listed = |issues: &[crate::document::Issue]| -> Vec<Value> {
            issues.iter().map(crate::document::Issue::to_json).collect()
        };
        let rechecked = recheck_with(
            &mut doc,
            &whole.issues,
            &changed,
            &sealed,
            &referrers,
            &packs,
        )
        .expect("no item costs");
        assert_eq!(listed(&rechecked), listed(&check_in(&doc, &sealed).issues));
        doc["items"]["s0"]["params"]["rows"] = json!(4);
        assert!(check_in(&doc, &sealed).costs);
        assert_eq!(
            recheck_with(&mut doc, &rechecked, &changed, &sealed, &referrers, &packs),
            None,
            "an item costs now: the whole document is summed"
        );
    }

    thread_local! {
        static SIZED_FOUND: std::cell::Cell<usize> = const { std::cell::Cell::new(0) };
    }

    fn sized_ids(doc: &Value) -> BTreeSet<String> {
        SIZED_FOUND.with(|n| n.set(n.get() + 1));
        doc["items"]
            .as_object()
            .into_iter()
            .flatten()
            .filter(|(_, item)| item.pointer("/params/rows").is_some())
            .map(|(id, _)| id.clone())
            .collect()
    }

    fn is_sized(doc: &Value, id: &str, _: &Value) -> bool {
        sized_ids(doc).contains(id)
    }

    fn register_found_sized(r: &mut Registrar) {
        r.array("found.out", "f64", "item", "geometry", "items");
        r.operator("work", "items", &["core.fields"], &["found.out"])
            .applies(is_sized)
            .applies_ids(sized_ids)
            .cost(|item| {
                item.pointer("/params/rows")
                    .and_then(Value::as_f64)
                    .unwrap_or(0.0)
            })
            .run(|v| v.write("found.out", Val::typed(0.0f64)));
    }

    #[test]
    fn a_check_finds_the_items_a_costed_operator_applies_to_in_one_pass_not_one_per_item() {
        use crate::document::{check_in, recheck, recheck_with, Packs, Referrers};
        let mut found = tick();
        found.manifest.name = "found".into();
        found.manifest.feature = "found".into();
        found.manifest.implements = "found@1".into();
        found.register = register_found_sized;
        let sealed = Registry::new(BuildSet::Core)
            .with(found)
            .seal()
            .expect("seals");
        let mut doc = board(300, false);
        doc["items"]["namer"]["params"]["rows"] = json!(20);
        let passes = |run: &mut dyn FnMut()| {
            SIZED_FOUND.with(|n| n.set(0));
            run();
            SIZED_FOUND.with(std::cell::Cell::get)
        };
        let mut whole = None;
        let full = passes(&mut || whole = Some(check_in(&doc, &sealed)));
        let whole = whole.expect("checked");
        let warned = whole.issues.iter().find(|i| i.code == "over_budget");
        assert_eq!(
            warned.map(|i| i.ids.clone()),
            Some(vec!["namer".to_string()])
        );
        assert!(full <= 2, "{full} passes over 303 items in a check");
        let changed = BTreeSet::from(["s0".to_string()]);
        doc["items"]["s0"]["params"]["box"] = json!([0, 0, 2, 2]);
        let scanned = passes(&mut || {
            recheck(&mut doc, &whole.issues, &changed, &sealed);
        });
        assert!(scanned <= 2, "{scanned} passes over 303 items in a recheck");
        let referrers = Referrers::of(&doc);
        let packs = Packs::default();
        let mut rechecked = None;
        let indexed = passes(&mut || {
            rechecked = recheck_with(
                &mut doc,
                &whole.issues,
                &changed,
                &sealed,
                &referrers,
                &packs,
            );
        });
        assert!(
            indexed <= 2,
            "{indexed} passes over 303 items in an indexed recheck"
        );
        let listed = |issues: &[crate::document::Issue]| -> Vec<Value> {
            issues.iter().map(crate::document::Issue::to_json).collect()
        };
        assert_eq!(
            rechecked.as_deref().map(listed),
            Some(listed(&check_in(&doc, &sealed).issues))
        );
    }

    #[test]
    fn a_file_from_a_build_that_isnt_optimized_is_refused_naming_its_profile() {
        let file = |build: &str| format!(r#"{{"fingerprint": {{}}, {build} "terms": {{}}}}"#);
        let dev = Coefficients::read(&file(
            r#""build": {"profile": "dev", "toolchain": "rustc"},"#,
        ));
        assert_eq!(dev.map_err(|r| r.profile), Err(Some("dev".to_string())));
        let none = Coefficients::read(&file(""));
        assert_eq!(none.map_err(|r| r.profile), Err(None));
        assert!(Coefficients::read(&file(
            r#""build": {"profile": "release", "toolchain": "rustc"},"#
        ))
        .is_ok());
    }

    #[test]
    fn a_path_counts_its_coordinate_pairs() {
        assert_eq!(path_vertices("M0 40 L12.5 60 L25 40"), 3.0);
        assert_eq!(path_vertices("M-1 -2 L3e2 4"), 2.0);
    }

    #[test]
    fn the_top_contributors_are_the_costliest_items_ties_by_id() {
        let e = Estimate {
            by_item: vec![
                ("a".into(), 5.0),
                ("b".into(), 50.0),
                ("c".into(), 5.0),
                ("d".into(), 0.0),
            ],
            ..Estimate::default()
        };
        assert_eq!(e.top(3), ["b", "a", "c"]);
    }

    #[test]
    fn a_patch_by_its_referrers_sums_the_frames_cost_and_leaves_channels_of_other_items_alone() {
        let sealed = sized_with_tick();
        let mut doc = board(2, false);
        doc["items"]["m"]["params"]["rows"] = json!(30);
        doc["items"]["s1"]["params"]["rows"] = json!(4);
        doc["items"]["far"] = json!({"kind": "rect@1", "params": {"box": [0, 0, 1, 1]}});
        doc["channels"] = json!({"slide": {"target": "items/far/params/box/0", "type": "f32",
            "keys": {"k0": {"t": "0s", "value": 0, "interp": "linear"}}}});
        let key = |issues: &[crate::document::Issue]| -> Vec<String> {
            issues
                .iter()
                .map(|i| format!("{} {:?} {} {}", i.code, i.ids, i.path, i.actual))
                .collect()
        };
        let packs = crate::document::Packs::default();
        let mut issues = crate::document::check_in(&doc, &sealed).issues;
        assert!(issues.iter().any(|i| i.code == "over_budget"));
        let mut referrers = crate::document::Referrers::of(&doc);
        for (id, rows) in [("s0", 1.0), ("s1", 0.0), ("m", 2.0), ("s1", 40.0)] {
            let was = doc["items"][id].clone();
            doc["items"][id]["params"]["rows"] = json!(rows);
            let changed = std::collections::BTreeSet::from([id.to_string()]);
            let full = crate::document::check_in(&doc, &sealed).issues;
            let rechecked = crate::document::recheck_with(
                &mut doc, &issues, &changed, &sealed, &referrers, &packs,
            )
            .expect("an item no channel names is rechecked by its referrers");
            assert_eq!(key(&rechecked), key(&full), "{id} at {rows} rows");
            referrers.update(id, Some(&was), doc["items"].get(id));
            issues = full;
        }
        assert!(issues.iter().any(|i| i.code == "over_budget"));
        let changed = std::collections::BTreeSet::from(["far".to_string()]);
        let named =
            crate::document::recheck_with(&mut doc, &issues, &changed, &sealed, &referrers, &packs);
        assert!(named.is_none(), "an item a channel names is checked whole");
    }
}
