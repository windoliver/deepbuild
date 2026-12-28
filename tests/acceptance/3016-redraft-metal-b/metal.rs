use std::sync::{Arc, Mutex, MutexGuard};

use deep_canvas_scene3d::light::Texels;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate, Labels, Scene};
use deep_gpu::device::{Backend, Device, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Map, Value};

const HELD: &str = "#3016.127ccb4d";
const HASHED: &str = "#3016.548510a3";
const MIB: u64 = 1 << 20;
const SECOND: i64 = 705_600_000;
const MAP_PX: u32 = 2048;
const TRIANGLES: usize = 100_000;
const GRIDS: [[u32; 2]; 4] = [[250, 200], [200, 250], [400, 125], [125, 400]];
const HEAVY_SIZE: [u32; 2] = [256, 192];
const INSET_SIZE: [u32; 2] = [320, 240];
const FRAMES: [(&str, i64); 3] = [("t = 0 s", 0), ("t = 1 s", SECOND), ("t = 2 s", 2 * SECOND)];

static TURN: Mutex<()> = Mutex::new(());

#[derive(Clone, Copy, PartialEq)]
enum Weight {
    Heavy,
    Light,
}

#[derive(Clone, Copy, PartialEq)]
enum Opened {
    Plain,
    MirrorAndTwoInsets,
}

fn take_turn() -> MutexGuard<'static, ()> {
    TURN.lock().unwrap_or_else(|e| e.into_inner())
}

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).expect("the look reads")
}

fn document(size: [u32; 2], items: Vec<(String, Value)>, channels: Value) -> Value {
    let items: Map<String, Value> = items
        .into_iter()
        .enumerate()
        .map(|(k, (id, mut item))| {
            item["id"] = json!(id);
            item["name"] = json!(id);
            item["order"] = json!(format!("a{k:03}"));
            item["layer"] = json!("main");
            (id, item)
        })
        .collect();
    json!({
        "format": 1, "profile": "scene", "title": "T", "size": size, "camera": "cam",
        "transport": {"span": "60s"},
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": items, "channels": channels,
    })
}

fn camera(position: [f64; 3], target: [f64; 3]) -> Value {
    json!({"kind": "camera@1", "params": {"projection": "perspective", "position": position, "target": target, "fov": 45, "near": 0.1, "far": 500}})
}

fn sun() -> Value {
    json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": true}, "at": {"rot": [-50, 30, 0]}})
}

fn material(params: Value) -> Value {
    json!({"kind": "material@1", "params": params})
}

fn display(pos: [f64; 3], rot: [f64; 3]) -> Value {
    json!({"kind": "display@1", "params": {"size": [0.8, 0.5], "bezel": 0.02}, "at": {"pos": pos, "rot": rot}, "material": "bezel_mat"})
}

fn view_inset(face: &str, ppu: f64, camera: &str) -> Value {
    json!({"kind": "inset@1", "params": {"face": face, "size": [0.76, 0.46], "px_per_unit": ppu, "view": {"camera": camera}}})
}

fn map_sha(weight: Weight, k: usize) -> String {
    let base: u64 = if weight == Weight::Heavy { 0x3016_b000_0000 } else { 0x3016_b100_0000 };
    format!("{:064x}", base + k as u64)
}

