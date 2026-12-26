use std::collections::BTreeMap;

use deep_canvas::document::elements_in;
use serde_json::{Map, Value};

use crate::view::placed;
use crate::{read_frame, read_graph, refuse, Refused};

const NODE_WIDTH: f64 = 12.0;
const GAP: f64 = 16.0;

struct Frame {
    scale: f64,
    width: f64,
    gap: f64,
    reach: f64,
    down: bool,
}

fn read(params: &Value) -> Result<Frame, Refused> {
    let scale = params.pointer("/flow/scale").and_then(Value::as_f64);
    let Some(scale) = scale.filter(|s| s.is_finite() && *s > 0.0) else {
        return refuse("bad_input", "flow/scale");
    };
    let layout = &params["layout"];
    let fields = [layout.get("laid_by"), layout.get("algo")]
        .into_iter()
        .flatten()
        .find_map(|a| a.as_object()?.values().next()?.as_object())
        .cloned()
        .unwrap_or_default();
    let size = |name: &str, default: f64| match fields.get(name) {
        None => Ok(default),
        Some(v) => match v.as_f64() {
            Some(x) if x.is_finite() && x >= 0.0 => Ok(x),
            _ => refuse("bad_input", format!("layout/algo/{name}")),
        },
    };
    let (_, spacing) = read_frame(layout)?;
    Ok(Frame {
        scale,
        width: size("node_width", NODE_WIDTH)?,
        gap: size("gap", GAP)?,
        reach: spacing[1],
        down: fields.get("direction").and_then(Value::as_str) == Some("down"),
    })
}

fn amount(row: &Value) -> Option<f64> {
    let v = row.get("value")?.as_f64()?;
    Some(if v.is_finite() { v.max(0.0) } else { 0.0 })
}

fn values(rows: Option<&Value>) -> BTreeMap<String, Option<f64>> {
    let rows = elements_in(rows);
    rows.filter_map(|r| Some((r.get("id")?.as_str()?.to_string(), amount(r))))
        .collect()
}

fn num(x: f64) -> String {
    let x = if x == 0.0 { 0.0 } else { x };
    format!("{x}")
}

fn band(frame: &Frame, (u0, a): (f64, f64), (u1, b): (f64, f64), w: f64) -> String {
    let m = (u0 + u1) / 2.0;
    let at = |u: f64, v: f64| match frame.down {
        true => format!("{} {}", num(v), num(u)),
        false => format!("{} {}", num(u), num(v)),
    };
    format!(
        "M{} C{} {} {} L{} C{} {} {} Z",
        at(u0, a),
        at(m, a),
        at(m, b),
        at(u1, b),
        at(u1, b + w),
        at(m, b + w),
        at(m, a + w),
        at(u0, a + w)
    )
}

pub fn path(params: &Value) -> Option<Result<String, Refused>> {
    params.get("flow").filter(|f| f.is_object())?;
    Some(drawn(params))
}

