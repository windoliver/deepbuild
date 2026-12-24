//! #450: a trail on any item (canvas primitives: Marks in 3D: trail), on a 3D `mark.line@1` or a
//! 2D `path@1`. A trail draws its source's position at earlier times, each read through the same
//! pure evaluation as the frame (channels, drivers, parents, or a physics bake's outputs), so
//! nothing is recorded between frames and a seek draws what a play draws.
//!
//! Its window is the last `span` seconds; or `since` the matches of an occurrence list, each
//! start's path to t or to its end once that has passed (its `until` match, or else the next
//! start), the last `keep` of them side by side; or `whole`, samples taken once at check at
//! `rate` from `from` to the transport's end and kept by the source chain's content, of which a
//! frame draws those before t and a last segment ending at the source at t, so the trace is the
//! same at every frame rate.
//!
//! This module reads a trail and gives its traces from a reader of the source's places; scene3d
//! reads a 3D source and draws the line, and [`flat`] draws a 2D `path@1`'s trail into the
//! evaluated item as path data and per-point width and opacity columns (Path `path@1`).

use std::collections::BTreeMap;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::sync::{Arc, Mutex};

use deep_canvas::document::entries_in;
use deep_canvas::grammar::FLICKS_PER_SECOND;
use serde_json::{json, Map, Value};

use crate::doc::Refused;
use crate::occurrence::{matches, Occurrence};
use crate::other_times::{At, FURTHEST};
use crate::program::{Program, State, TRANSFORM};

const F: f64 = FLICKS_PER_SECOND as f64;
/// The most segments a trace takes, and the most traces a `since` window keeps.
pub const MAX_SEGMENTS: u64 = 64;
pub const MAX_KEEP: u64 = 8;
/// One evaluation of a source's chain, ms (canvas primitives: Marks in 3D: trail, Cost: "about
/// 100 ns each", an estimate).
pub const CHAIN_MS: f64 = 100e-6;

/// A place: world m in 3D, or u in 2D with z = 0.
pub type P = [f64; 3];

/// Which stretch of the source's path a trail draws.
#[derive(Clone, Debug, PartialEq)]
pub enum Window {
    /// The last `span` seconds up to t.
    Span,
    /// From each match of `on` to t, or to its end once that has passed.
    Since {
        on: Value,
        until: Option<Value>,
        keep: usize,
    },
    /// Samples at `rate` from `from` (a number of seconds, a time literal or `{marker}`; the
    /// transport's start when unset) to the transport's end, baked at check.
    Whole { from: Value },
}

/// A trail as written, defaults filled.
#[derive(Clone, Debug, PartialEq)]
pub struct Trail {
    /// The source item's ID, or `<world>#<body>` for a physics bake's body; an `#anchor` on an
    /// item reads the item's origin.
    pub of: String,
    pub span: f64,
    pub segments: usize,
    pub width: f64,
    pub taper: f64,
    pub fade: f64,
    /// `space: local`: the trace rides the source's parent, drawn where the parent is at t.
    pub local: bool,
    pub window: Window,
    pub rate: f64,
    pub max_points: u64,
}

/// One drawn trace: when it starts, the last time it draws, and its points with the times they
/// were evaluated at, oldest first.
#[derive(Clone, Debug, PartialEq)]
pub struct Trace {
    pub start: i64,
    pub end: i64,
    pub times: Vec<i64>,
    pub points: Vec<P>,
}

/// What a trail draws at t: its source's place at t, its traces and a whole window's samples.
#[derive(Clone, Debug, PartialEq)]
pub struct Traced {
    pub source: P,
    pub traces: Vec<Trace>,
    pub samples: Option<Arc<Vec<(i64, P)>>>,
}

/// The source's places at the times asked, or why it can't be read.
pub type Places<'a> = dyn Fn(&[i64]) -> Result<Vec<P>, Refused> + 'a;

