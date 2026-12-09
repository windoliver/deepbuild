#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Map, Value};

const SIZE: [u32; 2] = [96, 64];

fn step(op: &str, args: Value) -> Value {
    json!({"op": op, "args": args})
}

fn pass(order: &str, res: Vec<(&str, Value)>, fuse: &str) -> Value {
    let mut steps = Map::new();
    steps.insert("px".into(), step("pixel@1", json!({})));
    steps.insert(
        "c".into(),
        step("load@1", json!({"tex": "src", "ixy": "px"})),
    );
    for (k, pick) in [("r", "x"), ("g", "y"), ("b", "z"), ("ca", "w")] {
        steps.insert(k.into(), step("split@1", json!({"x": "c", "pick": pick})));
    }
    steps.insert(
        "rgb".into(),
        step("compose@1", json!({"x": "r", "y": "g", "z": "b"})),
    );
    for (id, s) in res {
        steps.insert(id.into(), s);
    }
    for (k, pick) in [("o_r", "x"), ("o_g", "y"), ("o_b", "z")] {
        steps.insert(k.into(), step("split@1", json!({"x": "res", "pick": pick})));
    }
    steps.insert(
        "out".into(),
        step(
            "compose@1",
            json!({"x": "o_r", "y": "o_g", "z": "o_b", "w": "ca"}),
        ),
    );
    let mut params = json!({
        "origin": "composed", "about": "A pass of the fused-then-alone fixture.",
        "inputs": {"src": {"type": "texture", "from": {"texture": {"target": {"op": "core", "output": "color"}}}}},
        "steps": steps, "outputs": {"color": "out", "blend": "replace"},
        "chain": "effects", "order": order, "resolution": "full", "cost": {"ns_per_px": 0.1}, "fallback": "look",
    });
    if fuse == "none" {
        params["fuse"] = json!("none");
    }
    json!({"kind": "gpu.pass@1", "params": params})
}

fn doc(id: &str, fuse_first_two: &str) -> Value {
    let mut items = vec![
        (
            "cam",
            json!({"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 20], "target": [0, 0, 0], "view_width": 0.96, "near": 0.1, "far": 100}}),
        ),
        (
            "sky",
            json!({"kind": "sky@1", "params": {"top": [0.2, 0.4, 0.6, 1], "low": [0.6, 0.4, 0.2, 1], "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]}}),
        ),
        (
            "paint",
            json!({"kind": "material@1", "params": {"base_color": [0.9, 0.7, 0.1, 1], "unlit": true}}),
        ),
        (
            "block",
            json!({"kind": "mark.box@1", "params": {"size": [0.3, 0.3, 0.02]}, "at": {"pos": [0.1, 0, 0]}, "material": "paint"}),
        ),
    ];
    items.push((
        "half",
        pass(
            "a0",
            vec![
                ("h", step("mul@1", json!({"a": "rgb", "b": 0.5}))),
                ("res", step("add@1", json!({"a": "h", "b": 0.2}))),
            ],
            fuse_first_two,
        ),
    ));
    items.push((
        "warm",
        pass(
            "a1",
            vec![(
                "res",
                step("mul@1", json!({"a": "rgb", "b": [1.0, 0.8, 0.6]})),
            )],
            fuse_first_two,
        ),
    ));
    items.push((
        "flip",
        pass(
            "a2",
            vec![
                ("n", step("neg@1", json!({"x": "rgb"}))),
                ("res", step("add@1", json!({"a": "n", "b": 1.0}))),
            ],
            "none",
        ),
    ));
    let named: Map<String, Value> = items
        .into_iter()
        .enumerate()
        .map(|(k, (id, mut item))| {
            item["id"] = json!(id);
            item["name"] = json!(id);
            item["order"] = json!(format!("a{k:03}"));
            item["layer"] = json!("main");
            (id.to_string(), item)
        })
        .collect();
    json!({"format": 1, "id": id, "profile": "scene", "title": id, "description": "A fused pass, then a pass alone.",
        "size": SIZE, "camera": "cam", "seed": 5, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1", "effects": "^1"}}, "budget": {"class": "showpiece"},
        "layers": {"main": {"writer": "agent:alpha", "title": "Main", "order": "a0"}}, "items": named})
}

fn folder() -> PathBuf {
    let dir = std::env::temp_dir().join(format!("deep-fused-then-alone-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    dir
}

fn first_frames(dir: &Path, docs: &[Value]) -> Vec<(image::RgbaImage, Vec<String>)> {
    let calls: Vec<Value> = docs
        .iter()
        .map(|d| {
            let path = dir.join(format!("{}.json", d["id"].as_str().expect("an id")));
            std::fs::write(&path, d.to_string()).expect("the document is written");
            let look = deep_canvas_effects::particles::neutral_look(d);
            json!({"call": "view3d", "doc": path, "look": look, "size": SIZE, "fps": 30, "frames": 1,
                   "capture": [0], "targets": ["final"], "timings": true})
        })
        .collect();
    let line = json!({"out": dir, "calls": calls}).to_string();
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    writeln!(child.stdin.take().expect("stdin"), "{line}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON answer");
    assert_eq!(answer["ok"], true, "the scenario ran: {answer}");
    answer["replies"]
        .as_array()
        .expect("replies")
        .iter()
        .map(|reply| {
            let frame = &reply["frames"][0];
            let hash = frame["final"]
                .as_str()
                .unwrap_or_else(|| panic!("frame 0's final: {reply}"));
            let picture = image::open(dir.join(format!("{hash}.png")))
                .expect("the final reads")
                .to_rgba8();
            let passes = frame["passes_ms"]
                .as_object()
                .into_iter()
                .flatten()
                .map(|(name, _)| name.clone())
                .filter(|name| name.starts_with("op."))
                .collect();
            (picture, passes)
        })
        .collect()
}

#[test]
fn a_pass_drawn_alone_after_a_fused_pass_reads_the_fused_pass_output_as_the_unfused_chain_does() {
    let dir = folder();
    let frames = first_frames(
        &dir,
        &[
            doc("fused-then-alone", "pixel_wise"),
            doc("each-alone", "none"),
        ],
    );
    let (fused, fused_passes) = &frames[0];
    let (alone, alone_passes) = &frames[1];
    assert_eq!(
        fused_passes,
        &["op.flip", "op.half+warm"],
        "half and warm fuse and flip runs alone"
    );
    assert_eq!(
        alone_passes,
        &["op.flip", "op.half", "op.warm"],
        "each pass runs alone"
    );
    let worst = fused
        .pixels()
        .zip(alone.pixels())
        .flat_map(|(a, b)| (0..3).map(move |c| a[c].abs_diff(b[c])))
        .max()
        .expect("pixels");
    let corner = (fused.get_pixel(0, 0), alone.get_pixel(0, 0));
    assert!(worst <= 1, "the fused-then-alone frame is within 1/255 of the unfused chain's; worst {worst}/255, corner {corner:?}");
}
