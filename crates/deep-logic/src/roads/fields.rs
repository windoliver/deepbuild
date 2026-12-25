use std::collections::{BTreeMap, BTreeSet};

use deep_canvas_geo::projection::RADIUS_KM;
use deep_canvas_geo::shapes::{self, Cells, Shapes};
use deep_canvas_geo::{map, Atlas, Placement};
use serde_json::{json, Map, Value};

use super::network::{Fault, Network, Runs, Street, Way, LEAST_LONG};
use super::path::{turned, Path};
use super::table::{Class, Entry, Phase, Route, Signal, Stop, Traffic, FLICKS};

pub const STREETCAR: &str = "streetcar";
const CAR: &str = "car";
pub const QUARTER: f64 = 900.0;
const FIELDS: [&str; 12] = [
    "roads",
    "projection",
    "junctions",
    "restrictions",
    "plans",
    "counts",
    "shares",
    "transit",
    "classes",
    "seed",
    "stuck_s",
    "max_vehicles",
];
const ARRAYS: [(&str, &str); 9] = [
    ("pos", "vec2"),
    ("heading", "f64"),
    ("speed", "f64"),
    ("class", "i32"),
    ("state", "i32"),
    ("lane", "i32"),
    ("alive", "bool"),
    ("entered", "i32"),
    ("left", "i32"),
];
const KINDS: [(&str, f64); 10] = [
    ("motorway", 100.0),
    ("trunk", 80.0),
    ("primary", 50.0),
    ("secondary", 50.0),
    ("tertiary", 50.0),
    ("unclassified", 50.0),
    ("residential", 30.0),
    ("living_street", 10.0),
    ("service", 20.0),
    ("road", 50.0),
];
const MOST_LANES: usize = 8;
const MOST_PHASES: usize = 32;
const MOST_VEHICLES: u64 = 65_536;
const AT_NODE: f64 = 1.0;
const ON_TRACK: f64 = 2.0;
const NEAR_TRACK: f64 = 10.0;
const INTO_LANE: f64 = 1.0;
const LONG_VEHICLE: f64 = 7.0;
const WIDTHS: [f64; 2] = [1.8, 2.5];
const INFERRED_GREEN: f64 = 30.0;
const INFERRED_RED: f64 = 2.0;
const LEAST_AMBER: f64 = 3.0;

type Written = (u32, u32, String);

pub struct Given<'a> {
    pub piece: &'a Value,
    pub step: i64,
    pub asset: &'a dyn Fn(&str) -> Option<Vec<u8>>,
    pub write: &'a dyn Fn(&str) -> Option<Written>,
}

pub struct Read {
    pub traffic: Traffic,
    pub names: Vec<String>,
    pub stuck_s: f64,
}

type One<T> = Result<T, Value>;

fn refusal(what: String, extra: Value) -> Value {
    let mut out = json!({"rule": "roads", "what": what});
    if let (Some(o), Value::Object(e)) = (out.as_object_mut(), extra) {
        o.extend(e);
    }
    out
}

fn field(name: &str, what: &str) -> Value {
    refusal(
        format!("roads.{name} {what}"),
        json!({"field": format!("roads/{name}")}),
    )
}

struct Row<'a> {
    table: &'a str,
    at: usize,
    row: &'a Map<String, Value>,
}

impl<'a> Row<'a> {
    fn refuse(&self, name: &str, what: &str) -> Value {
        refusal(
            format!("roads.{} row {}: {name} {what}", self.table, self.at),
            json!({"field": format!("roads/{}/{}/{name}", self.table, self.at)}),
        )
    }
    fn text(&self, name: &str) -> One<&'a str> {
        (self.row.get(name).and_then(Value::as_str))
            .filter(|t| !t.is_empty())
            .ok_or_else(|| self.refuse(name, "is a name"))
    }
    fn least(&self, name: &str, least: f64) -> One<f64> {
        (self.row.get(name).and_then(Value::as_f64))
            .filter(|x| x.is_finite() && *x >= least)
            .ok_or_else(|| self.refuse(name, &format!("is a number, {least} or more")))
    }
    fn place(&self, name: &str) -> One<[f64; 2]> {
        let pair = self.row.get(name).and_then(Value::as_array);
        match pair.map(|p| p.iter().map(Value::as_f64).collect::<Vec<_>>()) {
            Some(p) if matches!(p[..], [Some(_), Some(_)]) => {
                Ok([p[0].unwrap_or_default(), p[1].unwrap_or_default()])
            }
            _ => Err(self.refuse(name, "is [lon, lat]")),
        }
    }
}

