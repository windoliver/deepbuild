use std::collections::{BTreeMap, VecDeque};

use deep_canvas::canon::hex;
use deep_canvas::ops;
use serde_json::{json, Value};

use crate::backend::{product, rotate};
use crate::doc::{Pose, Rot, Shape, World};

mod bake;
mod level;
mod paths;
mod shapes;
pub use bake::Bake;
pub use level::level_source;
pub use paths::{walk, Crossing, Index, Off};
pub use shapes::level_named;

pub const KINDS: [&str; 6] = ["walk", "jump", "drop", "wall", "gap", "ride"];
const WALL: usize = 3;
const GAP: usize = 4;
const RIDE: usize = 5;
const FOLLOWED: [&str; 3] = ["walk", "jump", "drop"];
const FACE_SLACK: f64 = 1e-9;

pub type V3 = [f64; 3];

pub struct Node {
    pub floor: f64,
    pub polygon: Vec<V3>,
}

pub struct Link {
    pub a: usize,
    pub b: usize,
    pub kind: usize,
    pub cost: f64,
    pub presses: u8,
}

pub struct Graph {
    pub version: usize,
    pub form: u32,
    pub radius: f64,
    pub height: f64,
    pub climb: f64,
    pub slope: f64,
    pub cell: f64,
    pub source: [u8; 32],
    pub nodes: Vec<Node>,
    pub links: Vec<Link>,
}

struct Bytes<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl Bytes<'_> {
    fn take<const N: usize>(&mut self) -> Result<[u8; N], String> {
        let at = self.at;
        let end = at.saturating_add(N);
        self.at = end;
        let read = self.bytes.get(at..end).and_then(|b| b.try_into().ok());
        read.ok_or_else(|| format!("the graph's bytes end in the field at offset {at}"))
    }

    fn u32(&mut self) -> Result<usize, String> {
        Ok(u32::from_le_bytes(self.take()?) as usize)
    }

    fn i32(&mut self) -> Result<f64, String> {
        Ok(f64::from(i32::from_le_bytes(self.take()?)))
    }

    fn f32(&mut self) -> Result<f64, String> {
        let at = self.at;
        let read = f64::from(f32::from_le_bytes(self.take()?));
        if !read.is_finite() {
            return Err(format!(
                "the graph's float at offset {at} is {read}, and every float nav.reach reads must be finite"
            ));
        }
        Ok(read)
    }
}

pub fn graph(bytes: &[u8]) -> Result<Graph, String> {
    let mut b = Bytes { bytes, at: 0 };
    if b.take::<4>()? != *b"NAVG" {
        return Err("the graph's bytes don't start with the magic NAVG".to_string());
    }
    let version = b.u32()?;
    if !(1..=4).contains(&version) {
        return Err(format!(
            "the graph is nav.graph@{version}, and nav.reach reads nav.graph@1 to nav.graph@4"
        ));
    }
    let form = u32::try_from(b.u32()?).unwrap_or(u32::MAX);
    if form > 1 {
        return Err(format!(
            "the graph's form is {form}, where 0 is the grid and 1 the mesh"
        ));
    }
    let (radius, height, climb, slope, cell) = (b.f32()?, b.f32()?, b.f32()?, b.f32()?, b.f32()?);
    if radius < 0.0 || climb < 0.0 {
        return Err(format!(
            "the graph's capsule radius {radius} or its climb {climb} is negative"
        ));
    }
    if form == 0 && cell <= 0.0 {
        return Err(format!(
            "the grid graph's cell is {cell}, and a grid's cell must be above 0"
        ));
    }
    let source = b.take::<32>()?;
    let (node_count, link_count) = (b.u32()?, b.u32()?);
    if version > 1 {
        let tags = b.u32()?;
        b.at = b.at.saturating_add(tags.saturating_mul(32));
    }
    let mut nodes = Vec::new();
    for _ in 0..node_count {
        let floor = b.f32()?;
        let mut polygon = Vec::new();
        if form == 0 {
            let (x, z) = (b.i32()? * cell, b.i32()? * cell);
            for (dx, dz) in [(0.0, 0.0), (cell, 0.0), (cell, cell), (0.0, cell)] {
                polygon.push([x + dx, floor, z + dz]);
            }
        }
        for _ in 0..if form == 0 { 0 } else { b.u32()? } {
            polygon.push([b.f32()?, b.f32()?, b.f32()?]);
        }
        if polygon.is_empty() {
            return Err(format!("node {} of the graph has no vertex", nodes.len()));
        }
        b.at = b.at.saturating_add(if version > 1 { 4 } else { 0 });
        nodes.push(Node { floor, polygon });
    }
    let mut links = Vec::new();
    for i in 0..link_count {
        let (from, to) = (b.u32()?, b.u32()?);
        let cost = b.f32()?;
        b.at = b.at.saturating_add(4);
        let typed = if version > 1 { b.take::<8>()? } else { [0; 8] };
        let kind = usize::from(typed[0]);
        let kinds = match version {
            4 => RIDE + 1,
            3 => GAP + 1,
            _ => WALL + 1,
        };
        if from >= nodes.len() || to >= nodes.len() || kind >= kinds {
            return Err(format!(
                "link {i} of the graph names a node past its {} or a kind past {}",
                nodes.len(),
                KINDS[kinds - 1]
            ));
        }
        links.push(Link {
            a: from,
            b: to,
            kind,
            cost,
            presses: typed[2],
        });
    }
    Ok(Graph {
        version,
        form,
        radius,
        height,
        climb,
        slope,
        cell,
        source,
        nodes,
        links,
    })
}

