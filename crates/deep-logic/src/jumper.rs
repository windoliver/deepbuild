use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use serde_json::{json, Value};

use std::rc::Rc;

use crate::bad;
use crate::grid_bot::{me, plays, Iface, Seat};
use crate::party::{self, Party, Turn};
use crate::piece::h64;
use crate::world::{Record, World};

const G: f64 = 9.81;
const FULL: i32 = 64;
const NEAR: f64 = 1e-6;
const STRAY: f64 = 1.0;
const MARGIN: f64 = 0.05;

#[derive(Clone, Copy, Debug, Default)]
pub struct Plants {
    pub counts_rise: bool,
    pub assumes_run_speed: bool,
    pub jitter_by_step: bool,
    pub ignores_hazards: bool,
    pub starts_now: bool,
    pub keeps_copy: bool,
    pub ignores_budget: bool,
    pub copies_unhazarded: bool,
}

pub type Emit<'a> = dyn Fn(&mut World, i64, &[(usize, Option<[i32; 2]>)]) -> Result<(), Value> + 'a;

pub struct Copier<'a> {
    pub step: i64,
    pub emit: &'a Emit<'a>,
}

#[derive(Clone, Copy, Debug)]
pub struct Box2 {
    x0: f64,
    y0: f64,
    x1: f64,
    y1: f64,
}

#[derive(Clone, Debug)]
pub struct Level {
    tops: Vec<Box2>,
    solids: Vec<Box2>,
    ladders: Vec<Box2>,
    hazards: Vec<Box2>,
}

impl Level {
    pub fn parse(bytes: &[u8]) -> Option<Level> {
        let count = u32::from_le_bytes(bytes.get(4..8)?.try_into().ok()?) as usize;
        if bytes.get(..4)? != b"SLV1" || bytes.len() != 8 + 40 * count {
            return None;
        }
        let mut level = Level {
            tops: Vec::new(),
            solids: Vec::new(),
            ladders: Vec::new(),
            hazards: Vec::new(),
        };
        for r in (0..count).map(|i| 8 + 40 * i) {
            let n = |j: usize| {
                f64::from_le_bytes(bytes[r + 8 * j..r + 8 * j + 8].try_into().expect("8 bytes"))
            };
            let b = Box2 {
                x0: n(0),
                y0: n(1),
                x1: n(2),
                y1: n(3),
            };
            match u32::from_le_bytes(bytes[r + 32..r + 36].try_into().expect("4 bytes")) {
                0 => {
                    level.tops.push(b);
                    level.solids.push(b);
                }
                1 => level.tops.push(b),
                2 => level.ladders.push(b),
                3 => level.hazards.push(b),
                _ => return None,
            }
        }
        Some(level)
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Form {
    hw: f64,
    hh: f64,
    run: f64,
    jump: f64,
    climb: f64,
    coyote: f64,
    buffer: f64,
    to_run: f64,
    to_stop: f64,
    turn: f64,
    air: f64,
    rate: f64,
}

impl Form {
    pub fn of(side: &Value, rate: f64) -> Form {
        let n = |p: &str, or: f64| side.pointer(p).and_then(Value::as_f64).unwrap_or(or);
        Form {
            hw: n("/body/w", 0.0) / 2.0,
            hh: n("/body/h", 0.0) / 2.0,
            run: n("/run", 0.0),
            jump: n("/jump", 0.0),
            climb: n("/climb", 2.0),
            coyote: n("/feel/coyote", 0.12),
            buffer: n("/feel/buffer", 0.10),
            to_run: n("/feel/to_run", 0.15),
            to_stop: n("/feel/to_stop", 0.10),
            turn: n("/feel/turn", 2.0),
            air: n("/feel/air", 0.5),
            rate,
        }
    }
}

#[derive(Clone, Debug, Default)]
struct Body {
    x: f64,
    y: f64,
    vx: f64,
    vy: f64,
    launch: bool,
    on: Option<usize>,
    ladder: Option<usize>,
    since: i64,
    spent: bool,
    kept: i64,
}

struct Sim<'a> {
    level: &'a Level,
    form: &'a Form,
}

impl Sim<'_> {
    fn over(&self, b: &Body, s: &Box2) -> bool {
        b.x - self.form.hw < s.x1 && b.x + self.form.hw > s.x0
    }

