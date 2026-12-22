use std::collections::BTreeMap;

use deep_canvas::ops;
use serde_json::{json, Map, Value};

use super::fields::{QUARTER, STREETCAR};
use super::network::LANE_WIDTH;
use super::path::{between, dot, hypot, Path, Rect};
use super::table::{Class, Light, Traffic, FLICKS};
use super::Roads;

const SHOWN: usize = 16;
const DWELLING: i32 = 3;
const MOVES: f64 = 0.1;
const RESTS: f64 = 0.01;
const LOOSE: f64 = 0.1;
const JUMPS: f64 = 1.25;
const AT_STOP: f64 = 1.0;
const SLACK: f64 = 1e-3;
const LEAST_GEH: f64 = 5.0;
const HOPS: usize = 4;
const RULES: [&str; 7] = [
    "roads.red",
    "roads.clear",
    "roads.lanes",
    "roads.conserve",
    "roads.stuck",
    "roads.counts",
    "roads.dwell",
];
const RED: usize = 0;
const CLEAR: usize = 1;
const LANES: usize = 2;
const CONSERVE: usize = 3;
const STUCK: usize = 4;
const COUNTS: usize = 5;
const DWELL: usize = 6;

#[derive(Clone, Copy, Default)]
struct Body {
    at: [f64; 2],
    way: [f64; 2],
    nose: [f64; 2],
    speed: f64,
    class: usize,
    state: i32,
    path: usize,
    along: f64,
    off: f64,
}

#[derive(Clone, Default)]
struct Held {
    body: Option<Body>,
    could_stop: u32,
    waited: i64,
    ride: Option<Ride>,
}

#[derive(Clone, Copy)]
struct Ride {
    route: usize,
    leg: usize,
    stop: usize,
    dwelt: i64,
}

fn rect(b: &Body, c: &Class) -> Rect {
    Rect {
        at: b.at,
        way: b.way,
        half: [0.5 * c.length, 0.5 * c.width],
    }
}

pub struct Judge<'a> {
    roads: &'a Roads,
    t: &'a Traffic,
    dt: f64,
    streetcar: Option<usize>,
    held: Vec<Held>,
    order: Vec<usize>,
    fails: [Vec<Value>; 7],
    entered: i64,
    left: i64,
    missing: i64,
    counted: BTreeMap<usize, i64>,
    crossed: bool,
    served: bool,
    held_up: Vec<bool>,
    steps: i64,
}

impl<'a> Judge<'a> {
    pub fn new(roads: &'a Roads) -> Judge<'a> {
        let t = &roads.traffic;
        Judge {
            roads,
            t,
            dt: t.step as f64 / FLICKS,
            streetcar: t.classes.iter().position(|c| c.name == STREETCAR),
            held: vec![Held::default(); t.most],
            order: Vec::new(),
            fails: Default::default(),
            entered: 0,
            left: 0,
            missing: 0,
            counted: BTreeMap::new(),
            crossed: false,
            served: false,
            held_up: vec![false; t.net.lanes.len()],
            steps: 0,
        }
    }

    fn fail(&mut self, rule: usize, step: i64, vehicle: Option<usize>, what: String) {
        if self.fails[rule].len() < SHOWN {
            let mut f = json!({"step": step, "what": what});
            if let Some(v) = vehicle {
                f["vehicle"] = json!(v);
            }
            self.fails[rule].push(f);
        }
    }

    fn length(&self, path: usize) -> f64 {
        self.path(path).length()
    }

    fn path(&self, path: usize) -> &'a Path {
        let lanes = self.t.net.lanes.len();
        if path < lanes {
            &self.t.net.lanes[path].path
        } else {
            &self.t.net.connectors[path - lanes].path
        }
    }

    fn line(&self, path: usize) -> String {
        let net = &self.t.net;
        let line = |lane: usize| &net.streets[net.edges[net.lanes[lane].edge].street].line;
        match path.checked_sub(net.lanes.len()) {
            None => line(path).clone(),
            Some(c) => {
                let c = &net.connectors[c];
                let at = &self.roads.names[c.node];
                format!("{at} from {} to {}", line(c.from), line(c.to))
            }
        }
    }

