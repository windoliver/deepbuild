use std::collections::{BTreeMap, BTreeSet, VecDeque};

use serde_json::{json, Map, Value};

#[derive(Clone, Copy, PartialEq, Eq)]
enum Way {
    In,
    Out,
}

struct Terminal {
    part: usize,
    port: String,
    node: String,
}

struct Circuit {
    item: String,
    declared: Vec<String>,
    phasor_groups: Option<usize>,
    parts: Vec<Map<String, Value>>,
    terminals: Vec<Terminal>,
    at_node: BTreeMap<String, Vec<usize>>,
    nodes: Vec<String>,
}

struct Start {
    out: usize,
    back: usize,
}

const SOURCES: [&str; 2] = ["source_ac", "source_dc"];
const THRESHOLD: &str = "0.000000001";

pub fn elements(
    doc: &Value,
    id: &str,
    item: &Value,
    part: &str,
    _: &str,
    _: Option<&str>,
) -> Result<Vec<Value>, String> {
    let c = read(id, item)?;
    let shown = shown(&c, doc.pointer("/inputs/parts"))?;
    let ways = ways(&c);
    let wires = wires(&c, &ways);
    let laid = ladder(&c, &wires);
    let kept = Kept::of(&c, &wires, &shown);
    match part {
        "nodes" => Ok(nodes(&c, &ways, &laid, &kept)),
        "edges" => Ok(kept.wires.iter().map(|w| wires[*w].edge(&c)).collect()),
        "wires" => Ok(kept
            .wires
            .iter()
            .enumerate()
            .map(|(row, w)| wires[*w].carries(&c, row, &kept))
            .collect()),
        "ladder" => Ok(laid
            .sets
            .into_iter()
            .map(|set| match set {
                Value::Array(l) => Value::Array(
                    l.into_iter()
                        .filter(|n| n.as_str().is_some_and(|n| kept.ids.contains(n)))
                        .collect(),
                ),
                other => other,
            })
            .collect()),
        other => Err(format!(
            "a circuit gives its `nodes`, `edges`, `wires` and `ladder`, not `{other}`"
        )),
    }
}

fn shown(c: &Circuit, parts: Option<&Value>) -> Result<Vec<bool>, String> {
    let listed = match parts {
        None | Some(Value::Null) => return Ok(vec![true; c.parts.len()]),
        Some(Value::Array(list)) if list.is_empty() => return Ok(vec![true; c.parts.len()]),
        Some(Value::Array(list)) => list,
        Some(_) => return Err("`parts` is no list of part IDs".to_string()),
    };
    let mut out = vec![false; c.parts.len()];
    for name in listed {
        let name = name.as_str().ok_or("`parts` is no list of part IDs")?;
        let at = c
            .parts
            .iter()
            .position(|p| id_of(p) == name)
            .ok_or_else(|| {
                format!(
                    "`parts` names `{name}`, which the circuit of `{}` doesn't hold",
                    c.item
                )
            })?;
        out[at] = true;
    }
    Ok(out)
}

struct Kept {
    part_at: Vec<Option<usize>>,
    joins: Vec<String>,
    wires: Vec<usize>,
    ids: BTreeSet<String>,
}

impl Kept {
    fn of(c: &Circuit, wires: &[Wire], shown: &[bool]) -> Kept {
        let ends_shown = |w: &Wire| {
            [w.from, w.to]
                .into_iter()
                .flatten()
                .all(|t| shown[c.terminals[t].part])
        };
        let joins: Vec<String> = c
            .joins()
            .into_iter()
            .filter(|n| {
                wires
                    .iter()
                    .filter(|w| &w.node == *n && ends_shown(w))
                    .count()
                    >= 2
            })
            .cloned()
            .collect();
        let kept = |w: &Wire| {
            ends_shown(w) && ((w.from.is_some() && w.to.is_some()) || joins.contains(&w.node))
        };
        let mut part_at = vec![None; c.parts.len()];
        let mut at = 0;
        for (i, on) in shown.iter().enumerate() {
            if *on {
                part_at[i] = Some(at);
                at += 1;
            }
        }
        let ids = c
            .parts
            .iter()
            .zip(shown)
            .filter(|(_, on)| **on)
            .map(|(p, _)| id_of(p).to_string())
            .chain(joins.iter().map(|n| c.join_id(n)))
            .collect();
        let wires = (0..wires.len()).filter(|w| kept(&wires[*w])).collect();
        Kept {
            part_at,
            joins,
            wires,
            ids,
        }
    }
}

