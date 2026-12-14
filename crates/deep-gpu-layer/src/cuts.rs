use std::borrow::Cow;

use deep_canvas_motion::shots;
use serde_json::Value;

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
}
