//! The played form (issue #504): a document as a frame draws it, the form its session loaded
//! with its one input track inlined under `track` and each view-class control's session value as
//! that control's default, and, at a time, each variant set's pick applied (Scope and input
//! classes: `frame(t) = eval(doc, t, inputs ≤ t, view)`; Variant).
//!
//! The track is the hub's, per document, never the document's: the saved revision and its hash
//! never change when you pick, as #544 inlines a logic item's occurrences only into the drawn
//! form. Motion reads `track` when it compiles, so every reader of the motion program (the draw,
//! 3D placement, `see`, the audit, render-back and export) replays the same entries.

use std::borrow::Cow;
use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use deep_canvas::document::variants::{self, class_of, picks_at, toggles_at};
use deep_canvas::document::{entries_in, with_named_defaults};
use deep_canvas::schedule::{with_whole_zeros, Scheduler, Session as DocSession};
use deep_canvas_input::actions::write_prompts;
use deep_canvas_input::track::{Entry, Writer};
use deep_canvas_motion::arrange::Arranged;
use deep_canvas_motion::program::Program;
use serde_json::{json, Value};

use crate::hub::{presented::with_slots, Hub};

/// Whether `form` reads `entry`: an entry on a control it no longer has, or naming an option it no
/// longer offers, stays on the track and is left out of the form, so a revision that renames a
/// stage never refuses the document for what you picked before it.
pub(crate) fn reads(form: &Value, entry: &Value) -> bool {
    // #507: present mode's own entries steer the timeline, whatever the form's controls.
    if entry.get("present").is_some() {
        return true;
    }
    let Some(c) = form
        .get("controls")
        .and_then(|c| c.get(entry["control"].as_str().unwrap_or_default()))
    else {
        return false;
    };
    let options = variants::option_names(form, c);
    !entry["value"].is_string()
        || options.is_empty()
        || options
            .iter()
            .any(|o| Some(o.as_str()) == entry["value"].as_str())
}

pub(crate) use deep_canvas::document::variants::shown_at as at;
pub(crate) use deep_play::form::with_track;

fn through<'d>(
    document: Cow<'d, Value>,
    step: impl for<'f> Fn(&'f Value) -> Cow<'f, Value>,
) -> Cow<'d, Value> {
    match document {
        Cow::Borrowed(document) => step(document),
        Cow::Owned(document) => {
            let changed = match step(&document) {
                Cow::Owned(changed) => Some(changed),
                Cow::Borrowed(_) => None,
            };
            Cow::Owned(changed.unwrap_or(document))
        }
    }
}

pub(crate) fn changed(
    form: Arc<Value>,
    step: impl for<'f> FnOnce(&'f Value) -> Cow<'f, Value>,
) -> Arc<Value> {
    let changed = match step(&form) {
        Cow::Owned(changed) => Some(changed),
        Cow::Borrowed(_) => None,
    };
    changed.map_or(form, Arc::new)
}

pub(crate) fn hold_visible(doc: &mut Value, items: &[&str], visible: bool) {
    if items.is_empty() {
        return;
    }
    let flag = |id: &str| format!("items/{id}/visible");
    let flags: BTreeSet<String> = items.iter().map(|id| flag(id)).collect();
    if let Some(drivers) = doc.get_mut("drivers").and_then(Value::as_object_mut) {
        let target = |driver: &Value| driver["target"].as_str().unwrap_or("").to_string();
        drivers.retain(|_, driver| !flags.contains(target(driver).trim_start_matches('/')));
    }
    let played = doc.as_object().and_then(|doc| Program::compile(doc).ok());
    let timed = |id: &str| played.as_ref().is_some_and(|played| played.shows(id));
    let switches = format!("{}{}", doc["controls"], doc["variants"]);
    let switched = |id: &str| {
        let item = format!("items/{id}");
        switches.contains(&format!("{item}\"")) || switches.contains(&format!("{item}/visible\""))
    };
    for id in items {
        let target = flag(id);
        if timed(id) {
            let expr = if visible { "1" } else { "0" };
            doc["drivers"][&target] = json!({"target": target, "expr": expr});
        } else if switched(id) {
            let keys = json!({"a": {"t": 0, "value": visible, "interp": "hold"}});
            doc["channels"][&target] = json!({"target": target, "type": "bool", "keys": keys});
        } else if let Some(item) = doc["items"].get_mut(*id) {
            item["visible"] = json!(visible);
        }
    }
}

