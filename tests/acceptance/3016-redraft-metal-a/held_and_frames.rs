use std::process::Command;
use std::sync::{Arc, Mutex};

use deep_canvas_scene3d::light::Texels;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate, Labels, Scene};
use deep_gpu::device::{Backend, Device, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const AC3: &str = "#3016.127ccb4d";
const AC5: &str = "#3016.548510a3";
const MIB: u64 = 1 << 20;
const ALLOWED: u64 = 4 * MIB;
const SIZE: [u32; 2] = [256, 192];
const MAP_SIDE: u32 = 2048;
const TRIANGLES: usize = 100_000;
const COPIES_ON_THE_MERGE_BASE: usize = 5;
const BASE_FRAMES: &str = include_str!("base-frames.json");
const FRAMES: [&str; 2] = ["third-first", "third-second"];
const EXTRA_VIEWS: [&str; 5] = [
    "mirror",
    "inset inset_a",
    "inset inset_a mirror",
    "inset inset_b",
    "inset inset_b mirror",
];

static TURN: Mutex<()> = Mutex::new(());

#[derive(Clone, Copy)]
struct Way {
    mirror: bool,
    insets: bool,
    assets: bool,
    shadow: bool,
    size: [u32; 2],
}

const PLAIN: Way = Way {
    mirror: false,
    insets: false,
    assets: true,
    shadow: true,
    size: SIZE,
};
const THIRD: Way = Way {
    mirror: true,
    insets: true,
    ..PLAIN
};
const ASSETS_ALONE: Way = Way {
    shadow: false,
    size: [8, 8],
    ..PLAIN
};

fn without_assets(way: Way) -> Way {
    Way {
        assets: false,
        ..way
    }
}

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap()
}

fn sha(i: usize) -> String {
    format!("{:064x}", 0x3016_a000_0000u64 + i as u64)
}

fn base_color_map(i: usize) -> Arc<Texels> {
    let inks: [[u8; 4]; 4] = [
        [200, 60, 40, 255],
        [40, 160, 70, 255],
        [50, 80, 200, 255],
        [220, 180, 40, 255],
    ];
    let paper = [235u8, 232, 224, 255];
    let mips = MAP_SIDE.ilog2() + 1;
    let mut data = Vec::new();
    for level in 0..mips {
        let side = (MAP_SIDE >> level) as usize;
        let cell = (64usize >> level).max(1);
        let row = |phase: usize| -> Vec<u8> {
            (0..side)
                .flat_map(|x| if (x / cell + phase).is_multiple_of(2) { inks[i] } else { paper })
                .collect()
        };
        let rows = [row(0), row(1)];
        for y in 0..side {
            data.extend_from_slice(&rows[(y / cell) % 2]);
        }
    }
    Arc::new(Texels {
        format: "rgba8unorm-srgb".into(),
        size: [MAP_SIDE; 2],
        mips,
        data: Arc::new(data),
    })
}

fn map_bytes(map: &Texels) -> u64 {
    map.data.len() as u64
}

