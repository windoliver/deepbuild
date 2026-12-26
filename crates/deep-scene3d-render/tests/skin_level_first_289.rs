use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate_with, Labels};
use deep_gpu::device::{Backend, Device, Gpu};
use deep_scene3d_render::mesh::MESHES;
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Value};
use std::sync::Mutex;

fn floats(rows: &[[f32; 4]], wide: usize) -> Vec<u8> {
    let lanes = rows.iter().flat_map(|r| &r[..wide]);
    lanes.flat_map(|x| x.to_le_bytes()).collect()
}

type Corner = ([f32; 3], [f32; 3]);

struct Leveled {
    corners: Vec<Corner>,
    finest: Vec<u16>,
    level: Vec<u16>,
    error: f64,
}

fn a_quad_whose_level_leaves_a_corner_out() -> Leveled {
    let corners = [[-1f32, -1.0], [1.0, -1.0], [1.0, 1.0], [-1.0, 1.0]];
    Leveled {
        corners: corners.map(|[x, y]| ([x, y, 0.0], [0.0, 0.0, 1.0])).into(),
        finest: vec![0, 1, 2, 0, 2, 3],
        level: vec![0, 1, 2],
        error: 0.05,
    }
}

fn a_column_whose_level_leaves_its_beveled_rim_out() -> Leveled {
    const SIDES: u16 = 64;
    const RINGS: u16 = 8;
    let corner = |k: u16| {
        let (side, ring) = (k % SIDES, k / SIDES);
        let (z, x) = (f32::from(side) / f32::from(SIDES) * std::f32::consts::TAU).sin_cos();
        let up = f32::from(ring) / f32::from(RINGS) * 2.0 - 1.0;
        let (out, lean) = [(1.0, 0.0), (0.8, 0.6)][usize::from(ring == RINGS)];
        ([x * 0.5, up, z * 0.5], [x * out, lean, z * out])
    };
    let between = |low: u16, high: u16| {
        (0..SIDES).flat_map(move |k| {
            let next = (k + 1) % SIDES;
            let [a, b] = [k, next].map(|k| low * SIDES + k);
            let [c, d] = [k, next].map(|k| high * SIDES + k);
            [a, c, d, a, d, b]
        })
    };
    Leveled {
        corners: (0..SIDES * (RINGS + 1)).map(corner).collect(),
        finest: (0..RINGS).flat_map(|r| between(r, r + 1)).collect(),
        level: between(0, RINGS).collect(),
        error: 1e-4,
    }
}

fn file(m: &Leveled, skinned: bool) -> Vec<u8> {
    let count = m.corners.len();
    let of =
        |pick: fn(&Corner) -> [f32; 4]| -> Vec<[f32; 4]> { m.corners.iter().map(pick).collect() };
    let words = |list: &[u16]| list.iter().flat_map(|i| i.to_le_bytes()).collect();
    let parts: [(Vec<u8>, u32, usize, &str); 7] = [
        (
            floats(&of(|(p, _)| [p[0], p[1], p[2], 0.0]), 3),
            5126,
            count,
            "VEC3",
        ),
        (
            floats(&of(|(_, n)| [n[0], n[1], n[2], 0.0]), 3),
            5126,
            count,
            "VEC3",
        ),
        (
            floats(&of(|(p, _)| [p[0], p[1], 0.0, 0.0]), 2),
            5126,
            count,
            "VEC2",
        ),
        (vec![0u8; 4 * count], 5121, count, "VEC4"),
        (
            floats(&vec![[1.0, 0.0, 0.0, 0.0]; count], 4),
            5126,
            count,
            "VEC4",
        ),
        (words(&m.finest), 5123, m.finest.len(), "SCALAR"),
        (words(&m.level), 5123, m.level.len(), "SCALAR"),
    ];
    let (mut bin, mut views, mut accessors) = (Vec::new(), Vec::new(), Vec::new());
    for (bytes, component, count, kind) in parts {
        views.push(json!({"buffer": 0, "byteOffset": bin.len(), "byteLength": bytes.len()}));
        accessors.push(json!({"bufferView": accessors.len(), "componentType": component, "count": count, "type": kind}));
        bin.extend(bytes);
        bin.resize(bin.len().next_multiple_of(4), 0);
    }
    let reach = |k: usize| (m.corners.iter().map(|(p, _)| p[k])).fold(0f32, |a, x| a.max(x.abs()));
    let far = [0, 1, 2].map(reach);
    (accessors[0]["min"], accessors[0]["max"]) = (json!(far.map(|x| -x)), json!(far));
    let uri = format!(
        "data:application/octet-stream;base64,{}",
        deep_canvas::base64::encode(&bin)
    );
    let mut doc = json!({
        "asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0, 1]}],
        "nodes": [{"mesh": 0}, {"name": "bone"}],
        "meshes": [{"primitives": [{
            "attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2},
            "indices": 5, "extras": {"lod": {"extent": 2, "levels": [{"indices": 6, "error": m.error}]}},
        }]}],
        "buffers": [{"byteLength": bin.len(), "uri": uri}], "bufferViews": views, "accessors": accessors,
    });
    if skinned {
        doc["nodes"][0]["skin"] = json!(0);
        doc["skins"] = json!([{"joints": [1]}]);
        let attributes = &mut doc["meshes"][0]["primitives"][0]["attributes"];
        (attributes["JOINTS_0"], attributes["WEIGHTS_0"]) = (json!(3), json!(4));
    }
    doc.to_string().into_bytes()
}

