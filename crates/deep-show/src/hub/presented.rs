//! Issues #806 and #2494: a presented revision as the hub hands it to the app.

use deep_canvas_marks::look::Look;

use super::*;

#[derive(Default)]
pub(crate) struct LayerPictures {
    kept: BTreeMap<(String, String), KeptPicture>,
}

struct KeptPicture {
    rev: u64,
    hash: String,
    look: Look,
    size: [u16; 2],
    bound: Vec<BoundObject>,
    taps: Vec<Value>,
    slots: Option<Value>,
    picture: String,
}

type BoundObject = (String, Option<String>, Option<f64>, Option<i64>);

#[derive(Default)]
pub(crate) struct AnsweredLayers {
    answers: u64,
    panels: BTreeMap<String, (u64, Vec<Value>)>,
}

fn layer_key(layer: &Value) -> (Option<&str>, Option<&str>) {
    (layer["doc"].as_str(), layer["layer"].as_str())
}

impl AnsweredLayers {
    pub(crate) fn only_changed(&mut self, mut presented: Value) -> Value {
        let Some(panel) = presented["panel"].as_str().map(str::to_owned) else {
            return presented;
        };
        let Some(Value::Array(layers)) = presented.get_mut("layers").map(Value::take) else {
            return presented;
        };
        self.answers += 1;
        presented["layers_at"] = json!(self.answers);
        let Some((since, before)) = self.panels.get(&panel) else {
            presented["layers"] = Value::Array(layers.clone());
            self.panels.insert(panel, (self.answers, layers));
            return presented;
        };
        let doc = &presented["doc"];
        let places: BTreeMap<_, usize> = (before.iter().enumerate())
            .map(|(at, layer)| (layer_key(layer), at))
            .collect();
        let mut kept: Vec<[usize; 3]> = Vec::new();
        let mut changed = Vec::new();
        for (to, layer) in layers.iter().enumerate() {
            let from = (places.get(&layer_key(layer)).copied())
                .filter(|&from| layer["doc"] != *doc && before[from] == *layer);
            match (from, kept.last_mut()) {
                (Some(from), Some(run)) if run[0] + run[2] == from && run[1] + run[2] == to => {
                    run[2] += 1
                }
                (Some(from), _) => kept.push([from, to, 1]),
                (None, _) => {
                    let mut layer = layer.clone();
                    layer["index"] = json!(to);
                    changed.push(layer);
                }
            }
        }
        presented["layers_since"] = json!(since);
        presented["layers"] = Value::Array(changed);
        presented["layers_kept"] = json!(kept);
        self.panels.insert(panel, (self.answers, layers));
        presented
    }
}

fn bound_objects(doc: &Value, record: &Record) -> Vec<BoundObject> {
    let bindings = ["bound_values", "status_bindings"].map(|k| doc[k].as_object());
    let sources = bindings.into_iter().flatten().flat_map(|b| b.values());
    sources
        .filter_map(|b| b["source"].as_str())
        .map(|s| {
            let (state, reading) = (record.states.get(s).cloned(), record.readings.get(s));
            (
                s.to_string(),
                state,
                reading.copied(),
                record.as_of.get(s).copied(),
            )
        })
        .collect()
}

/// `doc` with `layer`'s items alone, where other writers hold layers of it too (#1721).
pub(crate) fn only_layer<'d>(doc: &'d Value, layer: &str) -> Cow<'d, Value> {
    if doc["layers"].as_object().is_none_or(|l| l.len() < 2) {
        return Cow::Borrowed(doc);
    }
    let mut own = shared::drawable(doc);
    if let Some(Value::Object(items)) = own.get_mut("items") {
        items.retain(|_, i| i["layer"].as_str() == Some(layer));
    }
    Cow::Owned(own)
}

