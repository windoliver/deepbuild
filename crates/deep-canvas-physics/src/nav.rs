use std::collections::VecDeque;

use deep_canvas::ops;
use serde_json::{json, Value};

use crate::backend::{product, rotate};
use crate::doc::{Pose, Rot, Shape, World};

pub const KINDS: [&str; 4] = ["walk", "jump", "drop", "wall"];
const WALL: usize = 3;
const FOLLOWED: [&str; 3] = ["walk", "jump", "drop"];
const FACE_SLACK: f64 = 1e-9;

type V3 = [f64; 3];

pub struct Node {
    pub floor: f64,
    pub polygon: Vec<V3>,
}

pub struct Link {
    pub a: usize,
    pub b: usize,
    pub kind: usize,
}

pub struct Graph {
    pub radius: f64,
    pub climb: f64,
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
    if version != 1 && version != 2 {
        return Err(format!(
            "the graph is nav.graph@{version}, and nav.reach reads nav.graph@1 and nav.graph@2"
        ));
    }
    if b.u32()? != 1 {
        return Err("the graph is in the grid form, which nav.reach reads once the navigate job bakes one (#183); this build reads the mesh form".to_string());
    }
    let radius = b.f32()?;
    b.at = 20;
    let climb = b.f32()?;
    if radius < 0.0 || climb < 0.0 {
        return Err(format!(
            "the graph's capsule radius {radius} or its climb {climb} is negative"
        ));
    }
    b.at = 64;
    let (node_count, link_count) = (b.u32()?, b.u32()?);
    if version == 2 {
        let tags = b.u32()?;
        b.at = b.at.saturating_add(tags.saturating_mul(32));
    }
    let mut nodes = Vec::new();
    for _ in 0..node_count {
        let floor = b.f32()?;
        let mut polygon = Vec::new();
        for _ in 0..b.u32()? {
            polygon.push([b.f32()?, b.f32()?, b.f32()?]);
        }
        if polygon.is_empty() {
            return Err(format!("node {} of the graph has no vertex", nodes.len()));
        }
        b.at = b.at.saturating_add(if version == 2 { 4 } else { 0 });
        nodes.push(Node { floor, polygon });
    }
    let mut links = Vec::new();
    for i in 0..link_count {
        let (from, to) = (b.u32()?, b.u32()?);
        b.at = b.at.saturating_add(8);
        let kind = if version == 2 {
            usize::from(b.take::<8>()?[0])
        } else {
            0
        };
        if from >= nodes.len() || to >= nodes.len() || kind >= KINDS.len() {
            return Err(format!(
                "link {i} of the graph names a node past its {} or a kind past wall",
                nodes.len()
            ));
        }
        links.push(Link {
            a: from,
            b: to,
            kind,
        });
    }
    Ok(Graph {
        radius,
        climb,
        nodes,
        links,
    })
}

fn point(v: &Value) -> Result<V3, String> {
    let read = v
        .as_array()
        .filter(|a| a.len() == 3)
        .and_then(|a| Some([a[0].as_f64()?, a[1].as_f64()?, a[2].as_f64()?]));
    read.ok_or_else(|| format!("{v} is no point [x, y, z] in metres"))
}

fn floor_point(node: &Node) -> V3 {
    let n = node.polygon.len() as f64;
    [0, 1, 2].map(|i| node.polygon.iter().map(|v| v[i]).sum::<f64>() / n)
}

