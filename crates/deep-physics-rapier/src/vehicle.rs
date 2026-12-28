//! Issue #251: vehicle bodies on Rapier's own ray-cast vehicle controller, behind the backend
//! interface (canvas primitives: Body `body@1`: vehicle). Each step, before the backend step,
//! each vehicle body in canonical (priority, ID) order casts each wheel's ray down its chassis
//! against the world as the last step left it. A brake above 0 first holds each touching braking
//! wheel by the controller's own rolling rule, up to its share; then the controller's springs and
//! grip are handed to the step as forces, integrated beside gravity, rather than as the impulses
//! it would apply before it, so a spring settles at g ÷ (2π × hz)² with no leftover speed for its
//! damper to read; and the drive pushes each touching driving wheel by its share. (The controller
//! itself would let a wheel with no load on its spring neither brake nor drive, which the
//! interface's brake and drive don't say.) A chassis asleep rests its controller, and a drive
//! other than 0 wakes it first. The controller, each wheel's spin rate and contact, and the drive,
//! steer and brake each body holds are wrapper state: they ride in the checkpoint after the
//! world's bytes, and in the canonical state after every body's.
//!
//! #2306: ground that moves. A wheel's ray meets any shape but its own chassis's, within the
//! chassis's collision groups. Its spring's damper, its brake and its grip read the chassis's
//! velocity at the contact less the touched body's there, a kinematic body's over the coming step
//! (the pose it is set to reach), which the controller reads only for a dynamic body's grip; and
//! what its spring, drive, brake and grip push the chassis with goes back, equal and opposite, at
//! the contact, to a dynamic body under it, as an impulse over the step, and the wheel spins by
//! its travel over that body. A static or kinematic body takes nothing, so a car on static ground
//! moves exactly as before.
//!
//! #2307: a parked car stays parked. The brake and the grip above read the chassis's velocity
//! before the step, and the step then adds gravity and the world's forces, so on a slope a braked
//! car would gain the slope's pull every step. Each touching wheel therefore also resists its
//! share of that pull along the ground, as a force the step integrates beside it: along its
//! heading up to what its brake has left, sideways up to what its grip × its load has left, and
//! both together within grip × load; a dynamic body under it takes that back too. A sleeping
//! chassis keeps its wheels as they are and writes no wheel occurrence, and wakes on the step a
//! body under one of its wheels moves or wakes.

use std::collections::BTreeMap;
use std::f32::consts::PI;

use deep_canvas_physics::backend::{
    about_x, Canonical, ShapeRef, VehicleState, WheelState, HELD_FIELDS, HELD_LINE_FIELDS,
    HELD_TYRE_FIELDS, HELD_TYRE_LINE_FIELDS, WHEEL_FIELDS,
};
use deep_canvas_physics::doc::{self, World};
use deep_canvas_physics::occurrence::{self, Payload, Raw};
use rapier3d::control::{DynamicRayCastVehicleController, Wheel, WheelTuning};
use rapier3d::dynamics::RigidBodyPosition;
use rapier3d::math::Rotation;
use rapier3d::prelude::*;

use crate::v3;

mod balance;
mod grip;

/// The tag that starts the vehicles a checkpoint carries after the world's bytes.
const TAG: &[u8] = b"deep.vehicles@1";
const LINE_TAG: &[u8] = b"deep.vehicle-lines@1";

/// #251's planted wrong programs, each one criterion's.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Plant {
    #[default]
    None,
    /// Each spring sized on the whole chassis mass, not its share per wheel.
    WholeMassSprings,
    /// Each braking wheel given the whole brake force, not its share.
    WholeBrake,
    /// The steer angle itself clamped at `steer_max`, not the wheel inside the turn.
    ClampSteer,
    /// Both steering wheels turned by the steer angle, with no Ackermann rule.
    ParallelSteer,
    /// A wheel's contact names only the body.
    BodyOnly,
    /// A restored checkpoint leaves out the steer each body holds.
    DropSteer,
    /// A place that keeps each wheel's spin rate, or the chassis's angular velocity.
    PlaceKeepsSpinRate,
    PlaceKeepsAngular,
    /// A check that refuses only a vehicle body's wheel too many (the runner's).
    WheelsOnly,
    /// #2306: the controller as it is: nothing goes back to the body under a wheel, and a
    /// kinematic one's velocity is read as the last step left it, by the brake only.
    GroundTakesNothing,
    /// #2306: each wheel's grip reads the chassis's velocity alone, whatever is under it.
    GripChassisOnly,
    /// #2307: the backend's controller as it is, with no hold (`Car::as_is`).
    NoHold,
    /// #2307: the same, run on a sleeping chassis too, where its pushes pile up as velocity.
    RunsAsleep,
    /// #2307: a hold along a wheel's heading whatever its brake has left.
    HoldPastBrake,
    /// #2307: a hold that also takes out each wheel's slip across the chassis itself.
    HoldTakesSlip,
    /// #2307: a sleeping chassis left asleep when the body under its wheels moves or wakes.
    StaysAsleep,
    BrakeUnlimited,
    CurveHoldsPeak,
    CurvePeakAtAnySlip,
    HandbrakeEveryBrake,
    GripIgnoresGround,
    NoEngineInertia,
    NoRedline,
    OpenHoldsEqual,
    DropSpinRate,
    DropEngineSpeed,
    HoldsRoll,
    NoBalance,
    AlwaysStands,
    HoldsPitch,
    DropBalance,
}

impl Plant {
    pub fn named(name: &str) -> Option<Plant> {
        Some(match name {
            "spring_on_whole_mass" => Plant::WholeMassSprings,
            "brake_whole_force_each_wheel" => Plant::WholeBrake,
            "steer_clamps_angle" => Plant::ClampSteer,
            "steer_parallel" => Plant::ParallelSteer,
            "contact_names_body_only" => Plant::BodyOnly,
            "checkpoint_drops_steer" => Plant::DropSteer,
            "place_keeps_spin_rate" => Plant::PlaceKeepsSpinRate,
            "place_keeps_angular_velocity" => Plant::PlaceKeepsAngular,
            "check_counts_wheels_only" => Plant::WheelsOnly,
            "controller_as_is" => Plant::GroundTakesNothing,
            "grip_reads_chassis_only" => Plant::GripChassisOnly,
            "controller_without_hold" => Plant::NoHold,
            "controller_runs_asleep" => Plant::RunsAsleep,
            "hold_ignores_brake_limit" => Plant::HoldPastBrake,
            "hold_takes_out_side_slip" => Plant::HoldTakesSlip,
            "leaves_asleep_on_moving_ground" => Plant::StaysAsleep,
            "brake_unlimited_by_tyre" => Plant::BrakeUnlimited,
            "tyre_holds_peak_past_it" => Plant::CurveHoldsPeak,
            "tyre_grips_at_peak_any_slip" => Plant::CurvePeakAtAnySlip,
            "handbrake_on_every_braking_wheel" => Plant::HandbrakeEveryBrake,
            "tyre_grip_ignores_ground" => Plant::GripIgnoresGround,
            "engine_without_inertia" => Plant::NoEngineInertia,
            "engine_without_redline" => Plant::NoRedline,
            "open_differential_held_equal" => Plant::OpenHoldsEqual,
            "checkpoint_drops_spin_rate" => Plant::DropSpinRate,
            "checkpoint_drops_engine_speed" => Plant::DropEngineSpeed,
            "balance_locks_roll" => Plant::HoldsRoll,
            "balance_holds_asked_steer" => Plant::NoBalance,
            "balance_stands_without_stand" => Plant::AlwaysStands,
            "balance_holds_pitch" => Plant::HoldsPitch,
            "checkpoint_drops_balance" => Plant::DropBalance,
            _ => return None,
        })
    }
}