fn four_mesh_scene(weight: Weight, opened: Opened) -> Value {
    let mut floor = json!({"base_color": [0.05, 0.05, 0.06, 1], "roughness": 0.2});
    if opened == Opened::MirrorAndTwoInsets {
        floor["mirror"] = json!({"strength": 1, "blur": 0, "plane": "floor"});
    }
    let cube = if weight == Weight::Heavy { 256 } else { 8 };
    let mut items: Vec<(String, Value)> = vec![
        ("cam".into(), camera([0.0, 4.0, 14.0], [0.0, 1.0, 0.0])),
        ("east".into(), camera([12.0, 5.0, 6.0], [0.0, 1.0, 0.0])),
        ("west".into(), camera([-12.0, 5.0, 6.0], [0.0, 1.0, 0.0])),
        ("sky".into(), json!({"kind": "sky@1", "params": {"top": [0.15, 0.3, 0.75, 1], "low": [0.45, 0.6, 0.85, 1], "environment": {"from": "studio", "size": cube}}})),
        ("sun".into(), sun()),
        ("floor_mat".into(), material(floor)),
        ("bezel_mat".into(), material(json!({"base_color": [0.3, 0.3, 0.32, 1], "roughness": 0.5}))),
        ("floor".into(), json!({"kind": "plate@1", "params": {"grid": [1, 1], "size": [40, 40]}, "at": {"pos": [0, 0, 0]}, "material": "floor_mat"})),
        ("east_screen".into(), display([2.5, 0.6, 4.0], [0.0, 0.0, 0.0])),
        ("west_screen".into(), display([-2.5, 0.6, 4.0], [0.0, 0.0, 0.0])),
    ];
    for (k, grid) in GRIDS.iter().enumerate() {
        let grid = if weight == Weight::Heavy { *grid } else { [1, 1] };
        items.push((
            format!("mesh_{k}_mat"),
            material(json!({"base_color": [1, 1, 1, 1], "roughness": 0.6, "double_sided": true, "maps": {"base_color": {"sha256": map_sha(weight, k)}}})),
        ));
        items.push((
            format!("mesh_{k}"),
            json!({"kind": "plate@1", "params": {"grid": grid, "size": [2, 2]}, "at": {"pos": [-4.5 + 3.0 * k as f64, 1.2, 0], "rot": [90, 0, 0]}, "material": format!("mesh_{k}_mat")}),
        ));
    }
    if opened == Opened::MirrorAndTwoInsets {
        items.push(("east_inset".into(), view_inset("east_screen#screen", 200.0, "east")));
        items.push(("west_inset".into(), view_inset("west_screen#screen", 200.0, "west")));
    }
    document(HEAVY_SIZE, items, json!({}))
}

fn map_texels(weight: Weight) -> Texels {
    match weight {
        Weight::Heavy => {
            let bytes: usize = (0..12).map(|m| ((MAP_PX >> m) as usize).pow(2) * 4).sum();
            let data = (0..bytes).map(|i| (i % 251) as u8).collect();
            Texels { format: "rgba8unorm-srgb".into(), size: [MAP_PX, MAP_PX], mips: 12, data: Arc::new(data) }
        }
        Weight::Light => Texels { format: "rgba8unorm-srgb".into(), size: [4, 4], mips: 1, data: Arc::new([200, 120, 60, 255].repeat(16)) },
    }
}

fn ready(weight: Weight, opened: Opened, texels: &Arc<Texels>) -> Scene {
    let mut scene = evaluate(&four_mesh_scene(weight, opened), 0, &look(), &mut Labels::new()).expect("the scene evaluates");
    for k in 0..GRIDS.len() {
        scene.texels.insert(map_sha(weight, k), texels.clone());
    }
    scene
}

fn unlike_the_criterion(weight: Weight, opened: Opened, scene: &Scene) -> Vec<String> {
    let mut problems = Vec::new();
    let solids: Vec<_> = scene.layers.iter().flat_map(|l| &l.solids).collect();
    for k in 0..GRIDS.len() {
        let id = format!("mesh_{k}");
        match solids.iter().find(|s| s.id == id) {
            Some(s) => {
                let triangles = s.mesh.as_ref().map_or(0, |m| m.indices.len() / 3);
                if weight == Weight::Heavy && triangles != TRIANGLES {
                    problems.push(format!("{id} has {triangles} triangles, not {TRIANGLES}"));
                }
                if s.maps.is_none() {
                    problems.push(format!("{id} samples no base color map"));
                }
            }
            None => problems.push(format!("the scene draws no {id}")),
        }
    }
    if !scene.cascaded() {
        problems.push("the sun casts through no cascades".into());
    }
    if scene.sky.as_ref().and_then(|s| s.environment.as_ref()).is_none() {
        problems.push("the scene has no environment".into());
    }
    let (mirrors, insets) = (scene.mirror.is_some(), scene.views.len());
    let wanted = if opened == Opened::Plain { (false, 0) } else { (true, 2) };
    if (mirrors, insets) != wanted {
        problems.push(format!("the scene has a mirror {mirrors} and {insets} view insets, not {wanted:?}"));
    }
    if scene.views.iter().any(|v| v.keep.is_some() || v.eye.is_some()) {
        problems.push("a view inset doesn't keep every item from a camera of its own".into());
    }
    problems
}

