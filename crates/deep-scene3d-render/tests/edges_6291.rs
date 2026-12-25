use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Labels;
use deep_gpu::device::{Backend, Device, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Value};

const SIZE: [u32; 2] = [960, 540];
const FLICKS_PER_SECOND: i64 = 705_600_000;
const LIGHTER_BY: i32 = 12;
const ROLLED_MAY_ADD: usize = 4;

fn camera(position: [f64; 3], roll: f64) -> Value {
    json!({"kind": "camera@1", "params": {"projection": "perspective", "position": position, "target": [0, 0, 0], "fov": 40, "roll": roll}})
}

fn even_sky(light: f64, ambient: f64) -> Value {
    json!({"kind": "sky@1", "params": {"top": [light, light, light, 1], "low": [light, light, light, 1],
        "ambient_top": [ambient, ambient, ambient], "ambient_low": [ambient, ambient, ambient]}})
}

fn paint(light: f64) -> Value {
    json!({"kind": "material@1", "params": {"base_color": [light, light, light, 1], "unlit": true}})
}

fn still_water(color: [f64; 3], depth: f64) -> Value {
    json!({"kind": "material@1", "params": {"roughness": 0, "water": {
        "waves": [{"direction": 0, "length": 10, "amplitude": 0, "steepness": 0}],
        "ripples": {"strength": 0}, "rain": 0, "absorption": {"color": color, "depth": depth}, "distort": 16}}})
}

fn waving_water(color: [f64; 3], depth: f64) -> Value {
    json!({"kind": "material@1", "params": {"roughness": 0, "water": {
        "waves": [{"direction": 30, "length": 2.5, "amplitude": 0.02, "steepness": 0.5},
            {"direction": 110, "length": 1.4, "amplitude": 0.01, "steepness": 0.5}],
        "ripples": {"scale": 0.5, "strength": 0.3}, "rain": 0, "absorption": {"color": color, "depth": depth}, "distort": 16}}})
}

fn swell(color: [f64; 3], depth: f64) -> Value {
    json!({"kind": "material@1", "params": {"roughness": 0, "water": {
        "waves": [{"direction": 30, "length": 2.5, "amplitude": 0.02, "steepness": 0.5},
            {"direction": 110, "length": 1.4, "amplitude": 0.01, "steepness": 0.5}],
        "ripples": {"strength": 0}, "rain": 0, "absorption": {"color": color, "depth": depth}, "distort": 0}}})
}

fn sheet(size: [f64; 2], y: f64, cells: u32, material: &str) -> Value {
    json!({"kind": "plate@1", "params": {"grid": [cells, cells], "size": size}, "at": {"pos": [0, y, 0]}, "material": material})
}

fn block(size: [f64; 3], pos: [f64; 3], rot: [f64; 3], material: &str) -> Value {
    json!({"kind": "mark.box@1", "params": {"size": size}, "at": {"pos": pos, "rot": rot}, "material": material})
}

fn picture(device: &Device, mut items: Value) -> Vec<i32> {
    for (k, (id, item)) in items.as_object_mut().unwrap().iter_mut().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["order"] = json!(format!("a{k:03}"));
        item["layer"] = json!("main");
    }
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "size": SIZE, "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": items, "channels": {},
    });
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}, "ao": "none", "tone_map": "filmic"}))
        .unwrap();
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
    frames
        .at(FLICKS_PER_SECOND, SIZE, &Default::default(), &mut labels)
        .unwrap();
    let mut renderer = Renderer::new(device, Planted::default());
    draw_offscreen(device, &mut renderer, frames.scene(), &look, None)
        .expect("the GPU reads the frame back")
        .as_chunks::<4>()
        .0
        .iter()
        .map(|p| i32::from(p[1]))
        .collect()
}

fn light_lines(green: &[i32]) -> Vec<(usize, usize, i32)> {
    let [w, h] = SIZE.map(|n| n as usize);
    let mut found = Vec::new();
    for y in 2..h - 2 {
        for x in 2..w - 2 {
            let i = y * w + x;
            let over = [2, 2 * w, 2 * w + 2, 2 * w - 2]
                .map(|d| green[i] - green[i - d].max(green[i + d]))
                .into_iter()
                .max()
                .unwrap();
            if over > LIGHTER_BY {
                found.push((x, y, over));
            }
        }
    }
    found
}

fn on_the_gpu(check: impl FnOnce(&Device)) {
    let gpu = Gpu::start(Backend::Gpu, &Default::default())
        .map_err(|r| r.reason)
        .expect("this test runs on the machine's GPU");
    check(&gpu.device());
}

fn shows_no_light_line(items: Value) {
    on_the_gpu(|device| {
        let found = light_lines(&picture(device, items));
        assert!(
            found.is_empty(),
            "{} pixels are lighter than both their sides, first (x, y, by how much) {:?}",
            found.len(),
            &found[..found.len().min(8)]
        );
    });
}

#[test]
fn deep_water_leaves_no_light_specks_beside_a_dark_post_in_front_of_it() {
    shows_no_light_line(json!({
        "cam": camera([0.0, 4.0, 4.0], 0.0),
        "sky": even_sky(0.0, 1.0),
        "ink": paint(0.03),
        "water": waving_water([0.12, 0.42, 0.4], 3.0),
        "ground": sheet([40.0, 40.0], -0.3, 4, "ink"),
        "pond": sheet([14.0, 14.0], 0.0, 160, "water"),
        "post": block([0.3, 1.1, 0.3], [0.1, 1.0, 0.7], [0.0, 0.0, 12.0], "ink"),
    }));
}

