use std::slice::from_ref;

use deep_canvas::color::srgb_decode;
use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::samples::plan;
use deep_canvas_scene3d::scene::Labels;
use deep_gpu::device::{Backend, Device, Gpu};
use deep_gpu::seam::{Startup, Verdicts};
use deep_scene3d_render::{draw_offscreen, rays, Planted, Renderer};
use serde_json::{json, Value};

fn with_rays(test: impl FnOnce(&Device)) {
    let rays_allowed = Startup {
        verdicts: Verdicts {
            hardware: true,
            emulated: false,
        },
        ..Default::default()
    };
    let gpu = Gpu::start(Backend::Gpu, &rays_allowed)
        .map_err(|r| r.reason)
        .expect("this test runs on the machine's GPU");
    let device = gpu.device();
    assert!(
        rays::allowed(&device),
        "BLOCKED: this GPU has no hardware rays"
    );
    test(&device);
}

struct Stage {
    size: [usize; 2],
    camera: Value,
    items: Vec<(String, Value)>,
}

impl Stage {
    fn with_floor(size: [usize; 2], view_width: f64) -> Stage {
        let mut stage = Stage {
            size,
            camera: json!({"projection": "orthographic", "position": [0, 0, 20], "target": [0, 0, 0],
                "view_width": view_width, "near": 0.05, "far": 50}),
            items: Vec::new(),
        };
        stage.block("floor", "matte", [40.0, 40.0, 0.2], [0.0, 0.0, -0.1]);
        stage
    }

    fn put(&mut self, id: impl Into<String>, item: Value) {
        self.items.push((id.into(), item));
    }

    fn block(&mut self, id: impl Into<String>, material: &str, size: [f64; 3], pos: [f64; 3]) {
        let params = json!({"size": size});
        self.put(
            id,
            json!({"kind": "mark.box@1", "params": params, "at": {"pos": pos}, "material": material}),
        );
    }

    fn document(&self, light_policy: &Value) -> Value {
        let mut items = json!({
            "cam": {"kind": "camera@1", "params": self.camera},
            "matte": {"kind": "material@1", "params": {"base_color": [0.8, 0.8, 0.8, 1], "roughness": 1, "specular_level": 0}},
            "black": {"kind": "material@1", "params": {"base_color": [0, 0, 0, 1], "unlit": true}},
        });
        let items = items.as_object_mut().unwrap();
        items.extend(self.items.iter().cloned());
        for (k, (id, item)) in items.iter_mut().enumerate() {
            item["id"] = json!(id);
            item["name"] = json!(id);
            item["order"] = json!(format!("a{k:03}"));
            item["layer"] = json!("main");
        }
        json!({
            "format": 1, "profile": "scene", "title": "T", "size": self.size, "camera": "cam",
            "requires": {"modules": {"effects": "^1"}},
            "light_policy": light_policy,
            "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
            "items": items, "channels": {},
        })
    }

    fn drawn(
        &self,
        device: &Device,
        light_policy: Value,
        look: Value,
        n: u32,
    ) -> Vec<Vec<[f64; 3]>> {
        let mut plain = json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}, "tone_map": "none",
            "ao": "none", "filter": "box"});
        (plain.as_object_mut().unwrap()).extend(look.as_object().unwrap().clone());
        let look = Look3::read(&plain).unwrap();
        let mut labels = Labels::new();
        let mut frames = Frames::new(&self.document(&light_policy), &look, &mut labels).unwrap();
        let size = self.size.map(|px| px as u32);
        frames
            .at(0, size, &Default::default(), &mut labels)
            .unwrap();
        let mut renderer = Renderer::new(device, Planted::default());
        let mut mean = vec![vec![[0.0; 3]; self.size[0]]; self.size[1]];
        for (k, sample) in (0..n).zip(plan(n, n, &look.samples, false)) {
            let mut scene = frames.scene().clone();
            (scene.jitter, scene.sample) = (sample.offset, k);
            let pixels = draw_offscreen(device, &mut renderer, &scene, &look, None)
                .expect("the GPU reads the frame back");
            for (into, bgra) in mean.iter_mut().flatten().zip(pixels.as_chunks::<4>().0) {
                for c in 0..3 {
                    into[c] += srgb_decode(f64::from(bgra[2 - c]) / 255.0) / f64::from(n);
                }
            }
        }
        mean
    }
}

fn lamp(pos: [f64; 3], color: [f64; 3], more: Value) -> Value {
    let mut params = json!({"power": 40, "color": color, "range": 8, "radius": 0.02});
    (params.as_object_mut().unwrap()).extend(more.as_object().unwrap().clone());
    json!({"kind": "light.point@1", "params": params, "at": {"pos": pos}})
}

