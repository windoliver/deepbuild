use std::borrow::Cow;

use deep_canvas::camera::{three, Pose};
use deep_canvas::document::hidden;
use deep_canvas::document::variants::{reframes, shown_as};
use deep_canvas::schedule::Session as DocSession;
use deep_canvas::scope::follow::{Distance, Settings};
use deep_canvas::scope::{pick_targets, Event};
use deep_canvas_motion::eval::{written_with, Validity};
use deep_canvas_motion::program::Program;
use deep_canvas_motion::shots::{camera_at, moves_camera};
use deep_canvas_scene3d::follow::{meshes, nearest, sighted, step, Bounds};
use deep_canvas_scene3d::scene::has_3d;
use serde_json::{json, Map, Value};

use crate::hub::{Call, Hub};
use crate::input::PanelScope;
use crate::placement::Grid;
use crate::refused;
use crate::shared::FLICKS;

pub(crate) fn presented_call(name: &str, c: &Map<String, Value>) -> Option<Call> {
    let panel = c.get("panel")?.as_str()?.to_string();
    Some(match name {
        "camera_paths" => Call::CameraPaths(panel),
        _ => Call::Presented(panel),
    })
}

pub(super) fn moved_to(form: &Value, t: i64) -> Option<Map<String, Value>> {
    let map = form.as_object().filter(|_| moves_camera(form))?;
    camera_at(form, t, &Program::compile(map).ok()?)
}

pub(crate) fn left_in_view(held: &mut Map<String, Value>, items: &Map<String, Value>) {
    held.retain(|id, held| {
        let shown = items.get(id).map(|item| !hidden(items, item));
        if let (Some(true), Some(held)) = (shown, held.as_object_mut()) {
            held.remove("visible");
        }
        shown != Some(false)
    });
}

pub(crate) fn as_played(into: &mut Value, played: &Value, t: i64) {
    let shown = match shown_as(into, played, t) {
        Cow::Owned(shown) => Some(shown),
        Cow::Borrowed(_) => None,
    };
    if let Some(shown) = shown {
        *into = shown;
    }
}

