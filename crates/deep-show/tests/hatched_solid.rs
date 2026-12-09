use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOC: &str = "01JB4867H0000000000000000A";
const SIZE: u32 = 128;
const LOOK: &str = include_str!("../../deep-canvas-marks/looks/notebook_pencil.json");

fn put(root: &Path, bytes: &[u8]) -> String {
    let sha: String = Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    let dir = root.join(&sha[..2]);
    std::fs::create_dir_all(&dir).expect("the store's folder");
    std::fs::write(dir.join(&sha[2..]), bytes).expect("the file is kept");
    sha
}

fn shown_under_the_pencil_look(
    kind: &str,
    params: Value,
    name: &str,
    lights: Value,
) -> (Value, Option<image::RgbImage>) {
    shown_under(
        LOOK,
        kind,
        params,
        name,
        lights,
        json!({"pos": [0, 0.055, 0]}),
        0.32,
    )
}

fn shown_under(
    look: &str,
    kind: &str,
    params: Value,
    name: &str,
    lights: Value,
    at: Value,
    eye: f64,
) -> (Value, Option<image::RgbImage>) {
    let root =
        std::env::temp_dir().join(format!("deep-show-hatched-{name}-{}", std::process::id()));
    let sha = put(&root, look.as_bytes());
    let item = |kind: &str, order: &str, params: Value| json!({"id": order, "name": order, "kind": kind, "order": order, "params": params});
    let mut jar = item(kind, "jar", params);
    jar["material"] = json!("m_p");
    if kind == "mark.box@1" {
        jar["at"] = at;
    }
    let mut document = json!({
        "format": 1, "profile": "scene", "title": "Jar", "description": "A hatched jar under the pencil look.",
        "size": [SIZE, SIZE], "camera": "cam", "requires": {"modules": {"scene3d": "^1"}},
        "look": {"asset": "notebook_pencil@1"}, "assets": {"notebook_pencil": {"sha256": sha, "license": "Apache-2.0"}},
        "items": {
            "cam": item("camera@1", "cam", json!({"projection": "perspective", "position": [0, 0.06, eye], "target": [0, 0.055, 0], "fov": 40})),
            "m_p": item("material@1", "m_p", json!({"base_color": [0.95, 0.94, 0.9]})),
            "jar": jar,
        },
    });
    for (id, light) in lights.as_object().into_iter().flatten() {
        document["items"][id] = item(
            light["kind"].as_str().unwrap_or_default(),
            id,
            light["params"].clone(),
        );
    }
    if let Some(exposure) = lights.pointer("/sun/exposure") {
        document["items"]["cam"]["params"]["exposure"] = exposure.clone();
    }
    let scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [{"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document,
                   "size": [SIZE, SIZE], "include": ["issues", "pixels"]}],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show exits");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON line");
    let reply = answer["replies"][0].clone();
    let frame = reply["snapshots"][0]["sha256"].as_str().map(|sha| {
        let png = std::fs::read(root.join(&sha[..2]).join(&sha[2..])).expect("the snapshot");
        if let Some(dir) = std::env::var_os("DEEP_SHOW_HATCH_OUT") {
            let _ = std::fs::create_dir_all(&dir);
            let _ = std::fs::write(Path::new(&dir).join(format!("{name}.png")), &png);
        }
        image::load_from_memory(&png).expect("a PNG").to_rgb8()
    });
    let _ = std::fs::remove_dir_all(&root);
    (reply, frame)
}

fn luma(p: &image::Rgb<u8>) -> f64 {
    0.2126 * f64::from(p.0[0]) + 0.7152 * f64::from(p.0[1]) + 0.0722 * f64::from(p.0[2])
}

fn jar_lumas(kind: &str, params: Value, name: &str, lights: Value) -> Vec<f64> {
    let (reply, frame) = shown_under_the_pencil_look(kind, params, name, lights);
    assert_eq!(reply["outcome"], "presented", "{reply}");
    let frame = frame.unwrap_or_else(|| panic!("a frame is drawn: {reply}"));
    (44..84)
        .flat_map(|y| (54..74).map(move |x| (x, y)))
        .map(|(x, y)| luma(frame.get_pixel(x, y)))
        .collect()
}

fn assert_light_with_hatching(kind: &str, params: Value, name: &str, lights: Value) {
    let lumas = jar_lumas(kind, params, name, lights);
    let light = lumas.iter().filter(|l| **l > 150.0).count();
    let lines = lumas.iter().filter(|l| **l < 120.0).count();
    assert!(
        light * 2 > lumas.len(),
        "{name}: most of the jar is light, {light} of {} pixels light",
        lumas.len()
    );
    assert!(
        lines * 20 > lumas.len(),
        "{name}: the hatch draws dark ink lines on the jar, {lines} of {} pixels dark",
        lumas.len()
    );
}

#[test]
fn a_lathe_with_a_hatch_fill_draws_its_material_hatched_not_black() {
    assert_light_with_hatching(
        "lathe@1",
        json!({"outline": [[0, 0], [0.04, 0], [0.04, 0.1], [0.035, 0.11]], "paint": {"fill": {"fill": "fill", "role": "ink"}}}),
        "lathe",
        json!({}),
    );
}

