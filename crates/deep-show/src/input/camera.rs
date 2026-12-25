use std::collections::BTreeMap;

use deep_canvas::columns::{mapped, Read};
use deep_canvas::scope::{reset_keys, Event};
use serde_json::{json, Value};

use crate::hub::Hub;

pub const VERB: &str = "camera.goto";
const EASE: f64 = 0.4;

#[derive(Default)]
pub(crate) struct Viewer {
    held: BTreeMap<String, Value>,
    pub(super) followed: i64,
    settled: i64,
    solids: Option<String>,
}

struct Jump {
    to: String,
    map: Option<([f64; 2], f64)>,
    ease: f64,
    fit: bool,
    keys: Vec<String>,
}

fn pair(v: &Value) -> Option<[f64; 2]> {
    let list = v.as_array().filter(|list| list.len() == 2)?;
    Some([list[0].as_f64()?, list[1].as_f64()?])
}

fn jumps(form: &Value) -> Vec<Jump> {
    let controls = form.get("controls").and_then(Value::as_object);
    let jump = |control: &Value| {
        let viewer = control.get("class").and_then(Value::as_str) == Some("viewer");
        let goto = control
            .get("goto")
            .filter(|_| viewer && control["verb"] == VERB)?;
        let map = goto.get("map").filter(|map| !map.is_null());
        let keys = control.get("keys").and_then(Value::as_object);
        Some(Jump {
            to: goto.get("to")?.as_str()?.to_string(),
            map: match map {
                Some(map) => Some((pair(map.get("origin")?)?, map.get("cell")?.as_f64()?)),
                None => None,
            },
            ease: goto.get("ease").and_then(Value::as_f64).unwrap_or(EASE),
            fit: goto.get("fit") == Some(&Value::Bool(true)),
            keys: keys
                .into_iter()
                .flatten()
                .map(|(key, _)| key.clone())
                .collect(),
        })
    };
    controls
        .into_iter()
        .flatten()
        .filter_map(|(_, control)| jump(control))
        .collect()
}

fn array_point(form: &Value, path: &str, t: i64) -> Option<Vec<f64>> {
    let array = form.get("arrays")?.get(path)?;
    let read = Read::whole(&Value::Null, array["type"].as_str()?)?;
    Some(mapped(&read, array, t, None)?.values)
}

impl Jump {
    fn point(&self, held: &Value, flat: bool) -> Option<[f64; 3]> {
        let numbers =
            |v: &Value| -> Option<Vec<f64>> { v.as_array()?.iter().map(Value::as_f64).collect() };
        let on_ground = |x: f64, y: f64| match flat {
            true => [x, y, 0.0],
            false => [x, 0.0, y],
        };
        if let Some((origin, cell)) = self.map {
            let at = pair(held.get("cell")?)?;
            return Some(on_ground(
                origin[0] + (at[0] + 0.5) * cell,
                origin[1] + (at[1] + 0.5) * cell,
            ));
        }
        let point = numbers(held.get("ground").unwrap_or(held))?;
        match (point.as_slice(), flat) {
            ([x, y], true) => Some([*x, *y, 0.0]),
            ([x, y, z], false) => Some([*x, *y, *z]),
            _ => None,
        }
    }
}