/// Loads [`at`]`(form, t)` into `session` when it isn't what the session holds, so a pick
/// recompiles the items it changes once, on the frame it starts (Variant: an incremental
/// recompile of the affected items on a switch), and a frame with the same picks loads nothing.
pub(crate) fn load_at(sched: &mut Scheduler<'_>, session: &mut DocSession, form: &Value, t: i64) {
    let picks = form.get("variants").is_some() || binds_toggles(form);
    match arrays_lent(form).filter(|_| picks) {
        Some(arrays) => {
            let bare = without_arrays(form);
            load_columns(sched, session, &bare, Some(arrays), t, t, None);
        }
        None => load_columns(sched, session, form, None, t, t, None),
    }
}

fn arrays_lent(form: &Value) -> Option<&Value> {
    let reads = bakes_on_track(form) || writes_columns(form);
    form.get("arrays").filter(|_| !reads)
}

fn without_arrays(form: &Value) -> Value {
    let members = form.as_object().into_iter().flatten();
    let kept = members.map(|(k, v)| {
        let v = if k == "arrays" { &Value::Null } else { v };
        (k.clone(), v.clone())
    });
    Value::Object(kept.collect())
}

#[derive(Default)]
pub(crate) struct ShownBefore {
    series: deep_canvas_physics::plot::Drawn,
    pub(crate) number_locales: std::collections::BTreeSet<String>,
    pub(crate) seeked: Option<i64>,
}

fn binds_toggles(form: &Value) -> bool {
    (form.get("controls").and_then(Value::as_object).into_iter())
        .flatten()
        .any(|(_, c)| c["kind"] == "toggle" && c.get("binds").is_some())
}

fn frame_loads(form: &Value) -> bool {
    let items = form.get("items").and_then(Value::as_object);
    let prompts = (items.into_iter().flatten())
        .any(|(_, i)| deep_canvas_input::actions::prompt_of(i).is_some());
    prompts || binds_toggles(form) || form.get("variants").is_some() || writes_columns(form)
}

fn writes_columns(form: &Value) -> bool {
    deep_canvas_physics::written::writes(form)
        || !deep_canvas_scene3d::logic_mesh::skins(form).is_empty()
}

fn series_drawn<'s>(
    planted: deep_canvas_physics::Planted,
    shown: &'s mut BTreeMap<String, ShownBefore>,
    doc: &str,
) -> Option<&'s mut deep_canvas_physics::plot::Drawn> {
    let before = planted.is("series_samples_at_frames");
    before.then(|| &mut shown.entry(doc.to_string()).or_default().series)
}

/// [`load_at`], with each instancer column a world's outputs write set to its value at
/// `columns` (#1921), which is `t` but for a planted output.
fn load_columns(
    sched: &mut Scheduler<'_>,
    session: &mut DocSession,
    form: &Value,
    lent: Option<&Value>,
    t: i64,
    columns: i64,
    drawn: Option<&mut deep_canvas_physics::plot::Drawn>,
) {
    if form.get("variants").is_none() && !binds_toggles(form) && !writes_columns(form) {
        return;
    }
    let shown = with_columns(at(form, t), t, columns, drawn);
    load_changed(sched, session, shown.as_ref(), lent);
}

pub(crate) fn frame_form(form: &Value, t: i64) -> Cow<'_, Value> {
    with_columns(at(form, t), t, t, None)
}

pub(crate) fn with_columns<'f>(
    mut shown: Cow<'f, Value>,
    t: i64,
    columns: i64,
    drawn: Option<&mut deep_canvas_physics::plot::Drawn>,
) -> Cow<'f, Value> {
    if deep_canvas_physics::written::writes(&shown) {
        deep_canvas_physics::written::write(shown.to_mut(), columns, drawn);
    }
    if !deep_canvas_scene3d::logic_mesh::skins(&shown).is_empty() {
        deep_canvas_scene3d::logic_mesh::write_skins(shown.to_mut(), None, t);
    }
    shown
}

