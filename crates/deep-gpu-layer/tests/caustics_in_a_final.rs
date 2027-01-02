#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};

use serde_json::{json, Map, Value};

const WALLS: [(&str, &str); 6] = [
    ("wall_floor", "+y"),
    ("wall_ceiling", "-y"),
    ("wall_west", "+x"),
    ("wall_east", "-x"),
    ("wall_north", "+z"),
    ("wall_south", "-z"),
];
const GRID: usize = 64;
const LUMENS: f64 = 800.0;
const BALL: f64 = 0.1;
const SUN_LUX: f64 = 1000.0;
const FLOOR_GRID: usize = 256;

fn folder(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("deep-4005-{name}-{}", std::process::id()));
    std::fs::create_dir_all(dir.join("store")).expect("the test's folder");
    dir
}

fn look() -> Value {
    json!({
        "id": "look-4005", "format": 1, "basis": "physical", "license": "Apache-2.0", "description": "A #4005 look: no tone map.",
        "palette": {"night": "#101114", "graphite": "#1b1d22", "slate": "#8b8f97", "stone": "#d9dde3"},
        "roles": {"ground": "night", "ink": "graphite", "muted": "slate", "stone": "stone"},
        "themes": {"light": {}, "dark": {}},
        "fonts": {
            "body": {"family": "Inter", "file": "Inter-Regular.ttf", "license": "OFL-1.1", "embed": true, "single_line": false},
            "mono": {"family": "JetBrains Mono", "file": "JetBrainsMono-Regular.ttf", "license": "OFL-1.1", "embed": true, "single_line": false}
        },
        "tone_map": "none", "exposure": -0.263_034_405_833_793_9, "finish": [], "deband": "none", "bloom": "none", "ground_3d": {"kind": "none"},
        "status": {"pass": "#007429", "fail": "#bf232b", "invalid": "#8645b0", "blocked": "#a44700", "inconclusive": "#666600",
                   "running": "#0063b8", "needs_you": "#8a5900", "stale": "#326c6f", "idle": "#636464"},
        "status_treatment": {"core_min_px": 4, "glyph": {"pass": "✓", "fail": "✗", "invalid": "⊘", "blocked": "■",
                             "inconclusive": "?", "running": "↻", "needs_you": "!", "stale": "◇", "idle": "○"}},
        "min_distance": 0.1, "attention_treatment": {"line": "dashed", "role": "ink", "glyph": "⚠"}, "legend": "auto",
        "samples": {"live": 1, "export": 1, "at_rest": "none"}, "filter": "box", "filter_px": 1, "vary": ["pixel"],
        "sequence": "r2", "motion_blur": "none"
    })
}

fn glass() -> Value {
    json!({"kind": "material@1", "params": {"base_color": [1, 1, 1, 1], "metallic": 0, "roughness": 0,
                                                  "transmission": 1, "ior": 1.5, "caustics": true}})
}

fn wall(size: [f64; 3], pos: [f64; 3]) -> Value {
    json!({"kind": "mark.box@1", "params": {"size": size}, "at": {"pos": pos}, "material": "black"})
}

