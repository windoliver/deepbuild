use std::cmp::Reverse;
use std::collections::BinaryHeap;

use deep_canvas_physics::nav::{self, Graph, V3};
use serde_json::{json, Value};

use crate::driver::{self, Act, Controls, Course, Wheel};
use crate::grid_bot::{missing, Iface};
use crate::piece::{h64, Piece};
use crate::track::Given;
use crate::world::World;

const FULL: f64 = 64.0;
const AIRBORNE_COST: f64 = 1.05;
const WALK: usize = 0;
const JUMP: usize = 1;
const DROP: usize = 2;
const WALL: usize = 3;
const GAP: usize = 4;
const RIDE: usize = 5;
const NEAR: f64 = 3.0;
const ROUND: f64 = 40.0;

#[derive(Clone, Copy, Debug, Default)]
pub struct Plants {
    pub world_axes: bool,
    pub never_replans: bool,
    pub ignores_listing: bool,
    pub presses_once: bool,
    pub jitter_by_step: bool,
    pub boards_closed: bool,
    pub boards_from_afar: bool,
}

#[derive(Clone, Debug, Default)]
pub struct Rides {
    pub courses: Vec<Course>,
    pub stands: f64,
    pub reach: f64,
    pub leave_below: f64,
}

struct Ride {
    vehicles: Vec<String>,
    board: usize,
    leave: usize,
}

struct Drive {
    body: String,
    vehicle: usize,
    halt: f64,
    wheel: Wheel,
    until: Region,
    seated: bool,
    outside: bool,
    stopping: bool,
}

enum Leg {
    Region(Region),
    Drive(Box<Drive>),
}

#[derive(Clone, Copy, Debug)]
pub struct Region {
    lo: V3,
    hi: V3,
}

impl Region {
    pub fn of(v: &Value) -> Option<Region> {
        let corner = |k: &str| -> Option<V3> {
            let a = v.get(k)?.as_array()?;
            Some([
                a.first()?.as_f64()?,
                a.get(1)?.as_f64()?,
                a.get(2)?.as_f64()?,
            ])
        };
        Some(Region {
            lo: corner("min")?,
            hi: corner("max")?,
        })
    }

    pub fn holds(&self, p: V3) -> bool {
        (0..3).all(|i| p[i] >= self.lo[i] && p[i] <= self.hi[i])
    }

    fn holds_node(&self, g: &Graph, n: usize) -> bool {
        let [x, floor, z] = nav::floor_point(&g.nodes[n]);
        x >= self.lo[0]
            && x <= self.hi[0]
            && z >= self.lo[2]
            && z <= self.hi[2]
            && floor <= self.hi[1]
            && floor >= self.lo[1]
    }
}

enum Turn {
    Look { rate: f64 },
    Stick { rate: f64, right: bool },
}

#[derive(Debug, Default)]
struct Press {
    link: usize,
    due: Option<i64>,
    left: u8,
    delay: i64,
}

pub struct Walker {
    graph: Graph,
    centres: Vec<V3>,
    to: Vec<Leg>,
    ride: Option<Ride>,
    stands: f64,
    reach: f64,
    leave_below: f64,
    last: Option<(i64, V3, bool)>,
    pub(crate) held: Vec<Act>,
    every: i64,
    max_turn: f64,
    jitter: u64,
    seed: u64,
    me: usize,
    step_rate: f64,
    moves: usize,
    move_right: bool,
    turns: usize,
    turn: Turn,
    jumps: Option<usize>,
    walls: Option<usize>,
    next: usize,
    route: Vec<usize>,
    planned: bool,
    taken: i64,
    press: Option<Press>,
    rising: bool,
    last_y: Option<f64>,
    turned: i32,
    riding: Option<usize>,
    plants: Plants,
    pub work: u64,
}

fn wrap(deg: f64) -> f64 {
    let d = deg.rem_euclid(360.0);
    if d > 180.0 {
        d - 360.0
    } else {
        d
    }
}

