use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const DOC: &str = "01JB1372S00000000000000001";

fn item(kind: &str, id: &str, order: &str, params: Value) -> Value {
    json!({"id": id, "name": id, "kind": kind, "order": order, "params": params})
}

fn folder(test: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("deep-show-1372-{test}-{}", std::process::id()));
    std::fs::create_dir_all(root.join("evidence")).expect("the store");
    root
}

fn exported(root: &Path, document: Value, export: Value) -> Value {
    let scenario = json!({
        "evidence": root.join("evidence"),
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document, "include": ["issues"]},
            export,
        ],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show exits");
    let mut answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON line");
    answer["replies"][1].take()
}

#[test]
fn a_series_by_stages_prints_each_stage_as_the_document_stands_then() {
    let root = folder("stages");
    let out = root.join("pages");
    let sheet = json!({"size": "a4", "landscape": true, "margin": 10, "dpi": 300});
    let page = json!({"box": [0, 0, 1188, 840], "page": sheet});
    let bar = json!({"box": [100, 100, 200, 60], "paint": {"fill": {"role": "ink"}}});
    let mut bar = item("rect@1", "bar", "a2", bar);
    bar["parent"] = json!("page");
    let stage = |name: &str, t: &str| json!({"kind": "stage", "name": name, "t": t});
    let document = json!({
        "format": 1, "profile": "figure", "title": "Stages", "description": "A bar that slides, a page a stage.",
        "size": [1188, 840], "transport": {"span": "4s", "frame_rate": [30, 1]},
        "requires": {"modules": {"marks2d": "^1", "motion": "^1"}},
        "markers": {"s1": stage("Start", "0s"), "s2": stage("Middle", "2s"), "s3": stage("End", "3s")},
        "channels": {"slide": {"target": "items/bar/params/box/0", "keys": {
            "k0": {"t": "0s", "value": 100, "ease": "linear"}, "k1": {"t": "4s", "value": 500}}}},
        "items": {"page": item("frame@1", "page", "a1", page), "bar": bar},
    });
    let export = json!({"call": "export", "doc": DOC, "out": out,
        "target": {"page": {"format": "svg"}}, "series": {"by": "stages"}});
    let reply = exported(&root, document, export);
    let left_edge = |k: usize| {
        let svg = std::fs::read_to_string(out.join(format!("page-{k}.svg"))).unwrap_or_default();
        let bar = svg.lines().find(|l| l.contains("data-item=\"bar\""));
        let d = bar.and_then(|l| l.split(" d=\"M").nth(1));
        d.and_then(|d| d.split(' ').next()?.parse::<f64>().ok())
    };
    let edges = [left_edge(1), left_edge(2), left_edge(3), left_edge(4)];
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(
        edges,
        [Some(25.0), Some(75.0), Some(100.0), None],
        "the bar's left edge in mm on each stage's page: {reply}"
    );
}

#[test]
fn no_ground_shows_through_where_two_faces_of_a_solid_meet_on_a_printed_page() {
    let root = folder("seams");
    let out = root.join("cube.png");
    let mut cube = item("mark.box@1", "cube", "a4", json!({"size": [1, 1, 1]}));
    cube["material"] = json!("red");
    let red = json!({"base_color": [0.8, 0.05, 0.05, 1], "unlit": true});
    let sky = json!({"top": [0, 0, 0, 1], "low": [0, 0, 0, 1], "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]});
    let cam = json!({"projection": "orthographic", "position": [3, 2.2, 4], "target": [0, 0, 0], "view_width": 2.4});
    let sheet = json!({"size": [50.8, 50.8], "landscape": false, "margin": 0, "dpi": 150});
    let document = json!({
        "format": 1, "profile": "scene", "title": "Cube", "description": "A cube seen from a corner.",
        "size": [300, 300], "camera": "cam", "seed": 1, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1", "marks2d": "^1", "effects": "^1"}},
        "items": {
            "cam": item("camera@1", "cam", "a1", cam), "sky": item("sky@1", "sky", "a2", sky),
            "red": item("material@1", "red", "a3", red), "cube": cube,
            "page": item("frame@1", "page", "a5", json!({"box": [0, 0, 300, 300], "page": sheet})),
        },
    });
    let export =
        json!({"call": "export", "doc": DOC, "out": out, "target": {"page": {"format": "png"}}});
    let reply = exported(&root, document, export);
    let page = image::open(&out).map(|p| p.to_rgb8());
    let _ = std::fs::remove_dir_all(&root);
    let page = page.unwrap_or_else(|e| panic!("the page is a PNG: {e}, {reply}"));
    let face = page.get_pixel(150, 150).0;
    let mut inside = 0;
    let mut through = Vec::new();
    for y in 0..page.height() {
        let covered = |x: &u32| page.get_pixel(*x, y).0[0] > face[0] / 2;
        let Some(first) = (0..page.width()).find(covered) else {
            continue;
        };
        let last = (0..page.width()).rev().find(covered).unwrap_or(first);
        for x in first + 6..last.saturating_sub(5) {
            inside += 1;
            let here = page.get_pixel(x, y).0;
            if (0..3).any(|k| here[k].abs_diff(face[k]) > 10) {
                through.push([x, y]);
            }
        }
    }
    assert!(
        inside > 10_000,
        "the cube covers the page's middle: {inside} px"
    );
    assert!(
        through.is_empty(),
        "{} of the cube's {inside} px aren't its color {face:?}, from {:?}",
        through.len(),
        through.first()
    );
}
