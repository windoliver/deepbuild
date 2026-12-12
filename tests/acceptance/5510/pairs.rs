use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate_with, Labels, Scene};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;

const ISSUE: &str = "#5510";
const CONVERT: &str = "abc-convert@1.8.12";
const ALEMBIC: &str = "/opt/homebrew";
const ONE_SECOND: i64 = 705_600_000;
const DISPLAY_STEP: i64 = ONE_SECOND / 60;
const FRAME_RATE: f64 = 2.0;
const TOLERANCE: f64 = 1e-5;
const SHA: &str = "5510551055105510551055105510551055105510551055105510551055105510";

type V3 = [f64; 3];
type Reading = Result<Vec<V3>, String>;
type Player = fn(&[u8], i64) -> Reading;

struct Converted {
    stationary: Vec<u8>,
    moving: Vec<u8>,
}

struct Part {
    path: String,
    positions: Vec<V3>,
    indices: Vec<u32>,
}

fn blocked(why: String) -> ! {
    panic!("{ISSUE}: BLOCKED: {why}; this is not a pass")
}

fn private_runner() -> PathBuf {
    match std::env::var_os("DEEP_PRIVATE_RUNNER") {
        Some(dir) => PathBuf::from(dir),
        None => PathBuf::from(std::env::var_os("HOME").unwrap_or_default()).join(".deepbuild/private-runner"),
    }
}

fn ran(command: &mut Command, what: &str) {
    match command.output() {
        Ok(out) if out.status.success() => {}
        Ok(out) => blocked(format!("{what} exited {}: {}", out.status, String::from_utf8_lossy(&out.stderr).trim())),
        Err(e) => blocked(format!("{what} didn't start: {e}")),
    }
}

