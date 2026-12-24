#![cfg(target_os = "macos")]

use std::io::Write;
use std::process::{Command, Stdio};

use deep_canvas::color::srgb_encode;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const SIDE: usize = 96;
const THROUGH: f64 = 0.92;

struct Picture(Vec<[f32; 4]>);

impl Picture {
    fn mean(&self, columns: std::ops::Range<usize>) -> [f64; 3] {
        let rows = SIDE * 4 / 10..SIDE * 6 / 10;
        let held: Vec<_> = rows
            .flat_map(|y| columns.clone().map(move |x| y * SIDE + x))
            .collect();
        [0, 1, 2].map(|c| {
            held.iter().map(|&at| f64::from(self.0[at][c])).sum::<f64>() / held.len() as f64
        })
    }

    fn over(mut self, ground: [f64; 3]) -> Self {
        for px in &mut self.0 {
            for (c, below) in ground.iter().enumerate() {
                px[c] += (1.0 - px[3]) * *below as f32;
            }
        }
        self
    }
}

fn film(sky: &Value, things: &Value) -> Value {
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "perspective", "position": [0, 0, 4], "target": [0, 0, 0],
                                               "fov": 50, "near": 0.05, "far": 100}},
    });
    let held = items.as_object_mut().expect("items");
    if !sky.is_null() {
        held.insert("sky".into(), json!({"kind": "sky@1", "params": sky}));
    }
    held.extend(things.as_object().expect("things").clone());
    for (k, (id, item)) in held.iter_mut().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["layer"] = json!("main");
        item["order"] = json!(format!("a{k:04}"));
    }
    json!({
        "format": 1, "id": "background-in-a-final", "profile": "scene", "title": "What a final shows behind its items",
        "description": "A #6292 fixture: items before a sky, or on the look's plain ground.",
        "size": [SIDE, SIDE], "camera": "cam", "seed": 6292, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

fn live_and_final(test: &str, doc: &Value) -> [Picture; 2] {
    with_assets(test, doc, &json!({}))
}

fn with_assets(test: &str, doc: &Value, assets: &Value) -> [Picture; 2] {
    let dir = std::env::temp_dir().join(format!("deep-6292-{test}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let path = dir.join("doc.json");
    std::fs::write(&path, doc.to_string()).expect("the document is written");
    let look = json!({"roles": {"ground": "#d9dde3"}});
    let live = json!({"call": "view3d", "class": "export", "doc": path, "look": look, "size": [SIDE, SIDE], "fps": 30,
                      "from": 0, "frames": 1, "capture": "every", "targets": ["linear"], "receipt": true, "assets": assets});
    let mut traced = live.clone();
    traced["export"] = json!({"frames": "path_traced", "path": {"samples": 128, "denoise": "none"},
                              "match": {"iou": 0, "exposure": 100}});
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    let line = json!({"out": dir, "calls": [live, traced]});
    writeln!(child.stdin.take().expect("stdin"), "{line}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let text = String::from_utf8_lossy(&out.stdout);
    let answer: Value = serde_json::from_str(text.lines().last().expect("an answer"))
        .unwrap_or_else(|e| panic!("the answer is JSON ({e}): {text}"));
    let pictures = [0, 1].map(|k| {
        let name = answer["replies"][k]["frames"][0]["linear"]
            .as_str()
            .unwrap_or_else(|| panic!("the linear frame of call {k}: {answer}"));
        let bytes = std::fs::read(dir.join(format!("{name}.f32"))).expect("the linear frame");
        Picture(bytemuck::pod_collect_to_vec(&bytes))
    });
    std::fs::remove_dir_all(&dir).expect("the test's folder is removed");
    pictures
}

fn panes(roughness: f64) -> Value {
    json!({
        "glass": {"kind": "material@1", "params": {"base_color": [1, 1, 1, 1], "metallic": 0, "roughness": roughness,
                                                    "transmission": 1, "ior": 1.5}},
        "pane": {"kind": "mark.box@1", "params": {"size": [1.6, 3, 0.05]}, "at": {"pos": [0, 0, 0]}, "material": "glass"},
    })
}

fn ball() -> Value {
    json!({
        "grey": {"kind": "material@1", "params": {"base_color": [0.4, 0.4, 0.4, 1], "metallic": 0, "roughness": 1}},
        "ball": {"kind": "ball@1", "params": {"radius": 0.1}, "at": {"pos": [-1, -1, 0]}, "material": "grey"},
    })
}

fn near(got: [f64; 3], want: [f64; 3], within: f64, what: &str) {
    for c in 0..3 {
        assert!(
            (got[c] - want[c]).abs() <= within * want[c],
            "{what}: {got:?}, wanted {want:?}"
        );
    }
}

fn most_match(live: &Picture, traced: &Picture) {
    let code = |v: f32| srgb_encode(f64::from(v)) * 255.0;
    let off = (live.0.iter().zip(&traced.0))
        .filter(|(a, b)| (0..3).any(|c| (code(a[c]) - code(b[c])).abs() > 2.0))
        .count();
    assert!(off * 100 < SIDE * SIDE, "{off} of {} pixels", SIDE * SIDE);
}

fn video() -> std::path::PathBuf {
    let out = std::env::temp_dir().join(format!("deep-6292-{}.mp4", std::process::id()));
    let ramps = "nullsrc=s=256x128:r=30:d=0.2,geq=r='X':g='2*Y':b='255-X'";
    let made = Command::new("ffmpeg")
        .args(["-y", "-loglevel", "error", "-f", "lavfi", "-i", ramps])
        .args([
            "-c:v", "libx264", "-qp", "4", "-bf", "0", "-pix_fmt", "yuv420p",
        ])
        .arg(&out)
        .status();
    assert!(
        made.is_ok_and(|s| s.success()),
        "BLOCKED: ffmpeg could not make the fixture video"
    );
    out
}

#[test]
fn the_final_shows_the_frame_of_a_video_background() {
    let path = video();
    let digest = Sha256::digest(std::fs::read(&path).expect("the fixture video"));
    let asset: String = digest.iter().map(|b| format!("{b:02x}")).collect();
    let sky = json!({"ambient_top": [0.3, 0.3, 0.3], "ambient_low": [0.2, 0.1, 0.1], "background_intensity": 0.5,
                     "background": {"video": {"asset": asset, "frames": {"start": "0s", "in": 0, "rate": [1, 1]}}}});
    let assets = json!({asset: path});
    let [live, traced] = with_assets("video", &film(&sky, &ball()), &assets);
    std::fs::remove_file(path).expect("the fixture video is removed");
    let middle = live.mean(SIDE * 9 / 20..SIDE * 11 / 20);
    near(middle, [0.108; 3], 0.1, "the frame's middle at half light");
    most_match(&live, &traced);
}

#[test]
fn the_final_shows_the_skys_own_colors_moon_and_intensity() {
    let sky = json!({"top": [0.1, 0.3, 0.9, 1], "low": [0.9, 0.6, 0.3, 1], "background_intensity": 0.5,
                     "moon": {"azimuth": 10, "elevation": 12, "radius": 3},
                     "ambient_top": [0.3, 0.3, 0.3], "ambient_low": [0.2, 0.1, 0.1]});
    let [live, traced] = live_and_final("sky", &film(&sky, &ball()));
    most_match(&live, &traced);
}

#[test]
fn a_sky_that_only_lights_leaves_the_looks_ground_behind_the_items() {
    let sky = json!({"ambient_top": [0.1, 0.2, 0.8], "ambient_low": [0.1, 0.2, 0.8]});
    let [live, traced] = live_and_final("ambient", &film(&sky, &panes(0.0)));
    let ground = live.mean(0..8);
    near(
        traced.over(ground).mean(0..8),
        ground,
        0.01,
        "beside the pane",
    );
}

#[test]
fn glass_shows_the_background_the_camera_sees_behind_it() {
    let shown = [0.8, 0.3, 0.1];
    let light = [0.1, 0.2, 0.8];
    let sky = json!({"top": [0.8, 0.3, 0.1, 1], "low": [0.8, 0.3, 0.1, 1], "ambient_top": light, "ambient_low": light});
    for roughness in [0.0, 0.3] {
        let middle = SIDE * 9 / 20..SIDE * 11 / 20;
        let [_, traced] = live_and_final("sky-pane", &film(&sky, &panes(roughness)));
        let through = [0, 1, 2].map(|c| THROUGH * shown[c] + (1.0 - THROUGH) * light[c]);
        let within = if roughness == 0.0 { 0.02 } else { 0.15 };
        near(traced.mean(middle.clone()), through, within, "before a sky");

        let [live, traced] = live_and_final("ground-pane", &film(&Value::Null, &panes(roughness)));
        let ground = live.mean(0..8);
        let through = ground.map(|v| THROUGH * v);
        near(
            traced.over(ground).mean(middle),
            through,
            within,
            "on the ground",
        );
    }
}