fn floor_split_by_a_wall() -> Stage {
    let mut stage = Stage::with_floor([480, 240], 12.0);
    stage.block("wall", "matte", [0.2, 8.0, 2.0], [0.0, 0.0, 1.0]);
    stage
}

fn assert_rays_change_little(stage: &Stage, effects: &[&str], exposure: f64) {
    with_rays(|device| {
        let look = json!({"exposure": exposure});
        let off = stage.drawn(device, json!({"rays": "off"}), look.clone(), 1);
        let brightest = off.iter().flatten().flatten().copied().fold(0.0, f64::max);
        assert!(
            (0.1..1.0).contains(&brightest),
            "the floor's brightest pixel reads {brightest:.3} with rays off, so it neither clips nor stays dark"
        );
        for effect in effects {
            let policy = json!({"rays": "auto", "effects": [effect]});
            let on = stage.drawn(device, policy, look.clone(), 1);
            let apart = (on.iter().flatten().zip(off.iter().flatten()))
                .filter(|(a, b)| (0..3).any(|c| (a[c] - b[c]).abs() > 0.02))
                .count();
            assert!(
                apart * 50 < stage.size[0] * stage.size[1],
                "with rays for {effect} alone, {apart} of {} pixels stand over 0.02 from the frame with rays off",
                stage.size[0] * stage.size[1]
            );
        }
    });
}

#[test]
fn a_few_lamps_light_a_floor_and_leave_it_dark_behind_a_wall_the_same_with_rays_on_as_off() {
    let mut stage = floor_split_by_a_wall();
    let left = [
        ([-4.5, -1.5, 1.0], [1.0, 0.2, 0.1]),
        ([-3.5, 1.5, 1.0], [0.1, 1.0, 0.2]),
        ([-2.5, -0.5, 1.0], [0.2, 0.3, 1.0]),
        ([-1.5, 2.0, 1.0], [1.0, 0.8, 0.2]),
        ([-1.5, -2.0, 1.0], [0.8, 0.2, 1.0]),
    ];
    let right = [
        ([2.0, -1.0, 1.0], [1.0, 0.3, 0.3]),
        ([3.0, 1.0, 1.0], [0.3, 1.0, 0.3]),
        ([4.0, -1.0, 1.0], [0.3, 0.3, 1.0]),
    ];
    for (k, (pos, color)) in left.into_iter().enumerate() {
        stage.put(
            format!("shadowed_{k}"),
            lamp(pos, color, json!({"shadow": true})),
        );
    }
    for (k, (pos, color)) in right.into_iter().enumerate() {
        stage.put(format!("plain_{k}"), lamp(pos, color, json!({})));
    }
    assert_rays_change_little(&stage, &["shadows", "ao"], 2.5);
}

#[test]
fn a_wall_that_touches_a_floor_and_a_ceiling_casts_no_shadow_on_itself_in_a_small_picture() {
    let mut stage = Stage {
        size: [480, 270],
        camera: json!({"projection": "perspective", "position": [2.6, 1.5, 5.2], "target": [1.7, 1.0, 0.8],
            "fov": 50, "near": 0.05, "far": 50}),
        items: Vec::new(),
    };
    stage.block("block", "matte", [0.7, 0.7, 0.7], [0.75, 0.35, 1.3]);
    stage.block("ceiling", "matte", [4.2, 0.1, 4.2], [2.0, 3.05, 2.0]);
    stage.block("floor", "matte", [4.2, 0.1, 4.2], [2.0, -0.05, 2.0]);
    stage.block("wall_back", "matte", [4.2, 3.0, 0.1], [2.0, 1.5, -0.05]);
    stage.block("wall_left", "matte", [0.1, 3.0, 4.2], [-0.05, 1.5, 2.0]);
    let bright = json!({"power": 100, "range": 30, "shadow": true});
    stage.put("lamp", lamp([1.6, 1.2, 1.9], [1.0; 3], bright));
    assert_rays_change_little(&stage, &["shadows"], 1.5);
}

