#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const SIZE: [usize; 2] = [96, 48];
const FPS: usize = 10;
const LAST: usize = 4;
const LAMP: (&str, [f64; 2]) = ("items/lamp/at/pos/0", [-1.0, 1.0]);
const MOVES: [(&str, [f64; 2]); 4] = [
    LAMP,
    ("items/screen/at/pos/0", [-1.5, 1.5]),
    ("items/glow/params/emission_strength", [0.0, 40.0]),
    ("items/sky/params/ambient_top/1", [0.0, 4.0]),
];

fn folder(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("deep-476-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    dir
}

fn room_where_a_channel_moves((target, [from, to]): (&str, [f64; 2])) -> Value {
    let panel = |material: &str, size: [f64; 3], pos: [f64; 3]| json!({"kind": "mark.box@1", "params": {"size": size}, "at": {"pos": pos}, "material": material});
    let paint = |more: Value| {
        let mut params =
            json!({"base_color": [0.8, 0.8, 0.8, 1], "roughness": 1, "specular_level": 0});
        (params.as_object_mut().expect("params")).extend(more.as_object().expect("fields").clone());
        json!({"kind": "material@1", "params": params})
    };
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 2.4], "target": [0, 0, 0],
                                               "view_width": 4, "near": 0.05, "far": 50}},
        "sky": {"kind": "sky@1", "params": {"top": [0, 0, 0, 1], "low": [0, 0, 0, 1], "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]}},
        "plaster": paint(json!({})),
        "glow": paint(json!({"emission": [1, 1, 1, 1], "emission_strength": 0})),
        "floor": panel("plaster", [4.0, 2.0, 0.1], [0.0, 0.0, -0.05]),
        "left": panel("plaster", [0.1, 2.0, 2.0], [-2.05, 0.0, 1.0]),
        "right": panel("glow", [0.1, 2.0, 2.0], [2.05, 0.0, 1.0]),
        "back": panel("plaster", [4.0, 0.1, 2.0], [0.0, 1.05, 1.0]),
        "screen": panel("plaster", [0.1, 1.0, 1.2], [-1.5, 0.4, 0.6]),
        "lamp": {"kind": "light.point@1", "params": {"power": 800, "radius": 0.05, "range": 30, "shadow": true}, "at": {"pos": [-1, 0, 1.6]}},
        "bounce": {"kind": "light.probe@1", "at": {"pos": [0, 0, 1]}, "params": {
            "type": "irradiance", "size": [4, 2, 2], "irradiance": {"spacing": 0.5, "bounces": 1, "rays": 64, "include": "walls"}}},
    });
    for (k, (id, item)) in (items.as_object_mut().expect("items").iter_mut()).enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["layer"] = json!("main");
        item["order"] = json!(format!("a{k:04}"));
    }
    json!({
        "format": 1, "id": "moves-476", "profile": "scene", "title": "A room where one thing moves",
        "description": "A #476 fixture.", "size": SIZE, "camera": "cam", "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "light_policy": {"rays": "auto", "effects": ["gi"], "gi": {"bounces": 2}},
        "collections": {"walls": {"members": ["floor", "left", "right", "back"]}},
        "items": items,
        "channels": {"moves": {"target": target, "type": "f32", "keys": {
            "from": {"t": "0.1s", "value": from, "interp": "linear"}, "to": {"t": "0.3s", "value": to, "interp": "linear"}}}},
    })
}

fn frames(dir: &Path, room: &Value, class: &str, more: Value, frames: [usize; 2]) -> Vec<Value> {
    let mut look = deep_canvas_effects::particles::neutral_look(room);
    (look.as_object_mut().expect("a look")).extend(more.as_object().expect("fields").clone());
    let doc = dir.join("doc.json");
    std::fs::write(&doc, room.to_string()).expect("the document is written");
    let verdicts = dir.join("verdicts.json");
    std::fs::write(
        &verdicts,
        json!({"hardware": "yes", "emulated": "no"}).to_string(),
    )
    .expect("the ray verdicts are written");
    let call = json!({"call": "view3d", "class": class, "doc": doc, "look": look, "looks": {"again": look}, "size": SIZE, "fps": FPS,
                      "from": frames[0], "frames": frames[1], "capture": "every", "targets": ["linear"], "probes": true, "receipt": true});
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .arg("--ray-verdicts")
        .arg(&verdicts)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    writeln!(
        child.stdin.take().expect("stdin"),
        "{}",
        json!({"out": dir, "calls": [call]})
    )
    .expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let text = String::from_utf8_lossy(&out.stdout);
    let answer: Value = serde_json::from_str(text.lines().last().expect("an answer"))
        .unwrap_or_else(|e| panic!("the answer is JSON ({e}): {text}"));
    let reply = &answer["replies"][0];
    assert_eq!(reply["receipt"]["light"], "rays", "rays drew it: {reply}");
    reply["frames"].as_array().expect("frames").clone()
}

