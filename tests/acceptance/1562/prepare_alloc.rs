#[path = "played.rs"]
mod played;

use deep_scene3d_render::Planted;
use played::*;

#[test]
fn ac4_a_played_frame_after_warm_up_makes_no_heap_allocation_in_prepare() {
    let _turn = one_at_a_time();
    let (cold, counted) = prepare_allocations(Planted::default());
    assert!(cold > 0, "{AC4}: the first prepare allocates nothing as counted, so the counter reads nothing");
    assert_eq!(counted.len() as u64, LAST - WARM_UP + 1, "{AC4}: every frame after warm-up is counted");
    let failures = allocating(&counted);
    assert!(failures.is_empty(), "{AC4}: after {WARM_UP} warm-up frames:\n{}", failures.join("\n"));
}

#[test]
fn ac4_the_moving_box_moves_and_the_thin_box_is_a_solid_of_each_frame() {
    let mut play = Play::start();
    let solid = |s: &deep_canvas_scene3d::scene::Scene, id: &str| {
        s.layers.iter().flat_map(|l| &l.solids).find(|x| x.id == id).map(|x| x.model)
    };
    let (first, last) = (play.scene(WARM_UP), play.scene(LAST));
    assert!(solid(&first, "c_slab").is_some() && solid(&last, "c_slab").is_some(), "{AC4}: the thin box is drawn");
    assert_ne!(solid(&first, "a_mover"), solid(&last, "a_mover"), "{AC4}: the moving box moves between frame {WARM_UP} and frame {LAST}");
}
