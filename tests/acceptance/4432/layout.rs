use std::collections::{BTreeMap, BTreeSet};
use std::process::Command;
use std::sync::{Mutex, MutexGuard};
use std::time::Instant;

use deep_canvas_graph::route::Point;
use deep_canvas_graph::{layered, read_graph, read_layout, Edit, Graph, Incremental, Layout, Memory};
use serde_json::{json, Value};

const ID: &str = "#4432.52b2a8fd";
const RANKS: usize = 40;
const PER_RANK: usize = 250;
const NODES: usize = RANKS * PER_RANK;
const EDGES: usize = 25_000;
const VISITED_LIMIT: u64 = 500;
const MOVED_PERCENT: usize = 5;
const CHECKED_EDITS: usize = 12;
const WARM_EDITS: usize = 20;
const TIMED_EDITS: usize = 200;
const P95_LIMIT_MS: f64 = 15.0;
const BORDER_TOLERANCE: f64 = 0.5;

static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());

fn one_at_a_time() -> MutexGuard<'static, ()> {
    ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner())
}

fn node_id(r: usize, j: usize) -> String {
    format!("v{r:02}x{j:03}")
}

fn node_json(id: &str, w: f64) -> Value {
    json!({"id": id, "kind": "step", "w": w, "h": 30})
}

fn graph_json() -> Value {
    let mut nodes = Vec::with_capacity(NODES);
    for r in 0..RANKS {
        for j in 0..PER_RANK {
            nodes.push(node_json(&node_id(r, j), 40.0 + 8.0 * ((r + j) % 5) as f64));
        }
    }
    let mut edges = Vec::with_capacity(EDGES);
    let families: [Family; 3] = [
        ("above", |j| Some(j)),
        ("left", |j| j.checked_sub(1)),
        ("right", |j| (j + 1 < PER_RANK).then_some(j + 1)),
    ];
    'all: for (family, from) in families {
        for r in 1..RANKS {
            for j in 0..PER_RANK {
                let Some(f) = from(j) else { continue };
                if edges.len() == EDGES {
                    break 'all;
                }
                edges.push(json!({"id": format!("{family}{r:02}x{j:03}"), "a": node_id(r - 1, f), "b": node_id(r, j), "kind": "flow"}));
            }
        }
    }
    assert_eq!(edges.len(), EDGES, "{ID}: the graph holds {EDGES} edges");
    json!({"nodes": nodes, "edges": edges})
}

fn the_layout() -> Layout {
    read_layout(&json!({"algo": "layered", "direction": "down", "seed": 4432})).expect("a layered layout")
}

struct Planned {
    edit: Edit,
    edge: (String, String, String),
    added: Option<(String, f64, f64)>,
}

impl Planned {
    fn touched(&self) -> [&str; 2] {
        [self.edge.1.as_str(), self.edge.2.as_str()]
    }
}

