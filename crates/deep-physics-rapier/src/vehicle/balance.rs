use deep_canvas::ops;
use deep_canvas_physics::backend::{BalanceState, BALANCE_FIELDS};
use deep_canvas_physics::reading;

use super::*;
use crate::tyre::{Curve, Patch};

const TAG: &[u8] = b"deep.balance@1";
const LEANS: f64 = 3.0;
const ROLLS: f64 = 40.0;
const FOOT: f64 = 10.0;
const GRIP_USED: f64 = 0.9;
const STEER_USED: f64 = 0.6;
const ROOM_USED: f64 = 0.7;
const TYRES_GRIP_USED: f64 = 0.8;
const TYRES_ROOM_USED: f64 = 0.25;
const LEAST_SPEED: f64 = 0.5;
const LEAST_UPRIGHT: f64 = 0.1;
const PASSES: usize = 16;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(super) struct Last {
    lean: f32,
    roll_rate: f32,
}

pub(super) struct Foot {
    at: Vector,
    push: Vector,
}

pub(super) struct Contact {
    pub(super) at: Vector,
    pub(super) axle: Vector,
    pub(super) most: f32,
    pub(super) ground: Vector,
    pub(super) under: Option<RigidBodyHandle>,
}

struct Tyres {
    front: Patch,
    spin: f64,
    drift: f64,
    rear_push: f64,
}

struct Ride {
    tyres: Option<Tyres>,
    height: f64,
    ahead: f64,
    length: f64,
    wheelbase: f64,
    loads: [f64; 2],
    inertia: f64,
    mass: f64,
    gravity: f64,
    speed: f64,
    rear_speed: f64,
    yaw_rate: f64,
    grip: f64,
}

impl Ride {
    fn share(&self) -> f64 {
        let (m, h) = (self.mass, self.height);
        m * h / (self.inertia + m * h * h)
    }

    fn turns(&self, steer: f64) -> f64 {
        self.speed * self.speed * ops::tan(steer) / (self.gravity * self.wheelbase)
    }

    fn used(&self) -> (f64, f64) {
        match self.tyres {
            Some(_) => (TYRES_GRIP_USED, TYRES_ROOM_USED),
            None => (GRIP_USED, ROOM_USED),
        }
    }

    fn holds(&self, steer_max: f64) -> f64 {
        let ends = [self.ahead, self.length - self.ahead];
        let carried = self
            .loads
            .iter()
            .zip(ends)
            .map(|(load, across)| load * self.length / (across * self.mass * self.gravity));
        let grip = self.grip * carried.fold(1.0, f64::min).max(0.0);
        (self.used().0 * grip).min(STEER_USED * self.turns(steer_max))
    }

    fn steer(
        &self,
        (lean, roll_rate): (f64, f64),
        (asked, steer_max): (f64, f64),
        lean_max: f64,
        dt: f64,
    ) -> f64 {
        let holds = self.holds(steer_max);
        let most = ops::atan(holds).min(lean_max);
        let wanted = ops::atan(self.turns(asked)).clamp(-most, most);
        let (sin, cos) = (ops::sin(lean), ops::cos(lean).max(LEAST_UPRIGHT));
        let off = wanted - lean;
        let swept = (ops::sin(wanted) - sin).abs();
        let room = holds * swept + ops::cos(wanted) - cos;
        let speed = ops::sqrt((2.0 * self.share() * self.gravity * room).max(0.0));
        let stops = self.used().1 * speed;
        let rate = (LEANS * off.abs()).min(stops).copysign(off);
        let roll = ROLLS * (rate - roll_rate);
        let most = self.grip * self.gravity;
        if let Some(t) = &self.tyres {
            let tips = self.mass * self.gravity * self.height * sin;
            let push = (tips - self.inertia * roll) / (self.height * cos);
            let push = push.clamp(-self.mass * most, self.mass * most) - t.rear_push;
            let points = t.drift + t.front.angle_for(t.spin, push);
            return ops::atan(ops::tan(points.clamp(-steer_max, steer_max)) * cos);
        }
        let push = ((self.gravity * sin - roll / self.share()) / cos).clamp(-most, most);
        let r = self.yaw_rate;
        let swing = r * r * self.height * sin;
        let u = self.rear_speed.max(LEAST_SPEED);
        let turned = (push + swing + self.ahead * r / dt) / (u + self.ahead / dt);
        ops::atan(self.wheelbase * turned / u * cos).clamp(-steer_max, steer_max)
    }
}

