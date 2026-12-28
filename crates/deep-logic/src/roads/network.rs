use std::collections::BTreeMap;
use std::ops::Range;

use deep_canvas::ops;

use super::path::{between, cross, hypot, rounds, turned, unit, Path, Rect, CUTS};

pub const LANE_WIDTH: f64 = 3.5;
const CORNER: f64 = 5.0;
const JOINT: [f64; 2] = [2.0, 12.0];
const ROUNDS: f64 = 2.5;
pub const LEAST_LONG: f64 = 10.0;
const MOST_OF_STREET: f64 = 0.35;
const ACROSS: f64 = 0.7;
const YIELDS: f64 = 4.0;
const LEAST_SKEW: f64 = 0.3;
const SAMPLE: f64 = 1.0;
const LEAST_SAMPLE: f64 = 0.1;
const BESIDE: f64 = 0.15;
const SHORTEST: f64 = 0.5;
const SHORT_OF_LINE: f64 = 0.5;
const FITS: usize = 2;

type Sweep = Vec<(f64, Rect)>;

#[derive(Clone, Copy, Debug, Default)]
pub struct Runs {
    pub shortest: [f64; 2],
    pub longest: [f64; 2],
    pub gap: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Way {
    Left,
    Through,
    Right,
}

impl Way {
    pub fn of(turn: f64) -> Way {
        if turn.abs() <= ACROSS {
            Way::Through
        } else if turn > 0.0 {
            Way::Right
        } else {
            Way::Left
        }
    }
}

#[derive(Clone, Debug)]
pub struct Street {
    pub line: String,
    pub centre: Path,
    pub long: f64,
    pub part: [f64; 2],
    pub ends: [[u64; 2]; 2],
    pub lanes: [usize; 2],
    pub speed: f64,
    pub turns: [Vec<Vec<Way>>; 2],
    pub mouths: [f64; 2],
    pub bent: [f64; 2],
}

#[derive(Clone, Debug, Default)]
pub struct Node {
    pub at: [f64; 2],
    pub ends: Vec<(usize, usize)>,
    pub into: Vec<usize>,
    pub out: Vec<usize>,
    pub bend: Option<(usize, [f64; 2])>,
}

#[derive(Clone, Debug)]
pub struct Edge {
    pub street: usize,
    pub forward: bool,
    pub from: usize,
    pub to: usize,
    pub lanes: Range<usize>,
    pub turns: Range<usize>,
    pub one_way: bool,
}

#[derive(Clone, Debug)]
pub struct Lane {
    pub edge: usize,
    pub path: Path,
    pub bent: Path,
    pub speed: f64,
    pub out: Range<usize>,
    pub swept: f64,
}

#[derive(Clone, Debug)]
pub struct Turn {
    pub from: usize,
    pub to: usize,
    pub way: Way,
}

#[derive(Clone, Debug)]
pub struct Bar {
    pub other: usize,
    pub parts: bool,
    pub clear: f64,
}

#[derive(Clone, Debug)]
pub struct Connector {
    pub from: usize,
    pub to: usize,
    pub turn: usize,
    pub node: usize,
    pub path: Path,
    pub speed: f64,
    pub yields: f64,
    pub bars: Vec<Bar>,
}

#[derive(Clone, Debug, Default)]
pub struct Network {
    pub streets: Vec<Street>,
    pub nodes: Vec<Node>,
    pub edges: Vec<Edge>,
    pub lanes: Vec<Lane>,
    pub turns: Vec<Turn>,
    pub connectors: Vec<Connector>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Fault {
    NoWayOut { node: usize, edge: usize },
    NoRoute { edge: usize },
    Short { edge: usize },
}

impl Street {
    fn lane(&self, forward: bool, right: f64, [from, to]: [f64; 2]) -> Path {
        if to <= from {
            return Path::default();
        }
        let (centre, part) = if forward {
            (self.centre.clone(), [from, to])
        } else {
            let long = self.centre.length();
            (self.centre.reversed(), [long - to, long - from])
        };
        let lane = centre.beside(right);
        let [from, to] = part.map(|s| lane.across(centre.share(s)));
        lane.cut(from, to)
    }
}

impl Lane {
    fn starts(&self) -> ([f64; 2], [f64; 2]) {
        (self.path.points[0], self.path.first_way())
    }