fn load_changed(
    sched: &mut Scheduler<'_>,
    session: &mut DocSession,
    shown: &Value,
    lent: Option<&Value>,
) {
    let Some(arrays) = lent else {
        let alike = |held: &Value| std::ptr::eq(held, shown) || held == shown;
        if !session.document().is_some_and(alike) {
            session.load(sched, shown);
        }
        return;
    };
    if !(session.document()).is_some_and(|held| alike_but_arrays(held, shown)) {
        let mut whole = shown.clone();
        whole["arrays"] = arrays.clone();
        session.load_held(sched, Arc::new(whole));
    }
}

fn alike_but_arrays(a: &Value, b: &Value) -> bool {
    let (Some(a), Some(b)) = (a.as_object(), b.as_object()) else {
        return false;
    };
    let alike = |(k, v): (&String, &Value)| b.get(k).is_some_and(|w| k == "arrays" || v == w);
    a.len() == b.len() && a.iter().all(alike)
}

impl Hub<'_> {
    /// The document's input track as entries a form inlines.
    pub(crate) fn track_json(&self, doc: &str) -> Vec<Value> {
        self.tracks
            .get(doc)
            .map(|t| t.entries().iter().map(Entry::to_json).collect())
            .unwrap_or_default()
    }

    pub(crate) fn view_state(&self, doc: &str) -> Value {
        let view = self.session_state.get(doc).and_then(|s| s.get("view"));
        view.cloned().unwrap_or_default()
    }

    pub(crate) fn plays(&self, doc: &str) -> [Value; 3] {
        let present = self.present_field(doc).unwrap_or_default();
        let track = Value::Array(self.track_json(doc));
        [track, self.view_state(doc), present]
    }

    fn entries(&self, doc: &str, form: &Value) -> Vec<Value> {
        // #860: an entry a rewind closed stays on the track and draws nothing, so a frame folds the
        // current branch (the logic's run lists those under `branch.off`).
        let off = form.pointer("/branch/off").and_then(Value::as_array);
        let closed = |e: &Value| {
            off.is_some_and(|off| {
                off.iter()
                    .any(|o| o[0] == e["t"] && o[1] == e["control"] && o[2] == e["seq"])
            })
        };
        let entries = self.track_json(doc).into_iter();
        entries.filter(|e| reads(form, e) && !closed(e)).collect()
    }

    pub(crate) fn still_time(&self, doc: &str, form: &Value) -> i64 {
        let entries = self.entries(doc, form);
        let times = entries.iter().filter_map(|e| e["t"].as_i64());
        times.max().unwrap_or(0)
    }

    fn tracked<'f>(&self, doc: &str, form: &'f Value) -> Cow<'f, Value> {
        let entries = self.entries(doc, form);
        match entries.is_empty() {
            true => Cow::Borrowed(form),
            false => Cow::Owned(with_track(form, &entries)),
        }
    }

    /// `form` played: its track inlined, and each view-class control's value from the
    /// document's session state written as that control's default.
    pub(crate) fn played<'f>(&self, doc: &str, form: &'f Value) -> Cow<'f, Value> {
        let mut out = self.tracked(doc, form);
        // #903: where no one gives input, the document's tour plays.
        if out.get("tour").is_some() {
            crate::tour::inline(out.to_mut());
        }
        // #507: present mode's span, which a stage marker holds through.
        if let Some(present) = self.present_field(doc) {
            out.to_mut()["present"] = present;
        }
        self.with_view(doc, out)
    }

    pub(crate) fn choices(&self, doc: &str, form: &Value) -> [Value; 3] {
        let chooses = |c: &Value| c.get("variant").is_some() || c.get("binds").is_some();
        if !entries_in(form.get("controls")).any(|(_, control)| chooses(control)) {
            return Default::default();
        }
        let form = self.with_view(doc, self.tracked(doc, form));
        let t = self.still_time(doc, &form);
        [
            json!(toggles_at(&form, t)),
            json!(picks_at(&form, t)),
            Value::Null,
        ]
    }

    pub(crate) fn with_named_defaults<'d>(&self, doc: Cow<'d, Value>) -> Cow<'d, Value> {
        with_named_defaults(doc, self.startup.sealed.kinds_ref())
    }

    pub(crate) fn chosen<'f>(&self, doc: &str, form: &'f Value) -> Cow<'f, Value> {
        let form = self.with_view(doc, self.tracked(doc, form));
        let form = self.with_named_defaults(form);
        through(form, |form| at(form, self.still_time(doc, form)))
    }

    fn with_view<'f>(&self, doc: &str, mut form: Cow<'f, Value>) -> Cow<'f, Value> {
        let view = self
            .session_state
            .get(doc)
            .and_then(|s| s.get("view"))
            .and_then(Value::as_object)
            .filter(|view| !view.is_empty());
        let controls = view.and_then(|_| form.to_mut().get_mut("controls")?.as_object_mut());
        if let (Some(view), Some(controls)) = (view, controls) {
            for (id, c) in controls.iter_mut() {
                if let Some(v) = view.get(id).filter(|_| class_of(c) == "view") {
                    c["default"] = v.clone();
                }
            }
        }
        form
    }

    pub(crate) fn frame_3d<'d>(
        &self,
        doc: &str,
        document: Cow<'d, Value>,
        t: i64,
    ) -> Cow<'d, Value> {
        let named = self.with_named_defaults(document);
        let fed = through(named, |d| self.with_outputs(doc, d));
        let shown = through(fed, |d| self.shown_at(doc, d, t));
        through(shown, |d| self.arranged(doc, d))
    }

    /// `form` played and shown at `t`.
    pub(crate) fn shown_at<'f>(&self, doc: &str, form: &'f Value, t: i64) -> Cow<'f, Value> {
        through(self.played(doc, form), |played| at(played, t))
    }

    /// The played form of the document as its last `deep_show` loaded it, if any.
    pub(crate) fn played_form(&self, doc: &str) -> Option<Value> {
        Some(self.played(doc, self.forms.get(doc)?).into_owned())
    }

    pub(crate) fn held_form(&self, doc: &str, rev: u64) -> Option<&Arc<Value>> {
        let current = self.rev_at(doc, i64::MAX) == Some(rev);
        self.forms.get(doc).filter(|_| current)
    }

    pub(crate) fn checked(&self, doc: &str, rev: u64, document: &Value) -> Arc<Value> {
        match self.held_form(doc, rev) {
            Some(held) => Arc::clone(held),
            None => Arc::new(self.own_form(doc, document)),
        }
    }

    pub(crate) fn played_revision(&self, doc: &str, rev: u64, document: &Value) -> Arc<Value> {
        let form = self.checked(doc, rev, document);
        changed(form, |form| self.played(doc, form))
    }

    pub(crate) fn still(
        &self,
        doc: &str,
        (rev, document): (u64, &Value),
        slots: Option<&Value>,
        t: Option<i64>,
    ) -> (Arc<Value>, i64) {
        let form = self.checked(doc, rev, document);
        let lent = arrays_lent(&form);
        let bare = lent.map(|_| without_arrays(&form));
        let played = self.played(doc, bare.as_ref().unwrap_or(&form));
        let played = through(played, |form| with_slots(form, slots));
        let t = t.unwrap_or_else(|| self.still_time(doc, &played));
        let shown = through(played, |form| at(form, t));
        let alike = |held: &Arc<Value>| match lent {
            Some(_) => alike_but_arrays(held, &shown),
            None => std::ptr::eq(&**held, &*shown) || **held == *shown,
        };
        let session = self.held_form(doc, rev).and(self.sessions.get(doc));
        let live = session.and_then(DocSession::document_held);
        let mut held = [Some(Arc::clone(&form)), live].into_iter().flatten();
        let shown = held.find(alike).unwrap_or_else(|| {
            let mut shown = shown.into_owned();
            if let Some(arrays) = lent {
                shown["arrays"] = arrays.clone();
            }
            Arc::new(shown)
        });
        (shown, t)
    }

    pub(crate) fn frame_anew(&self, doc: &str, document: &Value, three: bool, t: i64) -> Value {
        let own = match three {
            true => self.with_own_outputs(doc, document),
            false => self.own_form(doc, document),
        };
        self.shown_at(doc, &own, t).into_owned()
    }

    pub(crate) fn arranged_anew(&self, mut document: Value) -> Value {
        let solved = Arranged::of(&document, self.scenario.module_planted.as_deref());
        if let Ok(places) = solved {
            places.apply(&mut document);
        }
        document
    }

    pub(crate) fn own_form(&self, doc: &str, document: &Value) -> Value {
        let opened = self.opened_form(document).1;
        let form = self.tracked(doc, &opened);
        let mut form = self.baked_once(&form).unwrap_or(form.into_owned());
        let _ = self.column_view(&mut form, 0);
        form
    }

    fn played_held(&self, doc: &str) -> Option<Arc<Value>> {
        let stored = Arc::clone(self.forms.get(doc)?);
        Some(changed(stored, |form| self.played(doc, form)))
    }

    pub(crate) fn put_form(&mut self, doc: &str, form: Arc<Value>) -> Option<Arc<Value>> {
        self.loads.remove(doc);
        self.forms.insert(doc.to_string(), with_whole_zeros(form))
    }

    /// Before a frame of `doc` at `t`: the session holds what that frame draws.
    pub(crate) fn load_frame(&mut self, doc: &str, t: i64) {
        let Some(stored) = self.forms.get(doc).cloned() else {
            return;
        };
        let loads = match self.loads.get(doc) {
            Some(loads) => *loads,
            None => {
                let loads = frame_loads(&stored);
                self.loads.insert(doc.to_string(), loads);
                loads
            }
        };
        if !loads {
            return;
        }
        let prompts = self.prompts_at(doc, &stored, t);
        let lent = arrays_lent(&stored);
        let bare = lent.map(|_| without_arrays(&stored));
        let mut form = self.played(doc, bare.as_ref().unwrap_or(&stored));
        if !prompts.is_empty() {
            write_prompts(form.to_mut(), &prompts);
        }
        let previous = self.planted(crate::hub::Planted::Physics(
            crate::physics::Planted::PreviousColumns,
        ));
        let drawn = series_drawn(self.physics_planted(), &mut self.shown_before, doc);
        if let Some(session) = self.sessions.get_mut(doc) {
            if !prompts.is_empty() {
                load_changed(&mut self.sched, session, &form, lent);
            }
            let columns = if previous { session.t() } else { t };
            load_columns(&mut self.sched, session, &form, lent, t, columns, drawn);
        }
    }

    /// Before a frame of `doc` at `t` on a given input track (an `eval`'s `track`), over the hub's.
    pub(crate) fn load_with(&mut self, doc: &str, track: &[Value], t: i64) {
        let Some(stored) = self.forms.get(doc) else {
            return;
        };
        let baked = bakes_on_track(stored)
            .then(|| self.baked_on(stored, track))
            .flatten();
        let form = with_track(&self.played(doc, baked.as_ref().unwrap_or(stored)), track);
        let form = match self.planted(crate::hub::Planted::ProveReadsCurrentChoice) {
            true => with_track(&form, &self.current_choices(doc, track)),
            false => form,
        };
        let form = self.prompted(doc, &form, t).unwrap_or(form);
        let previous = self.planted(crate::hub::Planted::Physics(
            crate::physics::Planted::PreviousColumns,
        ));
        let drawn = series_drawn(self.physics_planted(), &mut self.shown_before, doc);
        if let Some(session) = self.sessions.get_mut(doc) {
            if session.document() != Some(&form) {
                session.load(&mut self.sched, &form);
            }
            let columns = if previous { session.t() } else { t };
            load_columns(&mut self.sched, session, &form, None, t, columns, drawn);
        }
    }

    pub(crate) fn current_choices(&self, doc: &str, track: &[Value]) -> Vec<Value> {
        let current = self.track_json(doc);
        let latest = |control: &Value| current.iter().rev().find(|e| e["control"] == *control);
        track
            .iter()
            .map(|e| match latest(&e["control"]) {
                Some(now) => {
                    let mut e = e.clone();
                    e["value"] = now["value"].clone();
                    e
                }
                None => e.clone(),
            })
            .collect()
    }

    /// One input to a document's own control at `t`, with the router's `serial` (Control): a
    /// document-class control appends one entry, stamped as yours; a view-class one changes the
    /// session's view state and never the document; a viewer-class one changes nothing here.
    /// Then the session replays what it holds. The entry it appended, if any.
    pub(crate) fn enter(
        &mut self,
        doc: &str,
        control: &str,
        value: Value,
        t: i64,
        serial: u64,
    ) -> Result<Option<Value>, Value> {
        let appended = self.enter_quiet(doc, control, value, t, serial)?;
        let derives = (self.forms.get(doc)).is_some_and(|form| bakes_on_track(form));
        if !(appended.is_some() && derives && self.rebake(doc, t)) {
            self.replay(doc, t);
        }
        Ok(appended)
    }

    pub(crate) fn baked_on(&self, form: &Value, track: &[Value]) -> Option<Value> {
        let mut baked = form.clone();
        self.inline_occurrences(&mut baked, track).ok()?;
        let _ = self.column_view(&mut baked, 0);
        Some(baked)
    }

    /// [`Hub::enter`] without the replay, for an input that writes several values (#542: a
    /// scroll's steps), which replays once after them.
    pub(crate) fn enter_quiet(
        &mut self,
        doc: &str,
        control: &str,
        value: Value,
        t: i64,
        serial: u64,
    ) -> Result<Option<Value>, Value> {
        let form = self
            .forms
            .get(doc)
            .ok_or_else(|| json!({"code": "no_revision"}))?;
        let c = form
            .get("controls")
            .and_then(|c| c.get(control))
            .ok_or_else(|| json!({"code": "unknown_control", "control": control}))?;
        // #542: a text control takes a string within its cap and line rule, a scroll control a
        // position within its range, however the value arrives.
        if !crate::fields::admits(c, &value) {
            return Err(json!({"code": "out_of_range", "control": control, "value": value}));
        }
        // #297: and a text an entry text shows, only what its faces draw (Text `text@1`: entries).
        if let Some(r) = value
            .as_str()
            .and_then(|v| self.entry_refused(form, control, v))
        {
            return Err(crate::entries::refusal_json(control, &value, &r));
        }
        // Planted (#297): an entry an entry text shows, normalized to NFC on the track.
        let value = match value.as_str() {
            Some(v) if self.normalizes_entries(form, control) => {
                use unicode_normalization::UnicodeNormalization;
                json!(v.nfc().collect::<String>())
            }
            _ => value,
        };
        let options = variants::option_names(form, c);
        if value.is_string()
            && !options.is_empty()
            && !options.iter().any(|o| Some(o.as_str()) == value.as_str())
        {
            return Err(json!({"code": "not_an_option", "control": control, "value": value}));
        }
        let mut appended = None;
        match class_of(c) {
            "document" => {
                let Some((t, player)) = self.seated(doc, t) else {
                    return Ok(None);
                };
                let entry = Entry {
                    t,
                    seq: 0,
                    control: control.to_string(),
                    value,
                    samples: None,
                    writer: Writer::You,
                    serial: Some(serial as u32),
                    player,
                    device: None,
                    ended: None,
                };
                appended = Some(entry.to_json());
                self.tracks
                    .entry(doc.to_string())
                    .or_default()
                    .append(entry);
            }
            "view"
                if self.planted(crate::hub::Planted::VariantPickWritesRevision)
                    && c.get("variant").is_some() =>
            {
                // Planted (#504): the pick written into the document as a revision.
                let set = c["variant"].as_str().unwrap_or_default().to_string();
                let picked =
                    BTreeMap::from([(set, value.as_str().unwrap_or_default().to_string())]);
                if let Some(row) = self.current(doc).map(|r| r.doc.clone()) {
                    self.push_revision(doc, variants::applied(&row, &picked).into_owned());
                }
            }
            "view" => {
                let state = self
                    .session_state
                    .entry(doc.to_string())
                    .or_insert_with(|| json!({"selection": [], "view": {}}));
                state["view"][control] = value;
            }
            _ => {}
        }
        Ok(appended)
    }

    /// The document's session reloaded from its played form, then shown at `t`.
    pub(crate) fn replay(&mut self, doc: &str, t: i64) {
        self.bake_for_actions(doc);
        let Some(form) = self.played_held(doc) else {
            return;
        };
        let form = self.prompted(doc, &form, t).map_or(form, Arc::new);
        let drawn = series_drawn(self.physics_planted(), &mut self.shown_before, doc);
        if let Some(session) = self.sessions.get_mut(doc) {
            let shown = changed(form, |form| with_columns(at(form, t), t, t, drawn));
            session.load_held(&mut self.sched, shown);
        }
    }
}