    fn overlaps(&self, b: &Body, s: &Box2) -> bool {
        self.over(b, s) && b.y - self.form.hh < s.y1 && b.y + self.form.hh > s.y0
    }

    fn stands(&self, b: &Body) -> bool {
        b.ladder.is_none() && (b.y - self.form.hh <= 0.0 || b.on.is_some())
    }

    fn side_move(&self, b: &mut Body, stick: [f64; 2], jump: bool) {
        let f = self.form;
        let standing = self.stands(b);
        if b.ladder.is_none() && stick[1] != 0.0 {
            if let Some(i) = self.level.ladders.iter().position(|l| self.overlaps(b, l)) {
                b.ladder = Some(i);
                b.on = None;
            }
        }
        if standing {
            b.since = 0;
            b.spent = false;
        } else {
            b.since += 1;
        }
        if jump {
            b.kept = (f.buffer * f.rate).round() as i64 + 1;
        }
        let window = !b.spent && b.since <= (f.coyote * f.rate).round() as i64;
        if b.kept > 0 && (standing || b.ladder.is_some() || window) {
            b.vy = (2.0 * G * f.jump).sqrt();
            b.launch = true;
            b.ladder = None;
            b.on = None;
            b.spent = true;
            b.kept = 0;
        }
        b.kept = (b.kept - 1).max(0);
        if b.ladder.is_some() {
            b.vx = 0.0;
            b.vy = stick[1] * f.climb;
            return;
        }
        let k = if standing { 1.0 } else { f.air };
        let target = stick[0] * f.run;
        let v = b.vx;
        b.vx = if stick[0] == 0.0 || v * target < 0.0 {
            let turn = if stick[0] == 0.0 { 1.0 } else { f.turn };
            let d = k * turn * (f.run / f.to_stop) / f.rate;
            if v > 0.0 {
                (v - d).max(0.0)
            } else {
                (v + d).min(0.0)
            }
        } else {
            let d = k * (f.run / f.to_run) / f.rate;
            if v < target {
                (v + d).min(target)
            } else {
                (v - d).max(target)
            }
        };
    }

    fn step(&self, b: &mut Body) {
        let (hw, hh, h) = (self.form.hw, self.form.hh, 1.0 / self.form.rate);
        if let Some(l) = b.ladder.map(|i| self.level.ladders[i]) {
            b.x += b.vx * h;
            b.y += b.vy * h;
            if (b.vy > 0.0 && b.y - hh >= l.y1) || (b.vy < 0.0 && b.y - hh <= l.y0) {
                b.ladder = None;
                b.vy = 0.0;
            }
            b.y = b.y.max(hh);
            return;
        }
        if b.launch {
            b.launch = false;
            b.on = None;
        } else {
            b.vy -= G * h;
            if (b.y - hh <= 0.0 || b.on.is_some()) && b.vy < 0.0 {
                b.vy = 0.0;
            }
        }
        let bottom = b.y - hh;
        b.x += b.vx * h;
        b.y += b.vy * h;
        let tops = &self.level.tops;
        let landed = (0..tops.len())
            .filter(|&i| {
                let p = tops[i];
                b.x - hw < p.x1
                    && b.x + hw > p.x0
                    && b.vy < 0.0
                    && bottom >= p.y1
                    && b.y - hh < p.y1
            })
            .max_by(|&i, &j| tops[i].y1.total_cmp(&tops[j].y1).then(j.cmp(&i)));
        if let Some(i) = landed {
            b.y = tops[i].y1 + hh;
            b.vy = 0.0;
            b.on = Some(i);
        }
        if b.on.is_some_and(|i| !self.over(b, &tops[i])) {
            b.on = None;
        }
        b.y = b.y.max(hh);
    }

