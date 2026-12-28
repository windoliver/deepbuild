use deep_canvas_graph::{keep, layered, read_graph, read_layout, Edge, Edit, Incremental, Node};
use serde_json::{json, Value};

fn lattice() -> (Vec<Value>, Vec<Value>) {
    let (ranks, width) = (6, 9);
    let mut nodes = Vec::new();
    let mut edges = Vec::new();
    for r in 0..ranks {
        for j in 0..width {
            nodes.push(json!({"id": format!("v{r}x{j}"), "w": 30 + (j * 7 + r * 3) % 25, "h": 20 + (j + r) % 9}));
            if r > 0 {
                let a = format!("v{}x{}", r - 1, (j * 3 + r) % width);
                edges.push(json!({"id": format!("e{r}x{j}"), "a": a, "b": format!("v{r}x{j}")}));
            }
        }
    }
    (nodes, edges)
}

fn node(id: &str) -> Node {
    Node {
        id: id.into(),
        w: 44.0,
        h: 26.0,
        group: None,
        item: None,
        size: 1.0,
        pinned: false,
        appear: 1.0,
    }
}

fn edge(id: &str, a: &str, b: &str) -> Edge {
    Edge {
        id: id.into(),
        a: a.into(),
        b: b.into(),
        min_len: 1,
        weight: 1.0,
    }
}

#[test]
fn each_edit_lays_out_as_keep_does_on_the_whole_graph_and_a_broken_one_changes_nothing() {
    let layout = read_layout(&json!({"algo": "layered", "seed": 3})).expect("a layout");
    let (mut nodes, mut edges) = lattice();
    let first = read_graph(&json!({"nodes": nodes, "edges": edges})).expect("a graph");
    let mut kept = layered(&first, &layout).expect("laid out");
    let mut held = Incremental::new(first, layout).expect("laid out and routed");
    assert_eq!(held.memory(), kept);
    type Links = &'static [(&'static str, &'static str, &'static str)];
    let steps: [(&str, Links); 5] = [
        ("n1", &[("f1", "v2x4", "n1")]),
        ("n2", &[("f2", "n2", "v3x0"), ("f3", "v1x8", "n2")]),
        ("n3", &[("f4", "v5x2", "n3")]),
        ("n4", &[("f5", "n4", "v0x3")]),
        ("n5", &[]),
    ];
    for (id, links) in steps {
        let added: Vec<Edge> = links.iter().map(|&(e, a, b)| edge(e, a, b)).collect();
        nodes.push(json!({"id": id, "w": 44, "h": 26}));
        edges.extend(
            added
                .iter()
                .map(|e| json!({"id": e.id, "a": e.a, "b": e.b})),
        );
        let whole = read_graph(&json!({"nodes": nodes, "edges": edges})).expect("a graph");
        let answer = keep(&whole, &layout, &kept).expect("read");
        let done = held
            .edit(Edit::AddNode {
                node: node(id),
                edges: added.clone(),
            })
            .expect("read");
        match answer {
            Ok((next, _)) => {
                done.expect("kept as keep keeps it");
                assert_eq!(held.memory(), next, "{id}");
                kept = next;
            }
            Err(relayout) => {
                assert_eq!(
                    done.expect_err("refused as keep refuses it").offered,
                    relayout.offered,
                    "{id}"
                );
                assert_eq!(held.memory(), kept, "{id} moved nothing");
                nodes.pop();
                edges.truncate(edges.len() - added.len());
            }
        }
    }
    assert!(held
        .edit(Edit::AddEdge(edge("g1", "v0x1", "v4x4")))
        .expect("read")
        .is_ok());
    let routes = held.routes();
    assert!(held
        .edit(Edit::AddEdge(edge("g2", "v4x4", "v1x1")))
        .expect("read")
        .is_err());
    assert_eq!(held.memory(), kept);
    assert_eq!(held.routes(), routes);
    assert_eq!(routes.len(), edges.len() + 1);
}
