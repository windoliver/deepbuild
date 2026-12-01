use serde_json::{Map, Value};

use super::super::member;

pub(super) fn curve_points(items: &Map<String, Value>, v: &Value) -> Option<Vec<[f64; 3]>> {
    let list = match v {
        Value::String(id) => member(items.get(id)?, "params")
            .and_then(|p| member(p, "points"))?
            .as_array()?,
        Value::Array(list) => list,
        _ => return None,
    };
    let points: Option<Vec<[f64; 3]>> = list
        .iter()
        .map(|p| {
            let a = p.as_array().filter(|a| a.len() == 3)?;
            Some([a[0].as_f64()?, a[1].as_f64()?, a[2].as_f64()?])
        })
        .collect();
    points.filter(|p| p.len() >= 2)
}

pub(super) fn along_at(points: &[[f64; 3]], s: f64) -> ([f64; 3], f64) {
    let mut left = s.max(0.0);
    for (k, w) in points.windows(2).enumerate() {
        let d = [w[1][0] - w[0][0], w[1][1] - w[0][1], w[1][2] - w[0][2]];
        let len = crate::ops::sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
        if left <= len || k + 2 == points.len() {
            let f = if len > 0.0 {
                (left / len).min(1.0)
            } else {
                0.0
            };
            let yaw = crate::ops::deg(crate::ops::atan2(-d[2], d[0]));
            return (
                [w[0][0] + d[0] * f, w[0][1] + d[1] * f, w[0][2] + d[2] * f],
                yaw,
            );
        }
        left -= len;
    }
    (points[0], 0.0)
}

pub(super) fn polyline_length(points: &[[f64; 3]]) -> f64 {
    points
        .windows(2)
        .map(|w| {
            let d = [w[1][0] - w[0][0], w[1][1] - w[0][1], w[1][2] - w[0][2]];
            crate::ops::sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2])
        })
        .sum()
}
