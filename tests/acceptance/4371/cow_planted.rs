mod cow_common;

use cow_common::*;
use deep_logic::Planted;

#[test]
fn ac4_planted_checkpoint_that_aliases_mutable_pages_fails_the_continuation_probe() {
    suite_disk_cache_dir();
    let piece = piece_of_16_mib_writing_4_pages_a_step();
    let straight = straight_hashes(&piece, &probe_targets());
    let planted = Planted { checkpoint_aliases_mutable_pages: true, ..Planted::default() };
    let mut rec = quiet_record();
    let mut world = world_of(&piece, true, planted, &mut rec);
    world.run(CHECKPOINTS, &mut rec, &mut |_, _| {});
    let problems = seek_and_continuation_problems(&mut world, &straight);
    eprintln!("{ID}: checkpoint_aliases_mutable_pages: {problems:?}");
    assert!(
        problems.iter().any(|p| p.starts_with("the continuation probe from checkpoint")),
        "{ID}: a checkpoint that aliases mutable pages across steps passes every continuation probe: {problems:?}"
    );
}
