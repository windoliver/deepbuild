use std::collections::BTreeMap;

use serde_json::{json, Value};

use crate::route::{self, Ask, Obstacle, Point, Side, Style};

const HOP: f64 = 4.0;
const DOT: f64 = 3.0;
const CLEARANCE: f64 = 6.0;

type Ports = BTreeMap<String, BTreeMap<String, [f64; 2]>>;

fn ports_of(nodes: &[Value]) -> Ports {
    let mut out = Ports::new();
    for n in nodes {
        let (Some(id), Some(ports)) = (n["id"].as_str(), n["ports"].as_object()) else {
            continue;
        };
        let read = ports.iter().filter_map(|(name, at)| {
            let at = at.as_array()?;
            Some((name.clone(), [at.first()?.as_f64()?, at.get(1)?.as_f64()?]))
        });
        out.insert(id.to_string(), read.collect());
    }
    out
}

fn side_of(rect: [f64; 4], at: [f64; 2]) -> Side {
    let (dx, dy) = (at[0], at[1]);
    if dx.abs() < rect[2] / 2.0 - 1e-9 {
        if dy < 0.0 {
            Side::N
        } else {
            Side::S
        }
    } else if dx < 0.0 {
        Side::W
    } else {
        Side::E
    }
}

fn facing((ax, ay): Point, (bx, by): Point) -> (Side, Side) {
    if (bx - ax).abs() >= (by - ay).abs() {
        if bx >= ax {
            (Side::E, Side::W)
        } else {
            (Side::W, Side::E)
        }
    } else if by >= ay {
        (Side::S, Side::N)
    } else {
        (Side::N, Side::S)
    }
}

struct Wiring {
    graph: crate::Graph,
    view: crate::view::Drawn,
    junctions: Vec<String>,
    order: Vec<String>,
    routes: BTreeMap<String, Vec<Point>>,
}

fn wiring(params: &Value) -> Option<Wiring> {
    let listed = params.pointer("/graph/nodes")?.as_array()?;
    if !listed.iter().any(|n| n.get("ports").is_some()) {
        return None;
    }
    let (graph, view) = crate::view::place(params, [0.0, 0.0]).ok()?;
    let ports = ports_of(listed);
    let junctions: Vec<String> = listed
        .iter()
        .filter(|n| n["kind"] == "junction")
        .filter_map(|n| Some(n["id"].as_str()?.to_string()))
        .collect();
    let rect_of = |node: &str| {
        let rect = *view.nodes.get(node)?;
        Some(match junctions.iter().any(|j| j == node) {
            true => [rect[0] + rect[2] / 2.0, rect[1] + rect[3] / 2.0, 0.0, 0.0],
            false => rect,
        })
    };
    let edges = params.pointer("/graph/edges")?.as_array()?;
    let port = |node: &str, e: &Value, end: &str| -> Option<(Point, Side)> {
        let rect = rect_of(node)?;
        if rect[2] == 0.0 {
            return Some(((rect[0], rect[1]), Side::E));
        }
        let at = *ports.get(node)?.get(e[end].as_str()?)?;
        let centre = (rect[0] + rect[2] / 2.0, rect[1] + rect[3] / 2.0);
        Some(((centre.0 + at[0], centre.1 + at[1]), side_of(rect, at)))
    };
    let mut asks = Vec::new();
    for e in edges {
        let (Some(id), Some(a), Some(b)) = (e["id"].as_str(), e["a"].as_str(), e["b"].as_str())
        else {
            continue;
        };
        let (Some(ra), Some(rb)) = (rect_of(a), rect_of(b)) else {
            continue;
        };
        let (pa, pb) = (port(a, e, "a_port"), port(b, e, "b_port"));
        let centre = |r: [f64; 4]| (r[0] + r[2] / 2.0, r[1] + r[3] / 2.0);
        let (fa, fb) = facing(
            pa.map_or(centre(ra), |p| p.0),
            pb.map_or(centre(rb), |p| p.0),
        );
        let side = |p: Option<(Point, Side)>, r: [f64; 4], f: Side| match p {
            Some((_, s)) if r[2] > 0.0 => s,
            _ => f,
        };
        let net = [a, b]
            .into_iter()
            .find(|n| junctions.iter().any(|j| j == n));
        asks.push(Ask {
            id: id.to_string(),
            a: ra,
            b: rb,
            a_side: side(pa, ra, fa),
            b_side: side(pb, rb, fb),
            a_at: pa.map(|p| p.0),
            b_at: pb.map(|p| p.0),
            net: net.map(str::to_string),
        });
    }
    let clearance = params
        .pointer("/route/clearance")
        .and_then(Value::as_f64)
        .unwrap_or(CLEARANCE);
    let obstacles: Vec<Obstacle> = view
        .nodes
        .keys()
        .filter_map(|id| {
            Some(Obstacle {
                id: id.clone(),
                rect: rect_of(id)?,
            })
        })
        .collect();
    let style = Style {
        clearance,
        bend: clearance,
    };
    let (routes, _) = route::route(&asks, &obstacles, style);
    Some(Wiring {
        graph,
        view,
        junctions,
        order: asks.into_iter().map(|a| a.id).collect(),
        routes,
    })
}