fn converted() -> &'static Converted {
    static ONCE: OnceLock<Converted> = OnceLock::new();
    ONCE.get_or_init(|| {
        let convert = private_runner().join("abc/abc-convert");
        if !convert.is_file() {
            blocked(format!("no {CONVERT} at <private runner>/abc/abc-convert, so no real conversion exists to compare"));
        }
        if !Path::new(ALEMBIC).join("lib/libAlembic.dylib").is_file() {
            blocked(format!("no Alembic library under {ALEMBIC} to write the two-part source file"));
        }
        let dir = Path::new(env!("CARGO_TARGET_TMPDIR")).join(format!("acceptance-5510-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap_or_else(|e| blocked(format!("can't make the test folder: {e}")));
        let writer = dir.join("two-parts");
        ran(
            Command::new("/usr/bin/clang++")
                .args(["-std=c++17", "-O1"])
                .arg(format!("-I{ALEMBIC}/include"))
                .arg(format!("-I{ALEMBIC}/include/Imath"))
                .arg(Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/acceptance/5510/two-parts.cpp"))
                .arg(format!("-L{ALEMBIC}/lib"))
                .arg("-lAlembic")
                .arg(format!("-Wl,-rpath,{ALEMBIC}/lib"))
                .arg("-o")
                .arg(&writer),
            "the Alembic writer's build",
        );
        let conversion = |case: &str| -> Vec<u8> {
            let abc = dir.join(format!("{case}.abc"));
            let glb = dir.join(format!("{case}.glb"));
            ran(Command::new(&writer).arg(case).arg(&abc), &format!("the Alembic writer's {case} file"));
            ran(Command::new(&convert).arg(&abc).arg(&glb).arg(dir.join(format!("{case}.json"))), &format!("{CONVERT} on the {case} file"));
            std::fs::read(&glb).unwrap_or_else(|e| blocked(format!("{CONVERT} wrote no {case}.glb: {e}")))
        };
        Converted { stationary: conversion("stationary"), moving: conversion("moving") }
    })
}

fn chunks(glb: &[u8]) -> (String, Vec<u8>) {
    let word = |at: usize| u32::from_le_bytes(glb[at..at + 4].try_into().unwrap()) as usize;
    let text_len = word(12);
    let bin_at = 20 + text_len;
    let text = String::from_utf8(glb[20..bin_at].to_vec()).expect("the .glb's JSON chunk is UTF-8");
    (text, glb[bin_at + 8..bin_at + 8 + word(bin_at)].to_vec())
}

fn glb_of(text: &str, bin: &[u8]) -> Vec<u8> {
    let mut text = text.as_bytes().to_vec();
    while !text.len().is_multiple_of(4) {
        text.push(b' ');
    }
    let mut glb = Vec::new();
    glb.extend_from_slice(b"glTF");
    glb.extend_from_slice(&2u32.to_le_bytes());
    glb.extend_from_slice(&((12 + 8 + text.len() + 8 + bin.len()) as u32).to_le_bytes());
    glb.extend_from_slice(&(text.len() as u32).to_le_bytes());
    glb.extend_from_slice(b"JSON");
    glb.extend_from_slice(&text);
    glb.extend_from_slice(&(bin.len() as u32).to_le_bytes());
    glb.extend_from_slice(b"BIN\0");
    glb.extend_from_slice(bin);
    glb
}

fn document_of(glb: &[u8]) -> (Value, Vec<u8>) {
    let (text, bin) = chunks(glb);
    (serde_json::from_str(&text).expect("the .glb's JSON chunk parses"), bin)
}

fn index(v: &Value) -> usize {
    v.as_u64().expect("a glTF index") as usize
}

fn words(doc: &Value, bin: &[u8], accessor: &Value, width: usize) -> Vec<[u8; 4]> {
    let a = &doc["accessors"][index(accessor)];
    let view = &doc["bufferViews"][index(&a["bufferView"])];
    let from = (view["byteOffset"].as_u64().unwrap_or(0) + a["byteOffset"].as_u64().unwrap_or(0)) as usize;
    (0..index(&a["count"]) * width).map(|i| bin[from + 4 * i..from + 4 * i + 4].try_into().unwrap()).collect()
}

fn frame_roots(doc: &Value) -> Vec<usize> {
    let scene = doc["scene"].as_u64().unwrap_or(0) as usize;
    doc["scenes"][scene]["nodes"].as_array().expect("the sequence's scene lists its frames").iter().map(index).collect()
}

fn frames_of(glb: &[u8]) -> Vec<Vec<Part>> {
    let (doc, bin) = document_of(glb);
    frame_roots(&doc)
        .into_iter()
        .map(|root| {
            doc["nodes"][root]["children"]
                .as_array()
                .expect("a frame node lists its children")
                .iter()
                .map(|child| {
                    let node = &doc["nodes"][index(child)];
                    let primitive = &doc["meshes"][index(&node["mesh"])]["primitives"][0];
                    Part {
                        path: node["name"].as_str().unwrap_or_default().to_string(),
                        positions: words(&doc, &bin, &primitive["attributes"]["POSITION"], 3)
                            .chunks(3)
                            .map(|p| [0, 1, 2].map(|k| f32::from_le_bytes(p[k]) as f64))
                            .collect(),
                        indices: words(&doc, &bin, &primitive["indices"], 1).into_iter().map(u32::from_le_bytes).collect(),
                    }
                })
                .collect()
        })
        .collect()
}

fn paths_by_frame(glb: &[u8]) -> Vec<Vec<String>> {
    frames_of(glb).iter().map(|f| f.iter().map(|p| p.path.clone()).collect()).collect()
}

fn triangle_centres(positions: &[V3], indices: &[u32]) -> Vec<V3> {
    indices
        .chunks(3)
        .map(|t| [0, 1, 2].map(|k| t.iter().map(|&i| positions[i as usize][k]).sum::<f64>() / 3.0))
        .collect()
}

fn mixed(a: &[V3], b: &[V3], mix: f64) -> Vec<V3> {
    a.iter().zip(b).map(|(p, q)| [0, 1, 2].map(|k| p[k] + (q[k] - p[k]) * mix)).collect()
}

fn seconds(t: i64) -> f64 {
    t as f64 / ONE_SECOND as f64
}

fn at(s: f64) -> i64 {
    (s * ONE_SECOND as f64).round() as i64
}

fn frame_and_mix(t: i64, frames: usize) -> (usize, f64) {
    let played = seconds(t) * FRAME_RATE;
    let f = (played + 1e-9).floor().clamp(0.0, (frames - 1) as f64) as usize;
    (f, if f + 1 < frames { (played - f as f64).max(0.0) } else { 0.0 })
}

fn centred(x: f64) -> V3 {
    [x, 1.0, 0.0]
}

fn distance(a: V3, b: V3) -> f64 {
    ((a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2) + (a[2] - b[2]).powi(2)).sqrt()
}

fn pairs_children_by_position(glb: &[u8], t: i64) -> Reading {
    let frames = frames_of(glb);
    let (f, mix) = frame_and_mix(t, frames.len());
    let next = (f + 1).min(frames.len() - 1);
    Ok(frames[f]
        .iter()
        .zip(&frames[next])
        .flat_map(|(a, b)| triangle_centres(&mixed(&a.positions, &b.positions, mix), &a.indices))
        .collect())
}

fn holds_the_first_sample(glb: &[u8], _t: i64) -> Reading {
    Ok(frames_of(glb)[0].iter().flat_map(|p| triangle_centres(&p.positions, &p.indices)).collect())
}

fn presents_the_first_child_with_each_path(glb: &[u8], t: i64) -> Reading {
    let frames = frames_of(glb);
    let (f, mix) = frame_and_mix(t, frames.len());
    let next = (f + 1).min(frames.len() - 1);
    Ok(frames[f]
        .iter()
        .flat_map(|a| {
            let b = frames[next].iter().find(|b| b.path == a.path).unwrap_or(a);
            triangle_centres(&mixed(&a.positions, &b.positions, mix), &a.indices)
        })
        .collect())
}

fn refuses_naming_the_missing_path(glb: &[u8], t: i64) -> Reading {
    let paths = paths_by_frame(glb);
    match paths[0].iter().find(|p| !paths[1].contains(p)) {
        Some(missing) => Err(format!("asset_unreadable at items/seq/params/asset/frames/1/{missing}")),
        None => presents_the_first_child_with_each_path(glb, t),
    }
}

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8"}})).expect("the look reads")
}

fn scene_playing_the_asset() -> Value {
    json!({"size": [400, 300], "camera": "cam", "items": {
        "cam": {"kind": "camera@1", "params": {"projection": "perspective",
            "position": [6, 4, 30], "target": [6, 1, 0], "fov": 40}},
        "seq": {"kind": "mesh.sequence@1", "params": {"asset": SHA, "source": "job",
            "interpolate": "linear", "paint": {"fill": {"role": "accent"}}}},
    }})
}

fn drawn_centres(scene: &Scene) -> Vec<V3> {
    scene
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .filter_map(|s| s.mesh.as_ref().map(|m| (s.model, m.clone())))
        .flat_map(|(m, mesh)| {
            let world: Vec<V3> = mesh
                .positions
                .iter()
                .map(|p| [0, 1, 2].map(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3]))
                .collect();
            triangle_centres(&world, &mesh.indices)
        })
        .collect()
}

