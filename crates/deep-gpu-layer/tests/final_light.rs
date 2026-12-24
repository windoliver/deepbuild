#![cfg(target_os = "macos")]

use std::f64::consts::{PI, TAU};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const TILE: usize = 16;
const MAP: [usize; 2] = [1024, 512];

fn folder(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("deep-1391-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    dir
}

fn rgbe(light: f64) -> [u8; 4] {
    let exponent = light.log2().floor() as i32 + 1;
    let digits = (light * 2f64.powi(8 - exponent)).min(255.0) as u8;
    [digits, digits, digits, (exponent + 128) as u8]
}

fn environment(dir: &Path, light: impl Fn([f64; 3]) -> f64) -> (String, PathBuf) {
    let [w, h] = MAP;
    let mut bytes = format!("#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y {h} +X {w}\n").into_bytes();
    for i in 0..w * h {
        let phi = ((i % w) as f64 + 0.5) / w as f64 * TAU - PI;
        let theta = ((i / w) as f64 + 0.5) / h as f64 * PI;
        let toward = [
            theta.sin() * phi.sin(),
            theta.cos(),
            -theta.sin() * phi.cos(),
        ];
        bytes.extend(rgbe(light(toward)));
    }
    let sha: String = (Sha256::digest(&bytes).iter())
        .map(|b| format!("{b:02x}"))
        .collect();
    let file = dir.join(format!("{sha}.hdr"));
    std::fs::write(&file, &bytes).expect("the environment is written");
    (sha, file)
}

fn sky(environment: Option<&str>) -> Value {
    let mut params = json!({"top": [0, 0, 0, 1], "low": [0, 0, 0, 1], "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]});
    if let Some(sha) = environment {
        params["environment"] = json!({"from": sha, "intensity": 1});
    }
    json!({"kind": "sky@1", "params": params})
}

fn camera(position: [f64; 3], width: f64) -> Value {
    json!({"kind": "camera@1", "params": {"projection": "orthographic", "position": position, "target": [0, 0, 0],
                                          "view_width": width, "near": 0.05, "far": 100}})
}

struct Shot {
    size: usize,
    items: Value,
    environment: Option<(String, PathBuf)>,
    path: Option<Value>,
}

struct Frame {
    light: Vec<[f32; 4]>,
    errors: Vec<f32>,
    receipt: Value,
}

impl Frame {
    fn green(&self) -> f64 {
        let sum: f64 = self.light.iter().map(|px| f64::from(px[1])).sum();
        sum / self.light.len() as f64
    }
}

fn call(dir: &Path, at: usize, shot: &Shot) -> Value {
    let mut items = shot.items.clone();
    for (k, (id, item)) in (items.as_object_mut().expect("items").iter_mut()).enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["layer"] = json!("main");
        item["order"] = json!(format!("a{k:04}"));
    }
    let size = [shot.size, shot.size];
    let doc = json!({
        "format": 1, "id": "light-1391", "profile": "scene", "title": "A final's light",
        "description": "A #1391 fixture.", "size": size, "camera": "cam", "seed": 1391, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    });
    let file = dir.join(format!("doc-{at}.json"));
    std::fs::write(&file, doc.to_string()).expect("the document is written");
    let mut assets = json!({});
    if let Some((sha, map)) = &shot.environment {
        assets[sha] = json!(map);
    }
    let mut call = json!({"call": "view3d", "class": "export", "doc": file, "look": deep_canvas_effects::particles::neutral_look(&doc),
                          "size": size, "fps": 30, "from": 0, "frames": 1, "capture": "every", "targets": ["linear"], "receipt": true, "assets": assets});
    if let Some(path) = &shot.path {
        call["export"] =
            json!({"frames": "path_traced", "path": path, "match": {"iou": 0, "exposure": 100}});
    }
    call
}

fn floats(dir: &Path, name: &Value) -> Vec<f32> {
    let name = (name.as_str()).unwrap_or_else(|| panic!("a file's name, not {name}"));
    let bytes = std::fs::read(dir.join(format!("{name}.f32"))).expect("the named file");
    (bytes.as_chunks::<4>().0.iter())
        .map(|b| f32::from_le_bytes(*b))
        .collect()
}

fn toward(turn: f64, up: f64) -> [f64; 3] {
    [up.cos() * turn.sin(), up.sin(), -up.cos() * turn.cos()]
}

fn sunny(dir: &Path, sun: [f64; 3], radiance: f64) -> (String, PathBuf) {
    let edge = 0.25_f64.to_radians();
    let soft = PI / MAP[1] as f64;
    environment(dir, |d| {
        let off = (d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2])
            .min(1.0)
            .acos();
        0.25 + radiance * ((edge - off) / soft + 0.5).clamp(0.0, 1.0)
    })
}

fn floor(size: usize, map: (String, PathBuf), surface: Value, path: Option<Value>) -> Shot {
    Shot {
        size,
        items: json!({
            "cam": camera([0.0, 5.0, 5.0], 1.0), "sky": sky(Some(&map.0)),
            "surface": {"kind": "material@1", "params": surface},
            "floor": {"kind": "mark.box@1", "params": {"size": [40, 0.1, 40]}, "at": {"pos": [0, -0.05, 0]}, "material": "surface"},
        }),
        environment: Some(map),
        path,
    }
}

fn matte() -> Value {
    json!({"base_color": [0.8, 0.8, 0.8, 1], "metallic": 0, "roughness": 1, "specular_level": 0, "diffuse_roughness": 0})
}

fn drawn(name: &str, shots: impl FnOnce(&Path) -> Vec<Shot>) -> Vec<Frame> {
    drawn_by(&[], name, shots)
}

fn drawn_by(planted: &[&str], name: &str, shots: impl FnOnce(&Path) -> Vec<Shot>) -> Vec<Frame> {
    let dir = folder(name);
    let shots = shots(&dir);
    let calls: Vec<Value> = (shots.iter().enumerate())
        .map(|(at, shot)| call(&dir, at, shot))
        .collect();
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .args(planted)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    writeln!(
        child.stdin.take().expect("stdin"),
        "{}",
        json!({"out": dir, "calls": calls})
    )
    .expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let text = String::from_utf8_lossy(&out.stdout);
    let answer: Value = serde_json::from_str(text.lines().last().expect("an answer"))
        .unwrap_or_else(|e| panic!("the answer is JSON ({e}): {text}"));
    let frames = (shots.iter().enumerate())
        .map(|(k, shot)| {
            let reply = &answer["replies"][k];
            let linear = floats(&dir, &reply["frames"][0]["linear"]);
            let stops = shot.path.as_ref().is_some_and(|p| p.get("stop").is_some());
            Frame {
                light: linear.as_chunks::<4>().0.to_vec(),
                errors: if stops {
                    floats(&dir, &reply["receipt"]["final"]["error_map"][0])
                } else {
                    Vec::new()
                },
                receipt: reply["receipt"]["final"].clone(),
            }
        })
        .collect();
    let _ = std::fs::remove_dir_all(&dir);
    frames
}

#[test]
fn identical_panes_report_an_error_as_large_as_they_differ() {
    const ACROSS: usize = 8;
    let finals = drawn("panes", |_| {
        let mut items = json!({
            "cam": camera([0.0, 0.0, 5.0], ACROSS as f64), "sky": sky(None),
            "dark": {"kind": "material@1", "params": {"base_color": [0.2, 0.2, 0.2, 1], "unlit": true}},
            "clear": {"kind": "material@1", "params": {"base_color": [0.8, 0.8, 0.8, 1], "unlit": true, "alpha_mode": "blend", "alpha": 0.5}},
            "wall": {"kind": "mark.box@1", "params": {"size": [20, 20, 0.1]}, "at": {"pos": [0, 0, -2]}, "material": "dark"},
        });
        for k in 0..ACROSS * ACROSS {
            let at = |c: usize| c as f64 - (ACROSS as f64 - 1.0) / 2.0;
            items[format!("pane{k}")] = json!({"kind": "mark.box@1", "params": {"size": [1, 1, 0.01]}, "material": "clear",
                                              "at": {"pos": [at(k % ACROSS), at(k / ACROSS), 0]}});
        }
        vec![Shot {
            size: ACROSS * TILE,
            items,
            environment: None,
            path: Some(json!({"samples": 256, "stop": {"noise": 1e-9}})),
        }]
    });
    let Frame { light, errors, .. } = &finals[0];
    let mut panes = vec![0.0; ACROSS * ACROSS];
    for (i, px) in light.iter().enumerate() {
        let across = ACROSS * TILE;
        panes[i / across / TILE * ACROSS + i % across / TILE] += f64::from(px[1]);
    }
    let count = panes.len() as f64;
    let mean = panes.iter().sum::<f64>() / count;
    let apart = (panes.iter()).map(|p| (p / mean).ln().abs()).sum::<f64>() / count;
    let reported = errors.iter().map(|e| f64::from(*e)).sum::<f64>() / count;
    assert!(
        reported > apart,
        "64 panes that should look alike differ by {apart:.5} on average, and their tiles report an error of {reported:.5}"
    );
}

#[test]
fn a_dispersive_ball_in_a_white_room_loses_no_more_blue_than_red() {
    let finals = drawn("dispersion", |dir| {
        let white = environment(dir, |_| 1.0);
        let glass = json!({"base_color": [1, 1, 1, 1], "metallic": 0, "roughness": 0, "transmission": 1, "ior": 1.5, "dispersion": 1});
        vec![Shot {
            size: 384,
            items: json!({
                "cam": camera([0.0, 0.0, 5.0], 2.2), "sky": sky(Some(&white.0)),
                "glass": {"kind": "material@1", "params": glass},
                "ball": {"kind": "ball@1", "params": {"radius": 1, "segments": 256}, "material": "glass"},
            }),
            environment: Some(white),
            path: Some(json!({"samples": 16, "stop": {"noise": 1e-9, "min": 16, "every": 16}})),
        }]
    });
    let missing = |channel: usize| -> f32 {
        (finals[0].light.iter())
            .map(|px| (1.0 - px[channel]).max(0.0))
            .sum()
    };
    let [red, blue] = [missing(0), missing(2)];
    assert!(
        blue < 2.0 * red,
        "the ball's rim lost {blue} of blue and {red} of red"
    );
}

#[test]
fn a_small_sun_leaves_no_bright_specks_on_a_matte_floor() {
    let finals = drawn("suns", |dir| {
        (0..12)
            .map(|k| {
                let up = (30.0 + 3.7 * f64::from(k)).to_radians();
                let map = sunny(dir, toward(f64::from(k) * 2.4, up), 3e4);
                let path = json!({"samples": 64, "stop": {"noise": 1e-9}});
                floor(256, map, matte(), Some(path))
            })
            .collect()
    });
    let specks: Vec<usize> = (finals.iter())
        .map(|f| {
            let mut floor: Vec<f32> = f.light.iter().map(|px| px[1]).collect();
            floor.sort_by(f32::total_cmp);
            let usual = floor[floor.len() / 2];
            floor.iter().filter(|px| **px > 2.0 * usual).count()
        })
        .collect();
    assert_eq!(
        specks, [0; 12],
        "pixels over twice their floor's usual light, a picture for each sun"
    );
}

#[test]
fn a_sun_eight_times_as_bright_adds_eight_times_the_light() {
    let metal = json!({"base_color": [0.8, 0.8, 0.8, 1], "metallic": 1, "roughness": 0.5});
    let frames = drawn("bright", |dir| {
        let mut shots = Vec::new();
        for radiance in [0.0, 3e4, 2.4e5] {
            let map = sunny(dir, toward(0.0, 50f64.to_radians()), radiance);
            let path = json!({"samples": 256});
            shots.push(floor(128, map.clone(), matte(), Some(path)));
            shots.push(floor(128, map, metal.clone(), None));
        }
        shots
    });
    for (k, frame) in ["a final", "a real-time frame"].iter().enumerate() {
        let [sky, sun, bright] = [0, 2, 4].map(|at| frames[at + k].green());
        let times = (bright - sky) / (sun - sky);
        assert!(
            (times - 8.0).abs() < 0.2,
            "the sun adds {times:.3} times as much to {frame}: {sky:.4} without it, {sun:.4} at 30,000, {bright:.4} at 240,000"
        );
    }
}

#[test]
fn a_final_over_a_megapixel_stops_at_the_same_samples_whole_and_in_traced_tiles() {
    const NOISE: f32 = 0.06;
    let shots = |dir: &Path| {
        let map = sunny(dir, toward(0.6, 50f64.to_radians()), 3e4);
        let stop = json!({"noise": NOISE, "min": 16, "every": 16});
        let asked = json!({"samples": 64, "stop": stop});
        let mut shot = floor(1100, map, matte(), Some(asked));
        shot.items["glass"] = json!({"kind": "material@1", "params": {"base_color": [1, 1, 1, 1], "metallic": 0, "roughness": 0,
                                                                         "transmission": 1, "ior": 1.5, "dispersion": 1}});
        shot.items["ball"] = json!({"kind": "ball@1", "params": {"radius": 0.12}, "at": {"pos": [0.46, 0.12, -0.2]}, "material": "glass"});
        vec![shot]
    };
    let tiled = &drawn("tiled", shots)[0];
    let whole = &drawn_by(&["--planted", "final_untiled"], "untiled", shots)[0];
    assert_eq!(tiled.receipt["tile"], json!([1024, 1024]));
    assert_eq!(whole.receipt["tile"], json!([1100, 1100]));
    let taken = &tiled.receipt["samples"];
    assert!(
        taken["median"].as_u64() < Some(64) && taken["max"] == 64,
        "{taken}"
    );
    assert_eq!(whole.receipt["samples"], *taken);
    assert!(tiled.errors == whole.errors, "a tile's error differs");
    let apart = (tiled.light.iter().zip(&whole.light)).filter(|(a, b)| a != b);
    assert_eq!(apart.count(), 0, "pixels that differ");
}