type Family = (&'static str, fn(usize) -> Option<usize>);

fn planned(k: usize) -> Planned {
    if k.is_multiple_of(2) {
        let source = node_id(1 + (k * 7) % 37, (k * 37 + 11) % PER_RANK);
        let added = format!("added{k:04}");
        let edge = format!("added-edge{k:04}");
        let g = read_graph(&json!({
            "nodes": [node_json(&added, 48.0), node_json(&source, 40.0)],
            "edges": [{"id": edge, "a": source, "b": added, "kind": "flow"}],
        }))
        .expect("a one-node graph reads");
        let node = g.nodes.into_iter().find(|n| n.id == added).expect("the added node");
        Planned {
            edit: Edit::AddNode { node, edges: g.edges },
            edge: (edge, source, added.clone()),
            added: Some((added, 48.0, 30.0)),
        }
    } else {
        let r = (k * 11) % (RANKS - 1);
        let j = (k * 53 + 7) % PER_RANK;
        let (a, b) = (node_id(r, j), node_id(r + 1, (j + 3) % PER_RANK));
        let edge = format!("extra{k:04}");
        let mut g = read_graph(&json!({
            "nodes": [node_json(&a, 40.0), node_json(&b, 40.0)],
            "edges": [{"id": edge, "a": a, "b": b, "kind": "flow"}],
        }))
        .expect("a one-edge graph reads");
        Planned {
            edit: Edit::AddEdge(g.edges.remove(0)),
            edge: (edge, a, b),
            added: None,
        }
    }
}

struct Shape {
    sizes: BTreeMap<String, (f64, f64)>,
    ends: BTreeMap<String, (String, String)>,
    incident: BTreeMap<String, Vec<String>>,
}

impl Shape {
    fn of(graph: &Graph) -> Shape {
        let mut shape = Shape {
            sizes: graph.nodes.iter().map(|n| (n.id.clone(), (n.w, n.h))).collect(),
            ends: BTreeMap::new(),
            incident: BTreeMap::new(),
        };
        for e in &graph.edges {
            shape.add_edge(&e.id, &e.a, &e.b);
        }
        shape
    }

    fn add_edge(&mut self, id: &str, a: &str, b: &str) {
        self.ends.insert(id.to_string(), (a.to_string(), b.to_string()));
        self.incident.entry(a.to_string()).or_default().push(id.to_string());
        self.incident.entry(b.to_string()).or_default().push(id.to_string());
    }

    fn apply(&mut self, plan: &Planned) {
        if let Some((id, w, h)) = &plan.added {
            self.sizes.insert(id.clone(), (*w, *h));
        }
        let (id, a, b) = &plan.edge;
        self.add_edge(id, a, b);
    }

    fn rect(&self, memory: &Memory, id: &str) -> Option<[f64; 4]> {
        let p = memory.get(id)?;
        let (w, h) = self.sizes.get(id)?;
        Some([p.x, p.y, *w, *h])
    }
}

fn same_place(memory: &Memory, before: &Memory, id: &str) -> bool {
    match (memory.get(id), before.get(id)) {
        (Some(p), Some(q)) => p.rank == q.rank && p.x.to_bits() == q.x.to_bits() && p.y.to_bits() == q.y.to_bits(),
        _ => false,
    }
}

fn overlaps(a: [f64; 4], b: [f64; 4]) -> bool {
    a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]
}

fn edit_problem(plan: &Planned, shape: &Shape, before: &Memory, after: &Memory, visited: u64) -> Option<String> {
    let (edge, a, b) = &plan.edge;
    if after.len() != shape.sizes.len() {
        return Some(format!("the memory after {edge} holds {} nodes, the graph {}", after.len(), shape.sizes.len()));
    }
    let (Some(pa), Some(pb)) = (after.get(a), after.get(b)) else {
        return Some(format!("{a} or {b} has no place after {edge}"));
    };
    if pb.rank <= pa.rank {
        return Some(format!("{edge} runs from {a} in rank {} to {b} in rank {}, not down the ranks", pa.rank, pb.rank));
    }
    if let Some((added, _, _)) = &plan.added {
        let Some(mine) = shape.rect(after, added) else {
            return Some(format!("{added} has no box after {edge}"));
        };
        let rank = after[added].rank;
        if let Some((other, _)) = after
            .iter()
            .filter(|(id, p)| p.rank == rank && *id != added)
            .find(|(id, _)| shape.rect(after, id).is_some_and(|r| overlaps(r, mine)))
        {
            return Some(format!("{added} overlaps {other} in rank {rank}"));
        }
    }
    let touched = plan.touched();
    let untouched: Vec<&String> = before.keys().filter(|id| !touched.contains(&id.as_str())).collect();
    let moved: Vec<&&String> = untouched.iter().filter(|id| !same_place(after, before, id)).collect();
    let limit = untouched.len() * MOVED_PERCENT / 100;
    if moved.len() > limit {
        return Some(format!(
            "{edge} moved {} of the {} untouched nodes, more than {MOVED_PERCENT}% ({limit}); the first: {}",
            moved.len(),
            untouched.len(),
            moved[0]
        ));
    }
    if visited > VISITED_LIMIT {
        return Some(format!("{edge} visited {visited} nodes, more than {VISITED_LIMIT}"));
    }
    None
}

fn border_distance(r: [f64; 4], p: Point) -> f64 {
    let (x0, y0, x1, y1) = (r[0], r[1], r[0] + r[2], r[1] + r[3]);
    let dx = (x0 - p.0).max(0.0).max(p.0 - x1);
    let dy = (y0 - p.1).max(0.0).max(p.1 - y1);
    if dx > 0.0 || dy > 0.0 {
        return dx.hypot(dy);
    }
    (p.0 - x0).min(x1 - p.0).min(p.1 - y0).min(y1 - p.1)
}