fn kind_of(part: &Map<String, Value>) -> &str {
    part.get("kind").and_then(Value::as_str).unwrap_or_default()
}

fn id_of(part: &Map<String, Value>) -> &str {
    part.get("id").and_then(Value::as_str).unwrap_or_default()
}

fn ports_of(part: &Map<String, Value>) -> Result<Vec<(String, String)>, String> {
    let node = |v: Option<&Value>, port: &str| -> Result<String, String> {
        v.and_then(Value::as_str)
            .map(str::to_string)
            .ok_or_else(|| format!("its `{port}` names no node"))
    };
    let named = |ports: &[&str]| -> Result<Vec<(String, String)>, String> {
        ports
            .iter()
            .map(|p| Ok((p.to_string(), node(part.get(*p), p)?)))
            .collect()
    };
    let pairs = |names: [&str; 2]| -> Result<Vec<(String, String)>, String> {
        let mut out = Vec::new();
        for name in names {
            let list = part.get(name).and_then(Value::as_array);
            let list = list
                .filter(|l| l.len() == 2)
                .ok_or(format!("its `{name}` is no pair of nodes"))?;
            for (k, v) in list.iter().enumerate() {
                out.push((format!("{name}.{k}"), node(Some(v), name)?));
            }
        }
        Ok(out)
    };
    match kind_of(part) {
        "meter" | "wire" => Ok(Vec::new()),
        "changeover" => named(&["common", "a", "b"]),
        "rcd" => pairs(["live", "neutral"]),
        "transformer" => pairs(["primary", "secondary"]),
        _ => named(&["from", "to"]),
    }
}

fn read(item_id: &str, item: &Value) -> Result<Circuit, String> {
    let circuit = item
        .pointer("/params/circuit")
        .ok_or_else(|| format!("`{item_id}` declares no circuit"))?;
    let parts: Vec<Map<String, Value>> = circuit
        .get("parts")
        .and_then(Value::as_array)
        .ok_or_else(|| format!("`{item_id}`'s circuit lists no parts"))?
        .iter()
        .map(|p| {
            p.as_object()
                .cloned()
                .ok_or("a part is no object".to_string())
        })
        .collect::<Result<_, _>>()?;
    let mut terminals = Vec::new();
    let mut at_node: BTreeMap<String, Vec<usize>> = BTreeMap::new();
    for (i, part) in parts.iter().enumerate() {
        let ports = ports_of(part).map_err(|why| format!("part `{}`: {why}", id_of(part)))?;
        for (port, node) in ports {
            at_node
                .entry(node.clone())
                .or_default()
                .push(terminals.len());
            terminals.push(Terminal {
                part: i,
                port,
                node,
            });
        }
    }
    let declared: Vec<String> = circuit
        .get("nodes")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(str::to_string)
        .collect();
    let mut nodes: Vec<String> = declared
        .iter()
        .filter(|n| at_node.contains_key(*n))
        .cloned()
        .collect();
    nodes.extend(at_node.keys().filter(|n| !declared.contains(n)).cloned());
    let count = |name: &str| {
        item.pointer(&format!("/params/writes/{name}/count"))
            .and_then(Value::as_u64)
    };
    let sources = usize::from(parts.iter().any(|p| kind_of(p) == "source_dc"))
        + parts.iter().filter(|p| kind_of(p) == "source_ac").count();
    let phasor_groups = match (count("v_re"), count("v_im")) {
        (Some(re), Some(im)) if re == im && !declared.is_empty() && sources > 0 => {
            Some((re as usize / declared.len()).min(sources))
        }
        _ => None,
    };
    Ok(Circuit {
        item: item_id.to_string(),
        declared,
        phasor_groups,
        parts,
        terminals,
        at_node,
        nodes,
    })
}