fn gated(kind: usize) -> bool {
    kind == WALL || kind == RIDE
}

pub fn listed() -> Value {
    json!({"name": "nav.reach", "kind": "check", "reads": ["nav.graph@1", "nav.graph@2", "nav.graph@3", "nav.graph@4"], "fields": {
        "graph": "asset ID", "world": "world ID | plate ID", "starts": "[point | item ID]", "goals": "[point | item ID]",
        "paths": "[array path] = []", "overlay": "array path (optional; an i32 a node, nonzero where the node is blocked)",
        "at": "[step] = every step either overlay changes", "walker": "body ID (optional)",
        "kinds": format!("[{}] = [{}]", KINDS.join(" | "), FOLLOWED.join(", ")),
        "link_overlay": "array path (optional; an i32 a link, nonzero where the link is open)",
        "return": "bool = false", "level": "{asset: asset ID (static.shapes@1), logic: logic ID} (optional)",
        "needs": "[{start, goal, through: [item ID]}] = []"}})
}

pub fn graph_source(g: &Graph) -> String {
    hex(&g.source)
}

fn point(world: Option<&World>, v: &Value) -> Result<V3, String> {
    if let Some(id) = v.as_str() {
        return world
            .and_then(|w| w.bodies.get(id))
            .map(|b| b.pose.pos)
            .ok_or_else(|| format!("{id} is no body of the world to place a start or goal at"));
    }
    let read = v
        .as_array()
        .filter(|a| a.len() == 3)
        .and_then(|a| Some([a[0].as_f64()?, a[1].as_f64()?, a[2].as_f64()?]));
    read.ok_or_else(|| format!("{v} is no point [x, y, z] in metres or body ID"))
}

pub fn fits(world: &World, g: &Graph, walker: &Value) -> Result<(), String> {
    let id = walker.as_str().ok_or("walker is no body ID")?;
    let c = world
        .bodies
        .get(id)
        .and_then(|b| b.character.as_ref())
        .ok_or_else(|| format!("the walker {id} is no character body of the world"))?;
    let shown = |v: f64| (v as f32).to_string();
    let height = 2.0 * (c.half_height + c.radius);
    let misfits = [
        (
            g.radius < c.radius + c.offset - 1e-6,
            "capsule radius",
            g.radius,
            "radius plus its offset",
            c.radius + c.offset,
        ),
        (
            g.height < height - 1e-6,
            "capsule height",
            g.height,
            "height",
            height,
        ),
        (
            g.climb > c.step_height + 1e-6,
            "climb",
            g.climb,
            "step.height",
            c.step_height,
        ),
        (
            g.slope > c.slope_limit + 1e-6,
            "slope",
            g.slope,
            "slope_limit",
            c.slope_limit,
        ),
    ];
    match misfits.iter().find(|m| m.0) {
        Some((_, ours, mine, theirs, value)) => Err(format!(
            "the graph's {ours} {} doesn't fit the walker {id}'s {theirs} {}",
            shown(*mine),
            shown(*value)
        )),
        None => Ok(()),
    }
}

