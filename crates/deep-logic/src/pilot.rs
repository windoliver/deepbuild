use std::collections::BTreeMap;

use deep_canvas::camera::{add, cross, dot, length as norm, scale, sub};
use serde_json::Value;

use crate::bad;
use crate::driver::{held_to, wandered, Act, Line};
use crate::grid_bot::{me, plays, Iface, Seat};
use crate::track::Given;
use crate::walker::Region;
use crate::world::World;

const FULL: f64 = 64.0;
const OVER: f64 = 0.5;
const FLICKS: f64 = 705_600_000.0;
const G: f64 = 9.81;
const BANK_TIME: f64 = 0.25;

type V3 = [f64; 3];
type Stick = (String, u32);

#[derive(Clone, Copy, Debug, Default)]
pub struct Plants {
    pub world_axes: bool,
    pub ignores_curvature: bool,
    pub ignores_turn_use: bool,
    pub wings_level: bool,
}

#[derive(Clone, Debug)]
pub struct Path {
    pub points: Vec<V3>,
    pub closed: bool,
}

fn rotate(q: [f64; 4], v: V3) -> V3 {
    let n = q.iter().map(|x| x * x).sum::<f64>().sqrt();
    if n == 0.0 || !n.is_finite() {
        return v;
    }
    let (u, w) = ([q[0] / n, q[1] / n, q[2] / n], q[3] / n);
    let t = scale(cross(u, v), 2.0);
    add(add(v, scale(t, w)), cross(u, t))
}

impl Line<3> {
    fn tangent(&self, s: f64) -> V3 {
        let d = sub(self.point(s + 0.5), self.point(s - 0.5));
        scale(d, 1.0 / norm(d).max(1e-12))
    }
}

fn air(path: &Path, span: f64) -> Option<Line<3>> {
    let mut line = Line::of(path.points.clone(), path.closed, norm)?;
    let k = ((span / 2.0 / line.step()).round() as isize).max(1);
    let arc = 2.0 * k as f64 * line.length / line.segments() as f64;
    let heading = |i: isize| -> Option<V3> {
        let d = sub(
            line.pick(i + 1).or(line.pick(i))?,
            line.pick(i - 1).or(line.pick(i))?,
        );
        (norm(d) > 0.0).then(|| scale(d, 1.0 / norm(d)))
    };
    line.radius = (0..line.at.len() as isize)
        .map(|i| match (heading(i - k), heading(i + k)) {
            (Some(a), Some(b)) => arc / norm(cross(a, b)).atan2(dot(a, b)).max(1e-12),
            _ => f64::INFINITY,
        })
        .collect();
    Some(line)
}

#[derive(Clone, Copy, Debug)]
struct Axis {
    action: usize,
    rate: f64,
}

#[derive(Clone, Copy, PartialEq)]
enum Turn {
    Yaw,
    Pitch,
    Roll,
}

pub struct Pilot {
    line: Line<3>,
    look_ahead: f64,
    turn_use: f64,
    wander: f64,
    turn_accel: f64,
    seed: u64,
    me: usize,
    dt: f64,
    throttle: usize,
    brake: Option<usize>,
    yaw: Option<Axis>,
    pitch: Option<Axis>,
    roll: Option<Axis>,
    gates: Vec<Region>,
    gate: u64,
    lap: u64,
    last_s: Option<f64>,
    held: [bool; 2],
    decel: f64,
    last_speed: Option<f64>,
    sticks: BTreeMap<Stick, [i32; 2]>,
    plants: Plants,
}