fn drawn(params: &Value) -> Result<String, Refused> {
    let frame = read(params)?;
    let graph = read_graph(&params["graph"])?;
    let memory = placed(&graph, params, (false, false))?.memory;
    let own = values(params.pointer("/graph/nodes"));
    let flows = values(params.pointer("/graph/edges"));
    let flow = |id: &str| flows.get(id).copied().flatten().unwrap_or(0.0);
    let (mut inflow, mut outflow) = (BTreeMap::<&str, f64>::new(), BTreeMap::<&str, f64>::new());
    for e in &graph.edges {
        *outflow.entry(&e.a).or_default() += flow(&e.id);
        *inflow.entry(&e.b).or_default() += flow(&e.id);
    }
    let place = |id: &str| {
        memory.get(id).map_or((0.0, 0.0), |p| match frame.down {
            true => (p.y, p.x),
            false => (p.x, p.y),
        })
    };
    let mut ranks: Vec<f64> = graph.nodes.iter().map(|n| place(&n.id).0).collect();
    ranks.sort_by(f64::total_cmp);
    ranks.dedup();
    let mut columns: Vec<Vec<&str>> = vec![Vec::new(); ranks.len()];
    for n in &graph.nodes {
        let r = ranks.partition_point(|u| *u < place(&n.id).0);
        columns[r].push(&n.id);
    }
    let mut boxes: BTreeMap<&str, [f64; 4]> = BTreeMap::new();
    for (r, column) in columns.iter_mut().enumerate() {
        column.sort_by(|p, q| place(p).1.total_cmp(&place(q).1).then(p.cmp(q)));
        let u = r as f64 * (frame.width + frame.reach);
        let mut v = 0.0;
        for id in column.iter() {
            let into = own.get(*id).copied().flatten().unwrap_or(0.0)
                + inflow.get(id).copied().unwrap_or(0.0);
            let h = into.max(outflow.get(id).copied().unwrap_or(0.0)) * frame.scale;
            boxes.insert(*id, [u, v, frame.width, h]);
            v += h + frame.gap;
        }
    }
    let mut d = String::new();
    for [u, v, w, h] in graph.nodes.iter().filter_map(|n| boxes.get(n.id.as_str())) {
        let [x, y, w, h] = match frame.down {
            true => [*v, *u, *h, *w],
            false => [*u, *v, *w, *h],
        };
        d.push_str(&format!(
            "M{} {} L{} {} L{} {} L{} {} Z ",
            num(x),
            num(y),
            num(x + w),
            num(y),
            num(x + w),
            num(y + h),
            num(x),
            num(y + h)
        ));
    }
    let order = |id: &str| boxes.get(id).map_or(0.0, |b| b[1]);
    let mut leaving: BTreeMap<&str, Vec<&crate::Edge>> = BTreeMap::new();
    let mut entering: BTreeMap<&str, Vec<&crate::Edge>> = BTreeMap::new();
    for e in &graph.edges {
        leaving.entry(&e.a).or_default().push(e);
        entering.entry(&e.b).or_default().push(e);
    }
    let by = |list: &mut Vec<&crate::Edge>, end: fn(&crate::Edge) -> &str| {
        list.sort_by(|p, q| {
            order(end(p))
                .total_cmp(&order(end(q)))
                .then(p.id.cmp(&q.id))
        });
    };
    let mut from: Map<String, Value> = Map::new();
    for (node, list) in leaving.iter_mut() {
        by(list, |e| e.b.as_str());
        let mut v = boxes.get(node).map_or(0.0, |b| b[1]);
        for e in list.iter() {
            from.insert(e.id.clone(), Value::from(v));
            v += flow(&e.id) * frame.scale;
        }
    }
    let mut to: Map<String, Value> = Map::new();
    for n in &graph.nodes {
        let Some(b) = boxes.get(n.id.as_str()) else {
            continue;
        };
        let mut v = b[1] + own.get(&n.id).copied().flatten().unwrap_or(0.0) * frame.scale;
        if let Some(list) = entering.get_mut(n.id.as_str()) {
            by(list, |e| e.a.as_str());
            for e in list.iter() {
                to.insert(e.id.clone(), Value::from(v));
                v += flow(&e.id) * frame.scale;
            }
        }
    }
    let at = |m: &Map<String, Value>, id: &str| m.get(id).and_then(Value::as_f64).unwrap_or(0.0);
    for e in &graph.edges {
        let w = flow(&e.id) * frame.scale;
        let (Some(a), Some(b)) = (boxes.get(e.a.as_str()), boxes.get(e.b.as_str())) else {
            continue;
        };
        if w > 0.0 {
            let start = (a[0] + a[2], at(&from, &e.id));
            d.push_str(&band(&frame, start, (b[0], at(&to, &e.id)), w));
            d.push(' ');
        }
    }
    for n in &graph.nodes {
        let w = own.get(&n.id).copied().flatten().unwrap_or(0.0) * frame.scale;
        if let (Some(b), true) = (boxes.get(n.id.as_str()), w > 0.0) {
            d.push_str(&band(&frame, (b[0] - frame.reach, b[1]), (b[0], b[1]), w));
            d.push(' ');
        }
    }
    Ok(match d.trim_end() {
        "" => "M0 0".to_string(),
        d => d.to_string(),
    })
}