fn gap_across(polygon: &[V3], p: V3) -> f64 {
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

fn node_under(g: &Graph, p: V3) -> Option<usize> {
    let near = |n: &Node| (gap_across(&n.polygon, p), (p[1] - n.floor).abs());
    let on = |(across, up): (f64, f64)| across <= g.radius * g.radius && up <= g.climb;
    let mut found: Option<(usize, (f64, f64))> = None;
    for (i, node) in g.nodes.iter().enumerate() {
        let at = near(node);
        if on(at) && found.is_none_or(|(_, best)| at < best) {
            found = Some((i, at));
        }
    }
    found.map(|(i, _)| i)
}

fn turn(rot: &Rot) -> [f64; 4] {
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

fn read_in(pose: &Pose, p: V3) -> V3 {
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
    from: Vec<Option<(usize, usize)>>,
    reached: Vec<bool>,
}

impl Search {
    fn route(&self, goal: usize) -> (Vec<usize>, Vec<usize>) {
        let (mut nodes, mut links, mut at) = (vec![goal], Vec::new(), goal);
        while let Some((before, link)) = self.from[at] {
            nodes.push(before);
            links.push(link);
            at = before;
        }
        nodes.reverse();
        links.reverse();
        (nodes, links)
    }
}

fn outgoing(g: &Graph) -> Vec<Vec<usize>> {
    let mut out = vec![Vec::new(); g.nodes.len()];
    for (i, link) in g.links.iter().enumerate() {
        out[link.a].push(i);
    }
    out
}

fn search(
    g: &Graph,
    out: &[Vec<usize>],
    start: usize,
    followed: &[bool],
    closed: &[bool],
) -> Search {
    let mut s = Search {
        from: vec![None; g.nodes.len()],
        reached: vec![false; g.nodes.len()],
    };
    if closed[start] {
        return s;
    }
    s.reached[start] = true;
    let mut queue = VecDeque::from([start]);
    while let Some(at) = queue.pop_front() {
        for &i in &out[at] {
            let link = &g.links[i];
            if followed[link.kind] && !closed[link.b] && !s.reached[link.b] {
                s.reached[link.b] = true;
                s.from[link.b] = Some((at, i));
                queue.push_back(link.b);
            }
        }
    }
    s
}

fn nearest(g: &Graph, s: &Search, goal: V3) -> Option<usize> {
    let away = |i: usize| {
        let p = floor_point(&g.nodes[i]);
        (0..3)
            .map(|k| (p[k] - goal[k]) * (p[k] - goal[k]))
            .sum::<f64>()
    };
    (0..g.nodes.len())
        .filter(|i| s.reached[*i])
        .min_by(|a, b| away(*a).total_cmp(&away(*b)))
}

struct Pair<'a> {
    start: &'a Value,
    goal: &'a Value,
    ends: (V3, V3),
    joined: bool,
}

pub fn reach(world: &World, g: &Graph, call: &Value) -> Result<Value, String> {
    let list = |key: &str| {
        call.get(key)
            .and_then(Value::as_array)
            .map_or(&[][..], Vec::as_slice)
    };
    let mut followed = [false; 4];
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
        followed[kind] = kind != WALL;
    }
    let open = vec![false; g.nodes.len()];
    let out = outgoing(g);
    let mut pairs: Vec<Pair> = Vec::new();
    for start in list("starts") {
        for goal in list("goals") {
            pairs.push(Pair {
                start,
                goal,
                ends: (point(start)?, point(goal)?),
                joined: false,
            });
        }
    }
    for need in list("needs") {
        let (start, goal) = (&need["start"], &need["goal"]);
        let ends = (point(start)?, point(goal)?);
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
    for pair in &mut pairs {
        let (start, goal) = (pair.start, pair.goal);
        let (Some(from), Some(to)) = (node_under(g, pair.ends.0), node_under(g, pair.ends.1))
        else {
            let what = format!("the pair's start {start} or its goal {goal} lies on no node of the graph, within its capsule's radius across and its climb up");
            failures.push(json!({"start": start, "goal": goal, "what": what}));
            listed.push(json!({"start": start, "goal": goal, "reachable": false, "nearest": null}));
            continue;
        };
        let s = search(g, &out, from, &followed, &open);
        pair.joined = s.reached[to];
        let near = nearest(g, &s, pair.ends.1);
        listed
            .push(json!({"start": start, "goal": goal, "reachable": pair.joined, "nearest": near}));
        if !pair.joined {
            let what = format!("no route joins the start {start} to the goal {goal}; the search reached node {} nearest the goal", near.unwrap_or(from));
            failures.push(json!({"start": start, "goal": goal, "nearest": near, "what": what}));
        }
    }
    let mut inconclusive = Vec::new();
    for need in list("needs") {
        let (start, goal) = (&need["start"], &need["goal"]);
        let ends = (point(start)?, point(goal)?);
        if !pairs.iter().any(|p| p.ends == ends && p.joined) {
            continue;
        }
        let through = need["through"]
            .as_array()
            .ok_or("a need's through is no list of item IDs")?;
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
        let (Some(from), Some(to)) = (node_under(g, ends.0), node_under(g, ends.1)) else {
            continue;
        };
        let s = search(g, &out, from, &followed, &closed);
        if s.reached[to] {
            let (nodes, links) = s.route(to);
            let what = format!("a route joins the start {start} to the goal {goal} with every node inside {} blocked: nodes {nodes:?} by links {links:?}", need["through"]);
            failures.push(json!({"code": "nav.skipped", "start": start, "goal": goal, "through": through, "route": {"nodes": nodes, "links": links}, "what": what}));
        }
    }
    let verdict = if !failures.is_empty() {
        "FAIL"
    } else if !inconclusive.is_empty() {
        "INCONCLUSIVE"
    } else {
        "PASS"
    };
    Ok(
        json!({"ok": true, "kind": "nav.reach", "verdict": verdict, "failures": failures, "inconclusive": inconclusive, "result": {"pairs": listed}}),
    )
}

#[cfg(test)]
#[rustfmt::skip]
#[path = "../../../tests/acceptance/4401/nav.rs"]
mod acceptance_4401;