pub fn routes(params: &Value) -> Option<Value> {
    let w = wiring(params)?;
    let points = |id: &String| {
        let route = w.routes.get(id)?;
        Some((
            id.clone(),
            json!(route.iter().map(|p| [p.0, p.1]).collect::<Vec<_>>()),
        ))
    };
    Some(Value::Object(w.order.iter().filter_map(points).collect()))
}

pub fn wired(params: &Value) -> Option<String> {
    let Wiring {
        graph,
        view,
        junctions,
        order,
        routes,
    } = wiring(params)?;
    let hop = params.pointer("/route/crossing").and_then(Value::as_str) == Some("hop");
    let mut d = String::new();
    let mut drawn: Vec<(Point, Point)> = Vec::new();
    for id in &order {
        let Some(points) = routes.get(id) else {
            continue;
        };
        d.push_str(&path(points, if hop { &drawn } else { &[] }));
        drawn.extend(points.windows(2).map(|w| (w[0], w[1])));
    }
    for n in graph.nodes.iter() {
        let Some(&[x, y, w, h]) = view.nodes.get(&n.id) else {
            continue;
        };
        if junctions.contains(&n.id) {
            let (cx, cy) = (x + w / 2.0, y + h / 2.0);
            d.push_str(&format!(
                "M{} {cy} Q{} {} {cx} {} Q{} {} {} {cy} Q{} {} {cx} {} Q{} {} {} {cy} Z ",
                cx - DOT,
                cx - DOT,
                cy - DOT,
                cy - DOT,
                cx + DOT,
                cy - DOT,
                cx + DOT,
                cx + DOT,
                cy + DOT,
                cy + DOT,
                cx - DOT,
                cy + DOT,
                cx - DOT
            ));
        } else if n.item.is_none() {
            d.push_str(&format!(
                "M{x} {y} L{} {y} L{} {} L{x} {} Z ",
                x + w,
                x + w,
                y + h,
                y + h
            ));
        }
    }
    Some(d.trim_end().to_string())
}

fn crossings(p: Point, q: Point, under: &[(Point, Point)]) -> Vec<f64> {
    let horizontal = (p.1 - q.1).abs() < 1e-9;
    let (lo, hi) = if horizontal {
        (p.0.min(q.0), p.0.max(q.0))
    } else {
        (p.1.min(q.1), p.1.max(q.1))
    };
    let mut out: Vec<f64> = under
        .iter()
        .filter_map(|&(u, v)| {
            let (along, across, from, to) = if horizontal {
                ((u.0 - v.0).abs() < 1e-9, u.0, u.1.min(v.1), u.1.max(v.1))
            } else {
                ((u.1 - v.1).abs() < 1e-9, u.1, u.0.min(v.0), u.0.max(v.0))
            };
            let level = if horizontal { p.1 } else { p.0 };
            let inside = across > lo + HOP && across < hi - HOP;
            (along && inside && level > from + 1e-9 && level < to - 1e-9).then_some(across)
        })
        .collect();
    out.sort_by(f64::total_cmp);
    out.dedup_by(|x, y| (*x - *y).abs() < 2.0 * HOP);
    out
}

fn path(points: &[Point], under: &[(Point, Point)]) -> String {
    let Some(first) = points.first() else {
        return String::new();
    };
    let mut d = format!("M{} {} ", first.0, first.1);
    for w in points.windows(2) {
        let (p, q) = (w[0], w[1]);
        let horizontal = (p.1 - q.1).abs() < 1e-9;
        let mut hops = crossings(p, q, under);
        let forward = if horizontal { q.0 >= p.0 } else { q.1 >= p.1 };
        if !forward {
            hops.reverse();
        }
        let s = if forward { 1.0 } else { -1.0 };
        for at in hops {
            if horizontal {
                d.push_str(&format!(
                    "L{} {} Q{at} {} {} {} ",
                    at - s * HOP,
                    p.1,
                    p.1 - 2.0 * HOP,
                    at + s * HOP,
                    p.1
                ));
            } else {
                d.push_str(&format!(
                    "L{} {} Q{} {at} {} {} ",
                    p.0,
                    at - s * HOP,
                    p.0 + 2.0 * HOP,
                    p.0,
                    at + s * HOP
                ));
            }
        }
        d.push_str(&format!("L{} {} ", q.0, q.1));
    }
    d
}
