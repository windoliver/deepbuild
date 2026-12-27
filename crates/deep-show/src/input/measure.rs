//! #1217 (canvas primitives: Selection (session state), `viewer_tools.measure`): the measure tool
//! in a panel. In a document that offers it, the viewer's setting `measure` turns it on; then a
//! click places a point where the pointer's ray meets the item the object-ID target names
//! (`deep_canvas_scene3d::measure`), the first A, the second B, a third A again; Esc clears both;
//! Tab walks the parts' anchors and Enter places a point at the one focused. A press that moves
//! is still the camera's drag. The points are the panel's session state: no entry, value or
//! revision is written, a click the tool takes selects nothing, and only the app's window draws
//! them, over the frame; on a map's plate (#1373) each point and a hover read through it.

use deep_canvas::scope::{Done, Event, Hit};
use deep_canvas_input::track::{Entry, Writer};
use deep_canvas_scene3d::measure::{self, Point, Tool};
use deep_canvas_scene3d::scene::{mapped, Leader, Overlay, Scene, Shape2};
use deep_canvas_scene3d::{overlay, pointer};
use serde_json::{json, Value};

use crate::hub::Hub;
use crate::points::Gesture;

/// A press turns into a drag, the camera's, once the pointer has moved this many px.
const DRAG_PX: f64 = 3.0;

/// A panel's measure tool, and where a press that may still be its click went down, panel px.
#[derive(Default)]
pub(crate) struct Viewer {
    pub(crate) tool: Tool,
    press: Option<[f64; 2]>,
}

impl Viewer {
    /// The tool in a scope's state, for a document that offers it: `measure`, and the focused
    /// anchor as the Tab stop with focus.
    pub(crate) fn shown_in(&self, doc: &Value, planted: Option<&str>, state: &mut Value) {
        if !Tool::offered(doc) {
            return;
        }
        state["measure"] = self.tool.to_json(doc, planted);
        if let Some(anchor) = &self.tool.focus {
            state["focus"] = json!(anchor);
        }
    }
}

/// `top` (straight RGBA, `top_size` px) drawn over `base` (`size` px) with its top left at `at`.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn over_at(base: &mut [u8], size: [u16; 2], top: &[u8], top_size: [u16; 2], at: [i64; 2]) {
    let (w, h) = (i64::from(size[0]), i64::from(size[1]));
    for (row, line) in top.chunks_exact(usize::from(top_size[0]) * 4).enumerate() {
        let y = at[1] + row as i64;
        for (col, t) in line.as_chunks::<4>().0.iter().enumerate() {
            let (x, a) = (at[0] + col as i64, u32::from(t[3]));
            if a == 0 || !(0..w).contains(&x) || !(0..h).contains(&y) {
                continue;
            }
            let b = &mut base[((y * w + x) * 4) as usize..][..4];
            for c in 0..3 {
                b[c] = ((u32::from(t[c]) * a + u32::from(b[c]) * (255 - a) + 127) / 255) as u8;
            }
            b[3] = (a + u32::from(b[3]) * (255 - a) / 255) as u8;
        }
    }
}