impl Circuit {
    fn joins(&self) -> Vec<&String> {
        self.nodes
            .iter()
            .filter(|n| self.at_node[*n].len() >= 3)
            .collect()
    }

    fn across(&self, part: usize) -> Option<[usize; 2]> {
        let p = &self.parts[part];
        let part = match (
            kind_of(p),
            p.get("on").or(p.get("part")).and_then(Value::as_str),
        ) {
            ("meter" | "wire", Some(on)) => self.parts.iter().position(|q| id_of(q) == on)?,
            _ => part,
        };
        let mut ends = self
            .terminals
            .iter()
            .filter(|t| t.part == part)
            .map(|t| self.declared.iter().position(|n| *n == t.node));
        Some([ends.next()??, ends.next()??])
    }

    fn volts_across(&self, part: usize) -> Option<Value> {
        let (groups, [a, b]) = (self.phasor_groups?, self.across(part)?);
        let n = self.declared.len();
        let mut vars = Map::new();
        let mut expr = String::new();
        for q in 0..groups {
            for (array, name) in [("v_re", "re"), ("v_im", "im")] {
                for (end, node) in [("a", a), ("b", b)] {
                    vars.insert(
                        format!("{name}_{end}{q}"),
                        json!(format!("{}.{array}[{}]", self.item, q * n + node)),
                    );
                }
            }
            let group = format!("hypot(re_a{q} - re_b{q}, im_a{q} - im_b{q})");
            expr = match q {
                0 => group,
                _ => format!("hypot({expr}, {group})"),
            };
        }
        Some(json!({"expr": expr, "vars": vars}))
    }

    fn join_id(&self, node: &str) -> String {
        match self.parts.iter().any(|p| id_of(p) == node) {
            true => format!("{node}~"),
            false => node.to_string(),
        }
    }

    fn terminal(&self, part: usize, port: &str) -> Option<usize> {
        self.terminals
            .iter()
            .position(|t| t.part == part && t.port == port)
    }

    fn starts(&self) -> Vec<Start> {
        let mut out = Vec::new();
        for (i, part) in self.parts.iter().enumerate() {
            let ends = match kind_of(part) {
                k if SOURCES.contains(&k) => ("from", "to"),
                "transformer" => ("secondary.0", "secondary.1"),
                _ => continue,
            };
            if let (Some(out_at), Some(back)) = (self.terminal(i, ends.0), self.terminal(i, ends.1))
            {
                out.push(Start { out: out_at, back });
            }
        }
        out
    }

    fn links(&self) -> BTreeMap<&str, Vec<&str>> {
        let mut out: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
        for (i, part) in self.parts.iter().enumerate() {
            let pairs: &[(&str, &str)] = match kind_of(part) {
                k if SOURCES.contains(&k) => &[],
                "changeover" => &[("common", "a"), ("common", "b")],
                "rcd" => &[("live.0", "live.1"), ("neutral.0", "neutral.1")],
                "transformer" => &[("primary.0", "primary.1")],
                _ => &[("from", "to")],
            };
            for (x, y) in pairs {
                let (Some(x), Some(y)) = (self.terminal(i, x), self.terminal(i, y)) else {
                    continue;
                };
                let (x, y) = (&self.terminals[x].node, &self.terminals[y].node);
                out.entry(x).or_default().push(y);
                out.entry(y).or_default().push(x);
            }
        }
        out
    }
}

fn distances<'a>(links: &BTreeMap<&'a str, Vec<&'a str>>, from: &'a str) -> BTreeMap<&'a str, f64> {
    let mut out = BTreeMap::from([(from, 0.0)]);
    let mut queue = VecDeque::from([from]);
    while let Some(n) = queue.pop_front() {
        let d = out[n] + 1.0;
        for next in links.get(n).into_iter().flatten() {
            if !out.contains_key(next) {
                out.insert(next, d);
                queue.push_back(next);
            }
        }
    }
    out
}