fn drawn(device: &Device, renderer: &mut Renderer, away: f64, beside: usize) -> Vec<u8> {
    let quad = file(&a_quad_whose_level_leaves_a_corner_out(), true);
    let brushed = json!({"base_color": [0.8, 0.8, 0.8, 1], "metallic": 1, "roughness": 0.4, "anisotropy": {"strength": 0.9}});
    drawn_from(
        device,
        renderer,
        &quad,
        ([0.0, 0.0, away], sun([-30, 0, 0], false), brushed),
        beside,
    )
}

fn sun(turned: [i32; 3], shadow: bool) -> Value {
    json!({"kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": shadow}, "at": {"rot": turned}})
}

fn drawn_from(
    device: &Device,
    renderer: &mut Renderer,
    file: &[u8],
    (eye, sun, paint): ([f64; 3], Value, Value),
    beside: usize,
) -> Vec<u8> {
    let read = |_: &str| Some(file.to_vec());
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "perspective", "position": eye, "target": [0, 0, 0], "fov": 40, "near": 0.1, "far": 500}},
        "sun": sun,
        "paint": {"kind": "material@1", "params": paint},
        "mesh": {"kind": "mesh.asset@1", "params": {"sha256": deep_canvas::canon::sha256_hex(file), "node": 0}, "material": "paint"},
    });
    for k in 0..beside {
        items[format!("ball{k:02}")] = json!({"kind": "ball@1", "params": {"radius": 0.1, "segments": 8 + k}, "material": "paint"});
    }
    for (k, (id, item)) in (items.as_object_mut().unwrap().iter_mut()).enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["layer"] = json!("main");
        item["order"] = json!(format!("a{k:03}"));
    }
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "size": [256, 256], "camera": "cam",
        "transport": {"span": "1s"}, "items": items,
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
    });
    let look: Value = json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}, "ao": "none"});
    let look = Look3::read(&look).unwrap();
    let scene = evaluate_with(&doc, 0, &look, &mut Labels::new(), &read).unwrap();
    draw_offscreen(device, renderer, &scene, &look, None).expect("the GPU reads the frame back")
}

static ALONE: Mutex<()> = Mutex::new(());

#[test]
fn a_skinned_mesh_shades_alike_whether_its_far_level_or_the_whole_mesh_was_drawn_first() {
    let _alone = ALONE.lock();
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let near_after = |away: f64| {
        let mut renderer = Renderer::new(&device, Planted::default());
        drawn(&device, &mut renderer, away, 0);
        drawn(&device, &mut renderer, 3.0, 0)
    };
    let (near_first, far_first) = (near_after(3.0), near_after(200.0));
    let lit = near_first.chunks(4).filter(|p| p[0] > 8).count();
    assert!(lit > 10_000, "the quad covers only {lit} pixels");
    let pairs = near_first.chunks(4).zip(far_first.chunks(4));
    let moved = pairs.filter(|(a, b)| a != b).count();
    assert_eq!(moved, 0, "{moved} pixels shade by who was drawn first");
}

#[test]
fn a_far_level_keeps_the_vertices_it_shares_counted_after_the_whole_mesh_is_left_behind() {
    let _alone = ALONE.lock();
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let counted = |away: f64| {
        let before = MESHES.read().1;
        let mut renderer = Renderer::new(&device, Planted::default());
        drawn(&device, &mut renderer, away, 0);
        drawn(&device, &mut renderer, 200.0, MESHES.bound.entries as usize);
        MESHES.read().1 - before
    };
    let (far_only, near_first) = (counted(200.0), counted(3.0));
    assert!(
        near_first >= far_only,
        "{near_first} bytes are counted where the far level alone holds {far_only}"
    );
}

#[test]
fn a_skinned_far_level_is_shaded_as_the_same_level_without_a_skin() {
    let _alone = ALONE.lock();
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let column = a_column_whose_level_leaves_its_beveled_rim_out();
    let matte = json!({"base_color": [0.8, 0.8, 0.8, 1], "metallic": 0, "roughness": 0.9});
    let shaded = |skinned: bool| {
        let mut renderer = Renderer::new(&device, Planted::default());
        let seen = ([1.5, 0.3, 4.0], sun([-60, 80, 0], true), matte.clone());
        drawn_from(&device, &mut renderer, &file(&column, skinned), seen, 0)
    };
    let (skinned, still) = (shaded(true), shaded(false));
    let lit = still.chunks(4).filter(|p| p[0] > 60).count();
    assert!(lit > 1_000, "the sun reaches only {lit} pixels");
    let pairs = skinned.chunks(4).zip(still.chunks(4));
    let apart = pairs.filter(|(a, b)| a[0].abs_diff(b[0]) > 8).count();
    assert_eq!(
        apart, 0,
        "{apart} pixels are lit another way than without the skin"
    );
}
