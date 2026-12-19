use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate, Labels, Scene};
use deep_gpu::device::{Backend, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Map, Value};

const ID: &str = "#2657.92acfd65";
const SECOND: i64 = 705_600_000;
const PIXELS: [u32; 2] = [160, 120];
const FRAMES: [(&str, i64); 2] = [("t = 0.5 s", SECOND / 2), ("t = 1.5 s", 3 * SECOND / 2)];
const CHANGED: usize = 100;

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).expect("the look reads")
}

fn swaying_tree_document() -> Value {
    let items = [
        ("cam", json!({"kind": "camera@1", "params": {"projection": "perspective", "target": [0, 1.5, 0], "orbit": {"azimuth": 0, "elevation": 10, "distance": 7}, "fov": 45, "near": 0.1, "far": 500}})),
        ("sky", json!({"kind": "sky@1", "params": {"top": [0.15, 0.3, 0.75, 1], "low": [0.45, 0.6, 0.85, 1], "ambient_top": [0.25, 0.25, 0.25], "ambient_low": [0.1, 0.1, 0.1]}})),
        ("sun", json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": false}, "at": {"rot": [-45, 30, 0]}})),
        ("needles", json!({"kind": "material@1", "params": {"base_color": [0.1, 0.5, 0.15, 1], "roughness": 0.8}})),
        ("tree", json!({"kind": "lathe@1", "params": {"outline": [[0.15, 0, false], [0.15, 1, false], [1, 1, false], [0, 3, false]], "segments": 16}, "material": "needles", "modifiers": [{"kind": "mod.sway@1", "params": {"amount": 0.6, "hz": 0.5, "wind": {"direction": 0, "speed": 3, "gust": {"scale": 20, "strength": 0}}, "seed": 7}}], "at": {"pos": [0, 0, 0]}})),
    ];
    let mut map = Map::new();
    for (k, (id, mut item)) in items.into_iter().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{k:03}"));
        item["layer"] = json!("main");
        map.insert(id.into(), item);
    }
    json!({
        "format": 1, "profile": "scene", "title": "T", "size": PIXELS, "camera": "cam",
        "transport": {"span": "60s"}, "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": map, "channels": {},
    })
}

fn scene_at(doc: &Value, t: i64) -> Scene {
    evaluate(doc, t, &look(), &mut Labels::new()).expect("the swaying tree evaluates")
}

fn fnv1a64(bytes: &[u8]) -> String {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in bytes {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{h:016x}")
}

fn base_hashes() -> Value {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/acceptance/2657-redraft-ac6-a/fixtures/tree-hashes.json");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{} reads: {e}", path.display()));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("{} is JSON: {e}", path.display()))
}

fn swaying_frame_problems(planted: Planted) -> Result<Vec<String>, String> {
    let gpu = Gpu::open(Backend::Gpu).map_err(|e| format!("INCONCLUSIVE: {ID}: no GPU to draw on: {e}"))?;
    let device = gpu.device();
    let adapter = device.adapter.as_ref().map_or_else(|| device.name.clone(), |a| a.name.clone());
    let base = base_hashes();
    if base["adapter"].as_str() != Some(adapter.as_str()) {
        return Err(format!("INCONCLUSIVE: {ID}: the merge base's hashes were drawn on {}, this GPU is {adapter}", base["adapter"]));
    }
    let doc = swaying_tree_document();
    let mut renderer = Renderer::new(&device, planted);
    let mut frames = Vec::new();
    for (k, (name, t)) in FRAMES.iter().enumerate() {
        let scene = scene_at(&doc, *t);
        let tree = scene.layers.iter().flat_map(|l| &l.solids).find(|s| s.id == "tree").expect("the scene draws the tree");
        assert!(tree.sway.is_some(), "{ID}: the tree sways on the GPU at {name}");
        let pixels = draw_offscreen(&device, &mut renderer, &scene, &look(), None)
            .ok_or_else(|| format!("INCONCLUSIVE: {ID}: {adapter} gave no pixels for frame {} ({name})", k + 1))?;
        frames.push(pixels);
    }
    let raised = device.take_raised();
    assert!(raised.is_empty(), "{ID}: the device raised: {raised:?}");
    let hashes: Vec<String> = frames.iter().map(|f| fnv1a64(f)).collect();
    let mut problems = Vec::new();
    for (k, h) in hashes.iter().enumerate() {
        let expected = base["hashes"][k].as_str().unwrap_or("missing");
        if h != expected {
            problems.push(format!("frame {} ({}) hashes {h}, the merge base's {expected}", k + 1, FRAMES[k].0));
        }
    }
    let differ = frames[0].chunks(4).zip(frames[1].chunks(4)).filter(|(a, b)| a != b).count();
    if differ < CHANGED {
        problems.push(format!("frame 2 ({}) differs from frame 1 ({}) in {differ} pixels, under {CHANGED}: the tree doesn't visibly move", FRAMES[1].0, FRAMES[0].0));
    }
    if !problems.is_empty() {
        problems.push(format!("this run: {} with frames 2 and 1 differing in {differ} pixels", json!({"adapter": adapter, "hashes": hashes})));
    }
    Ok(problems)
}

#[test]
fn ac6_on_metal_two_frames_of_a_swaying_tree_at_times_where_it_moves_differ_by_pixel_and_equal_the_merge_base_by_hash() {
    let problems = swaying_frame_problems(Planted::default()).unwrap_or_else(|e| panic!("{e}"));
    eprintln!("{ID}: the swaying tree's frames on Metal: {problems:?}");
    assert!(problems.is_empty(), "{ID}: the swaying tree on Metal:\n{}", problems.join("\n"));
}

#[test]
fn ac6_on_metal_a_renderer_that_never_runs_the_sway_pass_after_the_first_frame_fails_naming_frame_2() {
    let problems = swaying_frame_problems(Planted { sway_first_frame_only: true, ..Planted::default() }).unwrap_or_else(|e| panic!("{e}"));
    eprintln!("{ID}: the renderer that runs the sway pass on its first frame only fails with: {problems:?}");
    assert!(
        problems.iter().any(|p| p.starts_with("frame 2 (t = 1.5 s) hashes")),
        "{ID}: a renderer that never runs the sway pass after the first frame fails, naming frame 2; its problems: {problems:?}"
    );
}
