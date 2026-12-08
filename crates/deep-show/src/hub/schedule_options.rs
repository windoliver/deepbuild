use std::sync::Arc;

use deep_canvas::schedule::{Options, Planted as SchedulePlanted};

use super::{Planted, Scenario, Startup};
use crate::workers::{Priority, Workers};

pub(super) fn schedule_options(scenario: &Scenario, startup: &Startup) -> Options {
    let planted = SchedulePlanted {
        key_without_locale: scenario.planted == Some(Planted::KeyWithoutLocale),
        key_without_reduced_motion: scenario.planted == Some(Planted::KeyWithoutReducedMotion),
        key_hashes: (scenario.planted == Some(Planted::KeyHashesPositions))
            .then(|| "test.scatter.positions".to_string()),
        steps_by_name: startup.steps_by_name,
        key_without_params: scenario.planted == Some(Planted::KeyWithoutParams),
        checkpoint_nearest: scenario.planted == Some(Planted::CheckpointNearestInDistance),
        ring_drops_start: false,
        ring_newest_only: false,
        merge_by_finish: scenario.planted == Some(Planted::MergesInFinishOrder),
        admits_frame_json: startup.admits_frame_json,
        runs_every_node: scenario.planted == Some(Planted::RunsEveryNode),
        forgets_changes: scenario.planted == Some(Planted::RebuildsDrawList),
        items_changed_with: (scenario.planted == Some(Planted::SharedEvaluationMarksEveryItem))
            .then(|| "motion.evaluate".to_string()),
        module: crate::logic::planted_module(scenario.module_planted.clone()),
        scope: 0,
    };
    Options {
        access_log: startup.test_build,
        shuffle: scenario.shuffle,
        planted,
        timing: None,
        pool: Some(Arc::new(Workers::at(Priority::Frame))),
        threads: scenario.threads.or_else(deep_threads::cap),
        hash: scenario.hash,
    }
}

pub(super) fn scope_document(options: &mut Options, doc: &str) {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    std::hash::Hash::hash(doc, &mut h);
    options.planted.scope = std::hash::Hasher::finish(&h) | 1;
}