#[test]
fn a_dark_slab_under_water_has_no_light_outline_through_a_smoked_pane() {
    let mut pane = block([2.0, 0.02, 1.6], [0.0, 1.2, 1.2], [45.0, 0.0, 0.0], "smoke");
    pane["resolve"] = json!("per_pixel");
    shows_no_light_line(json!({
        "cam": camera([0.0, 4.0, 4.0], 0.0),
        "sky": even_sky(0.9, 0.4),
        "pale": paint(0.9),
        "ink": paint(0.03),
        "smoke": {"kind": "material@1", "params": {"base_color": [0, 0, 0, 1], "alpha": 0.9, "alpha_mode": "blend", "unlit": true}},
        "water": still_water([0.05, 0.05, 0.05], 20.0),
        "ground": sheet([40.0, 40.0], -0.6, 4, "pale"),
        "slab": block([1.6, 0.1, 1.2], [0.0, -0.4, 0.0], [0.0, 12.0, 0.0], "ink"),
        "pond": sheet([14.0, 14.0], 0.0, 64, "water"),
        "pane": pane,
    }));
}

#[test]
fn dark_slabs_under_water_have_no_light_outline_through_clear_glass() {
    shows_no_light_line(json!({
        "cam": camera([0.0, 2.0, 3.9], 0.0),
        "sky": even_sky(0.9, 0.4),
        "pale": paint(0.8),
        "ink": paint(0.1),
        "clear": {"kind": "material@1", "params": {"base_color": [1, 1, 1, 1], "transmission": 1, "roughness": 0, "ior": 1.5}},
        "water": still_water([0.02, 0.1, 0.15], 0.8),
        "ground": sheet([40.0, 40.0], -0.4, 4, "pale"),
        "near": block([0.5, 0.2, 0.4], [-0.5, -0.3, 0.0], [0.0, 20.0, 0.0], "ink"),
        "far": block([0.4, 0.2, 0.4], [0.6, -0.3, -0.3], [0.0, 50.0, 0.0], "ink"),
        "pond": sheet([14.0, 14.0], 0.0, 64, "water"),
        "pane": block([2.0, 1.4, 0.02], [0.0, 0.9, 1.6], [0.0, 0.0, 0.0], "clear"),
    }));
}

fn block_standing_in_a_pond(pond: Value, water: Value, roll: f64) -> Value {
    json!({
        "cam": camera([0.0, 2.0, 3.9], roll),
        "sky": even_sky(0.9, 0.4),
        "pale": paint(0.95),
        "ink": paint(0.09),
        "water": water,
        "ground": sheet([40.0, 40.0], -3.0, 4, "pale"),
        "pond": pond,
        "post": block([0.8, 0.7, 0.8], [0.0, 0.0, 0.0], [0.0, 28.0, 0.0], "ink"),
    })
}

#[test]
fn water_drawn_by_a_plates_height_reflects_as_the_same_water_placed_there() {
    on_the_gpu(|device| {
        let water = || still_water([0.01, 0.01, 0.01], 0.3);
        let placed = sheet([14.0, 14.0], 0.0, 64, "water");
        let mut raised = sheet([14.0, 14.0], -0.3, 64, "water");
        raised["params"]["height"] = json!(0.3);
        let [placed, raised] = [placed, raised]
            .map(|pond| picture(device, block_standing_in_a_pond(pond, water(), 0.0)));
        let (at, apart) = placed
            .iter()
            .zip(&raised)
            .map(|(a, b)| (a - b).abs())
            .enumerate()
            .max_by_key(|(_, apart)| *apart)
            .unwrap();
        let w = SIZE[0] as usize;
        assert!(
            apart <= 2,
            "the two differ by {apart} of 255 at ({}, {})",
            at % w,
            at / w
        );
    });
}

#[test]
fn a_block_in_a_swell_has_no_more_light_at_its_foot_when_the_camera_rolls() {
    on_the_gpu(|device| {
        let [upright, on_its_side, upside_down] = [0.0, 90.0, 180.0].map(|roll| {
            let pond = sheet([14.0, 14.0], 0.0, 160, "water");
            let water = swell([0.01, 0.01, 0.01], 0.3);
            light_lines(&picture(
                device,
                block_standing_in_a_pond(pond, water, roll),
            ))
            .len()
        });
        assert!(
            on_its_side.max(upside_down) <= upright + ROLLED_MAY_ADD,
            "{upright} light pixels upright, {on_its_side} on its side, {upside_down} upside down"
        );
    });
}

#[test]
fn a_dark_box_on_a_pale_polished_floor_has_no_light_outline_under_a_dark_sky() {
    shows_no_light_line(json!({
        "cam": camera([0.0, 2.0, 3.9], 0.0),
        "sky": even_sky(0.0, 0.5),
        "ink": paint(0.0),
        "gloss": {"kind": "material@1", "params": {"base_color": [0.8, 0.8, 0.8, 1], "roughness": 0, "unlit": true,
            "mirror": {"strength": 1, "blur": 0, "plane": "floor"}}},
        "floor": sheet([12.0, 12.0], 0.0, 4, "gloss"),
        "post": block([0.8, 0.8, 0.8], [0.0, 0.4, 0.0], [0.0, 28.0, 0.0], "ink"),
    }));
}
