use std::collections::{BTreeMap, BTreeSet};

use crate::route::{self, Ask, Obstacle, Point, Side, Style};
use crate::{
    layered, refuse, settle, Algo, Direction, Edge, Graph, Layout, Memory, Node, Place, Refused,
    Relayout,
};

#[derive(Clone, Debug)]
pub enum Edit {
    AddNode { node: Node, edges: Vec<Edge> },
    AddEdge(Edge),
}

#[derive(Clone, Debug)]
pub struct Incremental {
    graph: Graph,
    layout: Layout,
    index: BTreeMap<String, usize>,
    along: Vec<f64>,
    across: Vec<f64>,
    ins: Vec<Vec<(usize, u32)>>,
    outs: Vec<Vec<(usize, u32)>>,
    incident: Vec<Vec<usize>>,
    edge_index: BTreeMap<String, usize>,
    ends: Vec<(usize, usize)>,
    routes: Vec<Vec<Point>>,
    long: Vec<usize>,
    rank: Vec<u32>,
    cross: Vec<f64>,
    main: Vec<f64>,
    rows: Vec<Vec<usize>>,
    lines: Vec<Option<f64>>,
    tops: Vec<f64>,
    bottoms: Vec<f64>,
    visited: u64,
}

impl Incremental {
    pub fn new(graph: Graph, layout: Layout) -> Result<Incremental, Refused> {
        if layout.algo != Algo::Layered {
            return refuse("layout.algo_unsupported", "algo");
        }
        let memory = layered(&graph, &layout)?;
        let n = graph.nodes.len();
        let mut held = Incremental {
            layout,
            index: BTreeMap::new(),
            along: Vec::with_capacity(n),
            across: Vec::with_capacity(n),
            ins: vec![Vec::new(); n],
            outs: vec![Vec::new(); n],
            incident: vec![Vec::new(); n],
            edge_index: BTreeMap::new(),
            ends: Vec::with_capacity(graph.edges.len()),
            routes: Vec::with_capacity(graph.edges.len()),
            long: Vec::new(),
            rank: Vec::with_capacity(n),
            cross: Vec::with_capacity(n),
            main: Vec::with_capacity(n),
            rows: Vec::new(),
            lines: Vec::new(),
            tops: Vec::new(),
            bottoms: Vec::new(),
            visited: n as u64,
            graph: Graph {
                nodes: Vec::new(),
                edges: Vec::new(),
            },
        };
        let mut orders = Vec::with_capacity(n);
        for (i, node) in graph.nodes.iter().enumerate() {
            let place = memory[&node.id];
            held.index.insert(node.id.clone(), i);
            let (along, across) = held.extent(node);
            held.along.push(along);
            held.across.push(across);
            let (cross, main) = match layout.direction {
                Direction::Down => (place.x, place.y),
                Direction::Right => (place.y, place.x),
            };
            held.cross.push(cross);
            held.main.push(main);
            held.rank.push(place.rank);
            orders.push(place.order);
            held.grow(place.rank);
            let r = place.rank as usize;
            held.rows[r].push(i);
            held.lines[r].get_or_insert(main + along / 2.0);
            held.tops[r] = held.tops[r].min(main);
            held.bottoms[r] = held.bottoms[r].max(main + along);
        }
        for row in &mut held.rows {
            row.sort_by_key(|&i| orders[i]);
        }
        for e in &graph.edges {
            let (a, b) = (held.index[&e.a], held.index[&e.b]);
            held.link(e, a, b);
        }
        held.graph = graph;
        for e in 0..held.ends.len() {
            held.routes[e] = held.route(e);
        }
        Ok(held)
    }

    fn extent(&self, node: &Node) -> (f64, f64) {
        match self.layout.direction {
            Direction::Down => (node.h, node.w),
            Direction::Right => (node.w, node.h),
        }
    }

    fn grow(&mut self, rank: u32) {
        let need = rank as usize + 1;
        if self.rows.len() < need {
            self.rows.resize(need, Vec::new());
            self.lines.resize(need, None);
            self.tops.resize(need, f64::INFINITY);
            self.bottoms.resize(need, f64::NEG_INFINITY);
        }
    }

    fn link(&mut self, e: &Edge, a: usize, b: usize) -> usize {
        let k = self.ends.len();
        self.outs[a].push((b, e.min_len));
        self.ins[b].push((a, e.min_len));
        self.incident[a].push(k);
        self.incident[b].push(k);
        self.edge_index.insert(e.id.clone(), k);
        self.ends.push((a, b));
        self.routes.push(Vec::new());
        if self.rank[b] > self.rank[a] + 1 {
            self.long.push(k);
        }
        k
    }

    fn taken(&self, id: &str) -> bool {
        self.index.contains_key(id) || self.edge_index.contains_key(id)
    }

    pub fn visited(&self) -> u64 {
        self.visited
    }

    pub fn memory(&self) -> Memory {
        let mut out = Memory::new();
        for row in &self.rows {
            for (order, &i) in row.iter().enumerate() {
                let (x, y) = self.xy(self.cross[i], self.main[i]);
                out.insert(
                    self.graph.nodes[i].id.clone(),
                    Place {
                        rank: self.rank[i],
                        order: order as u32,
                        x,
                        y,
                    },
                );
            }
        }
        out
    }

