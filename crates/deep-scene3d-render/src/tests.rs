use super::*;
use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::scene::Labels;
use deep_gpu::device::{Backend, Gpu};
use serde_json::json;

/// Records by shape, in each batch.
fn records(r: &Renderer) -> Vec<(String, Shape, Vec<u8>)> {
    let mut out = Vec::new();
    for (id, b) in &r.batches {
        for ((shape, ..), set) in &b.solids {
            out.push((id.clone(), *shape, set.records.clone()));
        }
    }
    out
}

#[test]
fn a_frame_that_writes_what_moved_leaves_the_records_a_whole_prepare_writes() {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let device = gpu.device();
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap();
    let boxes = |id: &str, order: &str, pos: [f64; 3]| json!({"id": id, "kind": "mark.box@1", "name": id, "order": order, "layer": "main", "params": {"size": 1, "paint": {"fill": {"role": "accent"}}}, "at": {"pos": pos}});
    // Boxes in one layer; `b` slides, `c` rides it, `a` and `d` stay.
    let mut items = serde_json::Map::new();
    items.insert("cam".into(), json!({"id": "cam", "kind": "camera@1", "name": "C", "order": "a0", "layer": "main", "params": {"projection": "perspective", "target": [0, 0, 0], "orbit": {"azimuth": 30, "elevation": 35, "distance": 14}, "fov": 40}}));
    for (id, order, pos) in [
        ("a", "b0", [-3.0, 0.5, 0.0]),
        ("b", "b1", [0.0, 0.5, 0.0]),
        ("c", "b2", [0.0, 1.0, 0.0]),
        ("d", "b3", [3.0, 0.5, 0.0]),
    ] {
        items.insert(id.into(), boxes(id, order, pos));
    }
    items["c"]["parent"] = json!("b");
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "size": [128, 96], "camera": "cam",
        "transport": {"span": "60s"}, "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": items,
        "channels": {
            "slide": {"target": "items/b/at/pos/0", "type": "f32", "keys": {"k0": {"t": "0s", "value": -3, "interp": "linear"}, "k1": {"t": "60s", "value": 3, "interp": "linear"}}},
            "orbit": {"target": "items/cam/params/orbit/azimuth", "type": "f32", "keys": {"k0": {"t": "0s", "value": 0, "interp": "linear"}, "k1": {"t": "60s", "value": 90, "interp": "linear"}}}
        }
    });
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
    let moved = frames
        .moved()
        .expect("transforms and the orbit stay on the fast path")
        .to_vec();
    assert_eq!(moved.len(), 2, "the sliding box and its child: {moved:?}");
    let mut playing = Renderer::new(&device, Planted::default());
    frames
        .at(0, [128, 96], &Default::default(), &mut labels)
        .unwrap();
    playing.prepare(&device, frames.scene(), &look);
    for n in [1i64, 17, 600] {
        frames
            .at(
                n * 705_600_000 / 60,
                [128, 96],
                &Default::default(),
                &mut labels,
            )
            .unwrap();
        playing.prepare_moved(&device, frames.scene(), &look, &moved);
        assert_eq!(
            playing.counts().instances_written,
            2,
            "frame {n}: the two moved records alone"
        );
        let mut whole = Renderer::new(&device, Planted::default());
        whole.prepare(&device, frames.scene(), &look);
        assert_eq!(records(&playing), records(&whole), "frame {n}");
    }
}

#[test]
fn a_part_whose_scale_turns_it_over_culls_the_faces_a_whole_prepare_culls() {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let device = gpu.device();
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap();
    let mut doc = stamped(
        &[
            (
                "cam",
                json!({"kind": "camera@1", "params": {"projection": "perspective",
                    "position": [0, 1, 8], "target": [0, 0, 0], "fov": 40}}),
            ),
            (
                "clay",
                json!({"kind": "material@1", "params": {"base_color": [1, 0.5, 0.2, 1]}}),
            ),
            (
                "box",
                json!({"kind": "mark.box@1", "params": {"size": 1}, "material": "clay"}),
            ),
        ],
        json!({"turn": {"target": "items/box/at/scale/0", "type": "f32", "keys": {
            "k0": {"t": "0s", "value": 1, "interp": "linear"},
            "k1": {"t": "2s", "value": -1, "interp": "linear"}}}}),
    );
    doc["transport"] = json!({"span": "2s"});
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
    let moved = frames.moved().expect("a scale stays on the fast path");
    let moved = moved.to_vec();
    let mut playing = Renderer::new(&device, Planted::default());
    let culls = |r: &Renderer| -> Vec<u32> {
        let sets = r.batches.values().flat_map(|b| &b.solids);
        let drawn = sets.filter(|(_, set)| set.count > 0);
        drawn.map(|((_, maps, ..), _)| maps >> CULL_SHIFT).collect()
    };
    for (t, faces) in [(0i64, 1), (705_600_000 * 3 / 2, 2), (705_600_000 / 2, 1)] {
        frames
            .at(t, [128, 96], &Default::default(), &mut labels)
            .unwrap();
        if t == 0 {
            playing.prepare(&device, frames.scene(), &look);
        } else {
            playing.prepare_moved(&device, frames.scene(), &look, &moved);
        }
        let mut whole = Renderer::new(&device, Planted::default());
        whole.prepare(&device, frames.scene(), &look);
        assert_eq!(culls(&whole), [faces], "at {t}, prepared whole");
        assert_eq!(culls(&playing), [faces], "at {t}, as it plays");
    }
}

#[test]
fn a_part_first_masked_or_first_in_haze_mid_play_compiles_nothing_and_draws_as_from_the_start() {
    let gpu = Gpu::open(Backend::Gpu).unwrap();
    let device = gpu.device();
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap();
    let (camera, _) = orbiting_camera();
    let sky =
        json!({"kind": "sky@1", "params": {"top": [0.3, 0.4, 0.5, 1], "low": [0.4, 0.5, 0.6, 1]}});
    let clay =
        json!({"kind": "material@1", "params": {"base_color": [0.9, 0.5, 0.2], "unlit": true}});
    let block = json!({"kind": "mark.box@1", "params": {"size": 3}, "material": "clay"});
    let doc = stamped(
        &[
            ("cam", camera),
            ("sky", sky),
            ("clay", clay),
            ("box", block),
        ],
        json!({}),
    );
    let frames = Frames::new(&doc, &look, &mut Labels::new()).unwrap();
    let whole = frames.scene();
    let mut masked = whole.clone();
    masked.layers[0].solids[0].mask = Some(deep_canvas_scene3d::lod::Mask {
        level: 8,
        lower: false,
        pair: false,
    });
    let mut hazy = whole.clone();
    hazy.sky.as_mut().unwrap().fog_density = 0.2;
    let draw = |r: &mut Renderer, s: &Scene| draw_offscreen(&device, r, s, &look, None).unwrap();
    let mut playing = Renderer::new(&device, Planted::default());
    playing.compile_whole(&device);
    let first = draw(&mut playing, whole);
    let made = playing.pipelines();
    for (what, scene) in [("masked", &masked), ("in haze", &hazy)] {
        let drawn = draw(&mut playing, scene);
        let fresh = draw(&mut Renderer::new(&device, Planted::default()), scene);
        assert!(fresh != first, "a part {what} draws as a whole one");
        assert!(
            drawn == fresh,
            "a part {what} draws otherwise from the start"
        );
        assert_eq!(playing.pipelines(), made, "compiled for a part {what}");
    }
    assert!(device.take_raised().is_empty());
}

