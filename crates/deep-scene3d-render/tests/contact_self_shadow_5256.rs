use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Labels;
use deep_gpu::device::{Backend, Device, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Value};

fn one_layer_doc(items: &[(&str, Value)]) -> Value {
    let mut map = serde_json::Map::new();
    for (k, (id, item)) in items.iter().enumerate() {
        let mut item = item.clone();
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{k:03}"));
        item["layer"] = json!("main");
        map.insert((*id).into(), item);
    }
    json!({
        "format": 1, "profile": "scene", "title": "T", "size": [128, 96], "camera": "cam",
        "transport": {"span": "60s"}, "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": map, "channels": {},
    })
}

fn contact_frame(device: &Device, cube: bool, contact: bool) -> Vec<u8> {
    let (camera, sun, size) = if cube {
        (
            json!({"projection": "perspective", "target": [0, 0, 0], "orbit": {"azimuth": 90, "elevation": 25, "distance": 0.3}, "fov": 50, "near": 0.01, "far": 200}),
            [-30, 0, 0],
            [256, 192],
        )
    } else {
        (
            json!({"projection": "perspective", "position": [-2, 2.2, -2.5], "target": [-2, 0, 2.6], "fov": 60, "near": 0.1, "far": 200}),
            [-45, 20, 0],
            [480, 320],
        )
    };
    let grey = json!({"kind": "material@1", "params": {"base_color": [0.6, 0.6, 0.6, 1], "roughness": 0.8}});
    let mut items = vec![
        ("cam", json!({"kind": "camera@1", "params": camera})),
        (
            "sun",
            json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": true, "cascades": 1, "shadow_far": 40}, "at": {"rot": sun}}),
        ),
        ("grey", grey),
        (
            "floor",
            json!({"kind": "mark.box@1", "params": {"size": [20, 0.1, 20]}, "at": {"pos": [0, -0.05, 0]}, "material": "grey"}),
        ),
    ];
    if cube {
        items.push((
            "cube",
            json!({"kind": "mark.box@1", "params": {"size": [0.02, 0.02, 0.02]}, "at": {"pos": [0, 0.01, 0]}, "material": "grey"}),
        ));
    }
    let mut doc = one_layer_doc(&items);
    if contact {
        doc["light_policy"] = json!({"contact": {"length": 0.3, "samples": 16}});
    }
    let look =
        Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}, "ao": "none"}))
            .unwrap();
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
    frames
        .at(0, size, &Default::default(), &mut labels)
        .unwrap();
    draw_offscreen(
        device,
        &mut Renderer::new(device, Planted::default()),
        frames.scene(),
        &look,
        None,
    )
    .expect("the GPU reads the frame back")
}

fn darkest_drop(lit: &[u8], shaded: &[u8]) -> i32 {
    lit.iter()
        .zip(shaded)
        .map(|(&a, &b)| i32::from(a) - i32::from(b))
        .max()
        .unwrap_or(0)
}

#[test]
fn a_contact_shadow_leaves_a_sunlit_floor_with_no_caster_as_it_was_and_still_darkens_a_cubes_base()
{
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let (bare_on, bare_off) = (
        contact_frame(&device, false, true),
        contact_frame(&device, false, false),
    );
    let self_shadow = darkest_drop(&bare_off, &bare_on);
    assert!(
        self_shadow <= 1,
        "the open floor under #446's window view, with no caster, darkens by {self_shadow} codes with a contact shadow on"
    );
    let (cube_on, cube_off) = (
        contact_frame(&device, true, true),
        contact_frame(&device, true, false),
    );
    let grounded = darkest_drop(&cube_off, &cube_on);
    assert!(
        grounded >= 20,
        "the contact shadow darkens the floor at the cube's base by only {grounded} codes"
    );
    let raised = device.take_raised();
    assert!(raised.is_empty(), "the device raised: {raised:?}");
}
