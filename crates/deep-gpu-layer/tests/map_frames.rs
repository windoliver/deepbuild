#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const SIZE: [u32; 2] = [320, 200];
const SPIKES: usize = 6_000;
const FRAMES: usize = 240;
const ZOOMS: usize = 20;
const FIRST_ZOOM: usize = 5;
const EDGE: u8 = 8;

fn words(values: &[u32]) -> Vec<u8> {
    let mut bytes: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
    bytes.resize(bytes.len().next_multiple_of(8), 0);
    bytes
}

fn doubles(values: &[f64]) -> Vec<u8> {
    values.iter().flat_map(|v| v.to_le_bytes()).collect()
}

fn one_spiky_region() -> Vec<u8> {
    let mut coast: Vec<f64> = (0..SPIKES)
        .flat_map(|i| {
            let turn = std::f64::consts::TAU * i as f64 / SPIKES as f64;
            let reach = if i % 2 == 0 { 9.0 } else { 4.0 };
            [reach * turn.cos(), reach * turn.sin()]
        })
        .collect();
    coast.extend_from_within(..2);
    let points = SPIKES as u32 + 1;
    let mut bytes = b"GEOSHAP1".to_vec();
    bytes.extend(words(&[1, 1, points, 1, 1, 1, 1, 1, 0, 4]));
    bytes.resize(64, 0);
    bytes.extend(words(&[0, points]));
    bytes.extend(doubles(&coast));
    for _ in 0..3 {
        bytes.extend(words(&[0, 1]));
    }
    bytes.extend(words(&[1]));
    bytes.extend(words(&[0, 4]));
    bytes.extend(words(&[0, 1]));
    bytes.extend(doubles(&[1.0, 2.0]));
    bytes.extend(b"land");
    bytes
}

fn map(sha: &str) -> Value {
    json!({
        "format": 1, "profile": "figure", "title": "One spiky island",
        "description": "A #898 fixture: a region of 6,000 points.", "size": SIZE,
        "requires": {"modules": {"geo": "^1"}}, "budget": {"class": "data_view"},
        "assets": {"coast": {"sha256": sha, "license": {
            "id": "CC0-1.0", "terms": "Public domain dedication.", "shareable": true,
            "credit": "Made by the #898 test."}}},
        "items": {
            "map": {"id": "map", "kind": "projection@1", "name": "Map", "order": "a0",
                    "params": {"kind": "equirectangular", "center": [0, 0], "scale": 0.09},
                    "at": {"pos": [160, 100, 0]}},
            "land": {"id": "land", "kind": "marks@1", "name": "Land", "order": "a1",
                     "params": {"mark": "regions", "shapes": "coast",
                                "paint": {"fill": {"role": "accent"}},
                                "borders": [{"by": "key",
                                             "paint": {"stroke": {"role": "ink", "width": 1}}}]}},
        },
    })
}