fn traced(frames: &[Value]) -> Vec<bool> {
    (frames.iter())
        .map(|f| f["probes"][0]["traced"] == json!(true))
        .collect()
}

fn light(dir: &Path, frame: &Value) -> f64 {
    let name = frame["linear"].as_str().expect("a linear file");
    let bytes = std::fs::read(dir.join(format!("{name}.f32"))).expect("the linear file");
    let green: Vec<f64> = (bytes.as_chunks::<16>().0.iter())
        .map(|px| f64::from(f32::from_le_bytes([px[4], px[5], px[6], px[7]])))
        .collect();
    green.iter().sum::<f64>() / green.len() as f64
}

#[test]
fn bounce_light_follows_whatever_a_channel_moves_and_a_played_frame_equals_it_alone() {
    let dir = folder("played");
    let stale: Vec<String> = (MOVES.iter())
        .filter_map(|&moves| {
            let room = room_where_a_channel_moves(moves);
            let played = frames(&dir, &room, "export", json!({}), [0, LAST + 1]);
            let alone = frames(&dir, &room, "export", json!({}), [LAST, 1]);
            let same = played[LAST]["linear"] == alone[0]["linear"];
            let traced = traced(&played);
            (!same || traced != [true, false, true, true, false]).then(|| {
                format!(
                    "{}: traced {traced:?}, light {:.4} played and {:.4} alone",
                    moves.0,
                    light(&dir, &played[LAST]),
                    light(&dir, &alone[0])
                )
            })
        })
        .collect();
    let _ = std::fs::remove_dir_all(&dir);
    assert!(stale.is_empty(), "{stale:#?}");
}

#[test]
fn a_frame_blurred_by_motion_or_drawn_through_a_live_window_keeps_the_light_its_probes_give() {
    let dir = folder("moments");
    let room = room_where_a_channel_moves(LAMP);
    let blur = json!({"motion_blur": {"shutter_angle": 90, "samples": 2, "adaptive": false}});
    let window = json!({"history": {"mode": "antialias", "window": 2}});
    let lost: Vec<String> = [("export", 2, blur), ("live", 1, window)]
        .into_iter()
        .filter_map(|(class, n, more)| {
            let [plain, drawn] = [json!({}), more.clone()]
                .map(|more| light(&dir, &frames(&dir, &room, class, more, [n, 1])[0]));
            ((drawn / plain - 1.0).abs() > 0.02)
                .then(|| format!("{more}: light {drawn:.4}, and {plain:.4} without it"))
        })
        .collect();
    let _ = std::fs::remove_dir_all(&dir);
    assert!(lost.is_empty(), "{lost:#?}");
}

#[test]
fn the_part_of_a_frame_a_second_look_draws_keeps_the_light_its_probes_give() {
    let dir = folder("looks");
    let mut room = room_where_a_channel_moves(LAMP);
    room["items"]["zone"] = json!({"id": "zone", "name": "zone", "layer": "main", "order": "b0", "kind": "mark.box@1", "visible": false,
                                   "params": {"size": [2, 2, 0.02]}, "at": {"pos": [1, 0, 0.05]}, "material": "plaster"});
    let again = json!({"mask": "zone", "look": "again", "edge": "torn", "width": 4, "seed": 3});
    let one_sample = json!({"exposure": 4, "samples": {"export": 1}});
    let [whole, parted] = [json!([]), json!([again])].map(|regions| {
        room["shots"] =
            json!({"one": {"start": "0s", "end": "1s", "camera": "cam", "regions": regions}});
        frames(&dir, &room, "export", one_sample.clone(), [0, 1])[0]["pixel_hash"].clone()
    });
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!(
        whole, parted,
        "the same look under a second name draws the same picture"
    );
}
