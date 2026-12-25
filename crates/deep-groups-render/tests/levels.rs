use std::collections::BTreeMap;
use std::sync::Mutex;

use deep_canvas_marks::drawn::read_look;
use deep_canvas_marks::scene::{Palette, Type};
use deep_gpu::device::{Backend, Device, Gpu};
use deep_groups_render::frame2::{page_of, Frames2};
use serde_json::{json, Map, Value};

static TURN: Mutex<()> = Mutex::new(());
const SIZE: [u32; 2] = [640, 360];
const FILLS: [Option<&str>; 5] = [
    Some("inked"),
    None,
    Some("dotted"),
    Some("washed"),
    Some("hatched"),
];
const ROLES: [&str; 3] = ["ink", "vermilion", "moss"];

struct Leaf {
    bounds: [u32; 4],
    fill: Option<&'static str>,
    role: &'static str,
    masked: bool,
}

fn look() -> Value {
    json!({"id": "leaves", "format": 1, "basis": "drawing", "fills": {
        "inked": {"kind": "ink", "coverage": 0.92, "starve": {"scale": 60, "amount": 0.35},
            "pinholes": 0.04, "streaks": {"angle": 20, "density": 0.3}, "spread": 6,
            "edge": "ragged", "seed": "item"},
        "dotted": {"kind": "spatter", "dot": [1, 3], "density": 0.4},
        "washed": {"kind": "wash", "pool": 0.5, "bleed": 4},
        "hatched": {"kind": "hatch", "angle": 45, "gap": 6, "width": 2},
    }})
}

fn document(leaves: &[Leaf], layer_of: impl Fn(usize) -> String) -> Map<String, Value> {
    let mut layers = Map::new();
    let mut items = Map::new();
    for (i, leaf) in leaves.iter().enumerate() {
        let (id, order) = (format!("leaf{i:03}"), format!("a{i:03}"));
        let mut fill = json!({"role": leaf.role});
        if let Some(name) = leaf.fill {
            fill["fill"] = json!(name);
        }
        let layer = layer_of(i);
        let mut item = json!({"id": id, "kind": "rect@1", "layer": layer, "order": order,
            "params": {"box": leaf.bounds, "paint": {"fill": fill}}});
        if leaf.masked {
            let (mask, [x, y, w, h]) = (format!("mask{i:03}"), leaf.bounds);
            item["parent"] = json!(mask);
            items.insert(
                mask.clone(),
                json!({"id": mask, "kind": "mask@1", "layer": layer, "order": order,
                    "params": {"box": [x + 4, y + 4, w - 8, h - 8], "feather": 6}}),
            );
        }
        items.insert(id, item);
        layers.entry(layer).or_insert(json!({"order": order}));
    }
    let doc = json!({"size": SIZE, "layers": layers, "items": items});
    doc.as_object().cloned().expect("an object")
}

fn draw(frames: &mut Frames2, device: &Device, doc: &Map<String, Value>) -> Vec<u8> {
    draw_at(frames, device, doc, SIZE)
}

fn draw_at(
    frames: &mut Frames2,
    device: &Device,
    doc: &Map<String, Value>,
    size: [u32; 2],
) -> Vec<u8> {
    let palette: Palette = [
        ("ground", [244, 236, 216]),
        ("ink", [27, 29, 34]),
        ("vermilion", [217, 72, 43]),
        ("moss", [88, 120, 64]),
    ]
    .map(|(role, color)| (role.to_string(), color))
    .into();
    let look = read_look(&look(), SIZE.map(f64::from))
        .expect("the look reads")
        .expect("a drawing look");
    let roles: BTreeMap<String, [f64; 3]> = palette
        .iter()
        .map(|(role, color)| (role.clone(), color.map(|v| f64::from(v) / 255.0)))
        .collect();
    let page = page_of(&look, doc, &roles, &Map::new()).expect("the look's page");
    let ty = Type {
        drawn: Some(look),
        ..Type::default()
    };
    let items = doc["items"].as_object().cloned().expect("items");
    let drawn = frames.rgba(device, doc, items, (&palette, &ty), Some(&page), 0, size);
    drawn.expect("the frame draws")
}

fn scattered(count: u32) -> Vec<Leaf> {
    let mut seed = 7u32;
    let mut next = |below: u32| {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (seed >> 16) % below
    };
    (0..count as usize)
        .map(|i| Leaf {
            bounds: [next(SIZE[0]), next(SIZE[1]), 20 + next(160), 20 + next(120)],
            fill: FILLS[next(5) as usize],
            role: ROLES[i % ROLES.len()],
            masked: i % 4 == 3,
        })
        .collect()
}

fn apart(count: u32, masked: bool) -> Vec<Leaf> {
    (0..count)
        .map(|i| Leaf {
            bounds: [16 + (i % 10) * 62, 16 + (i / 10) * 86, 30, 40],
            fill: Some("inked"),
            role: "ink",
            masked,
        })
        .collect()
}

#[test]
fn leaves_drawn_together_read_as_each_drawn_over_the_last() {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let mut frames = Frames2::new(&device);
    for count in [2, 12, 40] {
        let leaves = scattered(count);
        let together = draw(&mut frames, &device, &document(&leaves, |_| "main".into()));
        let one_by_one = document(&leaves, |i| format!("layer{i:03}"));
        let one_by_one = draw(&mut frames, &device, &one_by_one);
        let differ = (together.iter().zip(&one_by_one))
            .filter(|(a, b)| a != b)
            .count();
        assert_eq!(differ, 0, "{count} leaves: bytes that differ");
        assert!(together
            .as_chunks::<4>()
            .0
            .iter()
            .any(|p| *p != together[..4]));
    }
}

#[test]
fn leaves_apart_from_each_other_cost_no_more_submissions_than_a_few() {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let mut frames = Frames2::new(&device);
    let mut submissions = |count: u32| {
        let doc = document(&apart(count, false), |_| "main".into());
        draw(&mut frames, &device, &doc);
        let before = device.device.counts().read();
        draw(&mut frames, &device, &doc);
        device.device.counts().read().since(before).command_buffers
    };
    assert_eq!(submissions(40), submissions(4));
}

#[test]
fn leaves_each_under_a_soft_mask_hold_no_more_textures_than_a_few() {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let textures = |count: u32| {
        let doc = document(&apart(count, true), |_| "main".into());
        let before = device.device.counts().read();
        draw(&mut Frames2::new(&device), &device, &doc);
        device.device.counts().read().since(before).textures
    };
    assert_eq!(textures(40), textures(4));
}

#[test]
fn a_page_drawn_at_another_size_keeps_none_of_the_last_sizes_images() {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let mut frames = Frames2::new(&device);
    let page = document(&scattered(12), |_| "main".into());
    let held = || deep_gpu::memory::allocated(&device).expect("Metal says what it holds");
    let small = draw(&mut frames, &device, &page);
    let before = held();
    let large = SIZE.map(|side| side * 4);
    draw_at(&mut frames, &device, &page, large);
    assert_eq!(draw(&mut frames, &device, &page), small);
    let one_large_image = u64::from(large[0] * large[1]) * 8;
    let kept = held().saturating_sub(before);
    assert!(
        kept < one_large_image,
        "{kept} bytes more than before the large page"
    );
}
