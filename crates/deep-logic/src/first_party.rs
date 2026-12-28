//! The build's first-party packs (#416, #981, #953, #980, #1255, #959, #1181, #3604, #5620, #925; canvas
//! primitives: Logic: library interfaces): `packs/interfaces-1.0.0` (physics2d.lib@1, fsm@1, nn.mlp@1),
//! `packs/lanes-1.0.0`, which declares lanes@1 with its reference library,
//! `packs/modslib-1.0.0`, which declares mods.lib@1 with its reference library mods.tree,
//! `packs/process-1.0.0`, which declares process@1 with its reference library (#980),
//! `packs/separation-1.0.0`, which declares separation@1 with its reference library,
//! `packs/circuit-1.0.0`, `circuit-2.0.0` and `circuit-3.0.0`, which declare circuit@1, @2 and @3 with
//! their reference libraries (#1181, #3604, #5620), `sense-1.0.0` (sense.lib@1, its reference
//! sense.sight), `navlib-1.0.0` (#925: nav.lib@1, its reference nav.astar), `behave-1.0.0` (#1805), `story-1.0.0` (#6004) and
//! `team-1.0.0` (#6007), held in the binary so every piece's links resolve.

use std::sync::OnceLock;

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use serde_json::{json, Map, Value};

use crate::links::Pack;

macro_rules! pack_file {
    ($dir:literal, $path:literal) => {
        (
            $path,
            include_bytes!(concat!("../../../packs/", $dir, "/", $path)) as &[u8],
        )
    };
}

/// A pack's assets, each by its path.
type Files = &'static [(&'static str, &'static [u8])];

