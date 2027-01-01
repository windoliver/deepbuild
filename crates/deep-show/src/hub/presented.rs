//! Issues #806 and #2494: a presented revision as the hub hands it to the app.

use std::cell::RefCell;

use deep_canvas::document::entries_in;
use deep_canvas::scope::PickTarget;
use deep_canvas_marks::look::Look;
use deep_play::drawing::changes_next;

use super::*;
use crate::input::follow::{as_played, left_in_view};
use crate::input::front::Looked;
use crate::played::changed;

#[derive(Default)]
struct LayerPictures {
    kept: BTreeMap<(String, String), KeptPicture>,
    scenes: BTreeMap<String, (SceneOf, String)>,
    views: BTreeMap<String, (Value, Looked)>,
}

type SceneOf = (u64, String, [Value; 3], usize);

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
    looked: Looked,
    slots: Option<Value>,
    lowest: bool,
    picture: String,
    moves: bool,
    as_written: bool,
    page: Option<Map<String, Value>>,
}

struct Framed {
    drawn: Drawn,
    moves: bool,
    as_written: bool,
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

pub(crate) fn with_slots<'d>(doc: &'d Value, slots: Option<&Value>) -> Cow<'d, Value> {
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

pub(crate) fn of_layer(frame: &Drawn, form: &Value, layer: &str) -> Drawn {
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

fn outlined(held: &mut Map<String, Value>, id: &str, corners: &[[f64; 2]; 4]) {
    let held = held.get_mut(id);
    let Some(held) = held.filter(|item| item.pointer("/params/box").is_some()) else {
        return;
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

fn stacked<'a>(held: &mut Map<String, Value>, drawn: impl Iterator<Item = &'a String>) {
    for (place, id) in drawn.enumerate() {
        if let Some(held) = held.get_mut(id) {
            held["order"] = json!(format!("{place:08}"));
        }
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
                let leads = framed.insert(b.doc.clone());
                let first = three.is_some() && leads;
                let scene = three.filter(|_| first).and_then(|form| {
                    let (doc, revision) = (b.doc.as_deref()?, current?);
                    let of: SceneOf = (
                        revision.rev,
                        revision.hash.clone(),
                        self.plays(doc),
                        self.sandbox.made(),
                    );
                    let same = |(kept, _): &&(SceneOf, String)| *kept == of && !of.1.is_empty();
                    if let Some((_, scene)) = pictures.scenes.get(doc).filter(same) {
                        return Some(scene.clone());
                    }
                    let form = match form {
                        Cow::Borrowed(written) => &self.drawing_form(written).0,
                        Cow::Owned(form) => form,
                    };
                    let scene = self.form_kept(&self.chosen(doc, form))?;
                    pictures.scenes.insert(doc.to_string(), (of, scene.clone()));
                    Some(scene)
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
                        Some(form) => {
                            (self.choices(doc, form), points.map(|p| p.saturating_mul(2)))
                        }
                        None => (self.plays(doc), size),
                    };
                    let looked = self.looked_at(doc);
                    let view = (self.view_state(doc), looked);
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
                            && k.looked.pictures_as(&looked)
                            && k.lowest == leads
                    };
                    if let Some(kept) = pictures.kept.get(&key).filter(unchanged) {
                        return Some((kept.picture.clone(), kept.moves));
                    }
                    let renderer = renderer.get_or_insert_with(Renderer::new);
                    let frame = frames
                        .entry(doc.to_string())
                        .or_insert_with(|| match three {
                            Some(form) => {
                                let shown = self.chosen(doc, form);
                                let drawn = self.marks_over(&shown, slots, look, renderer)?;
                                Some(Framed {
                                    drawn,
                                    moves: false,
                                    as_written: false,
                                })
                            }
                            None => self.flat_frame(doc, revision, slots, look, [rect[2], rect[3]]),
                        })
                        .as_ref()?;
                    let own = three.is_none().then(|| {
                        let mut own = of_layer(&frame.drawn, form, &b.layer);
                        if leads {
                            own.lay_on_page();
                        }
                        own
                    });
                    let shown = own.as_ref().unwrap_or(&frame.drawn);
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
                        looked,
                        slots: slots.cloned(),
                        lowest: leads,
                        picture: picture.clone(),
                        moves: frame.moves,
                        as_written: frame.as_written,
                        page: None,
                    };
                    pictures.kept.insert(key, kept);
                    Some((picture, frame.moves))
                });
                let (picture, moves) = picture.unzip();
                out["doc"] = json!(b.doc);
                out["items"] = json!(drawn);
                out["picture"] = json!(picture);
                let flat = form.filter(|_| leads && three.is_none());
                if let (Some(form), Some(doc), Some(revision)) = (flat, b.doc.as_deref(), current) {
                    let key = (doc.to_string(), b.layer.clone());
                    let plays = moves == Some(true) || self.looked_at(doc).steered();
                    if let Some(kept) = pictures.kept.get_mut(&key).filter(|_| plays) {
                        let page = (kept.page)
                            .get_or_insert_with(|| self.page_of(doc, revision, form, &record));
                        out.as_object_mut()
                            .into_iter()
                            .for_each(|out| out.extend(page.clone()));
                    }
                }
                if let (Some(scene), Some(doc)) = (scene, b.doc.as_deref()) {
                    out["scene"] = json!(scene);
                    out["from"] = json!(self.last_entry(doc));
                    let look = current.and_then(|r| self.session_look_kept(&r.doc));
                    if let Some(look) = look {
                        out["look"] = json!(look);
                    }
                }
                let keyed =
                    current.filter(|r| !deep_canvas_input::actions::controls(&r.doc).is_empty());
                if let (Some(_), Some(doc)) = (keyed, b.doc.as_deref()) {
                    out["keys"] = json!(true);
                    if out.get("from").is_none() {
                        out["from"] = json!(self.last_entry(doc));
                    }
                }
                let scope = b.doc.as_deref().filter(|_| leads);
                let scope = scope.and_then(|doc| self.scope_of(doc));
                if let Some(seen) = scope.and_then(|s| s.scope.seen()) {
                    out["seen"] = seen;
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
        room: [f64; 2],
    ) -> Option<Framed> {
        let stopped = self.looked_at(doc).playhead;
        let (shown, at) = self.still(doc, (revision.rev, &*revision.doc), slots, stopped);
        let drawn = |page: Arc<Value>, as_written: bool| {
            let drawn = self.flat_drawn(Arc::clone(&page), look, at, Default::default());
            drawn.ok().map(|drawn| (page, drawn, as_written))
        };
        let written = || {
            let written = self.checked(doc, revision.rev, &revision.doc);
            drawn(changed(written, |form| with_slots(form, slots)), true)
        };
        let (page, mut drawn, as_written) = drawn(shown, false).or_else(written)?;
        let seen = self.seen_in_panel(doc, (&page, at), room, &mut drawn);
        seen.ok()?;
        let opened = self.pictures.opened.borrow();
        let next = (opened.as_ref()).and_then(|(sched, session)| changes_next(sched, session, at));
        Some(Framed {
            drawn,
            moves: next.is_some(),
            as_written,
        })
    }

    pub(crate) fn pictured_as_written(&self, doc: &str) -> bool {
        let rev = self.current(doc).map(|row| row.rev);
        let pictures = self.pictures.layers.borrow();
        let mut of_doc = pictures.kept.iter().filter(|((of, _), _)| of == doc);
        of_doc.any(|(_, kept)| kept.as_written && Some(kept.rev) == rev)
    }

    fn form_kept(&self, form: &Value) -> Option<String> {
        let bytes = match canonical_in(form, &self.startup.sealed.kinds()) {
            Ok(c) => c.bytes.into_bytes(),
            Err(_) => serde_json::to_vec(form).ok()?,
        };
        evidence::put(&self.scenario.evidence, &bytes).ok()
    }

    fn page_of(
        &self,
        doc: &str,
        revision: &Row,
        form: &Value,
        record: &Record,
    ) -> Map<String, Value> {
        let slots = self.live_slots(doc, revision.rev);
        let checked = self.checked(doc, revision.rev, &revision.doc);
        let played = self.played(doc, &checked);
        let own = (self.look_of(&revision.doc)).and_then(|_| self.look_def_of(&revision.doc));
        let look = own.as_ref().or(self.look_def.as_ref());
        let look = look.and_then(|look| serde_json::to_vec(look).ok());
        let mut readings = self.readings();
        let bound = bound_objects(form, record);
        readings.retain(|source, _| bound.iter().any(|(of, ..)| of == source));
        let evidence = &self.scenario.evidence;
        let page = [
            ("page", json!(self.form_kept(&with_slots(&played, slots)))),
            ("from", json!(self.last_entry(doc))),
            (
                "look",
                json!(look.and_then(|look| evidence::put(evidence, &look).ok())),
            ),
            ("readings", json!(readings)),
        ];
        page.map(|(key, value)| (key.to_string(), value))
            .into_iter()
            .collect()
    }

    pub(crate) fn page_shown(
        &self,
        doc: &str,
        frame: Option<i64>,
    ) -> Option<(Arc<Value>, Look, i64)> {
        let revision = self.current(doc)?;
        let slots = self.live_slots(doc, revision.rev);
        let shown = self.looked_at(doc).playhead.or(frame);
        let (shown, at) = self.still(doc, (revision.rev, &*revision.doc), slots, shown);
        Some((shown, self.drawn_in(&revision.doc), at))
    }

    pub(crate) fn placed_where_pictured(&self, doc: &str, frame: Option<i64>, into: &mut Value) {
        let Some((shown, look, at)) = self.page_shown(doc, frame) else {
            return;
        };
        let Some(pictured) = self.pictured(Arc::clone(&shown), &look, at) else {
            return;
        };
        as_played(into, &shown, at);
        let Some(held) = into.get_mut("items").and_then(Value::as_object_mut) else {
            return;
        };
        left_in_view(held, &pictured.items);
        for (id, corners) in &pictured.areas {
            outlined(held, id, corners);
        }
        stacked(held, pictured.order.iter());
    }

    pub(crate) fn placed_over_scene(
        &self,
        scene: Cow<'_, Value>,
        t: i64,
        aimed: &[PickTarget],
        held: &mut Map<String, Value>,
    ) {
        let framed = deep_canvas_scene3d::views::framed(&scene);
        let boxed = |id: &str| held.get(id).and_then(|item| item.pointer("/params/box"));
        let over: Vec<&str> = (aimed.iter().map(|target| target.item.as_str()))
            .filter(|id| boxed(id).is_some() && framed.iter().all(|f| !f.items.contains(*id)))
            .collect();
        if over.is_empty() {
            return;
        }
        let look = self.drawn_in(&scene);
        let Some(pictured) = self.pictured(Arc::new(scene.into_owned()), &look, t) else {
            return;
        };
        for id in &over {
            if let Some(corners) = pictured.areas.get(*id) {
                outlined(held, id, corners);
            }
        }
        let drawn = pictured.order.iter();
        stacked(held, drawn.filter(|id| over.contains(&id.as_str())));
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

    fn view_moved(&self, doc: &str, plays: bool) -> bool {
        let pictures = self.pictures.layers.borrow();
        let pictured = pictures.views.get(doc);
        pictured.is_some_and(|(view, looked)| {
            *view != self.view_state(doc) || (!plays && *looked != self.looked_at(doc))
        })
    }

    pub(crate) fn present_entries(
        &self,
        (panel, plays): (&str, bool),
        reply: &mut Value,
        session: Option<&str>,
        scale: f64,
    ) {
        let appended = reply["appended"].as_array().is_some_and(|a| !a.is_empty());
        let shown = self.panel_doc(panel);
        let moved = shown.filter(|doc| appended || self.view_moved(doc, plays));
        let Some(mut presented) = moved.and_then(|doc| self.presented_revision(&doc, scale)) else {
            return;
        };
        presented["session"] = json!(session);
        reply["presented"] = presented;
    }
}
