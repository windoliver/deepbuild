use deep_canvas::camera::Pose;
use deep_canvas::scope::follow::{Distance, Settings};
use deep_canvas::scope::Event;
use deep_canvas_motion::eval::{written_with, Validity};
use deep_canvas_motion::program::Program;
use deep_canvas_motion::shots::{camera_at, moves_camera};
use deep_canvas_scene3d::follow::{meshes, nearest, sighted, step, Bounds};
use deep_canvas_scene3d::scene::has_3d;
use serde_json::{json, Map, Value};

use crate::hub::{Call, Hub};
use crate::placement::Grid;
use crate::refused;
use crate::shared::FLICKS;

fn point(v: &Value) -> Option<[f64; 3]> {
    let list = v.as_array().filter(|list| list.len() == 3)?;
    Some([list[0].as_f64()?, list[1].as_f64()?, list[2].as_f64()?])
}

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
        if !moves_camera(form) {
            return Ok(());
        }
        self.camera_of(panel, &self.played(doc, form), t)
    }

    pub(crate) fn camera_of(&mut self, panel: &str, form: &Value, t: i64) -> Result<(), Value> {
        let moves = form.as_object().filter(|_| moves_camera(form));
        let program = moves.and_then(|map| Program::compile(map).ok());
        let params = program.and_then(|program| camera_at(form, t, &program));
        let Some(scope) = self.scopes.get_mut(panel).map(|s| &mut s.scope) else {
            return Ok(());
        };
        let shots = form.get("shots").and_then(Value::as_object);
        let read = match shots.is_some_and(|shots| !shots.is_empty()) {
            true => scope.shot_camera(params.as_ref()),
            false => scope.moving_camera(params.as_ref()),
        };
        read.map_err(|r| json!({"code": r.code, "path": r.path}))
    }

    pub(crate) fn camera_time(&self, panel: &str, at: i64) -> i64 {
        let scope = self.scopes.get(panel).map(|s| &s.scope);
        let held = scope.and_then(|scope| scope.time().or(scope.playhead()));
        held.unwrap_or(at)
    }

    pub(super) fn turned_camera(&mut self, panel: &str, at: i64) {
        let turned = self.scopes.get(panel).is_some_and(|s| s.scope.moved());
        if let Some(doc) = self.panel_doc(panel).filter(|_| turned) {
            let _ = self.shot_camera(panel, &doc, self.camera_time(panel, at));
        }
    }

    pub(crate) fn turned_pose(&mut self, panel: &str, form: &Value, t: i64) -> Option<Pose> {
        self.scopes.get(panel).filter(|s| s.scope.moved())?;
        let _ = self.camera_of(panel, form, t);
        Some(self.scopes.get(panel)?.scope.pose())
    }

    pub(crate) fn placed_where_drawn(&self, doc: &str, t: i64, into: &mut Value) {
        let Some(rev) = self.sessions.get(doc).and_then(|s| s.document().cloned()) else {
            return;
        };
        let shown = self.arranged(doc, &self.shown_at(doc, &self.with_outputs(doc, &rev), t));
        let Some(map) = shown.as_object().filter(|_| has_3d(&shown)) else {
            return;
        };
        let Ok(program) = Program::compile(map) else {
            return;
        };
        let mut state = program.state();
        program.evaluate_local(t, Validity::Full, &mut state);
        for (id, item) in written_with(map, &program, &state, |_| true) {
            let at = into.pointer_mut(&format!("/items/{id}/at"));
            if let (Some(pos), Some(at)) = (item.pointer("/at/pos"), at) {
                at["pos"] = pos.clone();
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

    pub(super) fn latches(&self, panel: &str) -> Option<(Grid, i64)> {
        let clock = self.scenario.clock?;
        let grid = match (self.placement.pacing(panel), clock.refresh_hz) {
            (Some((_, display)), _) => display.grid(),
            (None, Some(hz)) => Grid {
                next_vsync: FLICKS / hz,
                period: FLICKS / hz,
            },
            (None, None) => return None,
        };
        Some((grid, clock.lead))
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
        Some(
            json!({"serial": serial, "state": self.state(panel), "picks": 0, "commits": [], "appended": []}),
        )
    }

    fn camera_paths(&mut self, panel: &str) -> Value {
        let presented = self.presented(panel);
        let Some(frames) = presented.get("frames").and_then(Value::as_array).cloned() else {
            return presented;
        };
        let mut paths = Vec::new();
        for f in &frames {
            let (Some(t), Some(p)) = (f["t"].as_i64(), point(&f["camera"]["position"])) else {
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