    fn standing_on(&self, b: &Body) -> Option<usize> {
        let tops = &self.level.tops;
        (0..tops.len())
            .filter(|&i| self.over(b, &tops[i]) && (b.y - self.form.hh - tops[i].y1).abs() < NEAR)
            .max_by(|&i, &j| tops[i].y1.total_cmp(&tops[j].y1).then(j.cmp(&i)))
    }

    fn harmed(&self, b: &Body) -> bool {
        self.level
            .solids
            .iter()
            .chain(&self.level.hazards)
            .any(|s| self.overlaps(b, s))
    }

    fn leaves(&self, b: &Body, s: &Box2, d: f64) -> bool {
        let mut next = b.clone();
        self.side_move(&mut next, [d, 0.0], false);
        let x = b.x + next.vx / self.form.rate;
        if d > 0.0 {
            x - self.form.hw >= s.x1
        } else {
            x + self.form.hw <= s.x0
        }
    }

    fn off(&self, from: usize, d: f64, jumps: bool, plants: Plants) -> Option<usize> {
        let (s, f) = (self.level.tops[from], self.form);
        let mut b = Body {
            x: if d > 0.0 { s.x0 + f.hw } else { s.x1 - f.hw },
            y: s.y1 + f.hh,
            vx: if plants.assumes_run_speed {
                d * f.run
            } else {
                0.0
            },
            on: Some(from),
            ..Body::default()
        };
        let limit = (30.0 * f.rate) as usize;
        for _ in 0..limit {
            if self.leaves(&b, &s, d) {
                break;
            }
            self.side_move(&mut b, [d, 0.0], false);
            self.step(&mut b);
        }
        self.side_move(&mut b, [d, 0.0], jumps);
        self.step(&mut b);
        for _ in 0..limit {
            if self.harmed(&b) {
                return None;
            }
            if plants.counts_rise && jumps && b.vy <= 0.0 {
                return (0..self.level.tops.len())
                    .find(|&i| i != from && self.over(&b, &self.level.tops[i]));
            }
            if self.stands(&b) {
                return self.standing_on(&b);
            }
            self.side_move(&mut b, [d, 0.0], false);
            self.step(&mut b);
        }
        None
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Kind {
    Walk,
    Drop,
    Ladder,
    Jump,
}

#[derive(Clone, Copy, Debug)]
struct Link {
    kind: Kind,
    from: usize,
    to: usize,
    dir: f64,
    ladder: usize,
}

#[derive(Debug)]
pub struct Graph {
    level: Level,
    form: Form,
    links: Vec<Link>,
}

impl Graph {
    pub fn of(level: Level, form: Form, plants: Plants) -> Graph {
        let sim = Sim {
            level: &level,
            form: &form,
        };
        let tops = &level.tops;
        let mut links = Vec::new();
        let mut add = |kind, from, to, dir, ladder| {
            links.push(Link {
                kind,
                from,
                to,
                dir,
                ladder,
            })
        };
        for a in 0..tops.len() {
            for b in (0..tops.len()).filter(|&b| b != a) {
                let (p, q) = (tops[a], tops[b]);
                if (p.y1 - q.y1).abs() < NEAR && p.x0 <= q.x1 + NEAR && q.x0 <= p.x1 + NEAR {
                    add(Kind::Walk, a, b, if q.x0 >= p.x0 { 1.0 } else { -1.0 }, 0);
                }
            }
            for d in [1.0, -1.0] {
                if let Some(b) = sim
                    .off(a, d, false, plants)
                    .filter(|&b| tops[b].y1 < tops[a].y1 - NEAR)
                {
                    add(Kind::Drop, a, b, d, 0);
                }
            }
            for d in [1.0, -1.0] {
                if let Some(b) = sim.off(a, d, true, plants).filter(|b| *b != a) {
                    add(Kind::Jump, a, b, d, 0);
                }
            }
            for (i, l) in level.ladders.iter().enumerate() {
                let p = tops[a];
                if !(p.x0 < l.x1 && p.x1 > l.x0 && p.y1 >= l.y0 - NEAR && p.y1 < l.y1) {
                    continue;
                }
                for b in (0..tops.len()).filter(|&b| {
                    tops[b].x0 < l.x1 && tops[b].x1 > l.x0 && (tops[b].y1 - l.y1).abs() < NEAR
                }) {
                    add(Kind::Ladder, a, b, 1.0, i);
                }
            }
        }
        Graph { level, form, links }
    }

    pub fn json(&self) -> Value {
        let spans: Vec<Value> = self
            .level
            .tops
            .iter()
            .map(|t| json!({"x0": t.x0, "x1": t.x1, "y": t.y1}))
            .collect();
        let kind = |k: Kind| match k {
            Kind::Walk => "walk",
            Kind::Drop => "drop",
            Kind::Ladder => "ladder",
            Kind::Jump => "jump",
        };
        let links: Vec<Value> = self
            .links
            .iter()
            .map(|l| json!({"kind": kind(l.kind), "from": l.from, "to": l.to}))
            .collect();
        json!({"ok": true, "spans": spans, "links": links})
    }

    fn sim(&self) -> Sim<'_> {
        Sim {
            level: &self.level,
            form: &self.form,
        }
    }

    fn deadly(&self, s: usize) -> bool {
        let (t, hh) = (self.level.tops[s], self.form.hh);
        self.level
            .hazards
            .iter()
            .any(|h| h.x0 < t.x1 && h.x1 > t.x0 && h.y0 < t.y1 + 2.0 * hh && h.y1 > t.y1)
    }

    fn reaches(&self, s: usize, r: &Box2) -> bool {
        let t = self.level.tops[s];
        let y = t.y1 + self.form.hh;
        !self.deadly(s) && t.x0 < r.x1 && t.x1 > r.x0 && y > r.y0 && y < r.y1
    }

    fn route(&self, from: usize, r: &Box2, work: &mut u64) -> Vec<usize> {
        let n = self.level.tops.len();
        let mut came: Vec<Option<usize>> = vec![None; n];
        let mut seen = vec![false; n];
        seen[from] = true;
        let mut queue = std::collections::VecDeque::from([from]);
        while let Some(s) = queue.pop_front() {
            if self.reaches(s, r) {
                let mut path = Vec::new();
                let mut at = s;
                while let Some(l) = came[at] {
                    path.push(l);
                    at = self.links[l].from;
                }
                path.reverse();
                return path;
            }
            for (i, l) in self.links.iter().enumerate().filter(|(_, l)| l.from == s) {
                *work += 1;
                if !seen[l.to] && !self.deadly(l.to) {
                    seen[l.to] = true;
                    came[l.to] = Some(i);
                    queue.push_back(l.to);
                }
            }
        }
        Vec::new()
    }
}

pub fn jump_graph(call: &Value, plants: Plants) -> Value {
    let bad = |what: &str| crate::bad(format!("jump_graph: {what}"));
    let Some(side) = call.pointer("/play/side") else {
        return bad("play declares no side form");
    };
    let Some(rate) = call
        .get("step_rate")
        .and_then(Value::as_f64)
        .filter(|r| *r > 0.0)
    else {
        return bad("step_rate is a rate in Hz above 0");
    };
    let Some(level) = call
        .get("level")
        .and_then(Value::as_str)
        .and_then(|l| B64.decode(l).ok())
        .and_then(|b| Level::parse(&b))
    else {
        return bad("level is the base64 of side.level@1 bytes");
    };
    Graph::of(level, Form::of(side, rate), plants).json()
}

#[derive(Clone, Debug)]
struct Tried {
    link: usize,
    step: i64,
    copies: u32,
}

#[derive(Clone, Debug)]
pub struct Jumper {
    graph: Rc<Graph>,
    to: Vec<Box2>,
    every: i64,
    jitter: u64,
    seed: u64,
    me: usize,
    pub party: Party,
    moves: usize,
    jumps: usize,
    climbs: usize,
    next: usize,
    route: Vec<usize>,
    prev: Option<f64>,
    stick: [i32; 2],
    press_at: Option<i64>,
    pressed: bool,
    count: i64,
    plants: Plants,
    pub work: u64,
    hazards: bool,
    near: f64,
    wait: i64,
    budget: u32,
    hold: Option<(i64, i32)>,
    cleared: Option<usize>,
    tried: Vec<Tried>,
    copy: bool,
    pub kept: Option<Kept>,
}

#[derive(Clone, Default)]
pub struct Kept(Rc<std::cell::RefCell<Option<World>>>);

impl Kept {
    pub fn take(&self) -> Option<World> {
        self.0.borrow_mut().take()
    }
}

impl std::fmt::Debug for Kept {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Kept")
    }
}