fn with_slots<'d>(doc: &'d Value, slots: Option<&Value>) -> Cow<'d, Value> {
    let Some(slots) = slots.and_then(Value::as_object) else {
        return Cow::Borrowed(doc);
    };
    let mut doc = doc.clone();
    for (id, slot) in slots {
        let item =
            (doc.get_mut("items").and_then(|i| i.get_mut(id))).filter(|i| i["kind"] == "image@1");
        if let Some(params) = item.and_then(|i| i.get_mut("params")) {
            params["asset"] = slot["sha256"].clone();
        }
    }
    Cow::Owned(doc)
}

fn log_rasterized(doc: Option<&str>, rev: Option<u64>, layer: &str, scale: f64) {
    use std::io::Write;
    let Some(file) = std::env::var_os("DEEP_SHOW_RASTER_LOG") else {
        return;
    };
    let line = json!({"doc": doc, "rev": rev, "layer": layer, "scale": scale});
    let log = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(file);
    if let Ok(mut log) = log {
        let _ = writeln!(log, "{line}");
    }
}

impl Hub<'_> {
    /// #806: a document's current revision as the hub records it once presented: its writer, the
    /// layer the connection stamped and its canonical document, kept in the evidence store by the
    /// hash it names; and every layer on screen on its panel, back to front, as the app draws them.
    pub fn presented_revision(&self, doc: &str, scale: f64) -> Option<Value> {
        let row = self.current(doc)?;
        let kinds = self.startup.sealed.kinds();
        let canonical = canonical_in(&row.doc, &kinds).ok()?;
        let hash = evidence::put(&self.scenario.evidence, canonical.bytes.as_bytes()).ok()?;
        let items: Vec<&String> = row.doc["items"].as_object()?.keys().collect();
        let panel = self.scenario.docs.get(doc)?;
        let rect = self.slot(panel)?;
        let points = snapshot::px([rect[2], rect[3]]);
        let size = snapshot::px([rect[2] * scale, rect[3] * scale]);
        let record = self.record();
        let mut pictures = self.layer_pictures.borrow_mut();
        let mut looks = BTreeMap::new();
        let mut framed = BTreeSet::new();
        let mut renderer: Option<Renderer> = None;
        let layers: Vec<Value> =
            self.bands()
                .iter()
                .filter(|b| {
                    b.doc
                        .as_deref()
                        .is_some_and(|d| self.scenario.docs.get(d) == Some(panel))
                })
                .map(|b| {
                    let mut out = b.to_json();
                    let current = b.doc.as_deref().and_then(|d| self.current(d));
                    // What this writer's layer holds of its document (#1721).
                    let own = current.map(|r| only_layer(&r.doc, &b.layer));
                    // The presented document's items this layer draws; another document's layer on the
                    // panel draws none of them.
                    let drawn: Vec<String> = own
                        .as_ref()
                        .filter(|_| b.doc.as_deref() == Some(doc))
                        .and_then(|d| d["items"].as_object())
                        .map(|m| m.keys().cloned().collect())
                        .unwrap_or_default();
                    // A 3D document is one frame, its writers' layers together: the first one names it.
                    let three = current.filter(|r| self.draws_3d(&r.doc));
                    let first = three.is_some() && framed.insert(b.doc.clone());
                    let scene = three.filter(|_| first).and_then(|r| {
                        let form = &self.drawing_form(&r.doc).0;
                        let track: Vec<Value> = (self.track_json(doc).into_iter())
                            .filter(|e| crate::played::reads(form, e))
                            .collect();
                        let form = &crate::played::with_track(form, &track);
                        let bytes = match canonical_in(form, &kinds) {
                            Ok(c) => c.bytes.into_bytes(),
                            Err(_) => serde_json::to_vec(form).ok()?,
                        };
                        evidence::put(&self.scenario.evidence, &bytes).ok()
                    });
                    let over = (three.filter(|_| first)).map(|r| {
                        deep_canvas_marks::scene::items_2d(&shared::drawable(&r.doc), |_| true)
                    });
                    let flat = match (&over, three) {
                        (Some(flat), _) => Some(flat),
                        (None, Some(_)) => None,
                        (None, None) => own.as_deref(),
                    };
                    let pictured = flat.filter(|d| {
                        three.is_none() || d["items"].as_object().is_some_and(|i| !i.is_empty())
                    });
                    let named = looks
                        .entry(b.doc.clone())
                        .or_insert_with(|| self.look_of(&current?.doc));
                    let look = named.as_ref().unwrap_or(&self.look);
                    // The layer's picture in its panel, with no ground, as the compositor rasterizes it:
                    // kept in the evidence store for the app to draw, by its hash.
                    let entered = (three.is_none() && b.doc.as_deref() == Some(doc))
                        .then(|| self.track_json(doc))
                        .filter(|t| !t.is_empty());
                    let picture = pictured.and_then(|d| {
                        let tapped = entered.as_ref().map(|t| crate::played::with_track(d, t));
                        let at = (entered.iter().flatten())
                            .filter_map(|e| e["t"].as_i64())
                            .max()
                            .unwrap_or(0);
                        let size = match three {
                            Some(_) => points.map(|side| side.saturating_mul(2)),
                            None => size,
                        };
                        let bound = bound_objects(d, &record);
                        let revision = current?;
                        let slots = self.live_slots(b.doc.as_deref()?, revision.rev);
                        let key = (b.doc.clone()?, b.layer.clone());
                        let taps = entered.clone().unwrap_or_default();
                        let unchanged = |k: &&KeptPicture| {
                            !k.hash.is_empty()
                                && k.rev == revision.rev
                                && k.hash == revision.hash
                                && k.size == size
                                && k.bound == bound
                                && k.slots.as_ref() == slots
                                && k.look == *look
                                && k.taps == taps
                        };
                        if let Some(kept) = pictures.kept.get(&key).filter(unchanged) {
                            return Some(kept.picture.clone());
                        }
                        let renderer = renderer.get_or_insert_with(Renderer::new);
                        let d = with_slots(tapped.as_ref().unwrap_or(d), slots);
                        let prepared = renderer
                            .prepare(d.as_object()?, at, look, &record, &self.scenario.evidence)
                            .ok()?;
                        let png = snapshot::png(renderer.raster(&prepared, size, None), size);
                        log_rasterized(b.doc.as_deref(), Some(revision.rev), &b.layer, scale);
                        let picture = evidence::put(&self.scenario.evidence, &png).ok()?;
                        let kept = KeptPicture {
                            rev: revision.rev,
                            hash: revision.hash.clone(),
                            look: look.clone(),
                            size,
                            bound,
                            taps,
                            slots: slots.cloned(),
                            picture: picture.clone(),
                        };
                        pictures.kept.insert(key, kept);
                        Some(picture)
                    });
                    out["doc"] = json!(b.doc);
                    out["items"] = json!(drawn);
                    out["picture"] = json!(picture);
                    let root = &self.scenario.evidence;
                    let game = own.as_ref().zip(current).and_then(|(own, revision)| {
                        crate::game::layer_game(root, own, &revision.doc)
                    });
                    if let Some(game) = game {
                        out["game"] = game;
                    }
                    if let Some(scene) = scene {
                        out["scene"] = json!(scene);
                        let look = current.and_then(|r| self.session_look_kept(&r.doc));
                        if let Some(look) = look {
                            out["look"] = json!(look);
                        }
                    }
                    out
                })
                .collect();
        let mut presented = json!({
            "doc": doc,
            "rev": row.rev,
            "hash": hash,
            "writer": row.writer.to_json(),
            "patch": row.patch,
            "layer": row.writer.layer_id(),
            "items": items,
            "panel": panel,
            "rect": rect,
            "scale": scale,
        });
        presented["layers"] = Value::Array(layers);
        Some(presented)
    }

    pub(crate) fn present_entries(
        &self,
        panel: &str,
        reply: &mut Value,
        session: Option<&str>,
        scale: f64,
    ) {
        if reply["appended"].as_array().is_none_or(Vec::is_empty) {
            return;
        }
        let Some(mut presented) =
            (self.panel_doc(panel)).and_then(|d| self.presented_revision(&d, scale))
        else {
            return;
        };
        presented["session"] = json!(session);
        reply["presented"] = presented;
    }
}
