//! #540 (canvas primitives: Control: point): a point control in a panel. A press of one of its
//! buttons writes a press entry, a path drag one move a cell entered (or a `spacing` moved on the
//! ground), and the release a release entry, each computed once, at the gesture, from what the
//! panel shows then: a 2D cell through the inverse of the 2D camera, or in 3D the ray from the
//! viewer's camera through the pointer, met with a level plane, a terrain plate's height samples
//! or a target's drawn surface on the CPU (`deep_canvas_scene3d::pointer`), with the target the
//! object-ID target names within the control's margin. A drag with the control's buttons is the
//! control's, never the camera's. The entries are stored, so no replay computes them again;
//! `world` bakes a scene's world on the track as the hub holds it, and `match` runs every copy
//! of a lockstep match on it.

use std::borrow::Cow;
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas::document::elements_in;
use deep_canvas::heights::Heights;
use deep_canvas::scope::Event;
use deep_canvas_input::look::RELEASE_KEY;
use deep_canvas_input::point::{self as control, Drag, On, Point};
use deep_canvas_marks::atlas;
use deep_canvas_marks::scene::own_point;
use deep_canvas_scene3d::follow::posed;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::pointer::{self, Ground, Ray};
use deep_canvas_scene3d::road;
use deep_canvas_scene3d::scene::{evaluate_with, has_3d, mapped, placed_at, Labels, Scene};
use serde_json::{json, Map, Value};

use crate::hub::Hub;
use crate::spatial::regions;

/// The button and modifiers an `input` event carries: `button`, and `mods` by name.
#[derive(Clone, Debug, Default)]
pub struct Gesture {
    pub button: Option<String>,
    pub mods: [bool; 4],
    /// #542: a scroll's unit is a wheel's line, and the scroll is a gesture's momentum tail.
    pub line: bool,
    pub momentum: bool,
    /// #549: posted by a process, not hardware (`source: synthetic`), so it holds no gesture
    /// serial.
    pub synthetic: bool,
    pub action: crate::input::actions::Raw,
    pub timings: bool,
    pub frame: Option<i64>,
    pub camera: Option<String>,
    pub replica: Option<String>,
    pub doc: Option<String>,
    pub late: Option<i64>,
}

type Plate = (String, [f64; 3], Arc<Heights>);
// cache: entries 1, bytes one plate's heights
static PLATE: Mutex<Option<Plate>> = Mutex::new(None);

pub fn gesture_of(call: &Map<String, Value>) -> Option<Gesture> {
    let timings = crate::optional(call.get("timings"), Value::as_bool)?;
    let g = gesture(call.get("event")?);
    Some(Gesture {
        timings: timings.unwrap_or(false),
        synthetic: g.synthetic || call.get("source").and_then(Value::as_str) == Some("synthetic"),
        replica: crate::optional(call.get("replica"), |r| Some(r.as_str()?.to_string()))?,
        doc: crate::input::front::doc_named(call)?,
        late: crate::optional(call.get("late"), Value::as_i64)?,
        ..g
    })
}

pub fn gesture(v: &Value) -> Gesture {
    let mods: Vec<&str> = elements_in(v.get("mods"))
        .filter_map(Value::as_str)
        .collect();
    let has = |names: &[&str]| names.iter().any(|n| mods.contains(n));
    Gesture {
        button: v.get("button").and_then(Value::as_str).map(str::to_string),
        mods: [
            has(&["shift"]),
            has(&["ctrl", "control"]),
            has(&["alt", "option"]),
            has(&["meta", "cmd"]),
        ],
        line: v.get("unit").and_then(Value::as_str) == Some("line"),
        momentum: v.get("momentum").and_then(Value::as_bool) == Some(true),
        synthetic: v.get("source").and_then(Value::as_str) == Some("synthetic"),
        action: crate::input::actions::raw(v),
        timings: false,
        frame: v.get("t").and_then(Value::as_i64),
        camera: v
            .pointer("/aim/camera")
            .and_then(Value::as_str)
            .map(str::to_string),
        replica: None,
        doc: None,
        late: None,
    }
}

