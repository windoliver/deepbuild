#[path = "../4429/fixture.rs"]
mod fixture;

use std::sync::Arc;

use deep_canvas_scene3d::scene::Scene;
use deep_gpu::device::{Backend, Device, Gpu};
use deep_gpu::encode::Job;
use deep_scene3d_render::{draw_offscreen, Planted, Post, PostFrame, Renderer};
use fixture::*;

const AC2: &str = "AC2 #4429.a86b9a87";

struct ShadowReader;

impl Post for ShadowReader {
    fn shadows(&self) -> bool {
        true
    }

    fn jobs(&mut self, _: &Device, _: &PostFrame<'_>) -> (Vec<(String, Job)>, Option<wgpu::TextureView>) {
        (Vec::new(), None)
    }
}

struct View {
    _gpu: Arc<Gpu>,
    device: Arc<Device>,
    renderer: Renderer,
}

impl View {
    fn open(planted: Planted) -> View {
        let gpu = Gpu::open(Backend::Noop).expect("the noop backend opens");
        let device = gpu.device();
        let renderer = Renderer::new(&device, planted);
        View { _gpu: gpu, device, renderer }
    }

    fn key_shadow_draws(&mut self, scene: &Scene) -> u32 {
        let mut reader = ShadowReader;
        let _ = draw_offscreen(&self.device, &mut self.renderer, scene, &look(), Some(&mut reader));
        self.renderer.counts().key_shadow_draws
    }
}

fn turned_sun(scene: &Scene) -> Scene {
    let mut s = scene.clone();
    let sun = s.sun.as_mut().expect("the fixture has a sun");
    let [x, y, z] = sun.toward;
    let (c, n) = (0.2f64.cos(), 0.2f64.sin());
    sun.toward = [x * c - z * n, y, x * n + z * c];
    s
}

fn moved_caster(scene: &Scene) -> Scene {
    let mut s = scene.clone();
    let solid = s.layers.iter_mut().flat_map(|l| l.solids.iter_mut()).nth(4_321).expect("the fixture has 10,000 solids");
    solid.model[0][3] += 0.37;
    solid.model[2][3] -= 0.21;
    s
}

fn at_orbit(scene: &Scene, step: usize) -> Scene {
    let mut s = scene.clone();
    s.camera = orbit_camera(step);
    s
}

fn orbit_problems(planted: Planted) -> (Vec<String>, Vec<String>) {
    let still = ten_thousand_solids();
    let mut view = View::open(planted);
    let mut cached = Vec::new();
    let mut invalidated = Vec::new();
    let first = view.key_shadow_draws(&still);
    assert!(first > 0, "{AC2}: frame 0, under a post module that reads shadows, draws the key light's shadow map ({first} draws)");
    for step in 1..=12 {
        let n = view.key_shadow_draws(&at_orbit(&still, step % 12));
        if n > 0 {
            cached.push(format!("orbit frame {step}: {n} shadow-pass draws over the static scene"));
        }
    }
    let turned = turned_sun(&still);
    let n = view.key_shadow_draws(&at_orbit(&turned, 3));
    if n == 0 {
        invalidated.push("the sun turns 0.2 rad: 0 shadow-pass draws on that frame".to_string());
    }
    let n = view.key_shadow_draws(&at_orbit(&turned, 4));
    if n > 0 {
        cached.push(format!("orbit frame after the sun turned: {n} shadow-pass draws"));
    }
    let moved = moved_caster(&turned);
    let n = view.key_shadow_draws(&at_orbit(&moved, 5));
    if n == 0 {
        invalidated.push("caster 4321 moves 0.37 m: 0 shadow-pass draws on that frame".to_string());
    }
    let n = view.key_shadow_draws(&at_orbit(&moved, 6));
    if n > 0 {
        cached.push(format!("orbit frame after the caster moved: {n} shadow-pass draws"));
    }
    (cached, invalidated)
}

#[test]
fn ac2_a_camera_orbit_over_a_static_10000_solid_scene_read_by_a_shadow_reading_post_module_draws_no_shadow_pass_after_frame_0_and_redraws_at_once_on_a_sun_or_caster_change() {
    let (cached, invalidated) = orbit_problems(Planted::default());
    let all: Vec<String> = cached.into_iter().chain(invalidated).collect();
    assert!(all.is_empty(), "{AC2}:\n  {}", all.join("\n  "));
}

#[test]
fn ac2_planted_key_shadow_keeps_stale_fails_the_invalidation_check_on_the_sun_turn_and_the_caster_move() {
    let (_, invalidated) = orbit_problems(Planted { key_shadow_keeps_stale: true, ..Planted::default() });
    assert_eq!(invalidated.len(), 2, "{AC2}: the planted key_shadow_keeps_stale is caught on the sun's turn and the caster's move: {invalidated:?}");
}