pub fn floor_point(node: &Node) -> V3 {
    let n = node.polygon.len() as f64;
    [0, 1, 2].map(|i| node.polygon.iter().map(|v| v[i]).sum::<f64>() / n)
}

pub fn gap_across(polygon: &[V3], p: V3) -> f64 {
    let edges = || (0..polygon.len()).map(|i| (polygon[i], polygon[(i + 1) % polygon.len()]));
    let crossings = edges()
        .filter(|(a, b)| {
            (a[2] > p[2]) != (b[2] > p[2])
                && p[0] < a[0] + (p[2] - a[2]) * (b[0] - a[0]) / (b[2] - a[2])
        })
        .count();
    if crossings % 2 == 1 {
        return 0.0;
    }
    let to_edge = |(a, b): (V3, V3)| {
        let (ex, ez, px, pz) = (b[0] - a[0], b[2] - a[2], p[0] - a[0], p[2] - a[2]);
        let along = if ex == 0.0 && ez == 0.0 {
            0.0
        } else {
            ((px * ex + pz * ez) / (ex * ex + ez * ez)).clamp(0.0, 1.0)
        };
        (px - along * ex) * (px - along * ex) + (pz - along * ez) * (pz - along * ez)
    };
    edges().map(to_edge).fold(f64::INFINITY, f64::min)
}

pub fn node_under(g: &Graph, p: V3) -> Option<usize> {
    node_in(g, &Index::new(g), p)
}

fn node_in(g: &Graph, index: &Index, p: V3) -> Option<usize> {
    let near = |n: &Node| (gap_across(&n.polygon, p), (p[1] - n.floor).abs());
    let on = |(across, up): (f64, f64)| across <= g.radius * g.radius && up <= g.climb;
    let rings = (g.radius / index.bucket).ceil() as i64 + 1;
    let mut found: Option<(usize, (f64, f64))> = None;
    for i in (0..=rings).flat_map(|r| index.ring(p, r)) {
        let at = near(&g.nodes[i]);
        if on(at) && found.is_none_or(|(j, best)| at < best || (at == best && i < j)) {
            found = Some((i, at));
        }
    }
    found.map(|(i, _)| i)
}

pub(crate) fn turn(rot: &Rot) -> [f64; 4] {
    let about = |axis: usize, deg: f64| {
        let (h, mut q) = (ops::rad(deg) / 2.0, [0.0; 4]);
        (q[axis], q[3]) = (ops::sin(h), ops::cos(h));
        q
    };
    let q = match rot {
        Rot::Quat(q) => *q,
        Rot::Deg(d) => product(product(about(0, d[0]), about(1, d[1])), about(2, d[2])),
    };
    let length = ops::sqrt(q.iter().map(|x| x * x).sum());
    if length == 0.0 {
        return [0.0, 0.0, 0.0, 1.0];
    }
    q.map(|x| x / length)
}

pub fn read_in(pose: &Pose, p: V3) -> V3 {
    let [x, y, z, w] = turn(&pose.rot);
    rotate([-x, -y, -z, w], [0, 1, 2].map(|i| p[i] - pose.pos[i]))
}

fn nodes_inside(world: &World, g: &Graph, item: &str) -> Result<Vec<usize>, String> {
    let body = world
        .bodies
        .get(item)
        .ok_or_else(|| format!("through names {item}, which is no body of the world"))?;
    let mut boxes = Vec::new();
    for used in &body.shapes {
        match world.shapes.get(&used.shape) {
            Some(Shape::Box { half }) => boxes.push((&used.offset, *half)),
            _ => {
                return Err(format!(
                    "through names {item}, whose shape {} is no box",
                    used.shape
                ))
            }
        }
    }
    let holds = |node: &Node| {
        let within = read_in(&body.pose, floor_point(node));
        boxes.iter().any(|(offset, half)| {
            let local = read_in(offset, within);
            (0..3).all(|i| local[i].abs() <= half[i] + FACE_SLACK)
        })
    };
    Ok((0..g.nodes.len()).filter(|i| holds(&g.nodes[*i])).collect())
}