impl Jumper {
    pub fn of(
        (bot, iface, play, piece, seed): Seat<'_>,
        plants: Plants,
        (legs, party_plants): (Option<&Value>, party::Plants),
    ) -> Result<Option<Jumper>, Value> {
        let Some(params) = bot.get("jumper") else {
            return Ok(None);
        };
        let (iface, side) = plays("jumper", "side", iface, play)?;
        iface.must_list("jumper")?;
        let (Some(moves), Some(jumps)) = (iface.action("move"), iface.action("jump")) else {
            return Err(bad("the jumper bot writes the side form's move and jump actions, and the interface declares them not both"));
        };
        let to = deep_canvas::document::elements_in(party::regions(Some(params), legs))
            .map(|r| {
                let name = r.as_str().unwrap_or_default();
                let n = |k: &str| side.pointer(&format!("/regions/{name}/{k}")).and_then(Value::as_f64);
                match (n("x0"), n("y0"), n("x1"), n("y1")) {
                    (Some(x0), Some(y0), Some(x1), Some(y1)) => Ok(Box2 { x0, y0, x1, y1 }),
                    _ => Err(bad(format!("the jumper bot goes to the region {name}, which the side form doesn't declare"))),
                }
            })
            .collect::<Result<Vec<_>, _>>()?;
        let every = params.get("every").and_then(Value::as_i64).unwrap_or(1);
        let jitter = params
            .pointer("/skill/jitter")
            .and_then(Value::as_i64)
            .unwrap_or(0);
        if every < 1 || jitter < 0 {
            return Err(bad(
                "a jumper bot's every is 1 or more steps, and its jitter 0 or more",
            ));
        }
        let near = params.get("near").and_then(Value::as_f64).unwrap_or(8.0);
        let wait = params.get("wait").and_then(Value::as_f64).unwrap_or(4.0);
        let budget = params
            .pointer("/budget/copies")
            .and_then(Value::as_u64)
            .unwrap_or(400);
        if near < 0.0 || wait < 0.0 || budget > u64::from(u32::MAX) {
            return Err(bad(
                "a jumper bot's near and wait are 0 or more, and its budget's copies a u32",
            ));
        }
        let item = iface
            .publisher("units.pos")
            .ok_or_else(|| bad("the side form names no units.pos"))?;
        let level = side
            .get("level")
            .and_then(Value::as_str)
            .and_then(|sha| piece.items[item].assets.iter().find(|(s, _)| s == sha))
            .and_then(|(_, bytes)| Level::parse(bytes))
            .ok_or_else(|| bad("the side form's level isn't side.level@1 bytes"))?;
        let rate = 705_600_000.0 / piece.items[item].step as f64;
        let mut party = Party::of(params, legs, side, iface, party_plants);
        let to = party.planned(to);
        Ok(Some(Jumper {
            graph: Rc::new(Graph::of(level, Form::of(side, rate), plants)),
            to,
            every,
            jitter: jitter as u64,
            seed,
            me: me(side),
            party,
            moves,
            jumps,
            climbs: iface.action("climb").unwrap_or(moves),
            next: 0,
            route: Vec::new(),
            prev: None,
            stick: [0, 0],
            press_at: None,
            pressed: false,
            count: 0,
            plants,
            work: 0,
            hazards: side.get("hazards").is_some(),
            near,
            wait: (wait * rate).round() as i64,
            budget: budget as u32,
            hold: None,
            cleared: None,
            tried: Vec::new(),
            copy: false,
            kept: plants.keeps_copy.then(Default::default),
        }))
    }

