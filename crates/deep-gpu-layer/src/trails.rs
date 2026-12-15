//! #450: trails on `mark.line@1` items (tests/acceptance/450/README.md: The surface under test).
//! The scene evaluates each trail (deep_canvas_scene3d::trail); this reads what it draws: the
//! `trail` call checks a document and answers each trail's window and its whole window's bake,
//! and `view3d`'s `trails` field reports each frame's traces, the source at t and their
//! evaluated-data hash.

use std::collections::BTreeMap;
use std::sync::Mutex;

use deep_canvas_scene3d::label::Labels;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate, Line, Scene};
use deep_canvas_scene3d::trail::{self, Window};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

use crate::{refused, App, Planted};

/// The scene's lines that draw a trail.
fn trails(scene: &Scene) -> impl Iterator<Item = &Line> {
    scene
        .layers
        .iter()
        .flat_map(|l| &l.lines)
        .filter(|l| l.trail.is_some())
}

/// The `trail` call: the document check with the trail rules (each trail read, and the scene
/// evaluated, which bakes every `whole` window), then each trail's window and bake.
pub(crate) fn call(_app: &mut App, _out: &str, call: &Value) -> Value {
    let bad = |what: String| refused("bad_input", what);
    let Some(path) = call["doc"].as_str() else {
        return bad("doc is a path".into());
    };
    let doc: Value = match std::fs::read_to_string(path).map(|t| serde_json::from_str(&t)) {
        Ok(Ok(d)) => d,
        Ok(Err(e)) => return bad(format!("doc: {e}")),
        Err(e) => return bad(format!("doc: {e}")),
    };
    let mut doc = doc;
    if doc.get("size").is_none() {
        doc["size"] = json!([320, 240]);
    }
    let issue = |id: &str, code: &str, path: String| {
        json!({"outcome": "refused", "issues": [{"code": code, "severity": "error", "ids": [id],
            "path": path, "actual": Value::Null, "what": format!("{id}'s trail can't be drawn"),
            "fix": "Name an item the trail can read, and keep its fields in their ranges."}]})
    };
    let look = match Look3::read(&deep_canvas_effects::particles::neutral_look(&doc)) {
        Ok(l) => l,
        Err(e) => return bad(format!("look: {e}")),
    };
    // A trail's own fields first, so a refusal names the line it is on.
    for (id, item) in doc["items"].as_object().into_iter().flatten() {
        if item["kind"] == "mark.line@1" {
            let at = format!("items/{id}/params");
            if let Err(r) = trail::read(&item["params"], &at) {
                return issue(id, r.code, r.path);
            }
        }
    }
    let scene = match evaluate(&doc, 0, &look, &mut Labels::new()) {
        Ok(s) => s,
        Err(r) => {
            let id = r.path.split('/').nth(1).unwrap_or("").to_string();
            return issue(&id, r.code, r.path);
        }
    };
    let mut out = Map::new();
    for l in trails(&scene) {
        let d = l.trail.as_ref().expect("filtered");
        let window = match d.trail.window {
            Window::Span => "span",
            Window::Since { .. } => "since",
            Window::Whole { .. } => "whole",
        };
        let samples = d.samples.as_ref().map(|s| {
            s.iter()
                .map(|(t, at)| json!({"t": t, "at": at}))
                .collect::<Vec<_>>()
        });
        out.insert(l.id.clone(), json!({"window": window, "samples": samples}));
    }
    json!({"outcome": "checked", "issues": [], "trails": out})
}

/// #265's planted `trail_reads_stored_steps`: `doc` with each array read as its steps stored it,
/// a `linear` write held at its last step, which the trails then read in place of the blend.
pub(crate) fn stored(doc: &Value) -> Value {
    let mut out = doc.clone();
    for (_, a) in out["arrays"].as_object_mut().into_iter().flatten() {
        a["linear"] = json!(false);
    }
    out
}

/// Each trail line of `scene` as `from` draws it.
pub(crate) fn take_trails(scene: &mut Scene, from: &Scene) {
    let lines = || from.layers.iter().flat_map(|l| &l.lines);
    for l in scene.layers.iter_mut().flat_map(|l| &mut l.lines) {
        if let Some(o) = lines().find(|o| o.id == l.id && l.trail.is_some()) {
            *l = o.clone();
        }
    }
}

/// #265: each water's wake samples, newest first with their flicks, as the last frame this
/// process drew kept them: the planted `wake_keeps_last_frame` draws these.
// cache: entries one per water the planted wake draws, bytes its last frame's samples each
static WAKES: Mutex<Wakes> = Mutex::new(BTreeMap::new());

/// Each water's wake samples, newest first: each sample's flicks and place.
type Wakes = BTreeMap<String, Vec<(i64, [f64; 2])>>;