fn potentials(c: &Circuit) -> BTreeMap<String, (usize, f64)> {
    let links = c.links();
    let mut out = BTreeMap::new();
    for (loop_at, start) in c.starts().iter().enumerate() {
        let supply = distances(&links, &c.terminals[start.out].node);
        let back = distances(&links, &c.terminals[start.back].node);
        for (node, d) in &supply {
            let held = back.get(node).copied().unwrap_or(*d);
            out.entry(node.to_string()).or_insert((loop_at, d - held));
        }
    }
    out
}

fn ways(c: &Circuit) -> Vec<Way> {
    let at = potentials(c);
    let phi = |t: usize| at.get(&c.terminals[t].node).map_or(f64::INFINITY, |p| p.1);
    let mut out = vec![Way::Out; c.terminals.len()];
    let starts = c.starts();
    let mut entered = |into: &[usize], by: &[usize]| {
        for t in into {
            out[*t] = Way::In;
        }
        for t in by {
            out[*t] = Way::Out;
        }
    };
    for (i, part) in c.parts.iter().enumerate() {
        let t = |port: &str| c.terminal(i, port);
        let pole = |x: &str, y: &str, entered: &mut dyn FnMut(&[usize], &[usize])| {
            if let (Some(x), Some(y)) = (t(x), t(y)) {
                if phi(y) < phi(x) {
                    entered(&[y], &[x]);
                } else {
                    entered(&[x], &[y]);
                }
            }
        };
        match kind_of(part) {
            k if SOURCES.contains(&k) => {}
            "changeover" => {
                if let (Some(common), Some(a), Some(b)) = (t("common"), t("a"), t("b")) {
                    if phi(common) <= phi(a).min(phi(b)) {
                        entered(&[common], &[a, b]);
                    } else {
                        entered(&[a, b], &[common]);
                    }
                }
            }
            "rcd" => {
                pole("live.0", "live.1", &mut entered);
                pole("neutral.0", "neutral.1", &mut entered);
            }
            "transformer" => pole("primary.0", "primary.1", &mut entered),
            _ => pole("from", "to", &mut entered),
        }
    }
    for s in starts {
        out[s.out] = Way::Out;
        out[s.back] = Way::In;
    }
    out
}

struct Wire {
    id: String,
    from: Option<usize>,
    to: Option<usize>,
    node: String,
}

impl Wire {
    fn end(&self, c: &Circuit, t: Option<usize>) -> (String, Value) {
        match t {
            Some(t) => (
                id_of(&c.parts[c.terminals[t].part]).to_string(),
                json!(c.terminals[t].port),
            ),
            None => (c.join_id(&self.node), Value::Null),
        }
    }

    fn edge(&self, c: &Circuit) -> Value {
        let (a, a_port) = self.end(c, self.from);
        let (b, b_port) = self.end(c, self.to);
        let mut edge = json!({"id": self.id, "a": a, "b": b});
        if !a_port.is_null() {
            edge["a_port"] = a_port;
        }
        if !b_port.is_null() {
            edge["b_port"] = b_port;
        }
        edge
    }

    fn carries(&self, c: &Circuit, row: usize, kept: &Kept) -> Value {
        let (into, t) = match (self.to, self.from) {
            (Some(t), _) => (true, t),
            (None, Some(t)) => (false, t),
            (None, None) => unreachable!("a wire has a terminal at one end at least"),
        };
        let term = &c.terminals[t];
        let part = &c.parts[term.part];
        let array = match (kind_of(part), term.port.split('.').next()) {
            ("rcd", Some("neutral")) | ("transformer", Some("secondary")) => "i2_rms",
            _ => "i_rms",
        };
        let read = |name: &str| format!("{}.{name}[{}]", c.item, term.part);
        let way = match (kind_of(part), term.port.as_str()) {
            ("changeover", "a") => Some(1),
            ("changeover", "b") => Some(2),
            _ => None,
        };
        let (expr, vars) = match way {
            Some(at) => (
                format!("(i > {THRESHOLD} && on == {at}) ? 1 : 0"),
                json!({"i": read(array), "on": read("on")}),
            ),
            None => (
                format!("(i > {THRESHOLD}) ? 1 : 0"),
                json!({"i": read(array)}),
            ),
        };
        json!({"i": row, "id": self.id, "part": kept.part_at[term.part], "kind": kind_of(part),
               "port": term.port, "into": into, "expr": expr, "vars": vars})
    }
}

