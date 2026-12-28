mod cow_common;

use cow_common::*;
use deep_logic::Planted;

#[test]
fn a_planted_checkpoint_that_aliases_mutable_pages_across_steps_fails_the_seek_and_continuation_probe_naming_the_checkpoint() {
    let planted = Planted::default()
        .and("checkpoint_aliases_mutable_pages")
        .unwrap_or_else(|| panic!("{ID}: the planted twin checkpoint_aliases_mutable_pages exists"));
    let piece = sixteen_mib_piece(Planted::default());
    let straight = straight_run_without_ring(&piece, &mut || {});
    let (ring_world, _ring_record) = ring_world_run_through_all_checkpoints(&piece, planted);
    let problems = seek_and_continuation_mismatches(&ring_world, &straight);
    eprintln!("{ID}: planted checkpoint_aliases_mutable_pages: {problems:#?}");
    assert!(
        problems.iter().any(|p| p.starts_with("checkpoint ")),
        "{ID}: a checkpoint that aliases mutable pages across steps fails the seek and continuation probe, naming the checkpoint; it gave no mismatch at any of {SEEKS:?}"
    );
}