/// The planted `wake_keeps_last_frame`: a wake's samples are those the last frame this process
/// drew kept, less those older than its span, and the item's place at t; it never reads the
/// item's chain at earlier times.
pub(crate) fn plant_wake(scene: &mut Scene, planted: Option<Planted>, t: i64) {
    if planted != Some(Planted::WakeKeepsLastFrame) {
        return;
    }
    let Some(water) = scene.water.as_mut().map(std::sync::Arc::make_mut) else {
        return;
    };
    let Some(wake) = water.wake.as_mut() else {
        return;
    };
    let span = (wake.span * 705_600_000.0).round() as i64;
    let now = wake.path.first().copied().unwrap_or_default();
    let mut all = WAKES.lock().unwrap_or_else(|e| e.into_inner());
    let kept = all.entry(water.material.clone()).or_default();
    kept.retain(|(at, _)| *at < t && *at >= t - span);
    kept.insert(0, (t, now));
    wake.path = kept.iter().map(|(_, p)| *p).collect();
}

/// #3036: each plate's lowering as the last frame this process drew left it, a share of the depth
/// a vertex, which the planted `tracks_keep_last_frame` draws from and adds to.
// cache: entries one per plate the planted tracks draw, bytes a share a vertex each
static TRACKS: Mutex<BTreeMap<String, Vec<f64>>> = Mutex::new(BTreeMap::new());

/// What the planted `tracks_keep_last_frame` keeps between the frames this process draws.
pub(crate) fn kept_tracks() -> std::sync::MutexGuard<'static, BTreeMap<String, Vec<f64>>> {
    TRACKS.lock().unwrap_or_else(|e| e.into_inner())
}

/// #265: the check's refusal of a document's trails before anything draws, as the trail rule
/// raises it (a span past the logic bake's oldest step, a source a live drag moves):
/// `{"code": "refused", "issues": [...]}`, each issue naming its line.
pub(crate) fn refuse(doc: &Value) -> Result<(), Value> {
    let issues: Vec<Value> = (doc["items"].as_object().into_iter().flatten())
        .filter(|(_, i)| i["kind"] == "mark.line@1" && !i["params"]["trail"].is_null())
        .flat_map(|(id, i)| {
            deep_canvas_motion::trail::rule(doc, id, i)
                .into_iter()
                .filter(|r| r.severity == "error")
                .map(move |r| {
                    json!({"code": r.code, "severity": r.severity, "ids": [id], "path": r.path,
                           "actual": Value::Null, "what": r.what,
                           "fix": "Keep the trail's span within its source's bake, and its source off a live drag."})
                })
        })
        .collect();
    if issues.is_empty() {
        Ok(())
    } else {
        Err(json!({"code": "refused", "issues": issues}))
    }
}

/// The trail's evaluated-data hash: SHA-256 over each trace in order, its point count as a u32
/// little-endian, then each point's x, y and z as f64 little-endian.
fn hash(d: &trail::Drawn) -> String {
    let mut h = Sha256::new();
    for tr in &d.traces {
        h.update((tr.points.len() as u32).to_le_bytes());
        for p in &tr.points {
            for x in p {
                h.update(x.to_le_bytes());
            }
        }
    }
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

/// A frame's `trails` report on the lines `asked` names: each one's hash, its source at t and
/// its traces as drawn; none when nothing is asked.
pub(crate) fn report(scene: &Scene, asked: Option<&[String]>) -> Option<Value> {
    let asked = asked?;
    let mut out = Map::new();
    for l in trails(scene).filter(|l| asked.contains(&l.id)) {
        let d = l.trail.as_ref().expect("filtered");
        let traces: Vec<Value> = d
            .traces
            .iter()
            .map(|tr| json!({"start": tr.start, "end": tr.end, "points": tr.points}))
            .collect();
        out.insert(
            l.id.clone(),
            json!({"hash": hash(d), "source": d.source, "traces": traces}),
        );
    }
    Some(Value::Object(out))
}

/// The places each whole trail's source stood at every frame this process drew, by line: the
/// planted `trail_appends_per_frame` draws these.
// cache: entries one per trail line the planted append draws, bytes 32 a frame it draws each
static APPENDED: Mutex<BTreeMap<String, Appended>> = Mutex::new(BTreeMap::new());
/// Each frame's time and the source's place then.
type Appended = Vec<(i64, [f64; 3])>;

/// The planted `trail_appends_per_frame` (tests/acceptance/450/README.md: Planted programs): each
/// `whole` trail draws its source at every frame drawn so far, in order, ending with this one's,
/// in place of its bake's samples before t and the source at t.
pub(crate) fn plant(scene: &mut Scene, planted: Option<Planted>, t: i64) {
    if planted != Some(Planted::TrailAppendsPerFrame) {
        return;
    }
    let mut held = APPENDED.lock().unwrap_or_else(|e| e.into_inner());
    for layer in &mut scene.layers {
        for l in &mut layer.lines {
            let Some(d) = l.trail.as_ref() else {
                continue;
            };
            if !matches!(d.trail.window, Window::Whole { .. }) {
                continue;
            }
            let mut d = (**d).clone();
            let kept = held.entry(l.id.clone()).or_default();
            kept.push((t, d.source));
            d.traces = vec![trail::Trace {
                start: kept[0].0,
                end: t,
                times: kept.iter().map(|k| k.0).collect(),
                points: kept.iter().map(|k| k.1).collect(),
            }];
            let tr = d.trail.clone();
            *l = trail::line(&l.id, &tr, d, l.color, l.world, l.cap, l.fog);
        }
    }
}
