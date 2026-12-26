//! #182: the character body's planted programs (tests/acceptance/182/README.md: wrong programs),
//! each a wrong character controller, checkpoint or kit the criteria are seen to catch: one that
//! climbs under 45° whatever the body's slope limit; a checkpoint that leaves out each
//! character's vertical speed; a kit that passes a fixture its caps exclude; a character stepped
//! as a plain kinematic body; a place that keeps the vertical speed; a ceiling that keeps the
//! upward speed; a crouch that stands on release; and a corner whose walls are resolved one at a
//! time. #2243's (tests/acceptance/2243/README.md): a wrapper that moves every character body
//! against the last step's poses; and one that lets a walker's approach move a character body
//! that wants no move.

use super::{shape_use, Run};
use crate::{Rapier, Twin};
use deep_canvas_physics::backend::{Backend, CharacterState};
use deep_canvas_physics::doc::{Read, World};
use deep_canvas_physics::kit::Planted;
use serde_json::{json, Value};

/// The planted programs this file runs.
pub const PLANTED: [&str; 23] = [
    "slope_limit_ignored",
    "checkpoint_drops_vertical",
    "kit_passes_excluded",
    "character_as_kinematic",
    "place_keeps_vertical",
    "ceiling_keeps_upward",
    "crouch_stands_on_release",
    "corner_one_wall_at_a_time",
    "characters_against_last_step",
    "approach_moves_standing",
    "platform_no_carry",
    "platform_carry_after_move",
    "platform_leave_adds_once",
    "checkpoint_drops_stands_on",
    "platform_carry_by_tangential_velocity",
    "board_keeps_capsule",
    "leave_takes_first_exit",
    "seated_applies_moves",
    "checkpoint_drops_seated",
    "knock_keeps_character",
    "knock_without_floor",
    "checkpoint_drops_knock",
    "flight_skips_controller",
];

/// Plants `name`, one of [`PLANTED`], in `run`; false for another name.
pub fn planted(name: &str, run: &mut Run) -> bool {
    run.twin = match name {
        "kit_passes_excluded" => {
            run.kit_planted = Planted::CountsExcludedPassed;
            return true;
        }
        "acceleration_over_frame" => {
            run.acceleration = deep_canvas_physics::reading::Planted::OverFrame;
            return true;
        }
        "acceleration_across_launch" => {
            run.acceleration = deep_canvas_physics::reading::Planted::AcrossInputs;
            return true;
        }
        "slope_limit_ignored" => Twin::SlopeIgnored,
        "checkpoint_drops_vertical" => Twin::CheckpointWithoutVertical,
        "character_as_kinematic" => Twin::PlainKinematic,
        "place_keeps_vertical" => Twin::PlaceKeepsVertical,
        "ceiling_keeps_upward" => Twin::KeepsUpward,
        "crouch_stands_on_release" => Twin::StandsOnRelease,
        "corner_one_wall_at_a_time" => Twin::EachWallAlone,
        "characters_against_last_step" => Twin::StalePoses,
        "approach_moves_standing" => Twin::StandingGivesWay,
        "platform_no_carry" => Twin::NoCarry,
        "platform_carry_after_move" => Twin::CarryLate,
        "platform_leave_adds_once" => Twin::LeaveOnce,
        "checkpoint_drops_stands_on" => Twin::CheckpointWithoutStandsOn,
        "platform_carry_by_tangential_velocity" => Twin::CarryTangential,
        "board_keeps_capsule" => Twin::BoardStaysInWorld,
        "leave_takes_first_exit" => Twin::LeaveFirstExit,
        "seated_applies_moves" => Twin::SeatedMoves,
        "checkpoint_drops_seated" => Twin::CheckpointWithoutSeated,
        "knock_keeps_character" => Twin::KnockKeepsCharacter,
        "knock_without_floor" => Twin::KnockWithoutFloor,
        "checkpoint_drops_knock" => Twin::CheckpointWithoutKnock,
        "flight_skips_controller" => Twin::FlyThroughWalls,
        _ => return false,
    };
    true
}

/// Each character output's reading after a step into `t`'s readings: grounded, sliding or
/// crouched, 0 or 1; (#2248) each valued output's value after it into `t`'s values (reading.rs);
/// and the character bodies' states.
pub(super) fn readings(
    b: &Rapier,
    w: &World,
    (joints, inputs): (
        &[deep_canvas_physics::backend::JointState],
        Option<&Vec<deep_canvas_physics::backend::Input>>,
    ),
    read: Option<&deep_canvas_physics::backend::State>,
    t: &mut super::Trace,
) -> Vec<CharacterState> {
    let walkers = b.characters();
    let own = |o: &deep_canvas_physics::doc::Output| o.read.of_character() && !o.valued();
    for (id, o) in w.outputs.iter().filter(|(_, o)| own(o)) {
        if let Some(c) = walkers.iter().find(|x| x.id == o.from) {
            let on = match o.read {
                Read::Grounded => c.grounded,
                Read::Sliding => c.sliding,
                Read::Seated => c.seated.is_some(),
                _ => c.crouched,
            };
            let e = t.readings.entry(id.clone()).or_insert((false, Vec::new()));
            e.1.push([f64::from(u8::from(on)), 0.0]);
        }
    }
    if let Some(s) = read {
        deep_canvas_physics::reading::take(
            s,
            w,
            (joints, &walkers),
            (&mut t.change, inputs.map_or(&[][..], Vec::as_slice)),
            &mut t.values,
        );
    }
    walkers
}

/// Body `id`'s state as a reply holds it, with its own state when it is a character body, each
/// shape use it touches named.
pub(super) fn with_character(
    mut state: Value,
    id: &str,
    walkers: &[CharacterState],
    w: &World,
) -> Value {
    if let Some(c) = walkers.iter().find(|c| c.id == id) {
        let touching: Vec<Value> = c.touching.iter().map(|r| shape_use(w, r)).collect();
        state["character"] = json!({"wants": c.wants, "vertical": c.vertical, "grounded": c.grounded,
                                    "sliding": c.sliding, "crouched": c.crouched, "touching": touching,
                                    "stands_on": c.stands_on, "carried": c.carried,
                                    "seated": c.seated});
        if let Some(k) = c.knocked {
            state["character"]["knocked"] = json!(k);
        }
    }
    state
}
