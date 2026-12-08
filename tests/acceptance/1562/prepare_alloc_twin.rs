#[path = "played.rs"]
mod played;

use deep_scene3d_render::Planted;
use played::*;

#[test]
fn ac4_the_planted_ties_new_map_each_frame_fails_naming_the_frame() {
    let _turn = one_at_a_time();
    let planted = Planted {
        ties_new_map_each_frame: true,
        ..Planted::default()
    };
    let (_, counted) = prepare_allocations(planted);
    let failures = allocating(&counted);
    assert!(
        failures.iter().any(|f| f.starts_with(&format!("frame {LAST}: "))),
        "{AC4}: a ranking that builds a new map each frame allocates at the last played frame {LAST}; failures: {failures:?}"
    );
    assert!(
        failures.len() as u64 > (LAST - WARM_UP) / 2,
        "{AC4}: a ranking that builds a new map each frame allocates at most played frames; failures: {failures:?}"
    );
}