fn rows<'a>(v: Option<&'a Value>, table: &'a str, fields: &[&str]) -> One<Vec<Row<'a>>> {
    let Some(v) = v else { return Ok(Vec::new()) };
    let list = (v.as_array()).ok_or_else(|| field(table, "is a table: a list of rows"))?;
    let mut out = Vec::with_capacity(list.len());
    for (at, row) in list.iter().enumerate() {
        let row = (row.as_object())
            .ok_or_else(|| field(table, &format!("row {at} is an object of its columns")))?;
        let row = Row { table, at, row };
        if let Some(k) = row.row.keys().find(|k| !fields.contains(&k.as_str())) {
            return Err(row.refuse(k, "is no column of the table"));
        }
        out.push(row);
    }
    Ok(out)
}

struct Ground {
    atlas: Atlas,
    unit: f64,
}

impl Ground {
    fn of(v: &Value, piece: &Value) -> One<Ground> {
        let named = v.get("projection").and_then(Value::as_str);
        let atlas = (piece.get("items").and_then(Value::as_object))
            .and_then(|items| Atlas::find(items, named.unwrap_or(map::SCALE)))
            .filter(|a| a.placement == Placement::Plane)
            .ok_or_else(|| {
                field(
                    "projection",
                    "names a projection item of the piece that lies on the plane",
                )
            })?;
        let unit = atlas.projection.unit / RADIUS_KM / 1000.0;
        Ok(Ground { atlas, unit })
    }
    fn metres(&self, [lon, lat]: [f64; 2]) -> Option<[f64; 2]> {
        let at = self.atlas.place(lon, lat)?;
        Some(at.map(|x| x / self.unit))
    }
}

fn shapes_of(v: Option<&Value>, name: &str, given: &Given) -> One<std::sync::Arc<Shapes>> {
    let sha = (v.and_then(Value::as_str))
        .ok_or_else(|| field(name, &format!("is a {} asset", shapes::LAYOUT)))?;
    let bytes = (given.asset)(sha)
        .ok_or_else(|| field(name, &format!("is asset {sha}, which the piece lacks")))?;
    shapes::keep(sha, &bytes)
        .map_err(|why| field(name, &format!("is no {} asset: {why}", shapes::LAYOUT)))
}

fn tag(shapes: &Shapes, row: usize, column: &str) -> Option<String> {
    let (_, cells) = shapes
        .line_columns
        .iter()
        .find(|(name, _)| name == column)?;
    match cells {
        Cells::Numbers(v) => v.get(row).filter(|x| x.is_finite()).map(f64::to_string),
        Cells::Texts(v) => v.get(row).filter(|t| !t.is_empty()).cloned(),
    }
}

fn speed(text: &str) -> Option<f64> {
    let (n, per) = match text.split_once(' ') {
        None => (text, 3.6),
        Some((n, "km/h")) => (n, 3.6),
        Some((n, "mph")) => (n, 3600.0 / 1609.344),
        Some(_) => return None,
    };
    let n: f64 = n.parse().ok()?;
    (n.is_finite() && n > 0.0).then_some(n / per)
}

fn uses(text: &str) -> Option<Vec<Vec<Way>>> {
    let lane = |lane: &str| {
        let mut ways = Vec::new();
        for way in lane.split(';') {
            match way {
                "left" | "slight_left" | "sharp_left" => ways.push(Way::Left),
                "through" => ways.push(Way::Through),
                "right" | "slight_right" | "sharp_right" => ways.push(Way::Right),
                "" | "none" | "reverse" | "merge_to_left" | "merge_to_right" => {}
                _ => return None,
            }
        }
        Some(ways)
    };
    text.split('|').map(lane).collect()
}

