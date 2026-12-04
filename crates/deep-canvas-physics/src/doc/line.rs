use serde_json::{Map, Value};

use super::{join, Reader};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Line {
    pub stall: f64,
    pub free_speed: f64,
}

impl Reader {
    pub(super) fn line(&mut self, m: &Map<String, Value>, p: &str) -> Option<Line> {
        let (stall, free) = (m.get("stall"), m.get("free_speed"));
        if stall.is_none() && free.is_none() {
            return None;
        }
        if let (None, Some(v)) | (Some(v), None) = (stall, free) {
            let missing = if stall.is_none() {
                "stall"
            } else {
                "free_speed"
            };
            let what = format!("{p} writes one of stall and free_speed without the other");
            self.refuse("out_of_range", join(p, missing), v, what);
            return None;
        }
        let at = |r: &mut Self, key| r.num(m, key, p, 1.0, f64::MIN_POSITIVE, f64::MAX);
        Some(Line {
            stall: at(self, "stall"),
            free_speed: at(self, "free_speed"),
        })
    }
}