    fn delay(&self, due: i64) -> i64 {
        let n = if self.plants.jitter_by_step {
            due
        } else {
            self.count
        };
        let bytes = [self.seed.to_le_bytes(), n.to_le_bytes()].concat();
        (h64(&bytes) % (self.jitter + 1)) as i64
    }

    fn strays(&self, l: usize, x: f64, y: f64) -> bool {
        let link = self.graph.links[l];
        let bottom = y - self.graph.form.hh;
        let far = |s: usize| {
            let t = self.graph.level.tops[s];
            let dx = (t.x0 - x).max(x - t.x1).max(0.0);
            dx.hypot(bottom - t.y1)
        };
        far(link.from).min(far(link.to)) > STRAY
    }

    pub fn copies(&self) -> Value {
        let links = &self.graph.links;
        let each = self.tried.iter().map(|t| {
            json!({"from": links[t.link].from, "to": links[t.link].to, "step": t.step, "copies": t.copies})
        });
        Value::Array(each.collect())
    }

    fn stands(&self, world: &World, iface: &Iface) -> Option<usize> {
        let v = iface.unit(world, "units.pos", self.me)?;
        let (x, y) = (v.get(0)?.as_f64()?, v.get(1)?.as_f64()?);
        let body = Body {
            x,
            y,
            ..Body::default()
        };
        self.graph.sim().standing_on(&body)
    }

