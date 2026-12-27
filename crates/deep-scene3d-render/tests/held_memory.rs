//! Canvas primitives, Frame budget: GPU memory per window, measured on the device. A renderer
//! holds what the scene it draws needs. The device's size counts every renderer the process
//! holds, so these tests are in a file of their own and take turns.

use std::sync::Mutex;

use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_canvas_scene3d::volume::{Data, Dtype, Grid, Kind, Smoke, Stop, Volume};
use deep_gpu::counted::CountedView;
use deep_gpu::device::{Backend, Device, Gpu};
use deep_gpu::encode::Job;
use deep_scene3d_render::{draw_offscreen, Planted, Post, PostFrame, Renderer};
use serde_json::{json, Value};

static TURN: Mutex<()> = Mutex::new(());
const MIB: u64 = 1 << 20;

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap()
}

/// A floor and a box under a sun at 128 × 96, with `more` items beside them.
fn scene(shadow: bool, floor: Value, more: &[(&str, Value)]) -> Scene {
    let mut items = vec![
        (
            "cam",
            json!({"kind": "camera@1", "params": {"projection": "perspective", "target": [0, 0.8, 0], "orbit": {"azimuth": 30, "elevation": 20, "distance": 14}, "fov": 45, "near": 0.1, "far": 500}}),
        ),
        (
            "sun",
            json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": shadow}, "at": {"rot": [-45, 30, 0]}}),
        ),
        ("floor", floor),
    ];
    items.extend(more.iter().cloned());
    let items: serde_json::Map<String, Value> = (items.into_iter().enumerate())
        .map(|(k, (id, mut item))| {
            item["id"] = json!(id);
            item["name"] = json!(id);
            item["order"] = json!(format!("a{k:03}"));
            item["layer"] = json!("main");
            (id.to_string(), item)
        })
        .collect();
    // A point light casts only where the policy shadows one.
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "size": [128, 96], "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "light_policy": {"shadowed": {"points": 1}},
        "items": items,
    });
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look(), &mut labels).unwrap();
    frames
        .at(0, [128, 96], &Default::default(), &mut labels)
        .unwrap();
    frames.scene().clone()
}

/// A floor and a box of materials: with `rich`, the sun casts through its cascades, the floor is
/// a mirror, a point light casts and a label draws.
fn lit(rich: bool) -> Scene {
    lit_beside(rich, Vec::new())
}

fn lit_beside(rich: bool, others: Vec<(&str, Value)>) -> Scene {
    let mut floor = json!({"base_color": [0.05, 0.05, 0.06, 1], "metallic": 0, "roughness": 0.2});
    if rich {
        floor["mirror"] = json!({"strength": 1, "blur": 0, "plane": "floor"});
    }
    let mut more = vec![
        ("floor_mat", json!({"kind": "material@1", "params": floor})),
        (
            "box_mat",
            json!({"kind": "material@1", "params": {"base_color": [0.7, 0.45, 0.3, 1], "roughness": 0.6}}),
        ),
        (
            "box",
            json!({"kind": "mark.box@1", "params": {"size": [0.7, 0.7, 0.7]}, "at": {"pos": [3, 0.35, 0]}, "material": "box_mat"}),
        ),
    ];
    if rich {
        more.push((
            "lamp",
            json!({"kind": "light.point@1", "params": {"power": 40, "radius": 0.05, "color": [1, 0.9, 0.8], "shadow": true}, "at": {"pos": [0.8, 2.6, -1]}}),
        ));
        more.push(("tag", tag()));
    }
    more.extend(others);
    let floor = json!({"kind": "plate@1", "params": {"grid": [1, 1], "size": [40, 40]}, "at": {"pos": [0, 0, 0]}, "material": "floor_mat"});
    scene(rich, floor, &more)
}

fn water() -> Value {
    json!({"kind": "material@1", "params": {"base_color": [0.1, 0.3, 0.4, 1], "roughness": 0.05, "water": {}}})
}

fn lake(height: f64) -> Value {
    json!({"kind": "plate@1", "params": {"grid": [16, 16], "size": [40, 40]}, "at": {"pos": [0, height, 0]}, "material": "water"})
}