/// One vehicle body: its chassis, its wheels as written (by name, the controller's order), the
/// controller, the drive (N), steer (deg) and brake (N) it holds, the turn each wheel made in its
/// last step (rad), its spin rate, and the shape each wheel's ray met as the last step left it.
#[derive(Clone, Debug)]
struct Car {
    id: String,
    chassis: RigidBodyHandle,
    spec: doc::Vehicle,
    ctl: DynamicRayCastVehicleController,
    drive: f32,
    steer: f32,
    brake: f32,
    turned: Vec<f32>,
    touch: Vec<Option<ColliderHandle>>,
    free: f32,
    pushes: f32,
    handbrake: f32,
    throttle: f32,
    gear: i32,
    engine: f64,
    spin: Vec<f64>,
    slips: Vec<(f64, f64)>,
    rubber: Vec<Option<(f32, u32)>>,
    last: balance::Last,
}

/// What a checkpoint carries of one body: its controller, held inputs, spin rates and contacts.
type Kept = (
    DynamicRayCastVehicleController,
    f32,
    f32,
    f32,
    Vec<f32>,
    Vec<Option<ColliderHandle>>,
);

/// The world's vehicle bodies in canonical (priority, ID) order.
#[derive(Clone, Debug, Default)]
pub(crate) struct Vehicles {
    cars: Vec<Car>,
    pub(crate) plant: Plant,
    rule: Option<doc::Rule>,
    rows: std::sync::Arc<crate::pairs::Rows>,
}

/// A controller for `v` on `chassis`, its wheels at rest: each spring k = (m ÷ n) × (2π × hz)²
/// and its damper 2ζ × (m ÷ n) × 2π × hz, which the controller takes per kg of the chassis.
fn controller(
    v: &doc::Vehicle,
    chassis: RigidBodyHandle,
    plant: Plant,
) -> DynamicRayCastVehicleController {
    let mut ctl = DynamicRayCastVehicleController::new(chassis);
    ctl.index_up_axis = 1;
    ctl.index_forward_axis = 2;
    let n = if plant == Plant::WholeMassSprings {
        1.0
    } else {
        v.wheels.len() as f32
    };
    for w in v.wheels.values() {
        let omega = 2.0 * PI * w.hz as f32;
        let damper = 2.0 * w.damping_ratio as f32 * omega / n;
        let tuning = WheelTuning {
            suspension_stiffness: omega * omega / n,
            suspension_compression: damper,
            suspension_damping: damper,
            max_suspension_travel: w.travel as f32,
            side_friction_stiffness: 1.0,
            // The controller would clip a wheel's brake or drive with its sideways push by grip
            // × load; the interface's grip limits only the sideways slip (`drive`, below).
            friction_slip: f32::MAX,
            max_suspension_force: f32::MAX,
        };
        // Its axle along −X, so the heading the controller rolls along, the ground's normal
        // crossed with the axle, is +Z.
        ctl.add_wheel(
            v3(w.at),
            -Vector::Y,
            -Vector::X,
            w.rest as f32,
            w.radius as f32,
            &tuning,
        );
    }
    ctl
}

/// Each wheel's steer, deg, for steer angle `steer` by Ackermann's rule, clamped so the wheel
/// inside the turn stays within `steer_max` (the interface's: doc/vehicle.rs); the planted ones
/// clamp the steer angle itself, or turn each steering wheel by it.
fn steers(v: &doc::Vehicle, steer: f64, plant: Plant) -> Vec<f64> {
    match plant {
        Plant::ClampSteer => v.ackermann(steer.clamp(-v.steer_max, v.steer_max)),
        Plant::ParallelSteer => {
            let delta = steer.clamp(-v.steer_limit(), v.steer_limit());
            let turn = |w: &doc::Wheel| if w.steers { delta } else { 0.0 };
            v.wheels.values().map(turn).collect()
        }
        _ => v.ackermann(steer.clamp(-v.steer_limit(), v.steer_limit())),
    }
}

/// What a wheel's ray of `chassis` meets: a shape on any body but its own, dynamic bodies'
/// included, within the collision groups of the chassis's shape uses taken together; no sensor.
fn meets(world: &PhysicsWorld, chassis: RigidBodyHandle) -> QueryFilter<'static> {
    let none = InteractionGroups::new(Group::empty(), Group::empty(), InteractionTestMode::And);
    let groups = world.bodies[chassis].colliders().iter().fold(none, |g, h| {
        let c = world.colliders[*h].collision_groups();
        InteractionGroups::new(
            g.memberships | c.memberships,
            g.filter | c.filter,
            InteractionTestMode::And,
        )
    });
    QueryFilter::default()
        .exclude_rigid_body(chassis)
        .exclude_sensors()
        .groups(groups)
}

/// The body under a wheel's contact `p` on `ground`, when it isn't static: a kinematic one's
/// velocity there over the coming step, from its pose to the pose it is set to reach, and none to
/// push back; a dynamic one, whose velocity there is read as it changes, and which takes back
/// what the wheel pushes the chassis with.
fn under(world: &PhysicsWorld, ground: ColliderHandle, p: Vector) -> Option<Under> {
    let h = world.colliders.get(ground)?.parent()?;
    let rb = world.bodies.get(h)?;
    if rb.is_dynamic() {
        return Some(Under::Dynamic(h));
    }
    if !rb.is_kinematic() {
        return None;
    }
    let local = rb.mass_properties().local_mprops.local_com;
    let poses = RigidBodyPosition {
        position: *rb.position(),
        next_position: *rb.next_position(),
    };
    let v = poses.interpolate_velocity(world.integration_parameters.inv_dt(), local);
    Some(Under::Kinematic(
        v.velocity_at_point(p, *rb.position() * local),
    ))
}

/// A body under a wheel that isn't static (`under`).
#[derive(Clone, Copy, Debug)]
enum Under {
    Kinematic(Vector),
    Dynamic(RigidBodyHandle),
}

/// How much an impulse along `dir` at `p` changes the velocity of body `rb` there, along `dir`.
fn reach(rb: &RigidBody, p: Vector, dir: Vector) -> f32 {
    let m = rb.mass_properties();
    let d = p - m.world_com;
    let turn = (m.effective_world_inv_inertia * d.cross(dir)).cross(d);
    m.local_mprops.inv_mass + dir.dot(turn)
}

/// Each wheel's ray cast down its chassis from its mount over its rest length and radius,
/// against the world as it stands: the point and normal it meets, and the shape's collider.
fn rays(world: &PhysicsWorld, c: &Car) -> Vec<Option<(Vector, Vector, ColliderHandle)>> {
    let pose = *world.bodies[c.chassis].position();
    let down = pose.rotation * -Vector::Y;
    let queries = world.query_pipeline_with_filter(meets(world, c.chassis));
    c.spec
        .wheels
        .values()
        .map(|w| {
            let ray = Ray::new(pose * v3(w.at), down);
            let hit = queries.cast_ray_and_get_normal(&ray, (w.rest + w.radius) as f32, true);
            hit.map(|(h, i)| (ray.point_at(i.time_of_impact), i.normal, h))
        })
        .collect()
}