fn streets(shapes: &Shapes, ground: &Ground) -> Result<Vec<Street>, Vec<Value>> {
    let mut out = Vec::new();
    let mut refused = Vec::new();
    for line in &shapes.lines {
        let tag = |column: &str| tag(shapes, line.rows.start, column);
        let Some(kind) = tag("highway") else { continue };
        let kind = kind.trim_end_matches("_link");
        let Some((_, usual)) = KINDS.iter().find(|(k, _)| *k == kind) else {
            continue;
        };
        let mut bad = |what: String| {
            refused.push(refusal(
                format!("line {}: {what}", line.key),
                json!({"line": line.key}),
            ))
        };
        let (forward, backward) = match tag("oneway").as_deref() {
            None | Some("no" | "false" | "0") => (true, true),
            Some("yes" | "true" | "1") => (true, false),
            Some("-1" | "reverse") => (false, true),
            Some(other) => {
                bad(format!("oneway is yes, no or -1, not {other}"));
                continue;
            }
        };
        let ways = usize::from(forward) + usize::from(backward);
        let total = match tag("lanes").map(|t| t.parse::<usize>()) {
            None => ways,
            Some(Ok(n)) if (1..=MOST_LANES).contains(&n) => n.max(ways),
            Some(_) => {
                bad(format!("lanes is a whole number, 1 to {MOST_LANES}"));
                continue;
            }
        };
        let lanes = match (forward, backward) {
            (true, true) => [total.div_ceil(2), total / 2],
            (true, false) => [total, 0],
            _ => [0, total],
        };
        let limit = match tag("maxspeed") {
            None => usual / 3.6,
            Some(t) => match speed(&t) {
                Some(v) => v,
                None => {
                    bad(format!("maxspeed is km/h or \"30 mph\", not {t}"));
                    continue;
                }
            },
        };
        let mut turns = [Vec::new(), Vec::new()];
        if let Some(t) = tag("turn:lanes") {
            let way = usize::from(!forward);
            match uses(&t).filter(|u| u.len() == lanes[way]) {
                Some(u) => turns[way] = u,
                None => {
                    bad(format!(
                        "turn:lanes gives each of its {} lanes left, through or right, not {t}",
                        lanes[way]
                    ));
                    continue;
                }
            }
        }
        for arc in &line.arcs {
            let points = shapes.along(*arc);
            let placed: Option<Vec<[f64; 2]>> = points.iter().map(|p| ground.metres(*p)).collect();
            let ends = [points.first(), points.last()]
                .map(|p| p.map_or([0; 2], |p| p.map(|x| (x + 0.0).to_bits())));
            match placed.map(Path::of).filter(|c| c.points.len() > 1) {
                Some(centre) => out.push(Street {
                    line: line.key.clone(),
                    centre,
                    long: 0.0,
                    part: [0.0; 2],
                    ends,
                    lanes,
                    speed: limit,
                    turns: turns.clone(),
                    mouths: [0.0; 2],
                    bent: [0.0; 2],
                }),
                None => bad("has no length on the map".into()),
            }
        }
    }
    if out.is_empty() && refused.is_empty() {
        refused.push(field("roads", "holds no line with a `highway` cars drive"));
    }
    if refused.is_empty() {
        Ok(out)
    } else {
        Err(refused)
    }
}

struct Names<'a> {
    net: &'a Network,
    nodes: &'a [String],
}

impl Names<'_> {
    fn node(&self, row: &Row, name: &str) -> One<usize> {
        let id = row.text(name)?;
        (self.nodes.iter().position(|n| n == id))
            .ok_or_else(|| row.refuse(name, &format!("{id} is no junction of the roads")))
    }
    fn line<'r>(&self, row: &Row<'r>, name: &str) -> One<&'r str> {
        let id = row.text(name)?;
        if self.net.streets.iter().any(|s| s.line == id) {
            return Ok(id);
        }
        Err(row.refuse(name, &format!("{id} is no street line of the roads")))
    }
    fn turns(&self, node: usize, from: &str, to: &str) -> Vec<usize> {
        let line = |e: usize| self.net.streets[self.net.edges[e].street].line.as_str();
        (0..self.net.turns.len())
            .filter(|t| {
                let turn = &self.net.turns[*t];
                self.net.edges[turn.from].to == node
                    && line(turn.from) == from
                    && line(turn.to) == to
            })
            .collect()
    }
    fn movement(&self, node: usize, from: &str, to: &str) -> String {
        format!("{from} to {to} at {}", self.nodes[node])
    }
}

fn junctions(net: &Network, ground: &Ground, table: &[Row]) -> One<(Vec<String>, Vec<bool>)> {
    let mut names: Vec<Option<String>> = vec![None; net.nodes.len()];
    let mut signals = vec![false; net.nodes.len()];
    for row in table {
        let id = row.text("id")?;
        let lon_lat = row.place("at")?;
        let near = ground.metres(lon_lat).and_then(|p| {
            let off = |n: &usize| {
                let q = net.nodes[*n].at;
                (p[0] - q[0]).powi(2) + (p[1] - q[1]).powi(2)
            };
            (0..net.nodes.len())
                .filter(|n| net.nodes[*n].bend.is_none())
                .min_by(|a, b| off(a).total_cmp(&off(b)))
                .filter(|n| off(n) <= AT_NODE * AT_NODE)
        });
        let n = near.ok_or_else(|| row.refuse("at", "is where no street line ends"))?;
        if names.iter().flatten().any(|name| name == id) {
            return Err(row.refuse("id", &format!("{id} is given twice")));
        }
        if let Some(other) = names[n].replace(id.to_string()) {
            return Err(row.refuse("at", &format!("is already junction {other}")));
        }
        signals[n] = match row.row.get("signals") {
            None => false,
            Some(s) => (s.as_bool()).ok_or_else(|| row.refuse("signals", "is true or false"))?,
        };
        if signals[n] && net.boundary(n) {
            return Err(row.refuse("signals", &format!("{id} is an end of the roads")));
        }
    }
    let unnamed = |n: usize| {
        let lines: BTreeSet<&str> = (net.nodes[n].ends.iter())
            .map(|(s, _)| net.streets[*s].line.as_str())
            .collect();
        lines.into_iter().collect::<Vec<_>>().join("+")
    };
    let names = (names.into_iter().enumerate())
        .map(|(n, name)| name.unwrap_or_else(|| unnamed(n)))
        .collect();
    Ok((names, signals))
}

