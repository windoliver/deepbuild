use deep_canvas::camera::Vec3;
use deep_canvas::ops::{cos, rad, sin};
use serde_json::Value;

use super::{apply, matmul, origin, vec3, Affine3, Items};

pub(crate) fn pivot_of(item: &Value) -> Option<Vec3> {
    vec3(item.get("at").and_then(|a| a.get("pivot")))
}

pub(crate) fn local_of(pos: Vec3, rot: Vec3, sc: Vec3, extra_scale: Vec3) -> Affine3 {
    let (cx, sx) = (cos(rad(rot[0])), sin(rad(rot[0])));
    let (cy, sy) = (cos(rad(rot[1])), sin(rad(rot[1])));
    let (cz, sz) = (cos(rad(rot[2])), sin(rad(rot[2])));
    let r = [
        [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
        [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
        [-sy, cy * sx, cy * cx],
    ];
    let s = [
        sc[0] * extra_scale[0],
        sc[1] * extra_scale[1],
        sc[2] * extra_scale[2],
    ];
    let mut m = [[0.0; 4]; 3];
    for i in 0..3 {
        for j in 0..3 {
            m[i][j] = r[i][j] * s[j];
        }
        m[i][3] = pos[i];
    }
    m
}

pub(super) fn world(items: &Items<'_>, id: &str) -> Affine3 {
    world_moved(items, id, None)
}

pub(crate) fn world_moved(items: &Items<'_>, id: &str, pos: Option<Vec3>) -> Affine3 {
    if let Some(m) = items.held.get(id) {
        return *m;
    }
    let Some((item, mut m)) = items.placed(id) else {
        return [
            [1.0, 0.0, 0.0, 0.0],
            [0.0, 1.0, 0.0, 0.0],
            [0.0, 0.0, 1.0, 0.0],
        ];
    };
    if let (Some(p), Some((own, _, _))) = (pos, items.at_of(id)) {
        (0..3).for_each(|r| m[r][3] += p[r] - own[r]);
    }
    if items.holds.ends_chain(id) {
        return items.holds.in_world(m);
    }
    let mut seen: Vec<&str> = Vec::new();
    let mut at = item.get("parent").and_then(Value::as_str);
    while let Some(p) = at {
        if p == id || seen.contains(&p) {
            break;
        }
        let Some((parent, local)) = items.placed(p) else {
            if let Some(a) = items.assemblies.get(p) {
                m = matmul(a, &m);
            }
            break;
        };
        m = matmul(&local, &m);
        if items.holds.ends_chain(p) {
            return items.holds.in_world(m);
        }
        seen.push(p);
        at = parent.get("parent").and_then(Value::as_str);
    }
    m
}

pub(crate) fn anchor_point(items: &Items<'_>, handle: &str) -> Option<Vec3> {
    let (id, anchor) = match handle.split_once('#') {
        Some((id, a)) => (id, Some(a)),
        None => (handle, None),
    };
    if !items.contains_key(id) {
        return None;
    }
    let m = world(items, id);
    let shown = |p| items.holds.shown_at(id, p);
    match anchor {
        None => Some(shown(origin(&m))),
        Some(a) => {
            let local = items
                .get(id)?
                .pointer(&format!("/anchors/{a}/pos"))
                .and_then(|v| vec3(Some(v)))?;
            Some(shown(apply(&m, local)))
        }
    }
}
