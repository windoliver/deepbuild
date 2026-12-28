use deep_canvas_graph::labels::{bucket, Anchor, Avoid, BucketCache, Fold, Label, Placement, Spot};
use deep_canvas_graph::{read_graph, read_layout, Edge, Edit, Incremental, Node};
use serde_json::{json, Value};
use std::time::Instant;

const RANKS: usize = 12;
const WIDTH: usize = 24;

fn node(id: &str) -> Node {
    Node { id: id.into(), w: 40.0, h: 22.0, group: None, item: None, size: 1.0, pinned: false, appear: 1.0 }
}
fn edge(id: &str, a: &str, b: &str) -> Edge {
    Edge { id: id.into(), a: a.into(), b: b.into(), min_len: 1, weight: 1.0 }
}

fn snapshot(h: &Incremental) -> Value {
    let nodes: serde_json::Map<String, Value> = h
        .memory()
        .into_iter()
        .map(|(id, p)| (id, json!([p.rank, p.order, p.x, p.y])))
        .collect();
    let routes: serde_json::Map<String, Value> = h
        .routes()
        .into_iter()
        .map(|(id, pts)| (id, json!(pts.iter().map(|(x, y)| [*x, *y]).collect::<Vec<_>>())))
        .collect();
    json!({"nodes": nodes, "routes": routes})
}

fn main() {
    let mut nodes = Vec::new();
    let mut edges = Vec::new();
    for r in 0..RANKS {
        for j in 0..WIDTH {
            nodes.push(json!({"id": format!("v{r:02}x{j:02}"), "w": 40, "h": 22}));
            if r > 0 {
                for k in 0..2 {
                    let a = format!("v{:02}x{:02}", r - 1, (j * 7 + r * 3 + k * 13) % WIDTH);
                    edges.push(json!({"id": format!("e{r:02}x{j:02}k{k}"), "a": a, "b": format!("v{r:02}x{j:02}")}));
                }
            }
        }
    }
    let layout = read_layout(&json!({"algo": "layered", "seed": 7})).unwrap();
    let graph = read_graph(&json!({"nodes": nodes, "edges": edges})).unwrap();
    let t = Instant::now();
    let mut held = Incremental::new(graph, layout).unwrap();
    let cold_ms = t.elapsed().as_secs_f64() * 1e3;
    let mut frames = vec![json!({"kind": "start", "state": snapshot(&held), "cold_ms": cold_ms, "nodes": RANKS * WIDTH, "edges": edges.len()})];
    let plan: Vec<(Edit, String)> = vec![
        (Edit::AddNode { node: node("new1"), edges: vec![edge("f1", "v03x10", "new1")] }, "new1 joins rank 4 under v03x10".into()),
        (Edit::AddEdge(edge("g1", "v05x02", "v06x20")), "edge g1: v05x02 → v06x20".into()),
        (Edit::AddNode { node: node("new2"), edges: vec![edge("f2", "v06x15", "new2"), edge("f3", "new2", "v08x05")] }, "new2 joins rank 7 between v06x15 and v08x05".into()),
        (Edit::AddEdge(edge("g2", "v01x23", "v02x04")), "edge g2: v01x23 → v02x04".into()),
        (Edit::AddNode { node: node("new3"), edges: vec![edge("f4", "v08x18", "new3")] }, "new3 joins rank 9 under v08x18".into()),
        (Edit::AddNode { node: node("new4"), edges: vec![edge("f5", "new4", "v01x20")] }, "new4 joins rank 0 above v01x20".into()),
    ];
    for (edit, what) in plan {
        let before = held.visited();
        let t = Instant::now();
        let done = held.edit(edit).unwrap();
        let ms = t.elapsed().as_secs_f64() * 1e3;
        frames.push(json!({"kind": "edit", "what": what, "kept": done.is_ok(), "ms": ms, "visited": held.visited() - before, "state": snapshot(&held)}));
    }
    let mem = held.memory();
    let labels: Vec<Label> = mem
        .iter()
        .map(|(id, p)| Label {
            id: id.clone(),
            target: [p.x - 20.0, p.y - 11.0, 40.0, 22.0],
            w: 9.0 * id.len() as f64,
            h: 12.0,
            priority: 0,
            needs_you: id.starts_with("new"),
            anchors: vec![Anchor::read("n").unwrap(), Anchor::read("s").unwrap(), Anchor::read("e").unwrap(), Anchor::read("w").unwrap()],
            offset: 2.0,
            padding: 1.0,
            fold: Fold::read("count").unwrap_or(Fold::read("hide").unwrap()),
            zoom: [0.1, 16.0],
        })
        .collect();
    let avoid = Avoid { boxes: mem.values().map(|p| [p.x - 20.0, p.y - 11.0, 40.0, 22.0]).collect(), status: vec![] };
    let (mut x1, mut y1) = (0.0f64, 0.0f64);
    for p in mem.values() {
        x1 = x1.max(p.x + 40.0);
        y1 = y1.max(p.y + 40.0);
    }
    let placement = Placement { cell: 4.0, base: 1.0, frame: [-40.0, -40.0, x1 + 80.0, y1 + 80.0] };
    let mut cache = BucketCache::new(labels.clone(), avoid.clone(), placement);
    let spot = |s: &Spot| match s {
        Spot::At { anchor, x, y } => json!({"at": [x, y], "anchor": anchor.name()}),
        Spot::Folded(f) => json!({"folded": f.name()}),
    };
    let mut pans = Vec::new();
    let zoom = 1.5;
    let (vw, vh) = (640.0 / zoom, 360.0 / zoom);
    for k in 0..90 {
        let wx = -20.0 + (x1 - vw) * (k as f64 / 89.0);
        let wy = (y1 - vh) * 0.5 + 60.0 * ((k as f64) / 14.0).sin();
        let window = [wx, wy, vw, vh];
        let chains0 = cache.chains();
        let t = Instant::now();
        let view = cache.view(zoom, window);
        let ns = t.elapsed().as_nanos();
        let chains = cache.chains() - chains0;
        let mut cold = BucketCache::new(labels.clone(), avoid.clone(), placement);
        let same = cold.view(zoom, window) == view;
        pans.push(json!({
            "window": window, "zoom": zoom, "bucket": bucket(zoom, 1.0), "chains": chains, "ns": ns, "same_as_cold": same,
            "labels": view.iter().map(|(i, s)| json!({"id": labels[*i].id, "target": labels[*i].target, "w": labels[*i].w, "h": labels[*i].h, "spot": spot(s)})).collect::<Vec<_>>(),
        }));
    }
    println!("{}", json!({"frames": frames, "pans": pans}));
}