    fn ends(&self) -> ([f64; 2], [f64; 2]) {
        let bent = !self.bent.points.is_empty();
        let path = if bent { &self.bent } else { &self.path };
        (path.points[path.points.len() - 1], path.last_way())
    }
}

fn away(street: &Street, end: usize) -> [f64; 2] {
    if end == 0 {
        street.centre.first_way()
    } else {
        street.centre.last_way().map(|x| -x)
    }
}

fn half(street: &Street) -> f64 {
    0.5 * LANE_WIDTH * (street.lanes[0] + street.lanes[1]) as f64
}

fn clearance(streets: &[Street], ends: &[(usize, usize)]) -> f64 {
    if ends.len() < 2 {
        return 0.0;
    }
    let ways: Vec<([f64; 2], f64)> = (ends.iter())
        .map(|(s, e)| (away(&streets[*s], *e), half(&streets[*s])))
        .collect();
    if let [(a, mine), (b, theirs)] = ways[..] {
        let half = 0.5 * turned(a.map(|x| -x), b).abs();
        let radius = rounds(half, mine.max(theirs) + ROUNDS);
        return (radius * ops::tan(half)).clamp(JOINT[0], JOINT[1]);
    }
    let mut most = 0.0f64;
    for (i, (a, mine)) in ways.iter().enumerate() {
        for (j, (b, theirs)) in ways.iter().enumerate() {
            let angle = turned(*a, *b).abs();
            if i != j && angle > LEAST_SKEW && angle < std::f64::consts::PI - LEAST_SKEW {
                most = most.max((theirs + mine * ops::cos(angle)) / ops::sin(angle));
            }
        }
    }
    most + CORNER
}

fn right(street: &Street, lanes: usize, place: usize) -> f64 {
    let of = street.lanes[0] + street.lanes[1];
    LANE_WIDTH * ((of - lanes + place) as f64 + 0.5 - 0.5 * of as f64)
}

fn bends(centre: &Path, long: f64) -> Vec<[f64; 2]> {
    let end = centre.length();
    let mut out: Vec<[f64; 2]> = Vec::new();
    for (p, s) in centre.points.iter().zip(&centre.along) {
        let (a, b) = (
            centre.at((s - 0.5 * long).max(0.0)),
            centre.at((s + 0.5 * long).min(end)),
        );
        if cross(unit(between(a, b)), between(a, *p)).abs() <= CUTS {
            continue;
        }
        match out.last_mut() {
            Some(last) if s - last[1] < 2.0 * long => last[1] = s + 1.0,
            _ => out.push([s - 1.0, s + 1.0]),
        }
    }
    out
}

fn usual(place: usize, of: usize, has: &dyn Fn(Way) -> bool) -> Vec<Way> {
    let own = [
        (place == 0, Way::Left),
        (true, Way::Through),
        (place + 1 == of, Way::Right),
    ];
    let ways: Vec<Way> = (own.iter())
        .filter(|(on, w)| *on && has(*w))
        .map(|(_, w)| *w)
        .collect();
    if !ways.is_empty() {
        return ways;
    }
    let near = if 2 * place < of {
        Way::Left
    } else {
        Way::Right
    };
    [near, Way::Left, Way::Right]
        .into_iter()
        .find(|w| has(*w))
        .into_iter()
        .collect()
}

fn landing(way: Way, place: usize, of: usize, onto: usize) -> usize {
    match way {
        Way::Right => (onto + place).saturating_sub(of).min(onto - 1),
        _ => place.min(onto - 1),
    }
}

impl Network {
    pub fn met(streets: Vec<Street>) -> Network {
        let mut net = Network {
            streets,
            ..Network::default()
        };
        net.meet();
        net.bend();
        net
    }