fn evaluated(glb: &[u8], t: i64, labels: &mut Labels) -> Reading {
    let read = |sha: &str| (sha == SHA).then(|| glb.to_vec());
    evaluate_with(&scene_playing_the_asset(), t, &look(), labels, &read)
        .map(|scene| drawn_centres(&scene))
        .map_err(|r| format!("{} at {}", r.code, r.path))
}

fn seeks(glb: &[u8], t: i64) -> Reading {
    evaluated(glb, t, &mut Labels::new())
}

fn plays_to(glb: &[u8], until: i64) -> Vec<(i64, Reading)> {
    let mut labels = Labels::new();
    (0..=until / DISPLAY_STEP).map(|k| k * DISPLAY_STEP).map(|t| (t, evaluated(glb, t, &mut labels))).collect()
}

fn misplaced(reading: &Reading, want: &[V3], t: i64) -> Vec<String> {
    let drawn = match reading {
        Ok(drawn) => drawn,
        Err(e) => return vec![format!("at {} s the scene is refused: {e}", seconds(t))],
    };
    let nearest = |p: V3, among: &[V3]| among.iter().map(|q| distance(p, *q)).fold(f64::INFINITY, f64::min);
    let mut found: Vec<String> = want
        .iter()
        .filter(|w| nearest(**w, drawn) > TOLERANCE)
        .map(|w| format!("at {} s no drawn triangle is centred within {TOLERANCE} m of {w:?} (drawn centres {drawn:?})", seconds(t)))
        .collect();
    found.extend(
        drawn
            .iter()
            .filter(|d| nearest(**d, want) > TOLERANCE)
            .map(|d| format!("at {} s a triangle is drawn centred at {d:?}, {} m from the nearest of {want:?}", seconds(t), nearest(*d, want))),
    );
    found
}