/// Whole windows' samples by key, as a session keeps them.
#[derive(Clone, Debug, Default)]
pub struct Held {
    samples: BTreeMap<u64, Arc<Vec<(i64, P)>>>,
    document: Option<u64>,
}

/// A compiled program's whole-window bakes for its 2D trails, kept with it: it compares equal
/// to any other and a copy shares it, so it never tells two programs apart.
#[derive(Clone, Debug, Default)]
pub struct Bakes(Arc<Mutex<Held>>);

impl PartialEq for Bakes {
    fn eq(&self, _: &Bakes) -> bool {
        true
    }
}

fn bad<T>(path: &str) -> Result<T, Refused> {
    Err(Refused::new("out_of_range", path))
}

/// The item's trail, or `None` when it has none; a field out of its range is refused, naming it.
pub fn read(params: &Value, path: &str) -> Result<Option<Trail>, Refused> {
    let Some(t) = params.get("trail").filter(|t| !t.is_null()) else {
        return Ok(None);
    };
    let path = format!("{path}/trail");
    let Some(t) = t.as_object() else {
        return bad(&path);
    };
    let at = |f: &str| format!("{path}/{f}");
    let num = |f: &str, d: f64| match t.get(f) {
        None => Ok(d),
        Some(v) => v
            .as_f64()
            .filter(|x| x.is_finite())
            .map_or_else(|| bad(&at(f)), Ok),
    };
    let whole = |f: &str, d: u64, max: u64| match t.get(f) {
        None => Ok(d),
        Some(v) => v
            .as_u64()
            .filter(|&n| (1..=max).contains(&n))
            .map_or_else(|| bad(&at(f)), Ok),
    };
    let Some(of) = t.get("of").and_then(Value::as_str) else {
        return bad(&at("of"));
    };
    let span = num("span", 0.5)?.min(FURTHEST as f64 / F);
    let rate = num("rate", 60.0)?;
    if span <= 0.0 {
        return bad(&at("span"));
    }
    if rate <= 0.0 {
        return bad(&at("rate"));
    }
    let local = match t.get("space").and_then(Value::as_str) {
        None | Some("world") if t.get("space").is_none_or(Value::is_string) => false,
        Some("local") => true,
        _ => return bad(&at("space")),
    };
    let window = match t.get("window") {
        None => Window::Span,
        Some(Value::String(s)) if s == "span" => Window::Span,
        Some(Value::Object(w)) if w.len() == 1 => {
            let (name, body) = w.iter().next().expect("one key");
            let wpath = format!("{path}/window/{name}");
            match (name.as_str(), body) {
                ("since", Value::Object(s)) => Window::Since {
                    on: s
                        .get("on")
                        .cloned()
                        .map_or_else(|| bad(&format!("{wpath}/on")), Ok)?,
                    until: s.get("until").cloned(),
                    keep: match s.get("keep") {
                        None => 3,
                        Some(k) => k
                            .as_u64()
                            .filter(|&n| (1..=MAX_KEEP).contains(&n))
                            .map_or_else(|| bad(&format!("{wpath}/keep")), Ok)?
                            as usize,
                    },
                },
                ("whole", Value::Object(s)) => Window::Whole {
                    from: s.get("from").cloned().unwrap_or(Value::Null),
                },
                _ => return bad(&wpath),
            }
        }
        Some(_) => return bad(&at("window")),
    };
    Ok(Some(Trail {
        of: of.to_string(),
        span,
        segments: whole("segments", 16, MAX_SEGMENTS)? as usize,
        width: num("width", 2.0)?.max(0.0),
        taper: num("taper", 1.0)?.max(0.0),
        fade: num("fade", 1.0)?.max(0.0),
        local,
        window,
        rate,
        max_points: whole("max_points", 36_000, u64::from(u32::MAX))?,
    }))
}