fn held(device: &Device, scene: &Scene) -> u64 {
    let size = || {
        deep_gpu::memory::drain(device);
        deep_gpu::memory::allocated(device).expect("Metal reports what it holds")
    };
    let before = size();
    let mut renderer = Renderer::new(device, Planted::default());
    for _ in 0..2 {
        draw_offscreen(device, &mut renderer, scene, &look(), None).expect("a frame");
    }
    size().saturating_sub(before)
}

fn mib(bytes: u64) -> f64 {
    bytes as f64 / MIB as f64
}

#[test]
#[cfg_attr(not(target_os = "macos"), ignore = "INCONCLUSIVE (platform): needs Metal, whose device reports what it holds")]
fn c3_on_metal_a_mirror_and_two_view_insets_hold_only_their_own_targets_samples_cull_and_cascades_beside_the_plain_scene() {
    let _turn = take_turn();
    let gpu = Gpu::open(Backend::Gpu).unwrap_or_else(|e| panic!("INCONCLUSIVE: {HELD}: no GPU to draw on: {e}"));
    let device = gpu.device();
    let mut problems = Vec::new();
    let mut scenes = Vec::new();
    for weight in [Weight::Heavy, Weight::Light] {
        let texels = Arc::new(map_texels(weight));
        for opened in [Opened::Plain, Opened::MirrorAndTwoInsets] {
            let scene = ready(weight, opened, &texels);
            problems.extend(unlike_the_criterion(weight, opened, &scene));
            scenes.push(scene);
        }
    }
    assert!(problems.is_empty(), "{HELD}: the scenes aren't the criterion's:\n{}", problems.join("\n"));
    let mut warm = Renderer::new(&device, Planted::default());
    for scene in &scenes {
        draw_offscreen(&device, &mut warm, scene, &look(), None).expect("a frame");
    }
    drop(warm);
    let [plain, third, light_plain, light_third] = [0, 1, 2, 3].map(|k| held(&device, &scenes[k]));
    let own = light_third.saturating_sub(light_plain);
    eprintln!(
        "{HELD}: plain {plain} B, third {third} B; light twin plain {light_plain} B, third {light_third} B; the five extra views' own {own} B"
    );
    assert!(
        third <= plain + own + 4 * MIB,
        "{HELD}: the scene with a mirror and two view insets holds {:.1} MiB, {:.1} MiB more than the plain one's {:.1} MiB, where the extra views' own targets, stored samples, cull and cascades take {:.1} MiB (the light twin's {:.1} MiB less its plain {:.1} MiB): {:.1} MiB past them and the 4 MiB allowed",
        mib(third),
        mib(third.saturating_sub(plain)),
        mib(plain),
        mib(own),
        mib(light_third),
        mib(light_plain),
        mib(third.saturating_sub(plain + own))
    );
    let raised = device.take_raised();
    assert!(raised.is_empty(), "{HELD}: the device raised: {raised:?}");
}

fn yard_scene() -> Value {
    let items: Vec<(String, Value)> = vec![
        ("cam".into(), camera([0.0, 1.0, 1.5], [0.0, 1.0, 0.0])),
        ("yard".into(), camera([6.0, 5.0, 48.0], [0.0, 0.5, 40.0])),
        ("sky".into(), json!({"kind": "sky@1", "params": {"top": [0.15, 0.3, 0.75, 1], "low": [0.45, 0.6, 0.85, 1], "ambient_top": [0.25, 0.25, 0.25], "ambient_low": [0.1, 0.1, 0.1]}})),
        ("sun".into(), sun()),
        ("bezel_mat".into(), material(json!({"base_color": [0.3, 0.3, 0.32, 1], "roughness": 0.5}))),
        ("ground_mat".into(), material(json!({"base_color": [0.8, 0.8, 0.75, 1], "roughness": 0.9}))),
        ("post_mat".into(), material(json!({"base_color": [0.7, 0.2, 0.1, 1], "roughness": 0.6}))),
        ("screen".into(), display([0.0, 1.0, 0.0], [0.0, 0.0, 0.0])),
        ("yard_ground".into(), json!({"kind": "plate@1", "params": {"grid": [1, 1], "size": [20, 20]}, "at": {"pos": [0, 0, 40]}, "material": "ground_mat"})),
        ("post".into(), json!({"kind": "mark.box@1", "params": {"size": [1, 2, 1]}, "at": {"pos": [-3, 1, 40]}, "material": "post_mat"})),
        ("screen_inset".into(), view_inset("screen#screen", 400.0, "yard")),
    ];
    let slide = json!({"slide": {"target": "items/post/at/pos/0", "type": "f32", "keys": {"k0": {"t": "0s", "value": -3, "interp": "linear"}, "k1": {"t": "2s", "value": 3, "interp": "linear"}}}});
    document(INSET_SIZE, items, slide)
}