fn twin_misplaces(twin: Player, glb: &[u8], expected: &[(i64, Vec<V3>)]) -> bool {
    expected.iter().any(|(t, want)| !misplaced(&twin(glb, *t), want, *t).is_empty())
}

fn stationary_expected() -> Vec<(i64, Vec<V3>)> {
    [0.0, 0.25, 0.5].into_iter().map(|s| (at(s), vec![centred(0.0), centred(10.0)])).collect()
}

fn reversed_second_frame_of(real: &[u8], right_at_half_second: f64) -> Vec<u8> {
    let (doc, _) = document_of(real);
    let timing = &doc["extras"]["sequence"];
    assert_eq!(doc["asset"]["generator"], json!(CONVERT), "{ISSUE}: the fixture isn't {CONVERT}'s output");
    assert_eq!(
        (timing["frame_rate"].as_f64(), timing["start"].as_f64(), frame_roots(&doc).len()),
        (Some(FRAME_RATE), Some(0.0), 2),
        "{ISSUE}: {CONVERT} didn't write a 2 fps sequence from 0 s with two frames: {timing}"
    );
    let recorded = paths_by_frame(real);
    let mut sorted = recorded[0].clone();
    sorted.sort();
    assert!(
        sorted == ["/left", "/right"] && recorded[1] == recorded[0],
        "{ISSUE}: {CONVERT} recorded child paths {recorded:?}, not /left and /right in one order in both frames"
    );
    let listed = |nodes: &[u64]| format!("\"children\":[{}]", nodes.iter().map(u64::to_string).collect::<Vec<_>>().join(","));
    let children: Vec<u64> = doc["nodes"][frame_roots(&doc)[1]]["children"].as_array().unwrap().iter().filter_map(Value::as_u64).collect();
    let reversed: Vec<u64> = children.iter().rev().copied().collect();
    let copy = rewritten(real, &listed(&children), &listed(&reversed));
    assert_eq!(copy.len(), real.len(), "{ISSUE}: the permuted copy changed more than the child order");
    let permuted = paths_by_frame(&copy);
    assert_eq!(permuted[1], recorded[0].iter().rev().cloned().collect::<Vec<_>>(), "{ISSUE}: the copy's second frame isn't reversed");
    assert_eq!(permuted[0], recorded[0], "{ISSUE}: the copy's first frame changed");
    for (f, right) in [(0, 10.0), (1, right_at_half_second)] {
        for part in &frames_of(&copy)[f] {
            let want = centred(if part.path == "/left" { 0.0 } else { right });
            let centre = triangle_centres(&part.positions, &part.indices)[0];
            assert!(distance(centre, want) <= TOLERANCE, "{ISSUE}: the copy's frame {f} decodes {} centred at {centre:?}, not {want:?}", part.path);
        }
    }
    copy
}

fn rewritten(glb: &[u8], from: &str, to: &str) -> Vec<u8> {
    let (text, bin) = chunks(glb);
    assert_eq!(text.matches(from).count(), 1, "{ISSUE}: the converted file's JSON doesn't hold {from} exactly once");
    glb_of(&text.replacen(from, to, 1), &bin)
}

fn second_frame_holding_left_twice(real: &[u8]) -> Vec<u8> {
    let (doc, _) = document_of(real);
    let right = doc["nodes"][frame_roots(&doc)[1]]["children"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| &doc["nodes"][index(c)])
        .find(|n| n["name"] == "/right")
        .expect("the converted second frame holds /right");
    let copy = rewritten(
        real,
        &format!("{{\"name\":\"/right\",\"mesh\":{}}}", right["mesh"]),
        &format!("{{\"name\":\"/left\",\"mesh\":{}}}", right["mesh"]),
    );
    assert_eq!(paths_by_frame(&copy), [vec!["/left", "/right"], vec!["/left", "/left"]], "{ISSUE}: the copy doesn't hold /left twice in its second frame");
    copy
}