#[test]
fn light_that_bounces_on_one_side_of_a_thin_wall_does_not_reach_the_floor_on_the_other() {
    let mut stage = floor_split_by_a_wall();
    stage.block("across", "matte", [0.2, 8.0, 2.0], [-2.0, 0.0, 1.0]);
    let night = json!({"top": [0, 0, 0, 1], "low": [0, 0, 0, 1], "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]});
    stage.put("night", json!({"kind": "sky@1", "params": night}));
    let bright = json!({"power": 400, "shadow": true});
    stage.put("lamp", lamp([-1.0, 0.0, 1.0], [1.0; 3], bright));
    with_rays(|device| {
        let policy = json!({"rays": "auto", "effects": ["shadows", "gi"]});
        let picture = stage.drawn(device, policy, json!({"exposure": 2.5}), 4);
        let brightest = |columns: std::ops::Range<usize>| {
            (picture[60..180]
                .iter()
                .flat_map(|row| &row[columns.clone()]))
            .map(|pixel| pixel[1])
            .fold(0.0, f64::max)
        };
        let (lit, behind) = (brightest(220..235), brightest(246..262));
        assert!(
            lit > 0.3 && behind < 0.01,
            "the floor reads {lit:.3} on the lamp's side of the wall and {behind:.3} on the other, where no light gets"
        );
    });
}

#[test]
fn a_sun_keeps_its_shadow_where_rays_draw_only_occlusion() {
    let mut stage = floor_split_by_a_wall();
    stage.put(
        "sun",
        json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": true},
            "at": {"rot": [0, -40, 0]}}),
    );
    assert_rays_change_little(&stage, &["ao"], 1.0);
}

#[test]
fn a_part_with_its_own_light_response_is_dark_behind_a_wall_from_a_spot_lamp() {
    let mut stage = floor_split_by_a_wall();
    let step = |op: &str, args: Value| json!({"op": op, "args": args});
    stage.put(
        "greened",
        json!({"kind": "gpu.material@1", "params": {
            "origin": "composed", "about": "The light that arrives, in green alone.", "inputs": {},
            "steps": {"white": step("const@1", json!({"value": [1, 1, 1], "type": "vec3"}))},
            "outputs": {"base_color": "white"}, "cost": {"ns_per_px": 50},
            "light": {"steps": {
                "green": step("const@1", json!({"value": [0, 1, 0], "type": "vec3"})),
                "arrives": step("mul@1", json!({"a": "radiance", "b": "shadow"})),
                "out": step("mul@1", json!({"a": "arrives", "b": "green"})),
            }, "outputs": {"radiance": "out"}},
            "ambient": {"steps": {"none": step("const@1", json!({"value": [0, 0, 0], "type": "vec3"}))},
                "outputs": {"radiance": "none"}},
        }}),
    );
    stage.put(
        "matte",
        json!({"kind": "material@1", "params": {"base_color": [0.8, 0.8, 0.8, 1], "op": "greened"}}),
    );
    stage.put(
        "spot",
        json!({"kind": "light.spot@1", "params": {"power": 400, "color": [1, 1, 1], "range": 20, "radius": 0.02,
            "inner": 60, "outer": 75, "shadow": true}, "at": {"pos": [-3, 0, 1.5], "rot": [0, -60, 0]}}),
    );
    with_rays(|device| {
        let policy = json!({"rays": "auto", "effects": ["shadows"]});
        let picture = stage.drawn(device, policy, json!({"exposure": 2.5}), 1);
        let [lit, behind] = [200, 300].map(|x| picture[120][x]);
        assert!(
            lit[1] > 0.3 && lit[0] == 0.0,
            "before the wall the floor's own response lights it in green alone: {lit:.3?}"
        );
        assert!(
            behind[1] < 0.01,
            "behind the wall the floor reads {behind:.3?}, where the lamp can't reach it"
        );
    });
}

#[test]
fn a_lamp_picked_from_many_shines_from_all_of_its_face() {
    let wide = json!({"shadow": true, "radius": 0.6, "power": 1500});
    let lamps = [[-2.0, -1.0, 2.5], [-3.0, 1.0, 2.5]].map(|pos| lamp(pos, [1.0; 3], wide.clone()));
    let floor_beyond_a_wall = |device: &Device, lamps: &[Value], out_of_reach: usize| {
        let mut stage = Stage::with_floor([256, 256], 6.0);
        stage.block("wall", "black", [0.02, 40.0, 1.0], [0.0, 0.0, 0.5]);
        for (k, lamp) in lamps.iter().enumerate() {
            stage.put(format!("wide_{k}"), lamp.clone());
        }
        for k in 0..out_of_reach {
            let pos = [1000.0 + 10.0 * k as f64, 0.0, 3.0];
            stage.put(format!("far_{k:02}"), lamp(pos, [1.0; 3], json!({})));
        }
        let policy = json!({"rays": "auto", "effects": ["shadows"]});
        let picture = stage.drawn(device, policy, json!({"exposure": 2.5}), 16);
        (130..256)
            .map(|x| picture.iter().map(|row| row[x][1]).sum::<f64>() / 256.0)
            .collect::<Vec<f64>>()
    };
    with_rays(|device| {
        let alone = (lamps.each_ref()).map(|lamp| floor_beyond_a_wall(device, from_ref(lamp), 0));
        let picked = floor_beyond_a_wall(device, &lamps, 40);
        let summed: Vec<f64> = (alone[0].iter().zip(&alone[1]))
            .map(|(a, b)| a + b)
            .collect();
        let brightest = summed.iter().copied().fold(0.0, f64::max);
        let furthest = (picked.iter().zip(&summed))
            .map(|(p, s)| (p - s).abs())
            .fold(0.0, f64::max);
        assert!(
            furthest < 0.1 * brightest,
            "through the half shadow two lamps picked among 42 stand {:.0}% of its brightest from the two drawn alone and added",
            100.0 * furthest / brightest
        );
    });
}

