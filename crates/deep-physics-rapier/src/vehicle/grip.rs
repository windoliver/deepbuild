use super::*;
use crate::drivetrain::{self, Run, RPM};
use crate::tyre::{self, Curve, Patch, Spun};

const TAG: &[u8] = b"deep.tyres@1";

#[derive(Clone, Copy, Debug)]
pub(super) struct Pushed {
    pub(super) ahead: f32,
    pub(super) aside: f32,
    pub(super) peak: f32,
    pub(super) left: f32,
}

type Kept = (f32, f32, i32, f64, Vec<f64>, Vec<(f64, f64)>);

pub(super) fn rubber(
    v: &doc::Vehicle,
    w: &World,
    rows: &crate::pairs::Rows,
) -> Vec<Option<(f32, u32)>> {
    v.wheels
        .values()
        .map(|wheel| {
            let id = wheel.contact_material.as_ref()?;
            let m = w.contact_materials.get(id)?;
            Some((m.friction as f32, rows.number(Some(id))))
        })
        .collect()
}

fn mixed(rule: Option<doc::Rule>, a: f32, b: f32) -> f32 {
    match rule.unwrap_or(doc::Rule::Geometric) {
        doc::Rule::Geometric => (a * b).sqrt(),
        doc::Rule::Average => (a + b) / 2.0,
        doc::Rule::Min => a.min(b),
        doc::Rule::Max => a.max(b),
        doc::Rule::Multiply => a * b,
    }
}

fn handbraking(w: &doc::Wheel, plant: Plant) -> bool {
    w.handbrake || (plant == Plant::HandbrakeEveryBrake && w.brakes)
}

pub(super) fn shares(c: &Car, brake_share: f32, plant: Plant, world: &PhysicsWorld) -> Vec<f32> {
    let unlimited = plant == Plant::BrakeUnlimited;
    let touching: Vec<bool> = if c.handbrake > 0.0 || unlimited {
        rays(world, c).iter().map(Option::is_some).collect()
    } else {
        vec![false; c.spec.wheels.len()]
    };
    let split = |force: f32, held: &dyn Fn(&doc::Wheel) -> bool| -> Vec<f32> {
        let holds = (c.spec.wheels.values().zip(&touching)).map(|(w, t)| *t && held(w));
        let holds: Vec<bool> = holds.collect();
        let each = force / holds.iter().filter(|h| **h).count().max(1) as f32;
        holds.iter().map(|h| if *h { each } else { 0.0 }).collect()
    };
    let brake = match unlimited {
        true => split(c.brake, &|w| w.brakes),
        false => (c.spec.wheels.values())
            .map(|w| if w.brakes { brake_share } else { 0.0 })
            .collect(),
    };
    let hand = split(c.handbrake, &|w| handbraking(w, plant));
    brake.iter().zip(hand).map(|(b, h)| b + h).collect()
}

pub(super) type Ground<'a> = (&'a crate::pairs::Rows, Option<doc::Rule>, Plant);

pub(super) fn peak(
    own: Option<(f32, u32)>,
    spec: &doc::Wheel,
    g: Option<&Collider>,
    ground: Ground,
) -> f64 {
    let (Some((own, row)), Some(g)) = (own, g) else {
        return spec.grip;
    };
    if ground.2 == Plant::GripIgnoresGround {
        return spec.grip;
    }
    let friction =
        (ground.0.friction(row, g)).unwrap_or_else(|| mixed(ground.1, own, g.friction()));
    spec.grip * f64::from(friction)
}

