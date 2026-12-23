//! #3258: the runner's planted readings of what passed through what (`deep_canvas_physics::through`).

use deep_canvas_physics::through::Planted;

use super::Run;

/// Plants `name` in `run`; false for a name that is no plant here.
pub fn planted(name: &str, run: &mut Run) -> bool {
    run.through = match name {
        "through_reads_contact_pairs" => Planted::ContactPairs,
        "through_in_world_frame" => Planted::WorldPath,
        "through_reads_one_step" => Planted::OneStep,
        "through_counts_inside" => Planted::AnyInside,
        _ => return false,
    };
    true
}