    fn bend(&mut self) {
        for street in &mut self.streets {
            street.centre = street.centre.rounded(half(street) + ROUNDS);
            street.part = [0.0, street.centre.length()];
        }
        for node in &self.nodes {
            let mouth = clearance(&self.streets, &node.ends);
            for (s, e) in &node.ends {
                let street = &mut self.streets[*s];
                street.mouths[*e] = mouth.min(MOST_OF_STREET * street.centre.length());
            }
        }
        for n in 0..self.nodes.len() {
            for i in 0..self.nodes[n].ends.len() {
                let (s, e) = self.nodes[n].ends[i];
                if e == 1 {
                    self.nodes[n].ends[i].0 = self.split(s);
                }
            }
        }
    }

    fn split(&mut self, s: usize) -> usize {
        let street = self.streets[s].clone();
        let long = street.long;
        let end = street.centre.length();
        let mouths = street.mouths;
        let mut bent = [0.0f64; 2];
        let mut cuts = Vec::new();
        for [from, to] in bends(&street.centre, long) {
            let off = [from - mouths[0], end - mouths[1] - to];
            let near = [0, 1]
                .into_iter()
                .filter(|e| mouths[*e] > 0.0 && off[*e] < 2.0 * long)
                .min_by(|a, b| off[*a].total_cmp(&off[*b]));
            match near {
                Some(0) => bent[0] = bent[0].max(to - mouths[0]),
                Some(_) => bent[1] = bent[1].max(end - from - mouths[1]),
                None => cuts.push([from, to]),
            }
        }
        let mut last = s;
        let mut at = 0.0;
        for (i, [from, to]) in cuts.iter().chain([&[end, end]]).enumerate() {
            let (first, ends) = (i == 0, i == cuts.len());
            let piece = Street {
                part: [at, *from],
                turns: [
                    if ends {
                        street.turns[0].clone()
                    } else {
                        Vec::new()
                    },
                    if first {
                        street.turns[1].clone()
                    } else {
                        Vec::new()
                    },
                ],
                mouths: [
                    if first { mouths[0] } else { 0.0 },
                    if ends { mouths[1] } else { 0.0 },
                ],
                bent: [
                    if first { bent[0] } else { 0.0 },
                    if ends { bent[1] } else { 0.0 },
                ],
                ..street.clone()
            };
            if first {
                self.streets[s] = piece;
            } else {
                self.streets.push(piece);
                last = self.streets.len() - 1;
            }
            if !ends {
                self.nodes.push(Node {
                    at: street.centre.at(0.5 * (from + to)),
                    ends: vec![(last, 1), (self.streets.len(), 0)],
                    bend: Some((s, [*from, *to])),
                    ..Node::default()
                });
            }
            at = *to;
        }
        last
    }

    pub fn connect(&mut self, banned: &dyn Fn(usize, usize, usize) -> bool) -> Vec<Fault> {
        self.lay();
        let mut faults = self.turn(banned);
        if faults.is_empty() {
            faults = self.unreached();
        }
        faults
    }

    fn meet(&mut self) {
        let mut found: BTreeMap<[u64; 2], usize> = BTreeMap::new();
        for (s, street) in self.streets.iter().enumerate() {
            for (e, key) in street.ends.iter().enumerate() {
                let n = *found.entry(*key).or_insert_with(|| {
                    let points = &street.centre.points;
                    self.nodes.push(Node {
                        at: points[if e == 0 { 0 } else { points.len() - 1 }],
                        ..Node::default()
                    });
                    self.nodes.len() - 1
                });
                self.nodes[n].ends.push((s, e));
            }
        }
    }