    fn limit(&self, path: usize, class: usize) -> f64 {
        let net = &self.t.net;
        let posted = match path.checked_sub(net.lanes.len()) {
            None => net.lanes[path].speed,
            Some(c) => net.connectors[c].speed,
        };
        posted * self.t.classes[class].v0_scale
    }

    fn read(&self, bytes: &[u8], v: usize) -> Option<Body> {
        let out = self.t.out.map(|o| o as usize);
        let real = |at: usize| f64::from_le_bytes(bytes[at..at + 8].try_into().unwrap_or_default());
        let whole =
            |at: usize| i32::from_le_bytes(bytes[at..at + 4].try_into().unwrap_or_default());
        if whole(out[6] + 4 * v) == 0 {
            return None;
        }
        let heading = real(out[1] + 8 * v);
        let class = (whole(out[3] + 4 * v) as usize).min(self.t.classes.len() - 1);
        let at = [0, 8].map(|i| real(out[0] + 16 * v + i) / self.t.unit);
        let way = [ops::cos(heading), ops::sin(heading)];
        let ahead = 0.5 * self.t.classes[class].length;
        let nose = [at[0] + way[0] * ahead, at[1] + way[1] * ahead];
        let mut b = Body {
            at,
            way,
            nose,
            speed: 0.0,
            class,
            state: whole(out[4] + 4 * v),
            path: whole(out[5] + 4 * v) as usize,
            along: 0.0,
            off: f64::INFINITY,
        };
        if b.path < self.t.net.lanes.len() + self.t.net.connectors.len() {
            let path = self.path(b.path);
            (b.off, b.along) = path.nearest(nose);
            let end = path.points[path.points.len() - 1];
            if b.path < self.t.net.lanes.len() && b.along >= path.length() {
                b.along += dot(between(end, nose), path.last_way()).max(0.0);
            }
            b.speed = real(out[2] + 8 * v).clamp(0.0, self.limit(b.path, class));
        }
        if let Some(a) = &self.held[v].body {
            b.speed = hypot(between(a.nose, b.nose)) / self.dt;
        }
        Some(b)
    }

    pub fn step(&mut self, k: i64, bytes: &[u8]) {
        let mut standing: Vec<(usize, f64, usize)> = Vec::new();
        self.order.clear();
        let onsets = self.onsets(k);
        for v in 0..self.t.most {
            let was = self.held[v].body;
            let now = self.read(bytes, v);
            match (was, now) {
                (None, None) => continue,
                (None, Some(b)) => self.enters(k, v, &b),
                (Some(a), None) => self.leaves(k, v, &a),
                (Some(a), Some(b)) => {
                    self.drives(k, v, &a, &b);
                    self.crosses(k, v, &a, &b);
                }
            }
            if let Some(b) = now {
                self.stands_on(k, v, &b);
                self.rides(k, v, &b);
                self.nears(v, was.as_ref(), &b, &onsets);
                self.order.push(v);
                if b.off.is_finite() {
                    standing.push((b.path, -b.along, v));
                }
            }
            self.held[v].body = now;
        }
        self.balances(k, bytes);
        self.meets(k);
        standing.sort_by(|a, b| a.0.cmp(&b.0).then(a.1.total_cmp(&b.1)));
        self.waits(k, &standing);
        self.steps += 1;
    }

    fn enters(&mut self, k: i64, v: usize, b: &Body) {
        self.entered += 1;
        let net = &self.t.net;
        let class = &self.t.classes[b.class];
        let edge = (b.path < net.lanes.len()).then(|| net.lanes[b.path].edge);
        let enters_by = edge.filter(|e| {
            net.boundary(net.edges[*e].from)
                && b.along <= class.length + b.speed * self.dt * JUMPS + LOOSE
        });
        if let Some(e) = enters_by {
            if Some(b.class) != self.streetcar {
                *self.counted.entry(e).or_default() += 1;
            }
        } else if k > 0 {
            let what = format!("appears at {}, where none enters", self.line(b.path));
            self.fail(CONSERVE, k, Some(v), what);
        }
        let ride = |route: usize| Ride {
            route,
            leg: 0,
            stop: 0,
            dwelt: 0,
        };
        let route = (self.t.routes.iter())
            .position(|r| k > 0 && r.lane == b.path && r.class == b.class && enters_by.is_some());
        self.held[v] = Held {
            body: None,
            could_stop: u32::MAX,
            waited: 0,
            ride: route.map(ride),
        };
    }