pub(super) fn tyres(
    c: &mut Car,
    on: Ground,
    world: &PhysicsWorld,
    loads: &[f32],
    shares: &[f32],
) -> Vec<Option<Pushed>> {
    let plant = on.2;
    let dt = world.integration_parameters.dt;
    let curve = match plant {
        Plant::CurveHoldsPeak => Curve::HoldsPeak,
        Plant::CurvePeakAtAnySlip => Curve::PeakAtAnySlip,
        _ => Curve::Falls,
    };
    let rb = &world.bodies[c.chassis];
    let drives = c.spec.wheels.values().filter(|w| w.drives).count().max(1) as f64;
    let touching = c
        .ctl
        .wheels()
        .iter()
        .filter(|w| w.raycast_info().is_in_contact);
    let share = rb.mass() / touching.count().max(1) as f32;
    let mut asked: Vec<Option<(Spun, f64)>> = Vec::new();
    for (i, (w, spec)) in c
        .ctl
        .wheels()
        .iter()
        .zip(c.spec.wheels.values())
        .enumerate()
    {
        let Some(t) = spec.tyre.as_ref() else {
            asked.push(None);
            continue;
        };
        let r = w.raycast_info();
        let brake = match plant {
            Plant::BrakeUnlimited => 0.0,
            _ => f64::from(shares[i]) * spec.radius,
        };
        let drive = if c.brake <= 0.0 && spec.drives && c.spec.engine.is_none() {
            f64::from(c.force()) / drives * spec.radius
        } else {
            0.0
        };
        let n = r.contact_normal_ws;
        let axle = (w.axle() - n * w.axle().dot(n)).normalize_or_zero();
        let forward = n.cross(axle).normalize_or_zero();
        let p = r.contact_point_ws;
        let patch = r.is_in_contact.then(|| {
            let g = r.ground_object.and_then(|g| world.colliders.get(g));
            let ground = match r.ground_object.and_then(|g| under(world, g, p)) {
                Some(Under::Kinematic(u)) => u,
                Some(Under::Dynamic(h)) => world.bodies[h].velocity_at_point(p),
                None => Vector::ZERO,
            };
            let rel = rb.velocity_at_point(p) - ground;
            Patch {
                along: f64::from(forward.dot(rel)),
                across: f64::from(axle.dot(rel)),
                load: f64::from(loads[i]),
                peak: peak(c.rubber[i], spec, g, on),
                ..Patch::new(t, spec.radius, curve)
            }
        });
        let spun = Spun {
            inertia: t.inertia,
            spin: c.spin[i],
            brake,
            patch,
        };
        asked.push(Some((spun, drive)));
    }
    let mut spins: Vec<Option<f64>> = asked
        .iter()
        .map(|a| {
            a.as_ref()
                .map(|(s, drive)| tyre::turn(&[s], 0.0, s.spin, *drive, f64::from(dt)))
        })
        .collect();
    if let (Some(e), Some(g)) = (c.spec.engine.as_ref(), c.spec.gearbox.as_ref()) {
        let driven: Vec<usize> = (c.spec.wheels.values().enumerate())
            .filter(|(i, w)| w.drives && asked[*i].is_some())
            .map(|(i, _)| i)
            .collect();
        let wheels: Vec<&Spun> = driven
            .iter()
            .filter_map(|i| asked[*i].as_ref().map(|a| &a.0))
            .collect();
        let mut run = Run {
            gear: c.gear,
            share: f64::from(c.throttle),
            speed: c.engine,
            braked: c.brake > 0.0,
            diff: c.spec.differential,
            plant: match plant {
                Plant::NoEngineInertia => drivetrain::Plant::NoEngineInertia,
                Plant::NoRedline => drivetrain::Plant::NoRedline,
                Plant::OpenHoldsEqual => drivetrain::Plant::OpenHoldsEqual,
                _ => drivetrain::Plant::None,
            },
        };
        let out = drivetrain::spins(e, g, &mut run, &wheels, f64::from(dt));
        for (i, x) in driven.iter().zip(out) {
            spins[*i] = Some(x);
        }
        c.engine = run.speed;
    }
    let mut out = Vec::with_capacity(asked.len());
    for (i, (a, x)) in asked.into_iter().zip(spins).enumerate() {
        let (Some((spun, _)), Some(x)) = (a, x) else {
            out.push(None);
            continue;
        };
        c.spin[i] = x;
        let turned = (x * f64::from(dt)) as f32;
        let wheel = &mut c.ctl.wheels_mut()[i];
        wheel.rotation = (wheel.rotation - c.turned[i]) + turned;
        c.turned[i] = turned;
        let Some(patch) = spun.patch else {
            c.slips[i] = (0.0, 0.0);
            out.push(None);
            continue;
        };
        c.slips[i] = tyre::slip_deg(&patch, x);
        let (fx, fy) = match patch.push(x) {
            (_, fy) if plant == Plant::BrakeUnlimited && shares[i] > 0.0 => (0.0, fy),
            push => push,
        };
        let along = patch.along - x * patch.radius;
        let slip = (along * along + patch.across * patch.across).sqrt();
        let most = f64::from(share) * slip / f64::from(dt);
        let size = (fx * fx + fy * fy).sqrt();
        let scale = if size > most && size > 0.0 {
            most / size
        } else {
            1.0
        };
        let (ahead, aside) = ((fx * scale) as f32, (fy * scale) as f32);
        out.push(Some(Pushed {
            ahead,
            aside,
            peak: patch.peak as f32,
            left: (shares[i] - ahead.abs()).max(0.0),
        }));
    }
    out
}

impl Car {
    pub(super) fn roll(&mut self, world: &PhysicsWorld) {
        let rb = &world.bodies[self.chassis];
        let heading = *rb.rotation() * Vector::Z;
        for (i, spec) in self.spec.wheels.values().enumerate() {
            if spec.tyre.is_some() {
                let hub = *rb.position() * crate::v3(spec.at);
                let along = rb.velocity_at_point(hub).dot(heading);
                self.spin[i] = f64::from(along) / spec.radius;
            }
        }
    }

