use std::borrow::Cow;

use deep_canvas_motion::eval::Validity;
use deep_canvas_motion::program::{self, Program};
use deep_canvas_motion::shots::{self, At, Kind, Pose, Transition};
use serde_json::{json, Map, Value};

use crate::view3d::FLICKS_PER_SECOND;
use crate::view3d_args::Args;
use crate::Planted;

pub(crate) struct Cuts {
    unposed: Option<Value>,
    t: i64,
    pub(crate) half_shutter: i64,
    planted: Option<Planted>,
}

impl Cuts {
    pub(crate) fn pose(doc: Value, t: i64, planted: Option<Planted>, args: &Args) -> (Value, Cuts) {
        let fps = args.fps as f64;
        let s = args
            .look
            .blur
            .as_ref()
            .map_or(0.5 / fps, |b| b.shutter_s(fps));
        let half_shutter = (s * FLICKS_PER_SECOND as f64 / 2.0).round() as i64;
        let posed = shots::posed(&doc, t);
        let cuts = |unposed| Cuts {
            unposed,
            t,
            half_shutter,
            planted,
        };
        match posed {
            Some(posed) => (posed, cuts(Some(doc))),
            None => (doc, cuts(None)),
        }
    }

    pub(crate) fn at<'a>(&self, frame: i64, at: i64, framed: &'a Value) -> (Cow<'a, Value>, i64) {
        let shutter = frame == self.t && at != self.t;
        let own_time = match self.planted {
            Some(Planted::ShutterZeroesMotion) if shutter => {
                return (Cow::Borrowed(framed), self.t)
            }
            Some(Planted::ShutterSamplesOutgoingCamera) => {
                shutter && (at - self.t).abs() != self.half_shutter
            }
            Some(Planted::VelocityOpenOutgoingCamera) => {
                shutter && at == self.t - self.half_shutter
            }
            _ => false,
        };
        let posed = match &self.unposed {
            Some(doc) if own_time => shots::posed(doc, at),
            Some(doc) if (frame, at) != (self.t, self.t) => shots::posed_in(doc, frame, at),
            _ => None,
        };
        (posed.map_or(Cow::Borrowed(framed), Cow::Owned), at)
    }

    pub(crate) fn sides(&self, composed: &Value, wanted: bool) -> Vec<(String, Value)> {
        match &self.unposed {
            Some(doc) if wanted && doc.get("transitions").is_some() => {
                self.sides_of(doc, composed).unwrap_or_default()
            }
            _ => Vec::new(),
        }
    }

    fn sides_of(&self, doc: &Value, composed: &Value) -> Option<Vec<(String, Value)>> {
        let program = Program::compile(doc.as_object()?).ok()?;
        let plan = program.shots.as_deref()?;
        let t = self.t;
        let blends = |w: &&Transition| !matches!(w.kind, Kind::Cut | Kind::Whip { .. });
        let tr = (plan.transitions.iter()).find(|w| w.start <= t && t < w.end && blends(w))?;
        let mut state = program.state();
        program.evaluate(t, Validity::Full, &mut state);
        let keyed = |c: usize| plan.keyed_pose(c, &program, &state);
        let at = At {
            reduced: false,
            planted: program::Planted::None,
            indexed: None,
            keyed: &keyed,
        };
        [tr.from, tr.to]
            .into_iter()
            .map(|i| {
                let id = &plan.cameras[plan.shots[i].camera].id;
                let mut side = composed.clone();
                side["camera"] = json!(id);
                let params = side.pointer_mut(&format!("/items/{id}/params"))?;
                posed_into(params.as_object_mut()?, &plan.side(i, t, &at));
                Some((plan.shots[i].id.clone(), side))
            })
            .collect()
    }
}

fn posed_into(params: &mut Map<String, Value>, pose: &Pose) {
    for k in ["orbit", "view_width", "kick"] {
        params.remove(k);
    }
    if !pose.flat {
        params.insert("position".into(), json!(pose.position));
    }
    params.insert("target".into(), json!(pose.target));
    params.insert("roll".into(), json!(pose.roll));
    if !pose.perspective() {
        params.insert("view_width".into(), json!(pose.view_width));
    } else if !deep_canvas::lens::sets_focal_length(params.get("lens")) {
        params.insert("fov".into(), json!(pose.fov));
    }
}