type Banned = BTreeSet<(usize, usize, usize)>;

fn restrictions(names: &Names, table: &[Row]) -> One<Banned> {
    let mut out = Banned::new();
    for row in table {
        let via = names.node(row, "via")?;
        let from = names.line(row, "from")?;
        let to = names.line(row, "to")?;
        let meets = |line: &str| -> Vec<usize> {
            (names.net.nodes[via].ends.iter())
                .map(|(s, _)| *s)
                .filter(|s| names.net.streets[*s].line == line)
                .collect()
        };
        for (name, line) in [("from", from), ("to", to)] {
            if meets(line).is_empty() {
                let what = format!("{line} doesn't meet junction {}", names.nodes[via]);
                return Err(row.refuse(name, &what));
            }
        }
        for a in meets(from) {
            out.extend(meets(to).into_iter().map(|b| (a, via, b)));
        }
    }
    Ok(out)
}

fn faults(names: &Names, found: Vec<Fault>) -> Vec<Value> {
    let line = |e: usize| names.net.streets[names.net.edges[e].street].line.as_str();
    (found.into_iter())
        .map(|f| match f {
            Fault::NoWayOut { node, edge } => refusal(
                format!(
                    "a lane of {} can't leave junction {}: no movement is left for it",
                    line(edge),
                    names.nodes[node]
                ),
                json!({"junction": names.nodes[node], "line": line(edge)}),
            ),
            Fault::NoRoute { edge } => refusal(
                format!(
                    "no route {} boundary edge {}",
                    if names.net.boundary(names.net.edges[edge].to) {
                        "reaches"
                    } else {
                        "leaves the roads from"
                    },
                    line(edge)
                ),
                json!({"edge": line(edge)}),
            ),
            Fault::Short { edge } => {
                let e = &names.net.edges[edge];
                let ends: Vec<&str> = ([e.from, e.to].into_iter())
                    .filter(|n| !names.net.boundary(*n))
                    .map(|n| match names.net.nodes[n].bend {
                        Some(_) => "its bend",
                        None => names.nodes[n].as_str(),
                    })
                    .collect();
                refusal(
                    format!(
                        "{} is too short for its vehicles to wait clear of those that turn at {}",
                        line(edge),
                        ends.join(" and ")
                    ),
                    json!({"junctions": ends, "line": line(edge)}),
                )
            }
        })
        .collect()
}

fn flicks(seconds: f64) -> i64 {
    (seconds * FLICKS).round() as i64
}

fn plans(names: &Names, signalled: &[bool], table: &[Row]) -> One<Vec<Signal>> {
    let mut given: BTreeMap<usize, Signal> = BTreeMap::new();
    for row in table {
        let node = names.node(row, "junction")?;
        let id = &names.nodes[node];
        if !signalled[node] {
            return Err(row.refuse("junction", &format!("{id} isn't tagged signals")));
        }
        let list = rows(
            row.row.get("phases"),
            "plans.phases",
            &["movements", "green", "amber", "all_red"],
        )?;
        if list.is_empty() || list.len() > MOST_PHASES {
            return Err(row.refuse("phases", &format!("holds 1 to {MOST_PHASES} phases")));
        }
        let mut phases = Vec::new();
        for p in &list {
            let mut turns = Vec::new();
            let pairs = p.row.get("movements").and_then(Value::as_array);
            for m in pairs.ok_or_else(|| p.refuse("movements", "lists [from line, to line]"))? {
                let (Some(from), Some(to)) = (
                    m.get(0).and_then(Value::as_str),
                    m.get(1).and_then(Value::as_str),
                ) else {
                    return Err(p.refuse("movements", "lists [from line, to line]"));
                };
                let found = names.turns(node, from, to);
                if found.is_empty() {
                    let what = format!("{} is no movement", names.movement(node, from, to));
                    return Err(p.refuse("movements", &what));
                }
                turns.extend(found);
            }
            let green = p.least("green", 0.0)?;
            if green == 0.0 {
                return Err(p.refuse("green", "is above 0 s"));
            }
            phases.push(Phase {
                turns,
                green: flicks(green),
                amber: flicks(p.least("amber", 0.0)?),
                red: flicks(p.least("all_red", 0.0)?),
            });
        }
        let plan = Signal {
            node,
            phases,
            inferred: false,
        };
        if given.insert(node, plan).is_some() {
            return Err(row.refuse("junction", &format!("{id} has a plan already")));
        }
    }
    let mut out = Vec::new();
    for node in (0..signalled.len()).filter(|n| signalled[*n]) {
        let signal = given
            .remove(&node)
            .unwrap_or_else(|| inferred(names.net, node));
        for (t, turn) in names.net.turns.iter().enumerate() {
            let (from, to) = (&names.net.edges[turn.from], &names.net.edges[turn.to]);
            if from.to == node && !signal.phases.iter().any(|p| p.turns.contains(&t)) {
                let line = |s: usize| names.net.streets[s].line.as_str();
                let what = names.movement(node, line(from.street), line(to.street));
                return Err(refusal(
                    format!("roads.plans lets {what} go in no phase"),
                    json!({"field": "roads/plans", "junction": names.nodes[node]}),
                ));
            }
        }
        out.push(signal);
    }
    Ok(out)
}