fn pond(x: f64) -> Scene {
    let block = json!({"kind": "mark.box@1", "params": {"size": [3, 3, 3], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [x, -1, 0]}});
    scene(false, lake(0.0), &[("water", water()), ("block", block)])
}

fn tag() -> Value {
    json!({"kind": "mark.text@1", "params": {"text": "Block", "size": 0.3, "size_space": "world", "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [-1, 1.4, 0]}})
}

fn sliced_grid() -> Volume {
    let stop = |at| Stop {
        at,
        role: "accent".into(),
        rgb: [0.1, 0.6, 0.8],
        opacity: 1.0,
    };
    let values = Grid {
        sha: "grid".into(),
        values: [0.0, 0.2, 0.4, 0.6, 0.5, 0.7, 0.9, 1.0].into(),
        range: [0.0, 1.0],
    };
    Volume {
        id: "grid".into(),
        kind: Kind::Data(Data {
            grid: "grid".into(),
            dims: [2; 3],
            dtype: Dtype::F32,
            size: [2.0; 3],
            window: [0.0, 1.0],
            ramp: vec![stop(0.0), stop(1.0)],
            steps: 8,
            slice_planes: vec![([0.0, 0.0, 1.0], 0.0)],
            max: false,
            values: Some(values.into()),
        }),
        fallback: None,
        center: [0.0, 1.0, 0.0],
        axes: [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]],
        optics: None,
        proof: None,
    }
}

fn still_smoke() -> Volume {
    let values = Grid {
        sha: "smoke".into(),
        values: [0.0, 0.2, 0.4, 0.6, 0.5, 0.7, 0.9, 1.0].into(),
        range: [0.0, 1.0],
    };
    let smoke = Smoke {
        grid: "smoke".into(),
        dims: Some([2; 3]),
        size: [2.0; 3],
        density: 1.0,
        emission: None,
        steps: 8,
        values: Some(values.into()),
    };
    Volume {
        id: "smoke".into(),
        kind: Kind::Smoke(smoke),
        ..sliced_grid()
    }
}

/// A post module that reads the key light's map when told to, and draws nothing.
struct Reads(bool);
impl Post for Reads {
    fn shadows(&self) -> bool {
        self.0
    }
    fn jobs(
        &mut self,
        _: &Device,
        _: &PostFrame<'_>,
    ) -> (Vec<(String, Job)>, Option<wgpu::TextureView>) {
        (Vec::new(), None)
    }
}

struct HandsBack;
impl Post for HandsBack {
    fn shadows(&self) -> bool {
        false
    }
    fn jobs(
        &mut self,
        device: &Device,
        frame: &PostFrame<'_>,
    ) -> (Vec<(String, Job)>, Option<wgpu::TextureView>) {
        let linear = frame.linear.texture().clone();
        let own = device.device.create_texture(&wgpu::TextureDescriptor {
            label: Some("handed back"),
            size: linear.size(),
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: linear.format(),
            usage: wgpu::TextureUsages::COPY_DST | wgpu::TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
        });
        let view = own.counted_view(&Default::default());
        let copied: Job = Box::new(move |encoder| {
            let (from, into) = (linear.as_image_copy(), own.as_image_copy());
            encoder.copy_texture_to_texture(from, into, linear.size());
        });
        (vec![("handed back".into(), copied)], Some(view))
    }
}

/// What a renderer holds on the device once it has drawn `frames` in turn, each with a post
/// module that reads the key light's map or not.
fn held(device: &Device, frames: &[(&Scene, bool)]) -> u64 {
    let size = || {
        deep_gpu::memory::drain(device);
        deep_gpu::memory::allocated(device).expect("Metal reports what it holds")
    };
    let before = size();
    let mut renderer = Renderer::new(device, Planted::default());
    for (scene, reads) in frames {
        draw_offscreen(
            device,
            &mut renderer,
            scene,
            &look(),
            Some(&mut Reads(*reads)),
        )
        .expect("a frame");
    }
    size().saturating_sub(before)
}

fn settled(device: &Device) -> u64 {
    deep_gpu::side::settle();
    deep_gpu::memory::drain(device);
    deep_gpu::memory::allocated(device).expect("Metal reports what it holds")
}

fn mib(bytes: u64) -> f64 {
    bytes as f64 / MIB as f64
}

/// A renderer that drew a cascaded sun, a mirror, a casting point light and a label holds, once
/// its scene has none of them, what a renderer that never drew them holds; and when they come
/// back it draws them as its first frame would.
#[test]
#[cfg_attr(
    not(target_os = "macos"),
    ignore = "INCONCLUSIVE (platform): needs Metal, whose device reports what it holds; off macOS deep_gpu::memory::allocated reads nothing"
)]
fn a_scene_that_stopped_using_them_holds_none_of_their_memory() {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let (rich, plain) = (lit(true), lit(false));
    assert!(
        rich.cascaded() && rich.mirror.is_some() && !rich.layers[0].labels.is_empty(),
        "the first scene casts through cascades, holds a mirror and draws a label"
    );
    assert!(!plain.cascaded() && plain.mirror.is_none());
    // What comes back draws as a renderer's first frame does.
    let mut renderer = Renderer::new(&device, Planted::default());
    for (n, scene) in [&rich, &plain, &rich].into_iter().enumerate() {
        let drawn = draw_offscreen(&device, &mut renderer, scene, &look(), None);
        assert_eq!(
            renderer.counts().local_maps.len(),
            usize::from(n != 1),
            "frame {n}: the lamp's map"
        );
        let mut first = Renderer::new(&device, Planted::default());
        assert!(
            drawn.is_some() && drawn == draw_offscreen(&device, &mut first, scene, &look(), None),
            "frame {n}: other pixels than a renderer that starts at it"
        );
    }
    drop(renderer);
    let never = held(&device, &[(&plain, false), (&plain, false)]);
    let once = held(&device, &[(&rich, false), (&plain, false), (&plain, false)]);
    assert!(
        once <= never + 4 * MIB,
        "after a cascaded sun, a mirror, a lamp and a label the renderer holds {:.1} MiB, {:.1} MiB without them",
        mib(once),
        mib(never)
    );
    let raised = device.take_raised();
    assert!(raised.is_empty(), "the device raised: {raised:?}");
}

