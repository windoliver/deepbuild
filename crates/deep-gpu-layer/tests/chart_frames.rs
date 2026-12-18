#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const SIZE: [u32; 2] = [320, 200];
const TARGET: [f64; 2] = [130.0, 95.0];
const EDGE: u8 = 8;

fn column(values: &[f64]) -> Value {
    let bytes: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
    json!({"dtype": "f64", "len": values.len(), "data": deep_canvas::base64::encode(&bytes)})
}

fn chart() -> Value {
    let times: Vec<f64> = (0..40).map(f64::from).collect();
    let heights: Vec<f64> = times.iter().map(|t| (t * 0.4).sin()).collect();
    json!({
        "format": 1, "profile": "figure", "title": "A chart under a camera",
        "description": "A #5949 fixture: points on an axis, a ring on their head, a line, a text and a shadowed card.", "size": SIZE,
        "requires": {"modules": {}}, "budget": {"class": "data_view"},
        "items": {
            "x": {"id": "x", "kind": "scale@1", "name": "X", "order": "a0",
                  "params": {"domain": [0, 10], "range": [20, 220], "nice": false}},
            "axis": {"id": "axis", "kind": "axis@1", "name": "Axis", "order": "a1",
                     "params": {"scale": "x", "side": "bottom", "at": 120, "grid": true, "title": "Days"},
                     "at": {"pos": [10, 0, 0]}},
            "points": {"id": "points", "kind": "marks@1", "name": "Points", "order": "a2",
                       "params": {"mark": "point", "n": 3, "key": "day",
                                  "columns": {"day": column(&[3.0, 5.0, 7.0])},
                                  "transforms": [{"reveal": {"by": "day", "to": 5}}],
                                  "encode": {"x": {"column": "day", "scale": "x"}, "y": 60, "size": 8},
                                  "paint": {"fill": {"role": "accent"}}},
                       "at": {"pos": [10, 5, 0]}},
            "ring": {"id": "ring", "kind": "circle@1", "name": "Ring", "order": "a5",
                     "params": {"center": [0, 0], "r": 7, "paint": {"stroke": {"role": "ink", "width": 1.5}}},
                     "at": {"anchor": "points#head", "pos": [0, 0, 0]}},
            "card": {"id": "card", "kind": "rect@1", "name": "Card", "order": "a6",
                     "params": {"box": [0, 0, 20, 12], "paint": {
                         "fill": {"role": "accent"},
                         "drop": {"offset": [4, 4], "role": "ink", "opacity": 0.6, "blur": 2},
                         "glow": {"where": "outer", "role": "accent", "size": 5, "opacity": 0.8}}},
                     "at": {"pos": [178, 56, 0]}},
            "line": {"id": "line", "kind": "series@1", "name": "Line", "order": "a3",
                     "params": {"box": [0, 0, 80, 30], "t": column(&times), "v": column(&heights),
                                "role": "ink"},
                     "at": {"pos": [100, 75, 0]}},
            "words": {"id": "words", "kind": "text@1", "name": "Words", "order": "a4",
                      "params": {"text": "A camera that sees half the page", "size": 12,
                                 "box": {"w": 90}, "halo": [{"width": 1, "role": "accent"}],
                                 "paint": {"fill": {"role": "ink"}}},
                      "at": {"pos": [80, 55, 0]}},
        },
    })
}

fn seen_by_a_camera(view_width: f64, target: [f64; 2]) -> Value {
    let mut doc = chart();
    doc["camera"] = json!("cam");
    doc["items"]["cam"] = json!({"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a9",
        "params": {"projection": "orthographic", "target": [target[0], target[1], 0],
                   "view_width": view_width}});
    doc
}

struct Folder(PathBuf);

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