fn closed_box(lamp: Value, sphere: bool) -> Value {
    let (c, s, t) = (0.51, 1.0, 0.02);
    let mut items = vec![
        (
            "cam",
            json!({"kind": "camera@1", "params": {"projection": "perspective", "position": [0, 0, 0.45], "target": [0, 0, 0],
                                                      "fov": 60, "near": 0.01, "far": 100}}),
        ),
        (
            "sky",
            json!({"kind": "sky@1", "params": {"top": [0, 0, 0, 1], "low": [0, 0, 0, 1], "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]}}),
        ),
        ("lamp", lamp),
        ("glass", glass()),
        (
            "black",
            json!({"kind": "material@1", "params": {"base_color": [0, 0, 0, 1], "metallic": 0, "roughness": 1,
                                                          "specular_level": 0, "diffuse_roughness": 0}}),
        ),
        ("wall_floor", wall([s, t, s], [0.0, -c, 0.0])),
        ("wall_ceiling", wall([s, t, s], [0.0, c, 0.0])),
        ("wall_west", wall([t, s, s], [-c, 0.0, 0.0])),
        ("wall_east", wall([t, s, s], [c, 0.0, 0.0])),
        ("wall_north", wall([s, s, t], [0.0, 0.0, -c])),
        ("wall_south", wall([s, s, t], [0.0, 0.0, c])),
    ];
    if sphere {
        items.push(("sphere", json!({"kind": "ball@1", "params": {"radius": 0.1, "segments": 256}, "at": {"pos": [0, 0, 0]}, "material": "glass"})));
    }
    scene("caustics-4005", items)
}

fn sizeless() -> Value {
    json!({"kind": "light.point@1", "params": {"power": LUMENS, "color": [1, 1, 1], "radius": 0, "range": 20, "shadow": true},
           "at": {"pos": [0, 0.2, 0]}})
}

fn rect() -> Value {
    json!({"kind": "light.area@1", "params": {"power": LUMENS, "color": [1, 1, 1], "size": [0.1, 0.1], "range": 20, "shadow": true},
           "at": {"pos": [0, 0.3, 0], "rot": [-90, 0, 0]}})
}

fn scene(id: &str, items: Vec<(&str, Value)>) -> Value {
    let items: Map<String, Value> = (items.into_iter().enumerate())
        .map(|(k, (id, mut item))| {
            item["id"] = json!(id);
            item["name"] = json!(id);
            item["layer"] = json!("main");
            item["order"] = json!(format!("a{k:04}"));
            (id.to_string(), item)
        })
        .collect();
    json!({
        "format": 1, "id": id, "profile": "scene", "title": id,
        "description": "A #4005 fixture: light through a glass ball.", "size": [64, 64], "camera": "cam",
        "seed": 4005, "transport": {"span": "10s"}, "requires": {"modules": {"scene3d": "^1"}}, "budget": {"class": "showpiece"},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}}, "items": items,
    })
}

fn green_cells(
    name: &str,
    doc: Value,
    receivers: &[(&str, &str, usize)],
    samples: u32,
) -> Vec<Vec<f64>> {
    let dir = folder(name);
    let file = dir.join("doc.json");
    std::fs::write(&file, doc.to_string()).expect("the document is written");
    let verdicts = dir.join("verdicts.json");
    std::fs::write(
        &verdicts,
        json!({"hardware": "yes", "emulated": "no"}).to_string(),
    )
    .expect("the ray verdicts are written");
    let asked: Vec<Value> = (receivers.iter())
        .map(|(item, face, grid)| json!({"item": item, "face": face, "grid": [grid, grid]}))
        .collect();
    let call = json!({"call": "view3d", "class": "export", "doc": file, "look": look(), "size": [16, 16], "fps": 30, "from": 0,
                      "frames": 1, "capture": "every", "targets": ["final", "linear"], "receipt": true, "store": dir.join("store"),
                      "export": {"frames": "path_traced", "match": {"exposure": 3},
                                 "path": {"samples": samples, "caustics": {"enabled": true, "max_iterations": 8, "max_chain": 2},
                                          "irradiance": asked}}});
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
    let read = (reply["receipt"]["final"]["irradiance"].as_array())
        .unwrap_or_else(|| panic!("{name}: an irradiance readout, not {reply}"));
    (receivers.iter())
        .map(|(item, face, _)| {
            let entry = (read.iter())
                .find(|e| e["item"] == *item && e["face"] == *face)
                .unwrap_or_else(|| panic!("{name}: {item} {face} is read"));
            let cells = entry["cells"].as_str().expect("the cells' name");
            let bytes =
                std::fs::read(dir.join(format!("{cells}.f32"))).expect("the cells are written");
            (bytes.as_chunks::<12>().0.iter())
                .map(|rgb| f32::from_le_bytes([rgb[4], rgb[5], rgb[6], rgb[7]]) as f64)
                .collect()
        })
        .collect()
}

fn lumens_on_the_walls(name: &str, doc: Value) -> f64 {
    let receivers: Vec<(&str, &str, usize)> = WALLS
        .iter()
        .map(|(item, face)| (*item, *face, GRID))
        .collect();
    (green_cells(name, doc, &receivers, 256).iter())
        .map(|cells| cells.iter().sum::<f64>() / (GRID * GRID) as f64)
        .sum()
}

fn ball_on_a_floor(suns: usize, east: f64) -> Value {
    let mut items = vec![
        (
            "cam",
            json!({"kind": "camera@1", "params": {"projection": "perspective", "position": [east, 0.35, 0.7], "target": [east, 0.08, 0],
                                                      "fov": 40, "near": 0.05, "far": 100}}),
        ),
        (
            "sky",
            json!({"kind": "sky@1", "params": {"top": [0, 0, 0, 1], "low": [0, 0, 0, 1], "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]}}),
        ),
        ("glass", glass()),
        (
            "floor_mat",
            json!({"kind": "material@1", "params": {"base_color": [0.8, 0.8, 0.8, 1], "metallic": 0, "roughness": 1,
                                                          "specular_level": 0, "diffuse_roughness": 0}}),
        ),
        (
            "sphere",
            json!({"kind": "ball@1", "params": {"radius": BALL, "segments": 256}, "at": {"pos": [east, 1.5 * BALL, 0]}, "material": "glass"}),
        ),
        (
            "floor",
            json!({"kind": "mark.box@1", "params": {"size": [2.0 * BALL, 0.02, 2.0 * BALL]}, "at": {"pos": [east, -0.01, 0]}, "material": "floor_mat"}),
        ),
    ];
    const NAMES: [&str; 5] = ["sun_a", "sun_b", "sun_c", "sun_d", "sun_e"];
    for name in &NAMES[..suns] {
        items.push((
            *name,
            json!({"kind": "light.sun@1", "params": {"illuminance": SUN_LUX / suns as f64, "color": [1, 1, 1], "angle": 0.5, "shadow": true},
                   "at": {"rot": [-90, 0, 0]}}),
        ));
    }
    scene("caustics-4005-floor", items)
}

fn lumens_under_the_ball(name: &str, doc: Value) -> f64 {
    let floor = &green_cells(name, doc, &[("floor", "+y", FLOOR_GRID)], 1024)[0];
    let cell = 2.0 * BALL / FLOOR_GRID as f64;
    let within = |k: usize| {
        let (u, v) = ((k % FLOOR_GRID) as f64, (k / FLOOR_GRID) as f64);
        (-BALL + (u + 0.5) * cell).hypot(-BALL + (v + 0.5) * cell) <= 0.9 * BALL
    };
    (floor.iter().enumerate())
        .filter(|(k, _)| within(*k))
        .map(|(_, e)| e * cell * cell)
        .sum()
}

#[test]
fn a_lamp_with_no_size_reaches_the_box_through_a_caustic_ball_by_the_solver_alone_and_whole() {
    let total = lumens_on_the_walls("sizeless", closed_box(sizeless(), true));
    assert!(
        (0.97 * LUMENS..=1.01 * LUMENS).contains(&total),
        "the walls take {total} lm of the lamp's {LUMENS}"
    );
}

#[test]
fn a_rect_lamp_through_a_caustic_ball_counts_each_path_once_between_the_solver_and_the_naive_hit() {
    let bare = lumens_on_the_walls("rect-bare", closed_box(rect(), false));
    let total = lumens_on_the_walls("rect", closed_box(rect(), true));
    assert!(
        (total / bare - 1.0).abs() <= 0.01,
        "the walls take {total} lm with the ball and {bare} lm without it"
    );
}

#[test]
fn five_suns_sharing_one_sun_s_light_make_the_caustic_that_sun_makes_with_no_hit_counted_twice() {
    let one = lumens_under_the_ball("one-sun", ball_on_a_floor(1, 0.0));
    let five = lumens_under_the_ball("five-suns", ball_on_a_floor(5, 0.0));
    assert!(
        (five / one - 1.0).abs() <= 0.05,
        "within 0.9 R of the ball, five suns give {five} lm and one sun {one} lm"
    );
}

#[test]
fn a_caustic_490_m_east_of_the_origin_carries_the_flux_it_carries_at_the_origin() {
    let home = lumens_under_the_ball("at-home", ball_on_a_floor(1, 0.0));
    let east = lumens_under_the_ball("east", ball_on_a_floor(1, 490.0));
    assert!(
        (east / home - 1.0).abs() <= 0.05,
        "within 0.9 R of the ball, 490 m east gives {east} lm and the origin {home} lm"
    );
}