    fn lay(&mut self) {
        let mut at = vec![[0usize; 2]; self.streets.len()];
        for (n, node) in self.nodes.iter().enumerate() {
            for (s, e) in &node.ends {
                at[*s][*e] = n;
            }
        }
        for (s, street) in self.streets.iter().enumerate() {
            let (from, to) = (
                street.part[0] + street.mouths[0],
                street.part[1] - street.mouths[1],
            );
            let within = |s: f64| s.clamp(from, to.max(from));
            let bent = [within(from + street.bent[0]), within(to - street.bent[1])];
            let of = street.lanes[0] + street.lanes[1];
            for (d, forward) in [(0, true), (1, false)] {
                let lanes = street.lanes[d];
                if lanes == 0 {
                    continue;
                }
                let (part, turns, starts) = if forward {
                    let ends = bent[1].max(from + SHORTEST);
                    ([from, ends], [ends, to], [from, bent[0]])
                } else {
                    let ends = bent[0].min(to - SHORTEST);
                    ([ends, to], [from, ends], [bent[1], to])
                };
                let first = self.lanes.len();
                let edge = self.edges.len();
                for place in 0..lanes {
                    let right = right(street, lanes, place);
                    self.lanes.push(Lane {
                        edge,
                        path: street.lane(forward, right, part),
                        bent: street.lane(forward, right, turns),
                        speed: street.speed,
                        out: 0..0,
                        swept: street.lane(forward, right, starts).length(),
                    });
                }
                let (from, to) = if forward {
                    (at[s][0], at[s][1])
                } else {
                    (at[s][1], at[s][0])
                };
                self.nodes[from].out.push(edge);
                self.nodes[to].into.push(edge);
                self.edges.push(Edge {
                    street: s,
                    forward,
                    from,
                    to,
                    lanes: first..first + lanes,
                    turns: 0..0,
                    one_way: lanes == of,
                });
            }
        }
    }

    pub fn boundary(&self, node: usize) -> bool {
        self.nodes[node].ends.len() == 1
    }

    fn turn(&mut self, banned: &dyn Fn(usize, usize, usize) -> bool) -> Vec<Fault> {
        let mut faults = Vec::new();
        for e in 0..self.edges.len() {
            let edge = self.edges[e].clone();
            let (first_turn, node) = (self.turns.len(), edge.to);
            if self.boundary(node) {
                self.edges[e].turns = first_turn..first_turn;
                continue;
            }
            let leaving = self.lanes[edge.lanes.start].ends().1;
            let ways: Vec<(usize, f64)> = (self.nodes[node].out.iter())
                .filter(|f| self.edges[**f].street != edge.street)
                .filter(|f| !banned(edge.street, node, self.edges[**f].street))
                .map(|f| {
                    let to = self.lanes[self.edges[*f].lanes.start].starts().1;
                    (*f, turned(leaving, to))
                })
                .collect();
            let of = edge.lanes.len();
            let given = &self.streets[edge.street].turns[usize::from(!edge.forward)];
            let has = |w: Way| ways.iter().any(|(_, a)| Way::of(*a) == w);
            let allowed: Vec<Vec<Way>> = (0..of)
                .map(|j| match given.get(j) {
                    Some(ways) if !ways.is_empty() => ways.clone(),
                    _ => usual(j, of, &has),
                })
                .collect();
            for (f, angle) in &ways {
                let way = Way::of(*angle);
                if allowed.iter().any(|w| w.contains(&way)) {
                    self.turns.push(Turn {
                        from: e,
                        to: *f,
                        way,
                    });
                }
            }
            self.edges[e].turns = first_turn..self.turns.len();
            for (j, l) in edge.lanes.clone().enumerate() {
                let from = self.connectors.len();
                for t in first_turn..self.turns.len() {
                    let turn = self.turns[t].clone();
                    if !allowed[j].contains(&turn.way) {
                        continue;
                    }
                    let onto = self.edges[turn.to].lanes.clone();
                    let to = onto.start + landing(turn.way, j, of, onto.len());
                    let path = if let Some((street, part)) = self.nodes[node].bend {
                        let street = &self.streets[street];
                        street.lane(edge.forward, right(street, of, j), part)
                    } else {
                        let (a, b) = (&self.lanes[l], &self.lanes[to]);
                        let (leaves, arrives) = (a.ends(), b.starts());
                        let turns = Path::joining(leaves.0, leaves.1, arrives.0, arrives.1);
                        a.bent.then(&turns)
                    };
                    let speed = self.lanes[l].speed.min(self.lanes[to].speed);
                    self.connectors.push(Connector {
                        from: l,
                        to,
                        turn: t,
                        node,
                        path,
                        speed,
                        yields: if turn.way == Way::Left && self.nodes[node].bend.is_none() {
                            YIELDS
                        } else {
                            0.0
                        },
                        bars: Vec::new(),
                    });
                }
                self.lanes[l].out = from..self.connectors.len();
                if from == self.connectors.len()
                    && !faults
                        .iter()
                        .any(|f| matches!(f, Fault::NoWayOut { node: n, .. } if *n == node))
                {
                    faults.push(Fault::NoWayOut { node, edge: e });
                }
            }
        }
        faults
    }

