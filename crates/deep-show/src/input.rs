//! Issue #383: your input to a canvas, through the core's interaction scope, and the frames a
//! panel presents. Each panel's canvas has one scope; the input router gives every input a serial;
//! a frame at vsync v draws what was current at its latch, v − lead: the revision and the camera
//! the latest input before it left (Frame clock and scheduler; Frame callback and presentation
//! feedback). A view scrubbed back in time shows the revision current then, and a view comparing
//! shows the revision it compares against as before. A revision whose parts move presents a
//! frame at each vsync until they settle; a still one presents none after its first, and in a
//! flat view only parts whose bounds meet the view count (#1487).

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use deep_canvas::document::{entries_in, variants::class_of};
use deep_canvas::scope::{self, Event, Phase, Scope, Texts};
use deep_canvas::show::{Writer, WriterKind};
use deep_canvas_marks::select::{self, TextBox};
use deep_canvas_motion::clock;
use deep_canvas_motion::eval::Validity;
use deep_canvas_motion::program::Program;
use serde_json::{json, Value};

use crate::hub::{Hub, Planted};
use crate::placement::Grid;
use crate::played::hold_visible;
use crate::refused;
use crate::scene3d::look::BACK_IN_HELD;
use crate::shared::FLICKS;

pub(crate) use device::plant;

pub(crate) mod actions;
mod axes;
pub(crate) mod camera;
pub(crate) mod device;
pub(crate) mod follow;
pub(crate) mod front;
pub(crate) mod hands;
pub(crate) mod lens;
pub(crate) mod lock;
pub(crate) mod look;
mod marquee;
pub(crate) mod measure;
pub(crate) mod ui;

pub(crate) const VIEW_SKIPS_INSTANCES: &str = "view_skips_instances";

/// What a frame draws besides the revision: the camera, and the view controls that choose the
/// revision and what it hides.
#[derive(Clone, PartialEq)]
struct Seen {
    camera: Value,
    /// #1487: the page region a flat view shows, `[x, y, w, h]` in u; `None` in 3D.
    region: Option<[f64; 4]>,
    time: Option<i64>,
    compare: Option<u64>,
    hidden: Vec<String>,
}

/// A panel's scope and what it drew after each input, by the time it arrived.
pub struct PanelScope {
    doc: String,
    rev: u64,
    pub(crate) scope: Scope,
    seen: Vec<(i64, Seen)>,
    /// #501: the panel's film viewer, made when a film it shows first takes a key or is read.
    pub(crate) viewer: Option<crate::film_viewer::FilmViewer>,
    /// #504: when the pointer last went down, the time a click's pick is stamped at.
    pressed: i64,
    /// #539: its pick controls' focus, hover and announcements, and the record of the play.
    pub(crate) picks: crate::picks::Viewer,
    /// #540: its point controls' press, hover and the planted replays' pointers.
    pub(crate) points: crate::points::Viewer,
    /// #548: the world its logic previews run on.
    pub(crate) preview: Option<crate::preview::Previewer>,
    /// #542: its text fields and the scroll gesture under way.
    pub(crate) fields: crate::fields::Viewer,
    /// #549: its Join prompt and the connections its match opened.
    pub(crate) join: crate::net::Join,
    /// #1498: the text its document draws, shaped as drawn, for its text selection: by the document, the revision
    /// and the plays it was shaped from.
    pub(crate) texts: Option<ShapedTexts>,
    /// #1217: its measure tool, session state.
    pub(crate) measure: measure::Viewer,
    pub(crate) actions: actions::Viewer,
    pub(crate) camera: camera::Viewer,
    pub(crate) timings: serde_json::Map<String, Value>,
    pub(crate) lens: deep_canvas_scene3d::reading::Viewer,
    pub(crate) devices: device::Viewer,
    pub(crate) ui: ui::Viewer,
}

type ShapedTexts = ((String, u64, [Value; 3]), Vec<TextBox>);

/// #1498: a panel's text, as its scope reads it.
pub(crate) struct PanelTexts<'a>(pub(crate) &'a [TextBox]);

impl Texts for PanelTexts<'_> {
    fn at(&self, c: [f64; 2], within: Option<f64>) -> Option<(String, usize)> {
        select::at(self.0, c, within)
    }

    fn len(&self, item: &str) -> Option<usize> {
        self.0.iter().find(|t| t.item == item).map(TextBox::len)
    }
}

pub fn point(v: &Value) -> Option<[f64; 2]> {
    let a = v.as_array().filter(|a| a.len() == 2)?;
    Some([a[0].as_f64()?, a[1].as_f64()?])
}

/// One event of an `input` call (the #383 acceptance README: Event).
pub fn event(v: &Value) -> Option<Event> {
    let pos = || point(v.get("pos")?);
    let phase = || match v.get("phase")?.as_str()? {
        "begin" => Some(Phase::Begin),
        "change" => Some(Phase::Change),
        "end" => Some(Phase::End),
        _ => None,
    };
    let mods = || -> Option<Vec<&str>> { crate::listed(v.get("mods"), Value::as_str) };
    Some(match v.get("type")?.as_str()? {
        "down" => Event::Down {
            pos: pos()?,
            toggle: mods()?.contains(&"shift"),
            alt: mods()?.contains(&"alt"),
        },
        "up" => {
            mods()?;
            Event::Up(pos()?)
        }
        "move" => Event::Move(pos()?),
        "scroll" => Event::Scroll {
            phase: phase()?,
            pos: pos()?,
            delta: point(v.get("delta")?)?,
        },
        "pinch" => Event::Pinch {
            phase: phase()?,
            pos: pos()?,
            scale: v.get("scale")?.as_f64()?,
        },
        "key" => Event::Key {
            key: v.get("key")?.as_str()?.to_string(),
            cmd: mods()?.contains(&"cmd"),
            alt: mods()?.contains(&"alt"),
        },
        "text" => Event::Text(v.get("text")?.as_str()?.to_string()),
        // #542: a paste, and the input seam's test backend's input method.
        "paste" => Event::Paste(v.get("text")?.as_str()?.to_string()),
        "ime" => Event::Ime(v.get("marked")?.as_str()?.to_string()),
        "pad" => {
            let raw = actions::raw(v);
            (raw.pad.is_some() || raw.connected.is_some()).then_some(Event::Pad)?
        }
        "motion" => actions::raw(v).motion.map(|_| Event::Motion)?,
        "device" => actions::raw(v).device.map(|_| Event::Device)?,
        "behind" => Event::Behind,
        "control" => Event::Control {
            control: v.get("control")?.as_str()?.to_string(),
            value: v.get("value")?.clone(),
        },
        _ => return None,
    })
}