/// The brake: each touching braking wheel's rolling resisted by the controller's own rule, the
/// impulse along its heading that brings its contact's rolling to rest against the ground, taken
/// in turn over the wheels a few times so they hold together, each wheel's whole impulse within
/// `most` (its share of the brake over the step) and never past rest, so it never pushes a wheel
/// backwards. The impulses change the chassis's velocity before the step, as a contact's do; a
/// dynamic body under a wheel takes each back at the contact, and its own velocity and give join
/// the rule's. Returns the size of each wheel's whole impulse, by wheel (#2307: what its brake
/// has left for the step is its share less this).
fn hold(world: &mut PhysicsWorld, c: &Car, steer: &[f64], most: &[f32], plant: Plant) -> Vec<f32> {
    // Each braking wheel on the ground: its contact, heading (its axle turned by its steer, on
    // the ground's plane, crossed into the normal), the velocity there of a static or kinematic
    // body under it, and a dynamic body under it.
    let rot = *world.bodies[c.chassis].rotation();
    let hits = rays(world, c);
    let mut used = vec![0.0f32; hits.len()];
    let wheels: Vec<(Vector, Vector, Vector, Option<RigidBodyHandle>, usize)> = hits
        .iter()
        .zip(c.spec.wheels.values())
        .zip(steer)
        .enumerate()
        .filter_map(|(i, ((hit, w), s))| {
            let (p, n, g) = (*hit).filter(|_| w.brakes && most[i] > 0.0)?;
            let axle =
                rot * Rotation::from_axis_angle(Vector::Y, s.to_radians() as f32) * -Vector::X;
            let axle = (axle - n * axle.dot(n)).normalize_or_zero();
            let ground = world
                .colliders
                .get(g)?
                .parent()
                .and_then(|b| world.bodies.get(b));
            let forward = n.cross(axle).normalize_or_zero();
            let (v, back) = match under(world, g, p).filter(|_| plant != Plant::GroundTakesNothing)
            {
                Some(Under::Kinematic(v)) => (v, None),
                Some(Under::Dynamic(h)) => (Vector::ZERO, Some(h)),
                None => (
                    ground.map_or(Vector::ZERO, |b| b.velocity_at_point(p)),
                    None,
                ),
            };
            Some((p, forward, v, back, i))
        })
        .collect();
    let mut total = vec![0.0f32; wheels.len()];
    for _ in 0..HOLD_PASSES {
        for ((p, forward, ground, back, i), sum) in wheels.iter().zip(&mut total) {
            let most = most[*i];
            let rb = &world.bodies[c.chassis];
            let mut denominator = reach(rb, *p, *forward);
            let mut rel = rb.velocity_at_point(*p) - *ground;
            if let Some(b) = back.map(|h| &world.bodies[h]) {
                denominator += reach(b, *p, *forward);
                rel -= b.velocity_at_point(*p);
            }
            let j = -forward.dot(rel) / denominator;
            let next = (*sum + j).clamp(-most, most);
            let impulse = *forward * (next - *sum);
            world.bodies[c.chassis].apply_impulse_at_point(impulse, *p, false);
            if let Some(h) = back {
                world.bodies[*h].apply_impulse_at_point(-impulse, *p, true);
            }
            *sum = next;
        }
    }
    for (w, sum) in wheels.iter().zip(total) {
        used[w.4] = sum.abs();
    }
    used
}

/// A touching wheel's spring push on a chassis `rb` (at the velocities the controller read) with
/// its damper reading the chassis's velocity at the contact less `ground`'s there, by the
/// controller's own rule.
fn sprung(w: &Wheel, rb: &RigidBody, ground: Vector) -> f32 {
    let r = w.raycast_info();
    let n = r.contact_normal_ws;
    let denominator = n.dot(w.suspension());
    let (inv, rel) = if denominator >= -0.1 {
        (1.0 / 0.1, 0.0)
    } else {
        let inv = -1.0 / denominator;
        (
            inv,
            n.dot(rb.velocity_at_point(r.contact_point_ws) - ground) * inv,
        )
    };
    let spring = w.suspension_stiffness * (w.suspension_rest_length - r.suspension_length) * inv;
    let damper = if rel < 0.0 {
        w.damping_compression
    } else {
        w.damping_relaxation
    };
    ((spring - damper * rel) * rb.mass()).max(0.0)
}

/// The controller's grip impulse along `axle` at `p` on a chassis `rb` alone, by its own rule
/// (a fifth of the impulse that stops the slip there), for the slip velocity `slip` along it.
fn grip(rb: &RigidBody, p: Vector, axle: Vector, slip: f32) -> f32 {
    let m = rb.mass_properties();
    let iaj = m.effective_world_inv_inertia * (p - m.world_com).cross(axle);
    -0.2 * slip / (m.local_mprops.inv_mass + iaj.dot(iaj))
}

/// How many times the brake takes its wheels in turn.
const HOLD_PASSES: usize = 4;

/// The rotation `[x, y, z, w]` by `yaw` deg about +Y, then `roll` deg about +X.
fn turn(yaw: f64, roll: f64) -> [f64; 4] {
    // The half-angle sine and cosine of `yaw` (about_x's), as (0, s, 0, c) times (r.x, 0, 0, r.w).
    let [s, _, _, c] = about_x(yaw);
    let r = about_x(roll);
    [c * r[0], s * r[3], -s * r[0], c * r[3]]
}

impl Vehicles {
    /// The world's vehicle bodies, each on its chassis as built.
    pub(crate) fn build(
        &mut self,
        w: &World,
        handles: &std::collections::BTreeMap<String, RigidBodyHandle>,
        (rows, world): (&std::sync::Arc<crate::pairs::Rows>, &PhysicsWorld),
    ) {
        self.rule = Some(w.friction_rule);
        self.rows = rows.clone();
        let mut ids: Vec<&String> = w
            .bodies
            .iter()
            .filter(|(_, b)| b.vehicle.is_some())
            .map(|(id, _)| id)
            .collect();
        ids.sort_by_key(|id| (w.bodies[*id].priority, occurrence::id_order(id)));
        self.cars = ids
            .into_iter()
            .filter_map(|id| {
                let (spec, chassis) = (w.bodies[id].vehicle.clone()?, *handles.get(id)?);
                let ctl = controller(&spec, chassis, self.plant);
                let turned = vec![0.0; spec.wheels.len()];
                let rubber = grip::rubber(&spec, w, rows);
                let idle = spec.engine.as_ref().map_or(0.0, |e| e.idle);
                Some(Car {
                    id: id.clone(),
                    chassis,
                    spec,
                    ctl,
                    drive: 0.0,
                    steer: 0.0,
                    brake: 0.0,
                    touch: vec![None; turned.len()],
                    turned,
                    free: 0.0,
                    pushes: 0.0,
                    handbrake: 0.0,
                    throttle: 0.0,
                    gear: 0,
                    engine: idle / crate::drivetrain::RPM,
                    spin: vec![0.0; rubber.len()],
                    slips: vec![(0.0, 0.0); rubber.len()],
                    rubber,
                    last: balance::Last::default(),
                })
            })
            .collect();
        for c in &mut self.cars {
            c.roll(world);
            c.settle(world);
        }
    }

