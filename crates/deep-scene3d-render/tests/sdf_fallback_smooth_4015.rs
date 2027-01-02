use std::sync::Arc;

use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_canvas_scene3d::sdf::{bounds, placed, Field};
use deep_gpu::device::{Backend, Gpu};
use deep_gpu::seam::{Startup, Verdicts};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Value};

const SIZE: [u32; 2] = [256, 256];
const N: u32 = 32;

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap()
}

fn block(order: &str, size: [f64; 3], pos: [f64; 3]) -> Value {
    json!({"id": order, "name": order, "order": order, "layer": "main", "kind": "mark.box@1",
        "params": {"size": size}, "at": {"pos": pos}, "material": "white"})
}

fn niche() -> Scene {
    let (half, depth) = (2.0, 1.5);
    let wall = half + 0.05;
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "size": SIZE, "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "light_policy": {"rays": "auto", "effects": ["shadows", "ao", "gi"]},
        "items": {
            "cam": {"id": "cam", "name": "cam", "order": "a000", "layer": "main", "kind": "camera@1",
                "params": {"projection": "orthographic", "position": [0, 0, 10], "target": [0, 0, 0],
                "view_width": 2.0 * half, "near": 0.05, "far": 50}},
            "sky": {"id": "sky", "name": "sky", "order": "a001", "layer": "main", "kind": "sky@1",
                "params": {"top": [1, 1, 1, 1], "low": [1, 1, 1, 1], "ambient_top": [1, 1, 1], "ambient_low": [1, 1, 1]}},
            "white": {"id": "white", "name": "white", "order": "a002", "layer": "main", "kind": "material@1",
                "params": {"base_color": [0.7, 0.7, 0.7, 1], "roughness": 1, "specular_level": 0}},
            "a003": block("a003", [2.0 * half, 2.0 * half, 0.1], [0.0, 0.0, -0.05]),
            "a004": block("a004", [0.1, 2.0 * wall, depth], [-wall, 0.0, depth / 2.0]),
            "a005": block("a005", [0.1, 2.0 * wall, depth], [wall, 0.0, depth / 2.0]),
            "a006": block("a006", [2.0 * wall, 0.1, depth], [0.0, -wall, depth / 2.0]),
            "a007": block("a007", [2.0 * wall, 0.1, depth], [0.0, wall, depth / 2.0]),
        },
    });
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look(), &mut labels).unwrap();
    frames
        .at(0, SIZE, &Default::default(), &mut labels)
        .unwrap();
    let mut scene = frames.scene().clone();
    for p in placed(&scene) {
        scene
            .fields
            .insert(p.mesh.clone(), Arc::new(box_field(p.lo, p.hi)));
    }
    scene
}

fn box_field(lo: [f64; 3], hi: [f64; 3]) -> Field {
    let (flo, fhi) = bounds(lo, hi, N);
    let half: [f64; 3] = std::array::from_fn(|k| (hi[k] - lo[k]) / 2.0);
    let centre: [f64; 3] = std::array::from_fn(|k| (hi[k] + lo[k]) / 2.0);
    let mut values = Vec::with_capacity((N * N * N) as usize);
    for z in 0..N {
        for y in 0..N {
            for x in 0..N {
                let c = [x, y, z];
                let q: [f64; 3] = std::array::from_fn(|k| {
                    let cell = (fhi[k] - flo[k]) / f64::from(N);
                    let p = flo[k] + (f64::from(c[k]) + 0.5) * cell;
                    (p - centre[k]).abs() - half[k]
                });
                let out = q.iter().map(|v| v.max(0.0).powi(2)).sum::<f64>().sqrt();
                let inside = q[0].max(q[1]).max(q[2]).min(0.0);
                values.push((out + inside) as f32);
            }
        }
    }
    Field { n: N, values }
}

fn withheld_gpu() -> Arc<Gpu> {
    let withheld = Startup {
        withhold: vec!["ray_query"],
        verdicts: Verdicts {
            hardware: true,
            emulated: false,
        },
        ..Default::default()
    };
    Gpu::start(Backend::Gpu, &withheld)
        .map_err(|r| r.reason)
        .expect("this test runs on the machine's GPU")
}

