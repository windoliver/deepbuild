//! Motion blur's helpers for `view3d` (#419; canvas primitives: Motion blur, Motion blur:
//! velocity): whether two evaluations draw the same, how far anything travels between two
//! sample times, and what the renderer's velocity target reads (deep_effects_render::velocity).

use std::collections::HashMap;

use deep_canvas_scene3d::scene::{Affine3, Scene, Shape, Solid};
pub use deep_effects_render::velocity::{motion, Pairing};

type V3 = [f64; 3];

fn apply(m: &Affine3, p: V3) -> V3 {
    [0, 1, 2].map(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3])
}

/// Whether two evaluations draw the same picture: their marks, camera and light. Readouts and
/// atlas pages are left out: a readout draws over the frame, never in it.
pub fn draws_same(a: &Scene, b: &Scene) -> bool {
    lit_same(a, b) && a.camera == b.camera
}

pub fn lit_same(a: &Scene, b: &Scene) -> bool {
    same_walls(a, b)
        && a.sun == b.sun
        && a.lights == b.lights
        && a.distributions == b.distributions
        && a.sky == b.sky
}

pub fn same_walls(a: &Scene, b: &Scene) -> bool {
    a.layers == b.layers && a.cutaway == b.cutaway
}

pub fn hold(scene: &mut Scene, at: &Scene, items: &[String]) {
    for layer in &mut scene.layers {
        for s in std::mem::take(&mut layer.solids) {
            if !items.contains(&s.id) {
                layer.solids.push(s);
            } else if layer.solids.iter().all(|held| held.id != s.id) {
                let own = at.layers.iter().flat_map(|l| &l.solids);
                (layer.solids).extend(own.filter(|o| o.id == s.id).cloned());
            }
        }
    }
}

/// The points a solid's travel is measured at, in its own space: its mesh's vertices, or its
/// unit shape's corners.
fn points(s: &Solid) -> Vec<V3> {
    match (&s.mesh, s.shape) {
        (Some(m), _) => m.positions.clone(),
        (None, Shape::Built(_)) => Vec::new(),
        (None, _) => (0..8)
            .map(|c| [c & 1, c & 2, c & 4].map(|b| if b == 0 { -0.5 } else { 0.5 }))
            .collect(),
    }
}

/// The most any solid's points, or the background far away, move on screen between evaluations
/// `a` and `b`, px, each seen through its own camera: a camera's move moves everything it shows.
pub fn travel(a: &Scene, b: &Scene) -> f64 {
    if a.cutaway != b.cutaway {
        return f64::INFINITY;
    }
    let (ca, cb) = (&a.camera, &b.camera);
    let far = if ca.perspective { 1e6 } else { ca.far };
    let [w, h] = ca.size;
    let mut most: f64 = 0.0;
    for (x, y) in [(0.0, 0.0), (w, 0.0), (0.0, h), (w, h), (w / 2.0, h / 2.0)] {
        if let Some(q) = cb.project(ca.unproject(x, y, far)) {
            most = most.max((q[0] - x).hypot(q[1] - y));
        }
    }
    let bs: HashMap<&str, &Solid> = b
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .map(|s| (s.id.as_str(), s))
        .collect();
    for sa in a.layers.iter().flat_map(|l| &l.solids) {
        let Some(sb) = bs.get(sa.id.as_str()) else {
            continue;
        };
        let (pa, pb) = (points(sa), points(sb));
        if pa.len() != pb.len() {
            // A topology change: the whole item counts as moving.
            return f64::INFINITY;
        }
        for (p, q) in pa.iter().zip(&pb) {
            let (Some(x), Some(y)) = (
                a.camera.project(apply(&sa.model, *p)),
                b.camera.project(apply(&sb.model, *q)),
            ) else {
                continue;
            };
            most = most.max((x[0] - y[0]).hypot(x[1] - y[1]));
        }
    }
    most
}

#[cfg(test)]
mod tests {
    use super::*;
    use deep_canvas_scene3d::look::Look3;
    use deep_canvas_scene3d::scene::{evaluate, Labels};
    use serde_json::json;

    #[test]
    fn an_excluded_item_keeps_both_its_shadow_caster_and_its_picture_from_the_frame() {
        let block = |x: f64| json!({"kind": "mark.box@1", "layer": "main", "order": "a1", "at": {"pos": [x, 0, 0]}, "params": {"size": [1, 1, 1]}});
        let cam = json!({"kind": "camera@1", "layer": "main", "order": "a0", "params": {"projection": "perspective", "position": [0, 0, 9], "target": [0, 0, 0], "fov": 45}});
        let doc = json!({"profile": "scene", "size": [320, 240], "camera": "cam", "layers": {"main": {"writer": "a", "order": "a0"}},
                         "items": {"cam": cam, "car": block(0.0), "road": block(3.0)}});
        let look = Look3::read(&json!({"roles": {"ink": "#202020"}})).expect("the look reads");
        let mut frame = evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene evaluates");
        let mut moment = frame.clone();
        for s in &mut moment.layers[0].solids {
            s.model[0][3] += 1.0;
        }
        let solids = &mut frame.layers[0].solids;
        let at = (solids.iter().position(|s| s.id == "car")).expect("the car");
        let mut caster = solids[at].clone();
        caster.cast_only = true;
        solids.insert(at, caster);
        hold(&mut moment, &frame, &["car".to_string()]);
        let mut placed: Vec<(&str, bool, f64)> = (moment.layers[0].solids.iter())
            .map(|s| (s.id.as_str(), s.cast_only, s.model[0][3]))
            .collect();
        placed.sort_by(|a, b| a.partial_cmp(b).expect("no NaN"));
        let kept = [
            ("car", false, 0.0),
            ("car", true, 0.0),
            ("road", false, 4.0),
        ];
        assert_eq!(placed, kept);
    }
}