    fn leaves(&mut self, k: i64, v: usize, a: &Body) {
        let net = &self.t.net;
        let out = a.path < net.lanes.len()
            && net.boundary(net.edges[net.lanes[a.path].edge].to)
            && self.length(a.path) - a.along <= (a.speed + 1.0) * self.dt * JUMPS + LOOSE;
        if !out {
            let what = format!("vanishes at {}, where none leaves", self.line(a.path));
            return self.fail(CONSERVE, k, Some(v), what);
        }
        self.left += 1;
        let missed = (self.held[v].ride).and_then(|r| self.t.routes[r.route].stops.get(r.stop));
        if let Some(stop) = missed {
            let what = format!("leaves the roads without its dwell at stop {}", stop.name);
            self.fail(DWELL, k, Some(v), what);
        }
    }

    fn drives(&mut self, k: i64, v: usize, a: &Body, b: &Body) {
        let went = between(a.nose, b.nose);
        let most = a.speed + self.t.classes[b.class].a * self.dt;
        let far = b.speed * self.dt;
        if far > most * self.dt * JUMPS + LOOSE {
            let what = format!("is {far:.2} m from where it was a step before");
            self.fail(CONSERVE, k, Some(v), what);
        }
        let paths = self.t.net.lanes.len() + self.t.net.connectors.len();
        if b.path < paths && a.path < paths && !self.follows(a.path, b.path) {
            let what = format!(
                "goes from {} to {}, which no movement allows",
                self.line(a.path),
                self.line(b.path)
            );
            self.fail(LANES, k, Some(v), what);
        }
        if b.path < self.t.net.lanes.len() {
            let path = self.path(b.path);
            let along = path.way(path.segment(b.along.min(path.length())));
            if dot(went, along) < -SLACK {
                let what = format!("drives {} against its direction", self.line(b.path));
                self.fail(LANES, k, Some(v), what);
            }
        }
    }

    fn follows(&self, from: usize, to: usize) -> bool {
        let net = &self.t.net;
        let lanes = net.lanes.len();
        if from == to {
            return true;
        }
        if from < lanes && to < lanes && net.lanes[from].edge == net.lanes[to].edge {
            return true;
        }
        let mut now = vec![from];
        for _ in 0..HOPS {
            now = (now.iter())
                .flat_map(|p| match p.checked_sub(lanes) {
                    None => net.lanes[*p].out.clone().map(|c| lanes + c).collect(),
                    Some(c) => vec![net.connectors[c].to],
                })
                .collect();
            if now.contains(&to) {
                return true;
            }
        }
        false
    }

    fn stands_on(&mut self, k: i64, v: usize, b: &Body) {
        let net = &self.t.net;
        let lanes = net.lanes.len();
        if b.path >= lanes + net.connectors.len() {
            let what = format!("names path {}, which the roads lack", b.path);
            return self.fail(LANES, k, Some(v), what);
        }
        let changes = b.path < lanes && net.edges[net.lanes[b.path].edge].lanes.len() > 1;
        let wide = if b.path >= lanes || changes { 1.0 } else { 0.0 };
        if b.off > LANE_WIDTH * (0.5 + wide) {
            let what = format!("is {:.2} m off {}", b.off, self.line(b.path));
            self.fail(LANES, k, Some(v), what);
        }
        if b.path < lanes {
            let path = self.path(b.path);
            let whole = b.along >= self.t.classes[b.class].length;
            if whole && dot(b.way, path.way(path.segment(b.along.min(path.length())))) < -0.5 {
                let what = format!("faces against {}", self.line(b.path));
                self.fail(LANES, k, Some(v), what);
            }
        }
    }

    fn onsets(&self, k: i64) -> BTreeMap<usize, u32> {
        let now = k * self.t.step;
        let mut out = BTreeMap::new();
        for s in &self.t.signals {
            let (mut at, mut mask) = (0, 0);
            for (i, p) in s.phases.iter().enumerate() {
                if (now - at - p.green).rem_euclid(s.cycle()) < self.t.step {
                    mask |= 1 << i;
                }
                at += p.green + p.amber + p.red;
            }
            if mask != 0 {
                out.insert(s.node, mask);
            }
        }
        out
    }