fn answered(dir: &Path, call: &Value) -> Value {
    let line = json!({"out": dir, "calls": [call]}).to_string();
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    writeln!(child.stdin.take().expect("stdin"), "{line}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let text = String::from_utf8_lossy(&out.stdout);
    let answer: Value = serde_json::from_str(text.lines().last().expect("an answer"))
        .unwrap_or_else(|e| panic!("the answer is JSON ({e}): {text}"));
    assert_eq!(answer["ok"], true, "deep-gpu ran the call: {answer}");
    answer["replies"][0].clone()
}

fn pictures(reply: &Value, session: &str) -> Vec<String> {
    let frames = reply["frames"].as_array();
    let views = frames.unwrap_or_else(|| panic!("the call drew frames: {reply}"));
    (views.iter())
        .flat_map(|f| f["views"].as_array().into_iter().flatten())
        .filter(|v| v["session"] == session && v["drawn"] == true)
        .map(|v| {
            let name = v["final"].as_str();
            name.unwrap_or_else(|| panic!("a captured frame: {v}"))
                .to_owned()
        })
        .collect()
}

struct Island {
    dir: PathBuf,
    sha: String,
    doc: PathBuf,
}

impl Island {
    fn written(test: &str) -> Island {
        let dir = std::env::temp_dir().join(format!("deep-898-{test}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("the test's folder");
        let shapes = one_spiky_region();
        let sha: String = (Sha256::digest(&shapes).iter())
            .map(|b| format!("{b:02x}"))
            .collect();
        std::fs::write(dir.join(&sha), &shapes).expect("the shapes are written");
        let doc = dir.join("map.json");
        std::fs::write(&doc, map(&sha).to_string()).expect("the document is written");
        Island { dir, sha, doc }
    }

    fn assets(&self) -> Value {
        json!({&self.sha: self.dir.join(&self.sha)})
    }

    fn live(&self, sessions: &[&str], frames: usize, events: &[Value]) -> Value {
        let capture: Vec<usize> = (1..=frames).collect();
        let sessions: Vec<Value> = (sessions.iter())
            .map(|s| json!({"session": s, "writer": "agent:a", "doc": self.doc, "size": SIZE}))
            .collect();
        let call = json!({"call": "live", "look": look(), "fps": 60, "frames": frames,
                          "capture": capture, "events": events, "assets": self.assets(),
                          "sessions": sessions});
        answered(&self.dir, &call)
    }

    fn film(&self, mut doc: Value) -> Vec<u8> {
        doc["id"] = json!("island");
        doc["layers"] = json!({"main": {"writer": "agent-a", "title": "Main", "order": "a0"}});
        for item in doc["items"].as_object_mut().expect("items").values_mut() {
            item["layer"] = json!("main");
        }
        let call = json!({"call": "film2d", "doc": doc, "look": look(), "fps": 60, "frames": 1,
                          "capture": [0], "assets": self.assets()});
        let film = answered(&self.dir, &call);
        let drawn = film["frames"][0]["final"].as_str();
        self.pixels(drawn.unwrap_or_else(|| panic!("the film drew its frame: {film}")))
    }

    fn pixels(&self, picture: &str) -> Vec<u8> {
        image::open(self.dir.join(format!("{picture}.png")))
            .expect("the frame's PNG")
            .to_rgba8()
            .into_raw()
    }
}

impl Drop for Island {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn look() -> Value {
    deep_canvas_marks::look::shipped("clean").expect("the clean look")
}

#[test]
fn a_map_drawn_ahead_settles_after_a_zoom_on_the_picture_a_fresh_view_draws() {
    let island = Island::written("settles");
    let zoom = |frame: usize, session: &str| json!({"frame": frame, "camera": {"session": session, "zoom": 1.04, "at": [150, 90]}});
    let events: Vec<Value> = (0..ZOOMS)
        .flat_map(|i| [zoom(1, "fresh"), zoom(FIRST_ZOOM + i, "zoomed")])
        .collect();
    let reply = island.live(&["zoomed", "fresh"], FRAMES, &events);
    let (zoomed, fresh) = (pictures(&reply, "zoomed"), pictures(&reply, "fresh"));
    assert!(zoomed.len() > ZOOMS, "each zoom step draws: {zoomed:?}");
    assert_ne!(zoomed.first(), fresh.last(), "the zoom changes the picture");
    assert_eq!(
        zoomed.last(),
        fresh.last(),
        "the settled view shows the fresh picture"
    );
}

#[test]
fn a_film_draws_a_map_as_the_live_view_does() {
    let island = Island::written("film");
    let live = pictures(&island.live(&["view"], 1, &[]), "view");
    assert!(
        island.film(map(&island.sha)) == island.pixels(&live[0]),
        "the film's frame is the live view's"
    );
}

fn with_towns(sha: &str, scale: f64, at: [f64; 2], drawn: f64) -> Value {
    let mut doc = map(sha);
    let placed = json!({"lon": "lon", "lat": "lat", "scale": "geo"});
    let doubles = |v: [f64; 3]| json!({"dtype": "f64", "len": 3, "data": deep_canvas::base64::encode(&doubles(&v))});
    let columns = json!({"town": {"dtype": "str", "len": 3, "data": ["Arle", "Bren", "Corra"]},
                         "lon": doubles([-3.0, 1.0, 4.0]), "lat": doubles([2.0, -1.0, 3.0])});
    let set = |order: &str, mark: &str, sizes: Value, paint: Value| {
        let mut encode = json!({"x": placed, "y": placed});
        for (prop, value) in sizes.as_object().expect("sizes") {
            encode[prop] = value.clone();
        }
        json!({"id": mark, "kind": "marks@1", "name": mark, "order": order, "params": {
            "mark": mark, "n": 3, "key": "town", "columns": columns, "encode": encode, "paint": paint}})
    };
    let ground = json!({"fill": {"role": "ground"}});
    let line = json!({"stroke": {"role": "ground", "width": 2.0 * drawn}});
    doc["items"]["map"]["params"]["scale"] = json!(scale);
    doc["items"]["map"]["at"]["pos"] = json!([at[0], at[1], 0]);
    doc["items"]["land"]["params"]["borders"][0]["paint"]["stroke"]["width"] = json!(drawn);
    doc["items"]["path"] = set("a2", "path", json!({}), line);
    doc["items"]["point"] = set("a3", "point", json!({"size": 8.0 * drawn}), ground.clone());
    doc["items"]["text"] = set(
        "a4",
        "text",
        json!({"text": {"column": "town"}, "size": 9.0 * drawn}),
        ground,
    );
    doc
}

#[test]
fn a_document_camera_that_zooms_draws_the_map_twice_as_large_about_its_target() {
    let island = Island::written("camera");
    let mut zoomed = with_towns(&island.sha, 0.09, [160.0, 100.0], 1.0);
    zoomed["camera"] = json!("cam");
    zoomed["items"]["cam"] = json!({"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a9",
        "params": {"projection": "orthographic", "target": [170, 95, 0], "view_width": 160}});
    let seen = island.film(zoomed);
    let larger = island.film(with_towns(&island.sha, 0.18, [140.0, 110.0], 2.0));
    let off = (seen.iter().zip(&larger)).filter(|(a, b)| a.abs_diff(**b) > EDGE);
    assert_eq!(off.count(), 0, "channels off the map drawn twice as large");
}
