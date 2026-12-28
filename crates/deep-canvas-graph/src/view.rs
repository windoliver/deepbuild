//! A `graph@1` item as a view draws it (issue #399): its nodes' boxes laid out, kept by its
//! memory or pinned to it, its groups' boxes and titles, and its edges' routes, in document u from
//! the item's origin. What draws each node (a box of its own, or the item it names) is the
//! renderer's; this module only places.

use std::collections::BTreeMap;

use serde_json::Value;

use crate::route::{self, Ask, Obstacle, Point, Side, Style};
use crate::{
    grouped, lay_tiled, read_graph, read_layout, read_memory, refuse, Algo, Graph, GroupBox,
    Memory, Place, Refused, Tiling,
};

/// How edges are routed: around obstacles, or #399 AC7's planted straight router.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Router {
    #[default]
    Orthogonal,
    Straight,
    Spline,
}

pub fn router(params: &Value) -> Router {
    let asked = match params.pointer("/route/mode").and_then(Value::as_str) {
        Some("straight") => Router::Straight,
        Some("spline") => Router::Spline,
        _ => Router::Orthogonal,
    };
    match (params.pointer("/layout/mix").is_some(), asked) {
        (true, Router::Orthogonal) => Router::Straight,
        (_, asked) => asked,
    }
}

/// A graph item's laid-out view.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Drawn {
    pub nodes: BTreeMap<String, [f64; 4]>,
    pub groups: BTreeMap<String, GroupBox>,
    pub routes: BTreeMap<String, Vec<Point>>,
    pub faded: BTreeMap<String, f64>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Placed {
    pub memory: Memory,
    pub groups: BTreeMap<String, GroupBox>,
    pub boxes: BTreeMap<String, [f64; 4]>,
    pub tree: bool,
}

fn summed(tiles: usize, weight: &(dyn Fn(usize) -> f64 + Sync)) -> (Vec<f64>, f64) {
    let weights: Vec<f64> = (0..tiles).map(weight).collect();
    let total = weights.iter().sum();
    (weights, total)
}

fn laid(
    graph: &Graph,
    layout: &Value,
    outer: Option<&Value>,
    (boxed, strict): (bool, bool),
    tiling: Tiling<'_>,
) -> Result<Placed, Refused> {
    let read = read_layout(layout)?;
    let memory = match layout.get("memory").or(outer) {
        None | Some(Value::Null) => None,
        Some(m) => Some(read_memory(m)?),
    };
    let tree = read.algo == Algo::Tree;
    let (memory, groups, boxes) = match (memory, read.algo) {
        (Some(m), Algo::Pinned) => (m, BTreeMap::new(), BTreeMap::new()),
        (None, Algo::Pinned) => return refuse("bad_input", "memory"),
        (None, Algo::Layered) if boxed => {
            let (places, groups) = grouped(graph, &read)?;
            (places, groups, BTreeMap::new())
        }
        (memory, _) => match lay_tiled(graph, &read, memory.as_ref(), tiling)? {
            Ok(laid) => (laid.memory, BTreeMap::new(), laid.boxes),
            Err(_) if strict => return refuse("layout.relayout_needed", "memory"),
            Err(_) => (memory.unwrap_or_default(), BTreeMap::new(), BTreeMap::new()),
        },
    };
    Ok(Placed {
        memory,
        groups,
        boxes,
        tree,
    })
}

fn mixed(
    graph: &Graph,
    params: &Value,
    (mix, strict): (&Value, bool),
    tiling: Tiling<'_>,
) -> Result<Placed, Refused> {
    let named = |end: &str| {
        let path = format!("layout/mix/{end}");
        let layout = mix
            .get(end)
            .and_then(Value::as_str)
            .and_then(|id| params.get("layouts")?.get(id));
        match layout {
            None => refuse("ref_unresolved", path),
            Some(layout) if layout.get("mix").is_some() => refuse("bad_input", path),
            Some(layout) => laid(graph, layout, None, (false, strict), tiling),
        }
    };
    let (from, to) = (named("from")?, named("to")?);
    let at = match mix.get("at").and_then(Value::as_f64) {
        Some(at) if at.is_finite() => at,
        _ => return refuse("bad_input", "layout/mix/at"),
    };
    let between = |a: f64, b: f64| {
        if at <= 0.0 {
            a
        } else if at >= 1.0 {
            b
        } else {
            a + (b - a) * at
        }
    };
    let memory = from
        .memory
        .iter()
        .filter_map(|(id, a)| {
            let b = to.memory.get(id)?;
            let place = Place {
                x: between(a.x, b.x),
                y: between(a.y, b.y),
                ..*a
            };
            Some((id.clone(), place))
        })
        .collect();
    Ok(Placed {
        memory,
        boxes: from.boxes,
        ..Placed::default()
    })
}

pub fn placed(graph: &Graph, params: &Value, how: (bool, bool)) -> Result<Placed, Refused> {
    placed_tiled(graph, params, how, &summed)
}

pub fn placed_tiled(
    graph: &Graph,
    params: &Value,
    (boxed, strict): (bool, bool),
    tiling: Tiling<'_>,
) -> Result<Placed, Refused> {
    match params.pointer("/layout/mix") {
        Some(mix) => mixed(graph, params, (mix, strict), tiling),
        None => laid(
            graph,
            &params["layout"],
            params.get("memory"),
            (boxed, strict),
            tiling,
        ),
    }
}

