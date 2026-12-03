mod common;

use common::*;
use deep_canvas_scene3d::scene::Scene;
use serde_json::{json, Value};

const ID: &str = "#4390.9a1e0fc8";
const LIMIT_DEGREES: f64 = 1.0;
const LIMIT_LEVELS: f64 = 3.0;

fn mirrored(mut item: Value) -> Value {
    item["at"]["scale"] = json!([-1, 1, 1]);
    item
}

fn unit_box() -> Value {
    painted(json!({"kind": "mark.box@1", "params": {"size": [2, 2, 2]}, "at": {"pos": [0, 0, 0]}}))
}

fn unit_ball() -> Value {
    painted(json!({"kind": "ball@1", "params": {"radius": 1.2, "segments": 96}, "at": {"pos": [0, 0, 0]}}))
}

fn lit_from_plus_x(subject: Value) -> Scene {
    scene(&doc(vec![("cam", camera(50.0, 25.0, 9.0)), ("sun", sun([0.0, 90.0, 0.0])), ("subject", subject)]))
}

fn assert_mirrored_and_lit_from_plus_x(scene: &Scene, mirror: bool) {
    let toward = scene.sun.as_ref().map(|s| s.toward);
    assert!(toward.is_some_and(|t| t[0] > 0.9999), "{ID}: the scene's sun shines from +X, its toward is {toward:?}");
    let solid = scene.layers.iter().flat_map(|l| &l.solids).find(|s| s.id == "subject").expect("the scene draws the subject");
    assert!(solid.material.is_none(), "{ID}: the subject is default-shaded");
    let m = &solid.model;
    let det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
        + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    assert_eq!(det < 0.0, mirror, "{ID}: the subject's model has determinant {det}");
}

fn inward_facing(scene: &Scene, drawn: &Drawn, pixels: &[usize]) -> usize {
    let eye = eye_direction(scene);
    pixels
        .iter()
        .filter(|&&k| {
            let n = unit3(&drawn.normals[k]);
            n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2] <= 0.0
        })
        .count()
}

fn mean_brightness_where(drawn: &Drawn, pixels: &[usize], facing: [f64; 3]) -> Option<f64> {
    let picked: Vec<f64> = pixels
        .iter()
        .filter(|&&k| {
            let n = unit3(&drawn.normals[k]);
            n[0] * facing[0] + n[1] * facing[1] + n[2] * facing[2] > 0.9
        })
        .map(|&k| brightness(drawn, k))
        .collect();
    (!picked.is_empty()).then(|| picked.iter().sum::<f64>() / picked.len() as f64)
}

fn check_mirrored_against_unmirrored(subject: fn() -> Value, name: &str) {
    let device = gpu(ID);
    let plain_scene = lit_from_plus_x(subject());
    let mirror_scene = lit_from_plus_x(mirrored(subject()));
    assert_mirrored_and_lit_from_plus_x(&plain_scene, false);
    assert_mirrored_and_lit_from_plus_x(&mirror_scene, true);
    let plain = draw(ID, &device, &plain_scene);
    let mirror = draw(ID, &device, &mirror_scene);
    let pixels = interior_of_both(&plain, &mirror);
    assert!(pixels.len() > 2_000, "{ID}: the {name} and its mirror share {} interior pixels, too few to compare", pixels.len());
    let plain_inward = inward_facing(&plain_scene, &plain, &pixels);
    assert!(plain_inward * 100 <= pixels.len(), "{ID}: the unmirrored {name}'s normals face the eye: {plain_inward} of {} turn away", pixels.len());
    let mut problems = Vec::new();
    let inward = inward_facing(&mirror_scene, &mirror, &pixels);
    if inward * 100 > pixels.len() {
        problems.push(format!("{inward} of {} pixels of the mirrored {name} have a world normal turned away from the eye, pointing inward", pixels.len()));
    }
    let degrees = mean_normal_degrees(&mirror, &plain, &pixels);
    if degrees >= LIMIT_DEGREES {
        problems.push(format!("the mirrored {name}'s normals are {degrees:.3}° from the unmirrored {name}'s on average, over the limit {LIMIT_DEGREES}°"));
    }
    let lit = mean_brightness_where(&mirror, &pixels, [1.0, 0.0, 0.0]);
    let unlit = mean_brightness_where(&mirror, &pixels, [0.0, 0.0, 1.0]).or_else(|| mean_brightness_where(&mirror, &pixels, [0.0, 1.0, 0.0]));
    if !matches!((lit, unlit), (Some(a), Some(b)) if a > b + 20.0) {
        problems.push(format!("the mirrored {name}'s face toward the light (+X) reads {lit:?} of 255 and a face across it reads {unlit:?}: the lit face isn't the one toward the light"));
    }
    let levels = mean_channel_levels(&mirror, &plain, &pixels);
    if levels > LIMIT_LEVELS {
        problems.push(format!("the mirrored {name} differs from the unmirrored {name} by {levels:.2} of 255 levels a channel on average, over the limit {LIMIT_LEVELS}"));
    }
    eprintln!("{ID}: the mirrored {name}: {inward} of {} pixels face away from the eye, normals {degrees:.3}° from the unmirrored {name}'s, its +X face reads {lit:?} and the face across {unlit:?}, {levels:.3} levels a channel from the unmirrored {name}", pixels.len());
    assert!(problems.is_empty(), "{ID}: a default-shaded {name} scaled [-1, 1, 1], over {} pixels:\n{}", pixels.len(), problems.join("\n"));
}

#[test]
fn ac2_a_default_shaded_box_scaled_minus_1_1_1_has_outward_normals_and_lights_the_face_toward_the_light() {
    check_mirrored_against_unmirrored(unit_box, "box");
}

#[test]
fn ac2_a_default_shaded_ball_scaled_minus_1_1_1_has_outward_normals_and_lights_the_face_toward_the_light() {
    check_mirrored_against_unmirrored(unit_ball, "ball");
}
