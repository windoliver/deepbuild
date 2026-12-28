use deep_canvas::ops;

use super::network::Network;

pub const FLICKS: f64 = 705_600_000.0;
const HEAD: usize = 168;
const OUT: usize = 128;
const CHOOSES_EVERY: f64 = 1.0;

#[derive(Clone, Debug)]
pub struct Class {
    pub name: String,
    pub length: f64,
    pub width: f64,
    pub v0_scale: f64,
    pub headway: f64,
    pub a: f64,
    pub b: f64,
    pub gap: f64,
}

#[derive(Clone, Debug)]
pub struct Phase {
    pub turns: Vec<usize>,
    pub green: i64,
    pub amber: i64,
    pub red: i64,
}

#[derive(Clone, Debug)]
pub struct Signal {
    pub node: usize,
    pub phases: Vec<Phase>,
    pub inferred: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Light {
    Green,
    Amber,
    Red,
}

impl Signal {
    pub fn cycle(&self) -> i64 {
        self.phases.iter().map(|p| p.green + p.amber + p.red).sum()
    }

    pub fn phase(&self, at: i64) -> usize {
        self.within(at).0
    }

    fn within(&self, at: i64) -> (usize, i64) {
        let mut into = at.rem_euclid(self.cycle());
        for (i, p) in self.phases.iter().enumerate() {
            let long = p.green + p.amber + p.red;
            if into < long {
                return (i, into);
            }
            into -= long;
        }
        (0, 0)
    }

    pub fn light(&self, turn: usize, at: i64) -> Light {
        let (i, into) = self.within(at);
        let p = &self.phases[i];
        if !p.turns.contains(&turn) || into >= p.green + p.amber {
            Light::Red
        } else if into < p.green {
            Light::Green
        } else {
            Light::Amber
        }
    }
}

#[derive(Clone, Debug)]
pub struct Entry {
    pub edge: usize,
    pub class: usize,
    pub every: f64,
    pub counts: Vec<f64>,
}

#[derive(Clone, Debug)]
pub struct Stop {
    pub name: String,
    pub lane: usize,
    pub at: f64,
    pub steps: i64,
}

#[derive(Clone, Debug)]
pub struct Route {
    pub line: String,
    pub class: usize,
    pub lane: usize,
    pub hops: Vec<usize>,
    pub stops: Vec<Stop>,
    pub headway: f64,
    pub times: Vec<f64>,
}

impl Route {
    pub fn lanes(&self, net: &Network) -> Vec<usize> {
        (std::iter::once(self.lane))
            .chain(self.hops.iter().map(|c| net.connectors[*c].to))
            .collect()
    }
}

#[derive(Clone, Debug, Default)]
pub struct Traffic {
    pub net: Network,
    pub classes: Vec<Class>,
    pub signals: Vec<Signal>,
    pub shares: Vec<f64>,
    pub entries: Vec<Entry>,
    pub routes: Vec<Route>,
    pub seed: u64,
    pub most: usize,
    pub step: i64,
    pub unit: f64,
    pub out: [u32; 9],
}

struct Table(Vec<u8>);

impl Table {
    fn word(&mut self, at: usize, v: usize) {
        self.0[at..at + 4].copy_from_slice(&(v as u32).to_le_bytes());
    }
    fn wide(&mut self, at: usize, v: [u8; 8]) {
        self.0[at..at + 8].copy_from_slice(&v);
    }
    fn u(&mut self, v: usize) {
        self.0.extend((v as u32).to_le_bytes());
    }
    fn i(&mut self, v: Option<usize>) {
        self.0.extend(v.map_or(-1, |v| v as i32).to_le_bytes());
    }
    fn f(&mut self, v: f64) {
        self.0.extend(v.to_le_bytes());
    }
    fn l(&mut self, v: i64) {
        self.0.extend(v.to_le_bytes());
    }
    fn section(&mut self, at: usize) {
        self.0.resize(self.0.len().next_multiple_of(8), 0);
        self.word(at, self.0.len());
    }
}

impl Traffic {
    pub fn junctions(&self) -> Vec<Option<usize>> {
        let mut n = 0;
        (0..self.net.nodes.len())
            .map(|i| {
                (!self.net.boundary(i)).then(|| {
                    n += 1;
                    n - 1
                })
            })
            .collect()
    }