/// Glass (#428) and per-pixel items (#424) draw after the geometry pass resolves (#1173), so
/// their pipelines take the resolved targets' sample count and ID format, not the geometry
/// pass's.
#[test]
fn glass_blend_and_per_pixel_parts_draw_with_no_validation_error() {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let device = gpu.device();
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap();
    let part = |id: &str, order: &str, x: f64, material: &str| json!({"id": id, "kind": "mark.box@1", "name": id, "order": order, "layer": "main", "material": material, "params": {"size": 1, "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [x, 0.5, 0.0]}});
    let mut items = serde_json::Map::new();
    items.insert("cam".into(), json!({"id": "cam", "kind": "camera@1", "name": "C", "order": "a0", "layer": "main", "params": {"projection": "perspective", "target": [0, 0, 0], "orbit": {"azimuth": 30, "elevation": 35, "distance": 8}, "fov": 40}}));
    items.insert("glass".into(), json!({"id": "glass", "kind": "material@1", "name": "Glass", "order": "a1", "layer": "main", "params": {"base_color": [1, 1, 1, 1], "metallic": 0, "roughness": 0.2, "transmission": 1, "ior": 1.5}}));
    items.insert("tint".into(), json!({"id": "tint", "kind": "material@1", "name": "Tint", "order": "a2", "layer": "main", "params": {"base_color": [1, 0.5, 0.2, 0.5], "alpha_mode": "blend"}}));
    items.insert("a".into(), part("a", "b0", -0.6, "glass"));
    items.insert("b".into(), part("b", "b1", 0.6, "tint"));
    items.insert("c".into(), part("c", "b2", 0.0, "tint"));
    items["c"]["resolve"] = json!("per_pixel");
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "size": [96, 64], "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": items,
    });
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
    frames
        .at(0, [96, 64], &Default::default(), &mut labels)
        .unwrap();
    let mut renderer = Renderer::new(&device, Planted::default());
    draw_offscreen(&device, &mut renderer, frames.scene(), &look, None);
    assert!(
        renderer.clear_pipelines[usize::from(GLASS)].is_some(),
        "the glass part is drawn as glass"
    );
    assert!(
        renderer.clear_pipelines[usize::from(PER_PIXEL)].is_some(),
        "the per-pixel part is drawn per pixel"
    );
    let raised = device.take_raised();
    assert!(raised.is_empty(), "the device raised: {raised:?}");
}

#[test]
fn an_instancer_its_shadows_hidden_view_and_core_targets_draw_within_webgpus_four_bind_groups() {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let device = gpu.device();
    assert_eq!(device.device.limits().max_bind_groups, 4);
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap();
    let culled = deep_canvas_scene3d::cut::GPU_CULLED_ABOVE + 44;
    let pos: Vec<[f64; 3]> = (0..culled)
        .map(|k| [(k % 20) as f64 * 0.5 - 5.0, 1.0, -((k / 20) as f64) * 0.5])
        .collect();
    let doc = stamped(
        &[
            (
                "cam",
                json!({"kind": "camera@1", "params": {"projection": "perspective",
                    "position": [0, 1.2, 8], "target": [0, 1, 0], "fov": 40, "near": 0.1, "far": 100}}),
            ),
            (
                "sun",
                json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": true},
                    "at": {"rot": [-35, 25, 0]}}),
            ),
            (
                "clay",
                json!({"kind": "material@1", "params": {"base_color": [0.85, 0.45, 0.1], "roughness": 1}}),
            ),
            (
                "brick",
                json!({"kind": "mark.box@1", "params": {"size": [0.4, 0.4, 0.4]}, "material": "clay",
                    "visible": false}),
            ),
            (
                "bricks",
                json!({"kind": "instance@1", "params": {"of": ["brick"],
                    "ids": (0..culled).collect::<Vec<_>>(), "proto": vec![0; culled], "pos": pos},
                    "hidden_view": {"opacity": 0.4}}),
            ),
            (
                "wall",
                json!({"kind": "mark.box@1", "params": {"size": [8, 6, 0.2]}, "material": "clay",
                    "at": {"pos": [0, 1, 3]}}),
            ),
        ],
        json!({}),
    );
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
    frames
        .at(0, [128, 96], &Default::default(), &mut labels)
        .unwrap();
    let mut renderer = Renderer::new(&device, Planted::default());
    renderer.core.want = targets::Want {
        velocity: false,
        emission: true,
        normal: true,
    };
    draw_offscreen(&device, &mut renderer, frames.scene(), &look, None).expect("a frame");
    let raised = device.take_raised();
    assert!(raised.is_empty(), "the device raised: {raised:?}");
    let counts = renderer.counts();
    let views: BTreeSet<&str> = (counts.indirect.iter())
        .filter(|(item, ..)| item == "bricks")
        .map(|(_, view, _)| view.as_str())
        .collect();
    assert!(
        views.contains("view") && views.len() > 1,
        "the bricks draw culled into the camera and a shadow map: {views:?}"
    );
    assert_eq!(counts.hidden_views, ["bricks"]);
    assert!(renderer.normal_frame.is_some() && renderer.emission_frame.is_some());
}

/// A scene document of `items` in one layer, each stamped with its ID, name, order and layer.
pub(crate) fn stamped(
    items: &[(&str, serde_json::Value)],
    channels: serde_json::Value,
) -> serde_json::Value {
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
        "items": map, "channels": channels,
    })
}

pub(crate) fn orbiting_camera() -> (serde_json::Value, serde_json::Value) {
    (
        json!({"kind": "camera@1", "params": {"projection": "perspective", "target": [0, 0.8, 0], "orbit": {"azimuth": 30, "elevation": 20, "distance": 14}, "fov": 45, "near": 0.1, "far": 500}}),
        json!({"orbit": {"target": "items/cam/params/orbit/azimuth", "type": "f32", "keys": {"k0": {"t": "0s", "value": 30, "interp": "linear"}, "k1": {"t": "60s", "value": 390, "interp": "linear"}}}}),
    )
}

/// What the device made and wrote while `frame` ran.
fn counted(device: &Device, frame: impl FnOnce()) -> deep_gpu::counted::Reading {
    let before = device.device.counts().read();
    frame();
    device.device.counts().read().since(before)
}

/// Frames 1 to 5 of `doc`, each prepared whole and its jobs recorded into a slot as the GPU
/// layer's view does: what the device made and wrote in each. `host` leaves each frame's
/// scene and the renderer as a host would before the renderer takes the frame.
pub(crate) fn played(
    doc: &serde_json::Value,
    mut post: Option<&mut dyn Post>,
    host: impl Fn(&mut Renderer, &mut Scene),
) -> Vec<deep_gpu::counted::Reading> {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let device = gpu.device();
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap();
    let mut labels = Labels::new();
    let mut frames = Frames::new(doc, &look, &mut labels).unwrap();
    let mut renderer = Renderer::new(&device, Planted::default());
    let slot = texture2d(
        &device.device,
        "test slot",
        [128, 96],
        FORMAT,
        wgpu::TextureUsages::RENDER_ATTACHMENT,
    )
    .counted_view(&Default::default());
    let mut out = Vec::new();
    for n in 0..6i64 {
        frames
            .at(
                n * 705_600_000 / 60,
                [128, 96],
                &Default::default(),
                &mut labels,
            )
            .unwrap();
        let mut scene = frames.scene().clone();
        host(&mut renderer, &mut scene);
        let made = counted(&device, || {
            renderer.prepare(&device, &scene, &look);
            let mut encoder = device.device.create_command_encoder(&Default::default());
            let post = post.as_deref_mut().map(|p| p as &mut dyn Post);
            for (_, job) in renderer.jobs(&device, &slot, post, None) {
                job(&mut encoder);
            }
            device.queue.submit([encoder.finish()]);
        });
        if n > 0 {
            out.push(made);
        }
    }
    let raised = device.take_raised();
    assert!(raised.is_empty(), "the device raised: {raised:?}");
    out
}