    fn nears(&mut self, v: usize, was: Option<&Body>, b: &Body, onsets: &BTreeMap<usize, u32>) {
        let net = &self.t.net;
        if was.is_some_and(|a| a.path != b.path) {
            let same = |p: usize| (p < net.lanes.len()).then(|| net.lanes[p].edge);
            if was.and_then(|a| same(a.path)) != same(b.path) {
                self.held[v].could_stop = u32::MAX;
            }
        }
        if b.path >= net.lanes.len() {
            return;
        }
        if let Some(mask) = onsets.get(&net.edges[net.lanes[b.path].edge].to) {
            let class = &self.t.classes[b.class];
            let needs = b.speed * b.speed / (2.0 * class.b) + b.speed * self.dt;
            let held = &mut self.held[v].could_stop;
            *held &= !mask;
            if needs <= net.lanes[b.path].path.length() - b.along {
                *held |= mask;
            }
        }
    }

    fn crosses(&mut self, k: i64, v: usize, a: &Body, b: &Body) {
        let net = &self.t.net;
        let lanes = net.lanes.len();
        if a.path >= lanes {
            return;
        }
        let node = net.edges[net.lanes[a.path].edge].to;
        let Some(signal) = self.t.signals.iter().find(|s| s.node == node) else {
            return;
        };
        let to_line = self.length(a.path) - a.along;
        let (turns, past): (Vec<usize>, f64) = if b.path >= lanes {
            (vec![net.connectors[b.path - lanes].turn], b.along)
        } else if b.path == a.path && to_line >= 0.0 && b.along > self.length(b.path) + LOOSE {
            let all = net.lanes[a.path]
                .out
                .clone()
                .map(|c| net.connectors[c].turn);
            (all.collect(), b.along - self.length(b.path))
        } else if net.lanes[b.path].edge != net.lanes[a.path].edge {
            let to = net.lanes[b.path].edge;
            let all = net.edges[net.lanes[a.path].edge].turns.clone();
            (all.filter(|t| net.turns[*t].to == to).collect(), b.along)
        } else {
            return;
        };
        self.crossed = true;
        let part = (to_line / (to_line + past).max(1e-9)).clamp(0.0, 1.0);
        let at = (k - 1) * self.t.step + (part * self.t.step as f64) as i64;
        let could_stop = self.held[v].could_stop;
        let lights: Vec<Light> = (turns.iter()).map(|t| signal.light(*t, at)).collect();
        let could = (signal.phases.iter().enumerate()).any(|(i, p)| {
            could_stop >> i & 1 == 1
                && turns.iter().any(|t| p.turns.contains(t))
                && signal.phase(at) == i
        });
        let light = if lights.contains(&Light::Green) {
            return;
        } else if lights.contains(&Light::Amber) {
            if !could {
                return;
            }
            "amber, when it could have stopped"
        } else {
            "red"
        };
        let what = format!(
            "crosses the stop line of {} at {} on {light}",
            self.line(a.path),
            self.roads.names[node]
        );
        self.fail(RED, k, Some(v), what);
    }

    fn rides(&mut self, k: i64, v: usize, b: &Body) {
        let Some(mut ride) = self.held[v].ride else {
            return;
        };
        let route = &self.t.routes[ride.route];
        let legs = route.lanes(&self.t.net);
        if legs.get(ride.leg + 1) == Some(&b.path) {
            ride.leg += 1;
        }
        let on_leg = legs[ride.leg] == b.path;
        while let Some(stop) = route.stops.get(ride.stop) {
            let leg = legs
                .iter()
                .position(|l| *l == stop.lane)
                .unwrap_or_default();
            let there = on_leg && leg == ride.leg && (b.along - stop.at).abs() <= AT_STOP;
            let dwells = there && b.speed < RESTS && b.state == DWELLING;
            let passed =
                leg < ride.leg || (leg == ride.leg && (!on_leg || b.along > stop.at + AT_STOP));
            if dwells {
                ride.dwelt += 1;
            } else if ride.dwelt == 0 && !passed {
                break;
            }
            let over = ride.dwelt - stop.steps;
            if (dwells && over == 2) || (!dwells && over < -1) {
                let what = format!(
                    "dwells {:.1} s at stop {}, not {:.1} s",
                    ride.dwelt as f64 * self.dt,
                    stop.name,
                    stop.steps as f64 * self.dt
                );
                self.fail(DWELL, k, Some(v), what);
            }
            if dwells {
                break;
            }
            self.served = true;
            ride.stop += 1;
            ride.dwelt = 0;
        }
        self.held[v].ride = Some(ride);
    }