impl Pilot {
    pub fn of(
        (bot, iface, play, piece, seed): Seat<'_>,
        path: Option<&Path>,
        plants: Plants,
    ) -> Result<Option<Pilot>, Value> {
        let Some(params) = bot.get("pilot") else {
            return Ok(None);
        };
        let (iface, form) = plays("pilot", "craft", iface, play)?;
        iface.must_list("pilot")?;
        let action = |field: &str, name: Option<&Value>| -> Result<usize, Value> {
            let name = name.and_then(Value::as_str).unwrap_or_default();
            iface.action(name).ok_or_else(|| {
                bad(format!(
                    "the craft form's {field} names the action {name}, which the interface doesn't declare"
                ))
            })
        };
        let throttle = action("throttle", form.get("throttle"))?;
        let brake = form
            .get("brake")
            .map(|b| action("brake", Some(b)))
            .transpose()?;
        let axis = |field: &str| -> Result<Option<Axis>, Value> {
            let Some(a) = form.get(field) else {
                return Ok(None);
            };
            let action = action(&format!("{field}.action"), a.get("action"))?;
            if iface.actions[action].args != "stick" {
                return Err(bad(format!(
                    "the craft form's {field}.action {} takes args {}, not stick",
                    iface.actions[action].name, iface.actions[action].args
                )));
            }
            let rate = a
                .get("rate")
                .and_then(Value::as_f64)
                .filter(|r| *r > 0.0)
                .ok_or_else(|| {
                    bad(format!(
                        "the craft form's {field}.rate is the turn its full stick gives, in deg/s above 0"
                    ))
                })?;
            Ok(Some(Axis { action, rate }))
        };
        let (yaw, pitch, roll) = (axis("yaw")?, axis("pitch")?, axis("roll")?);
        let turn_accel = form
            .get("turn_accel")
            .and_then(Value::as_f64)
            .filter(|a| *a > 0.0)
            .ok_or_else(|| {
                bad("the craft form's turn_accel is an acceleration above 0, in m/s²")
            })?;
        let path = path.ok_or_else(|| {
            bad("the pilot bot's line gives no course: the play carries no document that holds it")
        })?;
        let get = |k: &str, d: f64| params.get(k).and_then(Value::as_f64).unwrap_or(d);
        let (look_ahead, turn_use, wander) = (
            get("look_ahead", 12.0),
            get("turn_use", 0.8),
            get("wander", 0.0),
        );
        if look_ahead <= 0.0 || !(0.0..=1.0).contains(&turn_use) || turn_use == 0.0 || wander < 0.0
        {
            return Err(bad(
                "a pilot bot's look_ahead is above 0, its turn_use above 0 and at most 1, and its wander 0 or more",
            ));
        }
        let line =
            air(path, look_ahead).ok_or_else(|| bad("the pilot bot's line has no length"))?;
        let item = iface
            .publisher("units.pos")
            .ok_or_else(|| bad("the craft form names no units.pos"))?;
        Ok(Some(Pilot {
            line,
            look_ahead,
            turn_use,
            wander,
            turn_accel,
            seed,
            me: me(form),
            dt: piece.items[item].step as f64 / FLICKS,
            throttle,
            brake,
            yaw,
            pitch,
            roll,
            gates: Region::all(form),
            gate: u64::MAX,
            lap: 0,
            last_s: None,
            held: [false; 2],
            decel: 0.0,
            last_speed: None,
            sticks: BTreeMap::new(),
            plants,
        }))
    }

    fn frame(&self, rot: [f64; 4], banks: bool) -> (V3, V3, V3) {
        if self.plants.world_axes {
            return ([0.0, 0.0, 1.0], [1.0, 0.0, 0.0], [0.0, 1.0, 0.0]);
        }
        let f = rotate(rot, [0.0, 0.0, 1.0]);
        let level = cross([0.0, 1.0, 0.0], f);
        if banks && norm(level) > 1e-6 {
            let left = scale(level, 1.0 / norm(level));
            return (f, left, cross(f, left));
        }
        (
            f,
            rotate(rot, [1.0, 0.0, 0.0]),
            rotate(rot, [0.0, 1.0, 0.0]),
        )
    }

    fn bank(&self, rot: [f64; 4]) -> f64 {
        let (_, left, up) = self.frame(rot, true);
        let u = rotate(rot, [0.0, 1.0, 0.0]);
        dot(u, left).atan2(dot(u, up))
    }

    fn stick(rate: f64, full: f64) -> i32 {
        (FULL * rate / full).round().clamp(-FULL, FULL) as i32
    }

