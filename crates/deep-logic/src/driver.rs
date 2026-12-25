use std::collections::BTreeSet;

use serde_json::{json, Value};

use crate::grid_bot::{missing, Iface};
use crate::piece::{h64, Piece};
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

struct Line {
    at: Vec<[f64; 2]>,
    radius: Vec<f64>,
    closed: bool,
    length: f64,
}

impl Line {
    fn of(points: &[[f64; 3]], closed: bool) -> Option<Line> {
        let mut ring: Vec<[f64; 2]> = points.iter().map(|p| [p[0], p[2]]).collect();
        ring.dedup();
        if closed && ring.len() > 1 && ring.first() == ring.last() {
            ring.pop();
        }
        if closed {
            ring.push(ring[0]);
        }
        let mut cum = vec![0.0];
        for w in ring.windows(2) {
            cum.push(cum.last()? + (w[1][0] - w[0][0]).hypot(w[1][1] - w[0][1]));
        }
        let length = *cum.last()?;
        if length <= 0.0 {
            return None;
        }
        let n = (length / SPACING).ceil().max(2.0) as usize;
        let mut at = Vec::with_capacity(n + 1);
        let mut j = 0;
        let count = if closed { n } else { n + 1 };
        for i in 0..count {
            let s = length * i as f64 / n as f64;
            while j + 2 < cum.len() && cum[j + 1] < s {
                j += 1;
            }
            let span = (cum[j + 1] - cum[j]).max(1e-12);
            let t = ((s - cum[j]) / span).clamp(0.0, 1.0);
            let (a, b) = (ring[j], ring[j + 1]);
            at.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
        }
        let k = ((CHORD / (length / n as f64)).round() as usize).max(1);
        let m = at.len();
        let radius = (0..m)
            .map(|i| {
                let pick = |o: isize| -> Option<[f64; 2]> {
                    let j = i as isize + o;
                    if closed {
                        Some(at[j.rem_euclid(m as isize) as usize])
                    } else {
                        usize::try_from(j).ok().and_then(|j| at.get(j).copied())
                    }
                };
                match (pick(-(k as isize)), pick(k as isize)) {
                    (Some(a), Some(c)) => circumradius(a, at[i], c),
                    _ => f64::INFINITY,
                }
            })
            .collect();
        Some(Line {
            at,
            radius,
            closed,
            length,
        })
    }