fn rot(rb: &RigidBody) -> [f64; 4] {
    let q = rb.rotation();
    [q.x, q.y, q.z, q.w].map(f64::from)
}

fn carried(world: &PhysicsWorld, ground: ColliderHandle, at: Vector) -> Vector {
    match under(world, ground, at) {
        Some(Under::Kinematic(v)) => v,
        Some(Under::Dynamic(h)) => world.bodies[h].velocity_at_point(at),
        None => Vector::ZERO,
    }
}

fn turned(from: f64, to: f64) -> f64 {
    match to - from {
        d if d > 180.0 => d - 360.0,
        d if d < -180.0 => d + 360.0,
        d => d,
    }
}

impl Car {
    pub(super) fn settle(&mut self, world: &PhysicsWorld) {
        self.last = Last {
            lean: reading::lean(rot(&world.bodies[self.chassis])) as f32,
            roll_rate: 0.0,
        };
    }

    pub(super) fn standing(&self, world: &PhysicsWorld) -> Vec<Vector> {
        let wheels = self.ctl.wheels().iter().map(|w| w.raycast_info());
        wheels
            .map(|r| {
                let hit = r.ground_object.filter(|_| r.is_in_contact);
                hit.map_or(Vector::ZERO, |g| carried(world, g, r.contact_point_ws))
            })
            .collect()
    }

    pub(super) fn topples(&self, plant: Plant) -> bool {
        let stands = |b: doc::BikeBalance| b.stand || plant == Plant::AlwaysStands;
        self.spec.balance.is_some_and(|b| !stands(b)) && self.touch.iter().any(Option::is_some)
    }