    /// The bodies in canonical order.
    pub(crate) fn ids(&self) -> Vec<String> {
        self.cars.iter().map(|c| c.id.clone()).collect()
    }

    fn car(&mut self, id: &str) -> Option<&mut Car> {
        self.cars.iter_mut().find(|c| c.id == id)
    }

    /// Holds `drive`, `steer` or `brake` `value` on body `id` until its next; false for a body
    /// that isn't a vehicle.
    pub(crate) fn hold(&mut self, id: &str, kind: &str, value: f64) -> bool {
        let Some(c) = self.car(id) else { return false };
        match kind {
            "drive" => (c.drive, c.free) = (value as f32, 0.0),
            "steer" => c.steer = value as f32,
            _ => c.brake = value as f32,
        }
        true
    }

    pub(crate) fn hold_line(&mut self, id: &str, stall: f64, free: f64) -> bool {
        let Some(c) = self.car(id) else { return false };
        (c.drive, c.free) = (stall as f32, free as f32);
        true
    }

    pub(crate) fn aim(&mut self, caps: &BTreeMap<String, f64>) {
        for c in self.cars.iter_mut().filter(|c| c.free > 0.0) {
            c.pushes = caps.get(&c.id).map_or(c.drive, |f| *f as f32);
        }
    }

    /// A place's reset of body `id`'s wheels: each wheel's spin, spin rate and suspension back at
    /// rest, the drive, steer and brake it holds kept; the `contact_end` each wheel that touched
    /// writes, naming the shape it left. False for a body that isn't a vehicle.
    pub(crate) fn place(
        &mut self,
        id: &str,
        uses: &std::collections::HashMap<ColliderHandle, ShapeRef>,
    ) -> Option<Vec<Raw>> {
        let plant = self.plant;
        let c = self.car(id)?;
        let kept = std::mem::replace(&mut c.ctl, controller(&c.spec, c.chassis, plant));
        if plant == Plant::PlaceKeepsSpinRate {
            // The planted place keeps each wheel as it was, but for its spin.
            for (w, old) in c.ctl.wheels_mut().iter_mut().zip(kept.wheels()) {
                *w = *old;
                w.rotation = 0.0;
            }
        } else {
            c.turned.iter_mut().for_each(|t| *t = 0.0);
        }
        c.spin.iter_mut().for_each(|t| *t = 0.0);
        c.slips.iter_mut().for_each(|t| *t = (0.0, 0.0));
        let ended = vec![None; c.touch.len()];
        let before = std::mem::replace(&mut c.touch, ended);
        Some(c.contacts(uses, &before, &[], plant))
    }

    /// Each wheel's ray cast down its chassis against the world as the step that just ran left
    /// it, over its rest length and radius: the `contact_begin` and `contact_end` each wheel whose
    /// ray started or stopped meeting a shape writes on that step, naming the body's wheel
    /// (`<body>#<wheel>`) and the shape use its ray met.
    pub(crate) fn touch(
        &mut self,
        world: &PhysicsWorld,
        uses: &std::collections::HashMap<ColliderHandle, ShapeRef>,
    ) -> Vec<Raw> {
        let mut out = Vec::new();
        let plant = self.plant;
        for c in &mut self.cars {
            // #2307: a sleeping body's wheels keep their contacts, and write nothing.
            if world.bodies[c.chassis].is_sleeping() {
                continue;
            }
            let hits = rays(world, c);
            let now = hits.iter().map(|h| h.map(|h| h.2)).collect();
            let before = std::mem::replace(&mut c.touch, now);
            let at: Vec<_> = hits.iter().map(|h| h.map(|h| (h.0, h.1))).collect();
            out.extend(c.contacts(uses, &before, &at, plant));
        }
        out
    }

    /// #2307: each sleeping vehicle body's chassis with a dynamic body asleep under one of its
    /// wheels, as a step finds them.
    pub(crate) fn resting(&self, world: &PhysicsWorld) -> Vec<(RigidBodyHandle, RigidBodyHandle)> {
        let asleep =
            |h: RigidBodyHandle| world.bodies[h].is_dynamic() && world.bodies[h].is_sleeping();
        let mut out = Vec::new();
        for c in self.cars.iter().filter(|c| asleep(c.chassis)) {
            let under = c.touch.iter().flatten();
            let under = under.filter_map(|g| world.colliders.get(*g).and_then(|co| co.parent()));
            out.extend(under.filter(|g| asleep(*g)).map(|g| (c.chassis, g)));
        }
        out
    }

    /// #2307: wakes each chassis of `resting` still asleep whose body under a wheel the step
    /// that just ran woke, so both wake on that step.
    pub(crate) fn rouse(
        &self,
        world: &mut PhysicsWorld,
        resting: &[(RigidBodyHandle, RigidBodyHandle)],
    ) {
        if self.plant == Plant::StaysAsleep {
            return;
        }
        for (chassis, ground) in resting {
            if world.bodies[*chassis].is_sleeping() && !world.bodies[*ground].is_sleeping() {
                world.bodies[*chassis].wake_up(true);
            }
        }
    }