fn inferred(net: &Network, node: usize) -> Signal {
    let into = &net.nodes[node].into;
    let way = |e: usize| net.lanes[net.edges[e].lanes.start].path.last_way();
    let first = into.first().map_or([1.0, 0.0], |e| way(*e));
    let across = |e: usize| {
        let off = turned(first, way(e)).abs();
        off > std::f64::consts::FRAC_PI_4 && off < 3.0 * std::f64::consts::FRAC_PI_4
    };
    let phases = [false, true].map(|side| {
        let edges: Vec<usize> = (into.iter().copied())
            .filter(|e| across(*e) == side)
            .collect();
        let fastest = (edges.iter())
            .map(|e| net.streets[net.edges[*e].street].speed)
            .fold(0.0, f64::max);
        Phase {
            turns: edges
                .iter()
                .flat_map(|e| net.edges[*e].turns.clone())
                .collect(),
            green: flicks(INFERRED_GREEN),
            amber: flicks((fastest / (2.0 * USUAL.b)).ceil().max(LEAST_AMBER)),
            red: flicks(INFERRED_RED),
        }
    });
    Signal {
        node,
        phases: phases.into_iter().filter(|p| !p.turns.is_empty()).collect(),
        inferred: true,
    }
}

fn shares(names: &Names, table: &[Row]) -> One<Vec<f64>> {
    let net = names.net;
    let mut given: Vec<Option<f64>> = vec![None; net.turns.len()];
    for row in table {
        let node = names.node(row, "junction")?;
        let (from, to) = (names.line(row, "from")?, names.line(row, "to")?);
        let share = row.least("share", 0.0)?;
        let found = names.turns(node, from, to);
        if found.is_empty() {
            let what = format!("{} is no movement", names.movement(node, from, to));
            return Err(row.refuse("to", &what));
        }
        for t in &found {
            if given[*t].replace(share / found.len() as f64).is_some() {
                let what = format!("{} is given twice", names.movement(node, from, to));
                return Err(row.refuse("share", &what));
            }
        }
    }
    let mut out = vec![0.0; net.turns.len()];
    for e in net.edges.iter().filter(|e| !e.turns.is_empty()) {
        let line = &net.streets[e.street].line;
        let at = &names.nodes[e.to];
        let sum = (e.turns.clone().filter_map(|t| given[t])).fold(0.0, |all, share| all + share);
        let whole = if e.turns.len() == 1 && given[e.turns.start].is_none() {
            out[e.turns.start] = 1.0;
            continue;
        } else {
            (sum - 1.0).abs() <= 0.01
        };
        if !whole {
            return Err(refusal(
                format!("roads.shares of {line} at {at} sum to {sum}, not 1"),
                json!({"field": "roads/shares", "junction": at, "line": line}),
            ));
        }
        for t in e.turns.clone() {
            out[t] = given[t].unwrap_or(0.0) / sum;
        }
    }
    Ok(out)
}

struct Usual {
    headway: f64,
    a: f64,
    b: f64,
    gap: f64,
}

const USUAL: Usual = Usual {
    headway: 1.5,
    a: 1.0,
    b: 1.5,
    gap: 2.0,
};

fn classes(v: Option<&Value>) -> One<Vec<Class>> {
    let given = (v.and_then(Value::as_object))
        .filter(|c| !c.is_empty())
        .ok_or_else(|| field("classes", "names at least one class of vehicle"))?;
    let mut out = Vec::new();
    for (name, c) in given.iter().collect::<BTreeMap<_, _>>() {
        let bad = |what: &str| field(&format!("classes.{name}"), what);
        let c = c.as_object().ok_or_else(|| bad("is an object"))?;
        if let Some(k) =
            (c.keys()).find(|k| !["length", "v0_scale", "T", "a", "b", "s0"].contains(&k.as_str()))
        {
            return Err(bad(&format!("has no field {k}")));
        }
        let above = |k: &str, usual: Option<f64>| match c.get(k) {
            None => usual.ok_or_else(|| bad(&format!("gives {k}"))),
            Some(x) => (x.as_f64())
                .filter(|x| x.is_finite() && *x > 0.0)
                .ok_or_else(|| bad(&format!("gives {k} as a number above 0"))),
        };
        let length = above("length", None)?;
        out.push(Class {
            name: name.clone(),
            length,
            width: WIDTHS[usize::from(length > LONG_VEHICLE)],
            v0_scale: above("v0_scale", None)?,
            headway: above("T", Some(USUAL.headway))?,
            a: above("a", Some(USUAL.a))?,
            b: above("b", Some(USUAL.b))?,
            gap: above("s0", Some(USUAL.gap))?,
        });
    }
    Ok(out)
}