#[test]
#[cfg_attr(
    not(target_os = "macos"),
    ignore = "INCONCLUSIVE (platform): needs Metal, whose device reports what it holds; off macOS deep_gpu::memory::allocated reads nothing"
)]
fn a_sun_that_stops_casting_leaves_no_map_behind() {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let clay = json!({"kind": "material@1", "params": {"base_color": [0.7, 0.45, 0.3, 1]}});
    let block = json!({"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "at": {"pos": [0, 0.5, 0]}, "material": "clay"});
    let floor = json!({"kind": "plate@1", "params": {"grid": [1, 1], "size": [40, 40]}, "at": {"pos": [0, 0, 0]}, "material": "clay"});
    let under = |casts| {
        scene(
            casts,
            floor.clone(),
            &[("clay", clay.clone()), ("block", block.clone())],
        )
    };
    let (casting, plain) = (under(true), under(false));
    assert!(casting.cascaded() && !plain.cascaded());
    held(&device, &[(&casting, false), (&plain, false)]);
    deep_gpu::side::settle();
    let never = held(&device, &[(&plain, false), (&plain, false)]);
    let once = held(
        &device,
        &[(&casting, false), (&plain, false), (&plain, false)],
    );
    assert!(
        once <= never + 4 * MIB,
        "after its sun cast the renderer holds {:.1} MiB, {:.1} MiB had it never",
        mib(once),
        mib(never)
    );
}

/// The glyph atlas is made by the first frame that draws a label: a scene with none holds none.
#[test]
#[cfg_attr(
    not(target_os = "macos"),
    ignore = "INCONCLUSIVE (platform): needs Metal, whose device reports what it holds; off macOS deep_gpu::memory::allocated reads nothing"
)]
fn a_scene_with_no_label_holds_no_glyph_atlas() {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let floor = || json!({"kind": "plate@1", "params": {"grid": [1, 1], "size": [40, 40], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, 0, 0]}});
    let (bare, tagged) = (
        scene(false, floor(), &[]),
        scene(false, floor(), &[("tag", tag())]),
    );
    assert!(!tagged.layers[0].labels.is_empty(), "the tag draws a label");
    held(&device, &[(&bare, false), (&tagged, false)]);
    deep_gpu::side::settle();
    let without = held(&device, &[(&bare, false)]);
    let with = held(&device, &[(&tagged, false)]);
    assert!(
        with >= without + 7 * MIB,
        "a renderer holds {:.1} MiB with no label and {:.1} MiB with one: the atlas is 8 MiB",
        mib(without),
        mib(with)
    );
    // The check's estimate counts the atlas where the device holds one.
    let estimate = |scene: &Scene| deep_scene3d_render::held::of(scene).fixed;
    let counted = estimate(&tagged) - estimate(&bare);
    assert!(
        counted.abs_diff(with - without) <= MIB,
        "the estimate counts {:.1} MiB for the label, the device {:.1} MiB",
        mib(counted),
        mib(with - without)
    );
}