    fn balances(&mut self, k: i64, bytes: &[u8]) {
        let whole = |i: usize| {
            let at = self.t.out[i] as usize;
            i64::from(i32::from_le_bytes(
                bytes[at..at + 4].try_into().unwrap_or_default(),
            ))
        };
        let (entered, left, here) = (whole(7), whole(8), self.order.len() as i64);
        let missing = (entered - left - here).abs()
            + (entered - self.entered).abs()
            + (left - self.left).abs();
        if missing != self.missing {
            self.missing = missing;
            if missing != 0 {
                let what = format!("{entered} entered and {left} left, and {here} are here");
                self.fail(CONSERVE, k, None, what);
            }
        }
    }

    fn meets(&mut self, k: i64) {
        let mut order = std::mem::take(&mut self.order);
        let body = |v: usize| self.held[v].body.unwrap_or_default();
        order.sort_by(|a, b| body(*a).at[0].total_cmp(&body(*b).at[0]));
        let longest = (self.t.classes.iter())
            .map(|c| c.length + c.gap)
            .fold(0.0, f64::max);
        let mut met = Vec::new();
        for (i, v) in order.iter().enumerate() {
            let a = body(*v);
            let ca = &self.t.classes[a.class];
            let reach = 0.5 * (ca.length + longest) + ca.gap;
            for w in &order[i + 1..] {
                let b = body(*w);
                if b.at[0] - a.at[0] > reach {
                    break;
                }
                let cb = &self.t.classes[b.class];
                if (b.at[1] - a.at[1]).abs() > reach {
                    continue;
                }
                let (ra, rb) = (rect(&a, ca), rect(&b, cb));
                if !ra.apart(&rb) {
                    met.push((*v, format!("overlaps vehicle {w}")));
                } else if a.speed < RESTS && b.speed < RESTS {
                    for (v, w, body, c, other) in [(v, w, &a, ca, &rb), (w, v, &b, cb, &ra)] {
                        if self.stands_near(body, c, other) {
                            let what = format!("stands nearer than {} m behind vehicle {w}", c.gap);
                            met.push((*v, what));
                        }
                    }
                }
            }
        }
        for (v, what) in met {
            self.fail(CLEAR, k, Some(v), what);
        }
        self.order = order;
    }

    fn stands_near(&self, b: &Body, c: &Class, other: &Rect) -> bool {
        if !b.off.is_finite() || rect(b, c).gap(other) >= c.gap - SLACK {
            return false;
        }
        let net = &self.t.net;
        let path = self.path(b.path);
        let onto = (b.path.checked_sub(net.lanes.len()))
            .map(|on| path.then(&net.lanes[net.connectors[on].to].path));
        let way = onto.as_ref().unwrap_or(path);
        let ends = b.along + c.gap;
        let bends =
            (way.along.iter().copied()).filter(|s| *s > b.along + SLACK && *s < ends - SLACK);
        let mut cuts: Vec<f64> = [b.along].into_iter().chain(bends).chain([ends]).collect();
        cuts.dedup_by(|b, a| *b - *a < SLACK);
        (cuts.windows(2)).any(|w| !way.piece(w[0], w[1], 0.5 * c.width).apart(other))
    }

    fn ends(&self, lane: usize) -> usize {
        let net = &self.t.net;
        net.edges[net.lanes[lane].edge].to
    }

    fn stopped_by_light(&self, k: i64, lane: usize) -> bool {
        let net = &self.t.net;
        let node = self.ends(lane);
        let signal = self.t.signals.iter().find(|s| s.node == node);
        signal.is_some_and(|s| {
            (net.lanes[lane].out.clone())
                .any(|c| s.light(net.connectors[c].turn, k * self.t.step) != Light::Green)
        })
    }