    fn near(&self, world: &World, iface: &Iface, l: usize) -> bool {
        if self.plants.copies_unhazarded {
            return true;
        }
        let link = self.graph.links[l];
        let boxes = iface.array(world, "hazards.boxes").unwrap_or_default();
        let spans = [link.from, link.to].map(|s| self.graph.level.tops[s]);
        boxes.iter().any(|b| {
            let n = |i: usize| b.get(i).and_then(Value::as_f64).unwrap_or(f64::NAN);
            spans.iter().any(|t| {
                let dx = (n(0) - t.x1).max(t.x0 - n(2)).max(0.0);
                let dy = (n(1) - t.y1).max(t.y1 - n(3)).max(0.0);
                dx.hypot(dy) <= self.near
            })
        })
    }

    fn time(
        &mut self,
        snap: &Jumper,
        k: i64,
        world: &mut World,
        iface: &Iface,
        copier: &Copier,
        l: usize,
    ) {
        let link = self.graph.links[l];
        let at = match self.tried.iter().position(|t| t.link == l) {
            Some(at) => at,
            None => {
                self.tried.push(Tried {
                    link: l,
                    step: k,
                    copies: 0,
                });
                self.tried.len() - 1
            }
        };
        let me = self.me;
        let health = |w: &World| {
            (
                iface.unit(w, "units.alive", me),
                iface.unit(w, "units.hp", me),
            )
        };
        let before = health(world);
        let future: Vec<crate::world::Entry> = world
            .track
            .values()
            .flatten()
            .filter(|e| e.t > k * copier.step)
            .cloned()
            .collect();
        let horizon = (5.0 * self.graph.form.rate) as i64;
        let last = if self.plants.starts_now { 0 } else { self.wait };
        let start = |w: i64| {
            let mut bot = snap.clone();
            (bot.copy, bot.hold, bot.cleared, bot.kept) = (true, Some((k + w, 0)), Some(l), None);
            bot
        };
        let (mut found, mut hurt_holding) = (None, false);
        for w in 0..=last {
            if self.tried[at].copies >= self.budget && !self.plants.ignores_budget {
                break;
            }
            self.tried[at].copies += 1;
            let Ok(mut copy) = world.fork(&future) else {
                break;
            };
            let (mut bot, mut rec, mut arrived) = (start(w), Record::default(), false);
            for j in k..k + w + horizon {
                let acts = bot.act(j, &mut copy, iface, copier);
                if (copier.emit)(&mut copy, j, &acts).is_err() {
                    break;
                }
                copy.run_through((j + 1) * copier.step, &mut rec);
                if health(&copy) != before {
                    hurt_holding |= j < k + w;
                    break;
                }
                if self.stands(&copy, iface) == Some(link.to) {
                    arrived = true;
                    break;
                }
            }
            if arrived || self.plants.starts_now {
                found = Some(w);
                break;
            }
        }
        if let (Some(kept), Some(_)) = (&self.kept, found.filter(|w| *w > 0)) {
            if let Ok(mut copy) = world.fork(&future) {
                let mut bot = start(0);
                let acts = bot.act(k, &mut copy, iface, copier);
                if (copier.emit)(&mut copy, k, &acts).is_ok() {
                    copy.run_through((k + 1) * copier.step, &mut Record::default());
                    *kept.0.borrow_mut() = Some(copy);
                }
            }
        }
        self.hold = match found {
            Some(w) => {
                self.cleared = Some(l);
                (w > 0).then_some((k + w, 0))
            }
            None => {
                let back = if link.kind == Kind::Ladder || !hurt_holding {
                    0
                } else {
                    -(link.dir as i32) * FULL
                };
                Some((k + self.every, back))
            }
        };
    }