    /// Moves body `id` one step through its controller, its pushes handed to the coming step
    /// as forces; `None` for a body that isn't one.
    pub(crate) fn drive(&mut self, id: &str, world: &mut PhysicsWorld) -> Option<()> {
        let plant = self.plant;
        let dt = world.integration_parameters.dt;
        let (rows, rule) = (self.rows.clone(), self.rule);
        let c = self.car(id)?;
        let h = c.chassis;
        if matches!(plant, Plant::NoHold | Plant::RunsAsleep) {
            if c.drive != 0.0 {
                world.bodies[h].wake_up(true);
            }
            let rb = &world.bodies[h];
            let runs = plant == Plant::RunsAsleep || !rb.is_sleeping();
            if runs && rb.is_enabled() && rb.is_dynamic() {
                c.as_is(world);
            }
            return Some(());
        }
        // #2307: as a drive does, a body that moves under one of its wheels wakes it, on that step.
        let throttled = c.throttle > 0.0 && c.gear != 0;
        let pushed = c.drive != 0.0 || throttled || c.topples(plant);
        if pushed || (plant != Plant::StaysAsleep && c.stirred(world)) {
            world.bodies[h].wake_up(true);
        }
        let rb = &world.bodies[h];
        if rb.is_sleeping() || !rb.is_enabled() || !rb.is_dynamic() {
            return Some(());
        }
        let mut steer = steers(&c.spec, f64::from(c.steer), plant);
        let foot = c.ride((&rows, rule, plant), world, &mut steer);
        let count = |f: fn(&doc::Wheel) -> bool| {
            c.spec.wheels.values().filter(|w| f(w)).count().max(1) as f32
        };
        let (drives, brakes) = (count(|w| w.drives), count(|w| w.brakes));
        let brake_share = if plant == Plant::WholeBrake {
            c.brake
        } else {
            c.brake / brakes
        };
        // A brake above 0 keeps every wheel from driving, and holds each touching braking wheel
        // first, so the controller works from the velocities it leaves.
        let shares = grip::shares(c, brake_share, plant, world);
        let most: Vec<f32> = (c.spec.wheels.values().zip(&shares))
            .map(|(w, s)| match w.tyre {
                Some(_) if plant != Plant::BrakeUnlimited => 0.0,
                _ => s * dt,
            })
            .collect();
        let braked = if c.brake > 0.0 || c.handbrake > 0.0 {
            hold(world, c, &steer, &most, plant)
        } else {
            vec![0.0; c.spec.wheels.len()]
        };
        let rb = &world.bodies[h];
        let (v0, w0) = (rb.linvel(), rb.angvel());
        for (w, s) in c.ctl.wheels_mut().iter_mut().zip(steer) {
            w.steering = s.to_radians() as f32;
            // The drive and the brake are the interface's, below: the controller would let a
            // wheel with no load neither drive nor brake.
            (w.engine_force, w.brake) = (0.0, 0.0);
        }
        let spun: Vec<f32> = c.ctl.wheels().iter().map(|w| w.rotation).collect();
        let filter = meets(world, h);
        let queries = world.broad_phase.as_query_pipeline_mut(
            world.narrow_phase.query_dispatcher(),
            &mut world.bodies,
            &mut world.colliders,
            filter,
        );
        c.ctl.update_vehicle(dt, queries);
        // A touching wheel spins by its contact's forward travel over the body under it, which
        // the controller takes over the world.
        for w in c.ctl.wheels_mut().iter_mut() {
            let r = w.raycast_info();
            let (p, n, g) = (r.contact_point_ws, r.contact_normal_ws, r.ground_object);
            let under = g
                .filter(|_| r.is_in_contact)
                .and_then(|g| under(world, g, p));
            let ground = match under.filter(|_| plant != Plant::GroundTakesNothing) {
                Some(Under::Kinematic(v)) => v,
                Some(Under::Dynamic(h)) => world.bodies[h].velocity_at_point(p),
                None => continue,
            };
            let forward = n.cross(w.axle()).normalize_or_zero();
            w.rotation -= forward.dot(ground) * dt / w.radius;
        }
        for ((t, w), s) in c.turned.iter_mut().zip(c.ctl.wheels()).zip(spun) {
            *t = w.rotation - s;
        }
        // The controller applied its pushes as impulses; they go to the step as forces instead.
        let rb = &mut world.bodies[h];
        rb.set_linvel(v0, false);
        rb.set_angvel(w0, false);
        // Each touching wheel's spring push and grip impulse: the controller's on static ground;
        // on a body that isn't, its damper and grip read the chassis's velocity less that body's.
        let pushes: Vec<(f32, f32, Option<RigidBodyHandle>)> = c
            .ctl
            .wheels()
            .iter()
            .map(|w| {
                let r = w.raycast_info();
                let (load, side) = (w.wheel_suspension_force, w.side_impulse);
                let below = r.ground_object.filter(|_| r.is_in_contact);
                let below = below.and_then(|g| under(world, g, r.contact_point_ws));
                let rb = &world.bodies[h];
                let n = r.contact_normal_ws;
                let axle = (w.axle() - n * w.axle().dot(n)).normalize_or_zero();
                let p = r.contact_point_ws;
                match (below, plant) {
                    (None, _) | (_, Plant::GroundTakesNothing) => (load, side, None),
                    (Some(Under::Dynamic(g)), Plant::GripChassisOnly) => {
                        let ground = world.bodies[g].velocity_at_point(p);
                        let slip = axle.dot(rb.velocity_at_point(p));
                        (sprung(w, rb, ground), grip(rb, p, axle, slip), Some(g))
                    }
                    // The controller's grip already reads a dynamic body's velocity.
                    (Some(Under::Dynamic(g)), _) => {
                        let ground = world.bodies[g].velocity_at_point(p);
                        (sprung(w, rb, ground), side, Some(g))
                    }
                    (Some(Under::Kinematic(_)), Plant::GripChassisOnly) => {
                        (sprung(w, rb, Vector::ZERO), side, None)
                    }
                    (Some(Under::Kinematic(v)), _) => {
                        let carried = side - grip(rb, p, axle, axle.dot(v));
                        (sprung(w, rb, v), carried, None)
                    }
                }
            })
            .collect();
        let loads: Vec<f32> = pushes.iter().map(|p| p.0).collect();
        let standing = c.standing(world);
        let tyred = grip::tyres(c, (&rows, rule, plant), world, &loads, &shares);
        let mut back = Vec::new();
        let mut lines = Vec::new();
        // #2307: the pull gravity and the world's forces (`push`, which ran first) will add to
        // the chassis over the step, which its touching wheels share: the braking ones along
        // their headings, all of them sideways.
        let gravity = world.gravity;
        let rb = &mut world.bodies[h];
        let pull = rb.user_force() + gravity * (rb.gravity_scale() * rb.mass());
        let on = |f: fn(&doc::Wheel) -> bool| {
            let wheels = c.ctl.wheels().iter().zip(c.spec.wheels.values());
            let n = wheels.filter(|(w, s)| w.raycast_info().is_in_contact && f(s));
            n.count().max(1) as f32
        };
        let (touching, braking) = (on(|_| true), on(|w| w.brakes));
        let (up, com) = (*rb.rotation() * Vector::Y, rb.center_of_mass());
        let wheels = c.ctl.wheels().iter().zip(c.spec.wheels.values());
        let wheels = wheels.zip(pushes).zip(braked).zip(tyred).enumerate();
        for (i, ((((w, spec), (load, side, below)), braked), tyred)) in wheels {
            let r = w.raycast_info();
            if !r.is_in_contact {
                continue;
            }
            let n = r.contact_normal_ws;
            let axle = (w.axle() - n * w.axle().dot(n)).normalize_or_zero();
            let p = r.contact_point_ws;
            let forward = n.cross(axle).normalize_or_zero();
            let mut pushed = n * load;
            rb.add_force_at_point(pushed, p, false);
            let q = p - up * (up.dot(p - com) * 0.9);
            let balanced = c.spec.balance.is_some();
            let (most, side, tyre_left) = if let Some(t) = tyred {
                let aside = if balanced { 0.0 } else { t.aside };
                let push = forward * t.ahead + axle * aside;
                rb.add_force_at_point(push, p, false);
                pushed += push;
                (t.peak * load, t.aside, Some(t.left))
            } else {
                // A drive pushes each touching driving wheel along its heading by its share.
                if c.brake <= 0.0 && spec.drives && c.force() != 0.0 {
                    let drive = forward * (c.force() / drives);
                    rb.add_force_at_point(drive, p, false);
                    pushed += drive;
                }
                // Its grip resists the sideways slip up to grip × the load its spring carries; at
                // the point the controller applies it, lifted toward the centre of mass by its
                // roll influence of 0.1.
                let most = spec.grip as f32 * load;
                let side = (side / dt).clamp(-most, most);
                if side != 0.0 && !balanced {
                    rb.add_force_at_point(axle * side, q, false);
                    pushed += axle * side;
                }
                (most, side, None)
            };
            // #2307: the hold. It also resists its share of the pull along the ground: along
            // its heading up to what its brake has left of its share, at the contact, as its
            // brake does; sideways up to what its grip has left of grip × load, level with the
            // centre of mass, where the pull acts (at the grip's own point, a tenth of the way
            // down to the contact, a car standing across a 10° slope crept 0.03 m up it in
            // 10 s); and both together within grip × load.
            let along = pull - n * n.dot(pull);
            let left = match plant {
                _ if tyre_left.is_some() => tyre_left.unwrap_or(0.0),
                _ if !spec.brakes && shares[i] <= 0.0 => 0.0,
                Plant::HoldPastBrake => f32::MAX,
                _ => (shares[i] - braked / dt).max(0.0),
            };
            let room = most - side.abs();
            let ahead = (-forward.dot(along) / braking).clamp(-left, left);
            let aside = (-axle.dot(along) / touching).clamp(-room, room);
            let both = deep_canvas::ops::hypot(f64::from(ahead), f64::from(aside)) as f32;
            let within = if both > most { most / both } else { 1.0 };
            if ahead != 0.0 {
                rb.add_force_at_point(forward * (ahead * within), p, false);
                pushed += forward * (ahead * within);
            }
            if aside != 0.0 && !balanced {
                rb.add_force_at_point(axle * (aside * within), p - up * up.dot(p - com), false);
                pushed += axle * (aside * within);
            }
            // The planted hold also takes out the wheel's slip across the chassis itself, by the
            // controller's rule in full, where its grip already takes it out across the wheel.
            if plant == Plant::HoldTakesSlip {
                let across = *rb.rotation() * -Vector::X;
                let across = (across - n * across.dot(n)).normalize_or_zero();
                let stop = grip(rb, p, across, across.dot(rb.velocity_at_point(p))) * 5.0 / dt;
                let stop = (stop / touching).clamp(-room, room);
                rb.add_force_at_point(across * stop, q, false);
                pushed += across * stop;
            }
            back.extend(below.map(|g| (g, pushed, p)));
            if balanced {
                lines.push(balance::Contact {
                    at: p,
                    axle,
                    most: tyred.map_or(most, |t| t.aside.abs()),
                    ground: standing[i],
                    under: below,
                });
            }
        }
        if c.spec.balance.is_some() {
            let rb = &mut world.bodies[h];
            balance::stand(foot, rb);
            let left = Vector::Y.cross(*rb.rotation() * Vector::Z);
            match plant {
                Plant::HoldsRoll => balance::stiff(rb, left.cross(Vector::Y)),
                Plant::HoldsPitch => balance::stiff(rb, left),
                _ => {}
            }
            let held = balance::hold_sideways(world, h, &lines);
            for (c, force) in lines.iter().zip(held) {
                back.extend(c.under.map(|g| (g, force, c.at)));
            }
            if plant == Plant::HoldsRoll {
                balance::stiff(&mut world.bodies[h], left.cross(Vector::Y));
            }
        }
        // A dynamic body under a wheel takes back what the wheel pushed the chassis with, over
        // the step, at its contact.
        for (g, pushed, p) in back {
            world.bodies[g].apply_impulse_at_point(-pushed * dt, p, true);
        }
        Some(())
    }

