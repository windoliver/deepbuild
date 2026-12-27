use serde_json::{Map, Value};

use super::{join, JointKind, Reader};

#[derive(Clone, Debug, PartialEq)]
pub struct Latch {
    pub torque: f64,
    pub opens: [f64; 2],
}

impl Reader {
    pub(super) fn latch(
        &mut self,
        j: &Map<String, Value>,
        p: &str,
        kind: JointKind,
        kinematic: bool,
    ) -> Option<Latch> {
        let v = j.get("latch")?;
        let lp = join(p, "latch");
        let unheld = match kind {
            JointKind::Hinge if kinematic => {
                Some("a kinematic world loads no hinge, so its latch could never give")
            }
            JointKind::Hinge if j.get("articulated") == Some(&Value::Bool(true)) => {
                Some("an articulated hinge has no lock whose torque could pass the latch's; leave it separate to latch it")
            }
            JointKind::Hinge if !j.contains_key("limits") => {
                Some("a latch holds the hinge's limits until it gives, and this hinge has none")
            }
            JointKind::Hinge => None,
            _ => Some("only a hinge takes a latch"),
        };
        if let Some(why) = unheld {
            self.refuse("out_of_range", lp, v, format!("{p}/latch: {why}"));
            return None;
        }
        let m = &self.obj(v, &lp, &["torque", "opens"]);
        for key in ["torque", "opens"] {
            if !m.contains_key(key) {
                let what = format!("{lp} needs its {key}");
                self.refuse("physics.missing_field", join(&lp, key), &Value::Null, what);
            }
        }
        let op = join(&lp, "opens");
        let o = &self.obj(m.get("opens").unwrap_or(&Value::Null), &op, &["min", "max"]);
        let [min, max] = ["min", "max"].map(|k| self.num(o, k, &op, 0.0, -180.0, 180.0));
        if min > max {
            let what = format!("{op} has min {min} above max {max}");
            self.refuse("out_of_range", op, &m["opens"], what);
        }
        Some(Latch {
            torque: self.num(m, "torque", &lp, 0.0, 0.0, f64::MAX),
            opens: [min, max],
        })
    }
}