pub(crate) fn space_graph(
    iface: &Iface,
    space: &Value,
    piece: &Piece,
) -> Result<(usize, Graph), Value> {
    let refuse = |what: String| json!({"ok": false, "code": "bad_input", "what": what});
    let item = iface
        .publisher("units.pos")
        .ok_or_else(|| refuse("the space form names no units.pos".into()))?;
    let sha = space.get("nav").and_then(Value::as_str);
    let bytes = sha
        .and_then(|sha| piece.items[item].assets.iter().find(|(s, _)| s == sha))
        .map(|(_, b)| b)
        .ok_or_else(|| {
            refuse(format!(
                "the space form's nav is {}, and the logic item {} that publishes units.pos names no such asset",
                sha.unwrap_or("no asset"),
                piece.items[item].id
            ))
        })?;
    let graph = nav::graph(bytes).map_err(|w| refuse(format!("the space form's nav: {w}")))?;
    Ok((item, graph))
}

pub(crate) fn tilt(a: f64, b: f64) -> [i32; 2] {
    let m = a.abs().max(b.abs());
    if m < 1e-9 {
        return [0, 0];
    }
    [(FULL * a / m).round() as i32, (FULL * b / m).round() as i32]
}

impl Walker {
    pub fn of(
        bot: &Value,
        iface: Option<&Iface>,
        play: Option<&Value>,
        piece: &Piece,
        seed: u64,
        (rides, plants): (&Rides, Plants),
    ) -> Result<Option<Walker>, Value> {
        let Some(params) = bot.get("walker") else {
            return Ok(None);
        };
        let refuse = |what: String| json!({"ok": false, "code": "bad_input", "what": what});
        let (Some(iface), Some(space)) = (iface, play.and_then(|p| p.get("space"))) else {
            return Err(refuse(
                "the walker bot plays the space form of a play interface, and the play gives none"
                    .into(),
            ));
        };
        if !iface.lists() {
            return Err(missing(
                "legal",
                "the walker bot acts only through listed rows, and the interface declares no legal list".into(),
            ));
        }
        let named = |k: &str| {
            space
                .get(k)
                .and_then(Value::as_str)
                .and_then(|name| iface.actions.iter().position(|a| a.name == name))
        };
        let linked = |k: &str| {
            space
                .pointer(&format!("/links/{k}"))
                .and_then(Value::as_str)
                .and_then(|name| iface.actions.iter().position(|a| a.name == name))
        };
        let (Some(moves), Some(turns)) = (named("move"), named("turn")) else {
            return Err(refuse(
                "the walker bot writes the space form's move and turn actions, and the interface declares them not both".into(),
            ));
        };
        let rate = space
            .get("rate")
            .and_then(Value::as_f64)
            .filter(|r| *r > 0.0)
            .ok_or_else(|| refuse("the space form's rate is a turn above 0".into()))?;
        let turn_action = &iface.actions[turns];
        let turn = match turn_action.args.as_str() {
            "look" => Turn::Look { rate },
            _ => Turn::Stick {
                rate,
                right: turn_action.action.as_deref() == Some("right"),
            },
        };
        let region = |name: &str| {
            space
                .pointer(&format!("/regions/{name}"))
                .and_then(Region::of)
                .ok_or_else(|| refuse(format!("the walker bot goes to the region {name}, which the space form doesn't declare")))
        };
        let ride = space.get("ride").map(|r| ride_of(r, iface)).transpose()?;
        let every = params.get("every").and_then(Value::as_i64).unwrap_or(1);
        let (item, graph) = space_graph(iface, space, piece)?;
        let step_rate = 705_600_000.0 / piece.items[item].step as f64;
        let mut courses = rides.courses.iter();
        let mut to = Vec::new();
        for leg in params
            .get("to")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            let Some(d) = leg.get("drive") else {
                to.push(Leg::Region(region(leg.as_str().unwrap_or_default())?));
                continue;
            };
            let body = d.get("body").and_then(Value::as_str).unwrap_or_default();
            let (ride, form) = ride.as_ref().zip(space.get("ride")).ok_or_else(|| {
                refuse(format!(
                    "the walker bot drives {body}, and the space form declares no ride"
                ))
            })?;
            let vehicle = ride
                .vehicles
                .iter()
                .position(|v| v == body)
                .ok_or_else(|| {
                    refuse(format!(
                        "the walker bot drives {body}, which isn't one of the ride's vehicles"
                    ))
                })?;
            let until = region(d.get("until").and_then(Value::as_str).unwrap_or_default())?;
            let course = courses.next().ok_or_else(|| {
                refuse(format!("the walker bot's drive of {body} has no course: its line and the body give none"))
            })?;
            let wheel = Wheel::of(
                course,
                driver::params(&Value::Null).unwrap_or((6.0, 0.8, 0.0)),
                controls_of(form, iface)?,
                seed,
                every as f64 / step_rate,
                driver::Plants::default(),
            )
            .ok_or_else(|| {
                refuse(format!(
                    "the walker bot's drive of {body} has a line of no length"
                ))
            })?;
            let middle = |i: usize| (until.lo[i] + until.hi[i]) / 2.0;
            to.push(Leg::Drive(Box::new(Drive {
                body: body.to_string(),
                vehicle,
                halt: wheel.along([middle(0), middle(2)]),
                wheel,
                until,
                seated: false,
                outside: false,
                stopping: false,
            })));
        }
        let max_turn = params
            .get("max_turn")
            .and_then(Value::as_f64)
            .unwrap_or(30.0);
        let jitter = params
            .pointer("/skill/jitter")
            .and_then(Value::as_i64)
            .unwrap_or(0);
        if every < 1 || jitter < 0 || max_turn <= 0.0 {
            return Err(refuse(
                "a walker bot's every is 1 or more steps, its max_turn above 0 and its jitter 0 or more".into(),
            ));
        }
        let centres = graph.nodes.iter().map(nav::floor_point).collect();
        Ok(Some(Walker {
            graph,
            centres,
            to,
            ride,
            stands: rides.stands,
            reach: rides.reach,
            leave_below: rides.leave_below,
            last: None,
            held: Vec::new(),
            every,
            max_turn,
            jitter: jitter as u64,
            seed,
            me: space
                .pointer("/units/self")
                .and_then(Value::as_u64)
                .unwrap_or(0) as usize,
            step_rate,
            moves,
            move_right: iface.actions[moves].action.as_deref() == Some("right"),
            turns,
            turn,
            jumps: linked("jump"),
            walls: linked("wall"),
            next: 0,
            route: Vec::new(),
            planned: false,
            taken: 0,
            press: None,
            rising: false,
            last_y: None,
            turned: 0,
            riding: None,
            plants,
            work: 0,
        }))
    }

    fn open(&self, world: &World, iface: &Iface) -> Vec<bool> {
        let n = self.graph.links.len();
        match iface.array(world, "links.open") {
            Some(a) => (0..n)
                .map(|i| a.get(i).and_then(Value::as_f64).is_some_and(|v| v != 0.0))
                .collect(),
            None => vec![false; n],
        }
    }

    fn usable(&self, l: usize, open: &[bool]) -> bool {
        match self.graph.links[l].kind {
            WALK | DROP => true,
            JUMP | GAP => self.jumps.is_some(),
            WALL => self.walls.is_some() && open[l],
            RIDE => true,
            _ => false,
        }
    }

    fn plan(&mut self, from: usize, region: &Region, open: &[bool]) -> Vec<usize> {
        let g = &self.graph;
        let n = g.nodes.len();
        let mut best = vec![f64::INFINITY; n];
        let mut came: Vec<Option<usize>> = vec![None; n];
        let mut out: Vec<Vec<usize>> = vec![Vec::new(); n];
        for (i, l) in g.links.iter().enumerate() {
            out[l.a].push(i);
        }
        best[from] = 0.0;
        let mut heap = BinaryHeap::from([Reverse((0u64, from))]);
        let key = |c: f64| (c * 1e6).round() as u64;
        while let Some(Reverse((c, s))) = heap.pop() {
            if c > key(best[s]) {
                continue;
            }
            if region.holds_node(g, s) {
                let mut path = Vec::new();
                let mut at = s;
                while let Some(l) = came[at] {
                    path.push(l);
                    at = g.links[l].a;
                }
                path.reverse();
                return path;
            }
            for &l in &out[s] {
                self.work += 1;
                if !self.usable(l, open) {
                    continue;
                }
                let link = &g.links[l];
                let airborne = if matches!(link.kind, JUMP | GAP) {
                    AIRBORNE_COST
                } else {
                    1.0
                };
                let next = best[s] + (link.cost * airborne).max(1e-6);
                if next < best[link.b] {
                    best[link.b] = next;
                    came[link.b] = Some(l);
                    heap.push(Reverse((key(next), link.b)));
                }
            }
        }
        Vec::new()
    }

    fn off_route(&self, p: V3) -> f64 {
        let Some(&first) = self.route.first() else {
            return f64::INFINITY;
        };
        let (a, b) = (
            self.centres[self.graph.links[first].a],
            self.centres[self.graph.links[first].b],
        );
        let to_segment = |a: V3, b: V3| {
            let (ex, ez) = (b[0] - a[0], b[2] - a[2]);
            let (px, pz) = (p[0] - a[0], p[2] - a[2]);
            let len = ex * ex + ez * ez;
            let t = if len == 0.0 {
                0.0
            } else {
                ((px * ex + pz * ez) / len).clamp(0.0, 1.0)
            };
            (px - t * ex).hypot(pz - t * ez)
        };
        to_segment(a, b)
    }

    fn delay(&self, k: i64) -> i64 {
        if self.jitter == 0 {
            return 0;
        }
        let n = if self.plants.jitter_by_step {
            k
        } else {
            self.taken
        };
        let bytes = [self.seed.to_le_bytes(), n.to_le_bytes()].concat();
        (h64(&bytes) % (self.jitter + 1)) as i64
    }

    pub fn act(&mut self, k: i64, world: &World, iface: &Iface) -> Vec<(usize, Option<Given>)> {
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
        let yaw = iface
            .unit(world, "units.yaw", self.me)
            .and_then(|v| v.as_f64())
            .unwrap_or(0.0);
        self.work += 1;
        let alive = iface
            .unit(world, "units.alive", self.me)
            .is_none_or(|v| v.as_f64().or(v.as_bool().map(f64::from)) != Some(0.0));
        if k % self.every != 0 || !alive {
            return Vec::new();
        }
        let rows = iface.listed(world);
        let ignores = self.plants.ignores_listing;
        let listed = |a: usize| ignores || rows.iter().any(|r| r[0] as usize == a);
        let seated = iface
            .unit(world, "ride.seated", self.me)
            .and_then(|v| v.as_f64().or(v.as_bool().map(f64::from)))
            .is_some_and(|v| v != 0.0);
        let speed = match self.last {
            Some((k0, p0, sat)) if sat == seated => {
                (p[0] - p0[0]).hypot(p[2] - p0[2]) * self.step_rate / (k - k0).max(1) as f64
            }
            _ => 0.0,
        };
        self.last = Some((k, p, seated));
        let mut out = Vec::new();
        while self.next < self.to.len() && self.done(self.next, p, seated) {
            self.next += 1;
            self.route.clear();
            self.planned = false;
        }
        let car = match self.to.get(self.next) {
            None => {
                if listed(self.moves) {
                    self.send(&mut out, [0, 0]);
                }
                return out;
            }
            Some(Leg::Drive(_)) if seated => return self.drive(p, yaw, speed, &listed),
            Some(Leg::Drive(d)) => {
                let at = iface.unit(world, "ride.at", d.vehicle).and_then(|v| {
                    let a = v.as_array()?;
                    Some([
                        a.first()?.as_f64()?,
                        a.get(1)?.as_f64()?,
                        a.get(2)?.as_f64()?,
                    ])
                });
                let Some(at) = at else {
                    return out;
                };
                Some(at)
            }
            Some(Leg::Region(_)) => None,
        };
        let region = match (car, self.to.get(self.next)) {
            (Some(c), _) => Region {
                lo: [c[0] - NEAR, c[1] - NEAR, c[2] - NEAR],
                hi: [c[0] + NEAR, c[1] + NEAR, c[2] + NEAR],
            },
            (None, Some(Leg::Region(r))) => *r,
            _ => return out,
        };
        let open = self.open(world, iface);
        let under = nav::node_under(&self.graph, [p[0], p[1] - self.stands, p[2]]);
        if let Some(s) = under {
            while self.route.first().is_some_and(|&l| {
                let link = &self.graph.links[l];
                link.b == s && link.a != s
            }) {
                self.route.remove(0);
            }
            let closed = self.route.iter().any(|&l| !self.usable(l, &open));
            let strays = self.off_route(p) > 2.0 * self.graph.cell;
            let lost = self.route.is_empty() && !region.holds_node(&self.graph, s);
            if !self.planned || (!self.plants.never_replans && (closed || strays || lost)) {
                self.route = self.plan(s, &region, &open);
                self.planned = true;
                self.press = None;
            }
        }
        let ride = self
            .route
            .first()
            .copied()
            .filter(|&l| self.graph.links[l].kind == RIDE);
        if self.riding != ride {
            self.riding = None;
        }
        if let Some(l) = ride {
            let link = &self.graph.links[l];
            if under == Some(link.a) {
                self.riding = (open[l] || self.plants.boards_closed).then_some(l);
            }
            let reach = |n: usize| nav::gap_across(&self.graph.nodes[n].polygon, p).sqrt();
            let boarding = reach(link.a) <= self.graph.radius + 2.0 * self.graph.cell;
            let arrived = reach(link.b) <= 2.0 * self.graph.cell;
            if self.riding.is_none() || (!boarding && !arrived) {
                if listed(self.moves) {
                    self.send(&mut out, [0, 0]);
                }
                return out;
            }
        }
        let target = match (self.route.first(), car) {
            (Some(&l), _) => self.centres[self.graph.links[l].b],
            (None, Some(c)) => {
                let (dx, dz) = (c[0] - p[0], c[2] - p[2]);
                let (sin, cos) = ROUND.to_radians().sin_cos();
                [p[0] + dx * cos - dz * sin, p[1], p[2] + dx * sin + dz * cos]
            }
            (None, None) => match under {
                Some(s) if region.holds_node(&self.graph, s) => {
                    let mid = |i: usize| (region.lo[i] + region.hi[i]) / 2.0;
                    [mid(0), p[1], mid(2)]
                }
                _ => p,
            },
        };
        let (dx, dz) = (target[0] - p[0], target[2] - p[2]);
        let r = yaw.to_radians();
        let (fwd, right) = (dx * r.sin() + dz * r.cos(), -dx * r.cos() + dz * r.sin());
        let stick = if self.plants.world_axes {
            tilt(dx, dz)
        } else {
            tilt(right, fwd)
        };
        if listed(self.moves) {
            self.send(&mut out, stick);
        }
        if dx.hypot(dz) > 1e-6 && listed(self.turns) {
            let want = wrap(dx.atan2(dz).to_degrees() - yaw).clamp(-self.max_turn, self.max_turn);
            match self.turn {
                Turn::Look { rate } => {
                    let units = (-want / rate).round() as i32;
                    if units != 0 {
                        out.push((
                            self.turns,
                            Some(Given::Action {
                                tag: 2,
                                of: 0,
                                values: [units, 0],
                            }),
                        ));
                    }
                }
                Turn::Stick { rate, right } => {
                    let x = (-FULL * want * self.step_rate / rate)
                        .round()
                        .clamp(-FULL, FULL) as i32;
                    if x != self.turned {
                        self.turned = x;
                        out.push((
                            self.turns,
                            Some(Given::Action {
                                tag: 1,
                                of: u32::from(right),
                                values: [x, 0],
                            }),
                        ));
                    }
                }
            }
        }
        let rising = self.last_y.is_some_and(|y| p[1] > y);
        let standing = self.last_y == Some(p[1]);
        let peaked = self.rising && !rising;
        self.rising = rising;
        self.last_y = Some(p[1]);
        if let Some(&l) = self.route.first() {
            let link = &self.graph.links[l];
            let taking_off = under == Some(link.a);
            let spent = self
                .press
                .as_ref()
                .is_none_or(|q| q.link != l || (q.left == 0 && standing));
            if matches!(link.kind, JUMP | GAP) && taking_off && spent {
                self.taken += 1;
                let left = if link.kind == GAP && !self.plants.presses_once {
                    link.presses.max(1)
                } else {
                    1
                };
                let delay = self.delay(k);
                self.press = Some(Press {
                    link: l,
                    due: Some(k + delay),
                    left,
                    delay,
                });
            }
            if link.kind == WALL && under != Some(link.b) {
                if let Some(w) = self.walls.filter(|w| listed(*w)) {
                    out.push((w, None));
                }
            }
        }
        if let (Some(c), Some(ride)) = (car, self.ride.as_ref()) {
            let d = ((p[0] - c[0]).powi(2) + (p[1] - c[1]).powi(2) + (p[2] - c[2]).powi(2)).sqrt();
            let beyond = self.plants.boards_from_afar;
            let near = if beyond {
                d <= 3.0 * self.reach
            } else {
                d <= self.reach
            };
            if near && listed(ride.board) {
                out.retain(|(a, _)| *a != self.moves);
                self.send(&mut out, [0, 0]);
                out.push((ride.board, None));
            }
        }
        let later = self.plants.jitter_by_step.then(|| self.delay(k));
        if let Some(q) = self.press.as_mut() {
            if q.due.is_none() && q.left > 0 && peaked {
                q.due = Some(k + later.unwrap_or(q.delay));
            }
            if let (Some(due), Some(j)) = (q.due, self.jumps) {
                if k >= due && q.left > 0 && listed(j) {
                    out.push((j, None));
                    q.left -= 1;
                    q.due = None;
                }
            }
        }
        out
    }

    fn done(&self, n: usize, p: V3, seated: bool) -> bool {
        match &self.to[n] {
            Leg::Region(r) => r.holds(p),
            Leg::Drive(d) => d.seated && !seated,
        }
    }

    fn drive(
        &mut self,
        p: V3,
        yaw: f64,
        speed: f64,
        listed: &dyn Fn(usize) -> bool,
    ) -> Vec<(usize, Option<Given>)> {
        let mut out = Vec::new();
        let Some(Leg::Drive(d)) = self.to.get_mut(self.next) else {
            return out;
        };
        d.seated = true;
        let inside = d.until.holds(p);
        d.outside |= !inside;
        d.stopping |= d.outside && inside;
        if !d.stopping {
            let halt = d.outside.then_some(d.halt);
            self.held.extend(d.wheel.drive(p, yaw, speed, halt, listed));
            return out;
        }
        self.held.extend(d.wheel.hold([false, true], listed));
        if listed(d.wheel.steer()) {
            self.held.push(d.wheel.stick(0));
        }
        if let Some(ride) = self.ride.as_ref().filter(|r| listed(r.leave)) {
            if speed <= self.leave_below {
                out.push((ride.leave, None));
            }
        }
        out
    }

    pub fn leg(&self) -> Value {
        match self.to.get(self.next) {
            Some(Leg::Drive(d)) => json!({"leg": self.next, "drive": d.body}),
            _ => json!({"leg": self.next}),
        }
    }

    pub(crate) fn moves(&self) -> usize {
        self.moves
    }

    pub(crate) fn turns(&self) -> usize {
        self.turns
    }

    pub(crate) fn look_rate(&self) -> Option<f64> {
        match self.turn {
            Turn::Look { rate } => Some(rate),
            Turn::Stick { .. } => None,
        }
    }

    pub(crate) fn send(&self, out: &mut Vec<(usize, Option<Given>)>, w: [i32; 2]) {
        out.push((
            self.moves,
            Some(Given::Action {
                tag: 1,
                of: u32::from(self.move_right),
                values: w,
            }),
        ));
    }
}

