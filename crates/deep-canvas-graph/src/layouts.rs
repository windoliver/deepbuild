use deep_canvas::registry::lists::RegistryDef;
use serde_json::{json, Map, Value};

use crate::{
    lay, read_frame, read_graph, read_layout, read_memory, refuse, Direction, Graph, Memory, Place,
    Refused,
};

pub const REGISTRY: &str = "graph.layout@1";
pub const KIT_SEED: i64 = 7;
pub const OWN: [(&str, &str, &str); 5] = [
    (
        "layered",
        "R1",
        "Ranks by longest path, each rank ordered by its neighbours and centred on the widest.",
    ),
    (
        "tree",
        "R2",
        "A rooted tree from the edges: one rank a depth, each parent centred over its children.",
    ),
    (
        "treemap",
        "R2",
        "Nested rectangles by group that tile a box, each leaf's area in proportion to its size.",
    ),
    (
        "grid",
        "R2",
        "The nodes in stable-ID order in rows of the square root of their count, rounded up.",
    ),
    ("pinned", "R1", "Every node at the place its memory holds."),
];

const PINNED_XY: u32 = 3;
const SAME_BYTES: &str =
    "a layout whose second run writes other bytes than its first, as the planted changes_twice does";
const PINNED_KEPT: &str = "a layout that moves a pinned node, as the planted moves_pinned does";
const FINITE: &str =
    "a layout that leaves a node without a finite place, as the planted nan_isolated does";

fn node(id: &str) -> Value {
    json!({"id": id, "w": 40, "h": 24})
}

fn kit_graph() -> Value {
    let mut nodes: Vec<Value> = ["a", "b", "c", "d", "e"].into_iter().map(node).collect();
    nodes[3]["pin"] = json!("xy");
    json!({"nodes": nodes, "edges": [{"id": "ab", "a": "a", "b": "b"}, {"id": "bc", "a": "b", "b": "c"},
                                     {"id": "ca", "a": "c", "b": "a"}, {"id": "cd", "a": "c", "b": "d"}]})
}

pub fn kit_columns() -> Vec<u8> {
    let graph = read_graph(&kit_graph()).expect("the kit's graph");
    columns(
        &graph,
        &json!({"memory": {"d": [0, 3, 180.0, 108.0]}}),
        None,
    )
    .expect("its columns")
}

pub fn judged(runs: [Value; 2]) -> Value {
    json!({"nodes": 5, "pinned": {"row": 3, "at": [200.0, 120.0]}, "runs": runs})
}

fn row_of(graph: &Graph, id: &str) -> Option<usize> {
    graph.nodes.binary_search_by(|n| n.id.as_str().cmp(id)).ok()
}

fn sets(graph: &Graph, layout: &Value) -> Result<Vec<i32>, Refused> {
    let mut sets = vec![-1; graph.nodes.len()];
    let Some((path, lists)) = node_lists(layout) else {
        return Ok(sets);
    };
    for (set, list) in lists.iter().enumerate() {
        for id in list.as_array().into_iter().flatten() {
            match id.as_str().and_then(|id| row_of(graph, id)) {
                Some(row) if sets[row] < 0 => sets[row] = set as i32,
                _ => return refuse("bad_input", path),
            }
        }
    }
    match sets.contains(&-1) {
        true => refuse("bad_input", path),
        false => Ok(sets),
    }
}

fn node_lists(layout: &Value) -> Option<(String, &Vec<Value>)> {
    if layout.get("algo")?.is_string() {
        let lists = layout
            .get("sets")?
            .as_array()
            .filter(|l| l.iter().all(Value::is_array))?;
        return Some(("layout/sets".to_string(), lists));
    }
    let (name, fields) = layout.get("algo")?.as_object()?.iter().next()?;
    fields.as_object()?.iter().find_map(|(field, value)| {
        let lists = value.as_array().filter(|l| l.iter().all(Value::is_array))?;
        Some((format!("layout/algo/{name}/{field}"), lists))
    })
}

pub fn fields(layout: &Value) -> Map<String, Value> {
    let tagged = layout.get("algo").and_then(Value::as_object);
    let given = tagged.and_then(|t| t.values().next()?.as_object());
    let lists = node_lists(layout).map(|(path, _)| path);
    given
        .into_iter()
        .flatten()
        .filter(|(field, _)| {
            !lists
                .as_ref()
                .is_some_and(|p| p.ends_with(&format!("/{field}")))
        })
        .map(|(field, value)| (field.clone(), value.clone()))
        .collect()
}

fn kept(layout: &Value, outer: Option<&Value>) -> Result<Memory, Refused> {
    match layout.get("memory").or(outer) {
        None | Some(Value::Null) => Ok(Memory::new()),
        Some(memory) => read_memory(memory),
    }
}

