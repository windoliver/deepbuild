use deep_canvas_scene3d::scene::Scene;

use super::scale_of;

pub(super) fn bounds(scene: &Scene) -> f64 {
    let solids = || scene.layers.iter().flat_map(|l| &l.solids);
    let n = solids().count().max(1) as f64;
    let mut c = [0.0; 3];
    for s in solids() {
        for (k, c) in c.iter_mut().enumerate() {
            *c += s.model[k][3] / n;
        }
    }
    solids()
        .map(|s| {
            let d: f64 = (0..3).map(|k| (s.model[k][3] - c[k]).powi(2)).sum();
            d.sqrt() + scale_of(&s.model) * 2.0
        })
        .fold(1.0, f64::max)
}