fn counts(names: &Names, classes: &[Class], table: &[Row]) -> One<Vec<Entry>> {
    let net = names.net;
    let mut out: BTreeMap<(usize, usize), Vec<Option<f64>>> = BTreeMap::new();
    for row in table {
        let line = names.line(row, "edge")?;
        let entries: Vec<usize> = (0..net.edges.len())
            .filter(|e| net.boundary(net.edges[*e].from))
            .filter(|e| net.streets[net.edges[*e].street].line == line)
            .collect();
        let [edge] = entries[..] else {
            let what = match entries.len() {
                0 => format!("{line} is no edge vehicles enter by"),
                _ => format!("{line} is entered at both ends"),
            };
            return Err(row.refuse("edge", &what));
        };
        let name = match row.row.get("class") {
            None => CAR,
            Some(_) => row.text("class")?,
        };
        let class = (classes.iter())
            .position(|c| c.name == name && name != STREETCAR)
            .ok_or_else(|| row.refuse("class", &format!("{name} is no class that drives in")))?;
        let from = row.least("from", 0.0)? / QUARTER;
        if from.fract() != 0.0 || from > 1e6 {
            return Err(row.refuse("from", &format!("is a multiple of {QUARTER} s")));
        }
        let held = out.entry((edge, class)).or_default();
        let at = from as usize;
        held.resize(held.len().max(at + 1), None);
        if held[at].replace(row.least("count", 0.0)?).is_some() {
            return Err(row.refuse("count", &format!("of {line} from then is given twice")));
        }
    }
    Ok((out.into_iter())
        .map(|((edge, class), counts)| Entry {
            edge,
            class,
            every: QUARTER,
            counts: counts.into_iter().map(Option::unwrap_or_default).collect(),
        })
        .collect())
}

struct Track {
    line: String,
    path: Path,
}

impl Track {
    fn under(&self, centre: &Path, [from, to]: [f64; 2]) -> Option<f64> {
        let run = [0.0, 0.25, 0.5, 0.75, 1.0]
            .map(|p| self.path.nearest(centre.at(from + p * (to - from))));
        let on =
            run.iter().all(|(off, _)| *off <= ON_TRACK) && run.windows(2).all(|w| w[0].1 < w[1].1);
        on.then_some(run[0].1)
    }

    fn runs_on(&self, street: &Street) -> bool {
        let long = street.centre.length();
        [[0.0, long], [long, 0.0]]
            .iter()
            .any(|way| self.under(&street.centre, *way).is_some())
    }
}

fn no_track(line: &str, what: &str) -> Value {
    refusal(
        format!("track {line} {what}"),
        json!({"field": "roads/transit/tracks", "track": line}),
    )
}

fn tracks(transit: Option<&Value>, ground: &Ground, given: &Given) -> One<Vec<Track>> {
    let Some(v) = transit else {
        return Ok(Vec::new());
    };
    let shapes = shapes_of(v.get("tracks"), "transit.tracks", given)?;
    let mut out = Vec::new();
    for line in &shapes.lines {
        for arc in &line.arcs {
            let placed: Option<Vec<[f64; 2]>> = (shapes.along(*arc).iter())
                .map(|p| ground.metres(*p))
                .collect();
            let path = (placed.map(Path::of).filter(|t| t.points.len() > 1))
                .ok_or_else(|| no_track(&line.key, "has no length on the map"))?;
            out.push(Track {
                line: line.key.clone(),
                path,
            });
        }
    }
    Ok(out)
}

fn along(net: &Network, track: &Track) -> Vec<usize> {
    let mut on: Vec<(f64, usize)> = (net.edges.iter().enumerate())
        .filter_map(|(i, e)| {
            let street = &net.streets[e.street];
            let [from, to] = street.part;
            let way = if e.forward { [from, to] } else { [to, from] };
            Some((track.under(&street.centre, way)?, i))
        })
        .collect();
    on.sort_by(|a, b| a.0.total_cmp(&b.0));
    on.into_iter().map(|(_, e)| e).collect()
}

fn kept(net: &Network, edges: &[usize]) -> Option<(usize, Vec<usize>)> {
    let mut chains: Vec<(usize, Vec<usize>)> = (net.edges[*edges.first()?].lanes.clone())
        .map(|l| (l, Vec::new()))
        .collect();
    for next in &edges[1..] {
        chains = (chains.into_iter())
            .filter_map(|(first, mut hops)| {
                let lane = hops.last().map_or(first, |c: &usize| net.connectors[*c].to);
                let on = (net.lanes[lane].out.clone())
                    .find(|c| net.lanes[net.connectors[*c].to].edge == *next)?;
                hops.push(on);
                Some((first, hops))
            })
            .collect();
    }
    chains.into_iter().next()
}