fn roughness(picture: &[Vec<[f64; 3]>]) -> f64 {
    let green = |y: usize, x: usize| picture[y][x][1];
    let (rows, columns) = (picture.len() - 1, picture[0].len() - 1);
    let mut total = 0.0;
    for y in 1..rows {
        for x in 1..columns {
            let around = green(y, x - 1) + green(y, x + 1) + green(y - 1, x) + green(y + 1, x);
            total += (green(y, x) - around / 4.0).abs();
        }
    }
    total / ((rows - 1) * (columns - 1)) as f64
}

#[test]
fn grain_in_a_soft_shadow_fades_as_samples_add_up() {
    with_rays(|device| {
        for [x, y] in [[1.0, 0.0], [0.0, 1.0]] {
            let mut stage = Stage::with_floor([128, 128], 0.5);
            stage.block("slab", "black", [4.0, 4.0, 0.02], [2.3 * x, 2.3 * y, 1.0]);
            stage.put(
                "panel",
                json!({"kind": "light.area@1", "params": {"power": 40, "color": [1, 1, 1], "shape": "rect",
                    "size": [0.3, 0.3], "shadow": true, "range": 100}, "at": {"pos": [0.6 * x, 0.6 * y, 2.0]}}),
            );
            let [one, many] = [1, 64].map(|n| {
                let policy = json!({"rays": "auto", "effects": ["shadows"]});
                roughness(&stage.drawn(device, policy, json!({"exposure": 1}), n))
            });
            assert!(
                one > 0.05,
                "one ray a pixel leaves grain to clear: {one:.3}"
            );
            assert!(
                many < 0.05 * one,
                "64 samples leave {:.1}% of one sample's grain: {many:.4} of {one:.4}",
                100.0 * many / one
            );
        }
    });
}

#[test]
fn grain_on_half_covered_pixels_beside_a_wall_fades_as_samples_add_up() {
    let mut stage = Stage::with_floor([128, 256], 2.0);
    stage.block("wall", "matte", [0.2, 40.0, 4.0], [-1.0, 0.0, 2.0]);
    for k in 0..128 {
        let left = (f64::from(k) + 0.25) / 64.0 - 1.0;
        stage.block(
            format!("stripe_{k:03}"),
            "black",
            [1.0 / 128.0, 40.0, 0.001],
            [left, 0.0, 0.0015],
        );
    }
    stage.put(
        "sky",
        json!({"kind": "sky@1", "params": {"top": [0, 0, 0, 1], "low": [0, 0, 0, 1],
            "ambient_top": [1, 1, 1], "ambient_low": [1, 1, 1]}}),
    );
    with_rays(|device| {
        let [one, many] = [1, 64].map(|n| {
            let look = json!({"exposure": 0.8, "ao": {"strength": 1, "radius": 1}});
            let policy = json!({"rays": "auto", "effects": ["ao"]});
            let picture = stage.drawn(device, policy, look, n);
            let (mut level, mut grain) = (0.0, 0.0);
            for x in 24..64 {
                let column: Vec<f64> = picture.iter().map(|row| row[x][1]).collect();
                let mean = column.iter().sum::<f64>() / 256.0;
                level += mean;
                grain += (column.iter().map(|v| (v - mean).powi(2)).sum::<f64>() / 256.0).sqrt();
            }
            grain / level
        });
        assert!(one > 0.5, "one ray a pixel leaves grain to clear: {one:.3}");
        assert!(
            many < 0.06 * one,
            "64 samples leave {:.1}% of one sample's grain: {many:.3} of {one:.3}",
            100.0 * many / one
        );
    });
}