#[test]
fn the_sdf_fallback_shades_a_flat_wall_without_steps_between_neighbouring_pixels() {
    let gpu = withheld_gpu();
    let device = gpu.device();
    let mut renderer = Renderer::new(&device, Planted::default());
    let scene = niche();
    let pixels =
        draw_offscreen(&device, &mut renderer, &scene, &look(), None).expect("a frame read back");
    assert_eq!(
        renderer.rays.receipt.light(),
        "sdf_fallback",
        "the niche with rays withheld and its fields given is drawn by the fallback"
    );
    let green = |x: u32, y: u32| i32::from(pixels[((y * SIZE[0] + x) * 4 + 1) as usize]);
    let (lo, hi) = (64, 192);
    let mut steps = Vec::new();
    for y in lo..hi {
        for x in lo..hi {
            for (nx, ny) in [(x + 1, y), (x, y + 1)] {
                let d = (green(x, y) - green(nx, ny)).abs();
                if d > 1 {
                    steps.push((x, y, nx, ny, d));
                }
            }
        }
    }
    let middle = green(128, 128);
    assert!(
        (40..250).contains(&middle),
        "the wall's middle reads {middle}, so it is lit and not clipped"
    );
    assert!(
        steps.is_empty(),
        "{} neighbouring pairs in the wall's middle half differ by more than one code, as (x, y, nx, ny, step): {:?}",
        steps.len(),
        &steps[..steps.len().min(8)]
    );
}

fn kinks(profile: &[f64]) -> f64 {
    let curve: Vec<f64> = profile
        .windows(3)
        .map(|w| w[0] - 2.0 * w[1] + w[2])
        .collect();
    let rough: Vec<f64> = curve
        .windows(9)
        .map(|w| w[4] - w.iter().sum::<f64>() / 9.0)
        .collect();
    let mean = rough.iter().sum::<f64>() / rough.len() as f64;
    let spread = rough.iter().map(|r| (r - mean).powi(2)).sum::<f64>() / rough.len() as f64;
    spread.sqrt() / (profile.iter().sum::<f64>() / profile.len() as f64)
}

#[test]
fn the_sdf_fallback_draws_no_lines_along_the_walls_in_the_linear_frame() {
    let gpu = withheld_gpu();
    let device = gpu.device();
    let mut renderer = Renderer::new(&device, Planted::default());
    let scene = niche();
    draw_offscreen(&device, &mut renderer, &scene, &look(), None).expect("a frame read back");
    assert_eq!(renderer.rays.receipt.light(), "sdf_fallback");
    let linear = renderer
        .read_pre_tone(&device)
        .expect("the linear frame read back");
    let side = ((linear.len() / 16) as f64).sqrt() as usize;
    assert_eq!(side * side * 16, linear.len(), "the linear frame is square");
    let green = |x: usize, y: usize| {
        let o = (y * side + x) * 16 + 4;
        f64::from(f32::from_le_bytes(linear[o..o + 4].try_into().unwrap()))
    };
    let (edge, band) = (side / 32, side / 8);
    let across: Vec<usize> = (edge..side - edge).collect();
    let middle: Vec<usize> = (side / 2 - band / 2..side / 2 + band / 2).collect();
    let mean =
        |f: &dyn Fn(usize) -> f64| middle.iter().map(|&m| f(m)).sum::<f64>() / middle.len() as f64;
    let columns: Vec<f64> = across.iter().map(|&x| mean(&|y| green(x, y))).collect();
    let rows: Vec<f64> = across.iter().map(|&y| mean(&|x| green(x, y))).collect();
    let (along_x, along_y) = (kinks(&columns), kinks(&rows));
    println!("KINKS4015 columns {along_x:.3e} rows {along_y:.3e}");
    for (name, k) in [("columns", along_x), ("rows", along_y)] {
        assert!(
            k < 9.0e-4,
            "the fallback's {name} across the wall's middle band bend at single pixels by {k:.3e} of their mean, at or over 9e-4: straight lines along the walls"
        );
    }
}