struct Search {
    from: Vec<Option<(u32, u32)>>,
    reached: Vec<bool>,
}

impl Search {
    fn route(&self, goal: usize) -> (Vec<usize>, Vec<usize>) {
        let (mut nodes, mut links, mut at) = (vec![goal], Vec::new(), goal);
        while let Some((before, link)) = self.from[at] {
            let before = before as usize;
            nodes.push(before);
            links.push(link as usize);
            at = before;
        }
        nodes.reverse();
        links.reverse();
        (nodes, links)
    }
}

struct Out {
    at: Vec<usize>,
    edges: Vec<(u32, u32, u8)>,
}

fn outgoing(g: &Graph) -> Out {
    let mut at = vec![0; g.nodes.len() + 1];
    for link in &g.links {
        at[link.a + 1] += 1;
    }
    for i in 0..g.nodes.len() {
        at[i + 1] += at[i];
    }
    let mut fill = at.clone();
    let mut edges = vec![(0, 0, 0); g.links.len()];
    for (i, link) in g.links.iter().enumerate() {
        edges[fill[link.a]] = (link.b as u32, i as u32, link.kind as u8);
        fill[link.a] += 1;
    }
    Out { at, edges }
}

fn search(out: &Out, start: usize, followed: &[bool], closed: &[bool], open: &[bool]) -> Search {
    let n = closed.len();
    let mut s = Search {
        from: vec![None; n],
        reached: vec![false; n],
    };
    if closed[start] {
        return s;
    }
    s.reached[start] = true;
    let mut queue = VecDeque::from([start]);
    while let Some(at) = queue.pop_front() {
        for &(b, i, kind) in &out.edges[out.at[at]..out.at[at + 1]] {
            let b = b as usize;
            let kind = kind as usize;
            if followed[kind] && (!gated(kind) || open[i as usize]) && !closed[b] && !s.reached[b] {
                s.reached[b] = true;
                s.from[b] = Some((at as u32, i));
                queue.push_back(b);
            }
        }
    }
    s
}

fn nearest(g: &Graph, index: &Index, s: &Search, goal: V3) -> Option<usize> {
    let away = |i: usize| {
        let p = floor_point(&g.nodes[i]);
        (0..3)
            .map(|k| (p[k] - goal[k]) * (p[k] - goal[k]))
            .sum::<f64>()
    };
    let mut best: Option<(f64, usize)> = None;
    for r in 0..=index.rings(goal) {
        for i in index.ring(goal, r).filter(|i| s.reached[*i]) {
            let d = away(i);
            if best.is_none_or(|(b, j)| d < b || (d == b && i < j)) {
                best = Some((d, i));
            }
        }
        if best.is_some_and(|(b, _)| b < ops::powi(r as f64 * index.bucket, 2)) {
            break;
        }
    }
    best.map(|(_, i)| i)
}

type Gates<'a> = (&'a [bool], &'a [bool], &'a [bool]);

fn returns(
    g: &Graph,
    index: &Index,
    out: &Out,
    pairs: &[Pair],
    (followed, closed, open): Gates,
) -> Vec<Value> {
    let starts: Vec<(V3, usize)> = pairs
        .iter()
        .filter_map(|p| Some((p.ends.0, node_in(g, index, p.ends.0)?)))
        .collect();
    let mut goals: Vec<(&Value, V3)> = Vec::new();
    for p in pairs {
        if !goals.iter().any(|(_, at)| *at == p.ends.1) {
            goals.push((p.goal, p.ends.1));
        }
    }
    let mut failures = Vec::new();
    for (goal, at) in goals {
        let Some(from) = node_in(g, index, at) else {
            continue;
        };
        let s = search(out, from, followed, closed, open);
        if starts.iter().any(|(_, n)| s.reached[*n]) {
            continue;
        }
        let away = |i: usize, p: V3| {
            let f = floor_point(&g.nodes[i]);
            (0..3).map(|k| (f[k] - p[k]) * (f[k] - p[k])).sum::<f64>()
        };
        let near = starts
            .iter()
            .filter_map(|(p, _)| nearest(g, index, &s, *p).map(|i| (away(i, *p), i)))
            .min_by(|x, y| x.0.total_cmp(&y.0).then(x.1.cmp(&y.1)))
            .map_or(from, |(_, i)| i);
        let what = format!("no route leads from the goal {goal} back to a start; the search reached node {near} nearest a start");
        failures.push(json!({"code": "nav.return", "goal": goal, "nearest": near, "what": what}));
    }
    failures
}

