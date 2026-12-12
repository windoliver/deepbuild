use deep_canvas::camera::Vec3;
use deep_canvas::ops::{rad, tan};
use serde_json::Value;

use super::{local_of, pivot_of, Affine3};

pub(super) fn pivoted(mut m: Affine3, item: &Value) -> Affine3 {
    if let Some(p) = pivot_of(item) {
        for row in &mut m {
            row[3] -= row[0] * p[0] + row[1] * p[1] + row[2] * p[2];
        }
    }
    m
}

pub(super) fn sheared(mut m: Affine3, rot: Vec3, sc: Vec3, item: &Value) -> Affine3 {
    let Some(deg) = item
        .pointer("/at/shear")
        .and_then(Value::as_f64)
        .filter(|d| *d != 0.0 && d.is_finite())
    else {
        return m;
    };
    let k = tan(rad(deg));
    let r = local_of([0.0; 3], rot, [1.0; 3], [1.0; 3]);
    for (row, turned) in m.iter_mut().zip(&r) {
        row[1] += k * sc[1] * turned[0];
    }
    m
}

pub(super) fn adjusted_local(item: &Value, pos: Vec3, rot: Vec3, sc: Vec3) -> Affine3 {
    pivoted(
        sheared(local_of(pos, rot, sc, [1.0; 3]), rot, sc, item),
        item,
    )
}