/// Canvas primitives, Frame budget: bind groups and buffers created in each frame after the
/// first are counted. Puffs, a mirror's overlay and a flare bind what they made at the first.
#[test]
fn a_frame_after_the_first_makes_no_buffer_and_no_bind_group_for_puffs_a_mirror_and_a_flare() {
    let (cam, channels) = orbiting_camera();
    let puff = |x: f64, seed: u32| json!({"kind": "puff@1", "at": {"pos": [x, 9.0, -20.0]}, "params": {"radius": 5, "aspect": 1.6, "density": 1, "bright": 1, "seed": seed}});
    let doc = stamped(
        &[
            ("cam", cam),
            (
                "sky",
                json!({"kind": "sky@1", "params": {"top": [0.15, 0.3, 0.75, 1], "low": [0.45, 0.6, 0.85, 1], "ambient_top": [0.25, 0.25, 0.25], "ambient_low": [0.1, 0.1, 0.1]}}),
            ),
            (
                "sun",
                json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": false}, "at": {"rot": [-45, 30, 0]}}),
            ),
            (
                "lamp",
                json!({"kind": "light.point@1", "params": {"power": 40, "radius": 0.05, "color": [1, 0.9, 0.8], "shadow": false}, "at": {"pos": [0.8, 2.6, -1]}}),
            ),
            (
                "floor_mat",
                json!({"kind": "material@1", "params": {"base_color": [0.05, 0.05, 0.06, 1], "metallic": 0, "roughness": 0.2, "mirror": {"strength": 1, "blur": 0, "plane": "floor"}}}),
            ),
            (
                "box_mat",
                json!({"kind": "material@1", "params": {"base_color": [0.7, 0.45, 0.3, 1], "roughness": 0.6}}),
            ),
            (
                "floor",
                json!({"kind": "plate@1", "params": {"grid": [1, 1], "size": [40, 40]}, "at": {"pos": [0, 0, 0]}, "material": "floor_mat"}),
            ),
            (
                "box",
                json!({"kind": "mark.box@1", "params": {"size": [0.7, 0.7, 0.7]}, "at": {"pos": [3, 0.35, 0]}, "material": "box_mat"}),
            ),
            (
                "flare",
                json!({"kind": "effect@1", "params": {"kind": "flare", "flare": {"from": "lights", "ghosts": 8, "halo": 0.05, "streak": {"count": 6, "length": 0.25, "anamorphic": false}, "starburst": {"blades": 6}, "intensity": 1}}}),
            ),
            ("puff0", puff(-12.0, 0)),
            ("puff1", puff(0.0, 1)),
            ("puff2", puff(12.0, 2)),
        ],
        channels,
    );
    for (n, made) in played(&doc, None, |_, _| {}).iter().enumerate() {
        assert_eq!(
            (made.buffers, made.bind_groups),
            (0, 0),
            "frame {}: buffers and bind groups made",
            n + 1
        );
    }
}