/// Each first-party pack's `pack.json`, and each asset it lists by its path.
static PACKS: &[(&str, Files)] = &[
    (
        include_str!("../../../packs/interfaces-1.0.0/pack.json"),
        &[
            pack_file!("interfaces-1.0.0", "objects/slide.wasm"),
            pack_file!("interfaces-1.0.0", "fixtures/slide.json"),
            pack_file!("interfaces-1.0.0", "objects/fall.wasm"),
            pack_file!("interfaces-1.0.0", "fixtures/fall.json"),
            pack_file!("interfaces-1.0.0", "objects/physics2d_average.wasm"),
            pack_file!("interfaces-1.0.0", "objects/door.wasm"),
            pack_file!("interfaces-1.0.0", "fixtures/door.json"),
            pack_file!("interfaces-1.0.0", "objects/fsm_lazy.wasm"),
            pack_file!("interfaces-1.0.0", "data/net-4-8-2.bin"),
            pack_file!("interfaces-1.0.0", "data/input-4.bin"),
            pack_file!("interfaces-1.0.0", "objects/net.wasm"),
            pack_file!("interfaces-1.0.0", "fixtures/4-8-2.json"),
            pack_file!("interfaces-1.0.0", "objects/mlp_fused.wasm"),
        ],
    ),
    (
        include_str!("../../../packs/lanes-1.0.0/pack.json"),
        &[
            pack_file!("lanes-1.0.0", "objects/lanes_ref.wasm"),
            pack_file!("lanes-1.0.0", "objects/lanes_planted.wasm"),
            pack_file!("lanes-1.0.0", "objects/straight.wasm"),
            pack_file!("lanes-1.0.0", "fixtures/straight.json"),
            pack_file!("lanes-1.0.0", "objects/merge.wasm"),
            pack_file!("lanes-1.0.0", "fixtures/merge.json"),
            pack_file!("lanes-1.0.0", "objects/lift.wasm"),
            pack_file!("lanes-1.0.0", "fixtures/lift.json"),
            pack_file!("lanes-1.0.0", "objects/straight_own.wasm"),
            pack_file!("lanes-1.0.0", "fixtures/straight_own.json"),
        ],
    ),
    (
        include_str!("../../../packs/modslib-1.0.0/pack.json"),
        &[
            pack_file!("modslib-1.0.0", "objects/mods_tree.wasm"),
            pack_file!("modslib-1.0.0", "objects/mods_stale.wasm"),
            pack_file!("modslib-1.0.0", "data/units.bin"),
            pack_file!("modslib-1.0.0", "objects/stack.wasm"),
            pack_file!("modslib-1.0.0", "data/stack.bin"),
            pack_file!("modslib-1.0.0", "fixtures/stack.json"),
            pack_file!("modslib-1.0.0", "objects/edits.wasm"),
            pack_file!("modslib-1.0.0", "data/edits.bin"),
            pack_file!("modslib-1.0.0", "fixtures/edits.json"),
            pack_file!("modslib-1.0.0", "objects/archer_own.wasm"),
            pack_file!("modslib-1.0.0", "data/archer_own.bin"),
            pack_file!("modslib-1.0.0", "fixtures/archer_own.json"),
        ],
    ),
    (
        include_str!("../../../packs/process-1.0.0/pack.json"),
        &[
            pack_file!("process-1.0.0", "objects/process_ref.wasm"),
            pack_file!("process-1.0.0", "objects/process_drop.wasm"),
            pack_file!("process-1.0.0", "objects/process_over.wasm"),
            pack_file!("process-1.0.0", "objects/steady.wasm"),
            pack_file!("process-1.0.0", "fixtures/steady.json"),
            pack_file!("process-1.0.0", "objects/blocked.wasm"),
            pack_file!("process-1.0.0", "fixtures/blocked.json"),
            pack_file!("process-1.0.0", "objects/grant.wasm"),
            pack_file!("process-1.0.0", "fixtures/grant.json"),
            pack_file!("process-1.0.0", "objects/steady_own.wasm"),
            pack_file!("process-1.0.0", "fixtures/steady_own.json"),
        ],
    ),
    (
        include_str!("../../../packs/separation-1.0.0/pack.json"),
        &[
            pack_file!("separation-1.0.0", "objects/separation_ref.wasm"),
            pack_file!("separation-1.0.0", "objects/once_a_second.wasm"),
            pack_file!("separation-1.0.0", "objects/leaves_band.wasm"),
            pack_file!("separation-1.0.0", "objects/crossing.wasm"),
            pack_file!("separation-1.0.0", "fixtures/crossing.json"),
            pack_file!("separation-1.0.0", "objects/wide.wasm"),
            pack_file!("separation-1.0.0", "fixtures/wide.json"),
            pack_file!("separation-1.0.0", "objects/breach.wasm"),
            pack_file!("separation-1.0.0", "fixtures/breach.json"),
            pack_file!("separation-1.0.0", "objects/delayed.wasm"),
            pack_file!("separation-1.0.0", "fixtures/delayed.json"),
            pack_file!("separation-1.0.0", "objects/narrow.wasm"),
            pack_file!("separation-1.0.0", "fixtures/narrow.json"),
            pack_file!("separation-1.0.0", "objects/approach_own.wasm"),
            pack_file!("separation-1.0.0", "fixtures/approach_own.json"),
        ],
    ),
    (
        include_str!("../../../packs/circuit-1.0.0/pack.json"),
        &[
            pack_file!("circuit-1.0.0", "objects/circuit_ref.wasm"),
            pack_file!("circuit-1.0.0", "objects/kept_current.wasm"),
            pack_file!("circuit-1.0.0", "objects/rated_meter.wasm"),
            pack_file!("circuit-1.0.0", "objects/late_fuse.wasm"),
            pack_file!("circuit-1.0.0", "objects/plug.wasm"),
            pack_file!("circuit-1.0.0", "fixtures/plug.json"),
            pack_file!("circuit-1.0.0", "objects/kettle.wasm"),
            pack_file!("circuit-1.0.0", "fixtures/kettle.json"),
            pack_file!("circuit-1.0.0", "objects/fault.wasm"),
            pack_file!("circuit-1.0.0", "fixtures/fault.json"),
            pack_file!("circuit-1.0.0", "objects/battery.wasm"),
            pack_file!("circuit-1.0.0", "fixtures/battery.json"),
            pack_file!("circuit-1.0.0", "objects/phase.wasm"),
            pack_file!("circuit-1.0.0", "fixtures/phase.json"),
            pack_file!("circuit-1.0.0", "objects/lamp_own.wasm"),
            pack_file!("circuit-1.0.0", "fixtures/lamp_own.json"),
        ],
    ),
    (
        include_str!("../../../packs/circuit-2.0.0/pack.json"),
        &[
            pack_file!("circuit-2.0.0", "objects/circuit_ref.wasm"),
            pack_file!("circuit-2.0.0", "objects/no_magnetic.wasm"),
            pack_file!("circuit-2.0.0", "objects/cold_reset.wasm"),
            pack_file!("circuit-2.0.0", "objects/one_pole.wasm"),
            pack_file!("circuit-2.0.0", "objects/both_ways.wasm"),
            pack_file!("circuit-2.0.0", "objects/primary_current.wasm"),
            pack_file!("circuit-2.0.0", "objects/late_set.wasm"),
            pack_file!("circuit-2.0.0", "objects/late_fuse.wasm"),
            pack_file!("circuit-2.0.0", "objects/overload.wasm"),
            pack_file!("circuit-2.0.0", "fixtures/overload.json"),
            pack_file!("circuit-2.0.0", "objects/short.wasm"),
            pack_file!("circuit-2.0.0", "fixtures/short.json"),
            pack_file!("circuit-2.0.0", "objects/leak.wasm"),
            pack_file!("circuit-2.0.0", "fixtures/leak.json"),
            pack_file!("circuit-2.0.0", "objects/test_button.wasm"),
            pack_file!("circuit-2.0.0", "fixtures/test_button.json"),
            pack_file!("circuit-2.0.0", "objects/stair.wasm"),
            pack_file!("circuit-2.0.0", "fixtures/stair.json"),
            pack_file!("circuit-2.0.0", "objects/doorbell.wasm"),
            pack_file!("circuit-2.0.0", "fixtures/doorbell.json"),
            pack_file!("circuit-2.0.0", "objects/dimmer.wasm"),
            pack_file!("circuit-2.0.0", "fixtures/dimmer.json"),
            pack_file!("circuit-2.0.0", "objects/timer.wasm"),
            pack_file!("circuit-2.0.0", "fixtures/timer.json"),
            pack_file!("circuit-2.0.0", "objects/supply.wasm"),
            pack_file!("circuit-2.0.0", "fixtures/supply.json"),
            pack_file!("circuit-2.0.0", "objects/fuse.wasm"),
            pack_file!("circuit-2.0.0", "fixtures/fuse.json"),
            pack_file!("circuit-2.0.0", "objects/lamp_own.wasm"),
            pack_file!("circuit-2.0.0", "fixtures/lamp_own.json"),
        ],
    ),
    (
        include_str!("../../../packs/circuit-3.0.0/pack.json"),
        &[
            pack_file!("circuit-3.0.0", "objects/circuit_ref.wasm"),
            pack_file!("circuit-3.0.0", "objects/no_magnetic.wasm"),
            pack_file!("circuit-3.0.0", "objects/cold_reset.wasm"),
            pack_file!("circuit-3.0.0", "objects/one_pole.wasm"),
            pack_file!("circuit-3.0.0", "objects/both_ways.wasm"),
            pack_file!("circuit-3.0.0", "objects/primary_current.wasm"),
            pack_file!("circuit-3.0.0", "objects/late_set.wasm"),
            pack_file!("circuit-3.0.0", "objects/late_fuse.wasm"),
            pack_file!("circuit-3.0.0", "objects/instant_volts.wasm"),
            pack_file!("circuit-3.0.0", "objects/overload.wasm"),
            pack_file!("circuit-3.0.0", "fixtures/overload.json"),
            pack_file!("circuit-3.0.0", "objects/short.wasm"),
            pack_file!("circuit-3.0.0", "fixtures/short.json"),
            pack_file!("circuit-3.0.0", "objects/leak.wasm"),
            pack_file!("circuit-3.0.0", "fixtures/leak.json"),
            pack_file!("circuit-3.0.0", "objects/test_button.wasm"),
            pack_file!("circuit-3.0.0", "fixtures/test_button.json"),
            pack_file!("circuit-3.0.0", "objects/stair.wasm"),
            pack_file!("circuit-3.0.0", "fixtures/stair.json"),
            pack_file!("circuit-3.0.0", "objects/doorbell.wasm"),
            pack_file!("circuit-3.0.0", "fixtures/doorbell.json"),
            pack_file!("circuit-3.0.0", "objects/dimmer.wasm"),
            pack_file!("circuit-3.0.0", "fixtures/dimmer.json"),
            pack_file!("circuit-3.0.0", "objects/timer.wasm"),
            pack_file!("circuit-3.0.0", "fixtures/timer.json"),
            pack_file!("circuit-3.0.0", "objects/supply.wasm"),
            pack_file!("circuit-3.0.0", "fixtures/supply.json"),
            pack_file!("circuit-3.0.0", "objects/fuse.wasm"),
            pack_file!("circuit-3.0.0", "fixtures/fuse.json"),
            pack_file!("circuit-3.0.0", "objects/lamp_own.wasm"),
            pack_file!("circuit-3.0.0", "fixtures/lamp_own.json"),
            pack_file!("circuit-3.0.0", "objects/switched.wasm"),
            pack_file!("circuit-3.0.0", "fixtures/switched.json"),
            pack_file!("circuit-3.0.0", "objects/two_supplies.wasm"),
            pack_file!("circuit-3.0.0", "fixtures/two_supplies.json"),
        ],
    ),
    (
        include_str!("../../../packs/physics2d-2.0.0/pack.json"),
        &[
            pack_file!("physics2d-2.0.0", "objects/slide.wasm"),
            pack_file!("physics2d-2.0.0", "fixtures/slide.json"),
            pack_file!("physics2d-2.0.0", "objects/fall.wasm"),
            pack_file!("physics2d-2.0.0", "fixtures/fall.json"),
            pack_file!("physics2d-2.0.0", "objects/one_way.wasm"),
            pack_file!("physics2d-2.0.0", "fixtures/one_way.json"),
            pack_file!("physics2d-2.0.0", "objects/ladder.wasm"),
            pack_file!("physics2d-2.0.0", "fixtures/ladder.json"),
            pack_file!("physics2d-2.0.0", "objects/side_move.wasm"),
            pack_file!("physics2d-2.0.0", "fixtures/side_move.json"),
            pack_file!("physics2d-2.0.0", "objects/physics2d_average.wasm"),
            pack_file!("physics2d-2.0.0", "objects/physics2d_from_below.wasm"),
            pack_file!("physics2d-2.0.0", "objects/physics2d_floats.wasm"),
            pack_file!("physics2d-2.0.0", "objects/side_level.wasm"),
            pack_file!("physics2d-2.0.0", "data/backwards.level"),
        ],
    ),
    (
        include_str!("../../../packs/sense-1.0.0/pack.json"),
        &[
            pack_file!("sense-1.0.0", "objects/sense_sight.wasm"),
            pack_file!("sense-1.0.0", "objects/sense_flat.wasm"),
            pack_file!("sense-1.0.0", "objects/driver.wasm"),
            pack_file!("sense-1.0.0", "data/ridge.bin"),
            pack_file!("sense-1.0.0", "data/ridged.f32"),
            pack_file!("sense-1.0.0", "fixtures/ridge.json"),
            pack_file!("sense-1.0.0", "data/radar.bin"),
            pack_file!("sense-1.0.0", "data/flat.f32"),
            pack_file!("sense-1.0.0", "fixtures/radar.json"),
            pack_file!("sense-1.0.0", "data/ghost.bin"),
            pack_file!("sense-1.0.0", "fixtures/ghost.json"),
            pack_file!("sense-1.0.0", "data/spread.bin"),
            pack_file!("sense-1.0.0", "fixtures/spread.json"),
            pack_file!("sense-1.0.0", "objects/driver_own.wasm"),
            pack_file!("sense-1.0.0", "data/sight_own.bin"),
            pack_file!("sense-1.0.0", "data/small.f32"),
            pack_file!("sense-1.0.0", "fixtures/sight_own.json"),
        ],
    ),
    (
        include_str!("../../../packs/navlib-1.0.0/pack.json"),
        &[
            pack_file!("navlib-1.0.0", "objects/nav_astar.wasm"),
            pack_file!("navlib-1.0.0", "objects/nav_heuristic_1_5.wasm"),
            pack_file!("navlib-1.0.0", "objects/nav_funnel_skips_corner.wasm"),
            pack_file!("navlib-1.0.0", "objects/nav_follow_never_slows.wasm"),
            pack_file!("navlib-1.0.0", "objects/nav_ignores_budget.wasm"),
            pack_file!("navlib-1.0.0", "objects/nav_follow_never_reports.wasm"),
            pack_file!("navlib-1.0.0", "objects/nav_follow_to_next_waypoint.wasm"),
            pack_file!("navlib-1.0.0", "objects/nav_follow_waits_for_arrival.wasm"),
            pack_file!("navlib-1.0.0", "objects/nav_clamp_end_only.wasm"),
            pack_file!("navlib-1.0.0", "data/maze.navg"),
            pack_file!("navlib-1.0.0", "objects/paths.wasm"),
            pack_file!("navlib-1.0.0", "fixtures/paths.json"),
            pack_file!("navlib-1.0.0", "data/open.navg"),
            pack_file!("navlib-1.0.0", "objects/budget.wasm"),
            pack_file!("navlib-1.0.0", "fixtures/budget.json"),
            pack_file!("navlib-1.0.0", "data/corridor.navg"),
            pack_file!("navlib-1.0.0", "objects/funnel.wasm"),
            pack_file!("navlib-1.0.0", "fixtures/funnel.json"),
            pack_file!("navlib-1.0.0", "objects/follow.wasm"),
            pack_file!("navlib-1.0.0", "fixtures/follow.json"),
            pack_file!("navlib-1.0.0", "data/strip_row.navg"),
            pack_file!("navlib-1.0.0", "objects/clamp.wasm"),
            pack_file!("navlib-1.0.0", "fixtures/clamp.json"),
            pack_file!("navlib-1.0.0", "data/strip.navg"),
            pack_file!("navlib-1.0.0", "objects/clamp_own.wasm"),
            pack_file!("navlib-1.0.0", "fixtures/clamp_own.json"),
        ],
    ),
    (
        include_str!("../../../packs/tileslib-1.0.0/pack.json"),
        &[
            pack_file!("tileslib-1.0.0", "objects/tiles_masks.wasm"),
            pack_file!("tileslib-1.0.0", "objects/ignores_diagonals.wasm"),
            pack_file!("tileslib-1.0.0", "objects/edited_cell_only.wasm"),
            pack_file!("tileslib-1.0.0", "objects/counter_variants.wasm"),
            pack_file!("tileslib-1.0.0", "objects/diagonals.wasm"),
            pack_file!("tileslib-1.0.0", "fixtures/diagonals.json"),
            pack_file!("tileslib-1.0.0", "objects/sides.wasm"),
            pack_file!("tileslib-1.0.0", "fixtures/sides.json"),
            pack_file!("tileslib-1.0.0", "objects/corners.wasm"),
            pack_file!("tileslib-1.0.0", "fixtures/corners.json"),
            pack_file!("tileslib-1.0.0", "objects/corners_and_sides.wasm"),
            pack_file!("tileslib-1.0.0", "fixtures/corners_and_sides.json"),
            pack_file!("tileslib-1.0.0", "objects/edges_6.wasm"),
            pack_file!("tileslib-1.0.0", "fixtures/edges_6.json"),
            pack_file!("tileslib-1.0.0", "objects/own.wasm"),
            pack_file!("tileslib-1.0.0", "fixtures/own.json"),
        ],
    ),
    (
        include_str!("../../../packs/behave-1.0.0/pack.json"),
        &[
            pack_file!("behave-1.0.0", "objects/behave_tree.wasm"),
            pack_file!("behave-1.0.0", "objects/behave_sense.wasm"),
            pack_file!("behave-1.0.0", "objects/behave_pick.wasm"),
            pack_file!("behave-1.0.0", "objects/behave_claim.wasm"),
            pack_file!("behave-1.0.0", "objects/bt_guards_on_leaf_end.wasm"),
            pack_file!("behave-1.0.0", "objects/bt_counts_frames.wasm"),
            pack_file!("behave-1.0.0", "objects/bt_hash_order.wasm"),
            pack_file!("behave-1.0.0", "objects/sense_lose_is_radius.wasm"),
            pack_file!("behave-1.0.0", "objects/sense_asks_all.wasm"),
            pack_file!("behave-1.0.0", "objects/pick_skips_unseen.wasm"),
            pack_file!("behave-1.0.0", "objects/claim_read_order.wasm"),
            pack_file!("behave-1.0.0", "data/guard.btr"),
            pack_file!("behave-1.0.0", "data/cooldown.btr"),
            pack_file!("behave-1.0.0", "objects/guard.wasm"),
            pack_file!("behave-1.0.0", "fixtures/guard.json"),
            pack_file!("behave-1.0.0", "objects/cooldown.wasm"),
            pack_file!("behave-1.0.0", "fixtures/cooldown.json"),
            pack_file!("behave-1.0.0", "objects/order.wasm"),
            pack_file!("behave-1.0.0", "fixtures/order.json"),
            pack_file!("behave-1.0.0", "objects/pace.wasm"),
            pack_file!("behave-1.0.0", "fixtures/pace.json"),
            pack_file!("behave-1.0.0", "objects/memory.wasm"),
            pack_file!("behave-1.0.0", "fixtures/memory.json"),
            pack_file!("behave-1.0.0", "objects/cap.wasm"),
            pack_file!("behave-1.0.0", "fixtures/cap.json"),
            pack_file!("behave-1.0.0", "data/pick.navg"),
            pack_file!("behave-1.0.0", "objects/behave_tree_own.wasm"),
            pack_file!("behave-1.0.0", "fixtures/behave_tree_own.json"),
            pack_file!("behave-1.0.0", "objects/behave_sense_own.wasm"),
            pack_file!("behave-1.0.0", "fixtures/behave_sense_own.json"),
            pack_file!("behave-1.0.0", "objects/behave_claim_own.wasm"),
            pack_file!("behave-1.0.0", "fixtures/behave_claim_own.json"),
            pack_file!("behave-1.0.0", "objects/behave_pick_own.wasm"),
            pack_file!("behave-1.0.0", "fixtures/behave_pick_own.json"),
            pack_file!("behave-1.0.0", "objects/bt_guards_on_leaf_end_own.wasm"),
            pack_file!("behave-1.0.0", "fixtures/bt_guards_on_leaf_end_own.json"),
            pack_file!("behave-1.0.0", "objects/bt_counts_frames_own.wasm"),
            pack_file!("behave-1.0.0", "fixtures/bt_counts_frames_own.json"),
            pack_file!("behave-1.0.0", "objects/bt_hash_order_own.wasm"),
            pack_file!("behave-1.0.0", "fixtures/bt_hash_order_own.json"),
            pack_file!("behave-1.0.0", "objects/sense_lose_is_radius_own.wasm"),
            pack_file!("behave-1.0.0", "fixtures/sense_lose_is_radius_own.json"),
            pack_file!("behave-1.0.0", "objects/sense_asks_all_own.wasm"),
            pack_file!("behave-1.0.0", "fixtures/sense_asks_all_own.json"),
            pack_file!("behave-1.0.0", "objects/pick_skips_unseen_own.wasm"),
            pack_file!("behave-1.0.0", "fixtures/pick_skips_unseen_own.json"),
            pack_file!("behave-1.0.0", "objects/claim_read_order_own.wasm"),
            pack_file!("behave-1.0.0", "fixtures/claim_read_order_own.json"),
        ],
    ),
    (
        include_str!("../../../packs/life-1.0.0/pack.json"),
        &[
            pack_file!("life-1.0.0", "objects/life_ref.wasm"),
            pack_file!("life-1.0.0", "objects/life_drifts_by_steps.wasm"),
            pack_file!("life-1.0.0", "objects/life_drops_weights.wasm"),
            pack_file!("life-1.0.0", "objects/life_no_clamp.wasm"),
            pack_file!("life-1.0.0", "objects/life_hash_order.wasm"),
            pack_file!("life-1.0.0", "data/weights.table"),
            pack_file!("life-1.0.0", "data/weights.navg"),
            pack_file!("life-1.0.0", "data/weights.units"),
            pack_file!("life-1.0.0", "objects/weights.wasm"),
            pack_file!("life-1.0.0", "fixtures/weights.json"),
            pack_file!("life-1.0.0", "data/pairs.table"),
            pack_file!("life-1.0.0", "data/pairs.navg"),
            pack_file!("life-1.0.0", "data/pairs.units"),
            pack_file!("life-1.0.0", "objects/affinity.wasm"),
            pack_file!("life-1.0.0", "fixtures/affinity.json"),
            pack_file!("life-1.0.0", "data/order.units"),
            pack_file!("life-1.0.0", "objects/order.wasm"),
            pack_file!("life-1.0.0", "fixtures/order.json"),
            pack_file!("life-1.0.0", "data/hunger30.table"),
            pack_file!("life-1.0.0", "data/hunger30.units"),
            pack_file!("life-1.0.0", "objects/hunger.wasm"),
            pack_file!("life-1.0.0", "fixtures/hunger.json"),
            pack_file!("life-1.0.0", "objects/life_ref_own.wasm"),
            pack_file!("life-1.0.0", "fixtures/life_ref_own.json"),
            pack_file!("life-1.0.0", "objects/life_drifts_by_steps_own.wasm"),
            pack_file!("life-1.0.0", "fixtures/life_drifts_by_steps_own.json"),
            pack_file!("life-1.0.0", "objects/life_drops_weights_own.wasm"),
            pack_file!("life-1.0.0", "fixtures/life_drops_weights_own.json"),
            pack_file!("life-1.0.0", "objects/life_no_clamp_own.wasm"),
            pack_file!("life-1.0.0", "fixtures/life_no_clamp_own.json"),
            pack_file!("life-1.0.0", "objects/life_hash_order_own.wasm"),
            pack_file!("life-1.0.0", "fixtures/life_hash_order_own.json"),
            pack_file!("life-1.0.0", "objects/life_table.wasm"),
            pack_file!("life-1.0.0", "data/seventeen_needs.table"),
            pack_file!("life-1.0.0", "data/need_past_count.table"),
        ],
    ),
    (
        include_str!("../../../packs/references-1.0.0/pack.json"),
        &[
            pack_file!("references-1.0.0", "objects/physics2d_ref.wasm"),
            pack_file!("references-1.0.0", "objects/rest_own.wasm"),
            pack_file!("references-1.0.0", "fixtures/rest_own.json"),
            pack_file!("references-1.0.0", "objects/physics2d2_ref.wasm"),
            pack_file!("references-1.0.0", "objects/rest2_own.wasm"),
            pack_file!("references-1.0.0", "fixtures/rest2_own.json"),
            pack_file!("references-1.0.0", "objects/fsm_ref.wasm"),
            pack_file!("references-1.0.0", "objects/lamp_own.wasm"),
            pack_file!("references-1.0.0", "fixtures/lamp_own.json"),
            pack_file!("references-1.0.0", "objects/mlp_ref.wasm"),
            pack_file!("references-1.0.0", "data/net-4-8-2.bin"),
            pack_file!("references-1.0.0", "data/input-4.bin"),
            pack_file!("references-1.0.0", "objects/forward_own.wasm"),
            pack_file!("references-1.0.0", "fixtures/forward_own.json"),
        ],
    ),
    (
        include_str!("../../../packs/geo-1.0.0/pack.json"),
        &[
            pack_file!("geo-1.0.0", "objects/sphere.wasm"),
            pack_file!("geo-1.0.0", "objects/measured.wasm"),
            pack_file!("geo-1.0.0", "fixtures/measured.json"),
        ],
    ),
    (
        include_str!("../../../packs/racelib-1.0.0/pack.json"),
        &[
            pack_file!("racelib-1.0.0", "objects/race_line.wasm"),
            pack_file!("racelib-1.0.0", "objects/race_ignores_curvature.wasm"),
            pack_file!("racelib-1.0.0", "objects/race_never_passes.wasm"),
            pack_file!("racelib-1.0.0", "objects/race_ignores_cars_ahead.wasm"),
            pack_file!("racelib-1.0.0", "objects/race_ignores_skill.wasm"),
            pack_file!("racelib-1.0.0", "objects/race_ignores_catch_up.wasm"),
            pack_file!("racelib-1.0.0", "objects/race_reports_on_line.wasm"),
            pack_file!("racelib-1.0.0", "objects/line.wasm"),
            pack_file!("racelib-1.0.0", "fixtures/line.json"),
            pack_file!("racelib-1.0.0", "objects/bend.wasm"),
            pack_file!("racelib-1.0.0", "fixtures/bend.json"),
            pack_file!("racelib-1.0.0", "objects/bend_own.wasm"),
            pack_file!("racelib-1.0.0", "fixtures/bend_own.json"),
            pack_file!("racelib-1.0.0", "objects/skill.wasm"),
            pack_file!("racelib-1.0.0", "fixtures/skill.json"),
            pack_file!("racelib-1.0.0", "objects/pass.wasm"),
            pack_file!("racelib-1.0.0", "fixtures/pass.json"),
            pack_file!("racelib-1.0.0", "objects/pass_right.wasm"),
            pack_file!("racelib-1.0.0", "fixtures/pass_right.json"),
            pack_file!("racelib-1.0.0", "objects/wait.wasm"),
            pack_file!("racelib-1.0.0", "fixtures/wait.json"),
            pack_file!("racelib-1.0.0", "objects/laps.wasm"),
            pack_file!("racelib-1.0.0", "fixtures/laps.json"),
            pack_file!("racelib-1.0.0", "objects/push.wasm"),
            pack_file!("racelib-1.0.0", "fixtures/push.json"),
            pack_file!("racelib-1.0.0", "objects/refuse.wasm"),
            pack_file!("racelib-1.0.0", "fixtures/refuse.json"),
            pack_file!("racelib-1.0.0", "objects/fuel.wasm"),
            pack_file!("racelib-1.0.0", "fixtures/fuel.json"),
        ],
    ),
    (
        include_str!("../../../packs/roads-1.0.0/pack.json"),
        &[
            pack_file!("roads-1.0.0", "objects/roads.wasm"),
            pack_file!("roads-1.0.0", "objects/roads_ignores_red.wasm"),
            pack_file!("roads-1.0.0", "objects/roads_drives_backwards.wasm"),
            pack_file!("roads-1.0.0", "objects/roads_drops_vehicle.wasm"),
            pack_file!("roads-1.0.0", "objects/roads_no_dwell.wasm"),
            pack_file!("roads-1.0.0", "fixtures/street.shapes"),
            pack_file!("roads-1.0.0", "fixtures/wide.shapes"),
            pack_file!("roads-1.0.0", "fixtures/cross.shapes"),
            pack_file!("roads-1.0.0", "fixtures/fork.shapes"),
            pack_file!("roads-1.0.0", "objects/one_way.wasm"),
            pack_file!("roads-1.0.0", "fixtures/one_way.json"),
            pack_file!("roads-1.0.0", "objects/red.wasm"),
            pack_file!("roads-1.0.0", "fixtures/red.json"),
            pack_file!("roads-1.0.0", "objects/crossed.wasm"),
            pack_file!("roads-1.0.0", "fixtures/crossed.json"),
            pack_file!("roads-1.0.0", "objects/dwell.wasm"),
            pack_file!("roads-1.0.0", "fixtures/dwell.json"),
            pack_file!("roads-1.0.0", "objects/follow.wasm"),
            pack_file!("roads-1.0.0", "fixtures/follow.json"),
            pack_file!("roads-1.0.0", "objects/overtake.wasm"),
            pack_file!("roads-1.0.0", "fixtures/overtake.json"),
            pack_file!("roads-1.0.0", "objects/change.wasm"),
            pack_file!("roads-1.0.0", "fixtures/change.json"),
            pack_file!("roads-1.0.0", "objects/hold.wasm"),
            pack_file!("roads-1.0.0", "fixtures/hold.json"),
            pack_file!("roads-1.0.0", "objects/free.wasm"),
            pack_file!("roads-1.0.0", "fixtures/free.json"),
        ],
    ),
    (
        include_str!("../../../packs/story-1.0.0/pack.json"),
        &[
            pack_file!("story-1.0.0", "objects/story_ref.wasm"),
            pack_file!("story-1.0.0", "objects/story_reads_at_start.wasm"),
            pack_file!("story-1.0.0", "objects/story_cuts_line.wasm"),
            pack_file!("story-1.0.0", "objects/story_picks_by_step.wasm"),
            pack_file!("story-1.0.0", "objects/story_keeps_no_last.wasm"),
            pack_file!("story-1.0.0", "data/talk.stg"),
            pack_file!("story-1.0.0", "data/barks.stg"),
            pack_file!("story-1.0.0", "objects/drive.wasm"),
            pack_file!("story-1.0.0", "data/talk.events"),
            pack_file!("story-1.0.0", "fixtures/talk.json"),
            pack_file!("story-1.0.0", "data/line_60.events"),
            pack_file!("story-1.0.0", "fixtures/line_60.json"),
            pack_file!("story-1.0.0", "data/line_120.events"),
            pack_file!("story-1.0.0", "fixtures/line_120.json"),
            pack_file!("story-1.0.0", "data/later.events"),
            pack_file!("story-1.0.0", "fixtures/later.json"),
            pack_file!("story-1.0.0", "data/cooldown.events"),
            pack_file!("story-1.0.0", "fixtures/cooldown.json"),
            pack_file!("story-1.0.0", "objects/story_ref_own.wasm"),
            pack_file!("story-1.0.0", "data/own.events"),
            pack_file!("story-1.0.0", "fixtures/story_ref_own.json"),
            pack_file!("story-1.0.0", "objects/story_reads_at_start_own.wasm"),
            pack_file!("story-1.0.0", "fixtures/story_reads_at_start_own.json"),
            pack_file!("story-1.0.0", "objects/story_cuts_line_own.wasm"),
            pack_file!("story-1.0.0", "fixtures/story_cuts_line_own.json"),
            pack_file!("story-1.0.0", "objects/story_picks_by_step_own.wasm"),
            pack_file!("story-1.0.0", "fixtures/story_picks_by_step_own.json"),
            pack_file!("story-1.0.0", "objects/story_keeps_no_last_own.wasm"),
            pack_file!("story-1.0.0", "fixtures/story_keeps_no_last_own.json"),
            pack_file!("story-1.0.0", "data/no_source.stg"),
            pack_file!("story-1.0.0", "data/unreached.stg"),
            pack_file!("story-1.0.0", "data/past_end.stg"),
            pack_file!("story-1.0.0", "data/not_theirs.stg"),
            pack_file!("story-1.0.0", "objects/story_graph.wasm"),
        ],
    ),
    (
        include_str!("../../../packs/team-1.0.0/pack.json"),
        &[
            pack_file!("team-1.0.0", "objects/team_ref.wasm"),
            pack_file!("team-1.0.0", "objects/team_keeps_attack_homes.wasm"),
            pack_file!("team-1.0.0", "objects/team_marks_greedy.wasm"),
            pack_file!("team-1.0.0", "objects/team_tests_distance.wasm"),
            pack_file!("team-1.0.0", "objects/team_draws_by_step.wasm"),
            pack_file!("team-1.0.0", "objects/team_tests_centre.wasm"),
            pack_file!("team-1.0.0", "objects/team_offside_at_reception.wasm"),
            pack_file!("team-1.0.0", "data/rules.tmr"),
            pack_file!("team-1.0.0", "objects/drive.wasm"),
            pack_file!("team-1.0.0", "data/shape.frames"),
            pack_file!("team-1.0.0", "fixtures/shape.json"),
            pack_file!("team-1.0.0", "data/marks.frames"),
            pack_file!("team-1.0.0", "fixtures/marks.json"),
            pack_file!("team-1.0.0", "data/paths.frames"),
            pack_file!("team-1.0.0", "fixtures/paths.json"),
            pack_file!("team-1.0.0", "data/contests.frames"),
            pack_file!("team-1.0.0", "fixtures/contests.json"),
            pack_file!("team-1.0.0", "data/lines.frames"),
            pack_file!("team-1.0.0", "fixtures/lines.json"),
            pack_file!("team-1.0.0", "data/offside.frames"),
            pack_file!("team-1.0.0", "fixtures/offside.json"),
            pack_file!("team-1.0.0", "objects/team_ref_own.wasm"),
            pack_file!("team-1.0.0", "data/own.frames"),
            pack_file!("team-1.0.0", "fixtures/team_ref_own.json"),
            pack_file!("team-1.0.0", "objects/team_keeps_attack_homes_own.wasm"),
            pack_file!("team-1.0.0", "fixtures/team_keeps_attack_homes_own.json"),
            pack_file!("team-1.0.0", "objects/team_marks_greedy_own.wasm"),
            pack_file!("team-1.0.0", "fixtures/team_marks_greedy_own.json"),
            pack_file!("team-1.0.0", "objects/team_tests_distance_own.wasm"),
            pack_file!("team-1.0.0", "fixtures/team_tests_distance_own.json"),
            pack_file!("team-1.0.0", "objects/team_draws_by_step_own.wasm"),
            pack_file!("team-1.0.0", "fixtures/team_draws_by_step_own.json"),
            pack_file!("team-1.0.0", "objects/team_tests_centre_own.wasm"),
            pack_file!("team-1.0.0", "fixtures/team_tests_centre_own.json"),
            pack_file!("team-1.0.0", "objects/team_offside_at_reception_own.wasm"),
            pack_file!("team-1.0.0", "fixtures/team_offside_at_reception_own.json"),
            pack_file!("team-1.0.0", "data/no_units.tmr"),
            pack_file!("team-1.0.0", "data/no_ball.tmr"),
            pack_file!("team-1.0.0", "data/pulls_past.tmr"),
            pack_file!("team-1.0.0", "data/band_backwards.tmr"),
            pack_file!("team-1.0.0", "data/cut_short.tmr"),
            pack_file!("team-1.0.0", "objects/team_rules.wasm"),
        ],
    ),
];

