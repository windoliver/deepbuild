//! #1931: the force laws' planted wrong programs on the runner (tests/acceptance/1931): an
//! inverse square that falls off as 1 ÷ r; a check that admits a held central force at any
//! substeps; a magnetic law that holds q (v × B) over the step, and one that takes B × v; a pair
//! law without the factor 2, and one without the cutoff; and a kit with the three fixtures taken
//! out, on which a candidate that claims a law is refused.

use super::*;
use deep_canvas_physics::kit::Planted;
use deep_canvas_physics::wing;

/// The planted programs this file runs.
pub const PLANTED: [&str; 16] = [
    "inverse_square_one_over_r",
    "check_admits_force_substeps",
    "magnetic_force_held",
    "magnetic_b_cross_v",
    "lennard_jones_no_factor_2",
    "lennard_jones_no_cutoff",
    "kit_without_force_law_fixtures",
    "spin_lift_v_cross_w",
    "spin_lift_force_held",
    "spin_lift_v_squared",
    "spin_lift_pushes_along_v",
    "kit_without_spin_lift_fixtures",
    "wing_rises_past_stall",
    "wing_drag_zero_only",
    "wing_ignores_deflect",
    "wing_ignores_body_velocity",
];

/// Plants `name`, one of [`PLANTED`], in `run`; false for another name.
pub fn planted(name: &str, run: &mut Run) -> bool {
    run.twin = match name {
        "inverse_square_one_over_r" => Twin::LawFallsAsR,
        "check_admits_force_substeps" => Twin::SubstepsAdmitted,
        "magnetic_force_held" => Twin::LawHoldsQvb,
        "magnetic_b_cross_v" => Twin::LawTakesBv,
        "lennard_jones_no_factor_2" => Twin::LawWithoutTwo,
        "lennard_jones_no_cutoff" => Twin::LawWithoutCutoff,
        "spin_lift_v_cross_w" => Twin::SpinTakesVw,
        "spin_lift_force_held" => Twin::SpinHeld,
        "spin_lift_v_squared" => Twin::SpinSquared,
        "spin_lift_pushes_along_v" => Twin::SpinAlongV,
        "wing_rises_past_stall" => Twin::Wing(wing::Planted::KeepsRising),
        "wing_drag_zero_only" => Twin::Wing(wing::Planted::DragWithoutLift),
        "wing_ignores_deflect" => Twin::Wing(wing::Planted::IgnoresDeflect),
        "wing_ignores_body_velocity" => Twin::Wing(wing::Planted::IgnoresBodyVelocity),
        "kit_without_spin_lift_fixtures" => {
            run.kit_planted = Planted::WithoutSpinLift;
            return true;
        }
        "kit_without_force_law_fixtures" => {
            run.kit_planted = Planted::WithoutLaws;
            return true;
        }
        _ => return false,
    };
    true
}

/// The world check (links.rs). Under the planted check, a world holding an `inverse_square`
/// or a `lennard_jones` is checked at the 1 substep those ask for and run at the substeps it
/// wrote, each step's force held across them.
pub(super) fn check(v: &Value, run: &Run) -> Result<World, Vec<Refusal>> {
    let central = |f: &Value| {
        ["inverse_square", "lennard_jones"]
            .iter()
            .any(|law| f["kind"].get(law).is_some() || f["kind"] == *law)
    };
    let holds = v["forces"]
        .as_object()
        .is_some_and(|m| m.values().any(central));
    let written = v["substeps"].as_u64().filter(|n| *n != 1 && holds);
    let (Twin::SubstepsAdmitted, Some(n)) = (run.twin, written) else {
        return links::check(v, run);
    };
    let mut one = v.clone();
    one["substeps"] = json!(1);
    let mut w = links::check(&one, run)?;
    w.substeps = n as u32;
    Ok(w)
}