fn transit(
    v: Option<&Value>,
    tracks: &[Track],
    net: &Network,
    classes: &[Class],
    ground: &Ground,
    given: &Given,
) -> One<Vec<Route>> {
    let Some(v) = v else { return Ok(Vec::new()) };
    let fields = ["tracks", "stops", "headway", "timetable"];
    let named = (v.as_object()).ok_or_else(|| field("transit", "is an object"))?;
    if let Some(k) = named.keys().find(|k| !fields.contains(&k.as_str())) {
        return Err(field("transit", &format!("has no field {k}")));
    }
    let class = (classes.iter().position(|c| c.name == STREETCAR))
        .ok_or_else(|| field("classes", &format!("names {STREETCAR}, which transit runs")))?;
    let headway = match (v.get("headway"), v.get("timetable")) {
        (Some(h), None) => (h.as_f64())
            .filter(|h| h.is_finite() && *h > 0.0)
            .ok_or_else(|| field("transit.headway", "is a number of seconds above 0"))?,
        (None, Some(_)) => 0.0,
        _ => return Err(field("transit", "gives a headway or a timetable")),
    };
    let timetable = rows(v.get("timetable"), "transit.timetable", &["track", "time"])?;
    for row in &timetable {
        let track = row.text("track")?;
        if !tracks.iter().any(|t| t.line == track) {
            return Err(row.refuse("track", &format!("{track} is no track")));
        }
    }
    let mut routes = Vec::new();
    for track in tracks {
        let bad = |what: &str| no_track(&track.line, what);
        let edges = along(net, track);
        let whole = matches!((edges.first(), edges.last()), (Some(a), Some(b))
            if net.boundary(net.edges[*a].from) && net.boundary(net.edges[*b].to))
            && (edges.windows(2)).all(|w| net.edges[w[0]].to == net.edges[w[1]].from);
        if !whole {
            return Err(bad(
                "doesn't run along streets from one end of the roads to another",
            ));
        }
        let (lane, hops) = kept(net, &edges)
            .ok_or_else(|| bad("can't keep one lane through its junctions' movements"))?;
        let mut times = Vec::new();
        for row in &timetable {
            if row.text("track")? == track.line {
                times.push(row.least("time", 0.0)?);
            }
        }
        times.sort_by(f64::total_cmp);
        routes.push(Route {
            line: track.line.clone(),
            class,
            lane,
            hops,
            stops: Vec::new(),
            headway,
            times,
        });
    }
    let dt = given.step as f64 / FLICKS;
    for row in rows(
        v.get("stops"),
        "transit.stops",
        &["id", "track", "at", "dwell"],
    )? {
        let (id, track) = (row.text("id")?, row.text("track")?);
        let at =
            (ground.metres(row.place("at")?)).ok_or_else(|| row.refuse("at", "is off the map"))?;
        let dwell = row.least("dwell", dt)?;
        let mut best: Option<(f64, usize, usize, f64)> = None;
        for (r, route) in routes.iter().enumerate().filter(|(_, r)| r.line == track) {
            for lane in route.lanes(net) {
                let (off, along) = net.lanes[lane].path.nearest(at);
                if off <= NEAR_TRACK && best.is_none_or(|b| off < b.0) {
                    best = Some((off, r, lane, along));
                }
            }
        }
        let (_, r, lane, along) = best.ok_or_else(|| {
            let what = "a stop can't be in a junction or a tight bend";
            row.refuse(
                "at",
                &format!("{id} isn't on a lane of track {track}; {what}"),
            )
        })?;
        if lane == routes[r].lane && along < classes[class].length {
            return Err(row.refuse(
                "at",
                &format!("{id} is nearer the line's start than a streetcar's length"),
            ));
        }
        routes[r].stops.push(Stop {
            name: id.to_string(),
            lane,
            at: along,
            steps: (dwell / dt).round() as i64,
        });
    }
    for r in &mut routes {
        let order = r.lanes(net);
        let place = |s: &Stop| order.iter().position(|l| *l == s.lane);
        (r.stops).sort_by(|a, b| place(a).cmp(&place(b)).then(a.at.total_cmp(&b.at)));
    }
    Ok(routes)
}

fn runs(net: &Network, classes: &[Class], routes: &[Route]) -> Vec<Runs> {
    let with = |run: Option<Runs>, c: &Class| {
        let size = [c.length, c.width];
        let run = run.unwrap_or(Runs {
            shortest: size,
            longest: size,
            gap: 0.0,
        });
        Some(Runs {
            shortest: if size[0] < run.shortest[0] {
                size
            } else {
                run.shortest
            },
            longest: if size[0] > run.longest[0] {
                size
            } else {
                run.longest
            },
            gap: run.gap.max(c.gap),
        })
    };
    let drivers = (classes.iter())
        .filter(|c| c.name != STREETCAR)
        .fold(None, with);
    let mut out = vec![drivers; net.lanes.len() + net.connectors.len()];
    for r in routes {
        let hops = r.hops.iter().map(|c| net.lanes.len() + c);
        for path in r.lanes(net).into_iter().chain(hops) {
            out[path] = with(out[path], &classes[r.class]);
        }
    }
    out.into_iter().map(Option::unwrap_or_default).collect()
}

