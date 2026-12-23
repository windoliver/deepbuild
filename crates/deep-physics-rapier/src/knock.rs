use deep_canvas_physics::occurrence::{code, Payload, Raw};
use rapier3d::dynamics::RigidBodyPosition;
use rapier3d::math::Pose;
use rapier3d::parry::query::{cast_shapes, ShapeCastOptions};
use rapier3d::prelude::*;

use crate::{Rapier, Twin};

#[derive(Clone, Copy)]
pub(crate) struct Motion {
    velocity: RigidBodyVelocity<f32>,
    about: Vector,
}

impl Motion {
    pub(crate) fn at(&self, point: Vector) -> Vector {
        self.velocity.velocity_at_point(point, self.about)
    }

    pub(crate) fn turn(&self) -> Vector {
        self.velocity.angvel
    }
}

struct Meeting {
    after: f32,
    speed: f32,
    point: Vector,
}

impl Rapier {
    fn planned(&self, h: RigidBodyHandle) -> Motion {
        let rb = &self.world.bodies[h];
        let about = rb.mass_properties().local_mprops.local_com;
        let poses = RigidBodyPosition {
            position: *rb.position(),
            next_position: *rb.next_position(),
        };
        let per_second = self.world.integration_parameters.inv_dt();
        Motion {
            velocity: poses.interpolate_velocity(per_second, about),
            about: *rb.position() * about,
        }
    }

    pub(crate) fn motion_of(&self, id: &str) -> Option<Motion> {
        let rb = &self.world.bodies[self.handle_of(id)?];
        Some(Motion {
            velocity: *rb.vels(),
            about: rb.center_of_mass(),
        })
    }

    pub(crate) fn pose_of(&self, id: &str) -> Option<Pose> {
        Some(*self.world.bodies[self.handle_of(id)?].position())
    }

    pub(crate) fn knocked_from(&self, ragdoll: &str) -> Option<(Pose, Pose)> {
        let wk = self.knocked_into(ragdoll)?;
        Some((*self.world.bodies[wk.body].position(), wk.built))
    }

    pub(crate) fn knocked_at(&self, ragdoll: &str) -> Option<u64> {
        self.knocked_into(ragdoll)?.state.knocked
    }

    fn knocked_into(&self, ragdoll: &str) -> Option<&crate::character::Walker> {
        self.walkers.iter().find(|w| {
            let named = w.conf.knock.as_ref().is_some_and(|k| k.ragdoll == ragdoll);
            named && w.state.knocked.is_some()
        })
    }

    pub(crate) fn knocks(&mut self) {
        let Some(limp) = self.limp.clone() else {
            return;
        };
        if self.walkers.iter().all(|w| w.conf.knock.is_none()) {
            return;
        }
        for car in self.vehicles.ids() {
            for i in 0..self.walkers.len() {
                let Some(met) = self.struck(&car, i) else {
                    continue;
                };
                let motion = self.planned(self.walkers[i].body);
                self.drop_character(i, &car, met);
                let ragdoll = self.walkers[i].conf.knock.as_ref();
                let ragdoll = ragdoll.map(|k| k.ragdoll.clone()).unwrap_or_default();
                limp.fall(self, &ragdoll, motion);
            }
        }
    }

    pub(crate) fn unknock(&mut self) {
        if self.twin != Twin::CheckpointWithoutKnock {
            return;
        }
        for wk in &self.walkers {
            let person = &mut self.world.bodies[wk.body];
            let Some(knock) = wk.conf.knock.as_ref().filter(|_| !person.is_enabled()) else {
                continue;
            };
            person.set_enabled(true);
            let bones = format!("{}#", knock.ragdoll);
            for (_, h) in self.bodies.iter().filter(|(id, _)| id.starts_with(&bones)) {
                self.world.bodies[*h].set_enabled(false);
            }
        }
    }

    fn struck(&self, car: &str, i: usize) -> Option<Meeting> {
        let wk = &self.walkers[i];
        let floor = match self.twin {
            Twin::KnockWithoutFloor => 0.0,
            _ => wk.conf.knock.as_ref()?.speed as f32,
        };
        let chassis = &self.world.bodies[self.handle_of(car)?];
        let capsule = &self.world.colliders[wk.collider];
        let person = &self.world.bodies[wk.body];
        let stands = person.is_enabled() && capsule.is_enabled() && wk.state.knocked.is_none();
        if !stands || !chassis.is_enabled() {
            return None;
        }
        let params = &self.world.integration_parameters;
        let walk = self.planned(wk.body);
        let to = *person.position() * *capsule.position_wrt_parent().unwrap_or(&Pose::IDENTITY);
        let sweep = ShapeCastOptions {
            max_time_of_impact: params.dt,
            target_distance: params.prediction_distance(),
            ..ShapeCastOptions::default()
        };
        let meets = |h: &ColliderHandle| {
            let hull = &self.world.colliders[*h];
            let groups = hull.collision_groups();
            if !hull.is_enabled() || hull.is_sensor() || !groups.test(capsule.collision_groups()) {
                return None;
            }
            let from = *chassis.position() * *hull.position_wrt_parent().unwrap_or(&Pose::IDENTITY);
            let (v, w) = (chassis.linvel(), walk.velocity.linvel);
            let hit = cast_shapes(&from, v, hull.shape(), &to, w, capsule.shape(), sweep);
            let hit = hit.ok()??;
            let at = from * hit.witness1;
            let toward = from.rotation * hit.normal1;
            Some(Meeting {
                after: hit.time_of_impact,
                speed: (chassis.velocity_at_point(at) - walk.at(at)).dot(toward),
                point: at + v * hit.time_of_impact,
            })
        };
        let hard = chassis.colliders().iter().filter_map(meets);
        hard.filter(|m| m.speed > 0.0 && m.speed >= floor)
            .min_by(|a, b| a.after.total_cmp(&b.after))
    }

    fn drop_character(&mut self, i: usize, car: &str, met: Meeting) {
        let (step, stays) = (self.step + 1, self.twin == Twin::KnockKeepsCharacter);
        let wk = &mut self.walkers[i];
        let ended = wk.fall(step);
        if !stays {
            let rb = &mut self.world.bodies[wk.body];
            rb.set_next_kinematic_position(*rb.position());
            rb.sleep();
            rb.set_enabled(false);
        }
        let character = wk.state.id.clone();
        self.walked.extend(ended);
        self.walked.push(Raw {
            kind: code("knocked").expect("a physics kind"),
            a: car.into(),
            a_use: None,
            b: Some(character.clone()),
            b_use: None,
            payload: Payload::Knocked {
                vehicle: car.into(),
                character,
                speed: met.speed,
                point: [met.point.x, met.point.y, met.point.z],
            },
        });
    }
}