    pub(super) fn more(&self) -> bool {
        self.spec.engine.is_some()
            || (self.spec.wheels.values())
                .any(|w| w.tyre.is_some() || w.handbrake || w.contact_material.is_some())
    }

    pub(super) fn more_canonical(&self, values: &mut Vec<f32>) {
        let rpm = self.engine * RPM;
        values.extend([self.handbrake, self.throttle, self.gear as f32, rpm as f32]);
    }

    pub(super) fn hold_more(
        &mut self,
        kind: &str,
        value: f64,
    ) -> Result<(), (&'static str, String)> {
        let id = &self.id;
        let engined = self.spec.engine.is_some();
        match kind {
            "handbrake" => self.handbrake = value as f32,
            "drive" if engined => {
                let what = format!("{id} has an engine, so throttle and shift drive it, not drive");
                return Err(("inputs/target", what));
            }
            "throttle" | "shift" if !engined => {
                let what = format!("{kind} turns a vehicle body's engine, and {id} has none");
                return Err(("inputs/target", what));
            }
            "throttle" if !(0.0..=1.0).contains(&value) => {
                let what = format!("throttle on {id} takes a share from 0 to 1, not {value}");
                return Err(("inputs/data/share", what));
            }
            "throttle" => self.throttle = value as f32,
            _ => {
                let most = self
                    .spec
                    .gearbox
                    .as_ref()
                    .map_or(0, |g| g.ratios.len() as i32);
                let to = value as i32;
                if f64::from(to) != value || to < -1 || to > most {
                    let what = format!(
                        "shift on {id} goes to {value}, and its gears run from -1 to {most}"
                    );
                    return Err(("inputs/data/to", what));
                }
                self.gear = to;
            }
        }
        Ok(())
    }
}

impl Vehicles {
    pub(crate) fn roll(&mut self, id: &str, world: &PhysicsWorld) {
        if let Some(c) = self.car(id) {
            c.roll(world);
            c.settle(world);
        }
    }

    pub(crate) fn engined(&self, id: &str) -> bool {
        (self.cars.iter()).any(|c| c.id == id && c.spec.engine.is_some())
    }

    pub(crate) fn hold_more(
        &mut self,
        id: &str,
        kind: &str,
        value: f64,
    ) -> Option<Result<(), (&'static str, String)>> {
        Some(self.car(id)?.hold_more(kind, value))
    }

    pub(super) fn tyre_bytes(&self) -> Vec<u8> {
        if !self.cars.iter().any(Car::more) {
            return Vec::new();
        }
        let kept: Vec<Kept> = (self.cars.iter())
            .map(|c| {
                let (spin, slips) = (c.spin.clone(), c.slips.clone());
                (c.handbrake, c.throttle, c.gear, c.engine, spin, slips)
            })
            .collect();
        let body = crate::frame::encode(&kept);
        [TAG, &(body.len() as u64).to_le_bytes(), &body].concat()
    }

    pub(super) fn tyres_from<'a>(&mut self, rest: &'a [u8]) -> &'a [u8] {
        let Some(after) = rest.strip_prefix(TAG) else {
            return rest;
        };
        let (len, after) = after.split_at(8.min(after.len()));
        let len = u64::from_le_bytes(len.try_into().unwrap_or([0; 8])) as usize;
        let (body, after) = after.split_at(len.min(after.len()));
        let kept: Vec<Kept> = crate::frame::decode(body).unwrap_or_default();
        let plant = self.plant;
        for (c, (handbrake, throttle, gear, engine, spin, slips)) in self.cars.iter_mut().zip(kept)
        {
            (c.handbrake, c.throttle, c.gear, c.engine) = (handbrake, throttle, gear, engine);
            (c.spin, c.slips) = (spin, slips);
            if plant == Plant::DropSpinRate {
                c.spin.iter_mut().for_each(|s| *s = 0.0);
                c.turned.iter_mut().for_each(|t| *t = 0.0);
            }
            if plant == Plant::DropEngineSpeed {
                c.engine = 0.0;
            }
        }
        after
    }

    pub(crate) fn drivetrains(&self) -> Vec<deep_canvas_physics::backend::DriveState> {
        (self.cars.iter().filter(|c| c.more()))
            .map(|c| deep_canvas_physics::backend::DriveState {
                id: c.id.clone(),
                handbrake: f64::from(c.handbrake),
                throttle: f64::from(c.throttle),
                gear: c.gear,
                engine_speed: c.spec.engine.as_ref().map(|_| c.engine * RPM),
                wheels: (c.spec.wheels.iter().enumerate())
                    .map(|(i, (name, w))| deep_canvas_physics::backend::TyreState {
                        name: name.clone(),
                        tyre: w.tyre.is_some(),
                        slip_ratio: c.slips[i].0,
                        slip_angle: c.slips[i].1,
                    })
                    .collect(),
            })
            .collect()
    }
}