#[test]
fn a_box_with_a_hatch_fill_draws_its_material_hatched_not_black() {
    assert_light_with_hatching(
        "mark.box@1",
        json!({"size": [0.08, 0.11, 0.08], "paint": {"fill": {"fill": "fill", "role": "ink"}}}),
        "box",
        json!({}),
    );
}

#[test]
fn a_hatched_box_under_a_sun_and_the_cameras_exposure_stays_light_with_ink_lines() {
    assert_light_with_hatching(
        "mark.box@1",
        json!({"size": [0.08, 0.11, 0.08], "paint": {"fill": {"fill": "fill", "role": "ink"}}}),
        "box_lit",
        json!({
            "sun": {"kind": "light.sun@1", "exposure": 3.1, "params": {"illuminance": 30, "temperature": 5400}},
            "sky": {"kind": "sky@1", "params": {"top": "#f3f1ec", "low": "#e9e6df", "ambient_top": [0.62, 0.63, 0.66], "ambient_low": [0.42, 0.42, 0.42]}},
        }),
    );
}

#[test]
fn a_fill_the_look_does_not_name_is_refused_at_the_items_fill() {
    let (reply, _) = shown_under_the_pencil_look(
        "lathe@1",
        json!({"outline": [[0, 0], [0.04, 0], [0.04, 0.1], [0.035, 0.11]], "paint": {"fill": {"fill": "crayon"}}}),
        "absent",
        json!({}),
    );
    assert_ne!(reply["outcome"], "presented", "{reply}");
    let at: Vec<&str> = (reply["issues"].as_array().into_iter().flatten())
        .filter_map(|i| i["path"].as_str())
        .collect();
    assert!(
        at.iter()
            .any(|p| p.starts_with("items/jar/params/paint/fill/fill")),
        "{reply}"
    );
}

#[test]
fn a_hatch_by_tone_under_a_sun_and_the_cameras_exposure_draws_its_bands_on_a_turned_boxs_shaded_faces(
) {
    let mut look: Value = serde_json::from_str(LOOK).expect("the shipped look");
    look["fills"]["fill"] =
        json!({"kind": "hatch", "seed": "item", "by_tone": [{"below": 0.95, "passes": 1}]});
    let (reply, frame) = shown_under(
        &look.to_string(),
        "mark.box@1",
        json!({"size": [0.08, 0.11, 0.08], "paint": {"fill": {"fill": "fill", "role": "ink"}}}),
        "box_by_tone",
        json!({
            "sun": {"kind": "light.sun@1", "exposure": 3.1, "params": {"illuminance": 30, "temperature": 5400}},
            "sky": {"kind": "sky@1", "params": {"top": "#f3f1ec", "low": "#e9e6df", "ambient_top": [0.62, 0.63, 0.66], "ambient_low": [0.42, 0.42, 0.42]}},
        }),
        json!({"pos": [0, 0.055, 0], "rot": [0, 35, 0]}),
        0.32,
    );
    assert_eq!(reply["outcome"], "presented", "{reply}");
    let frame = frame.unwrap_or_else(|| panic!("a frame is drawn: {reply}"));
    let lumas: Vec<f64> = (44..84)
        .flat_map(|y| (54..74).map(move |x| (x, y)))
        .map(|(x, y)| luma(frame.get_pixel(x, y)))
        .collect();
    let lines = lumas.iter().filter(|l| **l < 120.0).count();
    assert!(
        lines * 20 > lumas.len(),
        "the band below 0.95 draws ink lines on the box, {lines} of {} pixels dark",
        lumas.len()
    );
}

fn stripe_period_px(eye: f64, name: &str) -> f64 {
    let (reply, frame) = shown_under(
        LOOK,
        "mark.box@1",
        json!({"size": [0.08, 0.11, 0.08], "paint": {"fill": {"fill": "fill", "role": "ink"}}}),
        name,
        json!({}),
        json!({"pos": [0, 0.055, 0]}),
        eye,
    );
    assert_eq!(reply["outcome"], "presented", "{reply}");
    let frame = frame.unwrap_or_else(|| panic!("a frame is drawn: {reply}"));
    let (mut lines, mut across) = (0usize, 0usize);
    for y in 48..80 {
        let dark: Vec<bool> = (48..80)
            .map(|x| luma(frame.get_pixel(x, y)) < 150.0)
            .collect();
        lines += dark.windows(2).filter(|w| !w[0] && w[1]).count();
        across += dark.len();
    }
    assert!(lines > 0, "{name}: the hatch draws lines on the box");
    across as f64 / lines as f64
}

#[test]
fn a_hatch_on_a_box_keeps_its_stripe_spacing_in_px_as_the_camera_comes_closer() {
    let far = stripe_period_px(0.32, "period_far");
    let near = stripe_period_px(0.18, "period_near");
    assert!(
        near < far * 1.45,
        "the gap is px at design size: {far:.1} px between stripes far and {near:.1} px near"
    );
}
