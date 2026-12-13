//! The graph canvas module (technical design: Canvas modules, the module table's `graph` row;
//! issue #388 lays R1's canvas out as canvas modules): each `graph@1` item's basic layered layout,
//! kept by its layout memory, one node per item, for what draws or checks its positions.

use deep_canvas::kinds::{Entry, Param, ParamType, Version};
use deep_canvas::registry::fields::{Closure, NOTHING};
use deep_canvas::registry::{Cost, Dependency, Manifest, Module, Range, Registrar, Semver};
use deep_canvas::schedule::core_ops::{Datum, Edit, Edits, Fields};
use deep_canvas::schedule::{OpError, Val, View};
use serde_json::{json, Value};

use crate::{layouts, read_graph, Refused};

/// The graph module: its manifest and its one register call.
pub fn module() -> Module {
    Module {
        manifest: manifest("graph"),
        register: |r| register(r, layout, Some(layout_cost)),
    }
}

/// A planted implementation of graph@1 (#399's `test-graph-tie-by-registration`): declared bit
/// and canonical, under its own name, whose layered layout breaks a tie by the order the item
/// lists its nodes in instead of by ID, so the kit's bit part fails it and a release build
/// refuses it.
pub fn tie_by_registration() -> Module {
    Module {
        manifest: manifest("graph.tie_by_registration"),
        register: |r| register(r, layout_as_listed, Some(layout_cost)),
    }
}

/// A planted implementation of graph@1 (#1417's `test-graph-layout-no-cost`): under its own
/// name, it lays out as the reference does but its `layout` declares no cost, so its
/// `over_budget` fixture is never warned and the kit fails it.
pub fn layout_no_cost() -> Module {
    Module {
        manifest: manifest("graph.layout_no_cost"),
        register: |r| register(r, layout, None),
    }
}

/// The layout's ns per row and doubling, rows being its graph's nodes and edges: reading them,
/// the ranks, the barycenter sweeps and the positions each pass over the rows, sorting them or
/// finding them by ID (#1417). A fit of `deep-graph layout`'s own time (`timed`) on layered
/// graphs of 100 to 10,000 nodes, where it reads 44 to 49 ns; what doesn't grow with the rows is
/// the operator's per-item term in `costs.json`, which the bench fits apart from this.
const NS_PER_ROW_DOUBLING: f64 = 46.0;

/// The layout's CPU time on an item on top of its per-item term, in ms: `rows · log2 rows`.
fn layout_cost(item: &Value) -> f64 {
    let count = |rows: &str| {
        item.pointer(&format!("/params/graph/{rows}"))
            .and_then(Value::as_array)
            .map_or(0.0, |a| a.len() as f64)
    };
    let rows = count("nodes") + count("edges");
    NS_PER_ROW_DOUBLING * rows * deep_canvas::ops::log2(rows.max(2.0)) / 1e6
}

fn manifest(implementation: &str) -> Manifest {
    Manifest {
        name: "graph".into(),
        version: Semver {
            major: 1,
            minor: 0,
            patch: 0,
        },
        core: Range::parse("*").expect("a range"),
        depends_on: [
            (
                "marks2d".to_string(),
                Dependency {
                    range: Range::parse("^1").expect("a range"),
                    optional: false,
                },
            ),
            (
                "motion".to_string(),
                Dependency {
                    range: Range::parse("^1").expect("a range"),
                    optional: true,
                },
            ),
        ]
        .into_iter()
        .collect(),
        feature: "graph".into(),
        license: "Apache-2.0".into(),
        implements: "graph@1".into(),
        implementation: deep_canvas::registry::Implementation::reference(
            implementation,
            deep_canvas::registry::Semver::parse("1.0.0").expect("a version"),
        ),
    }
}

