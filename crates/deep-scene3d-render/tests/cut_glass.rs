use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_gpu::device::{Backend, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Value};

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"cap": "#101010", "ground": "#d0d0d0"}})).unwrap()
}

fn scene(cut: Option<&str>) -> Scene {
    let mut items = vec![
        (
            "cam",
            json!({"kind": "camera@1", "params": {"projection": "perspective",
                "position": [0, 1.2, 6], "target": [0, 1, 0], "fov": 40, "near": 0.1, "far": 100}}),
        ),
        (
            "sun",
            json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": false},
                "at": {"rot": [-35, 25, 0]}}),
        ),
        (
            "glass",
            json!({"kind": "material@1", "params": {"base_color": [0.8, 0.9, 1.0], "roughness": 0.1,
                "alpha": 0.3, "alpha_mode": "blend"}}),
        ),
        (
            "stone",
            json!({"kind": "material@1", "params": {"base_color": [0.5, 0.5, 0.5], "roughness": 1}}),
        ),
        (
            "floor",
            json!({"kind": "mark.box@1", "params": {"size": [8, 0.2, 8]}, "material": "stone",
                "at": {"pos": [0, -0.1, 0]}}),
        ),
        (
            "jar",
            json!({"kind": "mark.box@1", "params": {"size": [1.4, 1.4, 1.4]}, "material": "glass",
                "at": {"pos": [0, 1, 0]}}),
        ),
    ];
    if let Some(cap) = cut {
        items.push((
            "cut",
            json!({"kind": "cutaway@1", "params": {"applies_to": "all", "mode": "intersect",
                "planes": [{"normal": [1, 0, 0], "offset": 6}], "cap": cap}}),
        ));
    }
    let items: serde_json::Map<String, Value> = (items.into_iter().enumerate())
        .map(|(k, (id, mut item))| {
            item["id"] = json!(id);
            item["name"] = json!(id);
            item["order"] = json!(format!("a{k:03}"));
            item["layer"] = json!("main");
            (id.to_string(), item)
        })
        .collect();
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "size": [160, 120], "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": items,
    });
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look(), &mut labels).unwrap();
    frames
        .at(0, [160, 120], &Default::default(), &mut labels)
        .unwrap();
    frames.scene().clone()
}

fn far_apart(a: &[u8], b: &[u8]) -> usize {
    (a.chunks(4).zip(b.chunks(4)))
        .filter(|(x, y)| x.iter().zip(y.iter()).any(|(p, q)| p.abs_diff(*q) > 2))
        .count()
}

#[test]
fn glass_a_capped_cutaway_reaches_but_does_not_cut_draws_as_it_does_uncut() {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let draw = |scene: &Scene| {
        let mut renderer = Renderer::new(&device, Planted::default());
        draw_offscreen(&device, &mut renderer, scene, &look(), None).expect("a frame")
    };
    let uncut = draw(&scene(None));
    let open = draw(&scene(Some("none")));
    let capped = draw(&scene(Some("cap")));
    assert_eq!(
        far_apart(&uncut, &open),
        0,
        "an uncapped cutaway missing the glass changes it"
    );
    assert_eq!(
        far_apart(&uncut, &capped),
        0,
        "pixels a capped cutaway that misses the glass changed"
    );
}