impl Hub<'_> {
    /// A document's revision `rev`, as it was.
    pub(crate) fn revision(&self, doc: &str, rev: u64) -> Option<Value> {
        match self.shared.get(doc) {
            Some(s) => {
                let k = s.revs.iter().position(|r| r.rev == rev)?;
                Some(s.at(k).0.into_owned())
            }
            None => {
                let rows = self.revisions.get(doc)?;
                let row = rows.iter().find(|r| r.rev == rev)?;
                Some(crate::hub::whole_of(rows, row)?.into_owned())
            }
        }
    }

    pub(crate) fn revision_held(&self, doc: &str, rev: u64) -> Option<Arc<Value>> {
        let Some(rows) = self
            .revisions
            .get(doc)
            .filter(|_| !self.shared.contains_key(doc))
        else {
            return self.revision(doc, rev).map(Arc::new);
        };
        let row = rows.iter().find(|r| r.rev == rev)?;
        match row.back {
            None => Some(row.doc.clone()),
            Some(_) => Some(crate::hub::whole_of(rows, row)?.into_owned().into()),
        }
    }

    /// The revision of a document current at `t`.
    pub(crate) fn rev_at(&self, doc: &str, t: i64) -> Option<u64> {
        self.currents(doc)
            .into_iter()
            .filter(|(at, _)| *at <= t)
            .map(|(_, r)| r)
            .max()
    }

    /// The revision a panel shows now: live, or as of the time its view is scrubbed to; and the
    /// one it compares against.
    pub(crate) fn panel_document(&self, panel: &str) -> Option<(Value, Option<Value>)> {
        self.shown_document(&self.panel_doc(panel)?)
    }

    /// Where a panel draws, and its display's size: a view popped out fills its own window, in that window's px (#400).
    fn place_of(&self, panel: &str) -> Option<([f64; 4], [f64; 2])> {
        self.placed(panel).or_else(|| {
            let rect = self.slot(panel)?;
            let display = (self.scenario.display)
                .or(self.main_display_size())
                .or(self.scenario.window);
            Some((
                rect,
                display.unwrap_or([rect[0] + rect[2], rect[1] + rect[3]]),
            ))
        })
    }

    /// The panel's scope, made on first use from the revision it shows.
    pub(crate) fn panel_scope(&mut self, panel: &str) -> Result<&mut PanelScope, Value> {
        let doc = self.panel_doc(panel);
        if let Some(doc) = &doc {
            self.bring_forward(panel, doc);
            self.scope_revised(doc)?;
        }
        if !self.scopes.contains_key(panel) {
            let (rect, display) = self
                .place_of(panel)
                .ok_or_else(|| refused("unknown_panel"))?;
            let shown = doc.and_then(|id| {
                let (_, rev) = self.shown_rev(&id)?;
                Some((self.shown_document(&id)?.0, id, rev))
            });
            let (doc, id, rev) = shown.ok_or_else(|| refused("not_presented"))?;
            let p = self.scenario.planted;
            let planted = scope::Planted {
                line_scroll_pans: p == Some(Planted::LineScrollPans),
                commit_every_move: p == Some(Planted::CommitEveryMove),
                pick_mid_gesture: p == Some(Planted::PickMidGesture),
                full_screen_only_3d: p == Some(Planted::FullScreenOnly3d),
                esc_to_root: p == Some(Planted::EscToRoot),
                pick_selects: p == Some(Planted::PickSelectsItem),
                rows_by_key: self.scenario.module_planted.as_deref()
                    == Some(crate::spatial::ROWS_STACKED_BY_KEY),
                ..scope::Planted::default()
            };
            let flat_page = !self.draws_3d(&doc);
            let scope = Scope::new(&doc, rect, display, planted).and_then(|mut scope| {
                scope.revised(&doc, flat_page)?;
                Ok(scope)
            });
            let mut scope = scope.map_err(|r| json!({"code": r.code, "path": r.path}))?;
            scope.reduced_motion(self.scenario.keys.reduced_motion);
            self.scopes.insert(
                panel.to_string(),
                PanelScope {
                    doc: id.clone(),
                    rev,
                    scope,
                    seen: Vec::new(),
                    viewer: None,
                    pressed: 0,
                    picks: Default::default(),
                    points: Default::default(),
                    preview: None,
                    fields: Default::default(),
                    join: Default::default(),
                    texts: None,
                    measure: Default::default(),
                    actions: Default::default(),
                    camera: Default::default(),
                    timings: Default::default(),
                    lens: Default::default(),
                    devices: Default::default(),
                    ui: Default::default(),
                },
            );
            self.scope_seen(&id, 0);
        }
        Ok(self.scopes.get_mut(panel).expect("inserted above"))
    }

    /// The main window's display's size, with `displays` (#400).
    fn main_display_size(&self) -> Option<[f64; 2]> {
        let w = self.placement.main_window()?;
        let d = self.placement.display(&w.display)?;
        Some([d.bounds[2], d.bounds[3]])
    }

    /// A popped-out panel's rect in its own window's px, and that window's display size.
    pub(crate) fn placed(&self, panel: &str) -> Option<([f64; 4], [f64; 2])> {
        let w = self.placement.window_of(panel)?;
        if w.view.as_deref() != Some(panel) {
            return None;
        }
        let d = self.placement.display(&w.display)?;
        Some(([0.0, 0.0, w.rect[2], w.rect[3]], [d.bounds[2], d.bounds[3]]))
    }

    /// Where a panel sits in the main window: where it was last placed, else its slot (#401).
    pub(crate) fn slot(&self, panel: &str) -> Option<[f64; 4]> {
        self.ring
            .rect_of(panel)
            .or_else(|| Some(self.scenario.panels.get(panel)?.rect))
    }

    /// A piece placed anew: its scope hit-tests and draws at its new rect (#401).
    pub(crate) fn lay_out(&mut self, panel: &str) {
        if self.placed(panel).is_some() {
            return;
        }
        let display = self.main_display_size().or(self.scenario.display);
        if let (Some(rect), Some(display), Some(s)) =
            (self.slot(panel), display, self.scopes.get_mut(panel))
        {
            s.scope.placed(rect, display);
        }
    }

    /// `move_window`: your drag of a window, as the window server reports it (#400). A popped
    /// view's scope follows its window's display.
    pub fn move_window(&mut self, window: &str, rect: [f64; 4], agent: bool) -> Value {
        let moved = match self.placement.move_window(self.now, window, rect, agent) {
            Ok(w) => w,
            Err(e) => return e,
        };
        let reply = json!({"window": moved.to_json()});
        // The scopes the move carried to another display: the popped view's, or every unpopped
        // panel's when the main window moved.
        let panels: Vec<String> = match &moved.view {
            Some(p) => vec![p.clone()],
            None => self
                .scenario
                .panels
                .keys()
                .filter(|p| self.placed(p).is_none())
                .cloned()
                .collect(),
        };
        let main = self.main_display_size();
        for panel in panels {
            let at = self
                .placed(&panel)
                .or_else(|| Some((self.slot(&panel)?, main?)));
            if let (Some((rect, display)), Some(s)) = (at, self.scopes.get_mut(&panel)) {
                s.scope.placed(rect, display);
            }
        }
        reply
    }

    /// `pop_out`: your pop-out of a panel's view into a window of its own on a display (#400).
    /// Its scope moves with it.
    pub fn pop_out(
        &mut self,
        panel: &str,
        display: &str,
        serial: Option<u64>,
        full_screen: bool,
        agent: bool,
    ) -> Value {
        // An agent never holds a serial.
        if agent {
            return refused("agent_cannot_pop_out");
        }
        let Some(spec) = self.scenario.panels.get(panel) else {
            return refused("unknown_panel");
        };
        let rect = self.slot(panel).unwrap_or(spec.rect);
        let size = [rect[2], rect[3]];
        let reply = self
            .placement
            .pop_out(self.now, panel, display, serial, full_screen, size);
        if let (true, Some(d)) = (
            full_screen,
            reply.pointer("/window/display").and_then(Value::as_str),
        ) {
            let d = d.to_string();
            self.start_present(panel, &d);
        }
        if let (Some((rect, display)), Some(s)) = (self.placed(panel), self.scopes.get_mut(panel)) {
            s.scope.placed(rect, display);
        }
        reply
    }

    pub(crate) fn timed(&mut self, panel: &str, work: &str, started: std::time::Instant) {
        if let Some(scope) = self.scopes.get_mut(panel) {
            let took = started.elapsed().as_nanos().max(1) as u64;
            scope.timings.insert(work.to_string(), json!(took));
        }
    }

    pub fn input(&mut self, panel: &str, event: &Event, g: &crate::points::Gesture) -> Value {
        let mut reply = self.input_taken(panel, event, g);
        self.written_back(&mut reply);
        let took = self
            .scopes
            .get_mut(panel)
            .map(|scope| std::mem::take(&mut scope.timings));
        if let Some(took) = took.filter(|_| g.timings && reply.is_object()) {
            reply["timings"] = Value::Object(took);
        }
        reply
    }

    fn routed(
        &mut self,
        panel: &str,
        event: &Event,
        g: &crate::points::Gesture,
    ) -> (u64, Option<Option<String>>) {
        let (serial, reached) = self.route(panel, event);
        let to = match event {
            Event::Key { .. } => reached.clone().flatten(),
            _ => Some(panel.to_string()),
        };
        self.let_go_elsewhere(to.as_deref(), g, serial);
        if let Some(to) = &to {
            self.back_in(to, g, serial);
        }
        (serial, reached)
    }

    fn pressed_value(&self, id: &str, c: &str, spec: &Value) -> Value {
        if spec.get("kind").and_then(Value::as_str) != Some("toggle") {
            return json!(1);
        }
        // The value it holds: a view-class one in the session's view state, a document-class one
        // as its input track's latest entry left it.
        let tracked = self.tracks.get(id).and_then(|t| {
            t.entries()
                .iter()
                .rev()
                .find(|e| e.control == c)
                .map(|e| e.value.clone())
        });
        let held = match class_of(spec) {
            "view" => self
                .session_state
                .get(id)
                .and_then(|s| s["view"].get(c))
                .cloned(),
            _ => tracked,
        }
        .or_else(|| spec.get("default").cloned())
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
        json!(!held)
    }

    /// `input`: one hardware input to a panel's canvas.
    fn input_taken(&mut self, panel: &str, event: &Event, g: &crate::points::Gesture) -> Value {
        // #498: a panel that shows no canvas document still takes your input, so a press there
        // is a gesture (Play on its transport).
        if self.panel_document(panel).is_none() && self.slot(panel).is_some() {
            let (serial, _) = self.routed(panel, event, g);
            return json!({"serial": serial});
        }
        if let Err(e) = self.panel_scope(panel) {
            return e;
        }
        let Some((doc, _)) = self.panel_document(panel) else {
            return refused("not_presented");
        };
        let doc = self.with_derived_controls(panel, doc);
        let flat = self.scopes.get(panel).is_some_and(|s| s.scope.pose().flat);
        if let Some(id) = self.panel_doc(panel).filter(|_| flat) {
            if let Err(e) = self.shot_camera(panel, &id, g.frame) {
                return e;
            }
        }
        if matches!(event, Event::Pad) && g.synthetic {
            return json!({"serial": null, "appended": []});
        }
        if let Some(reply) = self.camera_synthetic(g) {
            return reply;
        }
        // The router's serial, your latest input for the card's display, and the gesture a
        // pop-out needs (#400, #401). A key goes to the panel that holds keyboard focus.
        let (serial, reached) = self.routed(panel, event, g);
        if let Some(reply) = self.camera_press(panel, event, g, serial) {
            return reply;
        }
        if let Some(reply) = self.follow_control(panel, &doc, event, serial) {
            return reply;
        }
        // #542: any key press of yours ends a scroll's momentum tail, wherever the key goes.
        if matches!(event, Event::Key { .. }) {
            self.key_ends_tails();
        }
        if let Some(reply) = self.look_input(panel, event, g, serial) {
            return reply;
        }
        if let Some(reply) = self.device_input(panel, event, g, serial) {
            return reply;
        }
        self.camera_pointed(panel, event);
        // #507: present mode takes its keys first, Esc included.
        if let Some(reply) = self.present_key(panel, event, serial) {
            return reply;
        }
        let now = self.now;
        if matches!(reached, Some(ref to) if to.as_deref() != Some(panel)) {
            return json!({"serial": serial, "reached": [reached.flatten().map_or("shell".to_string(), |p| format!("panel:{p}"))]});
        }
        if let Some(appended) = self.point_escaped(panel, event, g) {
            return self.taken(panel, serial, appended);
        }
        if let Some(reply) = self.walk_key(panel, &doc, g, serial) {
            return reply;
        }
        // #501: a film's viewer takes its keys before the scope does.
        if let Some(reply) = self.viewer_key(panel, event, serial) {
            return reply;
        }
        let late = self.scenario.planted == Some(Planted::DragShowsOnRelease)
            && matches!(event, Event::Move(_));
        // #1217: the measure tool takes its setting and, while it is on, its clicks and keys.
        match self.measure_input(panel, &doc, event, g, serial) {
            Ok(Some(reply)) => return reply,
            Ok(None) => {}
            Err(e) => return e,
        }
        if let Some(reply) = self.lens_input(panel, &doc, event, g, serial) {
            return reply;
        }
        // #504: a value for one of the document's own controls goes to its input track or its
        // session state (Control), never to the scope's view.
        let doc_id = self.panel_doc(panel);
        if let (Event::Control { control, value }, Some(id)) = (event, doc_id.as_deref()) {
            if scope::resets(&doc["controls"][control.as_str()]) {
                return self.reset_view(panel, serial);
            }
            if doc
                .get("controls")
                .and_then(|c| c.get(control.as_str()))
                .is_some()
            {
                if let Some(s) = self.scopes.get_mut(panel) {
                    s.scope.nav_input(&doc, now);
                }
                let at = self.page_time(id, now);
                return match self.enter(id, control, value.clone(), at, serial) {
                    Ok(entry) => json!({"serial": serial, "state": self.state(panel), "picks": 0,
                        "commits": [{"gesture": serial}], "appended": entry.into_iter().collect::<Vec<_>>()}),
                    Err(e) => e,
                };
            }
        }
        if let Some(reply) = self.ui_input(panel, &doc, event, g, serial) {
            return reply;
        }
        let doc = self.ui_unhit(panel, doc);
        // #542: the focused text field takes the keys, and a scroll control the wheel over its
        // area; a press off the field commits it before the scope takes the press.
        let mut fielded = match self.field_input(panel, &doc, event, g, serial) {
            Ok((true, appended)) => {
                return self.taken(panel, serial, appended);
            }
            Ok((false, appended)) => appended,
            Err(e) => return e,
        };
        if let Some(reply) = self.action_input(panel, event, g, serial) {
            return reply;
        }
        if matches!(event, Event::Down { .. }) {
            match self.press_leaves_fields(panel, serial) {
                Ok(c) => fielded.extend(c),
                Err(e) => return e,
            }
        }
        // #506: Enter on a focused toggle or press control presses it, as its own UI would: a
        // toggle turns over from the value it holds, a press gives 1. A pick control on rows
        // (#539) is a press too, but its Enter picks its focused row, below.
        if let (
            Event::Key {
                key, cmd: false, ..
            },
            Some(id),
        ) = (event, doc_id.as_deref())
        {
            let focused = self
                .scopes
                .get(panel)
                .and_then(|s| s.scope.focus.clone())
                .filter(|(_, option)| option.is_none())
                .map(|(c, _)| c)
                .filter(|c| !crate::picks::pickers(&doc).iter().any(|p| p.id == *c));
            let control = focused
                .as_deref()
                .and_then(|c| Some((c, doc.get("controls")?.get(c)?)));
            let kind = control
                .and_then(|(_, c)| c.get("kind"))
                .and_then(Value::as_str);
            if let (true, Some((c, spec)), Some("toggle" | "press")) =
                (matches!(key.as_str(), "Enter" | "Return"), control, kind)
            {
                if scope::resets(spec) {
                    return self.reset_view(panel, serial);
                }
                let value = self.pressed_value(id, c, spec);
                let at = self.page_time(id, now);
                return match self.enter(id, c, value, at, serial) {
                    Ok(entry) => json!({"serial": serial, "state": self.state(panel), "picks": 0,
                        "commits": [{"gesture": serial}], "appended": entry.into_iter().collect::<Vec<_>>()}),
                    Err(e) => e,
                };
            }
        }
        if let Some(reply) = self.reset_key(panel, event, g.action.up, serial) {
            return reply;
        }
        if let Some(reply) = (self.goto_key(panel, event, serial)).filter(|_| !g.action.up) {
            return reply;
        }
        // #1164: a key a press control binds in its `keys` presses it with the value bound, as
        // the input module's key rule does, and a logic item reading it bakes again on the
        // track; every press control that binds it, in key order,
        // stamped at the playhead where the transport is paused there (Input track: a new entry
        // where later entries exist forks the track).
        if let (
            Event::Key {
                key,
                cmd: false,
                alt: false,
            },
            Some(id),
        ) = (event, doc_id.as_deref())
        {
            let at = self
                .scopes
                .get(panel)
                .and_then(|s| s.scope.playhead())
                .unwrap_or_else(|| self.page_time(id, now));
            let bound: Vec<(String, Value)> = entries_in(doc.get("controls"))
                .filter(|(_, c)| match c.get("kind").and_then(Value::as_str) {
                    Some("press") => true,
                    Some("choice") => !g.action.up,
                    _ => false,
                })
                .filter_map(|(c, spec)| {
                    Some((c.clone(), spec.get("keys")?.get(key.as_str())?.clone()))
                })
                .collect();
            if !bound.is_empty() {
                let mut appended = Vec::new();
                for (c, value) in bound {
                    match self.pick(id, &c, value, at, serial) {
                        Ok(entry) => appended.extend(entry),
                        Err(e) => return e,
                    }
                }
                return json!({"serial": serial, "state": self.state(panel), "picks": 0,
                    "commits": [{"gesture": serial}], "appended": appended});
            }
        }
        // #540: a press of a point control's button, and the drag and release it starts, are the
        // control's entries and never the scope's pan or turn.
        match self.point_pointer(panel, &doc, event, g, serial) {
            Ok(Some(appended)) => {
                return self.taken(panel, serial, appended);
            }
            Ok(None) => {}
            Err(e) => return e,
        }
        // #539: a pointer event on a pick control's rows picks or hovers before the scope takes
        // it, whose press then meets none of the rows a pick control names.
        let mut appended = match self.pick_pointer(panel, &doc, event, g.frame, serial) {
            Ok(a) => a,
            Err(e) => return e,
        };
        fielded.append(&mut appended);
        let mut appended = fielded;
        let picked: Vec<String> = crate::picks::pickers(&doc)
            .into_iter()
            .flat_map(|p| p.sets)
            .collect();
        // #535: a press meets the mark set rows the panel's document draws now, each a target
        // `<set>#<key>` with its box, stacked over its set.
        let mut doc = doc;
        let aims = !flat && matches!(event, Event::Down { .. } | Event::Key { .. });
        if let Some(id) = doc_id.as_deref().filter(|_| aims) {
            if let Err(e) = self.shot_camera(panel, id, g.frame) {
                return e;
            }
        }
        if matches!(event, Event::Down { .. }) {
            let drawn = self
                .panel_doc(panel)
                .and_then(|d| self.sessions.get(&d)?.document_held());
            let t = self
                .scopes
                .get(panel)
                .and_then(|s| s.scope.time())
                .or(g.frame)
                .unwrap_or(self.now);
            let quads =
                self.scenario.module_planted.as_deref() == Some(crate::spatial::HIT_READS_QUADS);
            if let Some(id) = doc_id.as_deref() {
                self.placed_where_drawn((panel, id), t, g.frame, &mut doc);
            }
            let placed = self.scenario.module_planted.as_deref()
                != Some(crate::spatial::ROWS_WITHOUT_DRAW_PLACE);
            let at = self.scopes.get(panel).and_then(|s| {
                let Event::Down { pos, .. } = event else {
                    return None;
                };
                s.scope.page_point(*pos)
            });
            let rows = (drawn.zip(at))
                .map(|(d, at)| self.rows_at(&d, t, Some(at)))
                .unwrap_or_default();
            for (place, (row, b, hull)) in rows {
                let set = row.split('#').next().unwrap_or_default();
                if picked.iter().any(|s| s == set) {
                    continue;
                }
                let order = &doc["items"][set]["order"];
                let hull = hull.as_ref().filter(|_| !quads);
                let place = placed.then_some(place);
                let target = crate::spatial::target(&row, order, place, b, hull);
                if let Some(items) = doc["items"].as_object_mut() {
                    items.insert(row, target);
                }
            }
        }
        self.shape_texts(panel, event);
        let done = match self.scopes.get_mut(panel) {
            Some(s) => {
                if matches!(event, Event::Down { .. }) {
                    s.pressed = now;
                    s.scope.secondary(g.button.as_deref() == Some("secondary"));
                }
                let texts = s.texts.as_ref().map(|(_, t)| PanelTexts(t));
                s.scope.input_with(
                    &doc,
                    now,
                    serial,
                    event,
                    texts.as_ref().map(|t| t as &dyn Texts),
                )
            }
            None => return refused("unknown_panel"),
        };
        self.marquee_selects(panel, &doc, now);
        // #1498: ⌘C writes the text selection, as your gesture's clipboard write.
        if let Some(text) = done.copy.then(|| self.selection_quote(panel)).flatten() {
            self.ring.clipboard = Some(json!({"text": text, "panel": panel}));
        }
        // #539: a key moves or picks on a pick control's rows once the scope has moved its stop.
        match event {
            Event::Key {
                key, cmd: false, ..
            } => match self.pick_key(panel, key, serial) {
                Ok(a) => appended.extend(a),
                Err(e) => return e,
            },
            _ => self.settle_focus(panel),
        }
        self.lens_entered(panel, &doc, event, g);
        // #504: a click on a target, or Enter on a focused one, picks its option or stage: one
        // entry for a document-class control, stamped when the click pressed, and never a
        // selection.
        if let (Some(pick), Some(id)) = (done.pick.as_ref(), doc_id.as_deref()) {
            let at = if matches!(event, Event::Up(_)) {
                self.scopes[panel].pressed
            } else {
                now
            };
            let spec = doc.get("controls").and_then(|c| c.get(&pick.control));
            let value = match spec.and_then(|c| c.get("kind")).and_then(Value::as_str) {
                Some("toggle" | "press") => self.pressed_value(id, &pick.control, spec.unwrap()),
                _ => json!(pick.option),
            };
            match self.enter(id, &pick.control, value, self.page_time(id, at), serial) {
                Ok(entry) => appended.extend(entry),
                Err(e) => return e,
            }
        }
        if !late {
            self.camera_seen(panel, now);
        }
        json!({
            "serial": serial,
            "state": self.state(panel),
            "picks": done.picks,
            "commits": done.commits.iter().map(|g| json!({"gesture": g})).collect::<Vec<_>>(),
            // #504: the entries this input appended to the document's input track.
            "appended": appended,
        })
    }

    /// #1498: the text the panel's document draws, shaped as its picture has it when you press.
    fn shape_texts(&mut self, panel: &str, event: &Event) {
        let (Some(doc), Some((shown, _))) = (self.panel_doc(panel), self.panel_document(panel))
        else {
            return;
        };
        let scrubbed = self.scopes.get(panel).and_then(|s| s.scope.time());
        let rev = self.rev_at(&doc, scrubbed.unwrap_or(self.now)).unwrap_or(0);
        let pressed = matches!(event, Event::Down { .. } | Event::Up { .. });
        let kept = self.scopes.get(panel).and_then(|s| s.texts.as_ref());
        let holds = |((of, at, plays), _): &ShapedTexts| {
            *of == doc && *at == rev && !(pressed && *plays != self.plays(&doc))
        };
        if kept.is_some_and(holds) {
            return;
        }
        let plays = self.plays(&doc);
        let texts = match self.draws_3d(&shown) {
            true => Vec::new(),
            false => {
                let look = self.drawn_in(&shown);
                let (shown, t) = self.still(&doc, (rev, &shown), None, scrubbed.map(|_| 0));
                let drawn = self.flat_drawn(shown, &look, t, Default::default());
                drawn.map_or_else(
                    |_| Vec::new(),
                    |d| select::texts(&d.frame, &mut deep_text::Shaper::new()),
                )
            }
        };
        if let Some(s) = self.scopes.get_mut(panel) {
            s.texts = Some(((doc, rev, plays), texts));
        }
    }

    /// #1498: the text of the panel's live text selection, in logical order and items in reading order.
    pub(crate) fn selection_quote(&self, panel: &str) -> Option<String> {
        let s = self.scopes.get(panel)?;
        let range = s.scope.text_selection()?;
        let (_, texts) = s.texts.as_ref()?;
        let (a, f) = (&range.anchor, &range.focus);
        Some(select::copy(
            texts,
            (&a.0, a.1),
            (&f.0, f.1),
            select::Planted::default(),
        ))
    }

    fn taken(&self, panel: &str, serial: u64, appended: Vec<Value>) -> Value {
        json!({"serial": serial, "state": self.state(panel), "picks": 0, "commits": [], "appended": appended})
    }

    /// The panel's scope over the revisions it shows and compares against.
    pub(crate) fn state(&self, panel: &str) -> Value {
        match (self.scopes.get(panel), self.panel_document(panel)) {
            (Some(s), Some((doc, before))) => {
                let mut state = s
                    .scope
                    .to_json(&doc, before.as_ref(), &self.scenario.verdicts);
                // #539: a pick control's stop reports the row its roving focus holds.
                if let Some(row) = s.picks.focused() {
                    state["focus"] = json!(row);
                }
                s.measure
                    .shown_in(&doc, self.scenario.module_planted.as_deref(), &mut state);
                lens::shown_in(&s.lens, &mut state);
                self.ui_state(panel, &doc, &mut state);
                self.pad_state(panel, &doc, &mut state);
                state
            }
            _ => Value::Null,
        }
    }

    /// `view`: the panel's view drawn by render-back, as a PNG in the evidence store: the
    /// revision it shows with what it hides invisible and its lens's colors, never saved.
    pub fn view(&mut self, panel: &str) -> Value {
        let scope = self.scopes.get(panel).map(|s| &s.scope);
        let held = scope.and_then(|scope| scope.time().or(scope.playhead()));
        self.view_at(panel, 0, held.unwrap_or(i64::MAX))
    }

    pub(crate) fn view_at(&mut self, panel: &str, t: i64, picked: i64) -> Value {
        if let Err(e) = self.panel_scope(panel) {
            return e;
        }
        self.ui_sync(panel);
        let (Some(s), Some((doc, before))) = (self.scopes.get(panel), self.panel_document(panel))
        else {
            return refused("not_presented");
        };
        let live = s.scope.time().is_none();
        // #504: the revision played, so a view-class pick shows; never saved.
        let id = self.panel_doc(panel);
        let held = live && id.as_ref().is_some_and(|id| self.forms.contains_key(id));
        let mut played = match &id {
            // #539: the current revision as its session draws it, its logic baked, unless the
            // view is scrubbed back to an older one.
            Some(id) if held => {
                let shown = self.shown_at(id, &self.forms[id], picked);
                self.arranged(id, &shown).into_owned()
            }
            Some(id) => self.shown_at(id, &doc, picked).into_owned(),
            None => doc,
        };
        if let Some(id) = &id {
            self.preview_box_into(id, &mut played);
        }
        // #539: the live view draws the viewer state of its pick controls, hover and focus.
        self.viewer_into(panel, &mut played);
        self.ui_into(panel, &mut played);
        let lens = self.lens_into(panel, &mut played, 0);
        // #548: and its logic items' previews of that state.
        if let Some(id) = id.as_ref().filter(|_| live) {
            self.preview_into(id, panel, 0, &mut played);
        }
        let Some(s) = self.scopes.get(panel) else {
            return refused("not_presented");
        };
        let [_, _, wide, high] = s.scope.rect();
        let mut viewed = s.scope.view_document(&played, before.as_ref());
        let hidden = s.scope.hidden(&played);
        if self.scenario.module_planted.as_deref() == Some(VIEW_SKIPS_INSTANCES) {
            if let Some(items) = viewed.get_mut("items").and_then(Value::as_object_mut) {
                items.retain(|_, item| item["kind"] != "instance@1");
            }
        }
        // #506: a 3D panel draws its frame, its 2D items and its overlays on top, its materials
        // and lights read as the 3D frame reads them.
        let three = deep_canvas_scene3d::scene::has_3d(&viewed);
        let mut viewed = match id.as_ref().filter(|_| !held) {
            Some(id) if three => self.with_own_outputs(id, &viewed),
            Some(id) => self.own_form(id, &viewed),
            None => viewed,
        };
        let hidden: Vec<&str> = hidden.iter().map(String::as_str).collect();
        hold_visible(&mut viewed, &hidden, false);
        if three {
            if let Some(pose) = self.turned_pose(panel, &viewed, 0) {
                deep_canvas_scene3d::follow::posed(&mut viewed, &pose);
            }
            match self.view3d(&viewed, 0) {
                Ok(Some((mut rgba, size))) => {
                    self.axes_onto(panel, &mut rgba, size);
                    let png = crate::snapshot::png(rgba, size);
                    let mut reply = crate::evidence::put(&self.scenario.evidence, &png)
                        .map(|sha| json!({"snapshot": {"sha256": sha, "w": size[0], "h": size[1]}}))
                        .unwrap_or_else(|_| refused("not_written"));
                    if let (Some(lens), true) = (lens, reply.get("snapshot").is_some()) {
                        reply["lens"] = lens;
                    }
                    return reply;
                }
                Ok(None) => {}
                Err(e) => return e,
            }
        }
        let seen = id.as_deref().map(|id| (id, [wide, high]));
        match self.snapshot(Arc::new(viewed), t, None, seen) {
            Ok(snap) => json!({"snapshot": snap}),
            Err(e) => e,
        }
    }

    /// A document drawn by render-back at `t`, at `size` or its own, as a PNG in the evidence
    /// store: `{sha256, w, h}`; `seen` names whose panel it is seen in, and how large that is.
    pub(crate) fn snapshot(
        &mut self,
        doc: Arc<Value>,
        t: i64,
        size: Option<[u16; 2]>,
        seen: Option<(&str, [f64; 2])>,
    ) -> Result<Value, Value> {
        let videos = self.videos_at(&doc, t, true).1;
        let own = self.own_look(&doc, BACK_IN_HELD);
        let look = own.as_ref().map_or(&self.look, |(look, _)| look);
        let ground = look.ground_of(&doc);
        let drawn = (self.flat_drawn(Arc::clone(&doc), look, t, videos)).and_then(|mut drawn| {
            if let Some((id, room)) = seen {
                self.seen_in_panel(id, (&doc, t), room, &mut drawn)?;
            }
            Ok(drawn)
        });
        let drawn = drawn.map_err(|u| json!({"code": u.code, "path": u.path}))?;
        let size = size.unwrap_or_else(|| {
            let sides = drawn.frame.size;
            let k = (8192.0 / sides[0].max(sides[1])).min(1.0);
            crate::snapshot::px(sides.map(|side| side * k))
        });
        let png = crate::snapshot::png(self.renderer.raster(&drawn, size, Some(ground)), size);
        crate::evidence::put(&self.scenario.evidence, &png)
            .map(|sha| json!({"sha256": sha, "w": size[0], "h": size[1]}))
            .map_err(|_| refused("not_written"))
    }

    /// `scope`: a panel's scope, with no input.
    pub fn scope_reply(&mut self, panel: &str, doc: Option<&str>) -> Value {
        self.turn_to(panel, doc);
        match self.panel_scope(panel) {
            Ok(_) => {
                self.settle_focus(panel);
                self.ui_sync(panel);
                if let Some(doc) = self.panel_doc(panel) {
                    if let Err(e) = self.shot_camera(panel, &doc, None) {
                        return e;
                    }
                }
                let mut state = self.state(panel);
                // #549: the app's own Join prompt, null where the piece declares no relay.
                // #278: the app's own Start, for a piece whose match is a room's: null but for
                // the first player once enough copies have joined.
                let start = self.start_prompt(panel);
                if let Some(s) = state.as_object_mut() {
                    s.insert("join".into(), self.join_prompt(panel));
                    if let Some(start) = start {
                        s.insert("start".into(), start);
                    }
                }
                json!({"state": state})
            }
            Err(e) => e,
        }
    }

    /// Each revision of a panel's document and the time it became current, in order.
    pub(crate) fn currents(&self, doc: &str) -> Vec<(i64, u64)> {
        match self.shared.get(doc) {
            Some(s) => s
                .revs
                .iter()
                .filter_map(|r| match (&r.writer, r.current_at) {
                    (None, _) => Some((0, r.rev)),
                    (Some(_), at) => at.map(|at| (at, r.rev)),
                })
                .collect(),
            None => self.shown_at.get(doc).cloned().unwrap_or_default(),
        }
    }

    /// Revision `rev` of `doc`'s motion, compiled; `None` when it has none to read.
    fn motion_at(&self, doc: &str, rev: u64) -> Option<Program> {
        let compile = |d: &Value| d.as_object().and_then(|m| Program::compile(m).ok());
        match self.shared.get(doc) {
            Some(s) => {
                let k = s.revs.iter().position(|r| r.rev == rev)?;
                compile(&s.at(k).0)
            }
            None => compile(&self.revision(doc, rev)?),
        }
    }

    /// `presented`: every frame presented for a panel's document up to now. A frame presents at
    /// a vsync when what its latch sees, the revision, the camera and the view, differs from the
    /// last one, or when the last frame's `valid_until` has passed: its parts moved. A scrubbed view draws the revision current at its time; a comparing view names
    /// its before.
    pub fn presented(&mut self, panel: &str) -> Value {
        let Some(clock) = self.scenario.clock else {
            return refused("no_clock");
        };
        // With displays, the window's own display paces the panel (#400): its vsync grid, and
        // the window's frame sequence over every panel it holds.
        let paced = self
            .placement
            .pacing(panel)
            .map(|(w, d)| (w.id.clone(), d.uuid.clone(), d.grid()));
        let grid = match (&paced, clock.refresh_hz) {
            (Some((_, _, g)), _) => *g,
            (None, Some(hz)) => Grid {
                next_vsync: FLICKS / hz,
                period: FLICKS / hz,
            },
            (None, None) => return refused("no_display"),
        };
        // A window's caps leave it only some of its display's vsyncs; a hidden one, none.
        let (mut slots, unseen) = match &paced {
            Some((window, _, g)) => self.placement.slots(window, *g, clock.lead, self.now),
            None => (grid.vsyncs_through(self.now).collect(), Vec::new()),
        };
        // #1250: a piece plays live from its presentation, so its start shows: the clock's vsync
        // at the instant it was presented, when that lands on the grid before its next vsync.
        if paced.is_none() {
            let doc = self.panel_doc(panel);
            let piece = (doc.as_deref())
                .and_then(|d| self.current(d))
                .is_some_and(|r| crate::clip::step_of(&r.doc).is_some());
            let start =
                (doc.as_deref()).and_then(|d| self.currents(d).iter().map(|(at, _)| *at).min());
            if let (true, Some(at)) = (piece, start) {
                if at >= 0 && at < grid.next_vsync && at.rem_euclid(grid.period) == 0 {
                    slots.insert(0, at);
                }
            }
        }
        let mut frames = match self.panel_frames(panel, grid, &slots, clock.lead) {
            Ok(f) => f,
            Err(e) => return e,
        };
        if let Some((window, display, _)) = paced {
            // The window's other panels' frames count in its sequence; reading them makes their
            // scopes as a `scope` call would.
            let siblings: Vec<String> = self
                .scenario
                .panels
                .keys()
                .filter(|p| p.as_str() != panel)
                .filter(|p| self.placement.window_of(p).is_some_and(|w| w.id == window))
                .cloned()
                .collect();
            let mut vsyncs: Vec<i64> = frames.iter().filter_map(|f| f["vsync"].as_i64()).collect();
            for p in siblings {
                if let Ok(f) = self.panel_frames(&p, grid, &slots, clock.lead) {
                    vsyncs.extend(f.iter().filter_map(|f| f["vsync"].as_i64()));
                }
            }
            vsyncs.sort_unstable();
            vsyncs.dedup();
            for f in &mut frames {
                let seq = f["vsync"]
                    .as_i64()
                    .and_then(|v| vsyncs.binary_search(&v).ok())
                    .map_or(0, |i| i + 1);
                f["window"] = json!(window);
                f["display"] = json!(display);
                f["frame_seq"] = json!(seq);
            }
            let evaluations = self.evaluations(panel, &window, &frames, &unseen, clock.lead);
            self.mark_over(&mut frames);
            return json!({"frames": frames, "evaluations": evaluations});
        }
        json!({"frames": frames})
    }

    /// Every evaluation of the sessions drawn in `panel`, in order: one for each frame at its
    /// vsync, the predicted presentation time, and one at each vsync in `unseen` that presented
    /// nothing. An agent's session is drawn when a revision it wrote is current.
    fn evaluations(
        &self,
        panel: &str,
        window: &str,
        frames: &[Value],
        unseen: &[i64],
        lead: i64,
    ) -> Vec<Value> {
        let Some(doc) = self.panel_doc(panel) else {
            return Vec::new();
        };
        let currents = self.currents(&doc);
        let latest = |latch: i64| {
            currents
                .iter()
                .filter(|(at, _)| *at <= latch)
                .map(|(_, r)| *r)
                .max()
        };
        let mut at: Vec<(i64, u64)> = frames
            .iter()
            .filter_map(|f| Some((f["vsync"].as_i64()?, f["rev"].as_u64()?)))
            .chain(unseen.iter().filter_map(|v| Some((*v, latest(v - lead)?))))
            .collect();
        at.sort_unstable();
        let writer = |rev: u64| -> Option<&Writer> {
            match self.shared.get(&doc) {
                Some(s) => s.revs.iter().find(|r| r.rev == rev)?.writer.as_ref(),
                None => Some(
                    &self
                        .revisions
                        .get(&doc)?
                        .iter()
                        .find(|r| r.rev == rev)?
                        .writer,
                ),
            }
        };
        let mut out = Vec::new();
        for (vsync, rev) in at {
            // The agents' sessions whose revisions, current by then, the frame draws; an agent
            // writes as its session's thread.
            let sessions: BTreeSet<&str> = currents
                .iter()
                .filter(|(_, r)| *r <= rev)
                .filter_map(|(_, r)| writer(*r))
                .filter(|w| w.kind == WriterKind::Agent)
                .filter_map(|w| {
                    self.scenario
                        .sessions
                        .iter()
                        .find(|(_, s)| s.thread == w.id)
                })
                .map(|(id, _)| id.as_str())
                .collect();
            for session in sessions {
                out.push(json!({"at": vsync, "session": session, "window": window}));
            }
        }
        out
    }

    /// The frames a panel presented on `grid` up to now, at those of its vsyncs in `slots`
    /// (the ones its window's caps leave it), each latched `lead` before its vsync.
    fn panel_frames(
        &mut self,
        panel: &str,
        grid: Grid,
        slots: &[i64],
        lead: i64,
    ) -> Result<Vec<Value>, Value> {
        let doc = self
            .panel_doc(panel)
            .ok_or_else(|| refused("unknown_panel"))?;
        if !self.scenario.panels.contains_key(panel) {
            return Err(refused("unknown_panel"));
        }
        let currents = self.currents(&doc);
        // A document with no revision current yet, every one refused, has presented nothing
        // (#376: a refused figure never shows).
        if currents.is_empty() {
            return Ok(Vec::new());
        }
        let seen = self.panel_scope(panel)?.seen.clone();
        // The planted twin draws a revision current at a latch one frame later than it may.
        let late = if self.scenario.planted == Some(Planted::PatchShowsAFrameLate) {
            grid.period
        } else {
            0
        };
        let mut frames = Vec::new();
        let mut last: Option<(u64, &Seen)> = None;
        let mut until: Option<i64> = None;
        let mut motion: BTreeMap<u64, Option<(Program, Value)>> = BTreeMap::new();
        for &vsync in slots {
            let latch = vsync - lead;
            let Some((_, view)) = seen.iter().rev().find(|(at, _)| *at <= latch) else {
                continue;
            };
            let current = view.time.unwrap_or(latch);
            let shows = view.time.unwrap_or(vsync);
            let rev = currents
                .iter()
                .filter(|(at, _)| *at + late <= current)
                .map(|(_, r)| *r)
                .max();
            let Some(rev) = rev else {
                continue;
            };
            if last.is_some_and(|(r, v)| r == rev && v == view) && until.is_none_or(|u| shows < u) {
                continue;
            }
            last = Some((rev, view));
            until = motion
                .entry(rev)
                .or_insert_with(|| Some((self.motion_at(&doc, rev)?, self.revision(&doc, rev)?)))
                .as_ref()
                .and_then(|(p, d)| {
                    let mut state = p.state();
                    p.evaluate(shows, Validity::Full, &mut state);
                    // #1487: only items whose bounds meet the view count toward the next frame.
                    let (Some(rect), Some(d)) = (view.region, d.as_object()) else {
                        return state.valid_until;
                    };
                    let items = deep_canvas_motion::eval::items(d, p, &state);
                    let meets = |id: &str| items.get(id).is_none_or(|i| clock::meets(i, &rect));
                    p.valid_until_in_view(&state, Validity::Full, meets)
                });
            // #1250: a piece plays live from its presentation: each step of its logic arms the
            // next frame, as the motion it moves does.
            let step = (motion.get(&rev).and_then(Option::as_ref))
                .and_then(|(_, d)| crate::clip::step_of(d));
            if let Some(step) = step {
                let next = (shows.div_euclid(step) + 1) * step;
                until = Some(until.map_or(next, |u| u.min(next)));
            }
            // `t`: the document's time the frame shows (#1162: a readout reads its values there).
            let mut frame = json!({"vsync": vsync, "rev": rev, "t": shows, "camera": view.camera});
            if let Some(before) = view.compare {
                frame["before"] = json!(before);
            }
            if !view.hidden.is_empty() {
                frame["hidden"] = json!(view.hidden);
            }
            frames.push(frame);
        }
        Ok(frames)
    }
}