    /// Each wheel of each vehicle body as `world` stands: its address `<body>#<wheel>`, its hub's
    /// position at its suspension's length below its mount, its rotation `[x, y, z, w]` (the
    /// chassis's, turned by its steer about the chassis's up and by its spin about its axle), and
    /// whether its ray meets a shape.
    pub(crate) fn wheel_poses(
        &self,
        world: &PhysicsWorld,
    ) -> Vec<(String, [f64; 3], [f64; 4], bool)> {
        let mut out = Vec::new();
        for (c, v) in self.cars.iter().zip(self.read(world)) {
            let chassis = world.bodies[c.chassis].position();
            for (spec, state) in c.spec.wheels.values().zip(v.wheels) {
                let hub = *chassis * (v3(spec.at) - Vector::Y * state.length as f32);
                // Turned by its steer about the chassis's up, then by its spin about its axle (X),
                // on pinned math so every machine draws it alike.
                let [x, y, z, w4] = turn(state.steer, state.spin);
                let q =
                    chassis.rotation * Rotation::from_xyzw(x as f32, y as f32, z as f32, w4 as f32);
                let f = |x: f32| f64::from(x);
                let at = format!("{}#{}", c.id, state.name);
                out.push((
                    at,
                    [f(hub.x), f(hub.y), f(hub.z)],
                    [f(q.x), f(q.y), f(q.z), f(q.w)],
                    state.touching,
                ));
            }
        }
        out
    }

    /// Each vehicle body's own state.
    pub(crate) fn read(&self, world: &PhysicsWorld) -> Vec<VehicleState> {
        self.cars
            .iter()
            .map(|c| {
                let steer = match c.spec.balance {
                    Some(_) => (c.ctl.wheels().iter())
                        .map(|w| f64::from(w.steering).to_degrees())
                        .collect(),
                    None => steers(&c.spec, f64::from(c.steer), self.plant),
                };
                let wheels = c
                    .ctl
                    .wheels()
                    .iter()
                    .zip(c.spec.wheels.iter())
                    .zip(steer)
                    .zip(&c.turned)
                    .zip(c.lengths(world))
                    .map(|((((w, (name, spec)), s), t), at)| WheelState {
                        name: name.clone(),
                        spin: f64::from(w.rotation).to_degrees(),
                        spin_rate: f64::from(*t).to_degrees(),
                        touching: at.0,
                        length: at.1.unwrap_or(spec.rest),
                        steer: s,
                    })
                    .collect();
                VehicleState {
                    id: c.id.clone(),
                    wheels,
                    drive: f64::from(c.drive),
                    steer: f64::from(c.steer),
                    brake: f64::from(c.brake),
                    free_speed: (c.free > 0.0).then_some(f64::from(c.free)),
                    balance: c.balance_state(),
                }
            })
            .collect()
    }