/// What a panel holds of its point controls: the press a drag is in, each control's hover
/// (viewer state), and, for the planted replays alone, each entry's pointer.
#[derive(Default)]
pub(crate) struct Viewer {
    press: Option<Press>,
    pub(crate) hover: BTreeMap<String, Value>,
    kept: Vec<Kept>,
    frame: Option<i64>,
}

#[derive(Clone)]
struct Press {
    control: String,
    button: String,
    mods: [bool; 4],
    /// The press's flick and panel point, and the pointer's last panel point.
    t: i64,
    at: [f64; 2],
    last: [f64; 2],
    /// Whether its press entry is written: the planted `press_cell_next_frame` defers it.
    written: bool,
    /// A ground path's last point and the distance moved since its last move entry.
    ground: Option<[f64; 3]>,
    moved: f64,
    serial: u64,
    began: Value,
}

/// An entry's pointer, kept for the planted twins that compute it again at a replay.
#[derive(Clone)]
struct Kept {
    control: String,
    t: i64,
    at: [f64; 2],
    press: [f64; 2],
}

/// The planted twins that compute an entry again when a replay reads the track.
const AGAIN: [&str; 3] = [
    "box_corners_on_replay",
    "surface_hit_on_replay",
    "throw_reads_camera",
];

/// A document's lockstep match: its `net@1` item.
fn net_of(form: &Value) -> Option<&Value> {
    deep_net::kind::item(form).map(|(_, item)| item)
}

/// An entry's stamp: the gesture's flick, or in a lockstep match the first match step at or
/// after it plus the match's `delay` (Net: each copy stamps its own entries `delay` steps ahead).
fn stamp(form: &Value, t: i64) -> i64 {
    let Some(n) = net_of(form) else {
        return t;
    };
    let rate = n.pointer("/params/step_rate").and_then(Value::as_i64);
    let step = FLICKS_PER_SECOND / rate.filter(|r| *r > 0).unwrap_or(20);
    let delay = n
        .pointer("/params/delay")
        .and_then(Value::as_i64)
        .unwrap_or(0);
    (t.max(0) + step - 1) / step * step + delay * step
}

/// Whether item `id` of `form` is an instancer, whose elements a target names by key.
fn instancer(form: &Value, id: &str) -> bool {
    form.pointer(&format!("/items/{id}/kind")) == Some(&json!("instance@1"))
}

/// An element's key: `slot.gen` as [slot, gen], an integer as [n, 0].
fn key_of(k: &str) -> [i64; 2] {
    let n = |s: &str| s.parse().unwrap_or(0);
    match k.split_once('.') {
        Some((a, b)) => [n(a), n(b)],
        None => [n(k), 0],
    }
}

/// The ground point an entry's value holds.
fn ground_of(v: &Value) -> Option<[f64; 3]> {
    serde_json::from_value(v.get("ground")?.clone()).ok()
}

/// A surface hit as an entry holds it: on a mesh its point, normal, uv and face; on a line or
/// point mark the point nearest the ray alone.
fn surface_of(scene: &Scene, id: &str, ray: &Ray, planted: Option<&str>) -> Option<Value> {
    match pointer::surface(scene, id, ray, planted) {
        Some(s) => Some(json!({"point": s.point, "normal": s.normal, "uv": s.uv, "face": s.face})),
        None => pointer::on_mark(scene, id, ray)
            .map(|p| json!({"point": p, "normal": null, "uv": null, "face": null})),
    }
}

/// Page point `page` in `set`'s cell units.
fn cell_units(set: &Value, page: [f64; 2]) -> Option<[f64; 2]> {
    let grid = atlas::Grid::read(set.get("params")?.as_object()?, "").ok()?;
    grid.cell_at(own_point(set, page)?)
}

/// Whether `cell` lies inside `set`'s `grid.size`, when it has one.
fn in_grid(set: &Value, cell: [i64; 2]) -> bool {
    let params = set.get("params").and_then(Value::as_object);
    params.and_then(atlas::sized).is_none_or(|[cols, rows]| {
        (0..cols as i64).contains(&cell[0]) && (0..rows as i64).contains(&cell[1])
    })
}