    fn turns(&self, p: V3, rot: [f64; 4], speed: f64, s: f64) -> Vec<(Turn, Axis, i32)> {
        let banks = self.yaw.is_none() && self.roll.is_some();
        if self.yaw.is_none() && self.pitch.is_none() && !banks {
            return Vec::new();
        }
        let ahead = s + self.look_ahead;
        let t = self.line.tangent(ahead);
        let side = [t[2], 0.0, -t[0]];
        let wide = norm(side);
        let off = if wide > 1e-9 {
            scale(
                side,
                wandered(self.wander, [self.seed, self.lap, self.gate]) / wide,
            )
        } else {
            [0.0; 3]
        };
        let d = sub(add(self.line.point(ahead), off), p);
        let (f, left, up) = self.frame(rot, banks);
        let (fwd, lat, rise) = (dot(d, f), dot(d, left), dot(d, up));
        let alpha = lat.atan2(fwd);
        let beta = rise.atan2(fwd.hypot(lat));
        let yaw_rate = 2.0 * speed * alpha.sin() / self.look_ahead;
        let pitch_rate = 2.0 * speed * beta.sin() / self.look_ahead;
        let mut out = Vec::new();
        if let Some(a) = self.yaw {
            out.push((Turn::Yaw, a, Self::stick(yaw_rate.to_degrees(), a.rate)));
        } else if let (true, Some(a)) = (banks, self.roll) {
            let most = (self.turn_accel / G).atan();
            let want = if self.plants.wings_level {
                0.0
            } else {
                (speed * yaw_rate / G).atan().clamp(-most, most)
            };
            let rate = (want - self.bank(rot)).to_degrees() / BANK_TIME;
            out.push((Turn::Roll, a, Self::stick(rate, a.rate)));
        }
        if let Some(a) = self.pitch {
            out.push((Turn::Pitch, a, Self::stick(pitch_rate.to_degrees(), a.rate)));
        }
        out
    }

    pub fn act(&mut self, world: &World, iface: &Iface) -> Vec<Act> {
        let numbers = |label: &str| -> Option<Vec<f64>> {
            iface
                .unit(world, label, self.me)?
                .as_array()?
                .iter()
                .map(Value::as_f64)
                .collect()
        };
        let Some(&[x, y, z]) = numbers("units.pos").as_deref() else {
            return Vec::new();
        };
        let p = [x, y, z];
        if !iface.alive(world, self.me) {
            return Vec::new();
        }
        let rot = match numbers("units.rot").as_deref() {
            Some(&[a, b, c, d]) => [a, b, c, d],
            _ => [0.0, 0.0, 0.0, 1.0],
        };
        let speed = iface
            .unit(world, "units.speed", self.me)
            .and_then(|v| v.as_f64())
            .unwrap_or(0.0);
        if let (true, Some(v0)) = (self.held[1], self.last_speed) {
            self.decel = self.decel.max((v0 - speed) / self.dt);
        }
        self.last_speed = Some(speed);
        if let Some(g) = self.gates.iter().position(|r| r.holds(p)) {
            self.gate = g as u64;
        }
        let s = self.line.nearest(p);
        self.lap += u64::from(self.line.lapped(self.last_s, s));
        self.last_s = Some(s);
        let rows = iface.listed(world);
        let listed = |a: usize| rows.iter().any(|r| r[0] as usize == a);
        let mut out = Vec::new();
        let mut on: BTreeMap<Stick, (usize, Vec<(Turn, i32)>)> = BTreeMap::new();
        for (turn, axis, value) in self.turns(p, rot, speed, s) {
            let action = &iface.actions[axis.action];
            let key = (
                action.control.clone(),
                u32::from(action.action.as_deref() == Some("right")),
            );
            on.entry(key)
                .or_insert((axis.action, Vec::new()))
                .1
                .push((turn, value));
        }
        for (key, (a, turns)) in on {
            let values = match turns.as_slice() {
                [(_, v)] => [*v, *v],
                _ => {
                    let of = |pitch: bool| {
                        turns
                            .iter()
                            .find(|(t, _)| (*t == Turn::Pitch) == pitch)
                            .map_or(0, |(_, v)| *v)
                    };
                    [of(false), of(true)]
                }
            };
            if self.sticks.get(&key).copied().unwrap_or([0, 0]) == values || !listed(a) {
                continue;
            }
            out.push(Act::Stick(
                a,
                Box::new(Given::Action {
                    tag: 1,
                    of: key.1,
                    values,
                }),
            ));
            self.sticks.insert(key, values);
        }
        let turn_use = if self.plants.ignores_turn_use {
            1.0
        } else {
            self.turn_use
        };
        let target = if self.plants.ignores_curvature {
            f64::INFINITY
        } else {
            let decel = if self.decel > 0.1 {
                self.decel
            } else {
                turn_use * self.turn_accel
            };
            let reach = speed * speed / (2.0 * decel);
            (turn_use * self.turn_accel * self.line.least_radius(s, reach)).sqrt()
        };
        let want = [
            speed < target,
            self.brake.is_some() && (speed > target + OVER || (self.held[1] && speed > target)),
        ];
        let actions = [Some(self.throttle), self.brake];
        out.extend(held_to(&mut self.held, actions, want, &listed));
        out
    }
}
