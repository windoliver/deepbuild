//! What the renderer's velocity target reads (#419; canvas primitives: Motion blur: velocity): each
//! solid at t ± half the shutter, never an earlier frame.

use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas_scene3d::geom::Mesh;
use deep_canvas_scene3d::samples::Blur;
use deep_canvas_scene3d::scene::{Motion, MotionSolid, Scene};

/// How a velocity pairs a solid's surface across the shutter.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Pairing {
    /// The solid's pre-skins at t ± s/2 where its topology holds, its transform alone where not.
    Shipped,
    /// #419 AC4's wrong program: the transform alone, always.
    TransformOnly,
    /// #419 AC6's wrong program: vertex i with vertex i, across a topology change too.
    ByIndex,
}

/// The renderer's motion for the frame evaluated as `at`, from the evaluations at t − s/2
/// (`open`) and t + s/2 (`close`): each solid's world at both times and, where its surface
/// deforms with its topology held, its pre-skins; with the items whose topology changed inside
/// the shutter, which take their transform alone.
pub fn motion(
    at: &Scene,
    open: &Scene,
    close: &Scene,
    pairing: Pairing,
    blur: &Blur,
) -> (Motion, Vec<String>) {
    let (o, c) = (open.solids_by_key(), close.solids_by_key());
    let mut topology = Vec::new();
    let mut solids = BTreeMap::new();
    for (key, s) in at.keyed_solids() {
        let (Some(so), Some(sc)) = (o.get(&*key), c.get(&*key)) else {
            continue;
        };
        let same =
            |a: &Mesh, b: &Mesh| a.positions.len() == b.positions.len() && a.indices == b.indices;
        let meshes = match (&s.mesh, &so.mesh, &sc.mesh) {
            (Some(m), Some(mo), Some(mc)) if pairing != Pairing::TransformOnly => {
                if same(m, mo) && same(m, mc) {
                    (m.positions != mo.positions || m.positions != mc.positions)
                        .then(|| (mo.clone(), mc.clone()))
                } else if pairing == Pairing::ByIndex {
                    // Vertex i at t with vertex i (or the last there is) at each side.
                    let paired = |side: &Mesh| -> Arc<Mesh> {
                        let mut p = (**m).clone();
                        for (i, q) in p.positions.iter_mut().enumerate() {
                            *q = side.positions[i.min(side.positions.len() - 1)];
                        }
                        Arc::new(p)
                    };
                    Some((paired(mo), paired(mc)))
                } else {
                    topology.push(s.id.clone());
                    None
                }
            }
            _ => None,
        };
        solids.insert(
            key.into_owned(),
            MotionSolid {
                open: so.model,
                close: sc.model,
                meshes,
            },
        );
    }
    topology.sort();
    topology.dedup();
    let motion = Motion {
        open: open.camera.clone(),
        close: close.camera.clone(),
        solids,
        taps: blur.taps,
        max_px: blur.max_px,
        tile_px: blur.tile_px,
    };
    (motion, topology)
}

#[cfg(test)]
mod tests {
    use super::*;
    use deep_canvas_scene3d::lod::{resolve, select, Show};
    use deep_canvas_scene3d::look::Look3;
    use deep_canvas_scene3d::scene::{evaluate, Labels};
    use serde_json::json;

    fn a_ball_half_way_to_its_box_with_a_coarser_shadow(x: f64) -> Scene {
        let lod = json!({"bands": [{"below_px": 88, "show": "box"}], "margin": 0.1});
        let ball = |segments: u32| json!({"kind": "ball@1", "layer": "main", "order": "a1", "at": {"pos": [x, 0, 0]}, "params": {"radius": 1, "segments": segments}, "lod": lod});
        let cam = json!({"kind": "camera@1", "layer": "main", "order": "a0", "params": {"projection": "perspective", "position": [0, 0, 10], "target": [0, 0, 0], "fov": 40}});
        let doc = json!({"profile": "scene", "size": [320, 240], "camera": "cam", "layers": {"main": {"writer": "a", "order": "a0"}},
                         "items": {"cam": cam, "ball": ball(64), "coarse": ball(8)}});
        let look = Look3::read(&json!({"roles": {"ink": "#202020", "muted": "#808080"}}))
            .expect("the look reads");
        let mut scene = evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene evaluates");
        let solids = &mut scene.layers[0].solids;
        let coarse = solids.iter().position(|s| s.id == "coarse");
        let mut caster = solids.remove(coarse.expect("the coarse ball"));
        let chosen = select(&scene);
        assert_eq!(chosen[0].bands, [Show::Full, Show::Box]);
        resolve(&mut scene, &chosen);
        caster.id = "ball".to_string();
        caster.cast_only = true;
        scene.layers[0].solids.insert(0, caster);
        scene
    }

    fn rounded(x: f64) -> f64 {
        (x * 1e6).round() / 1e6
    }

    #[test]
    fn every_solid_an_item_is_drawn_with_travels_from_its_own_place_and_size() {
        let [open, at, close] =
            [-0.1, 0.0, 0.1].map(a_ball_half_way_to_its_box_with_a_coarser_shadow);
        let (motion, topology) = motion(&at, &open, &close, Pairing::Shipped, &Blur::default());
        assert!(topology.is_empty(), "{topology:?}");
        let placed: Vec<[(f64, f64); 3]> = (at.keyed_solids())
            .map(|(key, s)| (&motion.solids[&*key], s.model))
            .map(|(m, at)| [m.open, at, m.close].map(|place| [place[0][0], place[0][3]]))
            .map(|places| places.map(|[size, x]| (rounded(size), rounded(x))))
            .collect();
        let moved = |size: f64| [(size, -0.1), (size, 0.0), (size, 0.1)];
        assert_eq!(placed, [moved(1.0), moved(1.0), moved(2.0)]);
    }
}