pub fn columns(graph: &Graph, layout: &Value, outer: Option<&Value>) -> Result<Vec<u8>, Refused> {
    let (direction, spacing) = read_frame(layout)?;
    let memory = kept(layout, outer)?;
    let sets = sets(graph, layout)?;
    let mut out = Vec::with_capacity(40 + 40 * graph.nodes.len() + 16 * graph.edges.len());
    out.extend((graph.nodes.len() as u32).to_le_bytes());
    out.extend((graph.edges.len() as u32).to_le_bytes());
    for gap in spacing {
        out.extend(gap.to_le_bytes());
    }
    out.extend(u32::from(direction == Direction::Right).to_le_bytes());
    out.extend(0u32.to_le_bytes());
    for (node, set) in graph.nodes.iter().zip(sets) {
        let held = memory.get(&node.id).filter(|_| node.pinned);
        let (x, y, pin) = held.map_or((0.0, 0.0, 0), |p| {
            (p.x + node.w / 2.0, p.y + node.h / 2.0, PINNED_XY)
        });
        for value in [node.w, node.h, x, y] {
            out.extend(value.to_le_bytes());
        }
        out.extend(pin.to_le_bytes());
        out.extend(set.to_le_bytes());
    }
    for edge in &graph.edges {
        for end in [&edge.a, &edge.b] {
            out.extend((row_of(graph, end).unwrap_or(0) as u32).to_le_bytes());
        }
        out.extend(edge.weight.to_le_bytes());
        out.extend(edge.min_len.to_le_bytes());
    }
    Ok(out)
}

pub fn places(
    rows: &Value,
    graph: &Graph,
    layout: &Value,
    outer: Option<&Value>,
) -> Result<Memory, String> {
    let column = |name: &str| rows.pointer(&format!("/columns/{name}"))?.as_array();
    let (Some(node), Some(x), Some(y)) = (column("node"), column("x"), column("y")) else {
        return Err(String::new());
    };
    let memory = kept(layout, outer).unwrap_or_default();
    let mut places = Memory::new();
    for (i, row) in node.iter().enumerate() {
        let Some((order, named)) = row
            .as_u64()
            .and_then(|k| Some((k as u32, graph.nodes.get(k as usize)?)))
        else {
            return Err(String::new());
        };
        let centre = (
            x.get(i).and_then(Value::as_f64),
            y.get(i).and_then(Value::as_f64),
        );
        let place = match (centre, memory.get(&named.id).filter(|_| named.pinned)) {
            (_, Some(held)) => *held,
            ((Some(x), Some(y)), None) => Place {
                rank: 0,
                order,
                x: x - named.w / 2.0,
                y: y - named.h / 2.0,
            },
            _ => return Err(named.id.clone()),
        };
        if places.insert(named.id.clone(), place).is_some() {
            return Err(named.id.clone());
        }
    }
    match graph.nodes.iter().find(|n| !places.contains_key(&n.id)) {
        Some(missing) => Err(missing.id.clone()),
        None => Ok(places),
    }
}

fn rows_of(graph: &Graph, memory: &Memory) -> Value {
    let centres: Vec<(f64, f64)> = graph
        .nodes
        .iter()
        .filter_map(|n| {
            memory
                .get(&n.id)
                .map(|p| (p.x + n.w / 2.0, p.y + n.h / 2.0))
        })
        .collect();
    json!({"count": centres.len(),
           "columns": {"node": (0..centres.len()).collect::<Vec<_>>(),
                       "x": centres.iter().map(|c| c.0).collect::<Vec<_>>(),
                       "y": centres.iter().map(|c| c.1).collect::<Vec<_>>()}})
}

pub fn own(name: &str, description: &str) -> Value {
    let nodes: Vec<Value> = ["a", "b", "c", "d", "e"].into_iter().map(node).collect();
    let graph = json!({"nodes": nodes,
                       "edges": [{"id": "ab", "a": "a", "b": "b"}, {"id": "ac", "a": "a", "b": "c"},
                                 {"id": "cd", "a": "c", "b": "d"}]});
    let algo = if name == "pinned" { "layered" } else { name };
    let layout = json!({"algo": algo, "seed": KIT_SEED, "box": [0, 0, 400, 200]});
    let run = |memory: Option<&Memory>| {
        let (graph, layout) = (read_graph(&graph).ok()?, read_layout(&layout).ok()?);
        let laid = lay(&graph, &layout, memory).ok()?.ok()?.memory;
        Some((rows_of(&graph, &laid), laid))
    };
    let first = run(None);
    let again = match (name, &first) {
        ("pinned", _) => first.clone(),
        (_, Some((_, laid))) => run(Some(laid)),
        (_, None) => None,
    };
    let rows = |ran: &Option<(Value, Memory)>| match ran {
        Some((rows, _)) => rows.clone(),
        None => json!({"trap": {"kind": "refused"}}),
    };
    let at = first
        .as_ref()
        .map(|(rows, _)| json!([rows["columns"]["x"][3], rows["columns"]["y"][3]]));
    json!({"description": description,
           "judged": {"nodes": 5, "pinned": {"row": 3, "at": at}, "runs": [rows(&first), rows(&again)]}})
}