    fn step(&self) -> f64 {
        if self.closed {
            self.length / self.at.len() as f64
        } else {
            self.length / (self.at.len() - 1) as f64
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

    fn point(&self, s: f64) -> [f64; 2] {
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
        [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
    }

    fn tangent(&self, s: f64) -> [f64; 2] {
        let (a, b) = (self.point(s - 0.5), self.point(s + 0.5));
        let (dx, dz) = (b[0] - a[0], b[1] - a[1]);
        let n = dx.hypot(dz).max(1e-12);
        [dx / n, dz / n]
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

    fn nearest(&self, p: [f64; 2]) -> f64 {
        let h = self.step();
        let segments = if self.closed {
            self.at.len()
        } else {
            self.at.len() - 1
        };
        let mut best = (f64::INFINITY, 0.0);
        for i in 0..segments {
            let (a, b) = (self.at[i], self.at[(i + 1) % self.at.len()]);
            let (ex, ez) = (b[0] - a[0], b[1] - a[1]);
            let len = ex * ex + ez * ez;
            let t = if len == 0.0 {
                0.0
            } else {
                (((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / len).clamp(0.0, 1.0)
            };
            let d = (p[0] - a[0] - t * ex).hypot(p[1] - a[1] - t * ez);
            if d < best.0 {
                best = (d, (i as f64 + t) * h);
            }
        }
        best.1
    }

    fn least_radius(&self, from: f64, over: f64) -> f64 {
        let n = (over / self.step()).ceil().max(0.0) as usize;
        (0..=n)
            .map(|j| self.radius[self.index(from + j as f64 * self.step())])
            .fold(f64::INFINITY, f64::min)
    }
}

fn circumradius(a: [f64; 2], b: [f64; 2], c: [f64; 2]) -> f64 {
    let cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if cross.abs() < 1e-9 {
        return f64::INFINITY;
    }
    let d = |p: [f64; 2], q: [f64; 2]| (p[0] - q[0]).hypot(p[1] - q[1]);
    d(a, b) * d(b, c) * d(c, a) / (2.0 * cross.abs())
}

pub(crate) struct Wheel {
    line: Line,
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
            line: Line::of(&course.line, course.closed)?,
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

    fn offset(&self) -> f64 {
        if self.wander == 0.0 {
            return 0.0;
        }
        let bytes = [
            self.seed.to_le_bytes(),
            self.lap.to_le_bytes(),
            self.gate.to_le_bytes(),
        ]
        .concat();
        let unit = (h64(&bytes) >> 11) as f64 / (1u64 << 53) as f64;
        (2.0 * unit - 1.0) * self.wander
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
        if let Some(last) = self.last_s {
            if self.line.closed && last - s > self.line.length / 2.0 {
                self.lap += 1;
            }
        }
        self.last_s = Some(s);
        let mut out = Vec::new();
        let ahead = s + self.look_ahead;
        let [px, pz] = self.line.point(ahead);
        let [tx, tz] = self.line.tangent(ahead);
        let off = self.offset();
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
        let mut out = Vec::new();
        for (j, action) in [self.throttle, self.brake].into_iter().enumerate() {
            if want[j] != self.held[j] && listed(action) {
                self.held[j] = want[j];
                out.push(Act::Hold(
                    action,
                    if want[j] { Hold::Press } else { Hold::Release },
                ));
            }
        }
        out
    }
}

pub struct Driver {
    wheel: Wheel,
    me: usize,
    gates: Vec<Region>,
}

impl Driver {
    pub fn of(
        bot: &Value,
        iface: Option<&Iface>,
        play: Option<&Value>,
        piece: &Piece,
        seed: u64,
        course: Option<&Course>,
        plants: Plants,
    ) -> Result<Option<Driver>, Value> {
        let Some(params) = bot.get("driver") else {
            return Ok(None);
        };
        let refuse = |what: String| json!({"ok": false, "code": "bad_input", "what": what});
        let (Some(iface), Some(form)) = (iface, play.and_then(|p| p.get("vehicle"))) else {
            return Err(refuse(
                "the driver bot plays the vehicle form of a play interface, and the play gives none"
                    .into(),
            ));
        };
        if !iface.lists() {
            return Err(missing(
                "legal",
                "the driver bot acts only through listed rows, and the interface declares no legal list".into(),
            ));
        }
        let named = |k: &str| {
            form.get(k)
                .and_then(Value::as_str)
                .and_then(|name| iface.actions.iter().position(|a| a.name == name))
        };
        let (Some(throttle), Some(brake), Some(steer)) =
            (named("throttle"), named("brake"), named("steer"))
        else {
            return Err(refuse(
                "the driver bot writes the vehicle form's throttle, brake and steer actions, and the interface declares them not all".into(),
            ));
        };
        let steer_full = form
            .get("steer_full")
            .and_then(Value::as_f64)
            .filter(|d| *d > 0.0)
            .ok_or_else(|| refuse("the vehicle form's steer_full is an angle above 0".into()))?;
        let course = course.ok_or_else(|| {
            refuse("the driver bot's line and the vehicle form's body give no course".into())
        })?;
        let own = self::params(params).ok_or_else(|| {
            refuse(
                "a driver bot's look_ahead is above 0, its grip_use above 0 and at most 1, and its wander 0 or more".into(),
            )
        })?;
        let item = iface
            .publisher("units.pos")
            .ok_or_else(|| refuse("the vehicle form names no units.pos".into()))?;
        let gates = form
            .get("regions")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
            .filter_map(|(_, r)| Region::of(r))
            .collect();
        let controls = Controls {
            throttle,
            brake,
            steer,
            steer_right: iface.actions[steer].action.as_deref() == Some("right"),
            steer_full,
        };
        let dt = piece.items[item].step as f64 / FLICKS;
        let wheel = Wheel::of(course, own, controls, seed, dt, plants)
            .ok_or_else(|| refuse("the driver bot's line has no length".into()))?;
        Ok(Some(Driver {
            wheel,
            me: form
                .pointer("/units/self")
                .and_then(Value::as_u64)
                .unwrap_or(0) as usize,
            gates,
        }))
    }

    pub fn act(&mut self, world: &World, iface: &Iface) -> Vec<Act> {
        let num = |label: &str| iface.unit(world, label, self.me).and_then(|v| v.as_f64());
        let Some(p) = iface.unit(world, "units.pos", self.me).and_then(|v| {
            let a = v.as_array()?;
            Some([
                a.first()?.as_f64()?,
                a.get(1)?.as_f64()?,
                a.get(2)?.as_f64()?,
            ])
        }) else {
            return Vec::new();
        };
        let alive = iface
            .unit(world, "units.alive", self.me)
            .is_none_or(|v| v.as_f64().or(v.as_bool().map(f64::from)) != Some(0.0));
        if !alive {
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