fn fnv(bytes: &[u8]) -> String {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in bytes {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{h:016x}")
}

fn base_hashes() -> Value {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/acceptance/3016-redraft-metal-b/fixtures/inset-hashes.json");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{} reads: {e}", path.display()));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("{} is JSON: {e}", path.display()))
}

fn frames_unlike_the_base(planted: Planted) -> Result<Vec<String>, String> {
    let gpu = Gpu::open(Backend::Gpu).map_err(|e| format!("INCONCLUSIVE: {HASHED}: no GPU to draw on: {e}"))?;
    let device = gpu.device();
    let adapter = device.adapter.as_ref().map_or_else(|| device.name.clone(), |a| a.name.clone());
    let base = base_hashes();
    if base["adapter"].as_str() != Some(adapter.as_str()) {
        return Err(format!("INCONCLUSIVE: {HASHED}: the merge base's hashes were drawn on {}, this GPU is {adapter}", base["adapter"]));
    }
    let doc = yard_scene();
    let mut renderer = Renderer::new(&device, planted);
    let mut hashes = Vec::new();
    for (name, t) in FRAMES {
        let scene = evaluate(&doc, t, &look(), &mut Labels::new()).expect("the scene evaluates");
        if scene.views.len() != 1 || !scene.cascaded() {
            return Err(format!("{HASHED}: at {name} the scene has {} view insets and cascades {}, not one inset under a cascaded sun", scene.views.len(), scene.cascaded()));
        }
        let pixels = draw_offscreen(&device, &mut renderer, &scene, &look(), None)
            .ok_or_else(|| format!("INCONCLUSIVE: {HASHED}: {adapter} gave no pixels at {name}"))?;
        hashes.push(fnv(&pixels));
    }
    let raised = device.take_raised();
    let mut problems: Vec<String> = raised.iter().map(|r| format!("the device raised {r:?}")).collect();
    for (k, ((name, _), hash)) in FRAMES.iter().zip(&hashes).enumerate() {
        let held = base["hashes"][k].as_str().unwrap_or("missing");
        if hash != held {
            problems.push(format!("frame {} ({name}) hashes {hash}, the merge base's {held}", k + 1));
        }
    }
    if !problems.is_empty() {
        problems.push(format!("this run's hashes: {}", json!({"adapter": adapter, "hashes": hashes})));
    }
    Ok(problems)
}

#[test]
#[cfg_attr(not(target_os = "macos"), ignore = "INCONCLUSIVE (platform): the merge base's hashes are Metal's")]
fn c5_on_metal_every_frame_with_a_view_inset_under_a_cascaded_sun_hashes_as_on_the_merge_base() {
    let _turn = take_turn();
    let problems = frames_unlike_the_base(Planted::default()).unwrap_or_else(|e| panic!("{e}"));
    assert!(problems.is_empty(), "{HASHED}: the view inset's frames on Metal:\n{}", problems.join("\n"));
}

#[test]
#[cfg_attr(not(target_os = "macos"), ignore = "INCONCLUSIVE (platform): the merge base's hashes are Metal's")]
fn c5_on_metal_a_renderer_that_hands_a_view_inset_the_views_cascades_fails_naming_the_frame() {
    let _turn = take_turn();
    let planted = Planted { inset_takes_view_cascades: true, ..Planted::default() };
    let problems = frames_unlike_the_base(planted).unwrap_or_else(|e| panic!("{e}"));
    eprintln!("{HASHED}: the renderer that hands the view inset the view's cascades fails with: {problems:?}");
    assert!(
        problems.iter().any(|p| p.starts_with("frame ")),
        "{HASHED}: a renderer that hands a view inset the view's cascades fails, naming the frame; its problems: {problems:?}"
    );
}
