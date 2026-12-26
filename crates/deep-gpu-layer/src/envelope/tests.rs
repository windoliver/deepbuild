use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use super::{checked, draw, opened, parse, play, Args, Drawn, Plants, Played};
use crate::budget::tests::{picture_pass_payload, refused_naming_picture};
use crate::live::Admitted;
use crate::liveview::{Kit, Timer};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Labels;
use deep_gpu::device::{Backend, Device, Gpu};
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
    view.pixels().expect("the frame's pixels")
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