#[test]
fn a_satin_floor_in_a_closed_black_room_mirrors_no_dot_of_the_sky_outside() {
    let mut stage = Stage {
        size: [240, 136],
        camera: json!({"projection": "perspective", "position": [0, 0.4, 4], "target": [0, 0, 0],
            "fov": 50, "near": 0.05, "far": 50}),
        items: Vec::new(),
    };
    stage.put(
        "satin",
        json!({"kind": "material@1", "params": {"base_color": [0, 0, 0, 1], "roughness": 0.5}}),
    );
    stage.block("floor", "satin", [12.0, 0.1, 12.0], [0.0, -0.05, 0.0]);
    stage.block("ceiling", "black", [12.0, 0.1, 12.0], [0.0, 1.05, 0.0]);
    for side in [-6.0, 6.0] {
        stage.block(
            format!("wall_x{side}"),
            "black",
            [0.1, 1.2, 12.0],
            [side, 0.5, 0.0],
        );
        stage.block(
            format!("wall_z{side}"),
            "black",
            [12.0, 1.2, 0.1],
            [0.0, 0.5, side],
        );
    }
    let white = json!({"top": [1, 1, 1, 1], "low": [1, 1, 1, 1], "ambient_top": [1, 1, 1], "ambient_low": [1, 1, 1]});
    stage.put("sky", json!({"kind": "sky@1", "params": white}));
    with_rays(|device| {
        let [mirrored, traced] = [
            json!({"rays": "off"}),
            json!({"rays": "auto", "effects": ["reflections"], "reflections": {"max_roughness": 0.6}}),
        ]
        .map(|policy| {
            let picture = stage.drawn(device, policy, json!({"exposure": 1}), 1);
            let floor = picture[80..].iter().flatten();
            floor.filter(|pixel| pixel[1] > 0.02).count()
        });
        assert!(
            mirrored > 1_000,
            "without rays the floor mirrors the sky in {mirrored} pixels"
        );
        assert_eq!(
            traced, 0,
            "pixels of the floor mirror a sky that the room shuts out"
        );
    });
}

#[test]
fn a_closed_dark_room_under_a_bright_sky_stays_dark_beside_a_wall_and_in_a_mirror() {
    let mut open = Stage::with_floor([128, 128], 8.0);
    open.block("wall", "matte", [0.2, 8.0, 2.0], [0.0, 0.0, 1.0]);
    open.put(
        "silver",
        json!({"kind": "material@1", "params": {"base_color": [0.9, 0.9, 0.9, 1], "metallic": 1, "roughness": 0}}),
    );
    open.put(
        "mirror",
        json!({"kind": "mark.box@1", "params": {"size": [1, 6, 0.02]}, "material": "silver",
            "at": {"pos": [2, 0, 1], "rot": [0, -45, 0]}}),
    );
    open.put(
        "sky",
        json!({"kind": "sky@1", "params": {"top": [0, 0, 0, 1], "low": [0, 0, 0, 1],
            "ambient_top": [1, 1, 1], "ambient_low": [1, 1, 1]}}),
    );
    let mut closed = Stage {
        size: open.size,
        camera: open.camera.clone(),
        items: open.items.clone(),
    };
    closed.block("roof", "black", [44.0, 44.0, 1.0], [0.0, 0.0, 22.5]);
    for (k, [x, y]) in [[1.0, 0.0], [-1.0, 0.0], [0.0, 1.0], [0.0, -1.0]]
        .into_iter()
        .enumerate()
    {
        let size = [1.0 + 43.0 * f64::abs(y), 1.0 + 43.0 * f64::abs(x), 26.0];
        closed.block(
            format!("side_{k}"),
            "black",
            size,
            [21.5 * x, 21.5 * y, 10.0],
        );
    }
    with_rays(|device| {
        let policy = json!({"rays": "auto", "effects": ["reflections", "gi"]});
        let [under_the_sky, shut_in] = [&open, &closed].map(|stage| {
            let picture = stage.drawn(device, policy.clone(), json!({"exposure": 1}), 1);
            [("beside the wall", 60), ("in the mirror", 96)].map(|(place, x)| {
                let rows = &picture[32..96];
                (place, rows.iter().map(|row| row[x][1]).sum::<f64>() / 64.0)
            })
        });
        for ((place, bright), (_, dark)) in under_the_sky.into_iter().zip(shut_in) {
            assert!(bright > 0.2, "{place} the open stage reads {bright:.3}");
            assert!(
                dark < 0.01,
                "{place} the closed room reads {dark:.3}, where no light gets in"
            );
        }
    });
}
