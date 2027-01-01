#![cfg(target_os = "macos")]

use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc::channel;
use std::time::Duration;

use deep_canvas::color::srgb_decode;
use serde_json::{json, Value};

const SIDE: usize = 64;
const WITHIN: f64 = 0.02;
const TINT: [f64; 3] = [0.9, 0.5, 0.1];
const SKY: [f64; 3] = [0.2, 0.3, 0.5];
const LONGEST: Duration = Duration::from_secs(180);

fn document(items: Vec<(&str, Value)>) -> Value {
    let items: serde_json::Map<String, Value> = items
        .into_iter()
        .enumerate()
        .map(|(k, (id, mut item))| {
            item["id"] = json!(id);
            item["name"] = json!(id);
            item["layer"] = json!("main");
            item["order"] = json!(format!("a{k:04}"));
            (id.to_string(), item)
        })
        .collect();
    json!({
        "format": 1, "id": "media-1394", "profile": "scene", "title": "Media in a final",
        "description": "A #1394 fixture: media a final draws beside the reference.",
        "size": [SIDE, SIDE], "camera": "cam", "seed": 1394, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

fn straight_on(near: f64, far: f64, from: f64) -> (&'static str, Value) {
    (
        "cam",
        json!({"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, from],
            "target": [0, 0, 0], "view_width": 1, "near": near, "far": far}}),
    )
}

fn perspective(
    position: [f64; 3],
    target: [f64; 3],
    fov: f64,
    reach: [f64; 2],
) -> (&'static str, Value) {
    (
        "cam",
        json!({"kind": "camera@1", "params": {"projection": "perspective", "position": position,
            "target": target, "fov": fov, "near": reach[0], "far": reach[1]}}),
    )
}

fn sky(color: [f64; 3]) -> (&'static str, Value) {
    let painted = [color[0], color[1], color[2], 1.0];
    (
        "sky",
        json!({"kind": "sky@1", "params": {"top": painted, "low": painted, "ambient_top": color, "ambient_low": color}}),
    )
}

fn sun() -> (&'static str, Value) {
    (
        "sun",
        json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": true},
            "at": {"rot": [-35, 0, 0]}}),
    )
}

fn gray() -> (&'static str, Value) {
    (
        "gray",
        json!({"kind": "material@1", "params": {"base_color": [0.5, 0.5, 0.5, 1], "metallic": 0, "roughness": 1}}),
    )
}

fn block(id: &'static str, size: [f64; 3], pos: [f64; 3]) -> (&'static str, Value) {
    (
        id,
        json!({"kind": "mark.box@1", "params": {"size": size}, "at": {"pos": pos}, "material": "gray"}),
    )
}

fn fog(id: &'static str, side: f64, sigma_a: [f64; 3], sigma_s: [f64; 3]) -> (&'static str, Value) {
    let medium = json!({"sigma_a": sigma_a, "sigma_s": sigma_s});
    (
        id,
        json!({"kind": "volume@1", "params": {"kind": "fog", "shape": "box", "size": [side, side, side],
            "edge": 0, "density": 1, "medium": medium}}),
    )
}

fn kept_grid(name: &str, values: &[u8]) -> (String, PathBuf) {
    let kept = std::env::temp_dir().join(format!("deep-1394-grid-{name}-{}", std::process::id()));
    std::fs::write(&kept, values).expect("the grid is written");
    (deep_canvas::canon::sha256_hex(values), kept)
}

fn smoke(sha: &str, cells: usize, side: f64) -> (&'static str, Value) {
    (
        "smoke",
        json!({"kind": "volume@1", "params": {"kind": "smoke", "grid": sha, "dims": [cells, cells, cells],
            "dtype": "f32", "size": [side, side, side], "medium": {"sigma_a": [2, 2, 2], "sigma_s": [0, 0, 0]}}}),
    )
}

fn leaving_out(names: &[&str], mut camera: (&'static str, Value)) -> (&'static str, Value) {
    camera.1["params"]["leaves_out"] = json!(names);
    camera
}

fn lit_wall_behind(media: [&str; 2]) -> Value {
    let mut items = vec![
        straight_on(0.05, 40.0, 5.0),
        sky([0.0; 3]),
        sun(),
        gray(),
        block("wall", [8.0, 8.0, 0.2], [0.0, 0.0, -1.2]),
    ];
    items.extend(media.map(|id| match id {
        "tint" => fog("tint", 2.0, TINT, [0.0; 3]),
        _ => fog("haze", 2.0, [0.0; 3], [0.4, 0.6, 0.8]),
    }));
    document(items)
}

enum Shot {
    Reference(u32),
    Final(u32),
    Live,
}

struct Run<'a> {
    name: &'a str,
    side: usize,
    picture: &'a str,
    frames: usize,
    assets: Value,
    planted: Option<&'a str>,
}