fn wires(c: &Circuit, ways: &[Way]) -> Vec<Wire> {
    let at = potentials(c);
    let mut order: Vec<(usize, &String)> = c.nodes.iter().enumerate().collect();
    order.sort_by(|(i, x), (j, y)| {
        let key = |n: &str, k: usize| {
            let (l, d) = at.get(n).copied().unwrap_or((usize::MAX, f64::INFINITY));
            (l, d, k)
        };
        key(x, *i)
            .partial_cmp(&key(y, *j))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let mut out = Vec::new();
    for (_, node) in order {
        let ts = &c.at_node[node];
        match ts.as_slice() {
            [] | [_] => {}
            [x, y] => {
                let (from, to) = match (ways[*x], ways[*y]) {
                    (Way::In, Way::Out) => (*y, *x),
                    _ => (*x, *y),
                };
                out.push(Wire {
                    id: format!("wire:{node}"),
                    from: Some(from),
                    to: Some(to),
                    node: node.clone(),
                });
            }
            many => {
                for (k, t) in many.iter().enumerate() {
                    let (from, to) = match ways[*t] {
                        Way::Out => (Some(*t), None),
                        Way::In => (None, Some(*t)),
                    };
                    out.push(Wire {
                        id: format!("wire:{node}:{k}"),
                        from,
                        to,
                        node: node.clone(),
                    });
                }
            }
        }
    }
    out
}

fn nodes(c: &Circuit, ways: &[Way], laid: &Laid, kept: &Kept) -> Vec<Value> {
    let mut out = Vec::new();
    for (i, part) in c.parts.iter().enumerate() {
        let Some(at) = kept.part_at[i] else {
            continue;
        };
        let first_in = c
            .terminals
            .iter()
            .position(|t| t.part == i)
            .is_some_and(|t| ways[t] == Way::In);
        let turn = match (laid.level[i], first_in || SOURCES.contains(&kind_of(part))) {
            (Level::Top, true) | (Level::Bottom, false) => "right",
            (Level::Top, false) | (Level::Bottom, true) => "left",
            (Level::Middle, true) => "up",
            (Level::Middle, false) => "down",
        };
        let read = |name: &str| json!(format!("{}.{name}[{i}]", c.item));
        let value = |expr: &str, vars: Value| json!({"expr": expr, "vars": vars});
        out.push(json!({
            "i": at, "id": id_of(part), "kind": kind_of(part), "graph_kind": null, "part": at, "turn": turn,
            "reads": {"on": read("on"), "p": read("p")},
            "values": {
                "i_rms": value("x", json!({"x": read("i_rms")})),
                "p": value("x", json!({"x": read("p")})),
                "kwh": value("x", json!({"x": read("kwh")})),
                "v": c.volts_across(i).unwrap_or_else(|| value("x * r", json!({"x": read("i_rms"), "r": read("r")}))),
            },
        }));
    }
    for node in &kept.joins {
        out.push(json!({"i": out.len(), "id": c.join_id(node), "kind": "junction", "graph_kind": "junction", "part": -1, "turn": "up"}));
    }
    out
}

#[derive(Clone, Copy, PartialEq)]
enum Level {
    Top,
    Middle,
    Bottom,
}

struct Columns {
    at: Vec<Option<usize>>,
    columns: Vec<[Vec<usize>; 3]>,
}

impl Columns {
    fn open(&mut self) -> usize {
        self.columns.push(Default::default());
        self.columns.len() - 1
    }

    fn put(&mut self, node: usize, column: usize, level: Level) {
        if self.at[node].is_none() {
            self.at[node] = Some(column);
            self.columns[column][level as usize].push(node);
        }
    }

    fn fresh(&mut self, node: usize, level: Level) -> usize {
        let column = self.open();
        self.put(node, column, level);
        column
    }
}

struct Laid {
    sets: Vec<Value>,
    level: Vec<Level>,
}

fn ladder(c: &Circuit, wires: &[Wire]) -> Laid {
    let parts = c.parts.len();
    let joins = c.joins();
    let index_of = |end: Option<usize>, node: &String| match end {
        Some(t) => Some(c.terminals[t].part),
        None => joins.iter().position(|j| *j == node).map(|k| parts + k),
    };
    let count = parts + joins.len();
    let mut next: Vec<Vec<usize>> = vec![Vec::new(); count];
    for w in wires {
        if let (Some(a), Some(b)) = (index_of(w.from, &w.node), index_of(w.to, &w.node)) {
            if !next[a].contains(&b) {
                next[a].push(b);
            }
        }
    }
    let kind = |n: usize| {
        if n < parts {
            kind_of(&c.parts[n])
        } else {
            "junction"
        }
    };
    let spans = |n: usize| matches!(kind(n), "rcd" | "transformer");
    let mut cols = Columns {
        at: vec![None; count],
        columns: Vec::new(),
    };
    for source in (0..parts).filter(|n| SOURCES.contains(&kind(*n))) {
        if cols.at[source].is_some() {
            continue;
        }
        cols.fresh(source, Level::Middle);
        let mut at = source;
        loop {
            let open: Vec<usize> = next[at]
                .iter()
                .copied()
                .filter(|n| cols.at[*n].is_none())
                .collect();
            let [ahead] = open.as_slice() else {
                for n in open {
                    cols.fresh(n, Level::Middle);
                }
                break;
            };
            let ahead = *ahead;
            if kind(ahead) == "junction" {
                let bus = cols.fresh(ahead, Level::Top);
                let mut back = None;
                for first in next[ahead].clone() {
                    if cols.at[first].is_some() {
                        continue;
                    }
                    let rung = cols.open();
                    let mut step = first;
                    loop {
                        cols.put(step, rung, Level::Middle);
                        let on: Vec<usize> = next[step]
                            .iter()
                            .copied()
                            .filter(|n| cols.at[*n].is_none())
                            .collect();
                        match on.as_slice() {
                            [n] if kind(*n) != "junction" && !spans(*n) => step = *n,
                            [n] if kind(*n) == "junction" => {
                                cols.put(*n, bus, Level::Bottom);
                                back = back.or(Some(*n));
                                break;
                            }
                            _ => break,
                        }
                    }
                }
                match back {
                    Some(b) => at = b,
                    None => break,
                }
                continue;
            }
            let last = next[ahead].iter().all(|n| cols.at[*n].is_some());
            let level = if spans(ahead) || last {
                Level::Middle
            } else {
                Level::Top
            };
            cols.fresh(ahead, level);
            at = ahead;
        }
    }
    for n in 0..count {
        if cols.at[n].is_none() {
            cols.fresh(n, Level::Middle);
        }
    }
    let id = |n: usize| {
        if n < parts {
            json!(id_of(&c.parts[n]))
        } else {
            json!(c.join_id(joins[n - parts]))
        }
    };
    let mut level = vec![Level::Middle; count];
    for levels in &cols.columns {
        for (k, at) in [Level::Top, Level::Middle, Level::Bottom]
            .into_iter()
            .enumerate()
        {
            for n in &levels[k] {
                level[*n] = at;
            }
        }
    }
    let sets = cols
        .columns
        .iter()
        .flat_map(|levels| {
            levels
                .iter()
                .map(|l| Value::Array(l.iter().map(|n| id(*n)).collect()))
        })
        .collect();
    Laid { sets, level }
}
