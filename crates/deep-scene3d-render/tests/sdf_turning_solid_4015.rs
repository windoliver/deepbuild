#[rustfmt::skip]
#[path = "../../../tests/acceptance/1562/played.rs"]
mod played;

use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::scene::Labels;
use deep_gpu::device::{Backend, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use played::{allocating, frame_time, physical_look, thin_box_beside_moving_box, SIZE, WARM_UP};
use serde_json::json;

const PLAYED: u64 = 60;

#[test]
fn a_solid_turning_about_a_slanted_axis_makes_no_heap_allocation_in_prepare_after_warm_up() {
    let mut doc = thin_box_beside_moving_box();
    doc["items"]["a_mover"]["at"]["rot"] = json!([0, 25, 10]);
    doc["items"]["a_mover"]["at"]["scale"] = json!([0.7, 1.3, 0.9]);
    doc["channels"] = json!({"turn": {"target": "items/a_mover/at/rot/0", "type": "f32",
        "keys": {"k0": {"t": "0s", "value": 0, "interp": "linear"}, "k1": {"t": "4s", "value": 330, "interp": "linear"}}}});
    let look = physical_look();
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend opens");
    let device = gpu.device();
    deep_gpu::alloc::core_thread();
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look, &mut labels).expect("the turning box opens");
    let mut renderer = Renderer::new(&device, Planted::default());
    let mut turns = Vec::new();
    let mut counted = Vec::new();
    for n in 0..=PLAYED {
        let scene = frames
            .at(frame_time(n), SIZE, &Default::default(), &mut labels)
            .expect("the frame evaluates")
            .clone();
        deep_gpu::alloc::start();
        renderer.prepare(&device, &scene, &look);
        let made = deep_gpu::alloc::stop();
        if n >= WARM_UP {
            counted.push((n, made));
        } else if n == 0 {
            assert!(
                made > 0,
                "the first prepare allocates, so the counter reads"
            );
        }
        assert!(
            renderer.rays.receipt.sdf,
            "frame {n}: the fallback lights the box on a device without ray queries"
        );
        let turner = (scene.layers.iter().flat_map(|l| &l.solids))
            .find(|s| s.id == "a_mover")
            .expect("the turning box is a solid of the frame");
        turns.push(turner.model);
        draw_offscreen(&device, &mut renderer, &scene, &look, None);
    }
    assert!(
        turns.windows(2).all(|w| w[0] != w[1]),
        "the box turns in every frame"
    );
    let failures = allocating(&counted);
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}
