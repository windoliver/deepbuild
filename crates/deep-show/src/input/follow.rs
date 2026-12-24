use std::borrow::Cow;

use deep_canvas::camera::three;
use deep_canvas::scope::follow::{Distance, Settings};
use deep_canvas::scope::Event;
use deep_canvas_marks::fields::ridden;
use deep_canvas_marks::scene::hidden;
use deep_canvas_motion::eval::{written_with, Validity};
use deep_canvas_motion::program::Program;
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

    pub(crate) fn shot_camera(&mut self, panel: &str, doc: &str, t: i64) -> Result<(), Value> {
        let Some(form) = self.forms.get(doc) else {
            return Ok(());
        };
        let posed = crate::film::posed(&self.played(doc, form), t);
        let params = posed.as_ref().and_then(|p| {
            let id = p["camera"].as_str()?;
            p.pointer(&format!("/items/{id}/params"))?.as_object()
        });
        match self.scopes.get_mut(panel) {
            Some(s) => s
                .scope
                .shot_camera(params)
                .map_err(|r| json!({"code": r.code, "path": r.path})),
            None => Ok(()),
        }
    }

    pub(crate) fn placed_where_drawn(&self, panel: &str, doc: &str, t: i64, into: &mut Value) {
        let Some(rev) = self.sessions.get(doc).and_then(|s| s.document().cloned()) else {
            return;
        };
        let shown = self.frame_3d(doc, Cow::Borrowed(&rev), t);
        let live = |s: &PanelScope| s.scope.time().is_none();
        let t = match has_3d(&shown) {
            true => t,
            false if self.scopes.get(panel).is_some_and(live) => self.still_time(doc, &shown),
            false => return,
        };
        let Some(map) = shown.as_object() else {
            return;
        };
        let Ok(program) = Program::compile(map) else {
            return;
        };
        let (mut state, flat) = (program.state(), !has_3d(&shown));
        match flat {
            true => program.evaluate(t, Validity::Full, &mut state),
            false => program.evaluate_local(t, Validity::Full, &mut state),
        }
        let mut items = written_with(map, &program, &state, |_| true);
        if flat {
            let _ = ridden(&mut items, |band| program.drift(band, &state, false));
        }
        let Some(held) = into.get_mut("items").and_then(Value::as_object_mut) else {
            return;
        };
        for (id, item) in &items {
            if hidden(&items, item) {
                held.remove(id);
                continue;
            }
            let (Some(pos), Some(held)) = (item.pointer("/at/pos"), held.get_mut(id)) else {
                continue;
            };
            let unplaced = held.get("at").is_none().then_some([0.0; 3]);
            let written = held.pointer("/at/pos").and_then(three).or(unplaced);
            if written != three(pos) {
                held["at"]["pos"] = pos.clone();
            }
        }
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