    pub fn routes(&self) -> BTreeMap<String, Vec<Point>> {
        self.graph
            .edges
            .iter()
            .zip(&self.routes)
            .map(|(e, r)| (e.id.clone(), r.clone()))
            .collect()
    }

    fn xy(&self, cross: f64, main: f64) -> Point {
        match self.layout.direction {
            Direction::Down => (cross, main),
            Direction::Right => (main, cross),
        }
    }

    fn rect(&self, i: usize) -> [f64; 4] {
        let (x, y) = self.xy(self.cross[i], self.main[i]);
        let (w, h) = self.xy(self.across[i], self.along[i]);
        [x, y, w, h]
    }

    pub fn edit(&mut self, edit: Edit) -> Result<Result<(), Relayout>, Refused> {
        let broken = match &edit {
            Edit::AddEdge(e) => self.add_edge(e)?,
            Edit::AddNode { node, edges } => self.add_node(node, edges)?,
        };
        let Some(names) = broken else {
            return Ok(Ok(()));
        };
        let mut whole = self.graph.clone();
        match edit {
            Edit::AddEdge(e) => whole.edges.push(e),
            Edit::AddNode { node, edges } => {
                whole.nodes.push(node);
                whole.edges.extend(edges);
            }
        }
        whole.nodes.sort_by(|p, q| p.id.cmp(&q.id));
        whole.edges.sort_by(|p, q| p.id.cmp(&q.id));
        Ok(Err(Relayout {
            nodes: vec![names],
            offered: layered(&whole, &self.layout)?,
        }))
    }

    fn add_edge(&mut self, edge: &Edge) -> Result<Option<String>, Refused> {
        let (Some(&a), Some(&b)) = (self.index.get(&edge.a), self.index.get(&edge.b)) else {
            return refuse("graph.bad_edge", edge.id.clone());
        };
        if self.taken(&edge.id) {
            return refuse("graph.duplicate_id", edge.id.clone());
        }
        if a == b {
            return refuse("graph.bad_edge", edge.id.clone());
        }
        if self.rank[b] < self.rank[a].saturating_add(edge.min_len) {
            return Ok(Some(edge.b.clone()));
        }
        let k = self.link(edge, a, b);
        self.graph.edges.push(edge.clone());
        self.routes[k] = self.route(k);
        Ok(None)
    }

    fn add_node(&mut self, node: &Node, edges: &[Edge]) -> Result<Option<String>, Refused> {
        if self.taken(&node.id) {
            return refuse("graph.duplicate_id", node.id.clone());
        }
        let mut sorted: Vec<&Edge> = edges.iter().collect();
        sorted.sort_by(|p, q| p.id.cmp(&q.id));
        let mut ins = Vec::new();
        let mut outs = Vec::new();
        for (k, e) in sorted.iter().enumerate() {
            if self.taken(&e.id) || e.id == node.id || k > 0 && sorted[k - 1].id == e.id {
                return refuse("graph.duplicate_id", e.id.clone());
            }
            let (fresh_a, fresh_b) = (e.a == node.id, e.b == node.id);
            let other = if fresh_a { &e.b } else { &e.a };
            let Some(&j) = self.index.get(other).filter(|_| fresh_a != fresh_b) else {
                return refuse("graph.bad_edge", e.id.clone());
            };
            if fresh_b {
                ins.push((j, e.min_len));
            } else {
                outs.push((j, e.min_len));
            }
        }
        let lower = ins
            .iter()
            .map(|&(a, len)| i64::from(self.rank[a]) + i64::from(len))
            .max();
        let upper = outs
            .iter()
            .map(|&(b, len)| i64::from(self.rank[b]) - i64::from(len))
            .min();
        let r = match (lower, upper) {
            (Some(lo), _) => lo,
            (None, Some(up)) => up,
            (None, None) => 0,
        };
        if r < 0 || upper.is_some_and(|up| r > up) || r > i64::from(u32::MAX) {
            return Ok(Some(node.id.clone()));
        }
        let r = r as u32;
        let ri = r as usize;
        let (along, across) = self.extent(node);
        let near: Vec<f64> = ins
            .iter()
            .chain(&outs)
            .map(|&(j, _)| self.cross[j] + self.across[j] / 2.0)
            .collect();
        let i = self.graph.nodes.len();
        self.graph.nodes.push(node.clone());
        self.index.insert(node.id.clone(), i);
        self.along.push(along);
        self.across.push(across);
        self.ins.push(Vec::new());
        self.outs.push(Vec::new());
        self.incident.push(Vec::new());
        self.rank.push(r);
        self.grow(r);
        let mut added = Vec::with_capacity(sorted.len());
        for e in &sorted {
            let (a, b) = (self.index[&e.a], self.index[&e.b]);
            added.push(self.link(e, a, b));
            self.graph.edges.push((*e).clone());
        }
        let row = &self.rows[ri];
        let centre = |k: usize| self.cross[k] + self.across[k] / 2.0;
        let (slot, desired) = if near.is_empty() {
            let desired = row
                .last()
                .map_or(0.0, |&k| self.cross[k] + self.across[k] + self.layout.node);
            (row.len(), desired)
        } else {
            let bary = near.iter().sum::<f64>() / near.len() as f64;
            let slot = row
                .iter()
                .position(|&k| centre(k) > bary)
                .unwrap_or(row.len());
            (
                slot,
                near.iter().sum::<f64>() / near.len() as f64 - across / 2.0,
            )
        };
        self.cross.push(desired);
        let line = match self.lines[ri] {
            Some(line) => line,
            None => {
                let below = self.bottoms[..ri]
                    .iter()
                    .copied()
                    .filter(|b| b.is_finite())
                    .fold(None, |m: Option<f64>, v| Some(m.map_or(v, |m| m.max(v))));
                let line = below.map_or(along / 2.0, |b| b + self.layout.rank + along / 2.0);
                self.lines[ri] = Some(line);
                line
            }
        };
        self.main.push(line - along / 2.0);
        let band = (self.tops[ri], self.bottoms[ri]);
        self.tops[ri] = self.tops[ri].min(line - along / 2.0);
        self.bottoms[ri] = self.bottoms[ri].max(line + along / 2.0);
        let mut row = std::mem::take(&mut self.rows[ri]);
        row.insert(slot, i);
        let before: Vec<u64> = row.iter().map(|&k| self.cross[k].to_bits()).collect();
        let widths = &self.across;
        settle(&row, &mut self.cross, &|k| widths[k], self.layout.node);
        self.visited += row.len() as u64;
        let mut reroute: BTreeSet<usize> = added.into_iter().collect();
        let banded = band != (self.tops[ri], self.bottoms[ri]);
        for (&k, &was) in row.iter().zip(&before) {
            if banded || self.cross[k].to_bits() != was {
                reroute.extend(&self.incident[k]);
            }
        }
        self.rows[ri] = row;
        for &e in &self.long {
            let (a, b) = self.ends[e];
            if (self.rank[a]..=self.rank[b]).contains(&r) {
                reroute.insert(e);
            }
        }
        for e in reroute {
            self.routes[e] = self.route(e);
        }
        Ok(None)
    }

