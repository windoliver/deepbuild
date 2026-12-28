use std::collections::BTreeSet;

use serde_json::Value;

use crate::bad;
use crate::grid_bot::{me, plays, Iface, Seat};
use crate::piece::h64;
use crate::track::Given;
use crate::walker::Region;
use crate::world::World;

const FULL: f64 = 64.0;
const OVER: f64 = 0.5;
const UNTRIED_BRAKES: f64 = 0.1;
const SPACING: f64 = 0.5;
const CHORD: f64 = 2.0;
const FLICKS: f64 = 705_600_000.0;

#[derive(Clone, Copy, Debug, Default)]
pub struct Plants {
    pub world_axes: bool,
    pub ignores_curvature: bool,
    pub ignores_grip_use: bool,
}

#[derive(Clone, Debug)]
pub struct Course {
    pub line: Vec<[f64; 3]>,
    pub closed: bool,
    pub wheelbase: f64,
    pub grip: f64,
    pub g: f64,
}

pub trait Worlds {
    fn step_to(&mut self, t: i64, fired: &[Value]) -> Result<Vec<(String, i64, Given)>, Value>;
    fn hash(&self) -> String;
    fn outputs_read(&self) -> BTreeSet<String> {
        BTreeSet::new()
    }
    fn write_outputs(&mut self, _t: i64, _outputs: &[(String, Vec<Value>)]) -> Result<(), Value> {
        Ok(())
    }
    fn step_back(&mut self) -> Result<(), Value> {
        Ok(())
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Hold {
    Press,
    Release,
}

#[derive(Debug)]
pub enum Act {
    Hold(usize, Hold),
    Stick(usize, Box<Given>),
}

pub(crate) struct Line<const N: usize> {
    pub(crate) at: Vec<[f64; N]>,
    pub(crate) radius: Vec<f64>,
    pub(crate) closed: bool,
    pub(crate) length: f64,
    size: fn([f64; N]) -> f64,
}

fn apart<const N: usize>(a: [f64; N], b: [f64; N]) -> [f64; N] {
    std::array::from_fn(|c| b[c] - a[c])
}

fn mixed<const N: usize>(a: [f64; N], b: [f64; N], t: f64) -> [f64; N] {
    std::array::from_fn(|c| a[c] + t * (b[c] - a[c]))
}

fn dotted<const N: usize>(a: [f64; N], b: [f64; N]) -> f64 {
    (1..N).fold(a[0] * b[0], |sum, c| sum + a[c] * b[c])
}

impl<const N: usize> Line<N> {
    pub(crate) fn of(
        mut ring: Vec<[f64; N]>,
        closed: bool,
        size: fn([f64; N]) -> f64,
    ) -> Option<Line<N>> {
        ring.dedup();
        if closed && ring.len() > 1 && ring.first() == ring.last() {
            ring.pop();
        }
        if closed {
            ring.push(*ring.first()?);
        }
        let mut cum = vec![0.0];
        for w in ring.windows(2) {
            cum.push(cum.last()? + size(apart(w[0], w[1])));
        }
        let length = *cum.last()?;
        if length <= 0.0 {
            return None;
        }
        let n = (length / SPACING).ceil().max(2.0) as usize;
        let count = if closed { n } else { n + 1 };
        let mut at = Vec::with_capacity(count);
        let mut j = 0;
        for i in 0..count {
            let s = length * i as f64 / n as f64;
            while j + 2 < cum.len() && cum[j + 1] < s {
                j += 1;
            }
            let t = ((s - cum[j]) / (cum[j + 1] - cum[j]).max(1e-12)).clamp(0.0, 1.0);
            at.push(mixed(ring[j], ring[j + 1], t));
        }
        Some(Line {
            at,
            radius: Vec::new(),
            closed,
            length,
            size,
        })
    }

    pub(crate) fn segments(&self) -> usize {
        self.at.len() - usize::from(!self.closed)
    }

    pub(crate) fn step(&self) -> f64 {
        self.length / self.segments() as f64
    }

    pub(crate) fn pick(&self, j: isize) -> Option<[f64; N]> {
        if self.closed {
            Some(self.at[j.rem_euclid(self.at.len() as isize) as usize])
        } else {
            usize::try_from(j)
                .ok()
                .and_then(|j| self.at.get(j).copied())
        }
    }

    fn index(&self, s: f64) -> usize {
        let i = (s / self.step()).round() as isize;
        if self.closed {
            i.rem_euclid(self.at.len() as isize) as usize
        } else {
            i.clamp(0, self.at.len() as isize - 1) as usize
        }
    }

    pub(crate) fn point(&self, s: f64) -> [f64; N] {
        let h = self.step();
        let (i, t) = if self.closed {
            let s = s.rem_euclid(self.length);
            ((s / h).floor() as usize % self.at.len(), (s / h).fract())
        } else {
            let s = s.clamp(0.0, self.length);
            let i = ((s / h).floor() as usize).min(self.at.len() - 2);
            (i, (s - i as f64 * h) / h)
        };
        let (a, b) = (self.at[i], self.at[(i + 1) % self.at.len()]);
        mixed(a, b, t)
    }

    fn ahead(&self, from: f64, to: f64) -> f64 {
        if self.closed {
            (to - from).rem_euclid(self.length)
        } else if to >= from {
            to - from
        } else {
            f64::INFINITY
        }
    }

    pub(crate) fn nearest(&self, p: [f64; N]) -> f64 {
        let h = self.step();
        let mut best = (f64::INFINITY, 0.0);
        for i in 0..self.segments() {
            let (a, b) = (self.at[i], self.at[(i + 1) % self.at.len()]);
            let (e, q) = (apart(a, b), apart(a, p));
            let len = dotted(e, e);
            let t = if len == 0.0 {
                0.0
            } else {
                (dotted(q, e) / len).clamp(0.0, 1.0)
            };
            let d = (self.size)(std::array::from_fn(|c| q[c] - t * e[c]));
            if d < best.0 {
                best = (d, (i as f64 + t) * h);
            }
        }
        best.1
    }

    pub(crate) fn lapped(&self, last: Option<f64>, s: f64) -> bool {
        last.is_some_and(|last| self.closed && last - s > self.length / 2.0)
    }

    pub(crate) fn least_radius(&self, from: f64, over: f64) -> f64 {
        let n = (over / self.step()).ceil().max(0.0) as usize;
        (0..=n)
            .map(|j| self.radius[self.index(from + j as f64 * self.step())])
            .fold(f64::INFINITY, f64::min)
    }
}

impl Line<2> {
    fn tangent(&self, s: f64) -> [f64; 2] {
        let (a, b) = (self.point(s - 0.5), self.point(s + 0.5));
        let (dx, dz) = (b[0] - a[0], b[1] - a[1]);
        let n = dx.hypot(dz).max(1e-12);
        [dx / n, dz / n]
    }
}

fn ground(points: &[[f64; 3]], closed: bool) -> Option<Line<2>> {
    let ring: Vec<[f64; 2]> = points.iter().map(|p| [p[0], p[2]]).collect();
    let mut line = Line::of(ring, closed, |v: [f64; 2]| v[0].hypot(v[1]))?;
    let k = ((CHORD / line.step()).round() as usize).max(1) as isize;
    line.radius = (0..line.at.len() as isize)
        .map(|i| match (line.pick(i - k), line.pick(i + k)) {
            (Some(a), Some(c)) => circumradius(a, line.at[i as usize], c),
            _ => f64::INFINITY,
        })
        .collect();
    Some(line)
}

fn circumradius(a: [f64; 2], b: [f64; 2], c: [f64; 2]) -> f64 {
    let cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if cross.abs() < 1e-9 {
        return f64::INFINITY;
    }
    let d = |p: [f64; 2], q: [f64; 2]| (p[0] - q[0]).hypot(p[1] - q[1]);
    d(a, b) * d(b, c) * d(c, a) / (2.0 * cross.abs())
}

pub(crate) fn wandered(wander: f64, [seed, lap, gate]: [u64; 3]) -> f64 {
    if wander == 0.0 {
        return 0.0;
    }
    let bytes = [seed, lap, gate].map(u64::to_le_bytes).concat();
    let unit = (h64(&bytes) >> 11) as f64 / (1u64 << 53) as f64;
    (2.0 * unit - 1.0) * wander
}

pub(crate) fn held_to(
    held: &mut [bool; 2],
    actions: [Option<usize>; 2],
    want: [bool; 2],
    listed: &dyn Fn(usize) -> bool,
) -> Vec<Act> {
    let mut out = Vec::new();
    for (j, action) in actions.into_iter().enumerate() {
        let Some(action) = action else {
            continue;
        };
        if want[j] != held[j] && listed(action) {
            held[j] = want[j];
            out.push(Act::Hold(
                action,
                if want[j] { Hold::Press } else { Hold::Release },
            ));
        }
    }
    out
}

pub(crate) struct Wheel {
    line: Line<2>,
    course: Course,
    look_ahead: f64,
    grip_use: f64,
    wander: f64,
    seed: u64,
    dt: f64,
    steer_full: f64,
    throttle: usize,
    brake: usize,
    steer: usize,
    steer_right: bool,
    gate: u64,
    lap: u64,
    last_s: Option<f64>,
    pub(crate) held: [bool; 2],
    decel: f64,
    shed: f64,
    braked: f64,
    last_speed: Option<f64>,
    plants: Plants,
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct Controls {
    pub throttle: usize,
    pub brake: usize,
    pub steer: usize,
    pub steer_right: bool,
    pub steer_full: f64,
}

pub(crate) fn params(p: &Value) -> Option<(f64, f64, f64)> {
    let get = |k: &str, d: f64| p.get(k).and_then(Value::as_f64).unwrap_or(d);
    let (look_ahead, grip_use, wander) = (
        get("look_ahead", 6.0),
        get("grip_use", 0.8),
        get("wander", 0.0),
    );
    let bad =
        look_ahead <= 0.0 || !(0.0..=1.0).contains(&grip_use) || grip_use == 0.0 || wander < 0.0;
    (!bad).then_some((look_ahead, grip_use, wander))
}

impl Wheel {
    pub(crate) fn of(
        course: &Course,
        (look_ahead, grip_use, wander): (f64, f64, f64),
        controls: Controls,
        seed: u64,
        dt: f64,
        plants: Plants,
    ) -> Option<Wheel> {
        Some(Wheel {
            line: ground(&course.line, course.closed)?,
            course: course.clone(),
            look_ahead,
            grip_use,
            wander,
            seed,
            dt,
            steer_full: controls.steer_full,
            throttle: controls.throttle,
            brake: controls.brake,
            steer: controls.steer,
            steer_right: controls.steer_right,
            gate: u64::MAX,
            lap: 0,
            last_s: None,
            held: [false; 2],
            decel: 0.0,
            shed: 0.0,
            braked: 0.0,
            last_speed: None,
            plants,
        })
    }

    pub(crate) fn drive(
        &mut self,
        p: [f64; 3],
        yaw: f64,
        speed: f64,
        halt: Option<f64>,
        listed: &dyn Fn(usize) -> bool,
    ) -> Vec<Act> {
        if let (true, Some(v0)) = (self.held[1], self.last_speed) {
            let seen = (v0 - speed) / self.dt;
            self.decel = self.decel.max(seen);
            self.shed += v0 - speed;
            self.braked += self.dt;
        }
        self.last_speed = Some(speed);
        let s = self.line.nearest([p[0], p[2]]);
        self.lap += u64::from(self.line.lapped(self.last_s, s));
        self.last_s = Some(s);
        let mut out = Vec::new();
        let ahead = s + self.look_ahead;
        let [px, pz] = self.line.point(ahead);
        let [tx, tz] = self.line.tangent(ahead);
        let off = wandered(self.wander, [self.seed, self.lap, self.gate]);
        let (dx, dz) = (px + tz * off - p[0], pz - tx * off - p[2]);
        let psi = if self.plants.world_axes {
            0.0
        } else {
            yaw.to_radians()
        };
        let (fwd, left) = (
            dx * psi.sin() + dz * psi.cos(),
            dx * psi.cos() - dz * psi.sin(),
        );
        let alpha = left.atan2(fwd);
        let delta = (2.0 * self.course.wheelbase * alpha.sin() / self.look_ahead)
            .atan()
            .to_degrees();
        let x = (FULL * delta / self.steer_full).round().clamp(-FULL, FULL) as i32;
        if listed(self.steer) {
            out.push(self.stick(x));
        }
        let grip_use = if self.plants.ignores_grip_use {
            1.0
        } else {
            self.grip_use
        };
        let grip = grip_use * self.course.grip * self.course.g;
        let decel = if self.decel > 0.1 { self.decel } else { grip };
        let bend = if self.plants.ignores_curvature {
            f64::INFINITY
        } else {
            let reach = speed * speed / (2.0 * decel);
            (grip * self.line.least_radius(s, reach)).sqrt()
        };
        let rest = halt.map_or(f64::INFINITY, |to| {
            let brakes = (self.shed / self.braked.max(self.dt)).max(UNTRIED_BRAKES);
            (2.0 * brakes * self.line.ahead(s, to)).sqrt()
        });
        let target = bend.min(rest);
        let want = [
            speed < target,
            speed > target + OVER || (self.held[1] && speed > target),
        ];
        out.extend(self.hold(want, listed));
        out
    }

    pub(crate) fn along(&self, p: [f64; 2]) -> f64 {
        self.line.nearest(p)
    }

    pub(crate) fn steer(&self) -> usize {
        self.steer
    }

    pub(crate) fn stick(&self, x: i32) -> Act {
        Act::Stick(
            self.steer,
            Box::new(Given::Action {
                tag: 1,
                of: u32::from(self.steer_right),
                values: [x, 0],
            }),
        )
    }

    pub(crate) fn hold(&mut self, want: [bool; 2], listed: &dyn Fn(usize) -> bool) -> Vec<Act> {
        let actions = [Some(self.throttle), Some(self.brake)];
        held_to(&mut self.held, actions, want, listed)
    }
}

pub struct Driver {
    wheel: Wheel,
    me: usize,
    gates: Vec<Region>,
}

impl Driver {
    pub fn of(
        (bot, iface, play, piece, seed): Seat<'_>,
        course: Option<&Course>,
        plants: Plants,
    ) -> Result<Option<Driver>, Value> {
        let Some(params) = bot.get("driver") else {
            return Ok(None);
        };
        let (iface, form) = plays("driver", "vehicle", iface, play)?;
        iface.must_list("driver")?;
        let named = |k: &str| iface.action(form.get(k)?.as_str()?);
        let (Some(throttle), Some(brake), Some(steer)) =
            (named("throttle"), named("brake"), named("steer"))
        else {
            return Err(bad(
                "the driver bot writes the vehicle form's throttle, brake and steer actions, and the interface declares them not all",
            ));
        };
        let steer_full = form
            .get("steer_full")
            .and_then(Value::as_f64)
            .filter(|d| *d > 0.0)
            .ok_or_else(|| bad("the vehicle form's steer_full is an angle above 0"))?;
        let course = course.ok_or_else(|| {
            bad("the driver bot's line and the vehicle form's body give no course")
        })?;
        let own = self::params(params).ok_or_else(|| {
            bad(
                "a driver bot's look_ahead is above 0, its grip_use above 0 and at most 1, and its wander 0 or more",
            )
        })?;
        let item = iface
            .publisher("units.pos")
            .ok_or_else(|| bad("the vehicle form names no units.pos"))?;
        let controls = Controls {
            throttle,
            brake,
            steer,
            steer_right: iface.actions[steer].action.as_deref() == Some("right"),
            steer_full,
        };
        let dt = piece.items[item].step as f64 / FLICKS;
        let wheel = Wheel::of(course, own, controls, seed, dt, plants)
            .ok_or_else(|| bad("the driver bot's line has no length"))?;
        Ok(Some(Driver {
            wheel,
            me: me(form),
            gates: Region::all(form),
        }))
    }

    pub fn act(&mut self, world: &World, iface: &Iface) -> Vec<Act> {
        let num = |label: &str| iface.unit(world, label, self.me).and_then(|v| v.as_f64());
        let Some(p) = iface.pos(world, self.me) else {
            return Vec::new();
        };
        if !iface.alive(world, self.me) {
            return Vec::new();
        }
        let yaw = num("units.yaw").unwrap_or(0.0);
        let speed = num("units.speed").unwrap_or(0.0);
        if let Some(g) = self.gates.iter().position(|r| r.holds(p)) {
            self.wheel.gate = g as u64;
        }
        let rows = iface.listed(world);
        let listed = |a: usize| rows.iter().any(|r| r[0] as usize == a);
        self.wheel.drive(p, yaw, speed, None, &listed)
    }
}