/// `count + 1` times spread evenly over `[a, b]`, in flicks, oldest first.
fn spread(a: i64, b: i64, count: usize) -> Vec<i64> {
    let n = count.max(1) as i128;
    (0..=n)
        .map(|i| a + ((i128::from(b - a) * i) / n) as i64)
        .collect()
}

/// The transport's start and end in flicks; its end is `None` with no span.
fn transport(program: &Program) -> (i64, Option<i64>) {
    let tr = &program.motion.transport;
    (tr.start, tr.span.map(|s| tr.start + s))
}

/// When a whole window starts: the transport's start, a number of seconds, a time literal or
/// `{marker}`, a marker's start.
fn from_of(program: &Program, from: &Value, path: &str) -> Result<i64, Refused> {
    let markers = &program.motion.markers;
    let unresolved = || Refused::new("ref_unresolved", path);
    match from {
        Value::Null => Ok(transport(program).0),
        Value::Object(m) => m
            .get("marker")
            .and_then(Value::as_str)
            .and_then(|id| markers.iter().find(|k| k.id == id))
            .map(|k| k.start)
            .ok_or_else(unresolved),
        Value::Number(n) => n
            .as_f64()
            .filter(|x| x.is_finite())
            .map_or_else(|| bad(path), |s| Ok((s * F).round() as i64)),
        Value::String(s) => {
            let ctx = deep_canvas::grammar::TimeContext {
                frame_rate: program.motion.frame_rate,
                markers: markers
                    .iter()
                    .map(|m| (m.id.clone(), (m.start, m.end)))
                    .collect(),
            };
            deep_canvas::grammar::Time::parse(s)
                .and_then(|time| time.resolve(&ctx))
                .map_err(|_| unresolved())
        }
        _ => bad(path),
    }
}

/// The whole window's sample times, from `from` at `rate` to the transport's end; refused past
/// `max_points`, naming the trail.
pub fn sample_times(
    trail: &Trail,
    program: &Program,
    from: &Value,
    path: &str,
) -> Result<Vec<i64>, Refused> {
    let from = from_of(program, from, &format!("{path}/trail/window/whole/from"))?;
    let Some(end) = transport(program).1 else {
        return bad(&format!("{path}/trail/window"));
    };
    let last = ((end - from).max(0) as f64 * trail.rate / F + 1e-9).floor() as u64;
    if last + 1 > trail.max_points {
        return bad(&format!("{path}/trail/max_points"));
    }
    Ok((0..=last)
        .map(|k| from + (k as f64 * F / trail.rate).round() as i64)
        .collect())
}

/// The whole window's samples, kept in `held` by key once taken.
fn baked(
    key: u64,
    held: &mut Held,
    take: impl FnOnce() -> Result<Vec<(i64, P)>, Refused>,
) -> Result<Arc<Vec<(i64, P)>>, Refused> {
    if let Some(s) = held.samples.get(&key) {
        return Ok(s.clone());
    }
    let samples = Arc::new(take()?);
    // A long session's bakes stay bounded: the oldest are let go together.
    if held.samples.len() >= 64 {
        held.samples.clear();
    }
    held.samples.insert(key, samples.clone());
    Ok(samples)
}

/// The whole window's key: the trail as written, its source chain's items (the source, its
/// parents, or the world a body belongs to) and everything else the evaluation reads but the
/// other items and the arrays a frame writes.
fn key(map: &Map<String, Value>, line: &str, trail: &Value, document: u64) -> u64 {
    let mut h = DefaultHasher::new();
    line.hash(&mut h);
    trail.to_string().hash(&mut h);
    let items = map.get("items").and_then(Value::as_object);
    let of = trail["of"].as_str().unwrap_or("");
    let mut at = of.split('#').next();
    let mut seen = Vec::new();
    while let Some(id) = at.filter(|id| !seen.contains(id)) {
        seen.push(id);
        let item = items.and_then(|i| i.get(id));
        item.map(Value::to_string).hash(&mut h);
        at = item.and_then(|i| i.get("parent")).and_then(Value::as_str);
    }
    document.hash(&mut h);
    h.finish()
}