/// The key light's single map is held while a post module reads it, and let go once none does.
#[test]
#[cfg_attr(
    not(target_os = "macos"),
    ignore = "INCONCLUSIVE (platform): needs Metal, whose device reports what it holds; off macOS deep_gpu::memory::allocated reads nothing"
)]
fn a_frame_no_post_module_reads_the_key_lights_map_in_holds_no_map() {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let floor = json!({"kind": "plate@1", "params": {"grid": [1, 1], "size": [40, 40], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, 0, 0]}});
    let painted = scene(true, floor, &[]);
    assert!(!painted.cascaded(), "painted solids keep the single map");
    held(&device, &[(&painted, true), (&painted, false)]);
    deep_gpu::side::settle();
    let never = held(&device, &[(&painted, false), (&painted, false)]);
    let read = held(&device, &[(&painted, true)]);
    let once = held(
        &device,
        &[(&painted, true), (&painted, false), (&painted, false)],
    );
    let map = u64::from(deep_scene3d_render::shadow::SIZE).pow(2)
        * u64::from(
            deep_scene3d_render::shadow::FORMAT
                .block_copy_size(None)
                .unwrap(),
        );
    assert!(
        read >= never + map * 3 / 4,
        "the map is {:.1} MiB: {:.1} MiB read, {:.1} MiB never read",
        mib(map),
        mib(read),
        mib(never)
    );
    assert!(
        once <= never + 2 * MIB,
        "after a post module read the map the renderer holds {:.1} MiB, {:.1} MiB never read",
        mib(once),
        mib(never)
    );
}

