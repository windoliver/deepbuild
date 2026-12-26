use serde_json::{json, Map, Value};

use super::{goes, Scope};
use crate::camera::{Offsets, Pose, Refused, Rig, Spec};
use crate::document::{entries_in, member};
use crate::kinds::with_defaults;

pub fn flat_camera(params: &Map<String, Value>) -> Option<([f64; 2], f64)> {
    let target = params.get("target")?;
    let target = [target.get(0)?.as_f64()?, target.get(1)?.as_f64()?];
    let view_width = params.get("view_width")?.as_f64().filter(|w| *w > 0.0)?;
    (params.get("projection")? == "orthographic").then_some((target, view_width))
}

fn read(params: &Map<String, Value>, path: &str) -> Result<(Spec, Rig), Refused> {
    let spec = Spec::read(&with_defaults("camera@1", params), path)?;
    let rig = spec.rig(path)?;
    Ok((spec, rig))
}

fn drawn_through(params: &Map<String, Value>) -> Result<Option<(Spec, Rig)>, Refused> {
    let (spec, rig) = read(params, "camera/params")?;
    let drawn = !rig.flat || flat_camera(params).is_some();
    Ok(drawn.then_some((spec, rig)))
}

pub(super) fn camera_of(doc: &Value, panel: [f64; 4]) -> Result<(Spec, Rig), Refused> {
    let camera = member(doc, "camera")
        .and_then(Value::as_str)
        .and_then(|id| member(doc, "items")?.get(id))
        .filter(|c| member(c, "kind").and_then(Value::as_str) == Some("camera@1"));
    if let Some(camera) = camera {
        let params = member(camera, "params").and_then(Value::as_object);
        if let Some(seen) = drawn_through(params.unwrap_or(&Map::new()))? {
            return Ok(seen);
        }
    }
    let [wide, high] = size_of(doc).unwrap_or([panel[2], panel[3]]);
    let mut page = Map::new();
    page.insert("projection".into(), json!("orthographic"));
    page.insert("target".into(), json!([wide / 2.0, high / 2.0, 0.0]));
    page.insert("view_width".into(), json!(wide));
    read(&page, "size")
}

pub fn roams(doc: &Value) -> bool {
    let jumps = || entries_in(member(doc, "controls")).any(|(_, control)| goes(control));
    camera_of(doc, [0.0; 4])
        .is_ok_and(|(spec, rig)| rig.flat && (spec.user.pan_edge.is_some() || jumps()))
}

pub(super) fn size_of(doc: &Value) -> Option<[f64; 2]> {
    let side = |i: usize| member(doc, "size")?.get(i)?.as_f64().filter(|s| *s > 0.0);
    Some([side(0)?, side(1)?])
}

pub fn turned_flat(
    doc: &Value,
    panel: [f64; 4],
    posed: Option<&Map<String, Value>>,
    offsets: &Offsets,
) -> Option<Pose> {
    let posed = posed.map(drawn_through).transpose().ok()?.flatten();
    let (spec, rig) = posed.or_else(|| camera_of(doc, panel).ok())?;
    rig.flat.then(|| spec.pose(&rig, offsets))
}

impl Scope {
    pub fn shot_camera(&mut self, posed: Option<&Map<String, Value>>) -> Result<(), Refused> {
        if let Some(seen) = posed.map(drawn_through).transpose()?.flatten() {
            (self.spec, self.rig) = seen;
        }
        Ok(())
    }

    pub(super) fn user_json(&self) -> Value {
        let Offsets {
            azimuth,
            elevation,
            zoom,
            pan,
            turn,
        } = self.offsets;
        json!({"azimuth": azimuth, "elevation": elevation, "zoom": zoom, "pan": pan, "turn": turn})
    }

    pub fn seen(&self) -> Option<Value> {
        let (playhead, rate) = (self.view.playhead, self.view.rate);
        let steered = self.moved() || playhead.is_some() || rate.is_some();
        steered.then(|| {
            json!({"camera": {"user": self.user_json()},
                "view": {"playhead": playhead, "rate": rate}})
        })
    }

    pub fn steered(&self) -> Option<Offsets> {
        (self.rig.flat && self.moved()).then_some(self.offsets)
    }

    pub fn turned_on(&self, doc: &Value, posed: Option<&Map<String, Value>>) -> Option<Pose> {
        turned_flat(doc, self.panel, posed, &self.steered()?)
    }

    pub fn page_width(&self) -> f64 {
        let over = self.size.filter(|_| !self.rig.flat);
        over.map_or_else(|| self.pose().view_width, |[wide, _]| wide)
    }

    pub fn over_scene(&self, at: [f64; 2]) -> [f64; 2] {
        let drawn = self.drawn();
        [0, 1].map(|i| (at[i] - drawn[i]) * self.page_width() / drawn[2])
    }

    pub fn region(&self) -> Option<[f64; 4]> {
        let (pose, rect, drawn) = (self.pose(), self.rect(), self.drawn());
        let long = |px: f64| pose.view_width * px / drawn[2];
        pose.flat.then(|| {
            [
                pose.target[0] - pose.view_width / 2.0 - long(drawn[0] - rect[0]),
                pose.target[1] - long(drawn[3]) / 2.0 - long(drawn[1] - rect[1]),
                pose.view_width * (rect[2] / drawn[2]),
                long(rect[3]),
            ]
        })
    }
}
