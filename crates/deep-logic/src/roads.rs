use serde_json::{json, Value};

use crate::piece::{Layout, Ty};

mod fields;
mod judge;
mod network;
mod path;
mod table;
#[cfg(test)]
mod tests;

use fields::Given;
pub use judge::Judge;

#[derive(Debug)]
pub struct Roads {
    traffic: table::Traffic,
    names: Vec<String>,
    stuck_s: f64,
    pub bytes: Vec<u8>,
}

pub(crate) fn of(
    v: &Value,
    piece: &Value,
    step: i64,
    asset: &dyn Fn(&str) -> Option<Vec<u8>>,
    layout: &Layout,
) -> Result<Roads, Vec<Value>> {
    let write = |name: &str| {
        let e = (layout.entries.iter()).find(|e| e.region == "writes" && e.name == name)?;
        Some((e.offset, e.size / Ty::named(&e.ty)?.size(), e.ty.clone()))
    };
    let given = Given {
        piece,
        step,
        asset,
        write: &write,
    };
    build(v, &given)
}

pub(crate) fn parts(form: &Value, piece: &mut Value) {
    let items = piece["items"].as_object().into_iter().flatten();
    if !items
        .clone()
        .any(|(_, i)| i.pointer("/params/roads").is_some())
    {
        return;
    }
    for (id, item) in form["items"].as_object().into_iter().flatten() {
        if item["kind"] == "projection@1" {
            piece["items"][id] = item.clone();
        }
    }
}

fn build(v: &Value, given: &Given) -> Result<Roads, Vec<Value>> {
    let read = fields::read(v, given)?;
    Ok(Roads {
        bytes: read.traffic.bytes(),
        traffic: read.traffic,
        names: read.names,
        stuck_s: read.stuck_s,
    })
}

impl Roads {
    pub fn checked(&self) -> Value {
        let net = &self.traffic.net;
        let line = |edge: usize| &net.streets[net.edges[edge].street].line;
        let on_map = |p: [f64; 2]| p.map(|x| x * self.traffic.unit);
        let lanes: Vec<Value> = (net.lanes.iter())
            .map(|l| {
                let to = net.edges[l.edge].to;
                let points = &l.path.points;
                json!({
                    "line": line(l.edge),
                    "to": if net.boundary(to) { None } else { Some(&self.names[to]) },
                    "start": on_map(points[0]),
                    "end": on_map(points[points.len() - 1]),
                })
            })
            .collect();
        let seconds = |flicks: i64| flicks as f64 / table::FLICKS;
        let signals: Vec<Value> = (self.traffic.signals.iter())
            .map(|s| {
                let phases: Vec<Value> = (s.phases.iter())
                    .map(|p| {
                        let mut movements: Vec<[&String; 2]> = (p.turns.iter())
                            .map(|t| [line(net.turns[*t].from), line(net.turns[*t].to)])
                            .collect();
                        movements.dedup();
                        json!({
                            "movements": movements,
                            "green": seconds(p.green),
                            "amber": seconds(p.amber),
                            "all_red": seconds(p.red),
                        })
                    })
                    .collect();
                let mut out = json!({"junction": self.names[s.node], "phases": phases});
                if s.inferred {
                    out["certainty"] = json!("inferred");
                }
                out
            })
            .collect();
        json!({"lanes": lanes, "signals": signals})
    }
}