fn register(
    r: &mut Registrar,
    layout: fn(&mut View<'_>) -> Result<(), OpError>,
    cost: Option<Cost>,
) {
    // #494: the kind (Graph and layout memory `graph@1`), so a document's graph is kept and a
    // match morph pairs its nodes by key; it draws as its laid-out nodes' boxes.
    // Each field with the forms its reader takes (#1973): `read_graph`, `read_layout` (which
    // reads `spacing`'s fields only from an object), `read_memory`, and `groups` as `place` reads
    // it.
    let field = |(name, form): (&'static str, &'static str)| Param {
        name,
        ty: ParamType::Json(form),
        unit: "",
        default: Value::Null,
        min: None,
        max: None,
        minor: 0,
        module: "",
        operator: "",
    };
    r.kind(
        Entry {
            family: "",
            name: "graph",
            versions: vec![Version {
                major: 1,
                minor: 0,
                params: [
                    (
                        "graph",
                        "{nodes: [{id: ID, w: u, h: u, group?: ID, item?: item ID, ports?: {name → [x, y]}, kind?: junction | null}], edges: [{id: ID, a: node ID, b: node ID, min_len?: u16, a_port?: name, b_port?: name}]}",
                    ),
                    (
                        "layout",
                        "{algo: name | {name → {iterations?: u16, rings?}}, direction?: down | right, seed: u64, spacing?, sets?: [[node ID]], mix?: {from: ID, to: ID, at: 0..1}} (algo: a graph.layout@1 entry, alone or with its fields; spacing: {node, rank, edge} in u; sets: node lists a provider reads in order; a layout that mixes takes no algo or seed)",
                    ),
                    ("memory", "{node ID → [rank: u32, order: u32, x: u, y: u]}"),
                    ("groups", "box | none"),
                    (
                        "layouts",
                        "{layout ID → {algo: name | {name → {iterations?: u16, rings?}}, seed: u64, memory?}} (each as the layout field reads it, with a memory of its own)",
                    ),
                    ("route", "{mode?: name, clearance?: u, crossing?: hop}"),
                    (
                        "flow",
                        "{unit: text, scale: u, tolerance?: f64, store?: {ID → f64}} (scale in u per unit, or m per unit for a flow.flow3d ribbon; with it, each node is as tall as its larger flow and each edge a band value × scale wide)",
                    ),
                ]
                .into_iter()
                .map(field)
                .collect(),
            }],
            migrations: Vec::new(),
        },
        &[],
        "path@1",
    )
    .drawn(drawn)
    .described("nodes and edges laid out in ranks, with positions kept in layout memory between edits")
    .closes(
        "graph.nodes.kind",
        Closure::closed(
            "draw_path",
            "a node needs a mark of its own other than its item or a junction's dot",
            NOTHING,
        ),
    )
    .closes(
        "route.crossing",
        Closure::closed(
            "draw_path",
            "two crossing wires need a mark other than a hop",
            NOTHING,
        ),
    );
    r.registry(layouts::registry());
    for (name, since, description) in layouts::OWN {
        r.entry(
            layouts::REGISTRY,
            name,
            layouts::own(name, description),
            since,
        );
    }
    r.array("graph.layout", "memory", "item", "geometry", "items");
    let op = r
        .operator("layout", "items", &["core.fields"], &["graph.layout"])
        .applies(is_graph)
        .run(layout)
        .fixed_blocks(16);
    if let Some(cost) = cost {
        op.cost(cost);
    }
    r.contribution(
        "graph.bands",
        "fields",
        "item",
        "geometry",
        "items",
        "core.fields",
    );
    r.operator(
        "bands",
        "items",
        &["self", "motion.fields"],
        &["graph.bands"],
    )
    .applies(is_flow)
    .run(bands);
    r.code(
        "layout.relayout_needed",
        "A graph its layout memory no longer holds: a node it lacks, or an edge its ranks break.",
        "Take the full relayout offered beside the kept picture, or remove what moved.",
        false,
    );
    r.fixture("layered", board(), None).sidecar(json!({
        // It draws only its nodes' boxes (#494), so its fixture is checked, not compared as pixels.
        "checks": [{"kind": "document.validate"}],
        "oracles": ["analytic"],
        "codes": ["unknown_kind"],
    }));
    let mut flows = board();
    flows["title"] = json!("Flows");
    flows["items"]["flow"]["params"]["flow"] = json!({"unit": "W", "scale": 2});
    for (edge, value) in [4, 3, 1, 3].into_iter().enumerate() {
        flows["items"]["flow"]["params"]["graph"]["edges"][edge]["value"] = json!(value);
    }
    r.fixture("flows", flows, None).sidecar(json!({
        "checks": [{"kind": "document.validate"}],
        "oracles": ["analytic"],
        "codes": ["unknown_kind"],
    }));
    // #399: a parent's two children tie in their rank, listed out of ID order, so only a layout
    // that breaks the tie by ID places them as the reference does.
    r.fixture("tie", tie_board(), None).sidecar(json!({
        "checks": [{"kind": "document.validate"}],
        "oracles": ["analytic"],
        "codes": [],
    }));
    r.fixture("fixed-blocks", tiles_board(), None)
        .sidecar(json!({
            "checks": [{"kind": "document.validate"}],
            "oracles": ["analytic"],
            "codes": [],
        }));
    // #1417: a graph whose layout alone passes the frame's CPU, warned at check and still shown.
    r.fixture("over_budget", over_budget_board(), None)
        .sidecar(json!({
            "checks": [{"kind": "document.validate"}],
            "oracles": ["analytic"],
            "codes": ["over_budget"],
        }));
}

/// What a graph item draws as (#494): one `path@1` of its laid-out nodes' boxes, in its own
/// space, in ink outlines.
fn drawn(params: &Value) -> Value {
    let mut d = String::new();
    let flow = crate::flow::path(params);
    if let Some(bands) = &flow {
        d = bands.clone().unwrap_or_default();
    } else if let Some(wires) = crate::wired::wired(params) {
        d = wires;
    } else if let Ok((_, view)) = crate::view::place(params, [0.0, 0.0]) {
        for [x, y, w, h] in view.nodes.values() {
            d.push_str(&format!(
                "M{x} {y} L{} {y} L{} {} L{x} {} Z ",
                x + w,
                x + w,
                y + h,
                y + h
            ));
        }
    }
    let mut out = params.as_object().cloned().unwrap_or_default();
    out.insert(
        "d".into(),
        json!(if d.is_empty() {
            "M0 0".to_string()
        } else {
            d.trim_end().to_string()
        }),
    );
    let paint = match flow {
        Some(_) => {
            out.insert("ends".into(), json!({"start": "none", "end": "none"}));
            json!({"fill": {"role": "accent"}, "stroke": {"role": "ink", "width": 1}})
        }
        None => json!({"stroke": {"role": "ink", "width": 2}}),
    };
    out.insert("paint".into(), paint);
    Value::Object(out)
}

fn is_graph(_: &Value, _: &str, item: &Value) -> bool {
    item.get("kind").and_then(Value::as_str) == Some("graph@1")
}

fn is_flow(doc: &Value, id: &str, item: &Value) -> bool {
    is_graph(doc, id, item) && item.pointer("/params/flow").is_some_and(Value::is_object)
}

fn bands(v: &mut View<'_>) -> Result<(), OpError> {
    let item = v.item()?.clone();
    let item = match v.typed::<Edits>("motion.fields")? {
        Some(edits) => edits.applied(&item),
        None => item,
    };
    let d = match crate::flow::path(&item["params"]) {
        Some(Ok(d)) => d,
        _ => "M0 0".to_string(),
    };
    v.write(
        "graph.bands",
        Val::typed(Edits(vec![Edit {
            add: false,
            path: vec!["params".into(), "d".into()],
            value: Datum::Text(d),
        }])),
    )
}

fn refused(id: &str, r: Refused) -> OpError {
    let code = if r.code == "bad_input" {
        "bad_doc"
    } else {
        r.code
    };
    match r.code {
        "layout.relayout_needed" => OpError::new(code, format!("items/{id}/params/memory")),
        _ => OpError::new(code, format!("items/{id}/params")),
    }
}

fn layout(v: &mut View<'_>) -> Result<(), OpError> {
    layout_with(v, false)
}

/// The planted layout: a fresh layout reads the nodes in the order the item lists them.
fn layout_as_listed(v: &mut View<'_>) -> Result<(), OpError> {
    layout_with(v, true)
}

/// The item's layout memory: laid out afresh, or kept as its memory says.
fn layout_with(v: &mut View<'_>, as_listed: bool) -> Result<(), OpError> {
    let fields = v
        .typed::<Fields>("core.fields")?
        .ok_or_else(|| OpError::new("input_missing", v.path()))?
        .to_json();
    let id = v.id().unwrap_or_default().to_string();
    let params = &fields["params"];
    let mut graph = read_graph(&params["graph"]).map_err(|r| refused(&id, r))?;
    if as_listed && params.get("memory").is_none_or(Value::is_null) {
        let listed: Vec<&str> = params["graph"]["nodes"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|n| n["id"].as_str())
            .collect();
        graph
            .nodes
            .sort_by_key(|n| listed.iter().position(|l| *l == n.id));
    }
    let unsplit = std::cell::RefCell::new(None);
    let tiled = crate::view::placed_tiled(&graph, params, (false, true), &|tiles, weight| match v
        .fixed_blocks(tiles, |range| range.map(weight).collect())
    {
        Ok(blocks) => {
            let total = blocks.sum(|weight| *weight);
            (blocks.rows, total)
        }
        Err(e) => {
            unsplit.replace(Some(e));
            (vec![0.0; tiles], 0.0)
        }
    });
    if let Some(e) = unsplit.into_inner() {
        return Err(e);
    }
    let memory = tiled.map_err(|r| refused(&id, r))?.memory;
    v.write("graph.layout", Val::typed(memory))
}

fn board() -> Value {
    let node = |id: &str| json!({"id": id, "w": 64, "h": 32});
    json!({
        "format": 1, "profile": "board", "seed": 388, "title": "Flow", "requires": {"modules": {"graph": "^1"}},
        "description": "Four steps and their edges laid out in layers: the graph module's fixture.",
        "size": [320, 240],
        "items": {
            "flow": {"id": "flow", "kind": "graph@1", "name": "Flow", "order": "a0",
                     "params": {
                         "graph": {"nodes": [node("plan"), node("build"), node("test"), node("ship")],
                                   "edges": [{"id": "e1", "a": "plan", "b": "build"},
                                             {"id": "e2", "a": "build", "b": "test"},
                                             {"id": "e3", "a": "plan", "b": "test"},
                                             {"id": "e4", "a": "test", "b": "ship"}]},
                         "layout": {"algo": "layered", "seed": 388, "spacing": {"rank": 48}}}},
            "cap": {"id": "cap", "kind": "text@1", "name": "Caption", "order": "a1",
                    "params": {"text": "Flow", "font": "body", "size": 13, "box": {"w": 160, "h": 20}},
                    "at": {"pos": [16, 200, 0]}}
        }
    })
}

/// 15,000 steps in 150 ranks of 100, each fed from the step above it, on a board with no budget
/// class: the layout's declared cost (about 20 ms) passes the 16 ms frame.
fn over_budget_board() -> Value {
    let mut nodes = Vec::new();
    let mut edges = Vec::new();
    for r in 0..150 {
        for j in 0..100 {
            nodes.push(json!({"id": format!("v{r}x{j}"), "w": 40, "h": 30}));
            if r > 0 {
                edges.push(json!({"id": format!("e{r}x{j}"), "a": format!("v{}x{j}", r - 1), "b": format!("v{r}x{j}")}));
            }
        }
    }
    json!({
        "format": 1, "profile": "board", "seed": 1417, "title": "Big flow", "requires": {"modules": {"graph": "^1"}},
        "description": "Fifteen thousand steps laid out in layers past the frame's CPU: the graph module's over_budget fixture.",
        "size": [320, 240],
        "items": {
            "flow": {"id": "flow", "kind": "graph@1", "name": "Big flow", "order": "a0",
                     "params": {
                         "graph": {"nodes": nodes, "edges": edges},
                         "layout": {"algo": "layered", "seed": 1417, "spacing": {"rank": 48}}}}
        }
    })
}

fn tie_board() -> Value {
    let node = |id: &str| json!({"id": id, "w": 64, "h": 32});
    json!({
        "format": 1, "profile": "board", "seed": 399, "title": "Tie", "requires": {"modules": {"graph": "^1"}},
        "description": "A root and its two children, listed right before left: the graph module's tie fixture.",
        "size": [320, 240],
        "items": {
            "tree": {"id": "tree", "kind": "graph@1", "name": "Tree", "order": "a0",
                     "params": {
                         "graph": {"nodes": [node("root"), node("right"), node("left")],
                                   "edges": [{"id": "e1", "a": "root", "b": "right"},
                                             {"id": "e2", "a": "root", "b": "left"}]},
                         "layout": {"algo": "layered", "seed": 399, "spacing": {"rank": 48}}}}
        }
    })
}

fn tiles_board() -> Value {
    let leaves: Vec<Value> = (1..=32)
        .map(|k| json!({"id": format!("leaf{k:02}"), "w": 8, "h": 8, "size": f64::from(k) / 10.0}))
        .collect();
    json!({
        "format": 1, "profile": "board", "seed": 212, "title": "Tiles", "requires": {"modules": {"graph": "^1"}},
        "description": "Thirty-two leaves of sizes 0.1 to 3.2 tiling one box: the graph module's fixed-blocks fixture.",
        "size": [320, 240],
        "items": {
            "tiles": {"id": "tiles", "kind": "graph@1", "name": "Tiles", "order": "a0",
                      "params": {
                          "graph": {"nodes": leaves, "edges": []},
                          "layout": {"algo": "treemap", "seed": 212, "box": [16, 16, 288, 208]}}}
        }
    })
}