    fn route(&self, e: usize) -> Vec<Point> {
        let (a, b) = self.ends[e];
        let (ra, rb) = (self.rank[a] as usize, self.rank[b] as usize);
        if rb != ra + 1 {
            return self.detour(e);
        }
        let centre = |k: usize| self.cross[k] + self.across[k] / 2.0;
        let port = |k: usize, towards: f64| {
            let c = centre(k);
            (c + (towards - c) / 4.0).clamp(self.cross[k], self.cross[k] + self.across[k])
        };
        let (pa, pb) = (port(a, centre(b)), port(b, centre(a)));
        let from = self.main[a] + self.along[a];
        let to = self.main[b];
        if pa.to_bits() == pb.to_bits() {
            return vec![self.xy(pa, from), self.xy(pb, to)];
        }
        let channel = (self.bottoms[ra] + self.tops[rb]) / 2.0;
        vec![
            self.xy(pa, from),
            self.xy(pa, channel),
            self.xy(pb, channel),
            self.xy(pb, to),
        ]
    }

    fn detour(&self, e: usize) -> Vec<Point> {
        let (a, b) = self.ends[e];
        let (ra, rb) = (self.rank[a], self.rank[b]);
        let (lo, hi) = (ra.min(rb) as usize, ra.max(rb) as usize);
        let margin = 2.0 * (self.layout.node + self.across[a].max(self.across[b]));
        let left = self.cross[a].min(self.cross[b]) - margin;
        let right = (self.cross[a] + self.across[a]).max(self.cross[b] + self.across[b]) + margin;
        let mut obstacles = Vec::new();
        for row in &self.rows[lo..=hi] {
            let start = row.partition_point(|&k| self.cross[k] + self.across[k] < left);
            for &k in row[start..].iter().take_while(|&&k| self.cross[k] <= right) {
                if k != a && k != b {
                    obstacles.push(Obstacle {
                        id: self.graph.nodes[k].id.clone(),
                        rect: self.rect(k),
                    });
                }
            }
        }
        let down = rb > ra;
        let (a_side, b_side) = match (self.layout.direction, down) {
            (Direction::Down, true) => (Side::S, Side::N),
            (Direction::Down, false) => (Side::N, Side::S),
            (Direction::Right, true) => (Side::E, Side::W),
            (Direction::Right, false) => (Side::W, Side::E),
        };
        let ask = Ask {
            id: self.graph.edges[e].id.clone(),
            a: self.rect(a),
            b: self.rect(b),
            a_side,
            b_side,
            a_at: None,
            b_at: None,
            net: None,
        };
        let style = Style {
            clearance: self.layout.edge / 2.0,
            bend: self.layout.edge / 2.0,
        };
        let (mut found, _) = route::route(&[ask], &obstacles, style);
        found.pop_first().map(|(_, r)| r).unwrap_or_default()
    }
}
