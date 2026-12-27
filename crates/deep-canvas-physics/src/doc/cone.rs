use deep_canvas::ops;
use serde_json::{Map, Value};

use super::{join, JointKind, Reader};

#[derive(Clone, Debug, PartialEq)]
pub struct Cone {
    pub swing: Option<[f64; 2]>,
    pub twist: Option<[f64; 2]>,
    pub damping: f64,
    pub friction: f64,
}

impl Reader {
    pub(super) fn cone(
        &mut self,
        j: &Map<String, Value>,
        p: &str,
        kind: JointKind,
    ) -> Option<Cone> {
        let swing = self.pair(j, "swing", p, 0.0, 180.0);
        let twist = self.pair(j, "twist", p, -180.0, 180.0);
        let damping = self.num(j, "damping", p, 0.0, 0.0, f64::MAX);
        let friction = self.num(j, "friction", p, 0.0, 0.0, f64::MAX);
        if swing.is_none() && twist.is_none() && damping == 0.0 && friction == 0.0 {
            return None;
        }
        let turns = matches!(kind, JointKind::Ball | JointKind::Hinge);
        let mut foreign = Vec::new();
        if kind != JointKind::Ball {
            foreign.extend([
                ("swing", "a ball joint's only"),
                ("twist", "a ball joint's only"),
            ]);
        }
        if !turns {
            foreign
                .extend(["damping", "friction"].map(|k| (k, "a ball joint's or a hinge's only")));
        }
        foreign.retain(|(k, _)| j.contains_key(*k));
        for (key, whose) in &foreign {
            let what = format!("{p}/{key} is {whose}");
            self.refuse("out_of_range", join(p, key), &j[*key], what);
        }
        if !foreign.is_empty() {
            return None;
        }
        if let Some([lo, hi]) = twist.filter(|[lo, hi]| lo > hi) {
            let what = format!("{p}/twist has min {lo} above max {hi}");
            self.refuse("out_of_range", join(p, "twist"), &j["twist"], what);
        }
        Some(Cone {
            swing,
            twist,
            damping,
            friction,
        })
    }

    pub(super) fn quat_target(&mut self, m: &Map<String, Value>, p: &str) -> Option<[f64; 4]> {
        let v = m.get("target").filter(|t| t.is_array())?;
        let q: Option<Vec<f64>> = v.as_array()?.iter().map(Value::as_f64).collect();
        match q {
            Some(q) if q.len() == 4 && q.iter().map(|x| x * x).sum::<f64>() > 0.0 => {
                let n = ops::sqrt(q.iter().map(|x| x * x).sum::<f64>());
                Some([q[0] / n, q[1] / n, q[2] / n, q[3] / n])
            }
            _ => {
                let what = format!(
                    "{p}/target must be a number, a channel path or a quaternion [x, y, z, w]"
                );
                self.refuse("out_of_range", join(p, "target"), v, what);
                None
            }
        }
    }

    fn pair(
        &mut self,
        j: &Map<String, Value>,
        key: &str,
        p: &str,
        lo: f64,
        hi: f64,
    ) -> Option<[f64; 2]> {
        let v = j.get(key)?;
        let a: Option<Vec<f64>> = v
            .as_array()
            .and_then(|a| a.iter().map(Value::as_f64).collect());
        match a {
            Some(a) if a.len() == 2 && a.iter().all(|x| *x >= lo && *x <= hi) => Some([a[0], a[1]]),
            _ => {
                let what = format!("{p}/{key} must be two angles in degrees from {lo} to {hi}");
                self.refuse("out_of_range", join(p, key), v, what);
                None
            }
        }
    }
}