pub(crate) fn number(path: &str) -> Option<f64> {
    let value = packs().iter().find_map(|p| p.pointer(path));
    value.and_then(Value::as_f64)
}

/// The first-party packs as a piece's `packs` hold them: name, version, origin `first_party`, and
/// the interfaces each declares.
pub fn packs() -> &'static [Value] {
    // fixed: the first-party packs' listings, read on first use
    static LISTED: OnceLock<Vec<Value>> = OnceLock::new();
    LISTED.get_or_init(|| {
        PACKS
            .iter()
            .map(|(manifest, _)| {
                let m: Value = serde_json::from_str(manifest).expect("a first-party pack's manifest");
                let mut pack = json!({"name": m["name"], "version": m["version"], "origin": "first_party",
                    "libs": m.get("libs").cloned().unwrap_or(json!({})), "interfaces": m["interfaces"]});
                if let Some(layouts) = m.get("layouts") {
                    pack["layouts"] = layouts.clone();
                }
                pack
            })
            .collect()
    })
}

/// The first-party packs, parsed.
pub fn parsed() -> &'static [Pack] {
    // fixed: the first-party packs, parsed on first use
    static PARSED: OnceLock<Vec<Pack>> = OnceLock::new();
    PARSED.get_or_init(|| {
        packs()
            .iter()
            .map(|p| Pack::parse(p).expect("a first-party pack parses"))
            .collect()
    })
}