    /// Each body's held inputs under its ID, then each wheel's spin, spin rate and contact under
    /// `<body>#<wheel>`, as the backend holds them (deg).
    pub(crate) fn canonical(&self) -> Vec<Canonical> {
        let mut out = Vec::new();
        for c in &self.cars {
            let mut values = vec![c.drive, c.steer, c.brake];
            let names: &'static [&'static str] = match (c.free > 0.0, c.more()) {
                (true, false) => {
                    values.push(c.free);
                    &HELD_LINE_FIELDS
                }
                (false, false) => &HELD_FIELDS,
                (true, true) => {
                    values.push(c.free);
                    c.more_canonical(&mut values);
                    &HELD_TYRE_LINE_FIELDS
                }
                (false, true) => {
                    c.more_canonical(&mut values);
                    &HELD_TYRE_FIELDS
                }
            };
            out.push(Canonical {
                id: c.id.clone(),
                values,
                names,
            });
            out.extend(c.balance_canonical());
            let wheels = c
                .ctl
                .wheels()
                .iter()
                .zip(c.spec.wheels.keys())
                .zip(&c.turned)
                .zip(&c.touch);
            for (((w, name), t), touch) in wheels {
                out.push(Canonical {
                    id: format!("{}#{name}", c.id),
                    values: vec![
                        w.rotation * (180.0 / PI),
                        t * (180.0 / PI),
                        f32::from(u8::from(touch.is_some())),
                    ],
                    names: &WHEEL_FIELDS,
                });
            }
        }
        out
    }

    /// The vehicles as the bytes a checkpoint carries after the world's; none without one, so a
    /// world with no vehicle body checkpoints the bytes it always did.
    pub(crate) fn bytes(&self) -> Vec<u8> {
        if self.cars.is_empty() {
            return Vec::new();
        }
        let held: Vec<Kept> = self
            .cars
            .iter()
            .map(|c| {
                let t = (c.turned.clone(), c.touch.clone());
                (c.ctl.clone(), c.drive, c.steer, c.brake, t.0, t.1)
            })
            .collect();
        let out = crate::frame::tagged(TAG, &crate::frame::encode(&held));
        if self.cars.iter().all(|c| c.free == 0.0) {
            return [out, self.tyre_bytes(), self.balance_bytes()].concat();
        }
        let free: Vec<f32> = self.cars.iter().map(|c| c.free).collect();
        let lines = crate::frame::tagged(LINE_TAG, &crate::frame::encode(&free));
        [out, lines, self.tyre_bytes(), self.balance_bytes()].concat()
    }

    /// Loads the vehicles a checkpoint's bytes after the world carry; the rest of them.
    pub(crate) fn restore<'a>(&mut self, rest: &'a [u8]) -> &'a [u8] {
        let Some((body, after)) = crate::frame::tagged_of(rest, TAG) else {
            return rest;
        };
        let held: Vec<Kept> = crate::frame::decode(body).unwrap_or_default();
        for (c, (ctl, drive, steer, brake, turned, touch)) in self.cars.iter_mut().zip(held) {
            (c.ctl, c.drive, c.steer, c.brake) = (ctl, drive, steer, brake);
            (c.turned, c.touch) = (turned, touch);
            if self.plant == Plant::DropSteer {
                c.steer = 0.0;
            }
            c.free = 0.0;
        }
        let Some((body, after)) = crate::frame::tagged_of(after, LINE_TAG) else {
            let after = self.tyres_from(after);
            return self.balances_from(after);
        };
        let free: Vec<f32> = crate::frame::decode(body).unwrap_or_default();
        for (c, free) in self.cars.iter_mut().zip(free) {
            c.free = free;
        }
        let after = self.tyres_from(after);
        self.balances_from(after)
    }
}

impl Car {
    fn lengths(&self, world: &PhysicsWorld) -> Vec<(bool, Option<f64>)> {
        let cast = |w: &Wheel| w.raycast_info().contact_normal_ws != Vector::ZERO;
        if !self.ctl.wheels().iter().any(cast) {
            return self.placed(world);
        }
        let read = self.ctl.wheels().iter().zip(&self.touch);
        read.map(|(w, touch)| {
            let r = w.raycast_info();
            let length = r.is_in_contact.then_some(f64::from(r.suspension_length));
            (touch.is_some(), length)
        })
        .collect()
    }

    fn placed(&self, world: &PhysicsWorld) -> Vec<(bool, Option<f64>)> {
        let pose = *world.bodies[self.chassis].position();
        let down = pose.rotation * -Vector::Y;
        let filter = meets(world, self.chassis);
        let met: Vec<&Collider> = world
            .colliders
            .iter()
            .filter(|(h, co)| co.is_enabled() && filter.test(&world.bodies, *h, co))
            .map(|(_, co)| co)
            .collect();
        let wheels = self.spec.wheels.values();
        wheels
            .map(|w| {
                let ray = Ray::new(pose * v3(w.at), down);
                let reach = (w.rest + w.radius) as f32;
                let hits = met
                    .iter()
                    .filter_map(|co| co.shape().cast_ray(co.position(), &ray, reach, true));
                let near = hits.min_by(f32::total_cmp).map(f64::from);
                let length = near.map(|d| (d - w.radius).max(w.rest - w.travel));
                (length.is_some(), length)
            })
            .collect()
    }

    fn force(&self) -> f32 {
        if self.free > 0.0 {
            self.pushes
        } else {
            self.drive
        }
    }

    /// #2307's planted wrappers: the backend's controller as it is. Its springs, its brake, its
    /// drive and its grip push the chassis as impulses before the step, from the velocities the
    /// last step left, and the step then adds gravity; a wheel whose spring carries no load
    /// neither brakes nor drives.
    fn as_is(&mut self, world: &mut PhysicsWorld) {
        let dt = world.integration_parameters.dt;
        let steer = steers(&self.spec, f64::from(self.steer), Plant::None);
        let share = |f: fn(&doc::Wheel) -> bool| {
            self.spec.wheels.values().filter(|w| f(w)).count().max(1) as f32
        };
        let (drive, brake) = (
            self.force() / share(|w| w.drives),
            self.brake / share(|w| w.brakes),
        );
        let braked = self.brake > 0.0;
        let wheels = self.ctl.wheels_mut().iter_mut();
        for ((w, spec), s) in wheels.zip(self.spec.wheels.values()).zip(steer) {
            w.steering = s.to_radians() as f32;
            w.engine_force = if spec.drives && !braked { drive } else { 0.0 };
            w.brake = if spec.brakes { brake * dt } else { 0.0 };
        }
        let spun: Vec<f32> = self.ctl.wheels().iter().map(|w| w.rotation).collect();
        let filter = meets(world, self.chassis);
        let queries = world.broad_phase.as_query_pipeline_mut(
            world.narrow_phase.query_dispatcher(),
            &mut world.bodies,
            &mut world.colliders,
            filter,
        );
        self.ctl.update_vehicle(dt, queries);
        for ((t, w), s) in self.turned.iter_mut().zip(self.ctl.wheels()).zip(spun) {
            *t = w.rotation - s;
        }
    }

    /// #2307: whether a body under one of this body's wheels, as its last step left them, moves:
    /// a kinematic one set to another pose over the coming step, or a dynamic one awake and
    /// faster at the wheel's contact than the speed its chassis rests under.
    fn stirred(&self, world: &PhysicsWorld) -> bool {
        let rest = world.bodies[self.chassis]
            .activation()
            .normalized_linear_threshold;
        self.touch.iter().zip(self.ctl.wheels()).any(|(g, w)| {
            let body = g.and_then(|g| world.colliders.get(g)?.parent());
            body.and_then(|b| world.bodies.get(b)).is_some_and(|b| {
                if b.is_kinematic() {
                    b.next_position() != b.position()
                } else {
                    let speed = b.velocity_at_point(w.raycast_info().contact_point_ws);
                    b.is_dynamic() && !b.is_sleeping() && speed.length() > rest
                }
            })
        })
    }