fn arrays(most: usize, given: &Given) -> One<[u32; 9]> {
    let mut out = [0; 9];
    for (i, (name, ty)) in ARRAYS.iter().enumerate() {
        let count = if i < 7 { most as u32 } else { 1 };
        let held = (given.write)(name).filter(|(_, n, t)| *n == count && t == ty);
        out[i] = held.map(|(offset, ..)| offset).ok_or_else(|| {
            refusal(
                format!("an item with roads writes {name}, {count} {ty}"),
                json!({"field": format!("writes/{name}")}),
            )
        })?;
    }
    Ok(out)
}

pub fn read(v: &Value, given: &Given) -> Result<Read, Vec<Value>> {
    let one = |r: Value| vec![r];
    let named = (v.as_object()).ok_or_else(|| one(field("roads", "is asked for in an object")))?;
    if let Some(k) = named.keys().find(|k| !FIELDS.contains(&k.as_str())) {
        return Err(one(refusal(
            format!("roads has no field {k}"),
            json!({"field": format!("roads/{k}")}),
        )));
    }
    let table = |name: &'static str, fields: &[&str]| rows(v.get(name), name, fields).map_err(one);
    let whole = |name: &str, usual: Option<u64>| match v.get(name) {
        None => usual.ok_or_else(|| one(field(name, "is a whole number"))),
        Some(n) => (n.as_u64()).ok_or_else(|| one(field(name, "is a whole number, 0 or more"))),
    };
    let ground = Ground::of(v, given.piece).map_err(one)?;
    let shapes = shapes_of(v.get("roads"), "roads", given).map_err(one)?;
    let classes = classes(v.get("classes")).map_err(one)?;
    let tracks = tracks(v.get("transit"), &ground, given).map_err(one)?;
    let mut streets = streets(&shapes, &ground)?;
    for street in &mut streets {
        let rides = tracks.iter().any(|t| t.runs_on(street));
        street.long = (classes.iter())
            .filter(|c| rides || c.name != STREETCAR)
            .fold(LEAST_LONG, |long, c| long.max(c.length));
    }
    let mut net = Network::met(streets);
    let (nodes, signalled) = junctions(
        &net,
        &ground,
        &table("junctions", &["id", "at", "signals"])?,
    )
    .map_err(one)?;
    let banned = restrictions(
        &Names {
            net: &net,
            nodes: &nodes,
        },
        &table("restrictions", &["from", "via", "to"])?,
    )
    .map_err(one)?;
    let found = net.connect(&|from, via, to| banned.contains(&(from, via, to)));
    let names = Names {
        net: &net,
        nodes: &nodes,
    };
    if !found.is_empty() {
        return Err(faults(&names, found));
    }
    let signals = plans(
        &names,
        &signalled,
        &table("plans", &["junction", "phases"])?,
    )
    .map_err(one)?;
    let shares = shares(
        &names,
        &table("shares", &["junction", "from", "to", "share"])?,
    )
    .map_err(one)?;
    let entries = counts(
        &names,
        &classes,
        &table("counts", &["edge", "from", "count", "class"])?,
    )
    .map_err(one)?;
    let mut routes =
        transit(v.get("transit"), &tracks, &net, &classes, &ground, given).map_err(one)?;
    let found = net.fit(&runs(&net, &classes, &routes));
    if !found.is_empty() {
        let names = Names {
            net: &net,
            nodes: &nodes,
        };
        return Err(faults(&names, found));
    }
    for stop in routes.iter_mut().flat_map(|r| &mut r.stops) {
        let long = net.lanes[stop.lane].path.length();
        stop.at = stop.at.max(INTO_LANE).min(long);
    }
    let most = whole("max_vehicles", Some(4096))?;
    if !(1..=MOST_VEHICLES).contains(&most) {
        return Err(one(field(
            "max_vehicles",
            &format!("is 1 to {MOST_VEHICLES}"),
        )));
    }
    let stuck_s = match v.get("stuck_s") {
        None => 180.0,
        Some(s) => (s.as_f64())
            .filter(|s| s.is_finite() && *s > 0.0)
            .ok_or_else(|| one(field("stuck_s", "is a number of seconds above 0")))?,
    };
    let traffic = Traffic {
        out: arrays(most as usize, given).map_err(one)?,
        seed: whole("seed", None)?,
        most: most as usize,
        step: given.step,
        unit: ground.unit,
        net,
        classes,
        signals,
        shares,
        entries,
        routes,
    };
    Ok(Read {
        traffic,
        names: nodes,
        stuck_s,
    })
}