fn document_key(map: &Map<String, Value>) -> u64 {
    let mut h = DefaultHasher::new();
    for (k, v) in map {
        if k != "items" && k != "arrays" {
            k.hash(&mut h);
            v.to_string().hash(&mut h);
        }
    }
    h.finish()
}

pub(crate) type Opening = (i64, Option<i64>);

fn openings(
    (map, program): (&Map<String, Value>, &Program),
    (on, until): (&Value, Option<&Value>),
    path: &str,
) -> Result<Vec<Opening>, Refused> {
    let path = format!("{path}/trail/window/since");
    let starts = matches(program, map, on, &format!("{path}/on"))?;
    let ends = until.map(|until| matches(program, map, until, &format!("{path}/until")));
    let ends = ends.transpose()?.unwrap_or_default();
    let opening = |(k, start): (usize, &Occurrence)| {
        let end = ends.get(ends.partition_point(|end| end.t <= start.t));
        (start.t, end.or(starts.get(k + 1)).map(|end| end.t))
    };
    Ok(starts.iter().enumerate().map(opening).collect())
}

pub(crate) fn openings_of(
    from: (&Map<String, Value>, &Program),
    (id, item): (&str, &Value),
) -> Vec<Opening> {
    let Some(Window::Since { on, until, .. }) = flat_of(item).map(|trail| trail.window) else {
        return Vec::new();
    };
    let path = format!("items/{id}/params");
    openings(from, (&on, until.as_ref()), &path).unwrap_or_default()
}

/// What `trail` on item `id` (at `path`) draws at `t`, the source read at earlier times through
/// `at`, a whole window's samples kept in `held`.
pub fn traced(
    trail: &Trail,
    (map, program, t): (&Map<String, Value>, &Program, i64),
    (id, path): (&str, &str),
    at: &Places<'_>,
    held: &mut Held,
) -> Result<Traced, Refused> {
    let trace = |start: i64, end: i64, times: Vec<i64>| -> Result<Trace, Refused> {
        let points = at(&times)?;
        Ok(Trace {
            start,
            end,
            times,
            points,
        })
    };
    let span = (trail.span * F).round() as i64;
    let mut samples = None;
    let traces = match &trail.window {
        // Point i at t − (segments − i) × span ÷ segments, the last at t.
        Window::Span => {
            let n = trail.segments as i128;
            let times = (0..=n)
                .map(|i| t - ((n - i) * i128::from(span) / n) as i64)
                .collect();
            vec![trace(t - span, t, times)?]
        }
        Window::Since { on, until, keep } => {
            let openings = openings((map, program), (on, until.as_ref()), path)?;
            let shown = openings.partition_point(|(start, _)| *start <= t);
            let mut out = Vec::new();
            for &(start, end) in &openings[shown.saturating_sub(*keep)..shown] {
                let last = end.map_or(t, |end| end.min(t));
                out.push(trace(start, last, spread(start, last, trail.segments))?);
            }
            out
        }
        Window::Whole { from } => {
            let raw = map
                .get("items")
                .and_then(|i| i.pointer(&format!("/{id}/params/trail")));
            let raw = raw.cloned().unwrap_or_default();
            let times = sample_times(trail, program, from, path)?;
            let document = held.document.unwrap_or_else(|| document_key(map));
            let all = baked(key(map, id, &raw, document), held, || {
                let places = at(&times)?;
                Ok(times.iter().copied().zip(places).collect())
            })?;
            // The samples before t and not before t − span, then the source at t.
            let before: Vec<&(i64, P)> = all
                .iter()
                .filter(|(s, _)| *s < t && *s >= t - span)
                .collect();
            let mut times: Vec<i64> = before.iter().map(|(s, _)| *s).collect();
            let mut points: Vec<P> = before.iter().map(|(_, p)| *p).collect();
            times.push(t);
            points.extend(at(&[t])?);
            samples = Some(all.clone());
            let start = times.first().copied().unwrap_or(t);
            vec![Trace {
                start,
                end: t,
                times,
                points,
            }]
        }
    };
    let source = at(&[t])?.first().copied().unwrap_or_default();
    Ok(Traced {
        source,
        traces,
        samples,
    })
}