impl Hub<'_> {
    pub(super) fn camera_seen(&mut self, panel: &str, at: i64) {
        if let (Some(seen), Some(scope)) = (self.seen(panel), self.scopes.get_mut(panel)) {
            scope.seen.push((at, seen));
        }
    }

    pub(crate) fn settle_camera(&mut self, panel: &str, at: i64) {
        self.follow_until(panel, at);
        self.keys_left(panel, at);
        self.turned_camera(panel, at);
        let gliding = self
            .scopes
            .get(panel)
            .is_some_and(|scope| scope.scope.gliding());
        let Some((doc, _)) = self.panel_document(panel).filter(|_| gliding) else {
            return;
        };
        let since = self.scopes.get(panel).map_or(at, |s| s.camera.settled);
        if let Some((grid, lead)) = self.latches(panel) {
            let mut vsync = grid.vsync_from(since + lead + 1);
            while vsync - lead < at {
                if let Some(scope) = self.scopes.get_mut(panel) {
                    scope.scope.settle(&doc, vsync - lead);
                }
                self.camera_seen(panel, vsync - lead);
                vsync += grid.period;
            }
        }
        if let Some(scope) = self.scopes.get_mut(panel) {
            scope.scope.settle(&doc, at);
            scope.camera.settled = at;
        }
        self.camera_seen(panel, at);
    }

    fn keys_here(&self, panel: &str) -> bool {
        self.ring_focus().is_none_or(|focus| focus == panel)
    }

    fn keys_left(&mut self, panel: &str, at: i64) {
        if self.placement.holds_key(panel) && self.keys_here(panel) {
            return;
        }
        let held = self
            .scopes
            .get(panel)
            .is_some_and(|s| s.scope.walking_keys());
        let (Some((doc, _)), true) = (self.panel_document(panel), held) else {
            return;
        };
        if let Some(scope) = self.scopes.get_mut(panel) {
            scope.scope.nav_blur(&doc, at);
        }
        self.camera_seen(panel, at);
    }

    pub(crate) fn walk_key(
        &mut self,
        panel: &str,
        doc: &Value,
        g: &crate::points::Gesture,
        serial: u64,
    ) -> Option<Value> {
        let code = g.action.code.clone()?;
        let now = self.now;
        if !self.scopes.get(panel)?.scope.walks_or_flies() || !self.keys_here(panel) {
            return None;
        }
        self.walk_solids(panel, now);
        let scope = self.scopes.get_mut(panel)?;
        if !scope.scope.nav_key(doc, now, &code, !g.action.up) {
            return None;
        }
        scope.camera.settled = scope.camera.settled.max(now);
        self.camera_seen(panel, now);
        Some(
            json!({"serial": serial, "state": self.state(panel), "picks": 0, "commits": [], "appended": []}),
        )
    }

    fn walk_solids(&mut self, panel: &str, t: i64) {
        let Some(doc) = self.panel_doc(panel) else {
            return;
        };
        let rev = self.current(&doc).map(|r| format!("{doc}@{}", r.rev));
        if rev.is_none()
            || self
                .scopes
                .get(panel)
                .is_none_or(|s| s.camera.solids == rev)
        {
            return;
        }
        let Ok(Some((scene, _))) = self.scene_at(panel, &doc, t) else {
            return;
        };
        let meshes = deep_canvas_scene3d::follow::meshes(&scene);
        let boxes = meshes.into_iter().map(|(_, b)| b).collect();
        if let Some(scope) = self.scopes.get_mut(panel) {
            scope.scope.solids(boxes);
            scope.camera.solids = rev;
        }
    }

    pub(crate) fn advance_cameras(&mut self, at: i64) {
        let panels: Vec<String> = self.scopes.keys().cloned().collect();
        for panel in panels {
            self.settle_camera(&panel, at);
        }
    }

    pub(crate) fn camera_pointed(&mut self, panel: &str, event: &Event) {
        let (now, active) = (self.now, self.placement.holds_key(panel));
        if let Some(scope) = self.scopes.get_mut(panel) {
            scope.scope.window_active(active);
            scope.scope.pointed(event, now);
        }
    }

    fn jump(&mut self, panel: &str, point: [f64; 3], ease: f64, fit: Option<[f64; 4]>) {
        let (now, cut) = (self.now, self.scenario.keys.reduced_motion);
        let Some((doc, _)) = self.panel_document(panel) else {
            return;
        };
        if let Some(scope) = self.scopes.get_mut(panel) {
            scope.scope.goto(&doc, point, fit, ease, now, cut);
        }
        self.camera_seen(panel, now);
    }

    fn flat(&self, panel: &str) -> bool {
        self.scopes
            .get(panel)
            .is_some_and(|scope| scope.scope.pose().flat)
    }

    pub(crate) fn point_jumps(
        &mut self,
        panel: &str,
        doc: &str,
        control: &str,
        value: &Value,
    ) -> bool {
        let Some(form) = self.forms.get(doc) else {
            return false;
        };
        let spec = &form["controls"][control];
        let geo = spec.pointer("/on/geo").and_then(Value::as_str);
        let viewer = spec["class"] == "viewer";
        if !viewer && geo.is_none() {
            return false;
        }
        let flat = self.flat(panel);
        let placed = geo
            .zip(value.get("geo").and_then(pair))
            .and_then(|(map, at)| crate::spatial::regions::place(form, map, at, self.now, flat));
        let retargets = geo.is_none() || value["phase"] != "release";
        let named = jumps(form).into_iter();
        let to: Vec<([f64; 3], f64)> = named
            .filter(|jump| retargets && jump.to == control)
            .filter_map(|jump| Some((placed.or_else(|| jump.point(value, flat))?, jump.ease)))
            .collect();
        for (point, ease) in to {
            self.jump(panel, point, ease, None);
        }
        if let Some(scope) = self.scopes.get_mut(panel) {
            scope.camera.held.insert(control.to_string(), value.clone());
        }
        viewer
    }

    pub(crate) fn pick_jumps(&mut self, doc: &str, control: &str, value: &Value) {
        let (Some(form), Some(panel)) = (self.forms.get(doc), self.scenario.docs.get(doc)) else {
            return;
        };
        let (form, panel) = (form.clone(), panel.clone());
        let named: Vec<(f64, bool)> = (jumps(&form).into_iter())
            .filter(|jump| jump.to == control)
            .map(|jump| (jump.ease, jump.fit))
            .collect();
        let set = (crate::picks::pickers(&form).into_iter())
            .find(|picker| picker.id == control)
            .and_then(|picker| picker.sets.get(value["set"].as_u64()? as usize).cloned());
        let key = value.pointer("/key/0").and_then(Value::as_i64);
        let shown = self.sessions.get(doc).and_then(|s| s.document().cloned());
        let (Some(set), Some(key), Some(shown), false) = (set, key, shown, named.is_empty()) else {
            return;
        };
        let row = format!("{set}#{key}");
        let boxes = self.row_boxes(&shown, self.now);
        let Some((_, [x, y, w, h], _)) = boxes.into_iter().find(|b| b.0 == row) else {
            return;
        };
        for (ease, fit) in named {
            let centre = [x + w / 2.0, y + h / 2.0, 0.0];
            self.jump(&panel, centre, ease, fit.then_some([x, y, w, h]));
        }
    }

    pub(crate) fn goto_key(&mut self, panel: &str, event: &Event, serial: u64) -> Option<Value> {
        let Event::Key {
            key,
            cmd: false,
            alt: false,
        } = event
        else {
            return None;
        };
        let doc = self.panel_doc(panel)?;
        let (form, now, flat) = (self.forms.get(&doc)?, self.now, self.flat(panel));
        let bound: Vec<Jump> = (jumps(form).into_iter())
            .filter(|jump| jump.keys.iter().any(|bound| bound == key))
            .collect();
        if bound.is_empty() {
            return None;
        }
        let held = self.scopes.get(panel).map(|scope| &scope.camera.held);
        let to: Vec<([f64; 3], f64)> = bound
            .iter()
            .filter_map(|jump| {
                let point = match array_point(form, &jump.to, now) {
                    Some(point) => jump.point(&json!(point), flat),
                    None => jump.point(held?.get(&jump.to)?, flat),
                };
                Some((point?, jump.ease))
            })
            .collect();
        for (point, ease) in to {
            self.jump(panel, point, ease, None);
        }
        Some(
            json!({"serial": serial, "state": self.state(panel), "picks": 0, "commits": [], "appended": []}),
        )
    }

    pub(crate) fn reset_view(&mut self, panel: &str, serial: u64) -> Value {
        let (now, cut) = (self.now, self.scenario.keys.reduced_motion);
        let shown = self.panel_document(panel);
        if let (Some((doc, _)), Some(scope)) = (shown, self.scopes.get_mut(panel)) {
            scope.scope.reset(&doc, now, cut);
            scope.camera.settled = now;
        }
        self.camera_seen(panel, now);
        json!({"serial": serial, "state": self.state(panel), "picks": 0, "commits": [], "appended": []})
    }

    pub(crate) fn reset_key(
        &mut self,
        panel: &str,
        event: &Event,
        up: bool,
        serial: u64,
    ) -> Option<Value> {
        let Event::Key {
            key,
            cmd: false,
            alt: false,
        } = event
        else {
            return None;
        };
        let form = self.forms.get(&self.panel_doc(panel)?)?;
        reset_keys(form).find(|bound| bound == key)?;
        Some(match up {
            true => {
                json!({"serial": serial, "state": self.state(panel), "picks": 0, "commits": [], "appended": []})
            }
            false => self.reset_view(panel, serial),
        })
    }

    pub(crate) fn camera_into(&self, panel: &str, form: &mut Value) {
        let Some(scope) = self.scopes.get(panel).map(|scope| &scope.scope) else {
            return;
        };
        let (pose, rect) = (scope.pose(), scope.rect());
        let camera = form
            .get("camera")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let edge = form.pointer(&format!("/items/{camera}/params/user/pan/edge"));
        let moves = edge.is_some_and(|edge| !edge.is_null()) || !jumps(form).is_empty();
        if !pose.flat || !moves {
            return;
        }
        let size = [pose.view_width, pose.view_width * rect[3] / rect[2]];
        let from = [
            pose.target[0] - size[0] / 2.0,
            pose.target[1] - size[1] / 2.0,
        ];
        form["size"] = json!(size);
        let items = form.get_mut("items").and_then(Value::as_object_mut);
        for item in items.into_iter().flat_map(|items| items.values_mut()) {
            let placed = !matches!(item["kind"].as_str(), Some("camera@1" | "logic@1"));
            if !placed || item.get("parent").is_some_and(|parent| !parent.is_null()) {
                continue;
            }
            let at = |k: usize| {
                item.pointer(&format!("/at/pos/{k}"))
                    .and_then(Value::as_f64)
            };
            let shown = json!([
                at(0).unwrap_or(0.0) - from[0],
                at(1).unwrap_or(0.0) - from[1],
                at(2).unwrap_or(0.0)
            ]);
            item["at"]["pos"] = shown;
        }
    }
}