    /// The `contact_end` and `contact_begin` this body's wheels write going from `before` to
    /// their contacts now, each naming the body's wheel and the shape use its ray met; a begun
    /// contact carries its hit's point and normal from `hits`.
    fn contacts(
        &self,
        uses: &std::collections::HashMap<ColliderHandle, ShapeRef>,
        before: &[Option<ColliderHandle>],
        hits: &[Option<(Vector, Vector)>],
        plant: Plant,
    ) -> Vec<Raw> {
        let mut out = Vec::new();
        let wheels = self.spec.wheels.keys().zip(before).zip(&self.touch);
        for (i, ((name, old), new)) in wheels.enumerate() {
            if old == new {
                continue;
            }
            let a = if plant == Plant::BodyOnly {
                self.id.clone()
            } else {
                format!("{}#{name}", self.id)
            };
            let row = |kind: &str, met: ColliderHandle, payload: Payload| {
                let shape = uses.get(&met);
                Raw {
                    kind: occurrence::code(kind).expect("a physics kind"),
                    a: a.clone(),
                    a_use: None,
                    b: shape.map(|s| s.body.clone()),
                    b_use: shape.map(|s| s.index as u32),
                    payload,
                }
            };
            if let Some(h) = old {
                out.push(row("contact_end", *h, Payload::None));
            }
            if let (Some(h), Some(Some((p, n)))) = (new, hits.get(i)) {
                let f = |v: &Vector| [v.x, v.y, v.z];
                let payload = Payload::Contact {
                    point: f(p),
                    normal: f(n),
                };
                out.push(row("contact_begin", *h, payload));
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use deep_canvas_physics::backend::{Backend, Input, Targets};
    use deep_canvas_physics::caps::RAPIER3D;
    use deep_canvas_physics::occurrence::code;
    use deep_canvas_physics::roles::TABLE;
    use serde_json::json;

    use super::Plant;
    use crate::Rapier;

    /// #2307: a car left 4 s on a 100 kg slab lying on the floor, the slab then poked at `push`
    /// m/s: whether the car slept until then (and the slab, when it can sleep), and whether the
    /// poke's step leaves the car awake with its `wake` row.
    fn poked(slab_sleeps: bool, push: f64, plant: Plant) -> (bool, bool) {
        let wheel = |x: f64, z: f64| json!({"at": [x, 0, z], "radius": 0.3, "suspension": {"rest": 0.3, "travel": 0.2, "hz": 2}});
        let wheels = json!({"fl": wheel(0.8, 1.25), "fr": wheel(-0.8, 1.25),
                            "rl": wheel(0.8, -1.25), "rr": wheel(-0.8, -1.25)});
        let doc = json!({
            "kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
            "gravity": [0, -9.81, 0], "mode": "dynamic",
            "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 64, "particles": 0},
            "contact_materials": {"m": {"friction": 0.8, "restitution": 0, "density": 1000}},
            "shapes": {"floor": {"kind": "box", "half": [50, 0.1, 50]},
                       "slab": {"kind": "box", "half": [4, 0.1, 3]},
                       "chassis": {"kind": "box", "half": [0.9, 0.25, 2.0]}},
            "bodies": {
                "floor": {"kind": "static", "shapes": [{"shape": "floor", "contact_material": "m"}],
                          "pose": {"pos": [0, -0.1, 0]}},
                "slab": {"kind": "dynamic", "shapes": [{"shape": "slab", "contact_material": "m"}],
                         "mass": 100, "sleep": slab_sleeps, "pose": {"pos": [0, 0.1, 0]}},
                "car": {"kind": "vehicle", "shapes": [{"shape": "chassis", "contact_material": "m"}],
                        "mass": 1000, "pose": {"pos": [0, 0.8, 0]}, "vehicle": {"wheels": wheels}}}
        });
        let w = deep_canvas_physics::check::check(&doc, &RAPIER3D, &TABLE)
            .unwrap_or_else(|e| panic!("{e:?}"));
        let mut b = Rapier::default();
        b.vehicles.plant = plant;
        b.build(&w).unwrap();
        for _ in 0..480 {
            b.step(&[], &Targets::default()).unwrap();
        }
        let asleep =
            |b: &Rapier, id: &str| b.read().bodies.iter().any(|x| x.id == id && x.sleeping);
        let slept = asleep(&b, "car") && asleep(&b, "slab") == slab_sleeps;
        let tap = Input {
            kind: "poke".into(),
            target: "slab".into(),
            data: json!({"push": [push, 0, 0]}),
        };
        b.step(&[tap], &Targets::default()).unwrap();
        let wake = code("wake");
        let row = b
            .occurrences()
            .iter()
            .any(|r| Some(r.kind) == wake && r.a == "car");
        (slept, row && !asleep(&b, "car"))
    }

    fn hubs(at: f64, steps: usize) -> (Vec<(f64, bool)>, Rapier) {
        let wheel = |x: f64, z: f64| json!({"at": [x, 0, z], "radius": 0.35, "suspension": {"rest": 0.3, "travel": 0.2, "hz": 2}});
        let doc = json!({
            "kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
            "gravity": [0, -9.81, 0], "mode": "dynamic",
            "capacity": {"bodies": 2, "shapes": 2, "joints": 0, "contacts": 64, "particles": 0},
            "contact_materials": {"m": {"friction": 0.8, "restitution": 0, "density": 1000}},
            "shapes": {"floor": {"kind": "box", "half": [50, 0.1, 50]},
                       "chassis": {"kind": "box", "half": [0.8, 0.1, 1.8]}},
            "bodies": {
                "floor": {"kind": "static", "shapes": [{"shape": "floor", "contact_material": "m"}],
                          "pose": {"pos": [0, -0.1, 0]}},
                "car": {"kind": "vehicle", "shapes": [{"shape": "chassis", "contact_material": "m"}],
                        "mass": 1200, "pose": {"pos": [0, at, 0]},
                        "vehicle": {"wheels": {"fl": wheel(0.8, 1.25), "fr": wheel(-0.8, 1.25),
                                               "rl": wheel(0.8, -1.25), "rr": wheel(-0.8, -1.25)}}}}
        });
        let w = deep_canvas_physics::check::check(&doc, &RAPIER3D, &TABLE)
            .unwrap_or_else(|e| panic!("{e:?}"));
        let mut b = Rapier::default();
        b.build(&w).unwrap();
        for _ in 0..steps {
            b.step(&[], &Targets::default()).unwrap();
        }
        let poses = b.vehicles.wheel_poses(&b.world);
        (poses.iter().map(|p| (p.1[1], p.3)).collect(), b)
    }

    #[test]
    fn a_car_reads_its_hubs_and_contacts_as_placed_before_its_first_step() {
        let sag = 9.81 / (4.0 * std::f64::consts::PI).powi(2);
        let stands = 0.35 + 0.3 - sag;
        let ((placed, b), (stepped, _)) = (hubs(stands, 0), hubs(stands, 1));
        for ((at, touching), (then, _)) in placed.iter().zip(&stepped) {
            assert!(
                (at - then).abs() < 1e-4 && (at - 0.35).abs() < 1e-4,
                "{at} m, then {then} m"
            );
            assert!(touching);
        }
        assert!(b
            .vehicles()
            .iter()
            .flat_map(|v| &v.wheels)
            .all(|w| w.touching));
        for (at, touching) in hubs(2.0, 0).0 {
            assert!(
                (at - 1.7).abs() < 1e-6 && !touching,
                "{at} m, touching {touching}"
            );
        }
    }

    #[test]
    fn a_sleeping_car_wakes_on_the_step_the_body_under_it_wakes_or_moves() {
        // A slab asleep under it that wakes, slower than the world's sleep speed.
        assert_eq!(poked(true, 0.01, Plant::None), (true, true));
        // A slab that never sleeps and moves under it.
        assert_eq!(poked(false, 0.5, Plant::None), (true, true));
        // The planted wrapper leaves it asleep on both.
        assert_eq!(poked(true, 0.01, Plant::StaysAsleep), (true, false));
        assert_eq!(poked(false, 0.5, Plant::StaysAsleep), (true, false));
    }
}