fn route_problem(
    plan: &Planned,
    shape: &Shape,
    before: &Memory,
    after: &Memory,
    routes: &BTreeMap<String, Vec<Point>>,
) -> Option<String> {
    if routes.len() != shape.ends.len() {
        let missing: Vec<&String> = shape.ends.keys().filter(|e| !routes.contains_key(*e)).take(3).collect();
        return Some(format!("{} routes for {} edges after {}; unrouted: {missing:?}", routes.len(), shape.ends.len(), plan.edge.0));
    }
    let shifted: BTreeSet<&String> = after.keys().filter(|id| !same_place(after, before, id)).collect();
    let mut asked: BTreeSet<&String> = shifted.iter().flat_map(|id| shape.incident.get(*id).into_iter().flatten()).collect();
    asked.insert(&plan.edge.0);
    for edge in asked {
        let (a, b) = &shape.ends[edge];
        let route = &routes[edge];
        let (Some(ra), Some(rb)) = (shape.rect(after, a), shape.rect(after, b)) else {
            return Some(format!("{edge}'s ends {a} and {b} have no boxes"));
        };
        let (Some(&first), Some(&last)) = (route.first(), route.last()) else {
            return Some(format!("{edge} has an empty route"));
        };
        if route.len() < 2 || border_distance(ra, first) > BORDER_TOLERANCE || border_distance(rb, last) > BORDER_TOLERANCE {
            return Some(format!(
                "{edge}'s route {route:?} doesn't run from {a}'s border {ra:?} to {b}'s {rb:?} after {}",
                plan.edge.0
            ));
        }
    }
    None
}

fn bytes_of(memory: &Memory, routes: &BTreeMap<String, Vec<Point>>) -> Vec<u8> {
    let mut out = Vec::new();
    for (id, p) in memory {
        out.extend_from_slice(id.as_bytes());
        out.push(0);
        out.extend_from_slice(&p.rank.to_le_bytes());
        out.extend_from_slice(&p.order.to_le_bytes());
        out.extend_from_slice(&p.x.to_bits().to_le_bytes());
        out.extend_from_slice(&p.y.to_bits().to_le_bytes());
    }
    for (id, points) in routes {
        out.extend_from_slice(id.as_bytes());
        out.push(0);
        out.extend_from_slice(&(points.len() as u64).to_le_bytes());
        for (x, y) in points {
            out.extend_from_slice(&x.to_bits().to_le_bytes());
            out.extend_from_slice(&y.to_bits().to_le_bytes());
        }
    }
    out
}

fn cold(graph: &Graph) -> Incremental {
    Incremental::new(graph.clone(), the_layout()).expect("the 10,000-node graph lays out and routes")
}

fn applied(incremental: &mut Incremental, k: usize) -> Planned {
    let plan = planned(k);
    let edge = plan.edge.0.clone();
    incremental
        .edit(plan.edit.clone())
        .unwrap_or_else(|r| panic!("{ID}: {edge} is refused: {r:?}"))
        .unwrap_or_else(|r| panic!("{ID}: {edge} asks for a relayout of {:?}", r.nodes));
    plan
}

fn p95(mut ms: Vec<f64>) -> f64 {
    ms.sort_by(f64::total_cmp);
    ms[(ms.len() * 95).div_ceil(100) - 1]
}

fn load() -> Option<f64> {
    let text = std::fs::read_to_string("/proc/loadavg").ok().or_else(|| {
        let out = Command::new("sysctl").args(["-n", "vm.loadavg"]).output().ok()?;
        String::from_utf8(out.stdout).ok()
    })?;
    text.split_whitespace().find_map(|w| w.parse::<f64>().ok())
}