/// Every asset the first-party packs carry, by sha256, in base64.
pub fn assets() -> &'static Map<String, Value> {
    // fixed: the first-party packs' assets in base64, read on first use
    static ASSETS: OnceLock<Map<String, Value>> = OnceLock::new();
    ASSETS.get_or_init(|| {
        PACKS
            .iter()
            .flat_map(|(_, files)| files.iter())
            .map(|(_, b)| (deep_canvas_sandbox::rewrite::hash(b), json!(B64.encode(b))))
            .collect()
    })
}

pub fn asset(sha: &str) -> Option<&'static [u8]> {
    let files = PACKS.iter().flat_map(|(_, files)| files.iter());
    files
        .map(|(_, bytes)| *bytes)
        .find(|bytes| deep_canvas_sandbox::rewrite::hash(bytes) == sha)
}

const JUDGED: &str = include_str!("first_party_judged.json");

pub fn interfaces() -> Vec<(String, String, Value)> {
    let judged: Value = serde_json::from_str(JUDGED).expect("first_party_judged.json is JSON");
    packs()
        .iter()
        .flat_map(|p| {
            let pack = format!(
                "{}@{}",
                p["name"].as_str().unwrap_or_default(),
                p["version"].as_str().unwrap_or_default()
            );
            let judged = judged[&pack].clone();
            p["interfaces"]
                .as_object()
                .into_iter()
                .flatten()
                .map(move |(name, v)| {
                    let mut v = v.clone();
                    v["judged"] = judged[name].clone();
                    (pack.clone(), name.clone(), v)
                })
                .collect::<Vec<_>>()
        })
        .collect()
}

