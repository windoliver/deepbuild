use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Labels, Scene};
use deep_gpu::device::{Backend, Gpu};
use deep_gpu::seam::{Startup, Verdicts};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::{json, Value};

const SIZE: [u32; 2] = [256, 256];

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap()
}

fn block(order: &str, size: [f64; 3], pos: [f64; 3]) -> Value {
    json!({"id": order, "name": order, "order": order, "layer": "main", "kind": "mark.box@1",
        "params": {"size": size}, "at": {"pos": pos}, "material": "white"})
}

fn niche(rays: &str) -> Scene {
    let (half, depth) = (2.0, 1.5);
    let wall = half + 0.05;
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "size": SIZE, "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "light_policy": {"rays": rays, "effects": ["shadows", "ao", "gi"]},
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
    frames.scene().clone()
}

fn green(pixels: &[u8], x: u32, y: u32) -> i32 {
    i32::from(pixels[((y * SIZE[0] + x) * 4 + 1) as usize])
}

fn steps(pixels: &[u8]) -> Vec<(u32, u32, i32)> {
    let mut out = Vec::new();
    for y in 64..192 {
        for x in 64..192 {
            for (nx, ny) in [(x + 1, y), (x, y + 1)] {
                let d = (green(pixels, x, y) - green(pixels, nx, ny)).abs();
                if d > 1 {
                    out.push((x, y, d));
                }
            }
        }
    }
    out
}

fn by_sixteen(steps: &[(u32, u32, i32)]) -> ([usize; 16], [usize; 16]) {
    let (mut xs, mut ys) = ([0; 16], [0; 16]);
    for (x, y, _) in steps {
        xs[(x % 16) as usize] += 1;
        ys[(y % 16) as usize] += 1;
    }
    (xs, ys)
}

#[test]
fn with_no_fields_given_the_fallback_bakes_its_own_and_the_niche_with_rays_off_has_no_steps() {
    let withheld = Startup {
        withhold: vec!["ray_query"],
        verdicts: Verdicts {
            hardware: true,
            emulated: false,
        },
        ..Default::default()
    };
    let gpu = Gpu::start(Backend::Gpu, &withheld)
        .map_err(|r| r.reason)
        .expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let mut drawn = |rays: &str| {
        let mut renderer = Renderer::new(&device, Planted::default());
        let pixels = draw_offscreen(&device, &mut renderer, &niche(rays), &look(), None)
            .expect("a frame read back");
        (pixels, renderer.rays.receipt.light())
    };
    let (fallback, light) = drawn("auto");
    let (off, _) = drawn("off");
    let (fallback_steps, off_steps) = (steps(&fallback), steps(&off));
    let row: Vec<String> = (60..100)
        .map(|x| {
            format!(
                "{:.4}",
                f64::from(green(&fallback, x, 128)) / f64::from(green(&off, x, 128).max(1))
            )
        })
        .collect();
    eprintln!(
        "STEPS4015 fallback {} by x%16 {:?} by y%16 {:?}; rays off {} by x%16 {:?}; row 128 x 60..100 fallback/off {}",
        fallback_steps.len(),
        by_sixteen(&fallback_steps).0,
        by_sixteen(&fallback_steps).1,
        off_steps.len(),
        by_sixteen(&off_steps).0,
        row.join(" ")
    );
    assert_eq!(
        light, "sdf_fallback",
        "the niche with no fields given is drawn by the fallback"
    );
    assert!(
        green(&fallback, 128, 250) < green(&off, 128, 250),
        "the fallback darkens the wall beside the low side"
    );
    assert!(
        off_steps.is_empty(),
        "{} neighbouring pairs of the rays-off wall differ by more than one code: {:?}",
        off_steps.len(),
        &off_steps[..off_steps.len().min(8)]
    );
}
