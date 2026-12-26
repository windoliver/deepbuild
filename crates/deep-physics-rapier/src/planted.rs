//! The runner's planted wrong programs by name, and issue #522's planted restores: what a restore
//! loads in place of the whole-world checkpoint, so the checks that hold a seek, a late input and
//! the kit to a straight run are seen to fail.

use deep_canvas_physics::backend::Checkpoint;
use rapier3d::prelude::*;

use crate::Rapier;

/// The planted wrong programs, by name.
pub const PLANTED: [&str; 49] = [
    "caps_allow_restitution_threshold",
    "caps_allow_rolling_resistance",
    "caps_allow_dynamic_gear",
    "restore_ignores_version",
    "hash_rounds_1e6",
    "key_omits_frame_rate",
    "key_omits_runtime_digest",
    "role_table_pickup_solid",
    "occurrences_in_engine_order",
    "query_bypasses_backend",
    "query_machines_any",
    "checkpoint_poses_only",
    "fork_on_scrub",
    "restore_keeps_replaced_occurrences",
    "late_entry_forks",
    "ring_drops_oldest",
    "restore_without_warm_start",
    "simulate_runs_all_steps",
    "hinge_coordinate_wraps",
    "checkpoint_drops_turns",
    "speed_cap_silent",
    "joint_force_per_step",
    "solve_cap_reports_success",
    "mass_ratio_declared_only",
    "volume_without_constraint",
    "world_2d_built_on_rapier3d",
    "wind_noise_from_platform_sin",
    "inertia_ignored",
    "inertia_off_diagonal_dropped",
    "set_applies_both",
    "joint_ignores_frame_b_axis",
    "shapeless_mass_ignored",
    "inertia_scale_above_zero_only",
    "inertia_scale_own_centre",
    "occurrences_rebuild_uses",
    "take_reads_twice",
    "motor_cap_held_at_stall",
    "motor_cap_never_past_stall",
    "flat_hit_speed_after_solve",
    "flat_touching_never_cleared",
    "flat_lookup_per_step",
    "acceleration_over_frame",
    "acceleration_across_launch",
    "island_occurrences_in_finish_order",
    "nav_reach_drop_both_ways",
    "active_edges_unclamped",
    "thrust_world_axes",
    "thrust_at_centre",
    "checkpoint_drops_thrust",
];

/// #2098's planted wind noise: the sin of the place and the seed, where the shipped
/// wind reads the closed function list's `noise`, gradient noise on the integer lattice hash.
pub(crate) fn noise_from_sin(p: &[f64], seed: u32) -> f64 {
    deep_canvas::ops::sin(p.iter().sum::<f64>() + f64::from(seed))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kit {
    SoftUnstepped,
    DragEachSubstep,
    SpringMassless,
    SpringHeld,
    WholeUnderwater,
    InflateDropped,
    TearsLate,
    TearsEarly,
}

/// What a planted restore leaves out of the checkpoint it loads.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Restore {
    #[default]
    Whole,
    /// Each body's pose and velocity only, into the world as built: the contact graph, islands,
    /// joint state and warm-start impulses are lost.
    PosesOnly,
    /// The whole world but the contacts' and joints' warm-start impulses: the step after it
    /// applies none of them (Rapier's `warmstart_coefficient` at 0 for that step).
    NoWarmStart,
    /// The whole world but each breakable joint's steps past `breaks_at`, set to zero.
    NoBreakCount,
    /// #2310: the whole world but its articulated joints' coordinates, which stay as built.
    NoCoordinates,
    NoCouplings,
}

impl Rapier {
    /// After a whole restore, takes back what `how` leaves out; `built` is this world's
    /// checkpoint as built from its document, before any step.
    pub fn plant(&mut self, how: Restore, built: &Checkpoint) {
        match how {
            Restore::Whole => {}
            Restore::PosesOnly => {
                let (mut fresh, _): (PhysicsWorld, _) =
                    crate::frame::rigid_of(&built.state).expect("the built world loads back");
                for (_, h) in &self.bodies {
                    let (from, to) = (&self.world.bodies[*h], &mut fresh.bodies[*h]);
                    to.set_position(*from.position(), true);
                    to.set_linvel(from.linvel(), true);
                    to.set_angvel(from.angvel(), true);
                }
                self.world = fresh;
                self.grabs.clear();
            }
            // The warm-start impulses the step after the restore would apply, scaled by 0.
            Restore::NoWarmStart => self.cold = true,
            Restore::NoBreakCount => {
                for (_, h, _) in &self.breakable {
                    if let Some(j) = self.world.impulse_joints.get_mut(*h, false) {
                        // #523: the steps past breaks_at only; the joint's turns stay.
                        let u = j.data.user_data;
                        j.data.user_data = crate::joints::packed(u, 0, crate::joints::turns(u));
                    }
                }
            }
            Restore::NoCoordinates => {
                let (fresh, _): (PhysicsWorld, _) =
                    crate::frame::rigid_of(&built.state).expect("the built world loads back");
                self.world.multibody_joints = fresh.multibody_joints;
            }
            Restore::NoCouplings => {
                for (_, h, _) in &self.links {
                    if let Some((mb, _)) = self.world.multibody_joints.get_mut(*h) {
                        mb.clear_dof_couplings();
                    }
                }
            }
        }
    }
}

#[cfg(feature = "test-nan-plant")]
impl Rapier {
    pub(crate) fn plant_nan(&mut self) {
        if self.step != 10 {
            return;
        }
        for (id, h) in &self.bodies {
            if id == "nan_velocity" {
                let v = Vector::new(f32::NAN, 0.0, 0.0);
                self.world.bodies[*h].set_linvel(v, true);
            }
        }
        let mut used = self.uses.iter();
        let shape = used.find(|(_, u)| u.body == "nan_shape" && u.index == 1);
        if let Some(c) = shape.map(|(c, _)| *c) {
            self.world.colliders[c].set_shape(SharedShape::ball(f32::NAN));
        }
    }
}

#[cfg(feature = "test-f32-sin-by-method")]
pub(crate) fn sin_by_method(x: f32) -> f32 {
    x.sin()
}
