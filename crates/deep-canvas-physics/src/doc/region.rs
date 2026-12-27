use serde_json::{Map, Value};

use super::{join, Reader};

#[derive(Clone, Debug, PartialEq)]
pub enum Region {
    Box { center: [f64; 3], half: [f64; 3] },
    Sphere { center: [f64; 3], radius: f64 },
}

impl Reader {
    pub(super) fn region(&mut self, f: &Map<String, Value>, p: &str) -> Option<Region> {
        let r = f.get("region")?;
        let rp = join(p, "region");
        let m = &self.obj(r, &rp, &["box", "sphere"]);
        if let Some(b) = m.get("box") {
            let bm = &self.obj(b, &join(&rp, "box"), &["center", "half"]);
            Some(Region::Box {
                center: self.vec3(bm, "center", &join(&rp, "box"), [0.0; 3]),
                half: self.vec3(bm, "half", &join(&rp, "box"), [0.5; 3]),
            })
        } else if let Some(s) = m.get("sphere") {
            let sm = &self.obj(s, &join(&rp, "sphere"), &["center", "radius"]);
            Some(Region::Sphere {
                center: self.vec3(sm, "center", &join(&rp, "sphere"), [0.0; 3]),
                radius: self.num(sm, "radius", &join(&rp, "sphere"), 0.5, 0.0, f64::MAX),
            })
        } else {
            None
        }
    }
}