/// Each point's share of the trail's width and its alpha: `(1 − u)^taper` and `(1 − u)^fade` at
/// the share `u` of the trace's time behind its newest point.
pub fn shares(trail: &Trail, trace: &Trace) -> Vec<(f64, f64)> {
    let (Some(&old), Some(&new)) = (trace.times.first(), trace.times.last()) else {
        return Vec::new();
    };
    let pow = deep_canvas::ops::pow;
    trace
        .times
        .iter()
        .map(|&at| {
            let left = match new - old {
                0 => 1.0,
                d => (1.0 - (new - at) as f64 / d as f64).max(0.0),
            };
            (pow(left, trail.taper), pow(left, trail.fade))
        })
        .collect()
}

/// A trail's CPU per frame, ms, for the budget estimate (The cost model): one evaluation of its
/// source's chain per point a frame reads, `segments` + 1 a trace and the source at t; a whole
/// window reads its bake, taken at check, and the source at t.
pub fn cost(item: &Value) -> f64 {
    let Ok(Some(trail)) = read(&item["params"], "") else {
        return 0.0;
    };
    let points = (trail.segments + 1) as f64;
    let evaluations = match trail.window {
        Window::Span => points + 1.0,
        Window::Since { keep, .. } => keep as f64 * points + 1.0,
        Window::Whole { .. } => 2.0,
    };
    evaluations * CHAIN_MS
}

/// The item of a trail's source chain (the source and its parents) that a live drag moves, the
/// handle of a document control: nothing keeps its earlier places for a trail to read. A chain a
/// logic array moves reads the logic bake's earlier steps through its drivers (#265).
fn dragged(doc: &Map<String, Value>, of: &str) -> Option<String> {
    let items = doc.get("items").and_then(Value::as_object)?;
    let mut chain = Vec::new();
    let mut at = of.split('#').next();
    while let Some(id) = at.filter(|id| !chain.contains(id)) {
        chain.push(id);
        at = items.get(id)?.get("parent").and_then(Value::as_str);
    }
    let controls = doc.get("controls").and_then(Value::as_object)?;
    controls.values().find_map(|c| {
        let item = c.pointer("/handle/item").and_then(Value::as_str)?;
        chain.contains(&item).then(|| item.to_string())
    })
}

/// The check over an item's trail: a field out of its range, a source a live drag moves, a list
/// or a marker it names that doesn't resolve, a whole window past its `max_points`, or (#265) a
/// span past the logic bake's oldest step, each refused naming the trail or the moved item.
pub fn rule(doc: &Value, id: &str, item: &Value) -> Vec<deep_canvas::registry::Raised> {
    let path = format!("items/{id}/params");
    let raised = |r: Refused| {
        let what = format!("{id}'s trail: {}", r.path);
        deep_canvas::registry::Raised::error(r.code, r.path, what)
    };
    let trail = match read(&item["params"], &path) {
        Ok(Some(t)) => t,
        Ok(None) => return Vec::new(),
        Err(r) => return vec![raised(r)],
    };
    let Some(map) = doc.as_object() else {
        return Vec::new();
    };
    if let Some(moved) = dragged(map, &trail.of) {
        return vec![raised(Refused::new(
            "out_of_range",
            format!("items/{moved}"),
        ))];
    }
    // #265: read from the document, since a host checks before it bakes the logic arrays the
    // program's drivers read.
    if let Err(r) = before_bake(&trail, doc, map, &path) {
        return vec![raised(r)];
    }
    let Ok(program) = Program::compile(map) else {
        return Vec::new();
    };
    let checked = match &trail.window {
        Window::Whole { from } => sample_times(&trail, &program, from, &path).map(|_| ()),
        Window::Since { on, until, .. } => {
            openings((map, &program), (on, until.as_ref()), &path).map(|_| ())
        }
        Window::Span => Ok(()),
    };
    checked.err().map(raised).into_iter().collect()
}