impl Hub<'_> {
    pub(crate) fn presented_reply(&mut self, call: &Call) -> Value {
        match call {
            Call::CameraPaths(panel) => self.camera_paths(panel),
            Call::Presented(panel) => self.presented(panel),
            _ => Value::Null,
        }
    }

    fn mesh_bounds(&mut self, panel: &str, t: i64) -> Vec<Bounds> {
        let Some(doc) = self.panel_doc(panel) else {
            return Vec::new();
        };
        match self.scene_at(panel, &doc, t) {
            Ok(Some((scene, _))) => meshes(&scene),
            _ => Vec::new(),
        }
    }

    pub(crate) fn shot_camera(
        &mut self,
        panel: &str,
        doc: &str,
        frame: Option<i64>,
    ) -> Result<(), Value> {
        let rev = self.shown_rev(doc).map(|(_, rev)| rev);
        let held = rev.and_then(|rev| self.held_form(doc, rev).cloned());
        let form = held.or_else(|| self.revision_held(doc, rev?));
        let Some(form) = form.filter(|form| moves_camera(form) || reframes(form)) else {
            return Ok(());
        };
        let t = self.camera_time(panel, doc, &form, frame);
        let shown = match self.pictured_as_written(doc) {
            true => Cow::Borrowed(&*form),
            false => self.shown_at(doc, &form, t),
        };
        self.camera_of(panel, &shown, t)
    }

    pub(crate) fn camera_of(&mut self, panel: &str, shown: &Value, t: i64) -> Result<(), Value> {
        let params = moved_to(shown, t);
        let Some(scope) = self.scopes.get_mut(panel).map(|s| &mut s.scope) else {
            return Ok(());
        };
        let read = scope.shot_camera(shown, params.as_ref());
        read.map_err(|r| json!({"code": r.code, "path": r.path}))
    }

    fn camera_time(&self, panel: &str, doc: &str, form: &Value, frame: Option<i64>) -> i64 {
        let scope = self.scopes.get(panel).map(|s| &s.scope);
        let held = scope.and_then(|scope| scope.time().or(scope.playhead()));
        held.or(frame)
            .unwrap_or_else(|| match scope.is_some_and(|scope| scope.pose().flat) {
                true => self.still_time(doc, form),
                false => self.now,
            })
    }

    pub(super) fn turned_camera(&mut self, panel: &str, frame: Option<i64>) {
        let turned = self.scopes.get(panel).is_some_and(|s| s.scope.moved());
        if let Some(doc) = self.panel_doc(panel).filter(|_| turned) {
            let _ = self.shot_camera(panel, &doc, frame);
        }
    }

    pub(crate) fn turned_pose(&mut self, panel: &str, form: &Value, t: i64) -> Option<Pose> {
        let _ = self.camera_of(panel, form, t);
        let scope = self.scopes.get(panel).map(|s| &s.scope);
        scope.filter(|scope| scope.moved()).map(|s| s.pose())
    }

    pub(crate) fn placed_where_drawn(
        &self,
        (panel, doc): (&str, &str),
        t: i64,
        frame: Option<i64>,
        into: &mut Value,
    ) {
        let Some(rev) = (self.sessions.get(doc)).and_then(DocSession::document_held) else {
            return;
        };
        let scene = has_3d(&rev).then(|| self.frame_3d(doc, Cow::Borrowed(&rev), t));
        let Some(shown) = scene.filter(|shown| has_3d(shown)) else {
            let live = |s: &PanelScope| s.scope.time().is_none();
            if self.scopes.get(panel).is_some_and(live) {
                self.placed_where_pictured(doc, frame, into);
            }
            return;
        };
        as_played(into, &shown, t);
        let aimed = pick_targets(into, &[]);
        let Some(held) = into.get_mut("items").and_then(Value::as_object_mut) else {
            return;
        };
        let Some(map) = shown.as_object() else {
            return;
        };
        let Ok(program) = Program::compile(map) else {
            return;
        };
        let mut state = program.state();
        program.evaluate_local(t, Validity::Full, &mut state);
        let items = written_with(map, &program, &state, |_| true);
        left_in_view(held, &items);
        for (id, item) in &items {
            let (Some(pos), Some(held)) = (item.pointer("/at/pos"), held.get_mut(id)) else {
                continue;
            };
            let unplaced = held.get("at").is_none().then_some([0.0; 3]);
            let written = held.pointer("/at/pos").and_then(three).or(unplaced);
            if written != three(pos) {
                held["at"]["pos"] = pos.clone();
            }
        }
        self.placed_over_scene(shown, t, &aimed, held);
    }

    fn following(&self, panel: &str) -> bool {
        self.scopes
            .get(panel)
            .is_some_and(|s| s.scope.following().is_some())
    }

    fn follow_step(&mut self, panel: &str, at: i64, shows: i64) {
        let Some(doc) = self.panel_doc(panel) else {
            return;
        };
        let scene = self.scene_at(panel, &doc, shows).ok().flatten();
        if let Some(s) = self.scopes.get_mut(panel) {
            match scene {
                Some((scene, _)) => step(&mut s.scope, &scene, shows),
                None => s.scope.follow_seen(shows, None, &[]),
            }
            s.camera.followed = at;
        }
        self.camera_seen(panel, at);
    }

    pub(crate) fn display_grid(&self, panel: &str) -> Option<Grid> {
        if let Some((_, display)) = self.placement.pacing(panel) {
            return Some(display.grid());
        }
        let hz = self.scenario.clock?.refresh_hz?;
        Some(Grid {
            next_vsync: FLICKS / hz,
            period: FLICKS / hz,
        })
    }

    pub(super) fn latches(&self, panel: &str) -> Option<(Grid, i64)> {
        Some((self.display_grid(panel)?, self.scenario.clock?.lead))
    }

    pub(crate) fn follow_until(&mut self, panel: &str, at: i64) {
        let Some(from) = self
            .scopes
            .get(panel)
            .filter(|s| s.scope.following().is_some())
            .map(|s| s.camera.followed)
        else {
            return;
        };
        let Some((grid, lead)) = self.latches(panel) else {
            if at > from {
                self.follow_step(panel, at, at);
            }
            return;
        };
        let mut vsync = grid.vsync_from(from + lead + 1);
        while vsync - lead <= at && self.following(panel) {
            self.follow_step(panel, vsync - lead, vsync);
            vsync += grid.period;
        }
    }

    pub(crate) fn follow_control(
        &mut self,
        panel: &str,
        doc: &Value,
        event: &Event,
        serial: u64,
    ) -> Option<Value> {
        let Event::Control { control, value } = event else {
            return None;
        };
        let settings = Settings::of(doc.get("controls")?.get(control)?)?;
        let now = self.now;
        self.follow_until(panel, now);
        let wrong =
            || json!({"ok": false, "code": "not_an_option", "control": control, "value": value});
        if value.is_null() {
            self.scopes.get_mut(panel)?.scope.unfollow();
            self.camera_seen(panel, now);
        } else {
            let distance = match value.get("distance") {
                None => Some(settings.distance),
                Some(d) => d.as_str().and_then(Distance::parse),
            };
            let picked = self
                .scopes
                .get(panel)
                .and_then(|s| s.scope.selection().first());
            let entity = match value.get("entity") {
                None if !value.is_object() => picked.cloned(),
                given => given.and_then(Value::as_str).map(str::to_string),
            };
            let (Some(entity), Some(distance)) = (entity.as_deref(), distance) else {
                return Some(wrong());
            };
            let bounds = self.mesh_bounds(panel, now);
            let Some(seen) = sighted(&bounds, entity) else {
                return Some(wrong());
            };
            let cut = self.scenario.keys.reduced_motion;
            let s = self.scopes.get_mut(panel)?;
            if !s
                .scope
                .follow(entity, settings.at(distance), now, cut, seen)
            {
                return Some(refused("not_followable"));
            }
            self.follow_step(panel, now, now);
        }
        Some(self.taken(panel, serial, Vec::new()))
    }

    fn camera_paths(&mut self, panel: &str) -> Value {
        let presented = self.presented(panel);
        let Some(frames) = presented.get("frames").and_then(Value::as_array).cloned() else {
            return presented;
        };
        let mut paths = Vec::new();
        for f in &frames {
            let (Some(t), Some(p)) = (f["t"].as_i64(), three(&f["camera"]["position"])) else {
                continue;
            };
            let bounds = self.mesh_bounds(panel, t);
            if let Some((value, item)) = nearest(p, &bounds) {
                paths.push(json!({"vsync": f["vsync"], "t": t, "measure": "clearance", "item": item, "value": value}));
            }
        }
        json!({"paths": paths})
    }
}