    fn waits(&mut self, k: i64, standing: &[(usize, f64, usize)]) {
        let net = &self.t.net;
        let limit = (self.roads.stuck_s / self.dt).round() as i64;
        let mut held_up = vec![false; net.lanes.len()];
        let mut excused = false;
        let mut last = usize::MAX;
        for (path, _, v) in standing {
            let b = self.held[*v].body.unwrap_or_default();
            if *path != last {
                last = *path;
                excused = match path.checked_sub(net.lanes.len()) {
                    None if net.nodes[self.ends(*path)].bend.is_some() => {
                        self.held_up[net.connectors[net.lanes[*path].out.start].to]
                    }
                    None => self.stopped_by_light(k, *path),
                    Some(c) => held_up[net.connectors[c].to],
                };
            }
            let stands = b.speed < MOVES;
            let dwells = self.held[*v].ride.is_some_and(|r| r.dwelt > 0);
            excused = stands && (excused || dwells);
            if let Some(tail) = held_up.get_mut(*path) {
                *tail = excused;
            }
            if !stands {
                self.held[*v].waited = 0;
            } else if !excused {
                self.held[*v].waited += 1;
                if self.held[*v].waited == limit + 1 {
                    let what = format!(
                        "has waited {} s on {}",
                        self.roads.stuck_s,
                        self.line(*path)
                    );
                    self.fail(STUCK, k, Some(*v), what);
                }
            }
        }
        self.held_up = held_up;
    }

    fn counts(&mut self) -> Vec<Value> {
        let long = self.steps as f64 * self.dt;
        let mut given: BTreeMap<usize, f64> = BTreeMap::new();
        for e in &self.t.entries {
            for (q, count) in e.counts.iter().enumerate() {
                let part = (long / QUARTER - q as f64).clamp(0.0, 1.0);
                *given.entry(e.edge).or_default() += count * part;
            }
        }
        let mut out = Vec::new();
        for (e, given) in given {
            let counted = self.counted.get(&e).copied().unwrap_or(0) as f64;
            let hourly = 3600.0 / long;
            let (m, c) = (counted * hourly, given * hourly);
            let geh = if m + c == 0.0 {
                0.0
            } else {
                ops::sqrt(2.0 * (m - c) * (m - c) / (m + c))
            };
            let edge = &self.t.net.streets[self.t.net.edges[e].street].line;
            if geh >= LEAST_GEH {
                let what = format!("{edge} counts {counted} against {given}: GEH {geh:.2}");
                self.fails[COUNTS]
                    .push(json!({"edge": edge, "step": self.steps - 1, "what": what}));
            }
            out.push(json!({"edge": edge, "given": given, "counted": counted, "geh": geh}));
        }
        out
    }

    pub fn result(mut self, steps: i64) -> Value {
        let edges = self.counts();
        let unread = |rule: usize| match rule {
            _ if self.steps < steps => Some("the program trapped before the run's last step"),
            RED if !self.t.signals.is_empty() && !self.crossed => {
                Some("no vehicle crossed a stop line with a light in this run")
            }
            DWELL if self.t.routes.iter().any(|r| !r.stops.is_empty()) && !self.served => {
                Some("no streetcar came to a stop in this run")
            }
            COUNTS if edges.is_empty() => Some("the roads give no counts to meet"),
            COUNTS if (self.steps as f64) * self.dt < QUARTER => {
                Some("counts are by the quarter hour, and this run is shorter")
            }
            _ => None,
        };
        let mut rules = Map::new();
        for (i, name) in RULES.iter().enumerate() {
            let fails = &self.fails[i];
            let why = unread(i);
            let verdict = match (why, fails.is_empty()) {
                (Some(_), true) => "BLOCKED",
                (None, true) => "PASS",
                (Some(_), false) if i == COUNTS => "BLOCKED",
                _ => "FAIL",
            };
            let mut rule = json!({"verdict": verdict, "steps": self.steps, "fails": fails});
            if let Some(why) = why {
                rule["why"] = json!(why);
            }
            if i == COUNTS {
                rule["edges"] = json!(edges);
            }
            rules.insert((*name).into(), rule);
        }
        json!({"rules": rules})
    }
}