    pub(super) fn ride(
        &mut self,
        on: grip::Ground,
        world: &PhysicsWorld,
        steer: &mut [f64],
    ) -> Option<Foot> {
        let balance = self.spec.balance?;
        let plant = on.2;
        let dt = f64::from(world.integration_parameters.dt);
        let rb = &world.bodies[self.chassis];
        let lean = reading::lean(rot(rb));
        let last = std::mem::take(&mut self.last);
        let seen = turned(f64::from(last.lean), lean) / dt;
        self.last = Last {
            lean: lean as f32,
            roll_rate: seen as f32,
        };
        let roll_rate = seen + (seen - f64::from(last.roll_rate)) / 2.0;
        let now = (ops::rad(lean), ops::rad(roll_rate));
        let front = self.spec.wheels.values().position(|w| w.steers)?;
        let hits = rays(world, self);
        let [a, b] = hits[..] else { return None };
        let (fore, aft) = if front == 0 { (a, b) } else { (b, a) };
        let foot_at = |hit: Option<(Vector, Vector, ColliderHandle)>, i: usize| {
            let w = self.spec.wheels.values().nth(i)?;
            let low = v3(w.at) - Vector::Y * (w.rest + w.radius) as f32;
            Some(hit.map_or(*rb.position() * low, |h| h.0))
        };
        let (fore_at, aft_at) = (foot_at(fore, front)?, foot_at(aft, 1 - front)?);
        let line = (fore_at - aft_at).normalize_or_zero();
        let up = Vector::Y;
        let left = up.cross(line).normalize_or_zero();
        let heading = left.cross(up);
        let arm = rb.center_of_mass() - aft_at;
        let ground = aft.map_or(Vector::ZERO, |(p, _, g)| carried(world, g, p));
        let inverse = rb.mass_properties().effective_world_inv_inertia;
        let gravity = -f64::from(world.gravity.y * rb.gravity_scale());
        let wheels = self.spec.wheels.values().zip(&self.rubber).zip(&hits);
        let peaks: Vec<Option<f64>> = wheels
            .map(|((w, own), hit)| {
                let g = world.colliders.get((*hit)?.2);
                Some(grip::peak(own.filter(|_| w.tyre.is_some()), w, g, on))
            })
            .collect();
        let load = |i: usize| f64::from(self.ctl.wheels()[i].wheel_suspension_force);
        let patch = |i: usize, at: Vector| {
            let w = self.spec.wheels.values().nth(i)?;
            let under = hits[i].map_or(Vector::ZERO, |(p, _, g)| carried(world, g, p));
            let slip = rb.velocity_at_point(at) - under;
            Some(Patch {
                along: f64::from(heading.dot(slip)),
                across: f64::from(left.dot(slip)),
                load: peaks[i].map_or(0.0, |_| load(i)),
                peak: peaks[i].unwrap_or(0.0),
                ..Patch::new(w.tyre.as_ref()?, w.radius, Curve::Falls)
            })
        };
        let patches = patch(front, fore_at).zip(patch(1 - front, aft_at));
        let tyres = patches.map(|(fore, aft)| Tyres {
            front: Patch {
                along: ops::hypot(fore.along, fore.across),
                ..fore
            },
            spin: self.spin[front],
            drift: ops::atan2(fore.across, fore.along),
            rear_push: aft.push(self.spin[1 - front]).1,
        });
        let ride = Ride {
            tyres,
            height: f64::from((arm - line * line.dot(arm)).length()),
            ahead: f64::from(line.dot(arm)),
            length: f64::from((fore_at - aft_at).length()),
            wheelbase: self.spec.wheelbase(),
            loads: [front, 1 - front].map(load),
            inertia: 1.0 / f64::from(line.dot(inverse * line)),
            mass: f64::from(rb.mass()),
            gravity,
            speed: f64::from(heading.dot(rb.linvel() - ground)),
            rear_speed: f64::from(heading.dot(rb.velocity_at_point(aft_at) - ground)),
            yaw_rate: f64::from(rb.angvel().y),
            grip: peaks.iter().flatten().copied().fold(f64::MAX, f64::min),
        };
        if gravity <= 0.0 || (fore.is_none() && aft.is_none()) {
            return None;
        }
        if ride.speed > balance.speed {
            if fore.is_some() && !matches!(plant, Plant::NoBalance | Plant::HoldsRoll) {
                let max = self.spec.steer_max;
                let turns = (f64::from(self.steer).clamp(-max, max), max);
                let turns = (ops::rad(turns.0), ops::rad(turns.1));
                steer[front] = ops::deg(ride.steer(now, turns, ops::rad(balance.lean_max), dt));
            }
            return None;
        }
        if !balance.stand && plant != Plant::AlwaysStands {
            return None;
        }
        let (lean, rate) = now;
        let whole = ride.inertia + ride.mass * ride.height * ride.height;
        let tips = ride.mass * gravity * ride.height * ops::sin(lean);
        let righting = whole * (FOOT * FOOT * lean + 2.0 * FOOT * rate) + tips;
        let reach = ride.height / 2.0;
        let push = (righting.abs() / reach).min(ride.mass * gravity);
        let side = reach.copysign(righting) as f32;
        Some(Foot {
            at: aft_at + line * line.dot(arm) + left * side,
            push: up * push as f32,
        })
    }

    pub(super) fn balance_state(&self) -> Option<BalanceState> {
        self.spec.balance.map(|_| BalanceState {
            lean: f64::from(self.last.lean),
            roll_rate: f64::from(self.last.roll_rate),
        })
    }

