//! Planted programs that belong to no one file, and issue #522's planted restores: what a restore
//! loads in place of the whole-world checkpoint, so the checks that hold a seek, a late input and
//! the kit to a straight run are seen to fail.

use deep_canvas_physics::backend::Checkpoint;
use rapier3d::prelude::*;

use crate::Rapier;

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

impl Kit {
    pub fn named(name: &str) -> Option<Kit> {
        Some(match name {
            "soft_never_steps" => Kit::SoftUnstepped,
            "drag_per_substep" => Kit::DragEachSubstep,
            "spring_without_mass" => Kit::SpringMassless,
            "spring_held_over_substeps" => Kit::SpringHeld,
            "buoyancy_whole_sphere" => Kit::WholeUnderwater,
            "balloon_drops_inflate" => Kit::InflateDropped,
            "tear_at_twice_strain" => Kit::TearsLate,
            "tear_at_half_strain" => Kit::TearsEarly,
            _ => return None,
        })
    }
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