fn document(way: Way) -> Value {
    let camera = |target: [f64; 3], position: [f64; 3]| {
        json!({"kind": "camera@1", "params": {"projection": "perspective", "target": target, "position": position, "fov": 45, "near": 0.1, "far": 500}})
    };
    let mut floor = json!({"base_color": [0.6, 0.6, 0.58, 1], "metallic": 0, "roughness": 0.7});
    if way.mirror {
        floor["mirror"] = json!({"strength": 0.35, "blur": 0, "plane": "floor"});
    }
    let mut sky = json!({"top": [0.2, 0.4, 0.8, 1], "low": [0.8, 0.8, 0.7, 1]});
    if way.assets {
        sky["environment"] = json!({"from": "studio"});
    }
    let board = |x: f64| {
        json!({"kind": "mark.box@1", "params": {"size": [2.4, 1.8, 0.1]}, "at": {"pos": [x, 1.6, 3]}, "material": "board_mat"})
    };
    let mut items: Vec<(String, Value)> = vec![
        ("cam".into(), camera([0.0, 1.0, 0.0], [0.0, 5.0, 13.0])),
        ("eye_a".into(), camera([-3.0, 0.4, -2.5], [-7.0, 3.0, 1.5])),
        ("eye_b".into(), camera([0.0, 0.5, 21.5], [4.0, 3.5, 27.0])),
        (
            "sun".into(),
            json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": way.shadow}, "at": {"rot": [-45, 30, 0]}}),
        ),
        ("sky".into(), json!({"kind": "sky@1", "params": sky})),
        ("floor_mat".into(), json!({"kind": "material@1", "params": floor})),
        (
            "floor".into(),
            json!({"kind": "plate@1", "params": {"grid": [1, 1], "size": [60, 60]}, "at": {"pos": [0, 0, 0]}, "material": "floor_mat"}),
        ),
        (
            "board_mat".into(),
            json!({"kind": "material@1", "params": {"base_color": [0.3, 0.3, 0.32, 1], "roughness": 0.7}}),
        ),
        ("board_a".into(), board(-3.2)),
        ("board_b".into(), board(3.2)),
        (
            "post".into(),
            json!({"kind": "mark.box@1", "params": {"size": [0.4, 2, 0.4]}, "at": {"pos": [0, 1, 22]}, "material": "board_mat"}),
        ),
    ];
    let grid = if way.assets { [250, 100] } else { [1, 1] };
    for (i, x) in [-4.5, -1.5, 1.5, 4.5].into_iter().enumerate() {
        let mut skin = json!({"base_color": [1, 1, 1, 1], "roughness": 0.5});
        if way.assets {
            skin["maps"] = json!({"base_color": {"sha256": sha(i)}});
        }
        items.push((format!("skin_{i}"), json!({"kind": "material@1", "params": skin})));
        items.push((
            format!("mesh_{i}"),
            json!({"kind": "plate@1", "params": {"grid": grid, "size": [2, 2], "two_sided": true}, "at": {"pos": [x, 1.2, -2.5], "rot": [90, 0, 0]}, "material": format!("skin_{i}")}),
        ));
    }
    if way.insets {
        for (id, face, eye) in [
            ("inset_a", "board_a#front", "eye_a"),
            ("inset_b", "board_b#front", "eye_b"),
        ] {
            items.push((
                id.into(),
                json!({"kind": "inset@1", "params": {"face": face, "size": [2.2, 1.6], "px_per_unit": 64, "view": {"camera": eye}}}),
            ));
        }
    }
    let items: serde_json::Map<String, Value> = (items.into_iter().enumerate())
        .map(|(k, (id, mut item))| {
            item["id"] = json!(id);
            item["name"] = json!(id);
            item["order"] = json!(format!("a{k:03}"));
            item["layer"] = json!("main");
            (id, item)
        })
        .collect();
    json!({
        "format": 1, "profile": "scene", "title": "T", "size": way.size, "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

fn opened(way: Way, maps: &[Arc<Texels>]) -> Scene {
    let mut scene = evaluate(&document(way), 0, &look(), &mut Labels::new())
        .expect("the scene evaluates");
    if way.assets {
        for (i, map) in maps.iter().enumerate() {
            scene.texels.insert(sha(i), map.clone());
        }
    }
    let triangles: Vec<usize> = (scene.layers.iter().flat_map(|l| &l.solids))
        .filter(|s| s.id.starts_with("mesh_"))
        .map(|s| s.mesh.as_ref().map_or(0, |m| m.triangles()))
        .collect();
    let want = if way.assets { TRIANGLES } else { 4 };
    assert_eq!(triangles, [want; 4], "the scene's four meshes");
    assert_eq!(scene.mirror.is_some(), way.mirror, "the scene's mirror");
    assert_eq!(
        scene.views.len(),
        if way.insets { 2 } else { 0 },
        "the scene's view insets"
    );
    assert!(
        scene.views.iter().all(|v| v.keep.is_none()),
        "each view inset keeps every item"
    );
    assert_eq!(scene.cascaded(), way.shadow, "the sun casts through cascades");
    assert_eq!(
        (scene.sky.as_ref()).is_some_and(|s| s.environment.is_some()),
        way.assets,
        "the scene's environment"
    );
    scene
}

fn held_by(device: &Device, scenes: &[&Scene]) -> u64 {
    let size = || {
        deep_gpu::memory::drain(device);
        deep_gpu::memory::allocated(device).expect("Metal reports what it holds")
    };
    let before = size();
    let mut renderers = Vec::new();
    for scene in scenes {
        let mut renderer = Renderer::new(device, Planted::default());
        for _ in 0..2 {
            draw_offscreen(device, &mut renderer, scene, &look(), None).expect("a frame");
        }
        renderers.push(renderer);
    }
    let held = size().saturating_sub(before);
    drop(renderers);
    held
}

fn mib(bytes: u64) -> String {
    format!("{:.1} MiB ({bytes} bytes)", bytes as f64 / MIB as f64)
}

fn third_scene_past_the_plain_one(copies: usize) -> Result<String, String> {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let maps: Vec<Arc<Texels>> = (0..4).map(base_color_map).collect();
    let [plain, third, plain_bare, third_bare, alone] = [
        PLAIN,
        THIRD,
        without_assets(PLAIN),
        without_assets(THIRD),
        ASSETS_ALONE,
    ]
    .map(|way| opened(way, &maps));
    held_by(&device, &[&third, &plain, &third_bare, &plain_bare, &alone]);
    let mut drawn = vec![&third];
    drawn.extend(std::iter::repeat_n(&alone, copies));
    let plain_held = held_by(&device, &[&plain]);
    let third_held = held_by(&device, &drawn);
    let plain_bare_held = held_by(&device, &[&plain_bare]);
    let third_bare_held = held_by(&device, &[&third_bare]);
    let maps_held: u64 = maps.iter().map(|m| map_bytes(m)).sum();
    assert!(
        plain_held >= plain_bare_held + maps_held,
        "{AC3}: the plain scene holds {} with its meshes, maps and environment and {} without them; its four maps alone are {}",
        mib(plain_held),
        mib(plain_bare_held),
        mib(maps_held)
    );
    let views_own = third_bare_held.saturating_sub(plain_bare_held);
    let past = third_held.saturating_sub(plain_held + views_own);
    let reading = format!(
        "{AC3}: plain {}, third {}; without the meshes' triangles, the maps and the environment, plain {} and third {}, so the five extra views' own targets, stored samples, cull and cascades are {}; the third scene holds {} past the plain one and them",
        mib(plain_held),
        mib(third_held),
        mib(plain_bare_held),
        mib(third_bare_held),
        mib(views_own),
        mib(past)
    );
    println!("{reading}");
    if past > ALLOWED {
        return Err(format!(
            "{AC3}: the third scene holds {} on Metal, the plain one {}: {} more than the plain one and its five extra views' own targets, stored samples, cull and cascades ({}), past the 4 MiB allowed",
            mib(third_held),
            mib(plain_held),
            mib(past),
            mib(views_own)
        ));
    }
    Ok(reading)
}

fn machine_model() -> String {
    let out = Command::new("sysctl")
        .args(["-n", "hw.model"])
        .output()
        .expect("sysctl runs");
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn frames_unlike_the_merge_base(planted: Planted) -> Result<String, String> {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let base: Value = serde_json::from_str(BASE_FRAMES).expect("base-frames.json reads");
    let (commit, model) = (base["commit"].as_str().unwrap(), base["model"].as_str().unwrap());
    let here = machine_model();
    if here != model {
        return Err(format!(
            "INCONCLUSIVE: {AC5}: the merge base {commit}'s frames were hashed on a {model}'s Metal device, and this machine is a {here}"
        ));
    }
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let maps: Vec<Arc<Texels>> = (0..4).map(base_color_map).collect();
    let third = opened(THIRD, &maps);
    let mut renderer = Renderer::new(&device, planted);
    let (mut read, mut unlike) = (Vec::new(), Vec::new());
    for name in FRAMES {
        let pixels = draw_offscreen(&device, &mut renderer, &third, &look(), None)
            .unwrap_or_else(|| panic!("INCONCLUSIVE: {AC5}: frame {name} gave no pixels"));
        let views: Vec<String> = (renderer.second_views().into_iter())
            .map(|(view, _, _)| view)
            .collect();
        assert_eq!(views, EXTRA_VIEWS, "{AC5}: the views drawn beside frame {name}'s");
        let hash = hex(&Sha256::digest(&pixels));
        read.push(format!("{name} {hash}"));
        match base["frames"][name].as_str() {
            Some(drawn) if drawn == hash => {}
            Some(drawn) => unlike.push(format!(
                "frame {name} of the third scene ({} × {} px, view insets inset_a from eye_a and inset_b from eye_b) hashes {hash}, where the merge base {commit} drew {drawn} on this {model}",
                SIZE[0], SIZE[1]
            )),
            None => unlike.push(format!(
                "BLOCKED: frame {name}: base-frames.json holds no hash the merge base drew for it; this run's is {hash}"
            )),
        }
    }
    println!("{AC5}: on this {here}: {}", read.join(", "));
    if unlike.is_empty() {
        Ok(read.join(", "))
    } else {
        Err(format!("{AC5}: {}", unlike.join("; ")))
    }
}

#[test]
#[cfg_attr(
    not(target_os = "macos"),
    ignore = "INCONCLUSIVE (platform): needs Metal, whose device reports what it holds"
)]
fn ac3_127ccb4d_the_third_scene_holds_on_metal_at_most_the_plain_one_and_its_extra_views_own_targets_samples_cull_and_cascades(
) {
    if let Err(failure) = third_scene_past_the_plain_one(0) {
        panic!("{failure}");
    }
}

#[test]
#[cfg_attr(
    not(target_os = "macos"),
    ignore = "INCONCLUSIVE (platform): needs Metal, whose device reports what it holds"
)]
fn ac3_127ccb4d_five_more_copies_of_the_meshes_maps_and_cubes_as_the_merge_base_held_fail_naming_the_bytes(
) {
    let failure = third_scene_past_the_plain_one(COPIES_ON_THE_MERGE_BASE)
        .expect_err("five more copies of the meshes, the maps and the cubes fail the check");
    println!("caught: {failure}");
    assert!(
        failure.contains("bytes) more than the plain one"),
        "{AC3}: five more copies fail naming the bytes past the plain scene; it failed: {failure}"
    );
}