/// #265: a span window behind a source a logic array moves reads the logic bake, whose oldest
/// kept step is step 0, at t = 0: a span longer than the transport reaches before it at every
/// frame, the last one's too, so the check refuses it, naming the span.
fn before_bake(
    trail: &Trail,
    doc: &Value,
    map: &Map<String, Value>,
    path: &str,
) -> Result<(), Refused> {
    let at = |key: &str| {
        let v = map.get("transport")?.get(key)?;
        deep_canvas::document::duration(doc, v).ok()
    };
    let end = at("span").map(|span| at("start").unwrap_or(0) + span);
    let span = (trail.span * F).round() as i64;
    match end {
        Some(end) if trail.window == Window::Span && end < span && logic_moved(map, &trail.of) => {
            bad(&format!("{path}/trail/span"))
        }
        _ => Ok(()),
    }
}

/// Whether a driver that reads a `logic` item's array moves an item of the trail's source
/// chain (the source and its parents): its earlier places are the logic bake's (#265).
pub fn logic_moved(doc: &Map<String, Value>, of: &str) -> bool {
    let Some(items) = doc.get("items").and_then(Value::as_object) else {
        return false;
    };
    let mut chain = Vec::new();
    let mut at = of.split('#').next();
    while let Some(id) = at.filter(|id| !chain.contains(id)) {
        chain.push(id);
        at = items
            .get(id)
            .and_then(|i| i.get("parent"))
            .and_then(Value::as_str);
    }
    let logic = |v: &Value| {
        let owner = v.as_str().and_then(|p| p.split_once('.')).map(|(o, _)| o);
        owner
            .and_then(|o| items.get(o)?.get("kind")?.as_str())
            .is_some_and(|k| k.starts_with("logic"))
    };
    entries_in(doc.get("drivers")).any(|(_, d)| {
        let target = d.get("target").and_then(Value::as_str).unwrap_or("");
        let reads = entries_in(d.get("vars")).any(|(_, v)| logic(v));
        reads
            && chain
                .iter()
                .any(|c| target.starts_with(&format!("items/{c}/")))
    })
}

pub(crate) fn is_flat(item: &Value) -> bool {
    item["kind"] == "path@1" && !item["params"]["trail"].is_null()
}