    fn reached(&self, from: &[usize], next: &dyn Fn(usize) -> Vec<usize>) -> Vec<bool> {
        let mut seen = vec![false; self.edges.len()];
        let mut todo = from.to_vec();
        for e in from {
            seen[*e] = true;
        }
        while let Some(e) = todo.pop() {
            for f in next(e) {
                if !seen[f] {
                    seen[f] = true;
                    todo.push(f);
                }
            }
        }
        seen
    }

    fn unreached(&self) -> Vec<Fault> {
        let edges = || 0..self.edges.len();
        let entries: Vec<usize> = edges()
            .filter(|e| self.boundary(self.edges[*e].from))
            .collect();
        let exits: Vec<usize> = edges()
            .filter(|e| self.boundary(self.edges[*e].to))
            .collect();
        let mut back: Vec<Vec<usize>> = vec![Vec::new(); self.edges.len()];
        for t in &self.turns {
            back[t.to].push(t.from);
        }
        let on = |e: usize| {
            self.edges[e]
                .turns
                .clone()
                .map(|t| self.turns[t].to)
                .collect()
        };
        let forward = self.reached(&entries, &on);
        let backward = self.reached(&exits, &|e| back[e].clone());
        edges()
            .filter(|e| {
                let edge = &self.edges[*e];
                (self.boundary(edge.to) && !forward[*e])
                    || (self.boundary(edge.from) && !backward[*e])
            })
            .map(|edge| Fault::NoRoute { edge })
            .collect()
    }

    pub fn fit(&mut self, runs: &[Runs]) -> Vec<Fault> {
        let mut at: Vec<Vec<usize>> = vec![Vec::new(); self.nodes.len()];
        for (c, held) in self.connectors.iter().enumerate() {
            at[held.node].push(c);
        }
        for (node, list) in at.iter().enumerate() {
            for _ in 0..FITS {
                let sweeps = self.sweeps(list, runs);
                for edge in self.nodes[node].into.clone() {
                    let back = (self.edges[edge].lanes.clone())
                        .map(|l| self.back(l, runs[l], list, &sweeps))
                        .fold(0.0, f64::max);
                    self.shorten(edge, back);
                }
                for edge in self.nodes[node].out.clone() {
                    for l in self.edges[edge].lanes.clone() {
                        let bent = self.lanes[l].swept;
                        self.lanes[l].swept = bent.max(self.swept(l, runs[l], list, &sweeps));
                    }
                }
            }
            let sweeps = self.sweeps(list, runs);
            for (a, mine) in list.iter().zip(&sweeps) {
                self.connectors[*a].bars = (list.iter().zip(&sweeps))
                    .filter(|(b, _)| a != *b)
                    .filter_map(|(b, theirs)| self.bar(*a, mine, *b, theirs))
                    .collect();
            }
        }
        (self.edges.iter().enumerate())
            .filter(|(_, e)| !self.boundary(e.to))
            .filter(|(_, e)| {
                (e.lanes.clone()).any(|l| {
                    let lane = &self.lanes[l];
                    lane.path.length() - lane.swept < runs[l].longest[0] + SHORT_OF_LINE
                })
            })
            .map(|(edge, _)| Fault::Short { edge })
            .collect()
    }

    fn sweeps(&self, list: &[usize], runs: &[Runs]) -> Vec<[Sweep; 2]> {
        (list.iter())
            .map(|c| {
                let run = runs[self.lanes.len() + c];
                [run.shortest, run.longest].map(|size| self.sweep(*c, size))
            })
            .collect()
    }

    fn sweep(&self, connector: usize, size: [f64; 2]) -> Sweep {
        let on = &self.connectors[connector];
        let (before, after) = (&self.lanes[on.from].path, &self.lanes[on.to]);
        let way = before.then(&on.path).then(&after.path);
        let start = before.length();
        let ends = on.path.length() + after.swept;
        let mut out: Sweep = Vec::new();
        let (mut nose, mut step) = (start, SAMPLE);
        while (out.last()).is_none_or(|(tail, _)| *tail < ends) {
            let (tail, mut body) = way.body(nose, size);
            body.half = [body.half[0] + 0.5 * SAMPLE, body.half[1] + BESIDE];
            let swings = (out.last())
                .is_some_and(|(_, was)| hypot(between(was.rear(), body.rear())) > 1.5 * SAMPLE);
            if swings && step > LEAST_SAMPLE {
                step *= 0.5;
                nose -= step;
                continue;
            }
            out.push((tail - start, body));
            step = SAMPLE;
            nose += step;
        }
        out
    }