#[test]
#[cfg_attr(
    not(target_os = "macos"),
    ignore = "INCONCLUSIVE (platform): needs Metal and the merge base's hashes from the same Mac model"
)]
fn ac5_548510a3_each_frame_of_the_third_scene_with_its_two_view_insets_hashes_as_on_the_merge_base(
) {
    if let Err(failure) = frames_unlike_the_merge_base(Planted::default()) {
        panic!("{failure}");
    }
}

#[test]
#[cfg_attr(
    not(target_os = "macos"),
    ignore = "INCONCLUSIVE (platform): needs Metal and the merge base's hashes from the same Mac model"
)]
fn ac5_548510a3_a_renderer_that_hands_a_view_inset_the_views_cascades_fails_naming_the_frame() {
    let planted = Planted {
        inset_takes_view_cascades: true,
        ..Planted::default()
    };
    let failure = frames_unlike_the_merge_base(planted)
        .expect_err("the renderer that hands a view inset the view's cascades fails the check");
    println!("caught: {failure}");
    assert!(
        FRAMES.iter().any(|name| failure.contains(&format!("frame {name} of the third scene")))
            && !failure.contains("BLOCKED")
            && !failure.contains("INCONCLUSIVE"),
        "{AC5}: the planted renderer fails naming a frame whose hash moved; it failed: {failure}"
    );
}