struct Pair<'a> {
    start: &'a Value,
    goal: &'a Value,
    ends: (V3, V3),
    joined: bool,
}

pub type Sweep<'a> = &'a dyn Fn(V3, V3) -> Option<(V3, String)>;

pub fn reach(world: &World, g: &Graph, call: &Value) -> Result<Value, String> {
    judge(Some(world), g, call, &|_, _| None)
}

fn flags_at(
    count: (usize, &str),
    bake: Option<&Bake>,
    overlay: Option<&str>,
    step: Option<i64>,
) -> Result<Vec<bool>, String> {
    let (Some(bake), Some(name), Some(step)) = (bake, overlay, step) else {
        return Ok(vec![false; count.0]);
    };
    let values = bake.at(name, step)?;
    if values.len() != count.0 {
        let (n, what) = count;
        return Err(format!(
            "the {what} overlay {name} holds {} values and the graph {n} {what}s: it needs one a {what}",
            values.len()
        ));
    }
    Ok(values
        .iter()
        .map(|v| v.as_f64().is_some_and(|x| x != 0.0))
        .collect())
}

fn points_of(values: &[Value], path: &str) -> Result<Vec<V3>, String> {
    values
        .iter()
        .map(|v| {
            v.as_array()
                .filter(|a| a.len() == 3)
                .and_then(|a| Some([a[0].as_f64()?, a[1].as_f64()?, a[2].as_f64()?]))
                .ok_or_else(|| {
                    format!("the stored path {path} holds {v}, which is no point [x, y, z]")
                })
        })
        .collect()
}