impl Hub<'_> {
    /// An input to a panel whose document offers the tool, before anything else takes it: `Some`
    /// with the reply when the tool took it.
    pub(crate) fn measure_input(
        &mut self,
        panel: &str,
        doc: &Value,
        event: &Event,
        g: &Gesture,
        serial: u64,
    ) -> Result<Option<Value>, Value> {
        let Some(id) = self.panel_doc(panel).filter(|_| Tool::offered(doc)) else {
            return Ok(None);
        };
        let Some(v) = self.scopes.get(panel).map(|s| &s.measure) else {
            return Ok(None);
        };
        let (on, press, focused) = (v.tool.on, v.press, v.tool.focus.is_some());
        let primary = g.button.as_deref().is_none_or(|b| b == "primary");
        let moved = |to: &[f64; 2]| {
            press.is_some_and(|p| deep_canvas::ops::hypot(to[0] - p[0], to[1] - p[1]) >= DRAG_PX)
        };
        let (mut placed, mut done) = (None, None);
        match event {
            Event::Control { control, value }
                if control == "measure" && doc.pointer("/controls/measure").is_none() =>
            {
                let Some(to) = value.as_bool() else {
                    return Err(
                        json!({"code": "out_of_range", "control": control, "value": value}),
                    );
                };
                if let Some(s) = self.scopes.get_mut(panel) {
                    s.measure.tool.set(doc, to);
                    s.measure.press = None;
                }
            }
            // The press may still move, and then it turns the view: the scope takes it too. A
            // press on the canvas's own button stays the button's.
            Event::Down { pos, .. }
                if on && primary && self.scopes[panel].scope.hit(doc, *pos) != Hit::Button =>
            {
                if let Some(s) = self.scopes.get_mut(panel) {
                    s.measure.press = Some(*pos);
                }
                done = Some(self.measure_scope(panel, doc, event, serial));
            }
            Event::Move(pos) if moved(pos) => {
                if let Some(s) = self.scopes.get_mut(panel) {
                    s.measure.press = None;
                }
                return Ok(None);
            }
            Event::Move(pos) if on && press.is_none() && mapped::surveys(doc) => {
                let hover = self.measure_pick(panel, &id, *pos, 0.0)?;
                if let Some(s) = self.scopes.get_mut(panel) {
                    s.measure.tool.hover = hover;
                }
                done = Some(self.measure_scope(panel, doc, event, serial));
            }
            // A click: a point where it went down, and neither a selection nor a card.
            Event::Up(_) if press.is_some() => {
                if let Some(s) = self.scopes.get_mut(panel) {
                    s.measure.press = None;
                    s.scope.release();
                }
                let snap = self.scopes.get(panel).map_or(0.0, |s| s.measure.tool.snap);
                placed = self.measure_pick(panel, &id, press.unwrap_or_default(), snap)?;
                if let (Some(p), Some(s)) = (&placed, self.scopes.get_mut(panel)) {
                    s.measure.tool.put(p.clone());
                }
            }
            Event::Key {
                key, cmd: false, ..
            } if on => match key.as_str() {
                "Escape" => {
                    let cleared = self.scopes.get_mut(panel).map(|s| s.measure.tool.clear());
                    if cleared != Some(true) {
                        return Ok(None);
                    }
                }
                // Tab walks the parts' anchors, then the document's own stops, and round again.
                "Tab" => {
                    if self
                        .scopes
                        .get(panel)
                        .is_some_and(|s| s.scope.focus.is_some())
                    {
                        return Ok(None);
                    }
                    let anchors = self.measure_anchors(panel, &id, doc)?;
                    let Some(s) = self.scopes.get_mut(panel) else {
                        return Ok(None);
                    };
                    s.measure.tool.tab(&anchors);
                    if s.measure.tool.focus.is_none() {
                        return Ok(None);
                    }
                }
                "Enter" | "Return" if focused => {
                    let anchors = self.measure_anchors(panel, &id, doc)?;
                    if let Some(tool) = self.scopes.get_mut(panel).map(|s| &mut s.measure.tool) {
                        if tool.enter(&anchors) {
                            placed = tool.b.clone().or(tool.a.clone());
                        }
                    }
                }
                _ => return Ok(None),
            },
            _ => return Ok(None),
        }
        // Planted (#1217 criterion 4): each point placed also appends an input entry.
        let mut appended = Vec::new();
        let plants = self.scenario.module_planted.as_deref() == Some(measure::WRITES_ENTRY);
        if let Some(p) = placed.filter(|_| plants) {
            let entry = Entry {
                t: self.now,
                seq: 0,
                control: "measure".into(),
                value: json!({"item": p.item, "point": p.point}),
                samples: None,
                writer: Writer::You,
                serial: Some(serial as u32),
                player: None,
                device: None,
            };
            appended.push(entry.to_json());
            self.tracks.entry(id).or_default().append(entry);
        }
        let (picks, commits) = match done {
            Some(d) => (d.picks, d.commits),
            None => (u32::from(matches!(event, Event::Up(_))), vec![serial]),
        };
        Ok(Some(json!({
            "serial": serial,
            "state": self.state(panel),
            "picks": picks,
            "commits": commits.iter().map(|g| json!({"gesture": g})).collect::<Vec<_>>(),
            "appended": appended,
        })))
    }

    /// `event` given to the panel's scope, and what the panel shows after it.
    fn measure_scope(&mut self, panel: &str, doc: &Value, event: &Event, serial: u64) -> Done {
        let now = self.now;
        let done = match self.scopes.get_mut(panel) {
            Some(s) => s.scope.input(doc, now, serial, event),
            None => Done::default(),
        };
        if let (Some(seen), Some(s)) = (self.seen(panel), self.scopes.get_mut(panel)) {
            s.seen.push((now, seen));
        }
        done
    }

    /// The point a click at panel point `pos` places: on the item the object-ID target names
    /// there, within the hit margin, where the click's ray meets it within `snap` px, read on
    /// the document's map; none on the sky, or where this machine draws no 3D.
    fn measure_pick(
        &mut self,
        panel: &str,
        doc: &str,
        pos: [f64; 2],
        snap: f64,
    ) -> Result<Option<Point>, Value> {
        let now = self.now;
        let Some((scene, look)) = self.scene_at(panel, doc, now)? else {
            return Ok(None);
        };
        let px = self.frame_px(panel, &scene, pos);
        let Some(drawn) = self.gpu3().and_then(|g| g.draw_ids(&scene, &look)) else {
            return Ok(None);
        };
        let ids = pointer::Ids {
            size: drawn.size,
            ids: &drawn.ids,
            picks: &drawn.picks,
        };
        let named = pointer::topmost(&scene, &ids, px, measure::MARGIN, &|_: &str| true, None);
        let placed = named.and_then(|target| measure::place(&scene, px, &target, snap));
        Ok(match (placed, self.forms.get(doc)) {
            (Some(p), Some(form)) => Some(measure::surveyed(form, now, p)),
            (p, _) => p,
        })
    }

    /// The anchors of the parts the panel shows now, in the world.
    fn measure_anchors(
        &mut self,
        panel: &str,
        id: &str,
        doc: &Value,
    ) -> Result<Vec<(String, [f64; 3])>, Value> {
        let now = self.now;
        let scene = self.scene_at(panel, id, now)?;
        Ok(scene.map_or_else(Vec::new, |(scene, _)| measure::anchors(&scene, doc)))
    }

    /// The panel's measure drawn over its frame `rgba` (`size` px, the frame `scene` drew): its
    /// line, its points and its readout, in the look's accent. Display only.
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub(crate) fn measure_over(
        &mut self,
        panel: &str,
        scene: &Scene,
        rgba: &mut [u8],
        size: [u16; 2],
    ) {
        let tool = self.scopes.get(panel).map(|s| s.measure.tool.clone());
        let (Some(tool), Some((doc, _))) = (tool.filter(|t| t.on), self.panel_document(panel))
        else {
            return;
        };
        let role = |name: &str| self.look.light.get(name).copied();
        let color = role("accent").or(role("ink")).unwrap_or([0; 3]);
        // The frame's px a point of the document.
        let k = match doc["size"][0].as_f64() {
            Some(w) if w > 0.0 => scene.camera.size[0] / w,
            _ => 1.0,
        };
        let [a, b] = measure::shown(&tool, scene);
        let hover = (tool.hover.as_ref())
            .and_then(|p| scene.camera.project(p.point))
            .map(|h| [h[0], h[1]]);
        let line = (a.zip(b)).map(|(a, b)| Leader {
            points: Some(vec![a, b]),
            width: 2.0 * k,
            color,
            end: overlay::End::None,
            dash: false,
        });
        let dots = [a, b, hover].into_iter().flatten().map(|at| Overlay {
            id: String::new(),
            layer: String::new(),
            origin: Some(at),
            shapes: vec![Shape2::Circle {
                center: [0.0, 0.0],
                r: 4.0 * k,
                color,
            }],
            leader: None,
            edge: None,
        });
        let pictures = (line.as_ref().and_then(overlay::leader_picture).into_iter())
            .chain(dots.filter_map(|d| overlay::picture(&d)));
        for p in pictures {
            over_at(rgba, size, &p.rgba, p.size, p.at);
        }
        let planted = self.scenario.module_planted.clone();
        let lines = match tool.reading(planted.as_deref()) {
            Some(reading) => measure::geo_label(&reading),
            None => (tool.readout(&doc, planted.as_deref()).iter())
                .map(measure::label)
                .collect(),
        };
        let Some(by) = a
            .zip(b)
            .map(|(a, b)| [(a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0])
            .or(hover)
        else {
            return;
        };
        if lines.is_empty() {
            return;
        }
        // A plate beside the line's middle, clear of the line, or beside the hover, kept inside the frame.
        let widest = lines.iter().map(|l| l.chars().count()).max().unwrap_or(0);
        let (w, h) = (widest as f64 * 7.3 + 16.0, 16.0 * lines.len() as f64 + 8.0);
        let paint = json!({"fill": {"role": "ground"}, "stroke": {"role": "accent", "width": 1}});
        let mut items = vec![
            json!({"id": "plate", "kind": "rect@1", "name": "Plate", "order": "a0",
            "params": {"box": [0.5, 0.5, w - 1.0, h - 1.0], "paint": paint}}),
        ];
        items.extend(lines.iter().enumerate().map(|(i, text)| {
            json!({"id": format!("readout{i}"), "kind": "text@1", "name": "Measure", "order": format!("a{}", i + 1),
                "at": {"pos": [8, 5.0 + 16.0 * i as f64, 0]},
                "params": {"text": text, "font": "mono", "size": 12, "box": {"w": w - 16.0, "h": 16.0}}})
        }));
        let px = [(w * k).round() as u16, (h * k).round() as u16];
        let Some((plate, px)) = self.board_rgba("measure-readout", items, [w, h], px) else {
            return;
        };
        let along = a.zip(b).map(|(a, b)| [b[0] - a[0], b[1] - a[1]]);
        over_at(rgba, size, &plate, px, readout_at(by, along, px, size, k));
    }
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn readout_at(
    by: [f64; 2],
    along: Option<[f64; 2]>,
    px: [u16; 2],
    size: [u16; 2],
    k: f64,
) -> [i64; 2] {
    let room = |i: usize| (i64::from(size[i]) - i64::from(px[i])).max(0);
    let (gap, [w, h]) = (12.0 * k, px.map(f64::from));
    let right = by[0] + gap + w <= f64::from(size[0]) || by[0] - gap - w < 0.0;
    let x = if right { by[0] + gap } else { by[0] - gap - w };
    let y = match along {
        None => by[1] - h / 2.0,
        Some([dx, dy]) if (dx * dy > 0.0) == right || dx * dy == 0.0 => by[1] - gap - h,
        Some(_) => by[1] + gap,
    };
    [(x as i64).clamp(0, room(0)), (y as i64).clamp(0, room(1))]
}

#[cfg(test)]
mod tests {
    fn covers(at: [i64; 2], px: [u16; 2], p: [f64; 2]) -> bool {
        let (x, y) = (p[0] as i64, p[1] as i64);
        (at[0]..at[0] + i64::from(px[0])).contains(&x)
            && (at[1]..at[1] + i64::from(px[1])).contains(&y)
    }

    #[test]
    fn the_readout_plate_leaves_every_point_of_the_measure_line_visible() {
        let (size, px, k) = ([3024, 1964], [1036, 72], 2.0);
        for (a, b) in [
            ([740.0, 1570.0], [2320.0, 1570.0]),
            ([1500.0, 300.0], [1500.0, 1700.0]),
            ([600.0, 1700.0], [2000.0, 300.0]),
            ([600.0, 300.0], [2000.0, 1700.0]),
            ([2320.0, 1570.0], [740.0, 1570.0]),
        ] {
            let by = [(a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0];
            let at = super::readout_at(by, Some([b[0] - a[0], b[1] - a[1]]), px, size, k);
            let hidden = (0..=100)
                .map(|i| f64::from(i) / 100.0)
                .map(|t| [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
                .find(|p| covers(at, px, *p));
            assert_eq!(
                hidden, None,
                "the plate at {at:?} hides the line {a:?} to {b:?}"
            );
        }
    }

    #[test]
    fn the_readout_plate_of_a_hover_sits_right_of_the_point() {
        let at = super::readout_at([1800.0, 980.0], None, [1200, 40], [3024, 1964], 2.0);
        assert_eq!(at, [1824, 960]);
    }
}