    fn green(&self, connector: usize) -> usize {
        let c = &self.net.connectors[connector];
        let Some(s) = self.signals.iter().find(|s| s.node == c.node) else {
            return 0;
        };
        (s.phases.iter().enumerate())
            .filter(|(_, p)| p.turns.contains(&c.turn))
            .map(|(i, _)| 1 << i)
            .sum()
    }

    pub fn bytes(&self) -> Vec<u8> {
        let net = &self.net;
        let lanes = net.lanes.len();
        let junctions = self.junctions();
        let nodes: Vec<usize> = (0..junctions.len())
            .filter(|n| junctions[*n].is_some())
            .collect();
        let approaches: Vec<Vec<usize>> = (nodes.iter())
            .map(|n| {
                (net.nodes[*n].into.iter())
                    .flat_map(|e| net.edges[*e].lanes.clone())
                    .collect()
            })
            .collect();
        let dt = self.step as f64 / FLICKS;
        let mut t = Table(vec![0; HEAD]);
        for (at, v) in [
            (0, lanes),
            (4, net.connectors.len()),
            (8, nodes.len()),
            (12, self.entries.len()),
            (16, self.routes.len()),
            (20, self.most),
            (24, ((CHOOSES_EVERY / dt) as usize).max(1)),
            (28, approaches.iter().map(Vec::len).sum()),
        ] {
            t.word(at, v);
        }
        t.wide(32, dt.to_le_bytes());
        t.wide(40, self.step.to_le_bytes());
        t.wide(48, self.seed.to_le_bytes());
        t.wide(56, self.unit.to_le_bytes());
        for (i, at) in self.out.iter().enumerate() {
            t.word(OUT + 4 * i, *at as usize);
        }
        self.paths(&mut t, &junctions);
        t.section(76);
        for e in &net.edges {
            let mut sum = 0.0;
            for turn in e.turns.clone() {
                sum += self.shares[turn];
                t.f(if turn + 1 == e.turns.end { 1.0 } else { sum });
            }
        }
        t.section(80);
        for e in &net.edges {
            t.u(e.lanes.start);
            t.u(e.lanes.len());
            t.u(e.turns.start);
            t.u(e.turns.len());
        }
        self.lights(&mut t, &nodes, &approaches);
        t.section(96);
        let mut from = 0;
        for e in &self.entries {
            t.u(e.edge);
            t.u(from);
            t.u(e.counts.len());
            t.u(e.edge * self.classes.len() + e.class);
            t.f(e.every);
            t.u(e.class);
            t.u(0);
            from += e.counts.len();
        }
        t.section(100);
        for e in &self.entries {
            for c in &e.counts {
                t.f(c / e.every);
            }
        }
        t.section(104);
        for c in &self.classes {
            let closing = 0.5 / ops::sqrt(c.a * c.b);
            for v in [
                c.length, c.v0_scale, c.headway, c.a, c.b, c.gap, closing, c.width,
            ] {
                t.f(v);
            }
        }
        self.transit(&mut t);
        t.0
    }