impl Folder {
    fn new(test: &str) -> Folder {
        let dir = std::env::temp_dir().join(format!("deep-5949-{test}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("the test's folder");
        Folder(dir)
    }

    fn live(&self, doc: &Value, events: Value) -> Vec<u8> {
        let written = self.0.join("chart.json");
        std::fs::write(&written, doc.to_string()).expect("the document is written");
        let reply = answered(
            &self.0,
            &json!({"call": "live", "look": look(), "fps": 60, "frames": 2, "capture": [1, 2],
                    "events": events, "sessions": [
                        {"session": "view", "writer": "agent:a", "doc": written,
                         "size": SIZE}]}),
        );
        let mut drawn = (reply["frames"].as_array().into_iter().flatten())
            .flat_map(|frame| frame["views"].as_array().into_iter().flatten())
            .filter_map(|view| view["final"].as_str());
        self.pixels(
            drawn
                .next_back()
                .unwrap_or_else(|| panic!("no picture: {reply}")),
        )
    }

    fn film(&self, mut doc: Value) -> Vec<u8> {
        doc["id"] = json!("chart");
        doc["layers"] = json!({"main": {"writer": "agent-a", "title": "Main", "order": "a0"}});
        for item in doc["items"].as_object_mut().expect("items").values_mut() {
            item["layer"] = json!("main");
        }
        let reply = answered(
            &self.0,
            &json!({"call": "film2d", "doc": doc, "look": look(), "fps": 60, "frames": 1,
                    "capture": [0]}),
        );
        let drawn = reply["frames"][0]["final"].as_str();
        self.pixels(drawn.unwrap_or_else(|| panic!("no picture: {reply}")))
    }

    fn pixels(&self, picture: &str) -> Vec<u8> {
        image::open(self.0.join(format!("{picture}.png")))
            .expect("the frame's PNG")
            .to_rgba8()
            .into_raw()
    }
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

fn look() -> Value {
    deep_canvas_marks::look::shipped("clean").expect("the clean look")
}

fn off(a: &[u8], b: &[u8]) -> usize {
    (a.iter().zip(b))
        .filter(|(a, b)| a.abs_diff(**b) > EDGE)
        .count()
}

#[test]
fn a_camera_on_half_the_page_draws_a_chart_as_a_viewer_zooming_in_twice_sees_it() {
    let folder = Folder::new("half");
    let about = [0, 1].map(|i| 2.0 * TARGET[i] - f64::from(SIZE[i]) / 2.0);
    let zoom = json!([{"frame": 1, "camera": {"session": "view", "zoom": 2, "at": about}}]);
    let zoomed_in = folder.live(&chart(), zoom);
    let camera = seen_by_a_camera(f64::from(SIZE[0]) / 2.0, TARGET);
    let drawn = [folder.live(&camera, json!([])), folder.film(camera)];
    assert_eq!(
        drawn.map(|picture| off(&picture, &zoomed_in)),
        [0, 0],
        "channels off what the viewer sees, in the live view and the film"
    );
}

fn page_part(picture: &[u8], from: [usize; 2]) -> Vec<u8> {
    let row = SIZE[0] as usize * 4;
    (picture.chunks(row).skip(from[1]))
        .flat_map(|line| line[from[0] * 4..].to_vec())
        .collect()
}

#[test]
fn a_camera_that_only_pans_draws_the_page_as_a_viewer_panning_sees_it() {
    let folder = Folder::new("pan");
    let by = [0, 1].map(|i| f64::from(SIZE[i]) / 2.0 - TARGET[i]);
    let pan = json!([{"frame": 1, "camera": {"session": "view", "pan": by}}]);
    let from = by.map(|v| v as usize);
    let panned = page_part(&folder.live(&chart(), pan), from);
    let camera = seen_by_a_camera(f64::from(SIZE[0]), TARGET);
    let drawn = [folder.live(&camera, json!([])), folder.film(camera)];
    assert_eq!(
        drawn.map(|picture| off(&page_part(&picture, from), &panned)),
        [0, 0],
        "channels off what the viewer sees, in the live view and the film"
    );
}

#[test]
fn a_camera_on_the_whole_page_draws_a_chart_as_no_camera_does() {
    let folder = Folder::new("whole");
    let camera = seen_by_a_camera(f64::from(SIZE[0]), SIZE.map(|side| f64::from(side) / 2.0));
    assert!(folder.live(&camera, json!([])) == folder.live(&chart(), json!([])));
    assert!(folder.film(camera) == folder.film(chart()));
}