/// The graph of a `graph@1` item's params and its nodes' boxes at `origin`: pinned to its memory,
/// kept by it (the old picture when a change can't hold), or laid out afresh by its layout's
/// `algo`, a layered one in groups' boxes when its nodes name groups and `groups` isn't `none`.
/// A tree's edges come back in their children's order across each rank, the order [`routes`]
/// spreads a side's ports in, so no two routes out of one parent cross.
pub fn place(params: &Value, origin: [f64; 2]) -> Result<(Graph, Drawn), Refused> {
    let mut graph = read_graph(&params["graph"])?;
    let boxed = params.get("groups").and_then(Value::as_str) != Some("none")
        && graph.nodes.iter().any(|n| n.group.is_some());
    let Placed {
        memory: places,
        groups,
        boxes,
        tree,
    } = placed(&graph, params, (boxed, false))?;
    if tree {
        graph
            .edges
            .sort_by_key(|e| places.get(&e.b).map(|p| (p.rank, p.order)));
    }
    let mut drawn = Drawn::default();
    for n in graph.nodes.iter().filter(|n| n.appear > 0.0) {
        if let Some(p) = places.get(&n.id) {
            // A treemap's leaf draws at its rectangle's size.
            let [w, h] = boxes.get(&n.id).map_or([n.w, n.h], |b| [b[2], b[3]]);
            drawn
                .nodes
                .insert(n.id.clone(), [origin[0] + p.x, origin[1] + p.y, w, h]);
            if n.appear < 1.0 {
                drawn.faded.insert(n.id.clone(), n.appear);
            }
        }
    }
    let at = |r: [f64; 4]| [origin[0] + r[0], origin[1] + r[1], r[2], r[3]];
    drawn.groups = groups
        .into_iter()
        .map(|(name, g)| {
            (
                name,
                GroupBox {
                    rect: at(g.rect),
                    title: at(g.title),
                },
            )
        })
        .collect();
    Ok((graph, drawn))
}

/// The sides an edge leaves and enters by: down the ranks when the second box lies below the
/// first, up when above, else across.
fn sides(a: [f64; 4], b: [f64; 4]) -> (Side, Side) {
    if b[1] >= a[1] + a[3] {
        (Side::S, Side::N)
    } else if b[1] + b[3] <= a[1] {
        (Side::N, Side::S)
    } else if b[0] >= a[0] + a[2] {
        (Side::E, Side::W)
    } else {
        (Side::W, Side::E)
    }
}

/// Where the line between two boxes' centres leaves a box.
fn border(r: [f64; 4], towards: Point) -> Point {
    let c = (r[0] + r[2] / 2.0, r[1] + r[3] / 2.0);
    let (dx, dy) = (towards.0 - c.0, towards.1 - c.1);
    let sx = if dx == 0.0 {
        f64::INFINITY
    } else {
        (r[2] / 2.0) / dx.abs()
    };
    let sy = if dy == 0.0 {
        f64::INFINITY
    } else {
        (r[3] / 2.0) / dy.abs()
    };
    let s = sx.min(sy).min(1.0);
    (c.0 + dx * s, c.1 + dy * s)
}

/// Every edge's route, in edge-ID order, around the other nodes, the groups' titles and `avoid`
/// (the node labels), keeping `clearance` u from each.
pub fn routes(
    graph: &Graph,
    drawn: &mut Drawn,
    avoid: &[Obstacle],
    clearance: f64,
    router: Router,
) -> Vec<String> {
    let mut obstacles: Vec<Obstacle> = drawn
        .groups
        .iter()
        .map(|(name, g)| Obstacle {
            id: format!("title:{name}"),
            rect: g.title,
        })
        .collect();
    obstacles.extend(avoid.iter().cloned());
    let mut asks = Vec::new();
    for e in &graph.edges {
        let (Some(&a), Some(&b)) = (drawn.nodes.get(&e.a), drawn.nodes.get(&e.b)) else {
            continue;
        };
        let centre = |r: [f64; 4]| (r[0] + r[2] / 2.0, r[1] + r[3] / 2.0);
        let straight = [border(a, centre(b)), border(b, centre(a))];
        if router == Router::Straight {
            drawn.routes.insert(e.id.clone(), straight.to_vec());
            continue;
        }
        if router == Router::Spline {
            let (ca, cb) = (centre(a), centre(b));
            let control = (
                (ca.0 + cb.0) / 2.0 + (cb.1 - ca.1) / 6.0,
                (ca.1 + cb.1) / 2.0 - (cb.0 - ca.0) / 6.0,
            );
            let holds = |r: [f64; 4]| {
                control.0 > r[0]
                    && control.0 < r[0] + r[2]
                    && control.1 > r[1]
                    && control.1 < r[1] + r[3]
            };
            let end = |r: [f64; 4], straight: Point| match holds(r) {
                true => straight,
                false => border(r, control),
            };
            let (from, to) = (end(a, straight[0]), end(b, straight[1]));
            let curve = (0..=16).map(|k| {
                let t = f64::from(k) / 16.0;
                let u = 1.0 - t;
                (
                    u * u * from.0 + 2.0 * u * t * control.0 + t * t * to.0,
                    u * u * from.1 + 2.0 * u * t * control.1 + t * t * to.1,
                )
            });
            drawn.routes.insert(e.id.clone(), curve.collect());
            continue;
        }
        let (a_side, b_side) = sides(a, b);
        asks.push(Ask {
            id: e.id.clone(),
            a,
            b,
            a_side,
            b_side,
            a_at: None,
            b_at: None,
            net: None,
        });
    }
    if asks.is_empty() {
        return Vec::new();
    }
    // Every node is an obstacle; an edge's own two are left by their ports' stubs.
    obstacles.extend(drawn.nodes.iter().map(|(id, &rect)| Obstacle {
        id: id.clone(),
        rect,
    }));
    let style = Style {
        clearance,
        bend: clearance,
    };
    let (found, blocked) = route::route(&asks, &obstacles, style);
    drawn.routes.extend(found);
    blocked
}
