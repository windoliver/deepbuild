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
use std::collections::BTreeMap;

use deep_canvas::document::variants::{self, class_of};
use deep_canvas::schedule::{Scheduler, Session as DocSession};
use deep_canvas_input::track::{Entry, Writer};
use deep_canvas_motion::arrange::Arranged;
use serde_json::{json, Value};

use crate::hub::Hub;

/// Whether `form` reads `entry`: an entry on a control it no longer has, or naming an option it no
/// longer offers, stays on the track and is left out of the form, so a revision that renames a
/// stage never refuses the document for what you picked before it.
fn reads(form: &Value, entry: &Value) -> bool {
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

/// What a frame at `t` draws of the played form: each variant set's pick and each toggle's value
/// at `t` applied, the toggle's where it binds, or the form itself when it has neither.
pub(crate) fn at(form: &Value, t: i64) -> Cow<'_, Value> {
    let toggled = variants::toggles_at(form, t);
    if form.get("variants").is_none() && toggled.is_empty() {
        return Cow::Borrowed(form);
    }
    let mut out = variants::applied(form, &variants::picks_at(form, t));
    for (id, on) in toggled {
        variants::bind_toggle(out.to_mut(), &form["controls"][&id], on);
    }
    out
}

/// Loads [`at`]`(form, t)` into `session` when it isn't what the session holds, so a pick
/// recompiles the items it changes once, on the frame it starts (Variant: an incremental
/// recompile of the affected items on a switch), and a frame with the same picks loads nothing.
pub(crate) fn load_at(sched: &mut Scheduler<'_>, session: &mut DocSession, form: &Value, t: i64) {
    load_columns(sched, session, form, t, t, None);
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
    t: i64,
    columns: i64,
    drawn: Option<&mut deep_canvas_physics::plot::Drawn>,
) {
    if form.get("variants").is_none() && !binds_toggles(form) && !writes_columns(form) {
        return;
    }
    let shown = with_columns(at(form, t), t, columns, drawn);
    if session.document() != Some(shown.as_ref()) {
        session.load(sched, shown.as_ref());
    }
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

    pub(crate) fn chosen<'f>(&self, doc: &str, form: &'f Value) -> Cow<'f, Value> {
        let form = self.with_view(doc, self.tracked(doc, form));
        through(form, |form| at(form, self.still_time(doc, form)))
    }

    fn with_view<'f>(&self, doc: &str, mut form: Cow<'f, Value>) -> Cow<'f, Value> {
        let view = self
            .session_state
            .get(doc)
            .and_then(|s| s.get("view"))
            .and_then(Value::as_object);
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
        let fed = through(document, |d| self.with_outputs(doc, d));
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

    pub(crate) fn held_form(&self, doc: &str, rev: u64) -> Option<&Value> {
        let current = self.rev_at(doc, i64::MAX) == Some(rev);
        self.forms.get(doc).filter(|_| current)
    }

    pub(crate) fn played_revision(&self, doc: &str, rev: u64, document: &Value) -> Value {
        match self.held_form(doc, rev) {
            Some(held) => self.played(doc, held).into_owned(),
            None => (self.played(doc, &self.own_form(doc, document))).into_owned(),
        }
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

    pub(crate) fn put_form(&mut self, doc: &str, form: Value) -> Option<Value> {
        self.loads.remove(doc);
        self.forms.insert(doc.to_string(), form)
    }

    /// Before a frame of `doc` at `t`: the session holds what that frame draws.
    pub(crate) fn load_frame(&mut self, doc: &str, t: i64) {
        let Some(stored) = self.forms.get(doc) else {
            return;
        };
        let loads = match self.loads.get(doc) {
            Some(loads) => *loads,
            None => {
                let loads = frame_loads(stored);
                self.loads.insert(doc.to_string(), loads);
                loads
            }
        };
        if !loads {
            return;
        }
        let Some(form) = self.played_form(doc) else {
            return;
        };
        let previous = self.planted(crate::hub::Planted::Physics(
            crate::physics::Planted::PreviousColumns,
        ));
        let shown = self.prompted(doc, &form, t);
        let drawn = series_drawn(self.physics_planted(), &mut self.shown_before, doc);
        if let Some(session) = self.sessions.get_mut(doc) {
            if let Some(shown) = shown.as_ref().filter(|s| session.document() != Some(*s)) {
                session.load(&mut self.sched, shown);
            }
            let columns = if previous { session.t() } else { t };
            let form = shown.as_ref().unwrap_or(&form);
            load_columns(&mut self.sched, session, form, t, columns, drawn);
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
            load_columns(&mut self.sched, session, &form, t, columns, drawn);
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
        let derives = self.forms.get(doc).is_some_and(bakes_on_track);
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
                let entry = Entry {
                    t,
                    seq: 0,
                    control: control.to_string(),
                    value,
                    samples: None,
                    writer: Writer::You,
                    serial: Some(serial as u32),
                    player: None,
                    device: None,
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
        let Some(form) = self.played_form(doc) else {
            return;
        };
        let form = self.prompted(doc, &form, t).unwrap_or(form);
        let drawn = series_drawn(self.physics_planted(), &mut self.shown_before, doc);
        if let Some(session) = self.sessions.get_mut(doc) {
            session.load(&mut self.sched, &form);
            load_columns(&mut self.sched, session, &form, t, t, drawn);
        }
    }
}

fn bakes_on_track(form: &Value) -> bool {
    crate::physics::derives_inputs(form) || drivers_read_logic(form) || deep_play::slowed::any(form)
}

pub(crate) fn drivers_read_logic(form: &Value) -> bool {
    let items = form.get("items").and_then(Value::as_object);
    let logic: Vec<&String> = items
        .into_iter()
        .flatten()
        .filter(|(_, i)| i.get("kind").and_then(Value::as_str) == Some("logic@1"))
        .map(|(id, _)| id)
        .collect();
    let drivers = form.get("drivers").and_then(Value::as_object);
    drivers
        .into_iter()
        .flatten()
        .filter_map(|(_, d)| d.get("vars").and_then(Value::as_object))
        .flatten()
        .filter_map(|(_, v)| v.as_str())
        .any(|v| {
            logic.iter().any(|l| {
                v.strip_prefix(l.as_str())
                    .is_some_and(|r| r.starts_with('.'))
            })
        })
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
