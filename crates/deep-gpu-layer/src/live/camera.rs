use deep_canvas::camera::Offsets;
use serde_json::Value;

pub(super) const MOVED_SHAPES: &str =
    "camera is {session, azimuth}, {session, pan: [dx, dy]} or {session, zoom, at: [x, y]}";

#[derive(Clone, Copy)]
pub(super) enum Moved {
    Azimuth(f64),
    Pan([f64; 2]),
    Zoom(f64, [f64; 2]),
}

impl Moved {
    pub(super) fn read(c: &Value) -> Option<Moved> {
        let xy = |v: &Value| Some([v.get(0)?.as_f64()?, v.get(1)?.as_f64()?]);
        let zoom = c["zoom"].as_f64().filter(|z| z.is_finite() && *z > 0.0);
        match (c["azimuth"].as_f64(), xy(&c["pan"]), zoom, xy(&c["at"])) {
            (Some(a), None, None, None) => Some(Moved::Azimuth(a)),
            (None, Some(by), None, None) => Some(Moved::Pan(by)),
            (None, None, Some(z), Some(at)) => Some(Moved::Zoom(z, at)),
            _ => None,
        }
    }
}

pub(super) struct Camera {
    offsets: Offsets,
    flat_pose: [f64; 3],
}

impl Default for Camera {
    fn default() -> Self {
        Camera {
            offsets: Offsets::default(),
            flat_pose: [0.0, 0.0, 1.0],
        }
    }
}

impl Camera {
    pub(super) fn moved(&mut self, by: Moved) {
        let p = &mut self.flat_pose;
        match by {
            Moved::Azimuth(a) => self.offsets.azimuth += a,
            Moved::Pan(d) => {
                p[0] += d[0];
                p[1] += d[1];
            }
            Moved::Zoom(f, at) => {
                p[0] = at[0] - f * (at[0] - p[0]);
                p[1] = at[1] - f * (at[1] - p[1]);
                p[2] *= f;
            }
        }
    }

    pub(super) fn flat_pose(&self) -> [f64; 3] {
        self.flat_pose
    }

    pub(super) fn offsets(&self, flat_page_size: Option<&Value>) -> Offsets {
        let Some(size) = flat_page_size else {
            return self.offsets;
        };
        let [x, y, zoom] = self.flat_pose;
        let centre = |i: usize| size[i].as_f64().unwrap_or(0.0) / 2.0;
        Offsets {
            zoom,
            pan: [
                (centre(0) * (1.0 - zoom) - x) / zoom,
                (centre(1) * (1.0 - zoom) - y) / zoom,
                0.0,
            ],
            ..self.offsets
        }
    }
}

pub(super) fn camera_moves(doc: &Value) -> bool {
    let Some(cam) = doc["camera"].as_str() else {
        return false;
    };
    let prefix = format!("items/{cam}/");
    doc["channels"].as_object().is_some_and(|c| {
        c.values().any(|ch| {
            ch["target"]
                .as_str()
                .is_some_and(|t| t.starts_with(&prefix))
        })
    })
}