#[test]
#[cfg_attr(
    not(target_os = "macos"),
    ignore = "INCONCLUSIVE (platform): needs Metal, whose device reports what it holds; off macOS deep_gpu::memory::allocated reads nothing"
)]
fn a_renderer_at_rest_holds_no_targets_and_draws_the_same_frame_again() {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let look = Look3::read(&json!({
        "roles": {"accent": "#1aa3c8", "ground": "#000000"},
        "ao": {"radius": 0.5, "strength": 1, "samples": 8, "resolution": "full"},
    }))
    .unwrap();
    let count = 2 * deep_canvas_scene3d::cut::GPU_CULLED_ABOVE;
    let pos: Vec<_> = (0..count).map(|k| [k as f64 * 0.01, 0.5, -2.0]).collect();
    let row = json!({"kind": "instance@1", "params": {"of": ["box"], "ids": (0..count).collect::<Vec<_>>(), "proto": vec![0; count], "pos": pos}});
    let veil = json!({"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "at": {"pos": [2, 1, 2]}, "material": "box_mat", "resolve": "per_pixel", "max_fragments": 1 << 20});
    let mut scene = lit_beside(true, vec![("row", row), ("veil", veil)]);
    scene.size = [1024, 768];
    let mut renderer = Renderer::new(&device, Planted::default());
    let draw = |renderer: &mut Renderer, scene: &Scene| {
        let post = &mut HandsBack;
        draw_offscreen(&device, renderer, scene, &look, Some(post)).expect("a frame")
    };
    let first = draw(&mut renderer, &scene);
    let (drawn, compiled) = (settled(&device), renderer.compiled_names().len());
    renderer.free_targets(&device);
    let freed = drawn.saturating_sub(settled(&device));
    let held = deep_scene3d_render::held::of(&scene);
    let mut unshadowed = scene.clone();
    unshadowed.sun = None;
    let maps = held.fixed - deep_scene3d_render::held::of(&unshadowed).fixed;
    let px = 1024 * 768;
    let targets = (held.per_px * px as f64) as u64;
    let (occlusion, handed, lists) = (20 * px, 8 * px, 4 * px + 16 * scene.fragments[0]);
    assert!(
        freed + 4 * MIB >= targets + maps + occlusion + handed + lists,
        "at rest the renderer let go of {:.1} MiB; its targets are {:.1} MiB, its sun's maps {:.1} MiB, its occlusion's images {:.1} MiB, the image handed back {:.1} MiB and its see-through lists {:.1} MiB",
        mib(freed),
        mib(targets),
        mib(maps),
        mib(occlusion),
        mib(handed),
        mib(lists)
    );
    assert!(
        draw(&mut renderer, &scene) == first,
        "other pixels after a rest"
    );
    assert_eq!(
        renderer.compiled_names().len(),
        compiled,
        "a rest compiles nothing"
    );
    let mut small = scene.clone();
    small.size = [128, 96];
    let [large, small] = [&scene, &small].map(|scene| {
        let before = settled(&device);
        let mut renderer = Renderer::new(&device, Planted::default());
        draw(&mut renderer, scene);
        renderer.free_targets(&device);
        settled(&device).saturating_sub(before)
    });
    assert!(
        large <= small + 2 * MIB,
        "at rest a view of 1024 × 768 holds {:.1} MiB and one of 128 × 96 {:.1} MiB",
        mib(large),
        mib(small)
    );
}

#[test]
#[cfg_attr(
    not(target_os = "macos"),
    ignore = "INCONCLUSIVE (platform): needs Metal, whose device reports what it holds; off macOS deep_gpu::memory::allocated reads nothing"
)]
fn a_renderer_at_rest_holds_no_image_of_any_pass_it_drew() {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let effect = |params: Value| ("effect", json!({"kind": "effect@1", "params": params}));
    let sky = |params: Value| ("sky", json!({"kind": "sky@1", "params": params}));
    let mist = json!({"kind": "volume@1", "params": {"kind": "fog", "size": [4, 4, 4]}, "at": {"pos": [0, 1, 0]}});
    let buried = json!({"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "at": {"pos": [0, -1, 0]}, "material": "box_mat", "hidden_view": {"opacity": 0.5}});
    let wall = json!({"kind": "mark.box@1", "params": {"size": [4, 4, 0.01]}, "at": {"pos": [0, 2, 0]}, "material": "box_mat", "anchors": {"pane": {"pos": [0, 0, 0.005], "rot": [0, 0, 0]}}});
    let window = json!({"kind": "inset@1", "params": {"face": "wall#pane", "size": [1, 1], "px_per_unit": 64, "view": {"map": "eye", "depth": 1}}});
    let cases = [
        (
            "depth of field",
            vec![effect(json!({"kind": "dof", "dof": {"focus": 8}}))],
            json!({}),
        ),
        (
            "flare",
            vec![effect(
                json!({"kind": "flare", "flare": {"from": {"emissive": 0}, "ghosts": 2}}),
            )],
            json!({}),
        ),
        (
            "shafts",
            vec![sky(
                json!({"fog": [1, 1, 1], "fog_density": 0.02, "shafts": {}}),
            )],
            json!({}),
        ),
        (
            "fog volume",
            vec![sky(json!({"froxels": {}})), ("mist", mist)],
            json!({}),
        ),
        ("sliced grid", Vec::new(), json!({})),
        (
            "water",
            vec![("water", water()), ("lake", lake(0.1))],
            json!({}),
        ),
        ("still smoke", Vec::new(), json!({})),
        ("hidden view", vec![("buried", buried)], json!({})),
        (
            "view inset",
            vec![("wall", wall), ("window", window)],
            json!({}),
        ),
        (
            "local tone map",
            Vec::new(),
            json!({"local": {"strength": 0.5}}),
        ),
        (
            "print finish",
            Vec::new(),
            json!({"finish": [{"grain": {"amount": "4%"}}]}),
        ),
    ];
    let mut kept = Vec::new();
    for (name, items, fields) in cases {
        let mut look = json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}});
        let fields = fields.as_object().unwrap().clone();
        look.as_object_mut().unwrap().extend(fields);
        let look = Look3::read(&look).unwrap();
        let mut scene = lit_beside(true, items);
        match name {
            "sliced grid" => scene.media.items.push(sliced_grid()),
            "still smoke" => scene.media.items.push(still_smoke()),
            _ => {}
        }
        assert_eq!(scene.water.is_some(), name == "water");
        let [small, large] = [[128, 96], [1024, 768]].map(|px| {
            scene.size = px;
            let before = settled(&device);
            let mut renderer = Renderer::new(&device, Planted::default());
            let draw = |renderer: &mut Renderer| {
                draw_offscreen(&device, renderer, &scene, &look, None).expect("a frame")
            };
            let first = draw(&mut renderer);
            let compiled = renderer.compiled_names().len();
            renderer.free_targets(&device);
            let held = settled(&device).saturating_sub(before);
            assert!(
                draw(&mut renderer) == first,
                "{name}: other pixels after a rest"
            );
            assert_eq!(
                renderer.compiled_names().len(),
                compiled,
                "{name}: a rest compiles nothing"
            );
            held
        });
        if large > small + 2 * MIB {
            kept.push(format!("{name} {:.1}", mib(large - small)));
        }
    }
    assert!(
        kept.is_empty(),
        "at rest a view of 1024 × 768 holds more MiB than one of 128 × 96: {}",
        kept.join(", ")
    );
}