fn bakes_on_track(form: &Value) -> bool {
    crate::physics::derives_inputs(form)
        || deep_play::fires::drivers_read_logic(form)
        || deep_play::slowed::any(form)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn form() -> Value {
        json!({
            "items": {"case": {"params": {"fill": "a"}}},
            "variants": {"color": {"default": "red", "options": [
                {"name": "red", "patch": [{"op": "set", "path": "items/case/params/fill", "value": "r"}]},
                {"name": "green", "patch": [{"op": "set", "path": "items/case/params/fill", "value": "g"}]},
                {"name": "blue", "patch": [{"op": "set", "path": "items/case/params/fill", "value": "b"}]}
            ]}},
            "controls": {"pick": {"kind": "choice", "class": "document", "variant": "color", "role": "radiogroup"}}
        })
    }

    #[test]
    fn a_document_choice_picks_from_its_entry_on_and_its_default_before() {
        const S: i64 = deep_canvas::grammar::FLICKS_PER_SECOND;
        let entries: Vec<Value> = [(2, "green"), (4, "blue"), (6, "red")]
            .iter()
            .map(|(s, v)| json!({"t": s * S, "seq": 0, "control": "pick", "value": v}))
            .collect();
        let played = with_track(&form(), &entries);
        let fill = |t: i64| at(&played, t)["items"]["case"]["params"]["fill"].clone();
        assert_eq!(fill(2 * S - 1), "r", "the default before the first entry");
        assert_eq!(fill(2 * S), "g");
        assert_eq!(fill(4 * S), "b");
        assert_eq!(fill(6 * S), "r");
    }

    #[test]
    fn a_pick_loads_with_the_arrays_and_a_frame_that_picks_nothing_new_loads_nothing() {
        let startup = crate::tests::startup_of(deep_canvas::registry::core());
        let input = json!({"evidence": std::env::temp_dir(), "sessions": {}, "processes": [],
                           "panels": {}, "docs": {}, "calls": []});
        let scenario = crate::scenario(input.as_object().expect("an object")).expect("a scenario");
        let mut hub = Hub::new(&scenario, &startup);
        let arrays = json!({"road.speed": {"type": "f64", "count": 1, "every": 10,
            "steps": [{"step": 0, "values": [[0, [4.5]]]}]}});
        let mut stored = form();
        stored["arrays"] = arrays.clone();
        hub.make_current("piece", stored.clone(), 0);
        hub.enter_quiet("piece", "pick", json!("green"), 2, 1)
            .expect("the pick enters");
        let mut held = |t: i64| {
            hub.load_frame("piece", t);
            assert_eq!(*hub.forms["piece"], stored, "the stored form after {t}");
            let held = hub.sessions["piece"].document_held().expect("a document");
            assert_eq!(held["arrays"], arrays, "the arrays the frame at {t} reads");
            held
        };
        let (first, second, picked, after) = (held(0), held(1), held(2), held(3));
        let fill = |held: &Value| held["items"]["case"]["params"]["fill"].clone();
        assert_eq!([fill(&first), fill(&picked)], ["r", "g"]);
        assert!(Arc::ptr_eq(&first, &second) && Arc::ptr_eq(&picked, &after));
    }

    #[test]
    fn a_stage_a_revision_renamed_leaves_the_form_and_the_program_compiles() {
        let form = json!({
            "items": {"cam": {"id": "cam", "kind": "camera@1", "params": {"projection": "orthographic", "target": [0, 0, 0], "view_width": 100}}},
            "camera": "cam",
            "shots": {"peak-shot": {"camera": "cam", "move": "hold", "target": [1, 0, 0]}},
            "controls": {"stage": {"kind": "stages", "role": "group", "default": "peak", "stages": {"peak": {"label": "Peak", "shot": "peak-shot"}}}}
        });
        // `top` was the stage's name in the revision you picked it in.
        let entries = vec![
            json!({"t": 0, "seq": 0, "control": "stage", "value": "top"}),
            json!({"t": 1, "seq": 0, "control": "gone", "value": 1}),
        ];
        let compiles = |f: &Value| {
            deep_canvas_motion::program::Program::compile(f.as_object().expect("an object")).is_ok()
        };
        assert!(
            !compiles(&with_track(&form, &entries)),
            "the fixture: motion refuses an entry naming no stage"
        );
        let kept: Vec<Value> = entries.into_iter().filter(|e| reads(&form, e)).collect();
        assert!(kept.is_empty());
        assert!(compiles(&with_track(&form, &kept)));
    }

    #[test]
    fn a_choice_naming_a_set_is_view_class_unless_it_says_otherwise() {
        assert_eq!(
            class_of(&json!({"kind": "choice", "variant": "color"})),
            "view"
        );
        assert_eq!(class_of(&json!({"kind": "stages"})), "document");
        assert_eq!(
            class_of(&json!({"kind": "choice", "variant": "c", "class": "document"})),
            "document"
        );
    }
}
