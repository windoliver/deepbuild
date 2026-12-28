use deep_canvas::camera::{add, length, scale, sub, Vec3};
use serde_json::Value;

use super::{bad, vec3};
use crate::doc::Refused;

#[derive(Clone, Debug, PartialEq)]
pub struct Path(Vec<(f64, Vec3)>);

impl Path {
    pub(super) fn of(v: &Value, path: &str) -> Result<Path, Refused> {
        let mut out: Vec<(f64, Vec3)> = Vec::new();
        for (i, v) in v.as_array().into_iter().flatten().enumerate() {
            let p = vec3(v, &format!("{path}/{i}"))?;
            let run = out.last().map_or(0.0, |(run, q)| run + length(sub(p, *q)));
            if out.last().is_none_or(|(before, _)| run > *before) {
                out.push((run, p));
            }
        }
        match out.last() {
            Some((run, _)) if *run > 0.0 => Ok(Path(out)),
            _ => bad(path),
        }
    }

    pub(super) fn at(&self, u: f64) -> Vec3 {
        let end = self.0.len() - 1;
        let want = u.clamp(0.0, 1.0) * self.0[end].0;
        let i = self.0.partition_point(|p| p.0 <= want).clamp(1, end);
        let ((a, from), (b, to)) = (self.0[i - 1], self.0[i]);
        add(from, scale(sub(to, from), (want - a) / (b - a)))
    }
}