fn names_the_second_frame_and_left(refusal: &str) -> bool {
    let tokens: Vec<&str> = refusal.split(|c: char| !c.is_ascii_alphanumeric()).filter(|w| !w.is_empty()).collect();
    let frame = tokens.windows(2).any(|w| (w[0] == "frame" || w[0] == "frames") && w[1] == "1");
    frame && (refusal.contains("/left") || refusal.contains("~1left"))
}

fn presented_or_misnamed(reading: &Reading) -> Option<String> {
    match reading {
        Ok(drawn) => Some(format!("a frame is presented, triangles centred at {drawn:?}")),
        Err(e) if !names_the_second_frame_and_left(e) => Some(format!("the refusal `{e}` doesn't name frame 1 and /left")),
        Err(_) => None,
    }
}

#[test]
fn reversing_only_the_second_frames_child_order_keeps_stationary_parts_at_0_and_10_m_on_seek() {
    let copy = reversed_second_frame_of(&converted().stationary, 10.0);
    let expected = stationary_expected();
    assert!(twin_misplaces(pairs_children_by_position, &copy, &expected), "{ISSUE}: the planted player pairing children by position passes");
    let failures: Vec<String> = expected.iter().flat_map(|(t, want)| misplaced(&seeks(&copy, *t), want, *t)).collect();
    assert!(failures.is_empty(), "{ISSUE}: seeking the converted sequence with its second frame's children reversed:\n{}", failures.join("\n"));
}

#[test]
fn reversing_only_the_second_frames_child_order_keeps_stationary_parts_at_0_and_10_m_on_play() {
    let copy = reversed_second_frame_of(&converted().stationary, 10.0);
    let expected = stationary_expected();
    assert!(twin_misplaces(pairs_children_by_position, &copy, &expected), "{ISSUE}: the planted player pairing children by position passes");
    let played = plays_to(&copy, at(0.5));
    let failures: Vec<String> = expected
        .iter()
        .flat_map(|(t, want)| match played.iter().find(|(p, _)| p == t) {
            Some((_, reading)) => misplaced(reading, want, *t),
            None => vec![format!("play never reached {} s", seconds(*t))],
        })
        .collect();
    assert!(failures.is_empty(), "{ISSUE}: playing the converted sequence with its second frame's children reversed:\n{}", failures.join("\n"));
}

#[test]
fn with_the_reversal_a_part_moving_from_10_to_12_m_is_centred_at_11_m_at_a_quarter_second() {
    let copy = reversed_second_frame_of(&converted().moving, 12.0);
    let expected = vec![(at(0.25), vec![centred(0.0), centred(11.0)])];
    assert!(twin_misplaces(holds_the_first_sample, &copy, &expected), "{ISSUE}: the planted player holding the first sample passes");
    assert!(twin_misplaces(pairs_children_by_position, &copy, &expected), "{ISSUE}: the planted player pairing children by position passes");
    let failures: Vec<String> = expected.iter().flat_map(|(t, want)| misplaced(&seeks(&copy, *t), want, *t)).collect();
    assert!(failures.is_empty(), "{ISSUE}: the moving part with the second frame's children reversed:\n{}", failures.join("\n"));
}

#[test]
fn a_second_frame_holding_one_path_twice_is_refused_naming_the_frame_and_the_path() {
    let copy = second_frame_holding_left_twice(&converted().stationary);
    let halfway = at(0.25);
    for twin in [presents_the_first_child_with_each_path as Player, refuses_naming_the_missing_path] {
        assert!(presented_or_misnamed(&twin(&copy, halfway)).is_some(), "{ISSUE}: a planted player that presents the frame or names another path passes");
    }
    if let Some(wrong) = presented_or_misnamed(&seeks(&copy, halfway)) {
        panic!("{ISSUE}: at 0.25 s with /left twice in the second frame, {wrong}");
    }
}
