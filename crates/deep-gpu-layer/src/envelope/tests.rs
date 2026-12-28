use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use super::{checked, draw, opened, parse, play, Args, Drawn, Plants, Played};
use crate::budget::tests::{picture_pass_payload, refused_naming_picture};
use crate::live::Admitted;
use crate::liveview::{Kit, Timer, View};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Labels;
use deep_gpu::device::{Backend, Device, Gpu};
use deep_gpu::seam::{Startup, Verdicts};
use serde_json::{json, Value};

const SIZE: [u32; 2] = [320, 208];
const HISTORY: [Option<&str>; 2] = [None, Some("antialias")];

struct Folder(std::path::PathBuf);

impl Folder {
    fn new(name: &str) -> Folder {
        let dir = std::env::temp_dir().join(format!("deep-477-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("a folder for the call's files");
        Folder(dir)
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn mirror_and_flare_call(folder: &Folder, history: Option<&str>, every_pass: Value) -> Value {
    let evidence: Value =
        serde_json::from_str(include_str!("../../../../docs/evidence/1903/envelope.json"))
            .expect("the every-pass scene of #1903");
    let mut look: Value = serde_json::from_str(include_str!(
        "../../../../tests/acceptance/1903/fixtures/look.json"
    ))
    .expect("the look of #1903");
    if let Some(mode) = history {
        look["history"] = json!({"mode": mode, "window": 8});
    }
    let mut scene = evidence["scene"].clone();
    scene["size"] = json!(SIZE);
    let path = folder.0.join("scene.json");
    std::fs::write(&path, scene.to_string()).expect("the scene is written");
    json!({
        "call": "envelope", "look": look, "writer": "agent:alpha", "store": folder.0,
        "scene": path, "render": {"seconds": 0.05, "pixels": SIZE}, "warmup": 2,
        "every_pass": every_pass,
    })
}

fn device() -> Arc<Device> {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    gpu.device()
}

fn played(device: &Device, args: &Args) -> Played {
    let plants = Plants::of(None);
    let mut labels = Labels::new();
    play(
        device,
        args,
        super::SCENE,
        &args.scene,
        &mut labels,
        &plants,
        None,
        None,
        None,
    )
    .unwrap_or_else(|refusal| panic!("the scene plays: {refusal}"))
}

fn timed_passes(played: &Played) -> BTreeSet<&str> {
    let frames: Vec<&Drawn> = played.runs[1..].iter().flatten().collect();
    let untimed: Vec<_> = (frames.iter())
        .filter(|f| !matches!(f.gpu, Some(Ok(ms)) if ms > 0.0))
        .map(|f| (f.gpu, &f.passes))
        .collect();
    assert!(
        untimed.is_empty(),
        "{} of {} frames have no GPU time: {untimed:?}",
        untimed.len(),
        frames.len()
    );
    (frames.iter())
        .flat_map(|f| f.passes.iter().map(|(_, name, _)| name.as_str()))
        .collect()
}

#[test]
fn an_envelope_records_the_mirror_and_the_flare_only_when_its_call_asks_for_every_pass() {
    let device = device();
    for history in HISTORY {
        let folder = Folder::new("passes");
        let call = |asks| parse(&mirror_and_flare_call(&folder, history, asks)).expect("a call");
        let [without, with] = [json!(false), json!(true)].map(|asks| played(&device, &call(asks)));
        let [few, every] = [timed_passes(&without), timed_passes(&with)];
        let added = ["scene3d.mirror", "scene3d.flare"];
        assert!(
            added.iter().all(|p| !few.contains(p)),
            "history {history:?}: a call that doesn't ask records {few:?}"
        );
        assert!(
            added.iter().all(|p| every.contains(p)),
            "history {history:?}: a call that asks for every pass records {every:?}"
        );
        assert!(
            few.is_subset(&every),
            "history {history:?}: asking for every pass drops {:?}",
            few.difference(&every)
        );
        assert!(
            with.estimate_bytes > without.estimate_bytes,
            "history {history:?}: the check prices the mirror a call asks for"
        );
    }
}

fn admitted(args: &Args, labels: &mut Labels) -> Admitted {
    let plants = Plants::of(None);
    let size = Some(args.size);
    checked(
        &args.scene,
        &args.look,
        &args.writer,
        size,
        labels,
        &plants,
        None,
        None,
    )
    .unwrap_or_else(|refusal| panic!("the scene is admitted: {refusal}"))
    .1
}

fn drawn_by_the_view(device: &Device, args: &Args) -> Vec<u8> {
    after_a_frame(device, args)
        .pixels()
        .expect("the frame's pixels")
}

fn after_a_frame(device: &Device, args: &Args) -> View {
    let plants = Plants::of(None);
    let mut labels = Labels::new();
    let admitted = admitted(args, &mut labels);
    let window = admitted.fit.history;
    let mut kit = Kit::new(device);
    let looks = BTreeMap::new();
    let mut view = opened(
        device,
        &mut kit,
        &args.look,
        &looks,
        admitted,
        &mut labels,
        &plants,
        None,
    )
    .unwrap_or_else(|refusal| panic!("the view opens: {refusal}"));
    view.scale = 1.0;
    view.hold_history(&args.look, window, 60, 0)
        .expect("its history opens");
    let mut timer = Timer::new(device);
    draw(
        device,
        &kit,
        &args.look,
        &mut view,
        0,
        &mut labels,
        &mut timer,
    )
    .unwrap_or_else(|refusal| panic!("the frame draws: {refusal}"));
    view.finish(device).expect("the frame is copied");
    view
}

#[test]
fn a_view_that_draws_below_full_size_opens_with_no_target_at_full_size() {
    let device = device();
    let folder = Folder::new("opened");
    let args = parse(&mirror_and_flare_call(&folder, None, json!(false))).expect("a call");
    let plants = Plants::of(None);
    let mut labels = Labels::new();
    let mut admitted = admitted(&args, &mut labels);
    admitted.fit.scale = 0.5;
    let mut kit = Kit::new(&device);
    let looks = BTreeMap::new();
    let view = opened(
        &device,
        &mut kit,
        &args.look,
        &looks,
        admitted,
        &mut labels,
        &plants,
        None,
    )
    .unwrap_or_else(|refusal| panic!("the view opens: {refusal}"));
    let sizes: Vec<_> = (view.renderer().target_rows().iter())
        .map(|(name, texture, _)| (*name, [texture.width(), texture.height()]))
        .collect();
    assert!(
        !sizes.is_empty(),
        "the view opens with its first scene prepared"
    );
    let half = SIZE.map(|px| px / 2);
    assert!(
        sizes.iter().all(|(_, size)| *size == half),
        "a view that draws {half:?} opens holding {sizes:?}"
    );
}

fn drawn_as_the_app_draws(device: &Device, args: &Args) -> Vec<u8> {
    let mut labels = Labels::new();
    let doc = admitted(args, &mut labels).doc;
    let scene = deep_canvas_scene3d::scene::evaluate(&doc, 0, &args.look, &mut labels)
        .expect("the scene evaluates");
    let mut renderer = deep_scene3d_render::Renderer::new(device, Default::default());
    deep_scene3d_render::draw_offscreen(device, &mut renderer, &scene, &args.look, None)
        .expect("the frame renders")
}

fn channels_apart(a: &[u8], b: &[u8], by: u8) -> usize {
    assert_eq!(a.len(), b.len(), "two pictures of one size");
    a.iter()
        .zip(b)
        .filter(|(a, b)| a.abs_diff(**b) > by)
        .count()
}

#[test]
fn a_view_asked_for_every_pass_draws_the_picture_the_app_draws() {
    let device = device();
    for history in HISTORY {
        let folder = Folder::new("picture");
        let call = |asks| parse(&mirror_and_flare_call(&folder, history, asks)).expect("a call");
        let (every, few) = (call(json!(true)), call(json!(false)));
        let app = drawn_as_the_app_draws(&device, &every);
        let [every, few] = [&every, &few].map(|args| drawn_by_the_view(&device, args));
        let (off, missing) = (
            channels_apart(&every, &app, 24),
            channels_apart(&few, &app, 24),
        );
        println!("history {history:?}: {off} channels off the app's picture, {missing} without the passes");
        assert!(
            missing > app.len() / 50,
            "history {history:?}: the mirror and the flare show in the app's picture, {missing} channels"
        );
        assert!(
            match history {
                None => every == app,
                Some(_) => off * 20 < missing,
            },
            "history {history:?}: {} of {} channels differ from the app's picture, {off} by more than 24, the most by {:?}",
            channels_apart(&every, &app, 0),
            app.len(),
            every.iter().zip(&app).map(|(a, b)| a.abs_diff(*b)).max()
        );
    }
}

fn traced_light_call(folder: &Folder, every_pass: Value) -> Value {
    let mut call = mirror_and_flare_call(folder, Some("antialias"), every_pass);
    let mut scene = json!({
        "format": 1, "profile": "scene", "title": "Traced light", "description": "A satin floor, a rolling ball and a wall, lit by rays.",
        "size": SIZE, "camera": "cam", "requires": {"modules": {"scene3d": "^1"}},
        "budget": {"class": "showpiece"}, "transport": {"span": "1s"},
        "light_policy": {"rays": "auto", "effects": ["reflections", "gi"], "reflections": {"max_roughness": 0.6},
            "gi": {"bounces": 1}, "per_sample": {"reflection": 1, "gi": 1}},
        "items": {
            "cam": {"kind": "camera@1", "params": {"projection": "perspective", "position": [0, -6, 2.5], "target": [0, 0, 0.6], "fov": 40, "near": 0.1, "far": 50}},
            "sky": {"kind": "sky@1", "params": {"top": [0.2, 0.3, 0.6, 1], "low": [0.7, 0.7, 0.7, 1]}},
            "sun": {"kind": "light.sun@1", "params": {"illuminance": 3, "shadow": false}, "at": {"rot": [-35, 25, 0]}},
            "satin": {"kind": "material@1", "params": {"base_color": [0.6, 0.6, 0.6, 1], "roughness": 0.4}},
            "red": {"kind": "material@1", "params": {"base_color": [0.9, 0.05, 0.05, 1], "roughness": 0.5}},
            "floor": {"kind": "mark.box@1", "params": {"size": [8, 8, 0.1]}, "at": {"pos": [0, 0, -0.05]}, "material": "satin"},
            "wall": {"kind": "mark.box@1", "params": {"size": [6, 0.1, 3]}, "at": {"pos": [0, 2, 1.5]}, "material": "red"},
            "ball": {"kind": "ball@1", "params": {"radius": 0.7}, "at": {"pos": [0, 0, 0.7]}, "material": "satin"},
        },
        "channels": {"roll": {"target": "items/ball/at/pos/0", "type": "f32", "keys": {
            "k0": {"t": "0s", "value": 0, "interp": "linear"}, "k1": {"t": "1s", "value": 1, "interp": "linear"}}}},
    });
    for (id, item) in scene["items"].as_object_mut().expect("its items") {
        (item["id"], item["name"], item["order"]) = (json!(id), json!(id), json!("a0000"));
    }
    let path = folder.0.join("traced.json");
    std::fs::write(&path, scene.to_string()).expect("the scene is written");
    call["scene"] = json!(path);
    call
}

#[test]
fn a_moving_view_smooths_the_light_its_rays_carry_and_times_that_work() {
    let rays_allowed = Startup {
        verdicts: Verdicts {
            hardware: true,
            emulated: false,
        },
        ..Default::default()
    };
    let gpu = Gpu::start(Backend::Gpu, &rays_allowed)
        .map_err(|r| r.reason)
        .expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let folder = Folder::new("smoothed");
    let [few, every] = [json!(false), json!(true)]
        .map(|asks| parse(&traced_light_call(&folder, asks)).expect("a call"));
    let play = played(&device, &few);
    let timed = timed_passes(&play);
    assert!(
        timed.contains("scene3d.rays_filter"),
        "the timed passes are {timed:?}"
    );
    let [few, every] = [&few, &every].map(|args| after_a_frame(&device, args));
    let made = few.created();
    assert!(
        made.is_empty(),
        "the first frame made {made:?} after the warm-up"
    );
    let [few, every] = [few, every].map(|view| view.pixels().expect("the frame's pixels"));
    let off = channels_apart(&few, &every, 4);
    assert!(
        off * 200 < few.len(),
        "{off} of {} channels differ from the picture of a view of every pass",
        few.len()
    );
}

#[test]
fn an_envelope_refuses_an_every_pass_that_is_neither_true_nor_false() {
    let folder = Folder::new("refusal");
    let refusal = parse(&mirror_and_flare_call(&folder, None, json!("all")))
        .err()
        .expect("the call is refused, not played without the passes it asks for");
    assert!(
        refusal.to_string().contains("every_pass"),
        "the refusal names every_pass: {refusal}"
    );
}

#[test]
fn envelope_refuses_a_pass_reading_an_image_it_does_not_hold() {
    let doc = picture_pass_payload("envelope");
    let look = deep_canvas_effects::particles::neutral_look(&json!({}));
    let look = Look3::read(&look).expect("the look reads");
    let look = crate::flat::CallLook::of(look, &json!({}));
    let refusal = checked(
        &doc,
        &look,
        "agent:alpha",
        Some([64, 64]),
        &mut Labels::new(),
        &Plants::of(None),
        None,
        None,
    )
    .err()
    .expect("the document is refused, not measured on its fallback");
    assert!(
        refused_naming_picture(&refusal),
        "asset_missing naming picture: {refusal}"
    );
}
