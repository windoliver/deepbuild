//! Motion blur's helpers for `view3d` (#419; canvas primitives: Motion blur, Motion blur:
//! velocity): whether two evaluations draw the same, how far anything travels between two
//! sample times, and what the renderer's velocity target reads (deep_effects_render::velocity).

use std::sync::Arc;

use deep_canvas_scene3d::scene::{Affine3, Layer3, Scene, Shape, Solid};
pub use deep_effects_render::velocity::{motion, Pairing};

type V3 = [f64; 3];

fn apply(m: &Affine3, p: V3) -> V3 {
    [0, 1, 2].map(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3])
}

/// Whether two evaluations draw the same picture: their marks, camera, light, lens, water and
/// fog. Readouts and atlas pages are left out: a readout draws over the frame, never in it.
pub fn draws_same(a: &Scene, b: &Scene) -> bool {
    lit_same(a, b)
        && a.camera == b.camera
        && a.projected == b.projected
        && a.views == b.views
        && a.exposure == b.exposure
        && a.dof == b.dof
        && a.flare == b.flare
        && a.water == b.water
        && a.tints == b.tints
        && a.media == b.media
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
    if items.is_empty() {
        return;
    }
    held(&mut scene.layers, &at.layers, items);
    if let (Some(own), Some(from)) = (&mut scene.sources, &at.sources) {
        held(Arc::make_mut(own), from, items);
    }
}

fn held(layers: &mut Vec<Layer3>, from: &[Layer3], items: &[String]) {
    let missing = (from.iter()).filter(|own| layers.iter().all(|l| l.id != own.id));
    let missing = missing.map(|own| Layer3 {
        id: own.id.clone(),
        ..Layer3::default()
    });
    let missing: Vec<Layer3> = missing.collect();
    layers.extend(missing);
    let named = |id: &str| {
        let owner = id.split_once('#').map_or(id, |(owner, _)| owner);
        items.iter().any(|item| item == id || item == owner)
    };
    let nothing = Layer3::default();
    for layer in layers {
        let own = from.iter().find(|l| l.id == layer.id).unwrap_or(&nothing);
        put_back(&mut layer.solids, &own.solids, |s| named(&s.id));
        put_back(&mut layer.lines, &own.lines, |l| named(&l.id));
        put_back(&mut layer.points, &own.points, |p| named(&p.id));
        put_back(&mut layer.labels, &own.labels, |l| named(&l.id));
        put_back(&mut layer.images, &own.images, |i| named(&i.id));
        put_back(&mut layer.puffs, &own.puffs, |p| named(&p.id));
        layer.fades.retain(|id, _| !named(id));
        let fades = own.fades.iter().filter(|(id, _)| named(id));
        layer
            .fades
            .extend(fades.map(|(id, fade)| (id.clone(), *fade)));
    }
}

fn put_back<T: Clone>(marks: &mut Vec<T>, from: &[T], named: impl Fn(&T) -> bool) {
    let mut others = std::mem::take(marks).into_iter().filter(|m| !named(m));
    for m in from {
        if named(m) {
            marks.push(m.clone());
        } else {
            marks.extend(others.next());
        }
    }
    marks.extend(others);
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
    let bs = b.solids_by_key();
    for (key, sa) in a.keyed_solids() {
        let Some(sb) = bs.get(&*key) else {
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
    use serde_json::{json, Value};

    fn street(moved: f64) -> Scene {
        let item = |kind: &str, x: f64, params: Value| json!({"kind": kind, "layer": "main", "order": "a1", "at": {"pos": [x + moved, 0, 0]}, "params": params});
        let block = |x: f64| item("mark.box@1", x, json!({"size": [1, 1, 1]}));
        let rope = |x: f64| {
            item(
                "mark.line@1",
                x,
                json!({"points": [[0, 0, 0], [1, 1, 0]], "width": 2, "paint": {"fill": {"role": "ink"}}}),
            )
        };
        let smoke = item("puff@1", 7.0, json!({"radius": 1, "density": 0.6}));
        let cam = json!({"kind": "camera@1", "layer": "main", "order": "a0", "params": {"projection": "perspective", "position": [0, 0, 9], "target": [0, 0, 0], "fov": 45}});
        let doc = json!({"profile": "scene", "size": [320, 240], "camera": "cam", "layers": {"main": {"writer": "a", "order": "a0"}},
                         "items": {"cam": cam, "car": block(0.0), "road": block(3.0), "sign": block(5.0), "smoke": smoke, "tow": rope(1.0), "wire": rope(4.0)}});
        let look = Look3::read(&json!({"roles": {"ink": "#202020", "muted": "#808080"}}))
            .expect("the look reads");
        let mut scene = evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene evaluates");
        let solids = &mut scene.layers[0].solids;
        let car = (solids.iter().position(|s| s.id == "car")).expect("the car");
        let mut wheel = solids[car].clone();
        wheel.id = "car#wheel".to_string();
        solids.insert(car + 1, wheel);
        scene
    }

    fn places(layers: &[Layer3]) -> Vec<(&str, f64)> {
        let solids = layers.iter().flat_map(|l| &l.solids);
        let lines = layers.iter().flat_map(|l| &l.lines);
        let puffs = layers.iter().flat_map(|l| &l.puffs);
        (solids.map(|s| (s.id.as_str(), s.model[0][3])))
            .chain(lines.map(|l| (l.id.as_str(), l.segments[0].a[0])))
            .chain(puffs.map(|p| (p.id.as_str(), p.pos[0])))
            .collect()
    }

    #[test]
    fn an_excluded_item_is_the_frames_own_wherever_a_moment_draws_it() {
        let [mut frame, mut moment] = [0.0, 1.0].map(street);
        moment.layers[0].solids.retain(|s| s.id != "sign");
        for scene in [&mut frame, &mut moment] {
            scene.sources = Some(Arc::new(scene.layers.clone()));
        }
        let left_out = ["car", "sign", "smoke", "tow"].map(str::to_string);
        hold(&mut moment, &frame, &left_out);
        let kept = [
            ("car", 0.0),
            ("car#wheel", 0.0),
            ("road", 4.0),
            ("sign", 5.0),
            ("tow", 1.0),
            ("wire", 5.0),
            ("smoke", 7.0),
        ];
        assert_eq!(places(&moment.layers), kept);
        assert_eq!(places(moment.sources.as_ref().expect("the sources")), kept);
    }
}