pub fn judge(
    world: Option<&World>,
    g: &Graph,
    call: &Value,
    sweep: Sweep,
) -> Result<Value, String> {
    let list = |key: &str| {
        call.get(key)
            .and_then(Value::as_array)
            .map_or(&[][..], Vec::as_slice)
    };
    let mut followed = [false; KINDS.len()];
    let named: Vec<&str> = match call.get("kinds") {
        None => FOLLOWED.to_vec(),
        Some(kinds) => kinds
            .as_array()
            .map(|a| a.iter().filter_map(Value::as_str).collect())
            .ok_or("kinds is no list of link kinds")?,
    };
    for name in named {
        let kind = KINDS
            .iter()
            .position(|k| *k == name)
            .ok_or_else(|| format!("kinds names {name}, which is none of {}", KINDS.join(", ")))?;
        followed[kind] = true;
    }
    let back = match call.get("return") {
        None => false,
        Some(v) => v.as_bool().ok_or("return is no bool")?,
    };
    if let (Some(world), Some(walker)) = (world, call.get("walker")) {
        fits(world, g, walker)?;
    }
    let named_array = |key: &str| match call.get(key) {
        None => Ok(None),
        Some(v) => v
            .as_str()
            .map(Some)
            .ok_or(format!("{key} names no logic array <item>.<array>")),
    };
    let overlay = named_array("overlay")?;
    let link_overlay = named_array("link_overlay")?;
    let paths = list("paths")
        .iter()
        .map(|p| {
            p.as_str()
                .ok_or_else(|| format!("paths names {p}, which is no logic array <item>.<array>"))
        })
        .collect::<Result<Vec<_>, _>>()?;
    let at = list("at")
        .iter()
        .map(|s| {
            s.as_i64()
                .ok_or_else(|| format!("at names {s}, which is no step"))
        })
        .collect::<Result<Vec<_>, _>>()?;
    let wants = !paths.is_empty() || overlay.is_some() || link_overlay.is_some() || !at.is_empty();
    let bake = match call.get("bake").filter(|b| !b.is_null()) {
        Some(b) => Some(Bake::read(b)?),
        None if wants => {
            let what = "the call names stored paths, an overlay or steps and gives no bake: nav.reach reads them only from the bake";
            return Ok(
                json!({"ok": true, "kind": "nav.reach", "verdict": "BLOCKED", "failures": [], "inconclusive": [], "result": {"pairs": [], "crossings": []}, "what": what}),
            );
        }
        None => None,
    };
    if let (Some(bake), Some(past)) = (&bake, at.iter().max()) {
        if bake.last().is_none_or(|last| *past > last) {
            return Err(format!(
                "at names step {past}, past the bake's last step {:?}",
                bake.last()
            ));
        }
    }
    let mut steps: Vec<Option<i64>> = if !at.is_empty() {
        at.iter().copied().map(Some).collect()
    } else if let (Some(bake), true) = (&bake, overlay.is_some() || link_overlay.is_some()) {
        [overlay, link_overlay]
            .into_iter()
            .flatten()
            .flat_map(|name| bake.changes(name))
            .map(Some)
            .collect()
    } else {
        vec![None]
    };
    steps.sort();
    steps.dedup();
    let out = outgoing(g);
    let index = Index::new(g);
    let mut pairs: Vec<Pair> = Vec::new();
    for start in list("starts") {
        for goal in list("goals") {
            pairs.push(Pair {
                start,
                goal,
                ends: (point(world, start)?, point(world, goal)?),
                joined: false,
            });
        }
    }
    for need in list("needs") {
        let (start, goal) = (&need["start"], &need["goal"]);
        let ends = (point(world, start)?, point(world, goal)?);
        if !pairs.iter().any(|p| p.ends == ends) {
            pairs.push(Pair {
                start,
                goal,
                ends,
                joined: false,
            });
        }
    }
    if pairs.is_empty() {
        return Err(
            "nav.reach has no pair to judge: the call gives no start and goal, and no need"
                .to_string(),
        );
    }
    let (mut failures, mut listed) = (Vec::new(), Vec::new());
    let nodes = (g.nodes.len(), "node");
    let links = (g.links.len(), "link");
    for step in &steps {
        let closed = flags_at(nodes, bake.as_ref(), overlay, *step)?;
        let open = flags_at(links, bake.as_ref(), link_overlay, *step)?;
        let stamp = |mut v: Value| {
            if let Some(step) = step {
                v["step"] = json!(step);
            }
            v
        };
        let mut searched: BTreeMap<usize, Search> = BTreeMap::new();
        for pair in &mut pairs {
            let (start, goal) = (pair.start, pair.goal);
            let (Some(from), Some(to)) = (
                node_in(g, &index, pair.ends.0),
                node_in(g, &index, pair.ends.1),
            ) else {
                let what = format!("the pair's start {start} or its goal {goal} lies on no node of the graph, within its capsule's radius across and its climb up");
                failures.push(stamp(json!({"start": start, "goal": goal, "what": what})));
                listed.push(stamp(
                    json!({"start": start, "goal": goal, "reachable": false, "nearest": null}),
                ));
                continue;
            };
            let s = searched
                .entry(from)
                .or_insert_with(|| search(&out, from, &followed, &closed, &open));
            let joined = s.reached[to];
            pair.joined |= joined;
            let near = nearest(g, &index, s, pair.ends.1);
            listed.push(stamp(
                json!({"start": start, "goal": goal, "reachable": joined, "nearest": near}),
            ));
            if !joined {
                let what = match step {
                    Some(k) => format!("at step {k} no route joins the start {start} to the goal {goal}; the search reached node {} nearest the goal", near.unwrap_or(from)),
                    None => format!("no route joins the start {start} to the goal {goal}; the search reached node {} nearest the goal", near.unwrap_or(from)),
                };
                failures.push(stamp(
                    json!({"start": start, "goal": goal, "nearest": near, "what": what}),
                ));
            }
        }
        if back {
            failures.extend(
                returns(g, &index, &out, &pairs, (&followed, &closed, &open))
                    .into_iter()
                    .map(stamp),
            );
        }
    }
    let open = vec![false; g.nodes.len()];
    let mut inconclusive = Vec::new();
    for need in list("needs") {
        let (start, goal) = (&need["start"], &need["goal"]);
        let ends = (point(world, start)?, point(world, goal)?);
        if !pairs.iter().any(|p| p.ends == ends && p.joined) {
            continue;
        }
        let through = need["through"]
            .as_array()
            .ok_or("a need's through is no list of item IDs")?;
        let world =
            world.ok_or("a need's through names items of a world, and the call gives a plate")?;
        let mut closed = open.clone();
        let mut empty = false;
        for item in through {
            let inside = nodes_inside(
                world,
                g,
                item.as_str()
                    .ok_or_else(|| format!("a need's through names {item}, which is no item ID"))?,
            )?;
            empty |= inside.is_empty();
            for node in inside {
                closed[node] = true;
            }
        }
        if empty {
            inconclusive.push(json!({"start": start, "goal": goal, "through": through,
                "what": format!("the graph has no node inside an entry of through {}, so the need of the start {start} and the goal {goal} isn't judged", need["through"])}));
            continue;
        }
        let (Some(from), Some(to)) = (node_in(g, &index, ends.0), node_in(g, &index, ends.1))
        else {
            continue;
        };
        let s = search(&out, from, &followed, &closed, &vec![false; g.links.len()]);
        if s.reached[to] {
            let (nodes, links) = s.route(to);
            let what = format!("a route joins the start {start} to the goal {goal} with every node inside {} blocked: nodes {nodes:?} by links {links:?}", need["through"]);
            failures.push(json!({"code": "nav.skipped", "start": start, "goal": goal, "through": through, "route": {"nodes": nodes, "links": links}, "what": what}));
        }
    }
    let mut crossings = Vec::new();
    if let Some(bake) = &bake {
        for path in &paths {
            let mut when: Vec<i64> = if at.is_empty() {
                let mut all = bake.changes(path);
                let first = all.first().copied();
                for name in [overlay, link_overlay].into_iter().flatten() {
                    all.extend(
                        bake.changes(name)
                            .into_iter()
                            .filter(|k| first.is_some_and(|f| *k >= f)),
                    );
                }
                all
            } else {
                at.clone()
            };
            when.sort_unstable();
            when.dedup();
            for step in when {
                let points = points_of(bake.at(path, step)?, path)?;
                let closed = flags_at(nodes, Some(bake), overlay, Some(step))?;
                let open = flags_at(links, Some(bake), link_overlay, Some(step))?;
                let hop = |a: usize, b: usize| {
                    out.edges[out.at[a]..out.at[a + 1]]
                        .iter()
                        .any(|&(to, i, kind)| {
                            let kind = kind as usize;
                            to as usize == b
                                && kind != 0
                                && followed[kind]
                                && (!gated(kind) || open[i as usize])
                        })
                };
                let Some(c) = walk(g, &index, &points, &closed, sweep, &hop) else {
                    continue;
                };
                let (point, hit) = match c.off {
                    Off::Point(p) => (p, Value::Null),
                    Off::Hit(p, body) => (p, json!(body)),
                };
                let what = match &hit {
                    Value::Null => format!("the stored path {path} at step {step} leaves the graph on segment {} at {point:?}", c.segment),
                    _ => format!("the stored path {path} at step {step} sweeps the capsule into {hit} on segment {} at {point:?}", c.segment),
                };
                crossings.push(json!({"array": path, "step": step, "segment": c.segment, "point": point, "hit": hit}));
                failures.push(json!({"code": "nav.crossing", "array": path, "step": step, "segment": c.segment, "point": point, "hit": hit, "what": what}));
            }
        }
    }
    let verdict = if !failures.is_empty() {
        "FAIL"
    } else if !inconclusive.is_empty() {
        "INCONCLUSIVE"
    } else {
        "PASS"
    };
    let result = match bake {
        Some(_) => json!({"pairs": listed, "crossings": crossings}),
        None => json!({"pairs": listed}),
    };
    Ok(
        json!({"ok": true, "kind": "nav.reach", "verdict": verdict, "failures": failures, "inconclusive": inconclusive, "result": result}),
    )
}
