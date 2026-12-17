mod chains;
mod drive;

use chains::{chains, Declares};
use drive::{base_failures, declared_failures, metal, ten_frames, Program};
use serde_json::Value;

const ID: &str = "#2656.e2217a13";

fn base(gpu: &str) -> Value {
    let base: Value =
        serde_json::from_str(include_str!("base-pixels.json")).expect("the base's pixels read");
    assert_eq!(
        base["gpu"], gpu,
        "{ID} INCONCLUSIVE: the base's pixels were drawn on another GPU"
    );
    base
}

#[test]
#[cfg_attr(
    not(target_os = "macos"),
    ignore = "INCONCLUSIVE (platform): the base's pixels were drawn on Metal"
)]
fn ac3_e2217a13_ten_frames_of_each_pass_draw_what_its_steps_declare_and_hash_as_on_the_merge_base() {
    let device = metal();
    let base = base(&device.name);
    let failures: Vec<String> = chains()
        .iter()
        .flat_map(|chain| {
            let frames = ten_frames(&device, chain, Program::Shipped);
            let mut failures = declared_failures(chain, &frames);
            failures.extend(base_failures(&base, chain, &frames));
            println!("PROOF {ID} {}: {} frames, {} failures", chain.name, frames.len(), failures.len());
            failures
        })
        .collect();
    assert!(failures.is_empty(), "{ID}:\n  {}", failures.join("\n  "));
}

#[test]
#[cfg_attr(
    not(target_os = "macos"),
    ignore = "INCONCLUSIVE (platform): the base's pixels were drawn on Metal"
)]
fn ac3_e2217a13_planted_chains_that_keep_a_pass_at_its_first_frames_values_or_skip_it_fail_naming_the_pass() {
    let device = metal();
    let base = base(&device.name);
    for chain in chains() {
        let skips = chain.jobs.iter().map(|job| (*job, Program::Skips(job)));
        let keeps = ("its first frame's values", Program::KeepsItsFirstValues);
        for (what, planted) in skips.chain([keeps]) {
            let frames = ten_frames(&device, &chain, planted);
            let by_hash = base_failures(&base, &chain, &frames);
            assert!(
                !by_hash.is_empty() && by_hash.iter().all(|f| f.starts_with(chain.name)),
                "{ID}: the planted chain ({what}) passes the base's hashes of {}",
                chain.name
            );
            let by_steps = declared_failures(&chain, &frames);
            assert!(
                !by_steps.is_empty() || matches!(chain.declares, Declares::Hash),
                "{ID}: the planted chain ({what}) draws what the steps of {} declare",
                chain.name
            );
            println!("PROOF {ID} planted {what}: {}", by_hash[0]);
        }
    }
}
