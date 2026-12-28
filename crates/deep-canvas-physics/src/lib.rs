//! Issue #2009: the physics canvas module `physics.world@1` (canvas primitives: Physics; technical
//! design: The physics module). The world document's reader, the caps a backend declares and the
//! check that holds a world to them, and the backend interface, all in this crate's own types: it
//! depends on no engine, so no backend type crosses it.

pub mod backend;
pub mod bake;
pub mod breakable;
pub mod built;
pub mod caps;
pub mod check;
pub mod cut;
pub mod doc;
pub mod fast;
pub mod golden;
pub mod inertia;
pub mod kit;
pub mod limits;
pub mod module;
pub mod motor;
pub mod nav;
pub mod occurrence;
pub mod overlap;
pub mod pairs;
pub mod plot;
pub mod query;
pub mod reading;
pub mod ring;
pub mod roles;
pub mod scale;
pub mod skin;
pub mod small;
pub mod through;
pub mod track;
pub mod wind;
pub mod wing;
pub mod written;

pub const PLANTED: [&str; 15] = [
    "world_steps_scaled_length",
    "world_ignores_rate",
    "world_keeps_one_entry_a_step",
    "character_steps_with_world",
    "replay_reads_world_at_parent_time",
    "replay_press_skips_world",
    "logic_steps_in_registration_order",
    "derive_reads_controls_latest",
    "launch_from_blends_frames",
    "grab_drags_on_view_plane",
    "series_samples_at_frames",
    "replay_stalls_world",
    "play_bake_drops_read_body",
    "play_bake_keeps_every_body",
    "play_bake_poses_only",
];

pub const SPEED_PLANTED: [&str; 7] = [
    "angular_velocity_in_rad",
    "joint_velocity_reads_coordinate",
    "joint_velocity_reads_zero",
    "joint_velocity_crossing_at_step",
    "joint_velocity_on_any_joint",
    "joint_velocity_from_last_step",
    "step_hash_holds_joint_velocity",
];

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Planted(Option<&'static str>);

impl Planted {
    pub fn module(name: Option<&str>) -> Planted {
        let known = || PLANTED.iter().chain(SPEED_PLANTED.iter());
        Planted(name.and_then(|n| known().find(|p| **p == n).copied()))
    }

    pub fn is(self, name: &str) -> bool {
        self.0 == Some(name)
    }
}