    pub(super) fn balance_canonical(&self) -> Option<Canonical> {
        self.spec.balance.map(|_| Canonical {
            id: self.id.clone(),
            values: vec![self.last.lean, self.last.roll_rate],
            names: &BALANCE_FIELDS,
        })
    }
}

pub(super) fn stand(foot: Option<Foot>, rb: &mut RigidBody) {
    if let Some(f) = foot {
        rb.add_force_at_point(f.push, f.at, false);
    }
}

pub(super) fn hold_sideways(
    world: &mut PhysicsWorld,
    chassis: RigidBodyHandle,
    contacts: &[Contact],
) -> Vec<Vector> {
    let dt = world.integration_parameters.dt;
    let rb = &world.bodies[chassis];
    let m = rb.mass_properties();
    let (inv_mass, inverse) = (m.local_mprops.inv_mass, m.effective_world_inv_inertia);
    let com = rb.center_of_mass();
    let pull = rb.user_force() + world.gravity * (rb.gravity_scale() * rb.mass());
    let mut linear = rb.linvel() + pull * (inv_mass * dt);
    let mut angular = rb.angvel() + inverse * rb.user_torque() * dt;
    let reaches: Vec<f32> = (contacts.iter())
        .map(|c| {
            let below = c.under.map(|h| reach(&world.bodies[h], c.at, c.axle));
            reach(rb, c.at, c.axle) + below.unwrap_or(0.0)
        })
        .collect();
    let mut sums = vec![0.0f32; contacts.len()];
    for _ in 0..PASSES {
        for ((c, reach), sum) in contacts.iter().zip(&reaches).zip(&mut sums) {
            let d = c.at - com;
            let slip = c.axle.dot(linear + angular.cross(d) - c.ground);
            let most = c.most * dt;
            let next = (*sum - slip / reach).clamp(-most, most);
            let impulse = c.axle * (next - *sum);
            linear += impulse * inv_mass;
            angular += inverse * d.cross(impulse);
            *sum = next;
        }
    }
    let rb = &mut world.bodies[chassis];
    (contacts.iter().zip(sums))
        .map(|(c, sum)| {
            let force = c.axle * (sum / dt);
            rb.add_force_at_point(force, c.at, false);
            force
        })
        .collect()
}

pub(super) fn stiff(rb: &mut RigidBody, axis: Vector) {
    let axis = axis.normalize_or_zero();
    rb.add_torque(-axis * axis.dot(rb.user_torque()), false);
    let spin = rb.angvel();
    rb.set_angvel(spin - axis * axis.dot(spin), false);
}

impl Vehicles {
    pub(crate) fn settle(&mut self, id: &str, world: &PhysicsWorld) {
        if let Some(c) = self.car(id) {
            c.settle(world);
        }
    }

    pub(super) fn balance_bytes(&self) -> Vec<u8> {
        if self.cars.iter().all(|c| c.spec.balance.is_none()) {
            return Vec::new();
        }
        let kept: Vec<(f32, f32)> = (self.cars.iter())
            .map(|c| (c.last.lean, c.last.roll_rate))
            .collect();
        let body = crate::frame::encode(&kept);
        [TAG, &(body.len() as u64).to_le_bytes(), &body].concat()
    }

    pub(super) fn balances_from<'a>(&mut self, rest: &'a [u8]) -> &'a [u8] {
        let Some(after) = rest.strip_prefix(TAG) else {
            return rest;
        };
        let (len, after) = after.split_at(8.min(after.len()));
        let len = u64::from_le_bytes(len.try_into().unwrap_or([0; 8])) as usize;
        let (body, after) = after.split_at(len.min(after.len()));
        let kept: Vec<(f32, f32)> = crate::frame::decode(body).unwrap_or_default();
        let dropped = self.plant == Plant::DropBalance;
        for (c, (lean, roll_rate)) in self.cars.iter_mut().zip(kept) {
            c.last = if dropped {
                Last::default()
            } else {
                Last { lean, roll_rate }
            };
        }
        after
    }
}