pub fn recorded_check(pack: &Value, held: &Map<String, Value>) -> Option<Value> {
    let same = |p: &Value| {
        ["name", "version", "origin", "libs", "interfaces"]
            .iter()
            .all(|k| p[*k] == pack[*k])
    };
    if pack["programs"].as_object().is_some_and(|p| !p.is_empty()) {
        return None;
    }
    let at = packs().iter().position(same)?;
    let own = PACKS[at]
        .1
        .iter()
        .map(|(_, b)| deep_canvas_sandbox::rewrite::hash(b));
    if own.clone().any(|sha| !held.contains_key(&sha))
        || held.iter().any(|(sha, b)| assets().get(sha) != Some(b))
    {
        return None;
    }
    let recorded: Value = serde_json::from_str(JUDGED).ok()?;
    let judged = recorded.get(format!(
        "{}@{}",
        pack["name"].as_str()?,
        pack["version"].as_str()?
    ))?;
    let interfaces = parsed()[at]
        .interfaces
        .values()
        .map(|i| {
            Some(json!({"name": i.name, "label": i.label, "digest": i.digest,
                        "judged": judged.get(&i.label)?}))
        })
        .collect::<Option<Vec<_>>>()?;
    Some(json!({"ok": true, "interfaces": interfaces}))
}