    fn paths(&self, t: &mut Table, junctions: &[Option<usize>]) {
        let net = &self.net;
        let lanes = net.lanes.len();
        t.section(64);
        let mut from = 0;
        for (i, l) in net.lanes.iter().enumerate() {
            let e = &net.edges[l.edge];
            t.f(l.path.length());
            t.f(l.speed);
            t.u(from);
            t.u(l.path.points.len());
            t.i(None);
            t.i(None);
            t.u(lanes + l.out.start);
            t.u(l.out.len());
            t.i((i > e.lanes.start).then(|| i - 1));
            t.i((i + 1 < e.lanes.end).then(|| i + 1));
            t.u(l.edge);
            t.i(junctions[e.to]);
            t.u(0);
            t.u(0);
            t.u(0);
            t.u(usize::from(e.one_way));
            t.f(l.swept);
            from += l.path.points.len();
        }
        let mut bars = 0;
        for (i, c) in net.connectors.iter().enumerate() {
            t.f(c.path.length());
            t.f(c.speed);
            t.u(from);
            t.u(c.path.points.len());
            t.u(c.from);
            t.u(c.to);
            t.u(0);
            t.u(0);
            t.i(None);
            t.i(None);
            t.u(c.turn);
            t.i(junctions[c.node]);
            t.u(bars);
            t.u(c.bars.len());
            t.u(self.green(i));
            t.u(0);
            t.f(c.yields);
            from += c.path.points.len();
            bars += c.bars.len();
        }
        t.section(68);
        let brakes = (self.classes.iter()).fold(f64::INFINITY, |b, c| b.min(c.b));
        let on_lanes: Vec<Vec<f64>> = (net.lanes.iter())
            .map(|l| l.path.speeds(l.speed, l.speed, brakes))
            .collect();
        let on_connectors = (net.connectors.iter())
            .map(|c| (&c.path, c.path.speeds(c.speed, on_lanes[c.to][0], brakes)));
        for (path, speeds) in (net.lanes.iter().map(|l| &l.path))
            .zip(on_lanes.iter().cloned())
            .chain(on_connectors)
        {
            for (i, p) in path.points.iter().enumerate() {
                let d = path.way(i.min(path.points.len() - 2));
                for v in [
                    p[0],
                    p[1],
                    path.along[i],
                    d[0],
                    d[1],
                    ops::atan2(d[1], d[0]),
                    speeds[i],
                ] {
                    t.f(v);
                }
            }
        }
        t.section(72);
        for c in &net.connectors {
            for b in &c.bars {
                t.u(lanes + b.other);
                t.u(usize::from(b.parts));
                t.f(b.clear);
            }
        }
    }

    fn lights(&self, t: &mut Table, nodes: &[usize], approaches: &[Vec<usize>]) {
        let signal = |n: &usize| self.signals.iter().find(|s| s.node == *n);
        t.section(84);
        let mut phase = 0;
        for n in nodes {
            let phases = signal(n).map_or(0, |s| s.phases.len());
            t.u(phase);
            t.u(phases);
            t.l(signal(n).map_or(1, Signal::cycle));
            phase += phases;
        }
        t.section(88);
        for lane in approaches.iter().flatten() {
            t.u(*lane);
        }
        t.section(92);
        for s in nodes.iter().filter_map(signal) {
            let mut from = 0;
            for p in &s.phases {
                t.l(from + p.green);
                t.l(from + p.green + p.amber);
                from += p.green + p.amber + p.red;
                t.l(from);
            }
        }
    }

    fn transit(&self, t: &mut Table) {
        let lanes = self.net.lanes.len();
        t.section(108);
        let (mut hops, mut stops, mut times) = (0, 0, 0);
        for r in &self.routes {
            t.u(hops);
            t.u(r.hops.len());
            t.u(stops);
            t.u(r.stops.len());
            t.u(r.lane);
            t.u(r.class);
            t.u(times);
            t.u(r.times.len());
            t.f(r.headway);
            hops += r.hops.len();
            stops += r.stops.len();
            times += r.times.len();
        }
        t.section(112);
        for h in self.routes.iter().flat_map(|r| &r.hops) {
            t.u(lanes + h);
        }
        t.section(116);
        for s in self.routes.iter().flat_map(|r| &r.stops) {
            t.u(s.lane);
            t.u(s.steps as usize);
            t.f(s.at);
        }
        t.section(120);
        for at in self.routes.iter().flat_map(|r| &r.times) {
            t.f(*at);
        }
    }
}
