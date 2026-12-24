//! Issues #806 and #2494: a presented revision as the hub hands it to the app.

use std::cell::RefCell;

use deep_canvas::document::entries_in;
use deep_canvas_marks::look::Look;

use super::*;
use crate::input::follow::left_in_view;

#[derive(Default)]
struct LayerPictures {
    kept: BTreeMap<(String, String), KeptPicture>,
    views: BTreeMap<String, Value>,
}

#[derive(Default)]
pub(crate) struct Pictures<'s> {
    layers: RefCell<LayerPictures>,
    pub(super) opened: RefCell<Option<(Scheduler<'s>, DocSession)>>,
    pub(super) renderer: RefCell<Option<Renderer>>,
}

impl Pictures<'_> {
    pub(crate) fn on<'t>(self, sealed: &'t Sealed) -> Pictures<'t> {
        let opened = self.opened.into_inner();
        Pictures {
            layers: self.layers,
            opened: RefCell::new(opened.map(|(sched, session)| (sched.on(sealed), session))),
            renderer: self.renderer,
        }
    }
}

struct KeptPicture {
    rev: u64,
    hash: String,
    look: Look,
    size: [u16; 2],
    bound: Vec<BoundObject>,
    plays: [Value; 3],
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

fn of_layer(frame: &Drawn, form: &Value, layer: &str) -> Drawn {
    let mut own = frame.part(frame.view, true, true);
    let holds = |item: &str| form["items"][item]["layer"] == layer;
    for l in own.frame.layers.iter_mut().filter(|l| l.id != layer) {
        let marks =
            (l.marks.iter()).filter(|m| holds(m.mark.item().split('#').next().unwrap_or_default()));
        l.marks = marks.cloned().collect();
    }
    let status = std::sync::Arc::make_mut(&mut own.status);
    status.marks.retain(|m| holds(&m.mark.item));
    if status.marks.is_empty() {
        status.legend.clear();
    }
    own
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
        let mut pictures = self.pictures.layers.borrow_mut();
        let mut looks = BTreeMap::new();
        let mut forms = BTreeMap::new();
        let mut framed = BTreeSet::new();
        let mut frames = BTreeMap::new();
        let mut renderer: Option<Renderer> = None;
        let layers: Vec<Value> = self
            .bands()
            .iter()
            .filter(|b| {
                b.doc
                    .as_deref()
                    .is_some_and(|d| self.scenario.docs.get(d) == Some(panel))
            })
            .map(|b| {
                let mut out = b.to_json();
                let current = b.doc.as_deref().and_then(|d| self.current(d));
                // The presented document's items this layer holds; another document's layer on the
                // panel holds none of them.
                let own = current.filter(|_| b.doc.as_deref() == Some(doc));
                let held = own.map(|r| entries_in(r.doc.get("items")));
                let drawn: Vec<&String> = (held.into_iter().flatten())
                    .filter(|(_, i)| i["layer"].as_str().is_none_or(|layer| layer == b.layer))
                    .map(|(id, _)| id)
                    .collect();
                let form = forms
                    .entry(b.doc.clone())
                    .or_insert_with(|| Some(self.expanded(&current?.doc)))
                    .as_ref();
                // A 3D document is one frame, its writers' layers together: the first one names it.
                let three = form.filter(|f| crate::geometry::popup::draws_3d(f));
                let first = three.is_some() && framed.insert(b.doc.clone());
                let scene = three.filter(|_| first).and_then(|form| {
                    let form = match form {
                        Cow::Borrowed(written) => &self.drawing_form(written).0,
                        Cow::Owned(form) => form,
                    };
                    let form = &*self.chosen(b.doc.as_deref()?, form);
                    let bytes = match canonical_in(form, &kinds) {
                        Ok(c) => c.bytes.into_bytes(),
                        Err(_) => serde_json::to_vec(form).ok()?,
                    };
                    evidence::put(&self.scenario.evidence, &bytes).ok()
                });
                let named = looks
                    .entry(b.doc.clone())
                    .or_insert_with(|| self.look_of(&current?.doc));
                let look = named.as_ref().unwrap_or(&self.look);
                // The layer's picture in its panel, with no ground, as the compositor rasterizes it:
                // kept in the evidence store for the app to draw, by its hash.
                let pictured = form.filter(|_| three.is_none() || first);
                let picture = pictured.and_then(|form| {
                    let doc = b.doc.as_deref()?;
                    let revision = current?;
                    let (plays, size) = match three {
                        Some(_) => (Default::default(), points.map(|p| p.saturating_mul(2))),
                        None => (self.plays(doc), size),
                    };
                    let view = self.view_state(doc);
                    pictures.views.insert(doc.to_string(), view);
                    let bound = bound_objects(form, &record);
                    let slots = self.live_slots(doc, revision.rev);
                    let key = (doc.to_string(), b.layer.clone());
                    let unchanged = |k: &&KeptPicture| {
                        !k.hash.is_empty()
                            && k.rev == revision.rev
                            && k.hash == revision.hash
                            && k.size == size
                            && k.bound == bound
                            && k.slots.as_ref() == slots
                            && k.look == *look
                            && k.plays == plays
                    };
                    if let Some(kept) = pictures.kept.get(&key).filter(unchanged) {
                        return Some(kept.picture.clone());
                    }
                    let renderer = renderer.get_or_insert_with(Renderer::new);
                    let frame = frames
                        .entry(doc.to_string())
                        .or_insert_with(|| match three {
                            Some(form) => self.marks_over(form, slots, look, renderer),
                            None => self.flat_frame(doc, revision, slots, look),
                        })
                        .as_ref()?;
                    let own = three.is_none().then(|| of_layer(frame, form, &b.layer));
                    let shown = own.as_ref().unwrap_or(frame);
                    let png = snapshot::png(renderer.raster(shown, size, None), size);
                    log_rasterized(Some(doc), Some(revision.rev), &b.layer, scale);
                    let picture = evidence::put(&self.scenario.evidence, &png).ok()?;
                    let kept = KeptPicture {
                        rev: revision.rev,
                        hash: revision.hash.clone(),
                        look: look.clone(),
                        size,
                        bound,
                        plays,
                        slots: slots.cloned(),
                        picture: picture.clone(),
                    };
                    pictures.kept.insert(key, kept);
                    Some(picture)
                });
                out["doc"] = json!(b.doc);
                out["items"] = json!(drawn);
                out["picture"] = json!(picture);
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

    fn flat_frame(
        &self,
        doc: &str,
        revision: &Row,
        slots: Option<&Value>,
        look: &Look,
    ) -> Option<Drawn> {
        let (shown, at) = self.still(doc, revision, slots);
        self.drawn_in(&shown, look, at, Default::default()).ok()
    }

    fn still(&self, doc: &str, revision: &Row, slots: Option<&Value>) -> (Value, i64) {
        let form = self.played_revision(doc, revision.rev, &revision.doc);
        let form = with_slots(&form, slots);
        let at = self.still_time(doc, &form);
        (crate::played::at(&form, at).into_owned(), at)
    }

    pub(crate) fn placed_where_pictured(&self, doc: &str, held: &mut Map<String, Value>) {
        let Some(revision) = self.current(doc) else {
            return;
        };
        let (shown, at) = self.still(doc, revision, self.live_slots(doc, revision.rev));
        let own = self.look_of(&revision.doc);
        let look = own.as_ref().unwrap_or(&self.look);
        let Some((items, areas)) = self.pictured(&shown, look, at) else {
            return;
        };
        left_in_view(held, &items);
        for (id, corners) in &areas {
            let held = held.get_mut(id);
            let Some(held) = held.filter(|item| item.pointer("/params/box").is_some()) else {
                continue;
            };
            let [[x, w], [y, h]] = [0, 1].map(|k| {
                let side = corners.map(|corner| corner[k]);
                let least = side.into_iter().fold(f64::INFINITY, f64::min);
                let most = side.into_iter().fold(f64::NEG_INFINITY, f64::max);
                [least, most - least]
            });
            held["at"] = json!({"pos": [0, 0, 0]});
            held["params"]["box"] = json!([x, y, w, h]);
            held["params"]["hull"] = json!({"points": corners, "owns": [true, true, true, true]});
        }
    }

    fn marks_over(
        &self,
        form: &Value,
        slots: Option<&Value>,
        look: &Look,
        renderer: &mut Renderer,
    ) -> Option<Drawn> {
        let drawn: BTreeSet<String> = shared::draws(form).into_iter().collect();
        let drawable = shared::drawable(form);
        let marks = deep_canvas_marks::scene::items_2d(&drawable, |id| drawn.contains(id));
        let marks = with_slots(&marks, slots);
        marks["items"].as_object().filter(|i| !i.is_empty())?;
        let (doc, record) = (marks.as_object()?, self.record());
        (renderer.prepare(doc, 0, look, &record, &self.scenario.evidence)).ok()
    }

    fn view_moved(&self, doc: &str) -> bool {
        let pictures = self.pictures.layers.borrow();
        let pictured = pictures.views.get(doc);
        pictured.is_some_and(|view| *view != self.view_state(doc))
    }

    pub(crate) fn present_entries(
        &self,
        panel: &str,
        reply: &mut Value,
        session: Option<&str>,
        scale: f64,
    ) {
        let appended = reply["appended"].as_array().is_some_and(|a| !a.is_empty());
        let shown = self.panel_doc(panel);
        let moved = shown.filter(|doc| appended || self.view_moved(doc));
        let Some(mut presented) = moved.and_then(|doc| self.presented_revision(&doc, scale)) else {
            return;
        };
        presented["session"] = json!(session);
        reply["presented"] = presented;
    }
}