impl Hub<'_> {
    fn planted_name(&self) -> Option<String> {
        self.scenario.module_planted.clone()
    }

    /// The revision `doc` presents, which holds every item as written (a lockstep match's
    /// `net@1` among them).
    pub(crate) fn presented_doc(&self, doc: &str) -> Option<Value> {
        self.sessions.get(doc).and_then(|s| s.document().cloned())
    }

    fn set_press(&mut self, panel: &str, press: Option<Press>) {
        if let Some(s) = self.scopes.get_mut(panel) {
            s.points.press = press;
        }
    }

    pub(crate) fn point_let_go(&mut self, panel: &str) -> Vec<Value> {
        let held = self.scopes.get(panel).and_then(|s| s.points.press.as_ref());
        let (Some((last, serial)), Some((shown, _))) = (
            held.map(|press| (press.last, press.serial)),
            self.panel_document(panel),
        ) else {
            return Vec::new();
        };
        let (up, by) = (Event::Up(last), Gesture::default());
        let released = self.point_pointer(panel, &shown, &up, &by, serial);
        released.ok().flatten().unwrap_or_default()
    }

    pub(crate) fn point_escaped(
        &mut self,
        panel: &str,
        event: &Event,
        g: &Gesture,
    ) -> Option<Vec<Value>> {
        let Event::Key { key, .. } = event else {
            return None;
        };
        if key != RELEASE_KEY || g.action.up {
            return None;
        }
        let press = self.scopes.get_mut(panel)?.points.press.take()?;
        let (shown, _) = self.panel_document(panel)?;
        let id = self.panel_doc(panel)?;
        let mut controls = control::controls(&shown).into_iter();
        let c = controls.find(|c| c.id == press.control)?;
        let mut value = press.began;
        value["phase"] = json!("release");
        let (now, at) = (self.now, press.at);
        let wrote = self.write(panel, &id, &c, value, now, at, at, press.serial);
        Some(wrote.unwrap_or_default())
    }

    /// A pointer event on a panel with point controls, before its scope takes it: `Some` with
    /// the entries appended when the event is a point control's (a press of one of its buttons,
    /// and the drag and release it starts), which the scope then never sees; a move with no
    /// button held sets each control's hover.
    pub(crate) fn point_pointer(
        &mut self,
        panel: &str,
        doc: &Value,
        event: &Event,
        g: &Gesture,
        serial: u64,
    ) -> Result<Option<Vec<Value>>, Value> {
        let controls = control::controls(doc);
        let Some(id) = self.panel_doc(panel).filter(|_| !controls.is_empty()) else {
            return Ok(None);
        };
        let held = self.scopes.get_mut(panel).and_then(|s| {
            s.points.frame = g.frame;
            s.points.press.clone()
        });
        let now = self.now;
        let find = |name: &str| controls.iter().find(|c| c.id == name).cloned();
        let aimed = self.look_aimed(panel, event);
        match (aimed.as_ref().unwrap_or(event), held) {
            (Event::Down { pos, .. }, None) => {
                let button = g.button.clone().unwrap_or_else(|| "primary".into());
                let Some(c) = controls.iter().find(|c| c.takes(&button)).cloned() else {
                    return Ok(None);
                };
                let late = c.drag == Drag::Path
                    && self.planted_name().as_deref() == Some("press_cell_next_frame");
                let mut press = Press {
                    control: c.id.clone(),
                    button,
                    mods: g.mods,
                    t: now,
                    at: *pos,
                    last: *pos,
                    written: !late,
                    ground: None,
                    moved: 0.0,
                    serial,
                    began: Value::Null,
                };
                let mut out = Vec::new();
                if !late {
                    let v = self.value(panel, &id, &c, &press, "press", *pos)?;
                    press.ground = ground_of(&v);
                    press.began = v.clone();
                    out = self.write(panel, &id, &c, v, now, *pos, *pos, serial)?;
                }
                self.set_press(panel, Some(press));
                Ok(Some(out))
            }
            (Event::Move(pos), Some(mut press)) => {
                let Some(c) = find(&press.control) else {
                    return Ok(None);
                };
                let out = self.moves(panel, &id, &c, &mut press, *pos, serial)?;
                press.last = *pos;
                self.set_press(panel, Some(press));
                Ok(Some(out))
            }
            (Event::Up(pos), Some(mut press)) => {
                self.set_press(panel, None);
                let Some(c) = find(&press.control) else {
                    return Ok(None);
                };
                let mut out = self.moves(panel, &id, &c, &mut press, *pos, serial)?;
                let v = self.value(panel, &id, &c, &press, "release", *pos)?;
                out.extend(self.write(panel, &id, &c, v, now, *pos, press.at, serial)?);
                Ok(Some(out))
            }
            (Event::Move(pos), None) if g.button.is_none() => {
                self.hover(panel, &id, &controls, *pos)?;
                Ok(None)
            }
            _ => Ok(None),
        }
    }

    /// The move entries a drag writes as the pointer goes to `pos`: on a grid set one for each
    /// cell the segment from its last point enters, in order; on the ground one each `spacing`
    /// its ground point moves. The planted `press_cell_next_frame` writes the deferred press
    /// first, with the cell under the pointer now.
    fn moves(
        &mut self,
        panel: &str,
        doc: &str,
        c: &Point,
        press: &mut Press,
        pos: [f64; 2],
        serial: u64,
    ) -> Result<Vec<Value>, Value> {
        let mut out = Vec::new();
        if !press.written {
            press.written = true;
            let v = self.value(panel, doc, c, press, "press", pos)?;
            press.began = v.clone();
            out.extend(self.write(panel, doc, c, v, press.t, pos, press.at, serial)?);
        }
        if c.drag != Drag::Path || pos == press.last {
            return Ok(out);
        }
        let now = self.now;
        if let On::Set(set) = &c.on {
            let Some(set) = self.item_where_drawn(panel, doc, set) else {
                return Ok(out);
            };
            let under = |at| cell_units(&set, self.page_point(panel, at)?);
            let (Some(a), Some(b)) = (under(press.last), under(pos)) else {
                return Ok(out);
            };
            for cell in control::crossed(a, b) {
                if !in_grid(&set, cell) {
                    continue;
                }
                let mut v = base(press, "move");
                v["cell"] = json!(cell);
                out.extend(self.write(panel, doc, c, v, now, pos, press.at, serial)?);
            }
            return Ok(out);
        }
        let v = self.value(panel, doc, c, press, "move", pos)?;
        let Some(g) = ground_of(&v) else {
            return Ok(out);
        };
        if let Some(p) = press.ground {
            press.moved += deep_canvas::ops::sqrt((0..3).map(|k| (g[k] - p[k]).powi(2)).sum());
        }
        press.ground = Some(g);
        if press.moved >= c.spacing {
            press.moved = 0.0;
            out.extend(self.write(panel, doc, c, v, now, pos, press.at, serial)?);
        }
        Ok(out)
    }

    /// An entry's value for `phase` at panel point `pos`, computed now from what the panel
    /// shows: a cell, or in 3D the ray and what it meets, the target under the pointer, and on a
    /// box's release its corners and the units inside it.
    fn value(
        &mut self,
        panel: &str,
        doc: &str,
        c: &Point,
        press: &Press,
        phase: &str,
        pos: [f64; 2],
    ) -> Result<Value, Value> {
        let mut v = base(press, phase);
        if let On::Set(set) = &c.on {
            if let Some(cell) = self.cell(panel, doc, set, pos) {
                v["cell"] = json!(cell);
            }
            return Ok(v);
        }
        if let On::Geo(map) = &c.on {
            if let Some(at) = self.geo_under(panel, doc, map, pos) {
                v["geo"] = json!(at);
            }
            return Ok(v);
        }
        let planted = self.planted_name();
        let planted = planted.as_deref();
        let t = if planted == Some("surface_at_rest") {
            0
        } else {
            self.pointed_at(panel)
        };
        let Some((scene, look)) = self.scene_at(panel, doc, t)? else {
            return Ok(v);
        };
        let px = self.frame_px(panel, &scene, pos);
        let ray = pointer::ray(&scene.camera, px);
        v["ray"] = json!({"origin": ray.origin, "dir": ray.dir});
        let started = std::time::Instant::now();
        let heights = match &c.on {
            On::Plate(plate) => self.heights(doc, plate, t, Some(&scene)),
            _ => None,
        };
        let ground = match (&c.on, &heights) {
            (On::Plane(y), _) => Some(Ground::Plane(*y)),
            (On::Plate(_), Some(h)) => Some(Ground::Plate(h)),
            _ => None,
        };
        if let Some(g) = &ground {
            let met = pointer::ground(g, &ray, planted);
            self.timed(panel, "point_ns", started);
            if let Some(p) = met {
                v["ground"] = json!(p);
            }
        }
        if phase != "move" && !c.targets.is_empty() {
            if let Some(picked) = self.picked(&scene, &look, c, px, planted)? {
                let item = picked.split('#').next().unwrap_or_default();
                let set = c.targets.iter().position(|t| t == item).unwrap_or(0);
                let key = match picked.split_once('#') {
                    Some((owner, sub))
                        if self.forms.get(doc).is_some_and(|f| instancer(f, owner)) =>
                    {
                        key_of(sub)
                    }
                    _ => [0, 0],
                };
                v["hit"] = json!({"set": set, "key": key});
                if c.on == On::Surface {
                    if let Some(s) = surface_of(&scene, &picked, &ray, planted) {
                        v["surface"] = s;
                    }
                }
            }
        }
        if phase == "release" && c.drag == Drag::Box {
            let from = self.frame_px(panel, &scene, press.at);
            if let Some(g) = &ground {
                v["corners"] = json!(pointer::corners(&scene.camera, g, from, px, planted));
            }
            let form = self.forms.get(doc).cloned().unwrap_or_default();
            let sets: Vec<&str> = c
                .targets
                .iter()
                .map(String::as_str)
                .filter(|t| instancer(&form, t))
                .collect();
            if !sets.is_empty() {
                // The units drawn inside the box at the gesture; the planted `box_keys_at_apply`
                // takes them where they stand when the entry applies.
                let at_apply = planted == Some("box_keys_at_apply");
                let rev = self.presented_doc(doc).unwrap_or_default();
                let units_scene = if at_apply {
                    self.scene_at(panel, doc, stamp(&rev, self.page_time(doc, self.now)))?
                        .map(|s| s.0)
                } else {
                    Some(scene)
                };
                if let Some(s) = units_scene {
                    let (keys, truncated) = pointer::units(&s, &sets, from, px);
                    let keys: Vec<[i64; 2]> = keys.into_iter().map(|(_, k)| k).collect();
                    v["units"] = json!({"keys": keys, "truncated": truncated});
                }
            }
        }
        Ok(v)
    }

    /// One entry of `c` on `doc`'s track, stamped at `t` (in a lockstep match, `delay` steps
    /// on), as a pick writes one, rebaking the document's logic when a logic item reads it.
    #[allow(clippy::too_many_arguments)]
    fn write(
        &mut self,
        panel: &str,
        doc: &str,
        c: &Point,
        value: Value,
        t: i64,
        at: [f64; 2],
        press: [f64; 2],
        serial: u64,
    ) -> Result<Vec<Value>, Value> {
        if self.point_jumps(panel, doc, &c.id, &value) {
            return Ok(Vec::new());
        }
        let t = self.page_time(doc, t);
        let t = self.presented_doc(doc).map_or(t, |f| stamp(&f, t));
        if self
            .planted_name()
            .is_some_and(|p| AGAIN.contains(&p.as_str()))
        {
            if let Some(s) = self.scopes.get_mut(panel) {
                s.points.kept.push(Kept {
                    control: c.id.clone(),
                    t,
                    at,
                    press,
                });
            }
        }
        self.pick(doc, &c.id, value, t, serial)
    }

    /// Each point control's hover: the cell or ground point under the pointer, viewer state.
    fn hover(
        &mut self,
        panel: &str,
        doc: &str,
        controls: &[Point],
        pos: [f64; 2],
    ) -> Result<(), Value> {
        for c in controls {
            let h = match &c.on {
                On::Set(set) => self.cell(panel, doc, set, pos).map(|x| json!(x)),
                On::Surface => None,
                On::Geo(map) => self
                    .geo_under(panel, doc, map, pos)
                    .map(|at| json!({"geo": at})),
                On::Plane(_) | On::Plate(_) => {
                    let press = Press {
                        control: c.id.clone(),
                        button: String::new(),
                        mods: [false; 4],
                        t: self.now,
                        at: pos,
                        last: pos,
                        written: true,
                        ground: None,
                        moved: 0.0,
                        serial: 0,
                        began: Value::Null,
                    };
                    let probe = Point {
                        targets: Vec::new(),
                        drag: Drag::None,
                        ..c.clone()
                    };
                    let v = self.value(panel, doc, &probe, &press, "move", pos)?;
                    ground_of(&v).map(|g| json!(g))
                }
            };
            if let Some(s) = self.scopes.get_mut(panel) {
                match h {
                    Some(h) => s.points.hover.insert(c.id.clone(), h),
                    None => s.points.hover.remove(&c.id),
                };
            }
        }
        Ok(())
    }

    /// Panel point `pos` in the frame's px.
    pub(crate) fn frame_px(&self, panel: &str, scene: &Scene, pos: [f64; 2]) -> [f64; 2] {
        let r = self
            .scopes
            .get(panel)
            .map_or([0.0, 0.0, 1.0, 1.0], |s| s.scope.drawn());
        let size = scene.camera.size;
        [
            (pos[0] - r[0]) * size[0] / r[2],
            (pos[1] - r[1]) * size[1] / r[3],
        ]
    }

    /// The panel's 3D scene at `t` as its viewer sees it: the revision as the hub draws its 3D
    /// frame at `t` (played on the track, its worlds' outputs and its logic's arrays), through
    /// the viewer's camera; none before any revision.
    pub(crate) fn scene_at(
        &mut self,
        panel: &str,
        doc: &str,
        t: i64,
    ) -> Result<Option<(Scene, Look3)>, Value> {
        let Some(rev) = self.sessions.get(doc).and_then(|s| s.document().cloned()) else {
            return Ok(None);
        };
        let mut form = self.frame_3d(doc, Cow::Borrowed(&rev), t);
        self.camera_of(panel, &form, t)?;
        if let Some(pose) = self.scopes.get(panel).map(|s| s.scope.pose()) {
            posed(form.to_mut(), &pose);
        }
        let look = Look3::from_roles(self.look.light.clone());
        let evidence = self.scenario.evidence.clone();
        let read = move |sha: &str| crate::evidence::read(&evidence, sha);
        let scene = evaluate_with(&form, t, &look, &mut Labels::new(), &read)
            .map_err(|r| json!({"code": r.code, "path": r.path}))?;
        Ok(Some((scene, look)))
    }

    /// The terrain plate `plate`'s height samples where it stands at `t`.
    fn heights(
        &self,
        doc: &str,
        plate: &str,
        t: i64,
        seen: Option<&Scene>,
    ) -> Option<Arc<Heights>> {
        let form = self.forms.get(doc)?;
        let params = form.pointer(&format!("/items/{plate}/params"))?;
        let drawn = seen.into_iter().flat_map(|scene| &scene.layers);
        let solid = drawn
            .flat_map(|layer| &layer.solids)
            .find(|s| s.id == plate);
        let m = match solid {
            Some(solid) => solid.model,
            None => placed_at(form, t)
                .ok()?
                .into_iter()
                .find(|(id, ..)| id == plate)
                .map(|(.., m)| m)?,
        };
        let get = road::items_of(form);
        let shape = road::meets::keyed(&get, plate, params);
        let centre = [m[0][3], m[1][3], m[2][3]];
        let mut kept = PLATE
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some((_, _, heights)) = kept
            .as_ref()
            .filter(|(s, c, _)| *s == shape && *c == centre)
        {
            return Some(heights.clone());
        }
        let terrain = deep_canvas_scene3d::terrain::of_item(&get, plate, params, None).ok()?;
        let heights = Arc::new(terrain.heights(centre));
        *kept = Some((shape, centre, heights.clone()));
        Some(heights)
    }

    pub(crate) fn warm_plates(&self, doc: &str) {
        let controls = self
            .forms
            .get(doc)
            .map(|form| control::controls(form))
            .unwrap_or_default();
        for c in &controls {
            if let On::Plate(plate) = &c.on {
                self.heights(doc, plate, self.now, None);
            }
        }
    }

    /// The target of `c` the object-ID target names at frame px `px` within its margin; none
    /// where nothing of its targets draws there or this machine draws no 3D.
    fn picked(
        &mut self,
        scene: &Scene,
        look: &Look3,
        c: &Point,
        px: [f64; 2],
        planted: Option<&str>,
    ) -> Result<Option<String>, Value> {
        let margin = if planted == Some("point_pick_one_pixel") {
            0
        } else {
            c.margin
        };
        let targets = self.gpu3().and_then(|g| g.draw_ids(scene, look));
        self.work_unfailed()
            .map_err(|u| json!({"code": u.code, "path": u.path}))?;
        let Some(targets) = targets else {
            return Ok(None);
        };
        let ids = pointer::Ids {
            size: targets.size,
            ids: &targets.ids,
            picks: &targets.picks,
        };
        let is_target = |id: &str| {
            let item = id.split('#').next().unwrap_or_default();
            c.targets.iter().any(|t| t == item)
        };
        Ok(pointer::topmost(
            scene, &ids, px, margin, &is_target, planted,
        ))
    }

    fn pointed_at(&self, panel: &str) -> i64 {
        let frame = self.scopes.get(panel).and_then(|s| s.points.frame);
        frame.unwrap_or(self.now)
    }

    fn scene_pointed(&self, panel: &str, doc: &str) -> Option<(Value, i64)> {
        let held = self.sessions.get(doc)?.document_held();
        let (held, t) = (held.filter(|held| has_3d(held))?, self.pointed_at(panel));
        let shown = self.frame_3d(doc, Cow::Borrowed(&held), t);
        Some((shown.into_owned(), t))
    }

    fn item_where_drawn(&self, panel: &str, doc: &str, id: &str) -> Option<Value> {
        let picture = match self.scene_pointed(panel, doc) {
            Some((scene, t)) => {
                let look = self.drawn_in(&scene);
                Some((Arc::new(scene), look, t))
            }
            None => self.page_shown(doc, self.scopes.get(panel)?.points.frame),
        };
        let item = picture.and_then(|(shown, look, t)| self.item_pictured((shown, &look, t), id));
        let written = || (self.forms.get(doc)?.pointer(&format!("/items/{id}"))).cloned();
        item.unwrap_or_else(written)
    }

    fn geo_under(&mut self, panel: &str, doc: &str, map: &str, pos: [f64; 2]) -> Option<[f64; 2]> {
        if self.scopes.get(panel)?.scope.pose().flat {
            let page = self.page_point(panel, pos)?;
            return regions::lon_lat(&self.item_where_drawn(panel, doc, map)?, page);
        }
        let ray = self.ray_at(panel, doc, (self.pointed_at(panel), pos))?;
        let (scene, t) = self.scene_pointed(panel, doc)?;
        mapped::lon_lat_under(&scene, map, t, &ray)
    }

    pub(crate) fn geo_place(
        &self,
        panel: &str,
        doc: &str,
        map: &str,
        at: [f64; 2],
    ) -> Option<[f64; 3]> {
        if self.scopes.get(panel)?.scope.pose().flat {
            return regions::place(&self.item_where_drawn(panel, doc, map)?, at);
        }
        let (scene, t) = self.scene_pointed(panel, doc)?;
        mapped::place_of(&scene, map, t, at)
    }

    /// The cell of set `set` under panel point `pos`: the one whose area holds it; none outside
    /// its `grid.size`.
    fn cell(&self, panel: &str, doc: &str, set: &str, pos: [f64; 2]) -> Option<[i64; 2]> {
        let set = self.item_where_drawn(panel, doc, set)?;
        let units = cell_units(&set, self.page_point(panel, pos)?)?;
        let cell = units.map(|v| (v + 0.5).floor() as i64);
        in_grid(&set, cell).then_some(cell)
    }

    /// The planted twins that compute a point entry again when a replay reads `doc`'s track:
    /// from its kept pointer through the camera as it is now, its corners, its surface or its
    /// ray.
    pub(crate) fn points_read(&mut self, doc: &str, track: &mut [Value]) -> Result<(), Value> {
        let Some(p) = self.planted_name().filter(|p| AGAIN.contains(&p.as_str())) else {
            return Ok(());
        };
        let panel = self.scenario.docs.get(doc).cloned().unwrap_or_default();
        let kept = self
            .scopes
            .get(&panel)
            .map(|s| s.points.kept.clone())
            .unwrap_or_default();
        let controls = self
            .forms
            .get(doc)
            .map(|form| control::controls(form))
            .unwrap_or_default();
        for e in track.iter_mut() {
            let k = kept
                .iter()
                .find(|k| e["control"] == k.control.as_str() && e["t"].as_i64() == Some(k.t));
            let c = k.and_then(|k| controls.iter().find(|c| c.id == k.control));
            let (Some(k), Some(c)) = (k, c) else {
                continue;
            };
            let t = e["t"].as_i64().unwrap_or(0);
            let Some((scene, _)) = self.scene_at(&panel, doc, t)? else {
                continue;
            };
            let px = self.frame_px(&panel, &scene, k.at);
            let ray = pointer::ray(&scene.camera, px);
            match p.as_str() {
                "throw_reads_camera" if e["value"]["ray"].is_object() => {
                    e["value"]["ray"] = json!({"origin": ray.origin, "dir": ray.dir});
                }
                "box_corners_on_replay" if e["value"]["corners"].is_array() => {
                    let from = self.frame_px(&panel, &scene, k.press);
                    let heights = match &c.on {
                        On::Plate(plate) => self.heights(doc, plate, t, Some(&scene)),
                        _ => None,
                    };
                    let g = match (&c.on, &heights) {
                        (On::Plane(y), _) => Ground::Plane(*y),
                        (On::Plate(_), Some(h)) => Ground::Plate(h),
                        _ => continue,
                    };
                    e["value"]["corners"] =
                        json!(pointer::corners(&scene.camera, &g, from, px, None));
                }
                "surface_hit_on_replay" if e["value"]["surface"].is_object() => {
                    let set = e["value"]["hit"]["set"].as_u64().unwrap_or(0) as usize;
                    let Some(item) = c.targets.get(set) else {
                        continue;
                    };
                    let id = scene
                        .layers
                        .iter()
                        .flat_map(|l| &l.solids)
                        .map(|s| s.id.clone())
                        .find(|id| id == item || id.starts_with(&format!("{item}#")))
                        .unwrap_or_else(|| item.clone());
                    e["value"]["surface"] =
                        surface_of(&scene, &id, &ray, None).unwrap_or(Value::Null);
                }
                _ => {}
            }
        }
        Ok(())
    }

    /// `world`: world `world` of `doc`'s scene baked again from step 0 over its span, on the
    /// track as the hub holds it now: its step hashes, every body's state after each step, and
    /// its occurrences.
    pub(crate) fn world_call(
        &mut self,
        doc: &str,
        world: &str,
        series: crate::physics::Series,
    ) -> Value {
        let track = self.track_read(doc);
        let bake = crate::physics::Bake {
            doc: doc.into(),
            world: world.into(),
            track,
        };
        self.physics_bake_read(&bake, series)
    }
}

/// An entry's value before what it meets: its phase, button and modifiers.
fn base(press: &Press, phase: &str) -> Value {
    let m = press.mods;
    json!({"phase": phase, "button": press.button,
           "mods": {"shift": m[0], "ctrl": m[1], "alt": m[2], "meta": m[3]}})
}

/// `world`: `{doc, world}`.
pub fn parse_world(c: &Map<String, Value>) -> Option<(String, String)> {
    Some((
        c.get("doc")?.as_str()?.to_string(),
        c.get("world")?.as_str()?.to_string(),
    ))
}
