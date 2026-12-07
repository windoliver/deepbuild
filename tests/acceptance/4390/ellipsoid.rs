mod common;

use common::*;
use deep_canvas_scene3d::scene::Scene;
use serde_json::{json, Value};

const ID: &str = "#4390.d4686d26";
const STRETCH: f64 = 4.0;
const LIMIT_DEGREES: f64 = 1.0;
const LIMIT_LEVELS: f64 = 3.0;

fn scaled_ball() -> Value {
    painted(json!({"kind": "ball@1", "params": {"radius": 1, "segments": 128}, "at": {"pos": [0, 0, 0], "scale": [STRETCH, 1, 1]}}))
}

fn explicit_ellipsoid() -> Value {
    painted(json!({"kind": "surface@1", "params": {
        "fn": {"x": format!("{STRETCH} * sin(v) * cos(u)"), "y": "cos(v)", "z": "sin(v) * sin(u)"},
        "u": [0, std::f64::consts::TAU], "v": [0, std::f64::consts::PI], "max": [512, 256]
    }, "at": {"pos": [0, 0, 0]}}))
}

fn lit_from_above(subject: Value) -> Scene {
    scene(&doc(vec![("cam", camera(20.0, 25.0, 14.0)), ("sun", sun([-90.0, 0.0, 0.0])), ("subject", subject)]))
}

fn ellipsoid_normal_through_pixel(scene: &Scene, k: usize) -> Option<[f64; 3]> {
    let w = PIXELS[0] as usize;
    let (sx, sy) = ((k % w) as f64 + 0.5, (k / w) as f64 + 0.5);
    let cam = &scene.camera;
    let near = cam.unproject(sx, sy, 1.0);
    let far = cam.unproject(sx, sy, 2.0);
    let d = [far[0] - near[0], far[1] - near[1], far[2] - near[2]];
    let o = near;
    let q = |a: [f64; 3], b: [f64; 3]| a[0] * b[0] / (STRETCH * STRETCH) + a[1] * b[1] + a[2] * b[2];
    let (a, b, c) = (q(d, d), 2.0 * q(o, d), q(o, o) - 1.0);
    let disc = b * b - 4.0 * a * c;
    if disc < 0.0 {
        return None;
    }
    let t = (-b - disc.sqrt()) / (2.0 * a);
    let p = [o[0] + t * d[0], o[1] + t * d[1], o[2] + t * d[2]];
    let g = [p[0] / (STRETCH * STRETCH), p[1], p[2]];
    let l = (g[0] * g[0] + g[1] * g[1] + g[2] * g[2]).sqrt();
    Some(g.map(|c| c / l))
}

fn mean_degrees_from_ellipsoid(scene: &Scene, drawn: &Drawn, pixels: &[usize]) -> (f64, f64, usize) {
    let errors: Vec<f64> = pixels
        .iter()
        .filter_map(|&k| Some(degrees_between(unit3(&drawn.normals[k]), ellipsoid_normal_through_pixel(scene, k)?)))
        .collect();
    let max = errors.iter().copied().fold(0.0, f64::max);
    (errors.iter().sum::<f64>() / errors.len().max(1) as f64, max, errors.len())
}

fn assert_lit_from_plus_y(scene: &Scene) {
    let toward = scene.sun.as_ref().map(|s| s.toward);
    assert!(
        toward.is_some_and(|t| t[1] > 0.9999),
        "{ID}: the scene's sun shines from +Y, its toward is {toward:?}"
    );
    assert!(scene.layers.iter().flat_map(|l| &l.solids).all(|s| s.material.is_none()), "{ID}: every solid is default-shaded");
}

#[test]
fn ac1_a_default_shaded_ball_scaled_4_1_1_has_the_normals_of_the_ellipsoid_it_draws() {
    let device = gpu(ID);
    let ball_scene = lit_from_above(scaled_ball());
    let twin_scene = lit_from_above(explicit_ellipsoid());
    assert_lit_from_plus_y(&ball_scene);
    assert_lit_from_plus_y(&twin_scene);
    let ball = draw(ID, &device, &ball_scene);
    let twin = draw(ID, &device, &twin_scene);
    let pixels = interior_of_both(&ball, &twin);
    assert!(pixels.len() > 5_000, "{ID}: the ball and its twin share {} interior pixels, too few to compare", pixels.len());
    let (twin_mean, twin_max, twin_hits) = mean_degrees_from_ellipsoid(&twin_scene, &twin, &pixels);
    assert!(
        twin_hits * 10 >= pixels.len() * 9 && twin_mean < LIMIT_DEGREES,
        "{ID}: the explicit ellipsoid's normals are the ellipsoid's: mean {twin_mean:.3}° (max {twin_max:.3}°) over {twin_hits} of {} pixels",
        pixels.len()
    );
    let (ball_mean, ball_max, _) = mean_degrees_from_ellipsoid(&ball_scene, &ball, &pixels);
    let against_twin = mean_normal_degrees(&ball, &twin, &pixels);
    eprintln!("{ID}: the ball's normals are {against_twin:.3}° from the explicit ellipsoid's and {ball_mean:.3}° (max {ball_max:.3}°) from the gradient; the explicit ellipsoid's are {twin_mean:.3}° (max {twin_max:.3}°) from it, over {} pixels", pixels.len());
    assert!(
        against_twin < LIMIT_DEGREES && ball_mean < LIMIT_DEGREES,
        "{ID}: the ball scaled [4, 1, 1] has normals {against_twin:.3}° from the explicit ellipsoid's on average and {ball_mean:.3}° (max {ball_max:.3}°) from the ellipsoid's gradient, over {} pixels; the limit is {LIMIT_DEGREES}°",
        pixels.len()
    );
}

#[test]
fn ac1_a_default_shaded_ball_scaled_4_1_1_lit_from_plus_y_shades_as_the_explicit_ellipsoid() {
    let device = gpu(ID);
    let ball_scene = lit_from_above(scaled_ball());
    let twin_scene = lit_from_above(explicit_ellipsoid());
    assert_lit_from_plus_y(&ball_scene);
    let ball = draw(ID, &device, &ball_scene);
    let twin = draw(ID, &device, &twin_scene);
    let pixels = interior_of_both(&ball, &twin);
    assert!(pixels.len() > 5_000, "{ID}: the ball and its twin share {} interior pixels, too few to compare", pixels.len());
    let levels = mean_channel_levels(&ball, &twin, &pixels);
    eprintln!("{ID}: the ball and the explicit ellipsoid differ by {levels:.3} levels a channel on average over {} pixels", pixels.len());
    assert!(
        levels <= LIMIT_LEVELS,
        "{ID}: the ball scaled [4, 1, 1] lit from +Y differs from the explicit ellipsoid by {levels:.2} of 255 levels a channel on average over {} pixels; the limit is {LIMIT_LEVELS}",
        pixels.len()
    );
}