/// A post module's passes hand the output pass the target it reads: the one it handed last
/// frame, or the geometry's own, binds as it did then.
#[test]
fn a_frame_after_the_first_makes_no_bind_group_for_the_output_of_a_post_module() {
    struct Hands {
        own: bool,
        made: Option<wgpu::TextureView>,
    }
    impl Post for Hands {
        fn shadows(&self) -> bool {
            false
        }
        fn jobs(
            &mut self,
            device: &Device,
            frame: &PostFrame<'_>,
        ) -> (Vec<(String, Job)>, Option<wgpu::TextureView>) {
            if !self.own {
                return (Vec::new(), Some(frame.linear.clone()));
            }
            let view = self.made.get_or_insert_with(|| {
                texture2d(
                    &device.device,
                    "test post",
                    [128, 96],
                    LINEAR,
                    wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
                )
                .counted_view(&Default::default())
            });
            (Vec::new(), Some(view.clone()))
        }
    }
    let (cam, channels) = orbiting_camera();
    let doc = stamped(
        &[
            ("cam", cam),
            (
                "box",
                json!({"kind": "mark.box@1", "params": {"size": 1, "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, 0.5, 0]}}),
            ),
        ],
        channels,
    );
    for (what, mut post) in [
        (
            "its own target",
            Hands {
                own: true,
                made: None,
            },
        ),
        (
            "the geometry's",
            Hands {
                own: false,
                made: None,
            },
        ),
    ] {
        for (n, made) in played(&doc, Some(&mut post), |_, _| {}).iter().enumerate() {
            assert_eq!(
                made.bind_groups,
                0,
                "handing {what}, frame {}: bind groups made",
                n + 1
            );
        }
    }
}

/// wgpu stages each queue write in a buffer of its own, so the records a frame moves go in
/// one write per run of neighbours, as a whole prepare's do.
#[test]
fn a_frame_that_moves_neighbouring_records_writes_them_in_one_write() {
    let slide = |id: &str| {
        (
            format!("slide-{id}"),
            json!({"target": format!("items/{id}/at/pos/1"), "type": "f32", "keys": {"k0": {"t": "0s", "value": 0.5, "interp": "linear"}, "k1": {"t": "60s", "value": 5, "interp": "linear"}}}),
        )
    };
    let part = |x: f64| json!({"kind": "mark.box@1", "params": {"size": 1, "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [x, 0.5, 0.0]}});
    let ids = ["a", "b", "c", "d"];
    let channels: serde_json::Map<String, serde_json::Value> =
        ids.iter().map(|id| slide(id)).collect();
    let mut items = vec![("cam", orbiting_camera().0)];
    items.extend(
        ids.iter()
            .enumerate()
            .map(|(k, id)| (*id, part(k as f64 * 2.0 - 3.0))),
    );
    let doc = stamped(&items, serde_json::Value::Object(channels));
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let device = gpu.device();
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap();
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
    let moved = frames
        .moved()
        .expect("transforms stay on the fast path")
        .to_vec();
    assert_eq!(moved.len(), 4, "the four sliding boxes: {moved:?}");
    let mut playing = Renderer::new(&device, Planted::default());
    frames
        .at(0, [128, 96], &Default::default(), &mut labels)
        .unwrap();
    playing.prepare(&device, frames.scene(), &look);
    for n in [1i64, 17, 600] {
        frames
            .at(
                n * 705_600_000 / 60,
                [128, 96],
                &Default::default(),
                &mut labels,
            )
            .unwrap();
        let made = counted(&device, || {
            playing.prepare_moved(&device, frames.scene(), &look, &moved)
        });
        assert_eq!(
            playing.counts().instances_written,
            4,
            "frame {n}: the four moved records"
        );
        assert_eq!(made.writes, 1, "frame {n}: queue writes");
        let mut whole = Renderer::new(&device, Planted::default());
        whole.prepare(&device, frames.scene(), &look);
        assert_eq!(records(&playing), records(&whole), "frame {n}");
    }
}

#[test]
fn the_renderers_srgb_decodes_are_the_cores_for_every_code() {
    let codes: Vec<u8> = (0..=255u8).collect();
    let frame = deep_canvas_scene3d::light::Texels {
        format: "rgba8".into(),
        size: [256, 1],
        mips: 1,
        data: std::sync::Arc::new(codes.iter().flat_map(|&c| [c, c, c, 255]).collect()),
    };
    let sky = backdrop::equirect(&frame);
    for c in codes {
        let core = deep_canvas::color::srgb_decode(f64::from(c) / 255.0);
        assert_eq!(
            decode(c).to_bits(),
            core.to_bits(),
            "lib.rs decode at code {c}"
        );
        let texel = sky.rgb[usize::from(c)][0];
        assert_eq!(
            texel.to_bits(),
            (core as f32).to_bits(),
            "backdrop.rs equirect at code {c}"
        );
    }
}

#[test]
fn a_contact_shadows_frame_after_ao_turns_off_or_on_draws_as_a_fresh_renderers() {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let grey = json!({"kind": "material@1", "params": {"base_color": [0.6, 0.6, 0.6, 1], "roughness": 0.8}});
    let mut doc = stamped(
        &[
            (
                "cam",
                json!({"kind": "camera@1", "params": {"projection": "perspective", "target": [0, 0.4, 0], "orbit": {"azimuth": 0, "elevation": 22, "distance": 5}, "fov": 50, "near": 0.1, "far": 200}}),
            ),
            (
                "sky",
                json!({"kind": "sky@1", "params": {"top": [0.25, 0.35, 0.55, 1], "low": [0.55, 0.55, 0.55, 1], "ambient_top": [0.45, 0.45, 0.45], "ambient_low": [0.3, 0.3, 0.3]}}),
            ),
            (
                "sun",
                json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": true}, "at": {"rot": [-38, 30, 0]}}),
            ),
            ("grey", grey),
            (
                "floor",
                json!({"kind": "mark.box@1", "params": {"size": [20, 0.1, 20]}, "at": {"pos": [0, -0.05, 0]}, "material": "grey"}),
            ),
            (
                "crate",
                json!({"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "at": {"pos": [0, 0.5, 0]}, "material": "grey"}),
            ),
            (
                "cube",
                json!({"kind": "mark.box@1", "params": {"size": [0.3, 0.3, 0.3]}, "at": {"pos": [0.9, 0.15, 0.6]}, "material": "grey"}),
            ),
        ],
        json!({"turn": {"target": "items/cam/params/orbit/azimuth", "type": "f32", "keys": {"k0": {"t": "0s", "value": 0, "interp": "linear"}, "k1": {"t": "60s", "value": 360, "interp": "linear"}}}}),
    );
    doc["light_policy"] = json!({"contact": {"length": 0.3, "samples": 16}});
    let look = |ao: serde_json::Value| {
        Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}, "ao": ao}))
            .unwrap()
    };
    let (on, off) = (look(json!({"samples": 8})), look(json!("none")));
    let draw = |renderer: &mut Renderer, seconds: i64, look: &Look3| {
        let mut labels = Labels::new();
        let mut frames = Frames::new(&doc, look, &mut labels).unwrap();
        frames
            .at(
                seconds * 705_600_000,
                [128, 96],
                &Default::default(),
                &mut labels,
            )
            .unwrap();
        draw_offscreen(&device, renderer, frames.scene(), look, None)
            .expect("the GPU reads the frame back")
    };
    let fresh = |seconds: i64, look: &Look3| {
        draw(
            &mut Renderer::new(&device, Planted::default()),
            seconds,
            look,
        )
    };
    let mut turning = Renderer::new(&device, Planted::default());
    draw(&mut turning, 0, &on);
    for (seconds, look, what) in [(5, &off, "ao turned off"), (10, &on, "ao turned on")] {
        assert!(
            draw(&mut turning, seconds, look) == fresh(seconds, look),
            "the frame at {seconds} s after {what} under a contact shadow differs from a fresh renderer's"
        );
    }
    let raised = device.take_raised();
    assert!(raised.is_empty(), "the device raised: {raised:?}");
}

fn image_operator_scene(images: usize) -> serde_json::Value {
    let mut inputs = serde_json::Map::new();
    let mut steps = serde_json::Map::new();
    steps.insert("uv".into(), json!({"op": "uv0@1", "args": {}}));
    let mut out = "c".to_string();
    steps.insert(
        "c".into(),
        json!({"op": "const@1", "args": {"value": [1, 0, 1], "type": "vec3"}}),
    );
    for k in 0..images {
        inputs.insert(
            format!("img{k}"),
            json!({"type": "texture", "from": {"texture": format!("{k:064x}")}}),
        );
        steps.insert(
            format!("s{k}"),
            json!({"op": "sample@1", "args": {"tex": format!("img{k}"), "uv": "uv"}}),
        );
        steps.insert(
            format!("r{k}"),
            json!({"op": "split@1", "args": {"x": format!("s{k}"), "pick": "x"}}),
        );
        steps.insert(format!("v{k}"), json!({"op": "compose@1", "args": {"x": format!("r{k}"), "y": format!("r{k}"), "z": format!("r{k}")}}));
        steps.insert(
            format!("a{k}"),
            json!({"op": "add@1", "args": {"a": out, "b": format!("v{k}")}}),
        );
        out = format!("a{k}");
    }
    stamped(
        &[
            (
                "cam",
                json!({"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, 20], "target": [0, 0, 0], "view_width": 1.28, "near": 0.1, "far": 100}}),
            ),
            (
                "imageop",
                json!({"kind": "gpu.material@1", "params": {"kind": "material", "origin": "composed", "about": "images", "inputs": inputs, "steps": steps, "outputs": {"base_color": out}, "cost": {"ns_per_px": 50}}}),
            ),
            (
                "facem",
                json!({"kind": "material@1", "params": {"base_color": [1, 1, 1, 1], "unlit": true, "op": "imageop"}}),
            ),
            (
                "face",
                json!({"kind": "mark.box@1", "params": {"size": [0.64, 0.64, 0.02]}, "at": {"pos": [0, 0, 0]}, "material": "facem"}),
            ),
        ],
        json!({}),
    )
}

#[test]
fn an_operator_past_the_devices_sampled_textures_is_refused_by_count_and_one_within_them_compiles()
{
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let device = gpu.device();
    assert_eq!(
        device.device.limits().max_sampled_textures_per_shader_stage,
        16
    );
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap();
    let refusals = |images: usize| {
        let doc = image_operator_scene(images);
        let mut labels = Labels::new();
        let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
        frames
            .at(0, [128, 96], &Default::default(), &mut labels)
            .unwrap();
        let solid = frames
            .scene()
            .layers
            .iter()
            .flat_map(|l| &l.solids)
            .find(|s| s.op.is_some());
        let bindings = solid.and_then(|s| fragment_bindings(s.op.as_ref()?));
        let mut renderer = Renderer::new(&device, Planted::default());
        renderer.prepare(&device, frames.scene(), &look);
        (
            bindings,
            renderer.counts().operators_refused.clone(),
            device.take_raised(),
        )
    };
    let (none, refused, raised) = refusals(0);
    assert_eq!(
        none,
        Some(FragmentBindings {
            sampled_textures: 16,
            storage_buffers: 8
        })
    );
    assert!(
        refused.is_empty() && raised.is_empty(),
        "no image: {refused:?} {raised:?}"
    );
    let (one, refused, raised) = refusals(1);
    assert_eq!(
        one,
        Some(FragmentBindings {
            sampled_textures: 17,
            storage_buffers: 8
        })
    );
    assert_eq!(
        refused,
        vec![("imageop".to_string(), "its fragment stage binds 17 sampled textures and 8 storage buffers with the scene's, past the device's 16 and 8".to_string())]
    );
    assert!(raised.is_empty(), "the device raised: {raised:?}");
}

fn built(kind: &str, params: serde_json::Value) -> deep_canvas_scene3d::geom::Mesh {
    let doc = json!({"items": {}});
    let ctx = deep_canvas_scene3d::builders::Ctx {
        id: "it",
        doc: &doc,
        plants: Default::default(),
        outlines: &[],
        planted: None,
        pool: None,
    };
    deep_canvas_scene3d::builders::build(kind, &params, &ctx).expect("the mesh builds")
}

fn camera(eye: [f64; 3]) -> deep_canvas_scene3d::scene::Camera {
    let unit = |v: [f64; 3]| {
        let l = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
        v.map(|x| x / l)
    };
    let cross = |a: [f64; 3], b: [f64; 3]| {
        [
            a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0],
        ]
    };
    let forward = unit(eye.map(|x| -x));
    let right = unit(cross(forward, [0.0, 1.0, 0.0]));
    deep_canvas_scene3d::scene::Camera {
        size: [1280.0, 800.0],
        eye,
        target: [0.0; 3],
        right,
        up: cross(right, forward),
        forward,
        perspective: true,
        scale: 1400.0,
        centre: [640.0, 400.0],
        roll: [1.0, 0.0],
        near: 0.01,
        far: 0.0,
        leaves_out: None,
    }
}

#[test]
fn a_point_the_cover_finds_covered_is_one_some_triangle_covers() {
    let meshes = [
        built(
            "lathe@1",
            json!({"outline": [[0, 0], [0.4, 0], [0.4, 0.9], [0.45, 1.0], [0.3, 1.0], [0.3, 0.05], [0, 0.05]], "segments": 40}),
        ),
        built("ball@1", json!({"radius": 0.5, "segments": 24})),
        built("slab@1", json!({"size": [1.0, 0.2, 0.6]})),
    ];
    let mut seed = 0x2545_f491_4f6c_dd1du64;
    let mut next = || {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        (seed >> 11) as f64 / (1u64 << 53) as f64
    };
    for mesh in &meshes {
        for eye in [[2.0, 1.5, 3.0], [0.0, 4.0, 0.1], [-3.0, -0.5, 1.0]] {
            let cam = camera(eye);
            let proj = |p: [f64; 3]| {
                let d = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
                let dot = |a: [f64; 3]| d[0] * a[0] + d[1] * a[1] + d[2] * a[2];
                let k = cam.scale / dot(cam.forward);
                [dot(cam.right) * k, dot(cam.up) * k]
            };
            let flat: Vec<[[f64; 2]; 3]> = (mesh.indices.as_chunks::<3>().0)
                .iter()
                .map(|t| t.map(|i| proj(mesh.positions[i as usize])))
                .collect();
            let cover = outlines::Cover::of(&flat);
            let (mut hits, mut misses) = (0, 0);
            for _ in 0..4000 {
                let q = [next() * 1200.0 - 600.0, next() * 1200.0 - 600.0];
                let all = flat.iter().any(|t| outlines::inside(t, q));
                let near = cover
                    .near(q)
                    .any(|t| outlines::inside(&flat[t as usize], q));
                assert_eq!(near, all, "{q:?} from {eye:?}");
                if all {
                    hits += 1
                } else {
                    misses += 1
                }
            }
            assert!(
                hits > 100 && misses > 100,
                "the points miss the mesh: {hits} {misses}"
            );
        }
    }
}

#[test]
fn a_fine_meshs_contour_takes_a_frames_share_of_time() {
    let mesh = built("ball@1", json!({"radius": 0.5, "segments": 512}));
    let model = [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
    ];
    let cam = camera([1.2, 0.8, 1.5]);
    let start = std::time::Instant::now();
    let edges = outlines::contour(&mesh, &model, &cam);
    let took = start.elapsed();
    eprintln!(
        "contour of {} triangles: {} edges in {took:?}",
        mesh.triangles(),
        edges.len()
    );
    assert!(
        edges.len() >= 200,
        "the ball's outline has {} edges",
        edges.len()
    );
    assert!(
        took < std::time::Duration::from_millis(600),
        "the contour took {took:?}"
    );
}

#[test]
fn a_capped_view_compiles_fog_only_when_needed_and_seeks_back_to_clear_air() {
    let gpu = Gpu::open(Backend::Gpu).unwrap();
    let device = gpu.device();
    let look = Look3::read(&json!({"roles":{"accent":"#1aa3c8","ground":"#000000"}})).unwrap();
    let (camera, channels) = orbiting_camera();
    let doc = stamped(
        &[
            ("cam", camera),
            (
                "sky",
                json!({"kind":"sky@1","params":{"top":[0.3,0.4,0.5,1],"low":[0.4,0.5,0.6,1]}}),
            ),
            (
                "body",
                json!({"kind":"mark.box@1","params":{"size":3,"paint":{"fill":{"role":"accent"}}}}),
            ),
            (
                "cut",
                json!({"kind":"cutaway@1","params":{"applies_to":["body"],"cap":{"role":"accent"},"class":"document","planes":[{"normal":[0,0,1],"offset":0}]}}),
            ),
        ],
        channels,
    );
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
    frames
        .at(0, [128, 96], &Default::default(), &mut labels)
        .unwrap();
    let scene = frames.scene();
    let mut mist = scene.clone();
    mist.sky.as_mut().unwrap().fog_density = 0.2;
    let mut renderer = Renderer::new(&device, Planted::default());
    let draw = |r: &mut Renderer, s: &Scene| draw_offscreen(&device, r, s, &look, None).unwrap();
    let clear = draw(&mut renderer, scene);
    let fogged = draw(&mut renderer, &mist);
    assert!(clear != fogged);
    assert!(fogged == draw(&mut Renderer::new(&device, Planted::default()), &mist));
    let built = renderer.pipelines();
    assert!(clear == draw(&mut renderer, scene));
    assert_eq!(renderer.pipelines(), built);
    assert!(device.take_raised().is_empty());
    assert!(renderer.compiled_names().contains(&"scene3d.cut"));
    assert!(renderer.compiled_names().contains(&"scene3d.cut_clear"));
}

#[test]
fn an_outlined_mesh_follows_the_eye_the_solid_and_its_shape_on_seek() {
    let gpu = Gpu::open(Backend::Noop).unwrap();
    let device = gpu.device();
    let look = Look3::read(&json!({"roles":{"accent":"#186493","ground":"#000000"}})).unwrap();
    let (cam, channels) = orbiting_camera();
    let doc = stamped(
        &[
            ("cam", cam),
            (
                "book",
                json!({"kind":"mark.box@1","params":{"size":1,"paint":{"fill":{"role":"accent"}}}}),
            ),
        ],
        channels,
    );
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
    frames
        .at(0, [128, 96], &Default::default(), &mut labels)
        .unwrap();
    let mut view = frames.scene().clone();
    let mut renderer = Renderer::new(&device, Planted::default());
    let mut outputs = Vec::new();
    for (eye, x, width) in [
        ([3., 2., 4.], 0., 1.0_f64),
        ([-3., 2., 4.], 0., 1.),
        ([-3., 2., 4.], 0.5, 1.),
        ([-3., 2., 4.], 0.5, 2.),
        ([3., 2., 4.], 0., 1.0_f64),
    ] {
        view.camera = camera(eye);
        let s = view
            .layers
            .iter_mut()
            .flat_map(|l| &mut l.solids)
            .next()
            .unwrap();
        s.mesh = Some(std::sync::Arc::new(built(
            "slab@1",
            json!({"size":[width,0.2,0.6]}),
        )));
        s.shape = Shape::Built(width.to_bits());
        s.model[0][3] = x;
        s.stroke = Some(deep_canvas_scene3d::scene::Stroke {
            color: [10, 11, 12],
            width: 2.,
            exact: false,
        });
        renderer.prepare_outlines(&device, &view);
        let mut fresh = Renderer::new(&device, Planted::default());
        fresh.prepare_outlines(&device, &view);
        let edges = renderer.outlines.strokes.records.clone();
        assert!(!edges.is_empty());
        assert!(edges == fresh.outlines.strokes.records);
        assert!(outputs.last() != Some(&edges));
        outputs.push(edges);
    }
    assert!(outputs[0] == outputs[4]);
}

#[test]
fn a_capped_view_switches_shadow_filters_and_seeks_back_without_compiling_again() {
    let gpu = Gpu::open(Backend::Gpu).unwrap();
    let device = gpu.device();
    let look = Look3::read(&json!({"roles":{"accent":"#186493","ground":"#000000"}})).unwrap();
    let (camera, channels) = orbiting_camera();
    let doc = stamped(
        &[
            ("cam", camera),
            (
                "sun",
                json!({"kind":"light.sun@1","at":{"rot":[-40,30,0]},"params":{"angle":8,"shadow":true,"illuminance":3,"color":[1,1,1]}}),
            ),
            (
                "clay",
                json!({"kind":"material@1","params":{"base_color":[0.8,0.8,0.8,1],"roughness":0.8}}),
            ),
            (
                "floor",
                json!({"kind":"mark.box@1","params":{"size":[20,0.1,20]},"material":"clay"}),
            ),
            (
                "block",
                json!({"kind":"mark.box@1","at":{"pos":[0,1.6,0]},"params":{"size":3},"material":"clay"}),
            ),
            (
                "cut",
                json!({"kind":"cutaway@1","params":{"applies_to":["block"],"cap":{"role":"accent"},"class":"document","planes":[{"normal":[0,0,1],"offset":0}]}}),
            ),
        ],
        channels,
    );
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
    frames
        .at(0, [128, 96], &Default::default(), &mut labels)
        .unwrap();
    let scene = frames.scene();
    let mut renderer = Renderer::new(&device, Planted::default());
    let draw = |r: &mut Renderer, s: &Scene| draw_offscreen(&device, r, s, &look, None).unwrap();
    let tent = draw(&mut renderer, scene);
    let mut wide = scene.clone();
    wide.shadowing.soft = deep_canvas_scene3d::light::Shadowing::named().soft;
    for pcss in [true, false] {
        wide.shadowing.soft.as_mut().unwrap().pcss = pcss;
        let filtered = draw(&mut renderer, &wide);
        assert!(filtered != tent);
        assert!(filtered == draw(&mut Renderer::new(&device, Planted::default()), &wide));
        let built = renderer.pipelines();
        assert!(tent == draw(&mut renderer, scene));
        assert_eq!(renderer.pipelines(), built);
    }
    assert!(device.take_raised().is_empty());
    assert!(renderer.compiled_names().contains(&"scene3d.cut"));
    assert!(renderer.compiled_names().contains(&"scene3d.cut_clear"));
}

#[test]
fn a_capped_cutaway_leaves_the_solids_it_does_not_reach_as_they_draw_without_it() {
    let gpu = Gpu::open(Backend::Gpu).unwrap();
    let device = gpu.device();
    let look = Look3::read(&json!({"roles":{"accent":"#1aa3c8","ground":"#000000"}})).unwrap();
    let (camera, channels) = orbiting_camera();
    let flat = |color: [f64; 3], mode: &str| json!({"kind":"material@1","params":{"base_color":color,"unlit":true,"alpha_mode":mode}});
    let turned = |size: f64, turn: f64, x: f64, material: &str| json!({"kind":"mark.box@1","at":{"pos":[x,1,0],"rot":[turn,turn,0]},"params":{"size":size},"material":material});
    let doc = stamped(
        &[
            ("cam", camera),
            ("clay", flat([0.9, 0.9, 0.9], "opaque")),
            ("teal", flat([0.0, 0.3, 0.3], "opaque")),
            ("holes", flat([0.9, 0.2, 0.1], "mask")),
            ("one", turned(3.0, 0.0, 0.0, "clay")),
            ("two", turned(3.0, 31.0, 0.4, "teal")),
            ("banded", turned(2.0, 17.0, 3.5, "clay")),
            (
                "leaf",
                json!({"kind":"mark.box@1","at":{"pos":[-3,1,3]},"params":{"size":2},"material":"holes"}),
            ),
            ("away", turned(1.0, 0.0, 400.0, "clay")),
            (
                "cut",
                json!({"kind":"cutaway@1","params":{"applies_to":["away"],"cap":{"role":"accent"},"class":"document","planes":[{"normal":[0,0,1],"offset":0}]}}),
            ),
        ],
        channels,
    );
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
    frames
        .at(0, [128, 96], &Default::default(), &mut labels)
        .unwrap();
    let mut capped = frames.scene().clone();
    for s in &mut capped.layers[0].solids {
        match s.id.as_str() {
            "leaf" => s.alpha = 0.2,
            "banded" => {
                s.mask = Some(deep_canvas_scene3d::lod::Mask {
                    level: 64,
                    lower: false,
                    pair: false,
                });
            }
            _ => {}
        }
    }
    let mut open = capped.clone();
    open.cutaway = None;
    let mut reached = capped.clone();
    for s in &mut reached.layers[0].solids {
        s.cut = true;
    }
    let draw = |s: &Scene| {
        let mut r = Renderer::new(&device, Planted::default());
        draw_offscreen(&device, &mut r, s, &look, None).unwrap()
    };
    let whole = draw(&open);
    assert!(draw(&reached) != whole);
    assert!(draw(&capped) == whole);
    assert!(device.take_raised().is_empty());
}

#[test]
fn a_lamps_shadow_follows_a_cutaway_that_turns_to_another_solid() {
    let gpu = Gpu::open(Backend::Gpu).unwrap();
    let device = gpu.device();
    let look = Look3::read(&json!({"roles":{"accent":"#1aa3c8","ground":"#000000"}})).unwrap();
    let (camera, channels) = orbiting_camera();
    let block = |size: [f64; 3], pos: [f64; 3]| json!({"kind":"mark.box@1","at":{"pos":pos},"params":{"size":size},"material":"clay"});
    let mut doc = stamped(
        &[
            ("cam", camera),
            (
                "clay",
                json!({"kind":"material@1","params":{"base_color":[0.8,0.8,0.8,1]}}),
            ),
            (
                "lamp",
                json!({"kind":"light.spot@1","at":{"pos":[0,6,0],"rot":[-90,0,0]},"params":{"power":2400,"range":50,"inner":30,"outer":50,"shadow":true}}),
            ),
            ("floor", block([12.0, 0.1, 12.0], [0.0, 0.0, 0.0])),
            ("one", block([1.0, 0.2, 2.0], [-1.0, 2.0, 0.0])),
            ("two", block([1.0, 0.2, 2.0], [1.0, 2.0, 0.0])),
            (
                "cut",
                json!({"kind":"cutaway@1","params":{"applies_to":["one"],"class":"document","planes":[{"normal":[0,0,1],"offset":0}]}}),
            ),
        ],
        channels,
    );
    doc["light_policy"] = json!({"shadowed": {"spots": 1, "points": 1}});
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
    frames
        .at(0, [128, 96], &Default::default(), &mut labels)
        .unwrap();
    let cuts_one = frames.scene().clone();
    let mut cuts_two = cuts_one.clone();
    for s in &mut cuts_two.layers[0].solids {
        s.cut = s.id == "two";
    }
    let renderer = || Renderer::new(&device, Planted::default());
    let draw = |r: &mut Renderer, s: &Scene| draw_offscreen(&device, r, s, &look, None).unwrap();
    let mut turning = renderer();
    draw(&mut turning, &cuts_one);
    assert!(
        draw(&mut turning, &cuts_two) == draw(&mut renderer(), &cuts_two),
        "the lamp's shadow is the one it threw before the cutaway turned"
    );
    assert!(device.take_raised().is_empty());
}

#[test]
fn a_capped_cutaway_leaves_the_depth_at_each_pixels_centre_to_a_solid_it_does_not_reach() {
    let gpu = Gpu::open(Backend::Gpu).unwrap();
    let device = gpu.device();
    let look = Look3::read(&json!({"roles":{"accent":"#1aa3c8","ground":"#000000"}})).unwrap();
    let doc = stamped(
        &[
            (
                "cam",
                json!({"kind":"camera@1","params":{"projection":"perspective","target":[0,0,0],"orbit":{"azimuth":30,"elevation":50,"distance":14},"fov":45,"near":0.1,"far":500}}),
            ),
            (
                "floor",
                json!({"kind":"mark.box@1","params":{"size":[200,1,200],"paint":{"fill":{"role":"accent"}}}}),
            ),
            (
                "away",
                json!({"kind":"mark.box@1","at":{"pos":[400,0,0]},"params":{"size":1,"paint":{"fill":{"role":"accent"}}}}),
            ),
            (
                "cut",
                json!({"kind":"cutaway@1","params":{"applies_to":["away"],"cap":{"role":"accent"},"class":"document","planes":[{"normal":[0,1,0],"offset":100}]}}),
            ),
        ],
        json!({}),
    );
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
    frames
        .at(0, [128, 96], &Default::default(), &mut labels)
        .unwrap();
    let depths = |reached: bool| -> Vec<f32> {
        let mut scene = frames.scene().clone();
        for s in &mut scene.layers[0].solids {
            s.cut |= reached;
        }
        let mut r = Renderer::new(&device, Planted::default());
        draw_offscreen(&device, &mut r, &scene, &look, None).unwrap();
        bytemuck::pod_collect_to_vec(&r.read_depth(&device).unwrap())
    };
    let (centres, kept) = (depths(true), depths(false));
    let off = |a: &[f32], b: &[f32]| {
        let apart = a.iter().zip(b).map(|(a, b)| (a / b - 1.0).abs());
        apart.fold(0.0, f32::max)
    };
    assert!(centres.iter().all(|d| *d > 0.0));
    assert!(off(&centres[128..], &centres) > 1e-3);
    assert!(off(&kept, &centres) < 1e-5, "{}", off(&kept, &centres));
}

#[test]
fn a_refitted_outline_cover_only_reports_triangles_of_the_current_solid() {
    let face = [[0.0, 0.0], [1.0, 0.0], [0.0, 1.0]];
    let mut cover = outlines::Cover::of(&[face; 9]);
    for count in [1, 4, 9, 2] {
        cover.refit(&vec![face; count]);
        let mut found = cover.near([0.25, 0.25]).collect::<Vec<_>>();
        found.sort_unstable();
        assert_eq!(found, (0..count as u32).collect::<Vec<_>>());
    }
}

fn video_sky_pre_tone(planted: Planted, frame: deep_canvas_scene3d::light::Texels) -> Vec<f32> {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let asset = "ab".repeat(32);
    let doc = stamped(
        &[
            (
                "cam",
                json!({"kind": "camera@1", "params": {"projection": "perspective", "target": [0, 0, -1], "position": [0, 0, 0], "fov": 50, "near": 0.1, "far": 200}}),
            ),
            (
                "sky",
                json!({"kind": "sky@1", "params": {"background": {"video": {"asset": asset}}}}),
            ),
        ],
        json!({}),
    );
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap();
    let mut labels = Labels::new();
    let program = Frames::compile(&doc).unwrap();
    let none: deep_canvas_scene3d::frames::Reader = std::sync::Arc::new(|_: &str| None);
    let mut frames = Frames::with_program(&doc, program, &look, &mut labels, Some(none)).unwrap();
    frames
        .at(0, [128, 96], &Default::default(), &mut labels)
        .unwrap();
    let mut scene = frames.scene().clone();
    scene
        .texels
        .insert("video:sky".into(), std::sync::Arc::new(frame));
    let mut renderer = Renderer::new(&device, planted);
    draw_offscreen(&device, &mut renderer, &scene, &look, None).expect("the GPU draws");
    let raised = device.take_raised();
    assert!(raised.is_empty(), "the device raised: {raised:?}");
    let bytes = renderer
        .read_pre_tone(&device)
        .expect("the pre-tone target reads back");
    (bytes.as_chunks::<4>().0.iter())
        .map(|b| f32::from_le_bytes(*b))
        .collect()
}

fn flat_rgba32f(value: f32) -> deep_canvas_scene3d::light::Texels {
    let texel: Vec<u8> = [value, value, value, 1.0]
        .iter()
        .flat_map(|v| v.to_le_bytes())
        .collect();
    deep_canvas_scene3d::light::Texels {
        format: "rgba32f".into(),
        size: [16, 8],
        mips: 1,
        data: std::sync::Arc::new(texel.repeat(16 * 8)),
    }
}

#[test]
fn a_float_sky_frame_of_1000_nits_draws_at_1000_over_203_before_the_tone_map() {
    let want = 1000.0 / 203.0;
    let color = video_sky_pre_tone(Planted::default(), flat_rgba32f(want));
    let centre = (48 * 128 + 64) * 4;
    for c in 0..3 {
        let got = color[centre + c];
        assert!(
            ((got - want) / want).abs() < 0.01,
            "channel {c} of the sky's centre pixel reads {got}, not {want}"
        );
    }
}

#[test]
fn the_planted_8_bit_upload_draws_a_1000_nit_sky_at_paper_white_or_below() {
    let planted = Planted {
        hdr_sky_as_srgb8: true,
        ..Planted::default()
    };
    let color = video_sky_pre_tone(planted, flat_rgba32f(1000.0 / 203.0));
    let centre = (48 * 128 + 64) * 4;
    assert!(
        (0..3).all(|c| color[centre + c] <= 1.0 + 1e-3),
        "{:?}",
        &color[centre..centre + 3]
    );
}

#[test]
fn every_float_sky_texel_reads_back_as_written_and_uploads_within_a_half_float_or_clamped_8_bit() {
    let mut seed = 0x2545_f491_4f6c_dd1du64;
    let mut next = || {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        (seed >> 40) as f32 / (1u64 << 24) as f32 * 50.0
    };
    let values: Vec<f32> = (0..4096)
        .map(|_| next())
        .chain([0.0, 1.0e-6, 3.0e-5, 1.0, 4.926, 49.0])
        .collect();
    let data: Vec<u8> = (values.iter())
        .flat_map(|v| [*v, *v * 0.5, *v * 2.0, 1.0])
        .flat_map(f32::to_le_bytes)
        .collect();
    let frame = deep_canvas_scene3d::light::Texels {
        format: "rgba32f".into(),
        size: [values.len() as u32, 1],
        mips: 1,
        data: std::sync::Arc::new(data),
    };
    let sky = backdrop::equirect(&frame);
    for (k, v) in values.iter().enumerate() {
        assert_eq!(
            sky.rgb[k].map(f32::to_bits),
            [*v, v * 0.5, v * 2.0].map(f32::to_bits)
        );
    }
    let (format, texel, bytes) = backdrop::upload(&frame, false);
    assert_eq!((format, texel), (wgpu::TextureFormat::Rgba16Float, 8));
    assert_eq!(bytes.len(), 8 * values.len());
    for (k, v) in values.iter().enumerate() {
        for (c, want) in [*v, v * 0.5, v * 2.0, 1.0].into_iter().enumerate() {
            let at = 8 * k + 2 * c;
            let held = crate::env::f16_to_f32(u16::from_le_bytes([bytes[at], bytes[at + 1]]));
            assert!(
                (held - want).abs() <= want * 4.9e-4 + 3.0e-8,
                "{held} for {want}"
            );
        }
    }
    let (format, texel, bytes) = backdrop::upload(&frame, true);
    assert_eq!((format, texel), (wgpu::TextureFormat::Rgba8UnormSrgb, 4));
    for (k, v) in values.iter().enumerate() {
        let want = |x: f32| {
            (deep_canvas::color::srgb_encode(f64::from(x).clamp(0.0, 1.0)) * 255.0).round() as u8
        };
        assert_eq!(
            bytes[4 * k..4 * k + 4],
            [want(*v), want(v * 0.5), want(v * 2.0), 255]
        );
    }
}

fn leaving_out(
    names: &[&str],
    items: &[(&str, serde_json::Value)],
) -> (Renderer, Option<Renderer>) {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let device = gpu.device();
    let look = Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap();
    let (mut cam, _) = orbiting_camera();
    cam["params"]["leaves_out"] = json!(names);
    let slide = json!({"slide": {"target": "items/slider/at/pos/0", "type": "f32", "keys": {"k0": {"t": "0s", "value": -2, "interp": "linear"}, "k1": {"t": "60s", "value": 2, "interp": "linear"}}}});
    let doc = stamped(&[&[("cam", cam)], items].concat(), slide);
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look, &mut labels).unwrap();
    let moved = frames.moved().map(<[_]>::to_vec);
    let mut at = |t: i64| {
        let frame = frames.at(t, [128, 96], &Default::default(), &mut labels);
        frame.unwrap().clone()
    };
    let (first, later) = (at(0), at(705_600_000));
    let mut whole = Renderer::new(&device, Planted::default());
    whole.prepare(&device, &later, &look);
    let playing = moved.map(|moved| {
        let mut playing = Renderer::new(&device, Planted::default());
        playing.prepare(&device, &first, &look);
        playing.prepare_moved(&device, &later, &look, &moved);
        playing
    });
    (whole, playing)
}

fn slab(x: f64) -> serde_json::Value {
    json!({"kind": "mark.box@1", "params": {"size": 1, "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [x, 0.5, 0]}})
}

#[test]
fn a_camera_draws_no_mark_it_leaves_out() {
    const BRICKS: usize = deep_canvas_scene3d::cut::GPU_CULLED_ABOVE + 1;
    let paint = json!({"fill": {"role": "accent"}});
    let mut pane = slab(2.0);
    pane["material"] = json!("glass");
    let mut brick = slab(0.0);
    brick["visible"] = json!(false);
    let pos: Vec<[f64; 3]> = (0..BRICKS).map(|k| [k as f64 * 0.01, 1.0, -4.0]).collect();
    let items = [
        (
            "glass",
            json!({"kind": "material@1", "params": {"base_color": [1, 1, 1, 1], "transmission": 1, "ior": 1.5}}),
        ),
        (
            "sky",
            json!({"kind": "sky@1", "params": {"top": [0.5, 0.8, 1.5, 1], "low": [1.3, 1.2, 1.1, 1]}}),
        ),
        ("slider", slab(-2.0)),
        ("stays", slab(0.0)),
        ("pane", pane),
        ("brick", brick),
        (
            "bricks",
            json!({"kind": "instance@1", "params": {"of": ["brick"], "ids": (0..BRICKS).collect::<Vec<_>>(), "proto": vec![0; BRICKS], "pos": pos}}),
        ),
        (
            "wire",
            json!({"kind": "mark.line@1", "params": {"points": [[-2, 2, 0], [2, 2, 0]], "width": 2, "paint": paint}}),
        ),
        (
            "dot",
            json!({"kind": "mark.point@1", "params": {"size": 4, "paint": paint}, "at": {"pos": [0, 3, 0]}}),
        ),
        (
            "word",
            json!({"kind": "mark.text@1", "params": {"text": "a", "size": 0.3, "size_space": "world", "paint": paint}, "at": {"pos": [0, 2, 0]}}),
        ),
        (
            "puff",
            json!({"kind": "puff@1", "params": {"radius": 2, "aspect": 1.6, "density": 1, "bright": 1, "seed": 0}, "at": {"pos": [0, 5, 0]}}),
        ),
    ];
    let drawn = |names: &[&str]| {
        let (r, _) = leaving_out(names, &items);
        let b = &r.batches["main"];
        let held = |sets: &BTreeMap<SetKey, Set>| sets.values().map(|s| s.count).sum::<usize>();
        let clear = b.clear_draws.iter().filter(|d| d.1 != left_out::KIND);
        let culled = r
            .counts
            .indirect
            .iter()
            .filter(|(_, view, _)| view == "view");
        [
            held(&b.solids),
            held(&b.casters),
            clear.count(),
            culled.count(),
            b.lines.count,
            b.points.count,
            b.labels.count,
            r.puffs.iter().count(),
            r.sky_draw().iter().count(),
        ]
    };
    assert_eq!(drawn(&[]), [2 + BRICKS, 0, 1, 1, 1, 1, 1, 1, 1]);
    let names = [
        "slider", "pane", "bricks", "wire", "dot", "word", "puff", "sky",
    ];
    assert_eq!(drawn(&names), [1, 1 + BRICKS, 0, 0, 0, 0, 0, 0, 0]);
}

#[test]
fn a_solid_its_camera_leaves_out_casts_from_where_it_moved() {
    let items = [("slider", slab(-2.0)), ("stays", slab(0.0))];
    let (whole, playing) = leaving_out(&["slider"], &items);
    let playing = playing.expect("a slide stays on the fast path");
    let casters = |r: &Renderer| {
        let sets = r.batches["main"].casters.values();
        sets.map(|s| s.records.clone()).collect::<Vec<_>>()
    };
    assert_eq!(casters(&playing), casters(&whole));
}
