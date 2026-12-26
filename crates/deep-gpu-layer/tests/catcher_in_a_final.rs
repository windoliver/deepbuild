#![cfg(target_os = "macos")]

use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const SIDE: usize = 96;

type Picture = Vec<[f32; 4]>;

fn film(catches: &str, sky_shown: bool, ball: bool) -> Value {
    let mut sky = json!({"ambient_top": [0.4, 0.4, 0.4], "ambient_low": [0.4, 0.4, 0.4]});
    if sky_shown {
        sky["top"] = json!([0.2, 0.4, 0.8, 1]);
        sky["low"] = json!([0.2, 0.4, 0.8, 1]);
    }
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "perspective", "position": [0, 3, 4], "target": [0, 0.2, 0],
                                               "fov": 45, "near": 0.05, "far": 100}},
        "sky": {"kind": "sky@1", "params": sky},
        "sun": {"kind": "light.sun@1", "params": {"illuminance": 3, "shadow": true}, "at": {"rot": [-45, 40, 0]}},
        "red": {"kind": "material@1", "params": {"base_color": [0.7, 0.1, 0.1, 1], "metallic": 0, "roughness": 1}},
    });
    if ball {
        items["ball"] = json!({"kind": "ball@1", "params": {"radius": 0.5}, "at": {"pos": [0, 0.5, 0]}, "material": "red"});
    }
    if catches != "none" {
        items["paper"] = json!({"kind": "material@1", "params": {"base_color": [0.8, 0.8, 0.8, 1], "metallic": 0, "roughness": 1,
                                                                  "catch": catches}});
        items["ground"] = json!({"kind": "mark.box@1", "params": {"size": [40, 0.1, 40]}, "at": {"pos": [0, -0.05, 0]}, "material": "paper"});
    }
    for (k, (id, item)) in items.as_object_mut().expect("items").iter_mut().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["layer"] = json!("main");
        item["order"] = json!(format!("a{k:04}"));
    }
    json!({
        "format": 1, "id": "catcher-in-a-final", "profile": "scene", "title": "A shadow catcher in a final",
        "description": "A #2774 fixture: a ball on a catcher, with and without a sky behind it.",
        "size": [SIDE, SIDE], "camera": "cam", "seed": 2774, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

fn finals(test: &str, films: &[(Value, Value)]) -> Vec<Picture> {
    answered(test, films).1
}

fn answered(test: &str, films: &[(Value, Value)]) -> (Value, Vec<Picture>) {
    let dir = std::env::temp_dir().join(format!("deep-2774-{test}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let calls: Vec<Value> = (films.iter().enumerate())
        .map(|(k, (film, path))| {
            let doc = dir.join(format!("doc-{k}.json"));
            std::fs::write(&doc, film.to_string()).expect("the document is written");
            json!({"call": "view3d", "class": "export", "doc": doc, "size": [SIDE, SIDE], "fps": 30, "from": 0, "frames": 1,
                   "look": {"roles": {"ground": "#d9dde3"}}, "capture": "every", "targets": ["linear"], "receipt": true, "volumes": true,
                   "export": {"frames": "path_traced", "path": path, "match": {"iou": 0, "exposure": 100}}})
        })
        .collect();
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    let line = json!({"out": dir, "calls": calls});
    writeln!(child.stdin.take().expect("stdin"), "{line}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let text = String::from_utf8_lossy(&out.stdout);
    let answer: Value = serde_json::from_str(text.lines().last().expect("an answer"))
        .unwrap_or_else(|e| panic!("the answer is JSON ({e}): {text}"));
    let pictures = (0..films.len())
        .map(|k| {
            let name = answer["replies"][k]["frames"][0]["linear"]
                .as_str()
                .unwrap_or_else(|| panic!("the linear frame of call {k}: {answer}"));
            let bytes = std::fs::read(dir.join(format!("{name}.f32"))).expect("the linear frame");
            bytemuck::pod_collect_to_vec(&bytes)
        })
        .collect();
    std::fs::remove_dir_all(&dir).expect("the test's folder is removed");
    (answer, pictures)
}

fn raw(samples: u32) -> Value {
    json!({"samples": samples, "denoise": "none"})
}

#[test]
fn a_catcher_dims_the_sky_seen_through_it_by_the_share_its_shadow_takes() {
    let [bare, sky, both] = finals(
        "sky",
        &[
            (film("shadow_and_ao", false, true), raw(64)),
            (film("none", true, true), raw(64)),
            (film("shadow_and_ao", true, true), raw(64)),
        ],
    )
    .try_into()
    .expect("three finals");
    let mut shaded = 0;
    for ((bare, sky), both) in bare.iter().zip(&sky).zip(&both) {
        assert!(
            (both[3] - 1.0).abs() < 1e-3,
            "a shown sky covers its pixel: {both:?}"
        );
        if bare[..3] != [0.0; 3] {
            continue;
        }
        shaded += usize::from(bare[3] > 0.5);
        for c in 0..3 {
            let want = sky[c] * (1.0 - bare[3]);
            assert!(
                (both[c] - want).abs() < 2e-3,
                "{both:?} over {sky:?} at a share of {}",
                bare[3]
            );
        }
    }
    assert!(shaded > 50, "only {shaded} pixels in the shadow");
}

#[test]
fn a_catcher_with_nothing_on_it_leaves_a_final_empty() {
    let [bare] = finals("bare", &[(film("shadow_and_ao", false, false), raw(64))])
        .try_into()
        .expect("a final");
    assert!(bare.iter().all(|p| *p == [0.0; 4]), "an open catcher drew");
}

#[test]
fn a_cleaned_shadow_keeps_its_share_beside_the_item_that_throws_it() {
    let ball = film("shadow_and_ao", false, true);
    let [traced, cleaned] = finals(
        "beside",
        &[
            (ball.clone(), raw(1024)),
            (ball, json!({"samples": 128, "denoise": "oidn"})),
        ],
    )
    .try_into()
    .expect("two finals");
    let on_the_catcher = |p: &[f32; 4]| p[..3] == [0.0; 3];
    let mut beside = 0;
    let mut most = (0.0f32, 0, 0);
    for y in 2..SIDE - 2 {
        for x in 2..SIDE - 2 {
            let at = y * SIDE + x;
            let near =
                (0..25).any(|k| !on_the_catcher(&traced[at + k / 5 * SIDE + k % 5 - 2 * SIDE - 2]));
            if !near || !on_the_catcher(&traced[at]) {
                continue;
            }
            beside += 1;
            let off = (cleaned[at][3] - traced[at][3]).abs();
            most = if off > most.0 { (off, x, y) } else { most };
        }
    }
    assert!(beside > 50, "only {beside} pixels beside the ball");
    assert!(
        most.0 < 0.03,
        "the cleaned share is {} off beside the ball, at {}, {}",
        most.0,
        most.1,
        most.2
    );
}

#[test]
fn a_catcher_in_a_fog_is_counted_as_the_live_frame_counts_it() {
    let in_a_fog = |roofed: bool| {
        let mut film = film("shadow", false, true);
        film["items"]["fog"] = json!({"id": "fog", "name": "fog", "layer": "main", "order": "b0", "kind": "volume@1",
            "params": {"kind": "fog", "shape": "box", "size": [6, 3, 6], "edge": 0, "density": 1,
                       "medium": {"sigma_a": [0.3, 0.3, 0.3], "sigma_s": [0.1, 0.1, 0.1]}},
            "at": {"pos": [0, 1.5, 0]}});
        if roofed {
            film["items"]["roof"] = json!({"id": "roof", "name": "roof", "layer": "main", "order": "b1", "kind": "mark.box@1",
                "params": {"size": [30, 0.1, 30]}, "at": {"pos": [0, 6, 0]}, "material": "red"});
        }
        film
    };
    let films = [(in_a_fog(false), raw(64)), (in_a_fog(true), raw(64))];
    let (answer, _) = answered("fog", &films);
    for (k, name) in ["in the sun", "under a roof"].into_iter().enumerate() {
        let row = &answer["replies"][k]["receipt"]["final"]["match"][0];
        let gap = (row["ev_as_live"].as_f64())
            .unwrap_or_else(|| panic!("a catcher in a fog {name} is matched as live: {answer}"));
        assert!(gap.abs() < 0.15, "{name}: {gap:.3} EV off live, {row}");
    }
}

#[test]
fn a_final_that_stops_early_draws_the_caught_shadow_as_clean_as_asked() {
    let ball = film("shadow_and_ao", false, true);
    let noise = 0.003;
    let stop = json!({"noise": noise, "min": 16, "every": 16});
    let stopping = json!({"samples": 4096, "denoise": "none", "stop": stop});
    let films = [(ball.clone(), raw(4096)), (ball, stopping)];
    let (answer, pictures) = answered("stop", &films);
    let took = &answer["replies"][1]["receipt"]["final"]["samples"];
    let median = took["median"].as_f64().expect("the samples its tiles took");
    assert!(median < 4096.0, "no tile stopped early: {took}");
    let [whole, stopped] = pictures.try_into().expect("two finals");
    let light = |p: &[f32; 4]| 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
    let over_white = |p: &[f32; 4]| (light(p) + 1.0 - p[3] + 1e-3).ln();
    let mut tiles = [0.0f32; (SIDE / 16) * (SIDE / 16)];
    for at in 0..SIDE * SIDE {
        let (x, y) = (at % SIDE, at / SIDE);
        let off = (over_white(&stopped[at]) - over_white(&whole[at])).abs();
        tiles[y / 16 * (SIDE / 16) + x / 16] += off / 256.0;
    }
    let most = tiles.into_iter().fold(0.0, f32::max);
    assert!(
        most < 2.0 * noise,
        "a tile is {most} off, with {noise} asked: {took}"
    );
}