    pub fn act(
        &mut self,
        k: i64,
        world: &mut World,
        iface: &Iface,
        copier: &Copier,
    ) -> Vec<(usize, Option<[i32; 2]>)> {
        let controlled = iface.controlled(world, self.me);
        if controlled != self.me {
            self.take_over(controlled);
        }
        let timing = !self.copy
            && !self.plants.ignores_hazards
            && (self.hazards || self.plants.copies_unhazarded);
        let snap = timing.then(|| self.clone());
        let Some([x, y]) = iface
            .unit(world, "units.pos", self.me)
            .and_then(|v| Some([v.get(0)?.as_f64()?, v.get(1)?.as_f64()?]))
        else {
            return Vec::new();
        };
        let rate = self.graph.form.rate;
        let vx = self.prev.map_or(0.0, |p| (x - p) * rate);
        self.prev = Some(x);
        self.work += 1;
        let rows = iface.listed(world);
        let listed = |a: usize| rows.iter().any(|r| r[0] as usize == a);
        let stands_by = !listed(self.moves) && !self.party.switches();
        if k % self.every != 0 || !iface.alive(world, self.me) || stands_by {
            return Vec::new();
        }
        let holds = |r: &Box2, [x, y]: [f64; 2]| x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1;
        let inside = |r: &Box2| holds(r, [x, y]);
        while self.next + 1 < self.to.len() {
            let unit = self.party.unit(self.next, self.me);
            let at = iface.unit(world, "units.pos", unit);
            let at = at.and_then(|v| Some([v.get(0)?.as_f64()?, v.get(1)?.as_f64()?]));
            if !at.is_some_and(|at| holds(&self.to[self.next], at)) {
                break;
            }
            self.next += 1;
            self.route.clear();
        }
        let mut out = Vec::new();
        let turn = self.party.turn(self.next, self.me, world, iface);
        if !matches!(turn, Turn::Own) {
            let held = if self.stick[1] == 0 {
                self.moves
            } else {
                self.climbs
            };
            if listed(held) {
                self.send_by(&mut out, held, [0, 0]);
            }
            if let Turn::Press(switch) = turn {
                out.push((switch, None));
            }
            return out;
        }
        if !listed(self.moves) {
            return out;
        }
        let body = Body {
            x,
            y,
            vx,
            on: None,
            ..Body::default()
        };
        let standing = self.graph.sim().standing_on(&body);
        let Some(region) = self.to.get(self.next).copied() else {
            return out;
        };
        if self.next + 1 == self.to.len() && standing.is_some() && inside(&region) {
            self.send(&mut out, [0, 0]);
            return out;
        }
        if let Some(s) = standing {
            while self
                .route
                .first()
                .is_some_and(|&l| self.graph.links[l].to == s && self.graph.links[l].from != s)
            {
                self.route.remove(0);
                self.pressed = false;
                self.cleared = None;
            }
            let replan = match self.route.first() {
                None => !self.graph.reaches(s, &region),
                Some(&l) => self.strays(l, x, y),
            };
            if replan {
                let mut work = 0;
                self.route = self.graph.route(s, &region, &mut work);
                self.work += work;
                self.pressed = false;
                self.press_at = None;
                self.cleared = None;
            }
        }
        if let Some((until, stick)) = self.hold {
            if k < until {
                self.send(&mut out, [stick, 0]);
                return out;
            }
            self.hold = None;
        }
        let head = self.route.first().copied();
        if let (Some(snap), Some(l), Some(s)) = (snap, head, standing) {
            if self.cleared != Some(l)
                && s == self.graph.links[l].from
                && self.near(world, iface, l)
            {
                self.time(&snap, k, world, iface, copier, l);
                if let Some((_, stick)) = self.hold.filter(|(until, _)| k < *until) {
                    self.send(&mut out, [stick, 0]);
                    return out;
                }
            }
        }
        let link = self.route.first().map(|&l| self.graph.links[l]);
        let toward = |target: f64| if target >= x { FULL } else { -FULL };
        let want = match (link, standing) {
            (None, Some(s)) if self.graph.reaches(s, &region) => {
                let t = self.graph.level.tops[s];
                Some([toward(((region.x0 + region.x1) / 2.0).clamp(t.x0, t.x1)), 0])
            }
            (None, _) => None,
            (Some(l), _) if l.kind == Kind::Ladder => {
                let rung = self.graph.level.ladders[l.ladder];
                let ahead = x + vx / rate;
                let on = ahead > rung.x0 + MARGIN && ahead < rung.x1 - MARGIN;
                Some(if on || standing.is_none() {
                    [0, FULL]
                } else {
                    [toward((rung.x0 + rung.x1) / 2.0), 0]
                })
            }
            (Some(l), _) => Some([(l.dir as i32) * FULL, 0]),
        };
        let climbing = link.is_some_and(|l| l.kind == Kind::Ladder);
        if let Some(w) = want {
            let a = if climbing && w[1] != 0 {
                self.climbs
            } else {
                self.moves
            };
            if listed(a) {
                self.send_by(&mut out, a, w);
            }
        }
        if let (Some(l), Some(s)) = (link, standing) {
            let from = self.graph.level.tops[l.from];
            let held = Body {
                x,
                y,
                vx,
                on: Some(s),
                ..Body::default()
            };
            if l.kind == Kind::Jump
                && s == l.from
                && !self.pressed
                && self.press_at.is_none()
                && self.graph.sim().leaves(&held, &from, l.dir)
            {
                self.press_at = Some(k + self.delay(k));
            }
        }
        if self.press_at.is_some_and(|p| k >= p) && listed(self.jumps) {
            out.push((self.jumps, None));
            self.press_at = None;
            self.pressed = true;
            self.count += 1;
        }
        out
    }

    fn take_over(&mut self, unit: usize) {
        self.me = unit;
        self.route.clear();
        self.prev = None;
        self.press_at = None;
        self.pressed = false;
        self.hold = None;
        self.cleared = None;
    }

    fn send(&mut self, out: &mut Vec<(usize, Option<[i32; 2]>)>, w: [i32; 2]) {
        let a = self.moves;
        self.send_by(out, a, w);
    }

    fn send_by(&mut self, out: &mut Vec<(usize, Option<[i32; 2]>)>, a: usize, w: [i32; 2]) {
        if self.stick == w {
            return;
        }
        self.stick = w;
        out.push((a, Some(w)));
    }
}