    fn others<'a>(
        &self,
        list: &[usize],
        sweeps: &'a [[Sweep; 2]],
        crossing: &dyn Fn(&Connector) -> bool,
    ) -> Vec<&'a Rect> {
        (list.iter().zip(sweeps))
            .filter(|(c, _)| crossing(&self.connectors[**c]))
            .flat_map(|(_, sweeps)| sweeps.iter().flatten().map(|(_, body)| body))
            .collect()
    }

    fn back(&self, lane: usize, run: Runs, list: &[usize], sweeps: &[[Sweep; 2]]) -> f64 {
        let path = &self.lanes[lane].path;
        let others = self.others(list, sweeps, &|c| c.from != lane);
        let longest = others.iter().fold(0.0, |m: f64, b| m.max(2.0 * b.half[0]));
        let pieces = path.length().min(2.0 * longest) as usize;
        (0..=pieces)
            .rev()
            .map(|i| (i + 1) as f64 * SAMPLE)
            .find(|back| {
                let from = path.length() + run.gap - back;
                let piece = path.piece(from, from + SAMPLE, 0.5 * run.longest[1]);
                others.iter().any(|body| !body.apart(&piece))
            })
            .unwrap_or(0.0)
    }

    fn swept(&self, lane: usize, run: Runs, list: &[usize], sweeps: &[[Sweep; 2]]) -> f64 {
        let path = &self.lanes[lane].path;
        let others = self.others(list, sweeps, &|c| c.to != lane);
        let longest = others.iter().fold(0.0, |m: f64, b| m.max(2.0 * b.half[0]));
        let reach = self.lanes[lane].swept + 2.0 * longest;
        let pieces = path.length().min(reach) as usize;
        (0..=pieces)
            .rev()
            .map(|i| (i + 1) as f64 * SAMPLE)
            .find(|to| {
                let piece = path.piece(to - SAMPLE, *to, 0.5 * run.longest[1]);
                others.iter().any(|body| !body.apart(&piece))
            })
            .unwrap_or(0.0)
    }

    fn shorten(&mut self, edge: usize, back: f64) {
        let lanes = self.edges[edge].lanes.clone();
        let (at, share) = (lanes.clone())
            .map(|l| self.lanes[l].path.share(self.lanes[l].path.length() - back))
            .min_by(|a, b| a.0.cmp(&b.0).then(a.1.total_cmp(&b.1)))
            .unwrap_or_default();
        for l in lanes.filter(|_| back > 0.0) {
            let path = self.lanes[l].path.clone();
            let keeps = path.across((at, share)).max(SHORTEST);
            let rest = path.cut(keeps, path.length());
            self.lanes[l].path = path.cut(0.0, keeps);
            for c in self.lanes[l].out.clone() {
                self.connectors[c].path = rest.then(&self.connectors[c].path);
            }
        }
    }

    fn bar(&self, a: usize, mine: &[Sweep; 2], b: usize, theirs: &[Sweep; 2]) -> Option<Bar> {
        let (on, other) = (&self.connectors[a], &self.connectors[b]);
        let ends = if on.to == other.to {
            other.path.length()
        } else {
            f64::INFINITY
        };
        let clear = |theirs: &Sweep| {
            let last = theirs.iter().rposition(|(tail, body)| {
                *tail < ends && (mine.iter().flatten()).any(|(_, held)| !held.apart(body))
            })?;
            Some((theirs.get(last + 1)).map_or(theirs[last].0 + SAMPLE, |(tail, _)| *tail))
        };
        let clear = theirs.iter().filter_map(clear).reduce(f64::max)?;
        Some(Bar {
            other: b,
            parts: on.from == other.from,
            clear: clear.min(ends),
        })
    }
}
