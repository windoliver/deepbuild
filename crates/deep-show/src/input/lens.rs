use deep_canvas::scope::Event;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::reading::{self, Open, Viewer};
use deep_canvas_scene3d::scene::{evaluate_with, Labels, Scene};
use serde_json::{json, Value};

use crate::hub::Hub;
use crate::points::Gesture;

const SMALLEST_TEXT: f64 = 11.0;

pub(crate) fn stops(doc: &Value) -> Vec<(String, usize)> {
    let lensed = reading::texts(doc).into_iter().filter(|t| t.lensed);
    lensed
        .flat_map(|t| {
            (1..=t.blocks().len())
                .map(move |n| (t.item.clone(), n))
                .collect::<Vec<_>>()
        })
        .collect()
}

pub(crate) fn shown_in(viewer: &Viewer, state: &mut Value) {
    if let Some((item, block)) = &viewer.focus {
        state["focus"] = json!(reading::block_id(item, *block));
    }
}

impl Hub<'_> {
    pub(crate) fn smallest_text(&self) -> f64 {
        let sizes = self.look.sizes.as_ref();
        sizes
            .and_then(|s| s.text.values().map(|r| r.size).reduce(f64::min))
            .unwrap_or(SMALLEST_TEXT)
    }

    pub(crate) fn lens_scene(&self, form: &Value, t: i64) -> Option<Scene> {
        let look = Look3::from_roles(self.look.light.clone());
        let evidence = self.scenario.evidence.clone();
        let read = move |sha: &str| crate::evidence::read(&evidence, sha);
        evaluate_with(form, t, &look, &mut Labels::new(), &read).ok()
    }

    pub(crate) fn lens_open(&self, panel: &str, form: &Value, t: i64) -> Option<Open> {
        let viewer = self.scopes.get(panel).map(|s| s.lens.clone())?;
        if viewer == Viewer::default() || stops(form).is_empty() {
            return None;
        }
        let scene = self.lens_scene(form, t)?;
        reading::open(form, &scene, &viewer, self.smallest_text())
    }

    pub(crate) fn lens_into(&self, panel: &str, form: &mut Value, t: i64) -> Option<Value> {
        if reading::texts(form).is_empty() {
            return None;
        }
        let row = self.lens_open(panel, form, t).map(|open| open.row());
        if let (Some(row), Some(map)) = (&row, form.as_object_mut()) {
            map.insert(reading::MEMBER.into(), row.clone());
        }
        Some(row.unwrap_or(Value::Null))
    }

    pub(crate) fn lens_input(
        &mut self,
        panel: &str,
        doc: &Value,
        event: &Event,
        g: &Gesture,
        serial: u64,
    ) -> Option<Value> {
        let stops = stops(doc);
        if stops.is_empty() {
            return None;
        }
        let closes = matches!(event, Event::Key { key, .. } if key == "Escape")
            && self.lens_open(panel, doc, self.now).is_some();
        let s = self.scopes.get_mut(panel)?;
        let rect = s.scope.rect();
        let held = s.scope.focus.is_some();
        let at = s
            .lens
            .focus
            .as_ref()
            .and_then(|f| stops.iter().position(|b| b == f));
        let focus = match event {
            Event::Move(pos) => {
                let side = |k: usize| doc["size"][k].as_f64().filter(|v| *v > 0.0);
                let fit = match (side(0), side(1)) {
                    (Some(w), Some(h)) => (rect[2] / w).min(rect[3] / h),
                    _ => 1.0,
                };
                s.lens = Viewer {
                    pointer: Some([(pos[0] - rect[0]) / fit, (pos[1] - rect[1]) / fit]),
                    focus: None,
                };
                return None;
            }
            Event::Key {
                key, cmd: false, ..
            } => match (key.as_str(), g.mods[0], at) {
                ("Tab", false, Some(i)) if i + 1 < stops.len() => Some(stops[i + 1].clone()),
                ("Tab", false, Some(_)) => {
                    s.lens.focus = None;
                    return None;
                }
                ("Tab", true, Some(i)) => i.checked_sub(1).map(|i| stops[i].clone()),
                ("Tab", true, None) if !held => stops.last().cloned(),
                ("Escape", _, _) if closes => None,
                _ => return None,
            },
            _ => return None,
        };
        s.lens = Viewer {
            pointer: None,
            focus,
        };
        Some(
            json!({"serial": serial, "state": self.state(panel), "picks": 0, "commits": [], "appended": []}),
        )
    }

    pub(crate) fn lens_entered(&mut self, panel: &str, doc: &Value, event: &Event, g: &Gesture) {
        let tabbed = matches!(event, Event::Key { key, cmd: false, .. } if key == "Tab");
        let Some(s) = self.scopes.get_mut(panel).filter(|_| tabbed && !g.mods[0]) else {
            return;
        };
        let free = s.scope.focus.is_none() && s.picks.focused().is_none() && s.lens.focus.is_none();
        if let Some(first) = stops(doc).into_iter().next().filter(|_| free) {
            s.lens = Viewer {
                pointer: None,
                focus: Some(first),
            };
        }
    }
}