#[test]
#[cfg_attr(
    not(target_os = "macos"),
    ignore = "INCONCLUSIVE (platform): needs Metal, whose device reports what it holds; off macOS deep_gpu::memory::allocated reads nothing"
)]
fn a_renderer_at_rest_holds_no_targets_of_the_view_that_draws_a_reflection_probe() {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let side = 512_u32;
    let room = |x: f64| {
        let probe = json!({"kind": "light.probe@1", "params": {"type": "reflection", "size": [8, 4, 8], "reflection": {"resolution": side}}, "at": {"pos": [0, 1, 0]}});
        let block = json!({"kind": "mark.box@1", "params": {"size": [1, 1, 1]}, "at": {"pos": [x, 0.5, 0]}, "material": "box_mat"});
        lit_beside(false, vec![("probe", probe), ("block", block)])
    };
    let (scene, moved) = (room(-2.0), room(2.0));
    let draw = |renderer: &mut Renderer, scene: &Scene| {
        let drawn = draw_offscreen(&device, renderer, scene, &look(), None).expect("a frame");
        (drawn, renderer.reflection_rows()[0].captured)
    };
    let mut renderer = Renderer::new(&device, Planted::default());
    let (first, captured) = draw(&mut renderer, &scene);
    assert!(captured, "the first frame draws what the probe sees");
    let drawn = settled(&device);
    renderer.free_targets(&device);
    let freed = drawn.saturating_sub(settled(&device));
    let px = f64::from(side * side);
    let targets = (deep_scene3d_render::held::of(&scene).per_px * px) as u64;
    assert!(
        freed + 4 * MIB >= targets,
        "at rest the renderer let go of {:.1} MiB; the targets of its probe's view are {:.1} MiB",
        mib(freed),
        mib(targets)
    );
    let (again, captured) = draw(&mut renderer, &scene);
    assert!(again == first, "other pixels after a rest");
    assert!(!captured, "a rest draws again what the probe sees");
    renderer.free_targets(&device);
    let (after, captured) = draw(&mut renderer, &moved);
    let (fresh, _) = draw(&mut Renderer::new(&device, Planted::default()), &moved);
    assert!(captured && fresh != first, "the block moved");
    assert!(
        after == fresh,
        "a probe drawn after a rest reads what the one before it left"
    );
}

#[test]
fn a_frame_after_a_rest_is_the_one_a_renderer_starting_at_it_draws() {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let (before, after) = (pond(-3.0), pond(3.0));
    assert!(after.water.is_some(), "the lake is water");
    let draw = |renderer: &mut Renderer, scene: &Scene| {
        draw_offscreen(&device, renderer, scene, &look(), None).expect("a frame")
    };
    let mut rested = Renderer::new(&device, Planted::default());
    let earlier = draw(&mut rested, &before);
    rested.free_targets(&device);
    let first = draw(&mut Renderer::new(&device, Planted::default()), &after);
    assert!(earlier != first, "the block moved");
    assert!(
        draw(&mut rested, &after) == first,
        "the frame after a rest reads what the one before it left"
    );
}
