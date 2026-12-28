use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate, Labels, Scene};
use deep_gpu::device::{Backend, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Map, Value};

const CRITERION: &str = "#2657.92acfd65";
const SECOND: i64 = 705_600_000;
const SIZE: [u32; 2] = [160, 120];
const FRAMES: [(&str, i64); 2] = [("t = 0", 0), ("t = 1.25 s", 5 * SECOND / 4)];
const FEWEST_CHANGED_PIXELS: usize = 200;
const BASE_HASHES: &str = include_str!("base-hashes.json");

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).expect("the look reads")
}

fn swaying_tree_doc() -> Value {
    let items = [
        ("cam", json!({"kind": "camera@1", "params": {"projection": "perspective", "position": [0, 1.5, 7], "target": [0, 1.5, 0], "fov": 45, "near": 0.1, "far": 200}})),
        ("sun", json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": false}, "at": {"rot": [-45, 30, 0]}})),
        ("needles", json!({"kind": "material@1", "params": {"base_color": [0.1, 0.5, 0.2, 1], "roughness": 0.8}})),
        ("tree", json!({"kind": "lathe@1", "params": {"outline": [[0.15, 0, false], [0.15, 1, false], [1, 1, false], [0, 3, false]], "segments": 8}, "material": "needles", "modifiers": [{"kind": "mod.sway@1", "params": {"amount": 0.5, "hz": 0.4, "wind": {"direction": 0, "speed": 5, "gust": {"scale": 20, "strength": 0}}, "seed": 7}}], "at": {"pos": [0, 0, 0]}})),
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
        "format": 1, "profile": "scene", "title": "T", "size": SIZE, "camera": "cam",
        "transport": {"span": "60s"}, "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": map, "channels": {},
    })
}

fn scene_at(doc: &Value, t: i64) -> Scene {
    evaluate(doc, t, &look(), &mut Labels::new()).expect("the swaying tree's scene evaluates")
}

fn fnv1a_64(bytes: &[u8]) -> String {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in bytes {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{h:016x}")
}

fn changed_pixels(a: &[u8], b: &[u8]) -> usize {
    a.chunks(4).zip(b.chunks(4)).filter(|(x, y)| x != y).count()
}

fn problems_of_two_swaying_frames(planted: Planted) -> Result<Vec<String>, String> {
    let gpu = Gpu::open(Backend::Gpu).map_err(|e| format!("INCONCLUSIVE: {CRITERION}: no GPU to draw on: {e}"))?;
    let device = gpu.device();
    let adapter = device.adapter.as_ref().map_or_else(|| device.name.clone(), |a| a.name.clone());
    let base: Value = serde_json::from_str(BASE_HASHES).expect("base-hashes.json reads");
    if base["adapter"].as_str() != Some(adapter.as_str()) {
        return Err(format!(
            "INCONCLUSIVE: {CRITERION}: the merge base's hashes were drawn on {}, this GPU is {adapter}",
            base["adapter"]
        ));
    }
    let (doc, look) = (swaying_tree_doc(), look());
    let mut renderer = Renderer::new(&device, planted);
    let mut frames = Vec::new();
    for (k, (name, t)) in FRAMES.iter().enumerate() {
        let pixels = draw_offscreen(&device, &mut renderer, &scene_at(&doc, *t), &look, None)
            .ok_or_else(|| format!("INCONCLUSIVE: {CRITERION}: {adapter} gave no pixels for frame {} ({name})", k + 1))?;
        frames.push(pixels);
    }
    let mut problems = Vec::new();
    let raised = device.take_raised();
    if !raised.is_empty() {
        problems.push(format!("the device raised: {raised:?}"));
    }
    let hashes: Vec<String> = frames.iter().map(|f| fnv1a_64(f)).collect();
    for (k, hash) in hashes.iter().enumerate() {
        let expected = base["hashes"][k].as_str().unwrap_or("missing");
        if hash != expected {
            problems.push(format!("frame {} ({}) hashes {hash}, the merge base's {expected}", k + 1, FRAMES[k].0));
        }
    }
    let changed = changed_pixels(&frames[0], &frames[1]);
    if changed < FEWEST_CHANGED_PIXELS {
        problems.push(format!(
            "frame 2 ({}) differs from frame 1 ({}) in {changed} pixels, under {FEWEST_CHANGED_PIXELS}: the tree doesn't visibly move",
            FRAMES[1].0, FRAMES[0].0
        ));
    }
    eprintln!("{CRITERION}: this run: {}; frames 1 and 2 differ in {changed} pixels", json!({"adapter": adapter, "hashes": hashes}));
    Ok(problems)
}

#[test]
fn ac6_on_metal_two_frames_where_a_swaying_tree_visibly_moves_differ_by_pixel_and_equal_the_merge_base_by_hash() {
    let problems = problems_of_two_swaying_frames(Planted::default()).unwrap_or_else(|e| panic!("{e}"));
    assert!(problems.is_empty(), "{CRITERION}: the swaying tree's two frames on Metal:\n{}", problems.join("\n"));
}

#[test]
fn ac6_on_metal_a_renderer_that_never_runs_the_sway_pass_after_the_first_frame_fails_naming_frame_2() {
    let planted = Planted { sway_first_frame_only: true, ..Planted::default() };
    let problems = problems_of_two_swaying_frames(planted).unwrap_or_else(|e| panic!("{e}"));
    eprintln!("{CRITERION}: the renderer that runs the sway pass on the first frame only fails with: {problems:?}");
    assert!(
        problems.iter().any(|p| p.starts_with("frame 2 (t = 1.25 s)")),
        "{CRITERION}: a renderer that never runs the sway pass after the first frame fails, naming frame 2; its problems: {problems:?}"
    );
}