/// #450: a 2D `path@1` with a `trail` (Marks in 3D: trail, on `path@1` in a 2D writer layer) drawn
/// as its trail: its path data the traces in its own space, one subpath a trace, with a per-point
/// `width` (its trail width times its taper share, u) and `opacity` column (its fade share). The
/// source's place at each earlier time comes from the document evaluated afresh at that time, its
/// parents included; a trail that can't be read draws nothing, as the check refuses it.
pub(crate) fn drawn(at: At<'_>, id: &str, params: &Value) -> Vec<(&'static str, Value)> {
    let (t, path) = (at.state.t, format!("items/{id}/params"));
    let now = at.then(t);
    let traced = || {
        let trail = read(params, &path).ok()??;
        let source = trail.of.split('#').next().unwrap_or("");
        let holder = at.read.parent(source).filter(|_| trail.local);
        let place = |then: &i64| {
            let then = at.then(*then);
            let [x, y, ..] = at.place(&then, source);
            let within = holder.map(|holder| inside(&at.place(&then, holder), [x, y]));
            let [x, y] = within.unwrap_or([x, y]);
            [x, y, 0.0]
        };
        let places = |times: &[i64]| Ok(times.iter().map(place).collect());
        let mut held = at
            .program
            .trails
            .0
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        held.document.get_or_insert_with(|| document_key(at.doc));
        let traced = traced(
            &trail,
            (at.doc, at.program, t),
            (id, &path),
            &places,
            &mut held,
        );
        let holder = holder.map(|holder| at.place(&now, holder));
        Some((traced.ok()?, holder, at.laps(&now, source), trail))
    };
    let (mut own, laps) = (at.place(&now, id), at.laps(&now, id));
    own[0] -= laps[0];
    own[1] -= laps[1];
    let unseen = own[6] == 0.0 || own[7] == 0.0;
    let begun = traced().filter(|(traced, ..)| !unseen && !traced.traces.is_empty());
    let Some((traced, holder, laps, trail)) = begun else {
        return vec![("d", Value::from("M 0 0"))];
    };
    let onto = |[x, y, _]: P| {
        let [x, y] = holder.map_or([x, y], |holder| outside(&holder, [x, y]));
        inside(&own, [x - laps[0], y - laps[1]])
    };
    let (mut d, mut width, mut opacity) = (String::new(), Vec::new(), Vec::new());
    for tr in &traced.traces {
        for (k, (p, (w, a))) in tr.points.iter().zip(shares(&trail, tr)).enumerate() {
            let verb = if k == 0 { 'M' } else { 'L' };
            let [x, y] = onto(*p);
            d.push_str(&format!("{verb}{x} {y} "));
            width.push(trail.width * w);
            opacity.push(a);
        }
    }
    vec![
        ("d", Value::from(d.trim_end())),
        ("width", json!(width)),
        ("opacity", json!(opacity)),
    ]
}

pub(crate) type Placed = [f64; TRANSFORM];

pub(crate) fn placed(program: &Program, state: &State, id: &str) -> Placed {
    let at = program.items.iter().position(|item| item == id);
    let slots = at.and_then(|i| state.slots[i * TRANSFORM..].first_chunk());
    *slots.unwrap_or(&[0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 1.0, 1.0])
}

fn turn(of: &Placed) -> [f64; 2] {
    let turn = deep_canvas::ops::rad(of[5]);
    [deep_canvas::ops::sin(turn), deep_canvas::ops::cos(turn)]
}

fn inside(of: &Placed, p: [f64; 2]) -> [f64; 2] {
    let ([sin, cos], [x, y]) = (turn(of), [p[0] - of[0], p[1] - of[1]]);
    let shrunk = |u: f64, scale: f64| if scale == 0.0 { 0.0 } else { u / scale };
    [
        shrunk(x * cos + y * sin, of[6]),
        shrunk(y * cos - x * sin, of[7]),
    ]
}

pub(crate) fn turned(of: &Placed, by: [f64; 2]) -> [f64; 2] {
    let ([sin, cos], [x, y]) = (turn(of), [by[0] * of[6], by[1] * of[7]]);
    [x * cos - y * sin, x * sin + y * cos]
}

fn outside(of: &Placed, p: [f64; 2]) -> [f64; 2] {
    let [x, y] = turned(of, p);
    [of[0] + x, of[1] + y]
}

fn flat_of(item: &Value) -> Option<Trail> {
    is_flat(item).then(|| read(&item["params"], "").ok()?)?
}

pub(crate) fn source_of(item: &Value) -> Option<String> {
    let of = flat_of(item)?.of;
    Some(of.split('#').next()?.to_string())
}

pub(crate) fn reach_of(item: &Value) -> Option<i64> {
    let trail = flat_of(item).filter(|_| !grows(item));
    trail.map(|trail| (trail.span * F).round() as i64)
}

pub(crate) fn grows(item: &Value) -> bool {
    flat_of(item).is_some_and(|trail| matches!(trail.window, Window::Since { .. }))
}
