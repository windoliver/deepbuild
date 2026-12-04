use std::collections::BTreeMap;

use deep_canvas_scene3d::light::LightKind;
use deep_canvas_scene3d::scene::Scene;

pub const MOST: usize = 4;

pub fn uniform(
    scene: &Scene,
    shaded: &[(usize, f64)],
    local_of: &BTreeMap<usize, u32>,
) -> ([f32; 4], [u32; 4]) {
    let none = ([0.0; 4], [0; 4]);
    let Some(sky) = scene.sky.as_ref() else {
        return none;
    };
    let Some(s) = sky.shafts.as_ref() else {
        return none;
    };
    if sky.fog_density <= 0.0 && sky.fog_height.is_none() {
        return none;
    }
    let ids: Vec<&str> = match &s.lights {
        None => scene.sun.iter().map(|k| k.id.as_str()).collect(),
        Some(ids) => ids.iter().map(String::as_str).collect(),
    };
    let mut lights = [0u32; 4];
    let mut n = 0;
    for id in ids {
        let Some(i) = scene.lights.iter().position(|l| l.id == id) else {
            continue;
        };
        let l = &scene.lights[i];
        let shadowed = match l.kind {
            LightKind::Sun => scene.sun.as_ref().is_some_and(|k| k.id == l.id && k.shadow),
            _ => local_of.contains_key(&i),
        };
        let Some(k) = shaded.iter().position(|&(j, _)| j == i) else {
            continue;
        };
        if shadowed && n < MOST {
            lights[n] = k as u32;
            n += 1;
        }
    }
    (
        [s.steps as f32, s.phase as f32, n as f32, f32::from(s.full)],
        lights,
    )
}