impl<'a> Run<'a> {
    fn of(name: &'a str) -> Run<'a> {
        Run {
            name,
            side: SIDE,
            picture: "linear",
            frames: 1,
            assets: Value::Null,
            planted: None,
        }
    }

    fn call(&self, shot: &Shot, path: &Path, doc: &Value) -> Value {
        let mut look = deep_canvas_effects::particles::neutral_look(doc);
        look["roles"]["ground"] = json!("#f0e0d0");
        look["tone_map"] = json!("none");
        let size = [self.side, self.side];
        let mut call = match shot {
            Shot::Reference(samples) => {
                json!({"call": "medium_reference", "samples": samples, "seed": 5})
            }
            Shot::Final(samples) => {
                json!({"call": "view3d", "class": "export", "fps": 30, "from": 0, "frames": self.frames, "capture": "every",
                    "targets": [self.picture], "export": {"frames": "path_traced", "path": {"samples": samples},
                    "match": {"iou": 0, "exposure": 1000}}})
            }
            Shot::Live => {
                json!({"call": "view3d", "class": "export", "fps": 30, "from": 0, "frames": 1, "capture": "every",
                    "targets": [self.picture], "volumes": true})
            }
        };
        call["doc"] = json!(path);
        call["look"] = look;
        call["size"] = json!(size);
        if !self.assets.is_null() {
            call["assets"] = self.assets.clone();
        }
        call
    }

    fn replies(&self, shots: &[(Shot, Value)]) -> Vec<Result<[f64; 3], Value>> {
        let dir =
            std::env::temp_dir().join(format!("deep-1394-{}-{}", self.name, std::process::id()));
        std::fs::create_dir_all(&dir).expect("the test's folder");
        let calls: Vec<Value> = shots
            .iter()
            .enumerate()
            .map(|(k, (shot, doc))| {
                let path = dir.join(format!("{k}.json"));
                std::fs::write(&path, doc.to_string()).expect("the document is written");
                self.call(shot, &path, doc)
            })
            .collect();
        let means = answers(&dir, &calls, self.planted)
            .into_iter()
            .map(|reply| self.mean_of(&dir, &reply).ok_or(reply))
            .collect();
        let _ = std::fs::remove_dir_all(&dir);
        means
    }

    fn mean_of(&self, dir: &Path, reply: &Value) -> Option<[f64; 3]> {
        let name = reply["frames"][self.frames - 1][self.picture].as_str()?;
        let read =
            |kind: &str| std::fs::read(dir.join(format!("{name}.{kind}"))).expect("the frame");
        let pixels: Vec<[f64; 4]> = match self.picture {
            "linear" => {
                let bytes = read("f32");
                let of = |p: &[u8; 16]| {
                    let (channels, _) = p.as_chunks::<4>();
                    std::array::from_fn(|c| f64::from(f32::from_le_bytes(channels[c])))
                };
                bytes.as_chunks::<16>().0.iter().map(of).collect()
            }
            _ => {
                let shown = image::load_from_memory(&read("png")).expect("the picture");
                let bytes = shown.to_rgba8().into_raw();
                let of = |p: &[u8; 4]| p.map(|v| srgb_decode(f64::from(v) / 255.0));
                bytes.as_chunks::<4>().0.iter().map(of).collect()
            }
        };
        assert_eq!(pixels.len(), self.side * self.side);
        let sum = |c: usize| pixels.iter().map(|p| p[c]).sum::<f64>();
        Some(std::array::from_fn(|c| sum(c) / pixels.len() as f64))
    }

    fn means(&self, shots: &[(Shot, Value)]) -> Vec<[f64; 3]> {
        self.replies(shots)
            .into_iter()
            .map(|r| r.unwrap_or_else(|reply| panic!("a linear frame: {reply}")))
            .collect()
    }

    fn kept(
        &self,
        clear: Vec<(&str, Value)>,
        medium: (&'static str, Value),
        samples: [u32; 2],
    ) -> [[f64; 3]; 2] {
        let mut held = clear.clone();
        held.push(medium);
        let (clear, held) = (document(clear), document(held));
        let seen = self.means(&[
            (Shot::Reference(samples[0]), clear.clone()),
            (Shot::Final(samples[1]), clear),
            (Shot::Reference(samples[0]), held.clone()),
            (Shot::Final(samples[1]), held),
        ]);
        std::array::from_fn(|k| std::array::from_fn(|c| seen[k + 2][c] / seen[k][c]))
    }
}

const PROGRAMS: [&str; 2] = ["the reference", "a final"];

fn answers(dir: &Path, calls: &[Value], planted: Option<&str>) -> Vec<Value> {
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .args(planted.into_iter().flat_map(|name| ["--planted", name]))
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
    let mut stdout = child.stdout.take().expect("stdout");
    let (told, heard) = channel();
    std::thread::spawn(move || {
        let mut text = String::new();
        let _ = stdout.read_to_string(&mut text);
        let _ = told.send(text);
    });
    let text = heard.recv_timeout(LONGEST);
    let _ = child.kill();
    let _ = child.wait();
    let text = text.unwrap_or_else(|_| panic!("deep-gpu gave no answer in {LONGEST:?}"));
    let answer: Value = serde_json::from_str(text.lines().last().expect("an answer"))
        .unwrap_or_else(|e| panic!("the answer is JSON ({e}): {text}"));
    answer["replies"].as_array().expect("replies").clone()
}

fn alike(what: &str, got: [f64; 3], wanted: [f64; 3], within: f64) {
    for (g, w) in got.iter().zip(wanted) {
        assert!(
            (g / w - 1.0).abs() <= within,
            "{what}: {got:.5?}, where {wanted:.5?} is right"
        );
    }
}

#[test]
fn two_colored_media_in_one_place_look_in_a_final_as_in_the_reference_whichever_comes_first() {
    let orders = [["tint", "haze"], ["haze", "tint"]];
    let shots: Vec<(Shot, Value)> = orders
        .iter()
        .flat_map(|order| {
            let doc = lit_wall_behind(*order);
            [
                (Shot::Reference(256), doc.clone()),
                (Shot::Final(1024), doc),
            ]
        })
        .collect();
    let run = Run::of("order");
    for (order, pair) in orders.iter().zip(run.means(&shots).chunks(2)) {
        alike(
            &format!("{} first, in a final", order[0]),
            pair[1],
            pair[0],
            WITHIN,
        );
    }
}

#[test]
fn a_tint_takes_from_the_sky_and_from_the_bare_ground_behind_it_what_each_channel_owes() {
    let aside = || {
        vec![
            straight_on(0.05, 40.0, 5.0),
            gray(),
            block("aside", [1.0; 3], [30.0, 0.0, 0.0]),
        ]
    };
    let law = TINT.map(|sigma| (-2.0 * sigma).exp());
    let cases = [
        ("the sky", Some(sky(SKY)), "linear"),
        ("the bare ground", None, "final"),
    ];
    for (behind, sky, picture) in cases {
        let run = Run {
            picture,
            ..Run::of("behind")
        };
        let clear = aside().into_iter().chain(sky).collect();
        let kept = run.kept(clear, fog("tint", 2.0, TINT, [0.0; 3]), [256, 256]);
        for (kept, program) in kept.into_iter().zip(PROGRAMS) {
            let what = format!("{behind} through the tint in {program}");
            alike(&what, kept, law, WITHIN);
        }
    }
}

#[test]
fn a_fog_that_comes_in_after_the_first_frame_is_in_a_final_from_then_on() {
    let mut late = fog("late", 2.0, TINT, [0.0; 3]);
    late.1["visible"] = json!(false);
    let mut doc = document(vec![
        straight_on(0.05, 40.0, 5.0),
        sky(SKY),
        gray(),
        block("aside", [1.0; 3], [30.0, 0.0, 0.0]),
        late,
    ]);
    doc["channels"] = json!({"arrival": {"target": "items/late/visible", "type": "bool",
        "keys": {"k0": {"t": "0s", "value": false}, "k1": {"t": "0.02s", "value": true}}}});
    let seen = [1, 2].map(|frames| {
        let run = Run {
            frames,
            ..Run::of("late")
        };
        run.means(&[(Shot::Final(1024), doc.clone())])[0]
    });
    alike("the sky before the fog", seen[0], SKY, WITHIN);
    let tinted = std::array::from_fn(|c| SKY[c] * (-2.0 * TINT[c]).exp());
    alike("the sky through the fog", seen[1], tinted, WITHIN);
}

#[test]
fn a_final_holds_the_fog_between_the_eye_and_its_near_plane() {
    let clear = vec![
        perspective([0.0, 0.0, 5.0], [0.0; 3], 10.0, [2.0, 40.0]),
        sky([0.0; 3]),
        sun(),
        gray(),
        block("wall", [8.0, 8.0, 0.2], [0.0, 0.0, -1.2]),
    ];
    let tint = fog("tint", 12.0, TINT.map(|s| 0.5 * s), [0.0; 3]);
    let [reference, last] = Run::of("near").kept(clear, tint, [256, 1024]);
    alike(
        "the wall through the fog in a final",
        last,
        reference,
        WITHIN,
    );
}

#[test]
fn a_fog_twenty_kilometers_off_is_as_bright_in_a_final_as_in_the_reference() {
    let mut half = fog("half", 2.0, [0.5; 3], [0.5; 3]);
    half.1["at"] = json!({"pos": [0, 0, -20_000]});
    let doc = document(vec![
        straight_on(0.05, 40_000.0, 5.0),
        sky([0.0; 3]),
        sun(),
        gray(),
        block("aside", [1.0; 3], [30.0, 0.0, 0.0]),
        half,
    ]);
    let seen = Run::of("distant").means(&[
        (Shot::Reference(256), doc.clone()),
        (Shot::Final(1024), doc),
    ]);
    alike("the fog in a final", seen[1], seen[0], WITHIN);
}

fn lamp(power: f64, pos: [f64; 3]) -> (&'static str, Value) {
    (
        "lamp",
        json!({"kind": "light.point@1", "params": {"power": power, "color": [1, 1, 1]}, "at": {"pos": pos}}),
    )
}

#[test]
fn a_lamp_lights_a_wall_in_a_final_from_a_kilometer_as_it_does_from_ten_meters() {
    let shots = [10.0, 50.0, 150.0, 1000.0].map(|from: f64| {
        let doc = document(vec![
            straight_on(0.05, 40.0, 5.0),
            gray(),
            block("wall", [8.0, 8.0, 0.2], [0.0, 0.0, -0.1]),
            lamp(1000.0 * from * from, [0.0, 0.0, from]),
        ]);
        (Shot::Final(64), doc)
    });
    let seen = Run::of("lamp").means(&shots);
    for far in &seen[1..] {
        alike("the wall", *far, seen[0], 0.01);
    }
}

#[test]
fn a_lamp_lights_a_fog_with_no_end_in_a_final_as_in_the_reference() {
    let endless = json!({"kind": "volume@1", "params": {"kind": "fog", "shape": "world", "edge": 0,
        "medium": {"density": 0.02, "sigma_a": [0.5, 0.5, 0.5], "sigma_s": [0.5, 0.5, 0.5]}}});
    let doc = document(vec![
        straight_on(0.05, 40.0, 5.0),
        sky([0.0; 3]),
        gray(),
        block("aside", [1.0; 3], [30.0, 0.0, 0.0]),
        lamp(1000.0, [2.0, 1.0, 0.0]),
        ("endless", endless),
    ]);
    let seen = Run::of("lit").means(&[
        (Shot::Reference(256), doc.clone()),
        (Shot::Final(1024), doc),
    ]);
    alike("the fog in a final", seen[1], seen[0], WITHIN);
}

fn over_the_horizon(color: [f64; 3], coverage: Option<f64>) -> Value {
    let mut items = vec![
        perspective([0.0, 2.0, 0.0], [0.0, 2.0, -100.0], 40.0, [0.05, 10_000.0]),
        sky(color),
        sun(),
        gray(),
        block("aside", [1.0; 3], [0.0, 2.0, 30.0]),
    ];
    if let Some(coverage) = coverage {
        items.push((
            "layer",
            json!({"kind": "volume@1", "params": {"kind": "cloud", "bottom": 1000, "top": 1300,
                "coverage": coverage, "density": 0.01, "noise": {"scale": 2000, "seed": 3, "drift": 0}}}),
        ));
    }
    document(items)
}

#[test]
fn a_thin_cloud_layer_seen_down_to_the_horizon_is_drawn_and_an_empty_one_leaves_the_sky() {
    let seen = Run::of("horizon").means(&[
        (Shot::Final(64), over_the_horizon(SKY, None)),
        (Shot::Final(64), over_the_horizon(SKY, Some(0.0))),
        (Shot::Reference(256), over_the_horizon([0.0; 3], Some(0.35))),
        (Shot::Final(1024), over_the_horizon([0.0; 3], Some(0.35))),
    ]);
    alike("a sky under an empty layer", seen[1], seen[0], 1e-6);
    alike("a thin layer in a final", seen[3], seen[2], WITHIN);
}

#[test]
fn a_fog_with_no_end_that_takes_only_red_leaves_the_green_and_the_blue_of_the_sky_and_the_sun() {
    let clear = vec![
        straight_on(0.05, 40.0, 5.0),
        sky(SKY),
        sun(),
        gray(),
        block("wall", [8.0, 8.0, 0.2], [-4.0, 0.0, -1.2]),
    ];
    let red = (
        "red",
        json!({"kind": "volume@1", "params": {"kind": "fog", "shape": "world", "edge": 0, "density": 1,
            "medium": {"sigma_a": [0.3, 0, 0], "sigma_s": [0, 0, 0]}}}),
    );
    let kept = Run::of("red").kept(clear, red, [256, 1024]);
    for (kept, program) in kept.into_iter().zip(PROGRAMS) {
        assert!(kept[0] < 1e-3, "{program} keeps {kept:.5?}");
        let what = format!("what {program} keeps");
        alike(&what, [1.0, kept[1], kept[2]], [1.0; 3], WITHIN);
    }
}

#[test]
fn a_reference_in_a_fog_with_no_end_that_takes_no_light_is_refused_instead_of_never_ending() {
    let doc = document(vec![
        straight_on(0.05, 40.0, 5.0),
        sky(SKY),
        gray(),
        block("aside", [1.0; 3], [30.0, 0.0, 0.0]),
        (
            "white",
            json!({"kind": "volume@1", "params": {"kind": "fog", "shape": "world", "density": 0.1}}),
        ),
    ]);
    let run = Run {
        side: 4,
        ..Run::of("endless")
    };
    let refused = run
        .replies(&[(Shot::Reference(1), doc)])
        .remove(0)
        .unwrap_err();
    assert_eq!(
        [&refused["code"], &refused["item"]],
        ["tracking_unfinished", "white"],
        "{refused}"
    );
}

#[test]
fn a_final_that_traces_a_fog_leaves_out_the_puffs_that_stand_in_for_it() {
    let scene = |media: Vec<(&'static str, Value)>| {
        let mut items = vec![
            straight_on(0.05, 40.0, 5.0),
            gray(),
            block("aside", [1.0; 3], [30.0, 0.0, 0.0]),
        ];
        items.extend(media);
        document(items)
    };
    let alone = fog("tint", 2.0, [0.1; 3], [0.0; 3]);
    let mut helped = alone.clone();
    helped.1["params"]["fallback"] = json!("mist");
    let puffs = (
        "mist",
        json!({"kind": "puff@1", "params": {"radius": 0.4, "density": 1, "bright": 1}, "at": {"pos": [0, 0, 0]}}),
    );
    let run = Run {
        picture: "final",
        ..Run::of("puffs")
    };
    let seen = run.means(&[
        (Shot::Final(64), scene(vec![])),
        (Shot::Final(64), scene(vec![alone])),
        (Shot::Final(64), scene(vec![helped, puffs])),
    ]);
    assert!(seen[1][0] < 0.9 * seen[0][0], "the fog shows: {seen:.5?}");
    alike("the fog with its stand-in", seen[2], seen[1], 1e-6);
}

fn toward_the_sun(sky: Value, wall: f64) -> Value {
    let (up, out) = 35_f64.to_radians().sin_cos();
    let mut params =
        json!({"fog": "background", "fog_density": 0.05, "ambient_top": SKY, "ambient_low": SKY});
    for (field, value) in sky.as_object().expect("a sky's fields") {
        params[field] = value.clone();
    }
    document(vec![
        perspective([0.0; 3], [0.0, up, out], 4.0, [0.05, 40.0]),
        ("sky", json!({"kind": "sky@1", "params": params})),
        sun(),
        gray(),
        block("wall", [4.0; 3], [wall, 10.0 * up, 10.0 * out]),
    ])
}

#[test]
fn a_wall_in_a_fog_of_the_skys_color_shows_no_sun_no_moon_and_no_star_through_it() {
    let color = [SKY[0], SKY[1], SKY[2], 1.0];
    let skies = [
        [
            json!({"top": color, "low": color}),
            json!({"top": color, "low": color, "sun": "sun", "stars": 1, "moon": {"azimuth": 181.3, "elevation": 35, "radius": 0.5}}),
        ],
        [
            json!({"atmosphere": "physical", "sun": "sun", "sun_disk": false}),
            json!({"atmosphere": "physical", "sun": "sun"}),
        ],
    ];
    for sky in skies {
        let [bare, full] = [0, 1].map(|k: usize| sky[k].clone());
        let seen = Run::of("bodies").means(&[
            (Shot::Live, toward_the_sun(bare.clone(), 30.0)),
            (Shot::Live, toward_the_sun(full.clone(), 30.0)),
            (Shot::Live, toward_the_sun(bare, 0.0)),
            (Shot::Live, toward_the_sun(full, 0.0)),
        ]);
        assert!(seen[1][0] > 2.0 * seen[0][0], "the open sky: {seen:.5?}");
        alike("the wall in front of them", seen[3], seen[2], 1e-6);
    }
}

#[test]
fn a_colored_fog_that_glows_has_one_color_live_and_in_a_final() {
    let mut glow = fog("glow", 2.0, [0.03, 0.015, 0.005], [0.0; 3]);
    glow.1["params"]["emission"] = json!([1, 1, 1]);
    let mut black = sky([0.0; 3]);
    black.1["params"]["froxels"] = json!({"cells": [160, 90], "slices": 64, "range": 12});
    let doc = document(vec![
        perspective([0.0, 0.0, 5.0], [0.0; 3], 10.0, [0.05, 40.0]),
        black,
        gray(),
        block("aside", [1.0; 3], [30.0, 0.0, 0.0]),
        glow,
    ]);
    let run = Run::of("glow");
    let seen = run.means(&[(Shot::Final(1024), doc.clone()), (Shot::Live, doc)]);
    let color = |c: [f64; 3]| c.map(|v| v / c[0]);
    alike("the glow live", color(seen[1]), color(seen[0]), 0.05);
}

#[test]
fn a_detailed_smoke_far_from_the_eye_is_drawn_as_it_is_from_near() {
    let cells = 128_usize;
    let values: Vec<u8> = (0..cells.pow(3))
        .flat_map(|i| {
            let on = (i as u32).wrapping_mul(2_654_435_761) >> 31;
            (on as f32).to_le_bytes()
        })
        .collect();
    let (sha, kept) = kept_grid("far", &values);
    let scene = |from: f64| {
        document(vec![
            straight_on(0.05, 2.0 * from, from),
            sky(SKY),
            gray(),
            block("aside", [1.0; 3], [30.0, 0.0, 0.0]),
            smoke(&sha, cells, 1.1),
        ])
    };
    let run = Run {
        assets: json!({sha.clone(): kept}),
        ..Run::of("far")
    };
    let seen = run.means(&[
        (Shot::Final(64), scene(5.0)),
        (Shot::Final(64), scene(20_000.0)),
    ]);
    let _ = std::fs::remove_file(&kept);
    alike("the smoke from 20 km", seen[1], seen[0], 0.05);
}

const GRID: [usize; 3] = [20, 12, 16];
const GRID_CELLS: [usize; 3] = [3, 2, 2];
const COLUMNS: [[usize; 2]; 5] = [[2, 10], [10, 0], [16, 6], [16, 8], [10, 10]];

fn uneven_sparse_grid() -> Vec<u8> {
    let cells = GRID_CELLS.iter().product::<usize>();
    let held: Vec<usize> = (0..cells).filter(|n| ![4, 7].contains(n)).collect();
    let mask = held.iter().fold(0u32, |mask, n| mask | 1 << n);
    let mut bytes = b"VOLSPAR1".to_vec();
    for short in GRID.into_iter().chain([8, held.len(), 0, 0, 0]) {
        bytes.extend((short as u16).to_le_bytes());
    }
    bytes.extend((1u64 << 20).to_le_bytes());
    bytes.extend(mask.to_le_bytes());
    for n in &held {
        bytes.extend((0..512).flat_map(|k| {
            let mixed = ((n * 512 + k) as u32).wrapping_mul(2_654_435_761) >> 30;
            [0u16, 0x3800, 0x3c00, 0x4000][mixed as usize].to_le_bytes()
        }));
    }
    let span = [0.0f32, 2.0].map(f32::to_le_bytes).concat();
    bytes.extend(span.repeat(held.len()));
    bytes
}

#[test]
fn a_final_reads_each_voxel_of_a_sparse_grid_where_the_reference_does() {
    let (sha, kept) = kept_grid("sparse", &uneven_sparse_grid());
    let run = Run {
        assets: json!({sha.clone(): kept}),
        ..Run::of("sparse")
    };
    let shots: Vec<(Shot, Value)> = COLUMNS
        .iter()
        .flat_map(|[x, y]| {
            let at = [9.5 - *x as f64, 5.5 - *y as f64, 0.0];
            let doc = document(vec![
                straight_on(0.05, 80.0, 20.0),
                sky(SKY),
                gray(),
                block("aside", [1.0; 3], [30.0, 0.0, 0.0]),
                (
                    "smoke",
                    json!({"kind": "volume@1", "at": {"pos": at}, "params": {"kind": "smoke", "grid": sha,
                        "size": GRID, "medium": {"sigma_a": [0.1, 0.1, 0.1], "sigma_s": [0, 0, 0]}}}),
                ),
            ]);
            [
                (Shot::Reference(256), doc.clone()),
                (Shot::Final(1024), doc),
            ]
        })
        .collect();
    let seen = run.means(&shots);
    let _ = std::fs::remove_file(&kept);
    for (column, pair) in COLUMNS.iter().zip(seen.chunks(2)) {
        let what = format!("column {column:?} in a final");
        alike(&what, pair[1], pair[0], WITHIN);
        assert!(pair[1][0] < 0.7 * SKY[0], "{what} is drawn: {pair:.4?}");
    }
}

#[test]
fn a_smoke_denser_than_its_bound_stops_a_final_in_whichever_tile_it_stands() {
    let dense: Vec<u8> = [1.0_f32; 8].iter().flat_map(|v| v.to_le_bytes()).collect();
    let (sha, kept) = kept_grid("tile", &dense);
    let mut puff = smoke(&sha, 2, 0.06);
    puff.1["at"] = json!({"pos": [0.465, 0, 0]});
    let doc = document(vec![
        straight_on(0.05, 40.0, 5.0),
        sky(SKY),
        gray(),
        block("aside", [1.0; 3], [30.0, 0.0, 0.0]),
        puff,
    ]);
    let [right, planted] = [None, Some("majorant_half_height")].map(|planted| {
        let run = Run {
            side: 1100,
            assets: json!({sha.clone(): kept}),
            planted,
            ..Run::of("tile")
        };
        run.replies(&[(Shot::Final(1), doc.clone())]).remove(0)
    });
    let _ = std::fs::remove_file(&kept);
    assert!(right.is_ok(), "a right bound: {right:?}");
    let told = planted.expect_err("a bound at half the density stops the final");
    let named = [&told["code"], &told["item"]];
    assert_eq!(named, ["majorant_exceeded", "smoke"], "{told}");
}

#[test]
fn a_fog_its_camera_leaves_out_of_a_final_takes_the_suns_light_and_nothing_from_the_view() {
    let wide = |id, sigma_a| {
        let mut fog = fog(id, 2.0, sigma_a, [0.0; 3]);
        fog.1["params"]["size"] = json!([20, 20, 2]);
        fog
    };
    let scene = |left: &[&str], media: Vec<(&'static str, Value)>| {
        let mut items = vec![
            leaving_out(left, straight_on(0.05, 40.0, 5.0)),
            sky([0.0; 3]),
            sun(),
            gray(),
            block("wall", [20.0, 20.0, 0.2], [0.0, 0.0, -1.2]),
        ];
        items.extend(media);
        document(items)
    };
    let (shade, tint) = ([0.9, 0.3, 0.0], [0.0, 0.3, 0.6]);
    let cases = [
        vec![wide("shade", shade)],
        vec![wide("shade", shade), wide("tint", tint)],
    ];
    let run = Run::of("left-out");
    let sunlit = 2.0 / 35_f64.to_radians().cos();
    let clear = run.means(&[(Shot::Final(1024), scene(&[], vec![]))])[0];
    for (k, media) in cases.into_iter().enumerate() {
        let doc = scene(&["shade"], media);
        let refused = run.replies(&[(Shot::Reference(1), doc.clone())]).remove(0);
        assert_eq!(refused.unwrap_err()["code"], "bad_input");
        let seen = run.means(&[(Shot::Final(1024), doc)])[0];
        let law = std::array::from_fn(|c| {
            let drawn = [0.0, tint[c]][k];
            clear[c] * (-(shade[c] + drawn) * sunlit - 2.0 * drawn).exp()
        });
        alike(&format!("the wall by {} media", k + 1), seen, law, WITHIN);
    }
}

#[test]
fn a_fog_a_cloud_and_a_smoke_their_camera_leaves_out_are_not_in_its_live_picture() {
    let media = ["tint", "layer", "smoke"];
    let (sha, kept) = kept_grid("live", &1_f32.to_le_bytes().repeat(8));
    let scene = |left: &[&str], held: bool| {
        let mut gridded = sky(SKY);
        gridded.1["params"]["froxels"] = json!({"cells": [160, 90], "slices": 64, "range": 12});
        let view = perspective([0.0, 0.0, 5.0], [0.0; 3], 10.0, [0.05, 40.0]);
        let mut items = vec![
            leaving_out(left, view),
            gridded,
            sun(),
            gray(),
            block("aside", [1.0; 3], [30.0, 0.0, 0.0]),
        ];
        if held {
            items.extend([
                fog("tint", 2.0, TINT, [0.0; 3]),
                (
                    "layer",
                    json!({"kind": "volume@1", "params": {"kind": "cloud", "bottom": -1, "top": 1,
                        "coverage": 1, "density": 0.2}}),
                ),
                smoke(&sha, 2, 2.0),
            ]);
        }
        document(items)
    };
    let run = Run {
        assets: json!({sha.clone(): kept}),
        ..Run::of("live")
    };
    let mut shots = vec![
        (Shot::Live, scene(&[], false)),
        (Shot::Live, scene(&media, true)),
    ];
    shots.extend(media.map(|drawn| {
        let others: Vec<&str> = media.into_iter().filter(|id| *id != drawn).collect();
        (Shot::Live, scene(&others, true))
    }));
    let seen = run.means(&shots);
    let _ = std::fs::remove_file(&kept);
    alike("the view with all three left out", seen[1], seen[0], 1e-6);
    for (one, drawn) in seen[2..].iter().zip(media) {
        let moved = (one[0] / seen[0][0] - 1.0).abs();
        assert!(moved > 0.05, "{drawn} shows when it is drawn: {seen:.5?}");
    }
}

#[test]
fn a_fog_volume_is_drawn_live_in_a_scene_that_names_no_grid() {
    let plain = sky(SKY).1;
    let mut asking = plain.clone();
    asking["params"]["froxels"] = json!({"cells": [160, 90], "slices": 64, "range": 100});
    let scene = |sky: Option<&Value>, left: &[&str], fogged: bool| {
        let mut items = vec![
            leaving_out(left, straight_on(0.05, 40.0, 5.0)),
            sun(),
            gray(),
            block("wall", [20.0, 20.0, 0.2], [0.0, 0.0, -1.2]),
        ];
        items.extend(sky.map(|sky| ("sky", sky.clone())));
        items.extend(fogged.then(|| fog("haze", 2.0, TINT, [0.0; 3])));
        document(items)
    };
    let [asked, unasked, left_out, clear, bare, bare_clear] = Run::of("no-grid")
        .means(&[
            (Shot::Live, scene(Some(&asking), &[], true)),
            (Shot::Live, scene(Some(&plain), &[], true)),
            (Shot::Live, scene(Some(&plain), &["haze"], true)),
            (Shot::Live, scene(Some(&plain), &[], false)),
            (Shot::Live, scene(None, &[], true)),
            (Shot::Live, scene(None, &[], false)),
        ])
        .try_into()
        .expect("six pictures");
    let through = |c: [f64; 3]| c.map(|c| c * (-1_f64).exp());
    alike("a fog under a sky with no grid", unasked, asked, 2e-3);
    alike("a fog its camera leaves out", left_out, clear, 1e-6);
    alike("a wall through it", unasked, through(clear), 0.1);
    alike("a wall with no sky at all", bare, through(bare_clear), 0.1);
}

#[test]
fn a_fog_volume_is_drawn_whole_wherever_its_camera_stands() {
    let absorbing = |shape: &str, size: f64, density: f64, z: f64| {
        json!({"kind": "volume@1", "at": {"pos": [0, 0, z]}, "params": {"kind": "fog", "shape": shape,
            "size": [size, size, size], "edge": 0, "density": density, "albedo": [0, 0, 0]}})
    };
    let around = || absorbing("ellipsoid", 8.0, 0.3, 0.0);
    let deep = || absorbing("box", 400.0, 0.004, 150.0);
    let from = |z: f64| {
        json!({"projection": "perspective", "position": [0, 0, z], "target": [0, 0, 0],
            "fov": 2.0 * (0.1 / z).atan().to_degrees()})
    };
    let isometric = json!({"projection": "isometric", "view_width": 0.2});
    let far_off =
        json!({"projection": "orthographic", "view_width": 0.2, "orbit": {"distance": 500}});
    let cases = [
        ("a camera beside it", from(10.0), None, around(), 1.05),
        ("a long lens", from(300.0), None, around(), 1.05),
        (
            "an isometric camera",
            isometric.clone(),
            None,
            around(),
            1.05,
        ),
        ("a flat camera far off", far_off, None, around(), 1.05),
        (
            "an isometric camera and a named grid",
            isometric,
            Some(100),
            around(),
            1.05,
        ),
        ("60 m of a deep fog", from(60.0), None, deep(), 0.238),
        ("150 m of a deep fog", from(150.0), None, deep(), 0.598),
        ("300 m of a deep fog", from(300.0), None, deep(), 1.198),
        (
            "a wall behind a hair over 100 m of fog",
            from(300.0),
            None,
            absorbing("box", 100.000_001, 0.01, 60.0),
            1.0,
        ),
        (
            "a fog with no end",
            from(300.0),
            None,
            absorbing("world", 1.0, 0.004, 0.0),
            1.198,
        ),
    ];
    let glow = json!({"kind": "material@1", "params": {"base_color": [0, 0, 0, 1], "emission": [1, 1, 1], "roughness": 1}});
    let ball = json!({"kind": "mark.sphere@1", "material": "glow"});
    let scene = |camera: &Value, range: Option<u32>, fog: Option<&Value>| {
        let mut sky = sky([0.0; 3]).1;
        sky["params"]["froxels"] = range.map_or(Value::Null, |range| json!({"range": range}));
        let mut items = vec![
            ("cam", json!({"kind": "camera@1", "params": camera})),
            ("sky", sky),
            ("glow", glow.clone()),
            ("ball", ball.clone()),
        ];
        items.extend(fog.map(|fog| ("haze", fog.clone())));
        document(items)
    };
    let shots: Vec<(Shot, Value)> = cases
        .iter()
        .flat_map(|(_, camera, range, fog, _)| {
            let fogged = scene(camera, *range, Some(fog));
            [
                (Shot::Live, scene(camera, *range, None)),
                (Shot::Live, fogged.clone()),
                (Shot::Final(16), fogged.clone()),
                (Shot::Reference(16), fogged),
            ]
        })
        .collect();
    let seen = Run::of("wherever").means(&shots);
    let mut wrong = Vec::new();
    for ((what, _, _, _, depth), seen) in cases.iter().zip(seen.chunks(4)) {
        let kept = [1, 2, 3].map(|k| seen[k][0] / seen[0][0]);
        let right = f64::exp(-depth);
        if kept.iter().any(|kept| (kept / right - 1.0).abs() > 0.03) {
            wrong.push(format!("{what}: live, a final and the reference keep {kept:.4?}, where {right:.4} is right"));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn a_fog_volume_leaves_the_mist_and_the_shafts_of_a_sky_that_names_no_grid() {
    let scene = |mist: Value, fogged: bool| {
        let mut sky = sky(SKY).1;
        sky["params"]["fog"] = mist;
        sky["params"]["fog_density"] = json!(0.004);
        sky["params"]["shafts"] = json!({"lights": ["sun"]});
        let mut items = vec![
            perspective([0.0, 2.0, 0.0], [0.0, 2.0, -100.0], 40.0, [0.05, 10_000.0]),
            ("sky", sky),
            sun(),
            gray(),
            block("wall", [400.0, 400.0, 1.0], [0.0, 0.0, -300.0]),
        ];
        let mut behind = fog("behind", 2.0, TINT, [0.0; 3]);
        behind.1["at"] = json!({"pos": [0, 2, 40]});
        items.extend(fogged.then_some(behind));
        document(items)
    };
    for mist in [json!([0.6, 0.7, 0.8, 1]), json!("background")] {
        let [alone, beside] = [false, true].map(|fogged| (Shot::Live, scene(mist.clone(), fogged)));
        let seen = Run::of("mist").means(&[alone, beside]);
        alike(&format!("a sky with fog {mist}"), seen[1], seen[0], 1e-6);
    }
}

fn matched_at_the_default_exposure(scenes: &[Value], planted: Option<&str>) -> Vec<Value> {
    let run = Run {
        planted,
        ..Run::of("matched")
    };
    let kept = planted.unwrap_or("nothing");
    let dir = std::env::temp_dir().join(format!("deep-6293-{kept}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let calls: Vec<Value> = scenes
        .iter()
        .enumerate()
        .map(|(k, doc)| {
            let path = dir.join(format!("{k}.json"));
            std::fs::write(&path, doc.to_string()).expect("the document is written");
            let mut call = run.call(&Shot::Final(64), &path, doc);
            call["export"]["match"] = json!({"iou": 0});
            call["volumes"] = json!(true);
            call["receipt"] = json!(true);
            call
        })
        .collect();
    let replies = answers(&dir, &calls, planted);
    let _ = std::fs::remove_dir_all(&dir);
    replies
}

fn cloud(reach: [f64; 2], sigma_a: f64, sigma_s: f64, g: f64) -> (&'static str, Value) {
    let medium = json!({"sigma_a": [sigma_a, sigma_a, sigma_a], "sigma_s": [sigma_s, sigma_s, sigma_s], "phase": "hg", "g": g});
    (
        "layer",
        json!({"kind": "volume@1", "params": {"kind": "cloud", "bottom": reach[0], "top": reach[1],
            "coverage": 1, "noise": null, "density": 1, "medium": medium}}),
    )
}

fn a_quarter_through() -> (&'static str, Value) {
    (
        "quarter",
        json!({"kind": "gpu.material@1", "params": {
            "kind": "material", "origin": "composed", "about": "A quarter of a lamp's light.", "inputs": {},
            "steps": {"through": {"op": "compose@1", "args": {"x": 0.25, "y": 0.25, "z": 0.25}}},
            "outputs": {"filter": "through"}, "cost": {"ns_per_px": 50}}}),
    )
}

#[test]
fn a_final_of_a_medium_is_matched_by_light_counted_as_the_live_frame_counts_it() {
    let above = vec![
        perspective(
            [0.0, 2400.0, 0.0],
            [0.0, 1800.0, 1500.0],
            50.0,
            [0.05, 10_000.0],
        ),
        sky([0.0; 3]),
        sun(),
        gray(),
        block("mast", [4.0, 10.0, 4.0], [0.0, 2385.0, 37.0]),
        cloud([1500.0, 1800.0], 6e-4, 0.0594, 0.6),
    ];
    let mut dusk = above.clone();
    dusk[2].1["at"]["rot"] = json!([-5, 0, 0]);
    dusk[5].1["params"]["steps"] = json!(12);
    let mut shaded = above.clone();
    shaded.push(block("wing", [240.0, 4.0, 4000.0], [100.0, 2900.0, 4000.0]));
    let yard = |from: [f64; 3], air: [f64; 3]| {
        vec![
            perspective(from, [0.0, 1.0, 0.0], 45.0, [0.05, 400.0]),
            sky(air),
            sun(),
            gray(),
            block("floor", [60.0, 1.0, 60.0], [0.0, -0.5, 0.0]),
            block("post", [1.0, 3.0, 1.0], [1.0, 1.5, 5.0]),
        ]
    };
    let mist = fog("mist", 6.0, [0.015; 3], [1.485; 3]);
    let with = |mut items: Vec<_>, media: Vec<_>| {
        items.extend(media);
        items
    };
    let (ground, aloft) = ([0.0, 3.0, 14.0], [2.5, 6.3, 12.8]);
    let around = || cloud([4.2, 9.0], 0.08, 0.45, 0.05);
    let overcast = cloud([20.0, 40.0], 0.002, 0.198, 0.6);
    let mut clumps = cloud([0.0, 74.0], 2e-4, 0.0498, 0.6);
    clumps.1["params"]["noise"] = json!({"scale": 90, "amount": 1, "seed": 7});
    clumps.1["params"]["coverage"] = json!(0.75);
    let broken = vec![
        perspective(
            [-165.0, 205.0, 400.0],
            [22.0, 62.0, -40.0],
            45.0,
            [0.05, 9_000.0],
        ),
        sky(SKY),
        sun(),
        gray(),
        block("tower", [24.0, 130.0, 24.0], [0.0, 65.0, 0.0]),
        clumps,
    ];
    let mut patterned = lamp(40_000.0, [4.0, 9.0, 20.0]);
    patterned.1["params"]["function"] = json!("quarter");
    patterned.1["params"]["normalize"] = json!("none");
    let mut by_a_lamp = yard(ground, [0.0; 3]);
    by_a_lamp.retain(|(id, _)| *id != "sun");
    let bank = fog("mist", 12.0, [0.015; 3], [1.485; 3]);
    by_a_lamp.extend([bank, a_quarter_through(), patterned]);
    let cases = [
        ("a thick cloud from above", above),
        ("that cloud in 12 steps under a sun 5 degrees up", dusk),
        ("that cloud in the shadow of a wing", shaded),
        (
            "a dense fog under a sky",
            with(yard(ground, SKY), vec![mist.clone()]),
        ),
        (
            "that fog under an overcast sky",
            with(yard(ground, SKY), vec![mist, overcast]),
        ),
        (
            "from inside a cloud under a sky",
            with(yard(aloft, SKY), vec![around()]),
        ),
        (
            "from inside a cloud under a black sky",
            with(yard(aloft, [0.0; 3]), vec![around()]),
        ),
        ("a broken cloud under a sky", broken),
        ("a dense fog by a lamp its pattern dims", by_a_lamp),
        ("no medium", yard(ground, SKY)),
    ];
    let (names, scenes): (Vec<_>, Vec<_>) = cases
        .into_iter()
        .map(|(name, items)| (name, document(items)))
        .unzip();
    let right = matched_at_the_default_exposure(&scenes, None);
    let bright = matched_at_the_default_exposure(&scenes, Some("final_light_1ev_bright"));
    for ((name, right), bright) in names.iter().zip(&right).zip(&bright) {
        let darker = *name == "that fog under an overcast sky";
        let passed = if darker {
            &right["issues"][0]
        } else {
            &right["receipt"]["final"]["match"][0]
        };
        let refused = &bright["issues"][0];
        assert!(passed.is_object(), "{name}: {right}");
        if darker {
            let ev = passed["ev"].as_f64().expect("a gap");
            assert!(ev < -0.33, "{name}: {passed}");
            continue;
        }
        assert_eq!(
            refused["check"], "final.match",
            "{name}, too bright: {bright}"
        );
        let clear = *name == "no medium";
        assert_eq!(passed["ev_as_live"].is_null(), clear, "{name}: {passed}");
        let judged = if clear { "ev" } else { "ev_as_live" };
        let gaps = [passed, refused].map(|row| row[judged].as_f64().expect("a gap"));
        assert!(
            gaps[0].abs() < 0.15,
            "{name} is judged {:.3} EV off live",
            gaps[0]
        );
        assert!(
            (gaps[1] - gaps[0] - 1.0).abs() < 0.1,
            "{name}: {gaps:.3?}, where the light is 1 EV too bright"
        );
    }
    let whole = right[0]["receipt"]["final"]["match"][0]["ev"].as_f64();
    assert!(
        whole > Some(1.0),
        "the cloud keeps its scattered light: {whole:?}"
    );
}