pub fn judged_now() -> Value {
    let mut out = Map::new();
    for p in packs() {
        if p["interfaces"].as_object().is_none_or(Map::is_empty) {
            continue;
        }
        let reply = crate::Logic::new(Default::default())
            .handle(&json!({"call": "pack_check", "pack": p, "assets": assets()}));
        let judged: Map<String, Value> = reply["interfaces"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|i| {
                (
                    i["label"].as_str().unwrap_or_default().to_string(),
                    i["judged"].clone(),
                )
            })
            .collect();
        out.insert(
            format!(
                "{}@{}",
                p["name"].as_str().unwrap_or_default(),
                p["version"].as_str().unwrap_or_default()
            ),
            json!(judged),
        );
    }
    Value::Object(out)
}

/// `{"call": "first_party"}`: the build's first-party packs and their assets.
pub fn reply() -> Value {
    json!({"ok": true, "packs": packs(), "assets": assets()})
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_recorded_judgements_are_the_first_party_packs_checks() {
        let now = super::judged_now();
        if std::env::var_os("DEEP_FIRST_PARTY_WRITE").is_some() {
            let path = concat!(env!("CARGO_MANIFEST_DIR"), "/src/first_party_judged.json");
            std::fs::write(
                path,
                format!("{}\n", serde_json::to_string_pretty(&now).unwrap()),
            )
            .unwrap();
        }
        let recorded: serde_json::Value = serde_json::from_str(super::JUDGED).unwrap();
        assert_eq!(recorded, now);
        for (pack, interfaces) in now.as_object().unwrap() {
            for (name, judged) in interfaces.as_object().unwrap() {
                for j in judged.as_array().unwrap() {
                    assert!(
                        j["fails"].is_string(),
                        "{pack}'s {name}: each planted library fails a fixture: {j}"
                    );
                }
            }
        }
    }

    #[test]
    fn a_first_party_pack_takes_its_recorded_check_only_with_its_own_bytes() {
        let pack = super::packs()
            .iter()
            .find(|p| p["name"] == "behave")
            .unwrap();
        let held = super::assets().clone();
        let checked = super::recorded_check(pack, &held).expect("behave@1.0.0's recorded check");
        let labels: Vec<&str> = (checked["interfaces"].as_array().unwrap().iter())
            .map(|i| i["label"].as_str().unwrap())
            .collect();
        assert_eq!(labels, ["bt@1", "perceive.lib@1"]);
        assert!(checked["interfaces"][0]["judged"]
            .as_array()
            .is_some_and(|j| j.len() == 3));
        let mut changed = held.clone();
        let sha = pack["libs"]["behave.tree@1.0.0"]["asset"].as_str().unwrap();
        changed.insert(sha.into(), serde_json::json!("AAAA"));
        assert_eq!(super::recorded_check(pack, &changed), None);
        let mut missing = held.clone();
        missing.remove(sha);
        assert_eq!(super::recorded_check(pack, &missing), None);
        let mut other = pack.clone();
        other["libs"]["behave.tree@1.0.0"]["exports"] = serde_json::json!(["bt_init"]);
        assert_eq!(super::recorded_check(&other, &held), None);
        let mut programmed = pack.clone();
        programmed["programs"] = serde_json::json!({"step": {"asset": sha, "fixtures": [sha]}});
        assert_eq!(super::recorded_check(&programmed, &held), None);
    }

    /// Each asset a first-party pack's manifest lists is held here, at its sha256, and nothing else is.
    #[test]
    fn the_binary_holds_every_asset_the_first_party_packs_list() {
        for (manifest, files) in super::PACKS {
            let m: serde_json::Value = serde_json::from_str(manifest).unwrap();
            let listed: Vec<(String, String)> = m["assets"]
                .as_array()
                .unwrap()
                .iter()
                .map(|a| {
                    (
                        a["path"].as_str().unwrap().into(),
                        a["sha256"].as_str().unwrap().into(),
                    )
                })
                .collect();
            let held: Vec<(String, String)> = files
                .iter()
                .map(|(p, b)| (p.to_string(), deep_canvas_sandbox::rewrite::hash(b)))
                .collect();
            assert_eq!(held, listed, "{}", m["name"]);
        }
    }
}