#[test]
fn ac2_52b2a8fd_each_local_edit_of_the_10000_node_graph_visits_at_most_500_nodes_moves_at_most_5_percent_of_the_untouched_routes_its_edges_and_is_byte_identical_across_two_builds() {
    let _one = one_at_a_time();
    let graph = read_graph(&graph_json()).expect("the 10,000-node graph reads");
    assert_eq!((graph.nodes.len(), graph.edges.len()), (NODES, EDGES), "{ID}: 10,000 nodes and 25,000 edges");
    let mut shape = Shape::of(&graph);
    let mut first = cold(&graph);
    let mut second = cold(&graph);
    assert_eq!(first.memory().len(), NODES, "{ID}: every node has a place after the cold layout");
    assert_eq!(
        bytes_of(&first.memory(), &first.routes()),
        bytes_of(&second.memory(), &second.routes()),
        "{ID}: two cold builds of the same graph give the same bytes"
    );
    for k in 0..CHECKED_EDITS {
        let before = first.memory();
        let visited_before = first.visited();
        let plan = applied(&mut first, k);
        let visited = first.visited() - visited_before;
        applied(&mut second, k);
        shape.apply(&plan);
        let (after, routes) = (first.memory(), first.routes());
        if let Some(problem) = edit_problem(&plan, &shape, &before, &after, visited) {
            panic!("{ID}: {problem}");
        }
        if let Some(problem) = route_problem(&plan, &shape, &before, &after, &routes) {
            panic!("{ID}: {problem}");
        }
        assert!(
            bytes_of(&after, &routes) == bytes_of(&second.memory(), &second.routes()),
            "{ID}: two builds given the same graph and edits differ after {}",
            plan.edge.0
        );
        eprintln!("{ID}: {} visited {visited} nodes", plan.edge.0);
    }
}

#[test]
fn ac2_52b2a8fd_a_local_edit_of_the_10000_node_graph_updates_layout_and_routing_in_at_most_15_ms_p95() {
    let _one = one_at_a_time();
    let graph = read_graph(&graph_json()).expect("the 10,000-node graph reads");
    let started = Instant::now();
    let mut incremental = cold(&graph);
    let cold_ms = started.elapsed().as_secs_f64() * 1e3;
    for k in 0..WARM_EDITS {
        applied(&mut incremental, k);
    }
    let taken: Vec<f64> = (WARM_EDITS..WARM_EDITS + TIMED_EDITS)
        .map(|k| {
            let plan = planned(k);
            let edge = plan.edge.0.clone();
            let started = Instant::now();
            let done = incremental.edit(plan.edit);
            let ms = started.elapsed().as_secs_f64() * 1e3;
            assert!(matches!(done, Ok(Ok(()))), "{ID}: {edge} is laid out without a relayout");
            ms
        })
        .collect();
    let got = p95(taken);
    let cores = std::thread::available_parallelism().map_or(1, |n| n.get());
    let load = load().unwrap_or(f64::INFINITY);
    let reading = format!(
        "a local edit of the {NODES}-node, {EDGES}-edge graph updated layout and routing in {got:.3} ms p95 over {TIMED_EDITS} edits after {WARM_EDITS} (the cold layout and routing took {cold_ms:.0} ms); one-minute load {load:.2} on {cores} cores"
    );
    eprintln!("{ID}: {reading}");
    if got <= P95_LIMIT_MS {
        return;
    }
    let why = format!("{reading}; it must be at most {P95_LIMIT_MS} ms");
    if load >= cores as f64 / 2.0 {
        panic!("INCONCLUSIVE: {ID}: {why}; this is not a pass");
    }
    panic!("{ID}: {why}");
}

#[test]
fn ac2_52b2a8fd_planted_relayout_touching_all_10000_nodes_fails_the_moved_nodes_check() {
    let mut value = graph_json();
    let graph = read_graph(&value).expect("the 10,000-node graph reads");
    let before = layered(&graph, &the_layout()).expect("the full layout");
    let plan = planned(0);
    let (edge, source, added) = plan.edge.clone();
    value["nodes"].as_array_mut().expect("nodes").push(node_json(&added, 48.0));
    value["edges"].as_array_mut().expect("edges").push(json!({"id": edge, "a": source, "b": added, "kind": "flow"}));
    let edited = read_graph(&value).expect("the edited graph reads");
    let mut shape = Shape::of(&graph);
    shape.apply(&plan);
    let after = layered(&edited, &the_layout()).expect("the planted full relayout");
    let problem = edit_problem(&plan, &shape, &before, &after, edited.nodes.len() as u64);
    eprintln!("{ID}: the planted full relayout: {problem:?}");
    assert!(
        problem.as_deref().is_some_and(|p| p.contains("untouched nodes")),
        "{ID}: a relayout of all 10,000 nodes after {edge} passed the moved-nodes check: {problem:?}"
    );
}