fn runs(entry: &Value) -> Result<[&Value; 2], String> {
    match entry
        .pointer("/judged/runs")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
    {
        Some([first, second]) => match [first, second].into_iter().find_map(|r| r.get("trap")) {
            Some(trap) => Err(format!("a run on the kit's graph trapped: {trap}")),
            None => Ok([first, second]),
        },
        _ => Err("it was never run twice on the kit's graph".into()),
    }
}

fn same_bytes(entry: &Value) -> Result<(), String> {
    let [first, second] = runs(entry)?;
    match first == second {
        true => Ok(()),
        false => Err(format!("its second run wrote {second}, its first {first}")),
    }
}

fn pinned_kept(entry: &Value) -> Result<(), String> {
    let (row, at) = (
        &entry["judged"]["pinned"]["row"],
        &entry["judged"]["pinned"]["at"],
    );
    for run in runs(entry)? {
        let column = |name: &str| run["columns"][name].as_array();
        let wrote = column("node")
            .and_then(|node| node.iter().position(|n| n == row))
            .map(|i| json!([run["columns"]["x"][i], run["columns"]["y"][i]]));
        if wrote.as_ref() != Some(at) || at.is_null() {
            return Err(format!(
                "the pinned node, row {row}, was given the centre {at} and written at {}",
                wrote.unwrap_or(Value::Null)
            ));
        }
    }
    Ok(())
}

fn finite(entry: &Value) -> Result<(), String> {
    let nodes = entry["judged"]["nodes"].as_u64().unwrap_or(0);
    for run in runs(entry)? {
        let column = |name: &str| run["columns"][name].as_array().cloned().unwrap_or_default();
        let mut named: Vec<u64> = column("node").iter().filter_map(Value::as_u64).collect();
        named.sort_unstable();
        if named != (0..nodes).collect::<Vec<_>>() {
            return Err(format!(
                "its rows name the nodes {named:?}, not each of {nodes} once"
            ));
        }
        for axis in ["x", "y"] {
            if let Some(row) = column(axis).iter().position(|v| !v.is_number()) {
                let which = &run["columns"]["node"][row];
                return Err(format!("the place of node {which} isn't finite"));
            }
        }
    }
    Ok(())
}

fn planted(change: fn(&mut [Value; 2])) -> Value {
    let rows = json!({"count": 5, "columns": {"node": [0, 1, 2, 3, 4],
                                              "x": [20.0, 84.0, 148.0, 200.0, 276.0],
                                              "y": [12.0, 12.0, 12.0, 120.0, 12.0]}});
    let mut runs = [rows.clone(), rows];
    change(&mut runs);
    json!({"provider": "planted", "description": "A planted layout the kit must refuse.",
           "judged": judged(runs)})
}

pub fn registry() -> RegistryDef {
    let schema = json!({"type": "object", "required": ["description"]});
    let mut def = RegistryDef::new(
        REGISTRY,
        schema,
        &["module", "first_party_pack", "pack"],
        "R6",
    )
    .rule("same_bytes", SAME_BYTES, same_bytes)
    .rule("pinned_kept", PINNED_KEPT, pinned_kept)
    .rule("finite", FINITE, finite)
    .planted(
        "moves_pinned",
        planted(|runs| {
            runs.iter_mut()
                .for_each(|r| r["columns"]["x"][3] = json!(201.0))
        }),
    )
    .planted(
        "nan_isolated",
        planted(|runs| {
            runs.iter_mut()
                .for_each(|r| r["columns"]["x"][4] = Value::Null)
        }),
    )
    .planted(
        "changes_twice",
        planted(|runs| runs[1]["columns"]["x"][0] = json!(21.0)),
    );
    def.resolve = "check";
    def.provided = true;
    def
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_rule_has_a_planted_entry_that_breaks_it_alone_and_graphs_own_entries_pass() {
        let def = registry();
        assert!(deep_canvas::registry::lists::unisolated(&def).is_empty());
        for (name, _, description) in OWN {
            let kit = def.run_kit(name, &own(name, description));
            assert!(kit.pass(), "{name}: {:?}", kit.rules);
        }
    }

    #[test]
    fn the_kits_columns_pin_d_at_its_centre_and_leave_e_alone() {
        let bytes = kit_columns();
        let f64_at = |at: usize| f64::from_le_bytes(bytes[at..at + 8].try_into().expect("8 bytes"));
        assert_eq!(bytes.len(), 40 + 40 * 5 + 16 * 4);
        assert_eq!(
            [f64_at(40 + 40 * 3 + 16), f64_at(40 + 40 * 3 + 24)],
            [200.0, 120.0]
        );
        assert_eq!(bytes[40 + 40 * 3 + 32], 3);
        assert_eq!(bytes[40 + 40 * 4 + 32], 0);
    }
}