fn ride_of(r: &Value, iface: &Iface) -> Result<Ride, Value> {
    let refuse = |what: String| json!({"ok": false, "code": "bad_input", "what": what});
    let action = |k: &str| {
        let name = r.get(k).and_then(Value::as_str).unwrap_or_default();
        iface
            .actions
            .iter()
            .position(|a| a.name == name)
            .ok_or_else(|| refuse(format!("the space form's ride.{k} names the action {name}, which the interface doesn't declare")))
    };
    let vehicles: Vec<String> = r
        .get("vehicles")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(str::to_string)
        .collect();
    Ok(Ride {
        vehicles,
        board: action("board")?,
        leave: action("leave")?,
    })
}

fn controls_of(r: &Value, iface: &Iface) -> Result<Controls, Value> {
    let refuse = |what: String| json!({"ok": false, "code": "bad_input", "what": what});
    let action = |k: &str| {
        let name = r.get(k).and_then(Value::as_str).unwrap_or_default();
        iface
            .actions
            .iter()
            .position(|a| a.name == name)
            .ok_or_else(|| refuse(format!("the space form's ride.{k} names the action {name}, which the interface doesn't declare")))
    };
    let steer = action("steer")?;
    let steer_full = r
        .get("steer_full")
        .and_then(Value::as_f64)
        .filter(|s| *s > 0.0)
        .ok_or_else(|| refuse("the space form's ride.steer_full is an angle above 0".into()))?;
    Ok(Controls {
        throttle: action("throttle")?,
        brake: action("brake")?,
        steer,
        steer_right: iface.actions[steer].action.as_deref() == Some("right"),
        steer_full,
    })
}
