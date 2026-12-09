//! The effects canvas module (technical design: Canvas modules, the module table's effects row),
//! registered through the registry and seal (#305): its manifest and the passes its shipped
//! operators add to the frame, glow into the bloom place and the rest into the effects chain.

use deep_canvas::kinds::{Entry, Param, ParamType, Version};
use deep_canvas::refs::{kind as names, Decl, Holds};
use deep_canvas::registry::{
    Dependency, Manifest, Module, Raised, Range, Registrar, Semver, Services,
};
use serde_json::{json, Map, Value};

use crate::audit;
use crate::check;
use crate::fx::Named;
use crate::graph::{self, Class, Kind, Origin};
use crate::source::FrontEnd;

pub const GRID: &str = "effects.grid";
pub const SHADOW: &str = "effects.shadow";
pub const SPARKS: &str = "effects.particles";
/// #462: a look's strokes on surfaces, drawn before the particles.
pub const STROKES: &str = "effects.strokes";
pub const OUTLINE: &str = "effects.outline";
pub const EDGES: &str = "effects.edges";
pub const GLOW: &str = "effects.glow";
/// #508: the film effects' emission passes, after the particles, and a plume's haze, the last
/// pass before the flare: display only, so nothing that feeds a check runs after it.
pub const WAVE_FIELD: &str = "effects.wave_field";
pub const ARC: &str = "effects.arc";
pub const HAZE: &str = "effects.haze";
/// #508: the copy of the chain's color a check reads back, where the document's operators read it.
pub const CHECKS: &str = "effects.checks";

/// The passes the shipped operators run as, each timed in the frame under its name, and the place
/// each goes into, in frame order: glow's whole chain is one pass in the bloom place.
pub const PASSES: &[(&str, &str)] = &[
    (GRID, "effects"),
    (SHADOW, "effects"),
    (STROKES, "effects"),
    (EDGES, "effects"),
    (SPARKS, "effects"),
    (WAVE_FIELD, "effects"),
    (ARC, "effects"),
    (OUTLINE, "effects"),
    (CHECKS, "effects"),
    (GLOW, "bloom"),
    (HAZE, "bloom"),
];

fn manifest() -> Manifest {
    Manifest {
        name: "effects".into(),
        version: Semver {
            major: 1,
            minor: 0,
            patch: 0,
        },
        core: Range::parse("*").expect("a range"),
        depends_on: [(
            "scene3d".to_string(),
            Dependency {
                range: Range::parse("^1").expect("a range"),
                // Its operators reach scene3d's GPU registry entries through the core's
                // registries, so a build without scene3d holds effects (#485).
                optional: true,
            },
        )]
        .into_iter()
        .collect(),
        feature: "effects".into(),
        license: "Apache-2.0".into(),
        implements: "effects@1".into(),
        implementation: deep_canvas::registry::Implementation::reference(
            "effects",
            deep_canvas::registry::Semver::parse("1.0.0").expect("a version"),
        ),
    }
}

/// The effects module.
pub fn module() -> Module {
    Module {
        manifest: manifest(),
        register,
    }
}

/// #2085's planted twin: the module with an operator check that trusts a compute write's index,
/// #429's wrong program for its write rule, so the kit's planted `scattered-write` stops raising
/// `operator_kind_rule`.
pub fn trusts_write_index() -> Module {
    Module {
        manifest: manifest(),
        register: |r| register_with(r, trusting_rule),
    }
}

/// The three operator kinds as items of their writer's layer (GPU operator): `gpu.material@1`,
/// `gpu.pass@1` and `gpu.compute@1`, the operator's fields in `params`.
pub const OPERATOR_KINDS: [(&str, &str); 3] = [
    ("material", "gpu.material@1"),
    ("pass", "gpu.pass@1"),
    ("compute", "gpu.compute@1"),
];

/// An operator item's fields (GPU operator: Fields), every one structured, which the operator
/// check reads, each with the forms `graph::read` takes for it (#1973), the same for all three
/// kinds.
const NO_FRONT_END: &str = "this build lends the effects module no source front end";

const OPERATOR_FIELDS: &[(&str, &str)] = &[
    ("about", "string ≤ 400 (chars)"),
    (
        "inputs",
        "{name → {type, unit?, range?: [min, max], default?, from}} (from: t | time | seed | {param | channel | texture | texture3d | storage | phase | role | column | attribute | time | seed})",
    ),
    ("steps", "{step ID → {op: <name>@<major>, args?, when?: step ID}} ≤ 256"),
    ("source", "{wgsl: asset ID}"),
    (
        "outputs",
        "{name → step ID | number | bool | [number | bool] | {from | texture | texture3d | storage | readback | instances}} (blend: replace | over | add | multiply | screen)",
    ),
    ("determinism", "exact | same_machine | live_only"),
    ("cost", "{ns_per_px | ns_per_element: f32}"),
    ("resolution", "full | half | quarter | {of: <input>, scale: ratio}"),
    ("fallback", "none | look"),
    ("uses", "[<operator>@<major>]"),
    ("origin", "shipped | pack | composed"),
    ("chain", "effects | finish"),
    ("order", "key (fractional)"),
    ("applies_to", "view | collection"),
    ("elements", "u32 ≤ 1048576 | {from: <op>.<output>, max: u32 ≤ 1048576}"),
    ("workgroup", "64 | 128 | 256 | [8, 8] | [16, 16]"),
    ("after", "[operator ID]"),
    // Whether a pixel-wise pass may fuse with its neighbours (#432: pass fusion).
    ("fuse", "pixel_wise | none"),
    ("offset_max", "m"),
    ("light", "<response>@<major> | {steps, outputs: {radiance: step ID}}"),
    ("ambient", "<response>@<major> | {steps, outputs: {radiance: step ID}}"),
];

fn operator_entry(name: &'static str) -> Entry {
    Entry {
        family: "gpu",
        name,
        versions: vec![Version {
            major: 1,
            minor: 0,
            params: OPERATOR_FIELDS
                .iter()
                .map(|&(field, form)| Param {
                    name: field,
                    ty: ParamType::Json(form),
                    unit: "",
                    default: Value::Null,
                    min: None,
                    max: None,
                    minor: 0,
                    module: "",
                    operator: "",
                })
                .collect(),
        }],
        migrations: Vec::new(),
    }
}

const PAINT_FIELDS: [(&str, &str); 5] = [
    ("onto", "[item ID]"),
    ("density", "px per m"),
    ("size", "2048 | 4096"),
    ("stamps", "{list: <logic>.occurrences, kind}"),
    ("shapes", "[shape name]"),
];

fn paint_entry() -> Entry {
    Entry {
        family: "paint",
        name: "layer",
        versions: vec![Version {
            major: 1,
            minor: 0,
            params: PAINT_FIELDS
                .iter()
                .map(|&(field, form)| Param {
                    name: field,
                    ty: ParamType::Json(form),
                    unit: "",
                    default: Value::Null,
                    min: None,
                    max: None,
                    minor: 0,
                    module: "",
                    operator: "",
                })
                .collect(),
        }],
        migrations: Vec::new(),
    }
}

/// An operator item as the operator check reads it: its ID, its kind and its params' fields.
pub fn operator_of(id: &str, item: &Value) -> Option<Value> {
    let kind = OPERATOR_KINDS
        .iter()
        .find(|(_, k)| item["kind"].as_str() == Some(*k))?
        .0;
    let mut op = item["params"].as_object().cloned().unwrap_or_default();
    op.retain(|_, v| !v.is_null());
    op.insert("id".into(), json!(id));
    op.insert("kind".into(), json!(kind));
    Some(Value::Object(op))
}

fn raised(code: &'static str, path: String, what: String) -> Raised {
    Raised {
        actual: None,
        code,
        severity: "error",
        path,
        what,
        fix_ops: None,
    }
}

/// #449's rule over a particles@1 item: its count against its class's cap (Particles
/// `particles@1`: `count`), refused at check, naming the item, its count and the cap.
fn particles_rule(doc: &Value, id: &str, item: &Value) -> Vec<Raised> {
    crate::particles::rule::count(doc, id, item, None)
        .map(|r| raised(r.code, r.path, r.what))
        .into_iter()
        .collect()
}

/// #508's rule over an effect@1 item of a film kind (Effect: params per kind, each with a range).
fn effect_rule(doc: &Value, id: &str, item: &Value) -> Vec<Raised> {
    crate::effect::refusals(doc, id, item)
        .into_iter()
        .map(|r| raised(r.code, r.path, r.what))
        .collect()
}

/// The document's check over an operator item: the whole operator check (nothing runs before it
/// passes), its budget class's operator kinds (Operator budgets by class: a core view runs
/// shipped operators only, a data view passes and compute), and every check input whose probe
/// reads it: a check whose result holds on any machine reads only an exact operator.
fn operator_rule(doc: &Value, id: &str, item: &Value, services: &Services) -> Vec<Raised> {
    rule_with(doc, id, item, check::CheckOptions::default(), services)
}

/// [`operator_rule`] with #2085's planted check, which trusts a compute write's index.
fn trusting_rule(doc: &Value, id: &str, item: &Value, services: &Services) -> Vec<Raised> {
    let options = check::CheckOptions {
        trusts_index: true,
        ..Default::default()
    };
    rule_with(doc, id, item, options, services)
}

fn rule_with(
    doc: &Value,
    id: &str,
    item: &Value,
    mut options: check::CheckOptions,
    services: &Services,
) -> Vec<Raised> {
    let Some(op) = operator_of(id, item) else {
        return Vec::new();
    };
    let front = services.get::<FrontEnd>();
    options.table = front.and_then(|f| (f.op_table)());
    let source = |why: &str| {
        vec![raised(
            "operator_source",
            format!("items/{id}/params/source"),
            why.into(),
        )]
    };
    let op = match crate::source::asset(&op).map(|(_, sha)| (front, sha)) {
        None => op,
        Some((None, _)) => return source(NO_FRONT_END),
        Some((Some(f), sha)) => match (f.read)(sha) {
            None => return source("the source asset isn't in the store"),
            Some(text) => match (f.lower)(&op, &text, &options.source) {
                Ok(l) => l.op,
                Err(issues) => {
                    return issues
                        .into_iter()
                        .map(|i| {
                            raised(
                                i.code,
                                format!("items/{id}/params/source"),
                                i.to_json().to_string(),
                            )
                        })
                        .collect()
                }
            },
        },
    };
    let at = |p: &str| format!("items/{id}/params/{p}");
    let checked = match graph::read(&op).and_then(|o| check::check_with(&o, options)) {
        Ok(c) => c,
        Err(issues) => {
            return issues
                .into_iter()
                .map(|i| {
                    let path = match (&i.step, &i.path) {
                        (Some(s), _) => at(&format!("steps/{s}")),
                        (None, Some(p)) => at(p),
                        (None, None) => format!("items/{id}"),
                    };
                    raised(i.code, path, i.message)
                })
                .collect();
        }
    };
    let mut out = Vec::new();
    let class = doc["budget"]["class"].as_str().unwrap_or("figure");
    let allowed: &[Kind] = match class {
        "core_view" => &[],
        "data_view" => &[Kind::Pass, Kind::Compute],
        _ => &[Kind::Material, Kind::Pass, Kind::Compute],
    };
    if checked.op.origin != Origin::Shipped && !allowed.contains(&checked.op.kind) {
        out.push(raised(
            "operator_budget_class",
            format!("items/{id}"),
            format!(
                "{id}: a composed {} operator can't run in a {class}, which runs {}",
                checked.op.kind.name(),
                if allowed.is_empty() {
                    "shipped operators only".to_string()
                } else {
                    "pass and compute operators".to_string()
                }
            ),
        ));
    }
    out.extend(binding_rules(doc, id, &checked.op));
    // #483: what an operator's outputs hold counts in the class's operator storage (Operator
    // budgets by class), its own and the document's together, the largest named.
    let cap_mb: u64 = match class {
        "core_view" => 8,
        "figure" => 32,
        "data_view" | "work_product" => 64,
        _ => 128,
    };
    let held = |o: &graph::Operator| -> u64 {
        o.storage
            .values()
            .map(|s| u64::from(s.count) * 4)
            .sum::<u64>()
            + o.textures.values().map(graph::TexOut::bytes).sum::<u64>()
    };
    let own = held(&checked.op);
    let all: Vec<(String, u64)> = doc["items"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(k, v)| {
            let o = graph::read(&operator_of(k, v)?).ok()?;
            Some((k.clone(), held(&o)))
        })
        .collect();
    let total: u64 = all.iter().map(|(_, b)| b).sum();
    let largest = all
        .iter()
        .max_by_key(|(k, b)| (*b, std::cmp::Reverse(k.clone())))
        .map(|(k, _)| k.as_str());
    if own > cap_mb << 20 || (total > cap_mb << 20 && largest == Some(id)) {
        out.push(raised(
            "over_budget",
            format!("items/{id}/params/outputs"),
            format!(
                "{id}: its outputs hold {:.1} MB ({:.1} MB with the document's other operators), past the {class} class's {cap_mb} MB of operator storage",
                own as f64 / f64::from(1u32 << 20),
                total as f64 / f64::from(1u32 << 20)
            ),
        ));
    }
    let probe = format!("items/{id}/outputs/");
    for (cid, c) in doc["checks"].as_object().into_iter().flatten() {
        let reads = c["probe"].as_str().is_some_and(|p| p.starts_with(&probe));
        if reads && c["machines"] == "any" && checked.class != Class::Exact {
            out.push(raised(
                "not_exact",
                format!("checks/{cid}/probe"),
                format!(
                    "check {cid} holds on any machine but reads {id}, which is {}: only an exact operator read back may feed it",
                    checked.class.name()
                ),
            ));
        }
    }
    out
}

/// #431: `backdrop` reads the opaque scene's copy, which only a see-through part's material
/// (alpha_mode blend or transmission above 0) has, and `shadow_filter` runs only in a see-through
/// part's shadow passes under `shadow: colored`; #486: a lobe output only on a material that has
/// its lobe. Each material that names the operator elsewhere is refused, naming the step or the
/// output and the material.
fn binding_rules(doc: &Value, id: &str, op: &graph::Operator) -> Vec<Raised> {
    let mut out = Vec::new();
    if op.kind != Kind::Material {
        return out;
    }
    let at = |p: &str| format!("items/{id}/params/{p}");
    let reads = backdrop_step(&op.steps);
    let filters = op.outputs.contains_key("shadow_filter");
    for (mid, m) in doc["items"].as_object().into_iter().flatten() {
        let p = &m["params"];
        if m["kind"] != "material@1" || p["op"].as_str() != Some(id) {
            continue;
        }
        let blend = p["alpha_mode"] == "blend";
        let see_through = blend || p["transmission"].as_f64().is_some_and(|t| t > 0.0);
        if let (Some(step), false) = (&reads, see_through) {
            out.push(raised(
                "operator_kind_rule",
                at(&format!("steps/{step}")),
                format!("{id}'s step {step} reads the backdrop, which only a see-through part's material has: {mid} is neither alpha_mode blend nor transmission above 0"),
            ));
        }
        if filters && !(see_through && p["shadow"] == "colored") {
            out.push(raised(
                "operator_kind_rule",
                at("outputs/shadow_filter"),
                format!("{id}'s output shadow_filter runs only in a see-through part's shadow passes under shadow: colored, and material {mid} isn't one"),
            ));
        }
        // #486: a lobe output replaces a lobe the material has; it never turns one on.
        for name in op.outputs.keys() {
            if let Some(field) = deep_canvas_scene3d::gpu::lacks(doc, mid, name) {
                let off = if field == "specular_color" {
                    "white"
                } else {
                    "0"
                };
                out.push(raised(
                    "operator_kind_rule",
                    at(&format!("outputs/{name}")),
                    format!("{id}'s output {name} replaces a lobe material {mid} lacks: its {field} is {off}, and no channel, driver, control or variant moves it"),
                ));
            }
        }
    }
    out
}

/// Every material binding a document's operators break (#431's backdrop and shadow_filter
/// rules), as issues: `{code, severity, path, step, what}`. A view that draws without the
/// document's whole check still refuses these.
pub fn binding_refusals(doc: &Value) -> Vec<Value> {
    let mut out = Vec::new();
    for (id, item) in doc["items"].as_object().into_iter().flatten() {
        let Some(o) = operator_of(id, item).and_then(|v| graph::read(&v).ok()) else {
            continue;
        };
        for r in binding_rules(doc, id, &o) {
            let mut i =
                json!({"code": r.code, "severity": r.severity, "path": r.path, "what": r.what});
            if let Some((_, step)) = r.path.split_once("/params/steps/") {
                i["step"] = json!(step);
            }
            out.push(i);
        }
    }
    out
}

/// Whether any operator of `doc` reads the core's target `output` (#431: velocity and emission
/// are built only while one does).
pub fn reads_core(doc: &Value, output: &str) -> bool {
    doc["items"]
        .as_object()
        .into_iter()
        .flatten()
        .any(|(_, item)| {
            OPERATOR_KINDS.iter().any(|(_, k)| item["kind"] == *k)
                && item["params"]["inputs"]
                    .as_object()
                    .into_iter()
                    .flatten()
                    .any(|(_, i)| {
                        let t = &i["from"]["texture"];
                        let t = t.get("target").unwrap_or(t);
                        t["op"] == "core" && t["output"] == output
                    })
        })
}

/// The first step, in any body, that reads the backdrop (#431).
pub fn backdrop_step(steps: &std::collections::BTreeMap<String, graph::Step>) -> Option<String> {
    steps.iter().find_map(|(id, s)| {
        if s.op == "backdrop@1" {
            return Some(id.clone());
        }
        s.body.as_ref().and_then(|b| backdrop_step(&b.steps))
    })
}

/// What a group's pass may read: its target, never another writer's layer or an earlier frame.
fn reads_only_its_target(graph: &Value) -> bool {
    graph["inputs"]
        .as_object()
        .into_iter()
        .flatten()
        .all(|(_, i)| {
            let Some(t) = i["from"].get("texture") else {
                return true;
            };
            t.get("target").is_some_and(|t| {
                (t["op"] == "core" && t["output"] == "color") || t["collection"].is_string()
            })
        })
}

/// A collection target a graph reads (Effect and GPU operator: collection targets).
#[derive(Clone, Debug, PartialEq)]
pub struct TargetRead {
    pub collection: String,
    pub output: String,
    pub half: bool,
    pub mips: bool,
}

/// The collection targets `graph` reads.
pub fn target_reads(graph: &Value) -> Vec<TargetRead> {
    graph["inputs"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(_, i)| {
            let t = i["from"].get("texture")?.get("target")?;
            Some(TargetRead {
                collection: t["collection"].as_str()?.to_string(),
                output: t["output"].as_str()?.to_string(),
                half: t["resolution"] == "half",
                mips: t["mips"] == true,
            })
        })
        .collect()
}

/// The first collection a pass of `doc` reads across writers: its members' layer isn't the pass's
/// (a collection stays inside one writer's layer). `Some((pass, collection))` names both.
pub fn foreign_read(doc: &Map<String, Value>) -> Option<(String, String)> {
    let items = doc.get("items")?.as_object()?;
    let layer_of = |item: &Value| item["layer"].as_str().map(str::to_string);
    for (id, item) in items {
        if !matches!(item["kind"].as_str(), Some("gpu.pass@1" | "gpu.compute@1")) {
            continue;
        }
        for read in target_reads(&item["params"]) {
            let members = doc
                .get("collections")
                .and_then(|c| c.get(&read.collection))
                .and_then(|c| c.get("members"))
                .and_then(Value::as_array);
            let foreign = members
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .any(|m| items.get(m).and_then(layer_of) != layer_of(item));
            if foreign {
                return Some((id.clone(), read.collection));
            }
        }
    }
    None
}

/// What a group's pass runs: its graphs in order, and the px it reaches when the pass sets no grow.
pub struct PassGraph {
    pub stages: Vec<Value>,
    pub grow: f64,
}

/// The graph a group's pass names (Frame and group: passes): an operator item of the document, a
/// named operator of `packs` or of fx@1, or the shipped blur; or the code that refuses it. No other
/// shipped pass qualifies, since each reads targets beside its group's.
pub fn pass_graph(
    op: &str,
    item: Option<&Value>,
    params: &Map<String, Value>,
    packs: &[Named],
) -> Result<PassGraph, &'static str> {
    if op == "blur@1" {
        let radius = params.get("radius").and_then(Value::as_f64).unwrap_or(8.0);
        let stages = vec![crate::shipped::blur("x"), crate::shipped::blur("y")];
        return Ok(PassGraph {
            stages,
            grow: radius.clamp(0.0, crate::shipped::MAX_BLUR),
        });
    }
    let (graph, grow) = if let Some(item) = item {
        match operator_of(op, item) {
            Some(g) if g["kind"] == "pass" => (g, 0.0),
            _ => return Err("operator_kind_rule"),
        }
    } else if let Some(n) = packs.iter().find(|n| n.name == op) {
        (crate::fx::baked(&n.graph, params), n.grow as f64)
    } else if let Some(n) = crate::fx::library().into_iter().find(|n| n.name == op) {
        (crate::fx::baked(&n.graph, params), n.grow as f64)
    } else if crate::shipped::all().iter().any(|g| g["id"] == op) {
        return Err("operator_kind_rule");
    } else {
        return Err("operator_unknown_op");
    };
    if reads_only_its_target(&graph) {
        Ok(PassGraph {
            stages: vec![graph],
            grow,
        })
    } else {
        Err("operator_kind_rule")
    }
}

/// A document's groups' passes against its class's operator GPU time (Operator budgets by class;
/// Frame and group: passes, "each pass's declared cost × the group's pixels"): past it, the
/// `over_budget` issue, its `ids` the three costliest operators, the costliest first.
pub fn passes_over_budget(doc: &Value) -> Option<Value> {
    let class = doc["budget"]["class"].as_str().unwrap_or("figure");
    let cap_ms = match class {
        "core_view" => 0.2,
        "data_view" => 0.5,
        "figure" | "work_product" => 1.0,
        "showpiece" => 4.0,
        _ => return None,
    };
    let items = doc["items"].as_object()?;
    let frame = [0, 1].map(|i| doc["size"][i].as_f64().unwrap_or(0.0));
    let fx = crate::fx::library();
    let declared = |op: &str| -> f64 {
        let cost = match (op, items.get(op), fx.iter().find(|n| n.name == op)) {
            ("blur@1", ..) => {
                return crate::shipped::BLUR_MEASURED_NS_PER_PX
                    .iter()
                    .map(|b| b.1)
                    .sum()
            }
            (_, Some(item), _) => &item["params"]["cost"],
            (_, None, Some(n)) => &n.graph["cost"],
            _ => return 0.0,
        };
        cost["ns_per_px"].as_f64().unwrap_or(0.0)
    };
    let under = |item: &Value, group: &str| {
        let mut at = item["parent"].as_str();
        for _ in 0..items.len() {
            match at {
                Some(p) if p == group => return true,
                Some(p) => at = items.get(p).and_then(|i| i["parent"].as_str()),
                None => break,
            }
        }
        false
    };
    let mut by_op = std::collections::BTreeMap::<String, f64>::new();
    for (id, group) in items.iter().filter(|(_, i)| i["kind"] == "group@1") {
        let passes = group["params"]["passes"]
            .as_array()
            .map_or(&[][..], Vec::as_slice);
        if passes.is_empty() {
            continue;
        }
        // Its pixels: its children's boxes together, or the frame when one draws by no box.
        let boxes: Option<Vec<[f64; 4]>> = items
            .values()
            .filter(|i| i["kind"] != "group@1" && under(i, id))
            .map(|i| {
                let b = i["params"]["box"].as_array()?;
                let b: Vec<f64> = b.iter().filter_map(Value::as_f64).collect();
                (b.len() == 4).then(|| [b[0], b[1], b[0] + b[2], b[1] + b[3]])
            })
            .collect();
        let all = boxes.into_iter().flatten().reduce(|a, b| {
            [
                a[0].min(b[0]),
                a[1].min(b[1]),
                a[2].max(b[2]),
                a[3].max(b[3]),
            ]
        });
        let whole = frame[0] * frame[1];
        let px = all.map_or(whole, |b| ((b[2] - b[0]) * (b[3] - b[1])).min(whole));
        for op in passes.iter().filter_map(|p| p["op"].as_str()) {
            *by_op.entry(op.to_string()).or_default() += declared(op) * px / 1e6;
        }
    }
    let total: f64 = by_op.values().sum();
    if total <= cap_ms {
        return None;
    }
    let mut costliest: Vec<(&String, &f64)> = by_op.iter().collect();
    costliest.sort_by(|a, b| b.1.total_cmp(a.1).then_with(|| a.0.cmp(b.0)));
    let ids: Vec<&String> = costliest.iter().take(3).map(|(op, _)| *op).collect();
    Some(json!({
        "code": "over_budget", "severity": "error", "ids": ids, "path": "budget",
        "actual": {"operator_ms": total, "cap_ms": cap_ms, "operators": by_op},
        "what": format!(
            "the groups' passes cost {total:.2} ms a frame by their declarations, past the {class} class's {cap_ms} ms of operator GPU time; the costliest are {}",
            ids.iter().map(|s| s.as_str()).collect::<Vec<_>>().join(", ")
        ),
    }))
}

/// Whether `item` is a kind only a 3D writer layer's scene draws.
fn in_depth(item: &Value) -> bool {
    let kind = item["kind"].as_str().unwrap_or("");
    kind.starts_with("mark.") || kind.starts_with("light.") || kind.starts_with("camera@")
}

/// A 3D item under the group `id`, if the group composites: its children draw into an isolated 2D
/// target, which scene3d's items can't, so it's refused rather than left out of the group.
pub fn depth_child<'a>(
    items: &'a Map<String, Value>,
    id: &str,
    group: &Value,
) -> Option<&'a String> {
    let p = &group["params"];
    let eleven = p["blend"].as_str().is_some_and(|b| {
        deep_canvas::blend::index(b).is_some_and(|i| i >= deep_canvas::blend::FIRST_GPU_ONLY)
    });
    let passes = p["passes"].as_array().is_some_and(|l| !l.is_empty());
    if group["kind"] != "group@1" || !(eleven || passes) {
        return None;
    }
    items.iter().find_map(|(child, item)| {
        let mut at = item["parent"].as_str();
        for _ in 0..items.len() {
            match at {
                Some(p) if p == id => return in_depth(item).then_some(child),
                Some(p) => at = items.get(p).and_then(|i| i["parent"].as_str()),
                None => break,
            }
        }
        None
    })
}

/// The document's check over a group's passes and backdrop (Frame and group: passes; backdrop): at
/// most 8 passes, each naming a pass the document can reach that reads only its group's target and
/// passes the operator check, in a class that runs them; no backdrop without passes, and no 3D item
/// under a group that composites. A pack the document names installs with the document, so its
/// passes meet the operator check when a call draws them.
fn group_rule(doc: &Value, id: &str, item: &Value) -> Vec<Raised> {
    let params = &item["params"];
    let passes = params["passes"].as_array().map_or(&[][..], Vec::as_slice);
    let field = |f: &str| format!("items/{id}/params/{f}");
    let mut out = Vec::new();
    if passes.len() > 8 {
        out.push(raised(
            "operator_limit",
            field("passes"),
            format!("{id} holds {} passes, past 8", passes.len()),
        ));
    }
    if params["backdrop"] == "below" && passes.is_empty() {
        out.push(raised(
            "operator_kind_rule",
            field("backdrop"),
            format!("{id}: a backdrop runs its passes, and it has none"),
        ));
    }
    if let Some(child) = doc["items"]
        .as_object()
        .and_then(|items| depth_child(items, id, item))
    {
        out.push(raised(
            "operator_kind_rule",
            format!("items/{child}/parent"),
            format!("{child} draws in depth, so {id} can't composite it"),
        ));
    }
    let class = doc["budget"]["class"].as_str().unwrap_or("figure");
    if !passes.is_empty() && matches!(class, "core_view" | "data_view") {
        out.push(raised(
            "operator_budget_class",
            field("passes"),
            format!("{id}: a group's passes can't run in a {class}"),
        ));
    }
    let named = |pack: &str| {
        doc["packs"].as_array().into_iter().flatten().any(|n| {
            let name = n.as_str().and_then(|n| n.split('@').next());
            name.and_then(|n| n.rsplit('/').next()) == Some(pack)
        })
    };
    for (i, p) in passes.iter().enumerate() {
        let at = field(&format!("passes/{i}/op"));
        let Some(op) = p["op"].as_str() else {
            out.push(raised(
                "operator_type",
                at,
                format!("{id}: pass {i} names no op"),
            ));
            continue;
        };
        let pack = op.split_once('.').map(|(pack, _)| pack);
        if pack == Some("fx") && !named("fx") {
            out.push(raised(
                "operator_unknown_op",
                at,
                format!("{op}: the document names no fx@1 pack"),
            ));
            continue;
        }
        if pack.is_some_and(|p| p != "fx" && named(p)) {
            continue;
        }
        let own = p["params"].as_object().cloned().unwrap_or_default();
        match pass_graph(op, doc["items"].get(op), &own, &[]) {
            Ok(graph) => {
                for stage in &graph.stages {
                    if let Err(issues) = graph::read(stage).and_then(|o| check::check(&o)) {
                        out.extend(
                            issues
                                .into_iter()
                                .map(|e| raised(e.code, at.clone(), e.message)),
                        );
                    }
                }
            }
            Err(code) => out.push(raised(
                code,
                at,
                format!("{op} is no pass this group can run"),
            )),
        }
    }
    out
}

/// The pack check of a pack's `operators` (#1720; Pack: fx@1 named operators): each, as a graph with
/// its `grow` (fx@1) or as an entry around its graph (chrome-fx@1), passes the whole operator check
/// with the pack's step functions inlined.
fn pack_operators(manifest: &Value, services: &Services) -> Vec<(String, String)> {
    let Some(operators) = manifest["operators"].as_object() else {
        return vec![(
            String::new(),
            "operators names each operator's graph".into(),
        )];
    };
    let front = services.get::<FrontEnd>();
    let options = check::CheckOptions {
        table: front.and_then(|f| (f.op_table)()),
        ..Default::default()
    };
    let functions = match lowered_functions(manifest, front) {
        Ok(f) => f,
        Err(refused) => return refused,
    };
    let pack = manifest["name"].as_str().unwrap_or_default();
    let text = |issues: Vec<graph::Issue>| {
        issues
            .iter()
            .map(|i| i.to_json().to_string())
            .collect::<Vec<_>>()
            .join("; ")
    };
    let shipped = crate::shipped::library(true);
    operators
        .iter()
        .filter_map(|(name, entry)| {
            // A pack's operator never takes a shipped operator's name (Pack: fx@1 named operators).
            let taken = name == "blur@1"
                || shipped.iter().any(|s| s.name == name)
                || shipped
                    .iter()
                    .any(|s| s.stages.iter().any(|g| g["id"] == name.as_str()));
            let other = name
                .split_once('.')
                .map(|(p, _)| p)
                .filter(|p| *p != pack && entry.get("graph").is_none());
            let refused = if taken {
                Some(format!(
                    "{name} is a shipped operator's name, which no pack's operator takes"
                ))
            } else if let Some(p) = other {
                Some(format!(
                    "{name} would take the pack {p}'s name: {pack}'s graphs are named {pack}.<name>@<major>"
                ))
            } else if entry.get("graph").is_none() && !(name.starts_with(&format!("{pack}.")) && name.contains('@')) {
                Some(format!("{name} is not named {pack}.<name>@<major>"))
            } else if entry.get("graph").is_some() {
                crate::chrome_fx::read_entry(name, entry, &functions)
                    .err()
                    .map(|r| r["detail"].as_str().unwrap_or_default().to_string())
            } else {
                let mut op = entry.clone();
                if let Some(o) = op.as_object_mut() {
                    o.remove("grow");
                }
                let lowered = match (crate::source::asset(&op), front) {
                    (None, _) => Ok((op, std::collections::BTreeMap::new())),
                    (Some(_), None) => Err(vec![graph::Issue::at_path("operator_source", "source", NO_FRONT_END.to_string())]),
                    (Some((_, id)), Some(f)) => match crate::source::pack_asset(manifest, id) {
                        None => Err(vec![graph::Issue::at_path("operator_source", "source", format!("{id} is none of the pack's assets"))]),
                        Some(src) => (f.lower)(&op, &src, &Default::default()).map(|l| (l.op, l.lines)),
                    },
                };
                lowered
                    .and_then(|(op, lines)| {
                        graph::inline_functions(&op, &functions, true)
                            .and_then(|op| check::read_and_check_with(&op, options).map(|_| ()))
                            .map_err(|e| crate::source::lined(e, &lines))
                    })
                    .err()
                    .map(text)
            };
            refused.map(|why| (name.clone(), why))
        })
        .collect()
}

/// A pack's `functions` (#1720): step functions, each with its ports and steps; the operator check
/// reads a body as each operator that uses it inlines it.
fn pack_functions(manifest: &Value, services: &Services) -> Vec<(String, String)> {
    let Some(functions) = manifest["functions"].as_object() else {
        return vec![(String::new(), "functions names each step function".into())];
    };
    let pack = manifest["name"].as_str().unwrap_or_default();
    let mut out: Vec<(String, String)> = functions
        .iter()
        .filter_map(|(name, f)| {
            let shaped = f["ports"]["in"].is_object()
                && f["ports"]["out"].is_object()
                && (f["steps"].is_object() != f.get("source").is_some());
            if !shaped {
                return Some((name.clone(), format!("{name} is a step function: ports in, ports out and steps or a source")));
            }
            if !(name.starts_with(&format!("{pack}.")) && name.contains('@')) {
                return Some((name.clone(), format!("{name} is not named {pack}.<name>@<major>: a function's name carries its pack")));
            }
            if f["steps"].as_object().is_some_and(|s| s.len() > check::MAX_STEPS) {
                return Some((name.clone(), format!("{name} holds more than {} steps", check::MAX_STEPS)));
            }
            None
        })
        .collect();
    if out.is_empty() {
        if let Err(refused) = lowered_functions(manifest, services.get::<FrontEnd>()) {
            out.extend(refused);
        }
    }
    out
}

fn lowered_functions(
    manifest: &Value,
    front: Option<&FrontEnd>,
) -> Result<graph::Functions, Vec<(String, String)>> {
    let mut functions = crate::chrome_fx::functions(manifest);
    let mut refused = Vec::new();
    for (name, f) in functions.iter_mut() {
        let Some((_, id)) = crate::source::asset(f) else {
            continue;
        };
        let lowered = match (crate::source::pack_asset(manifest, id), front) {
            (_, None) => Err(vec![graph::Issue::at_path(
                "operator_source",
                "source",
                NO_FRONT_END.to_string(),
            )]),
            (None, _) => Err(vec![graph::Issue::at_path(
                "operator_source",
                "source",
                format!("{id} is none of the pack's assets"),
            )]),
            (Some(src), Some(fe)) => (fe.lower_function)(name, f, &src, &Default::default()),
        };
        match lowered {
            Ok(l) => *f = l.op,
            Err(issues) => refused.push((
                name.clone(),
                issues
                    .iter()
                    .map(|i| i.to_json().to_string())
                    .collect::<Vec<_>>()
                    .join("; "),
            )),
        }
    }
    if refused.is_empty() {
        Ok(functions)
    } else {
        Err(refused)
    }
}

fn operator_description(name: &str) -> &'static str {
    match name {
        "material" => "A GPU operator as data whose outputs feed the core's own shading of the part it draws: steps from the closed list, checked, costed and classed before it runs.",
        "pass" => "A GPU operator as data whose color blends into the frame at its place in the chain: steps from the closed list, checked, costed and classed before it runs.",
        _ => "A GPU operator as data whose outputs feed later operators or an instancer in the same frame: steps from the closed list, checked, costed and classed before it runs.",
    }
}

fn register(r: &mut Registrar) {
    register_with(r, operator_rule);
}

/// The module's registration, with `rule` as its operator check.
fn register_with(r: &mut Registrar, rule: deep_canvas::registry::HostRule) {
    for (name, place) in PASSES {
        r.pass(name, place);
    }
    r.pack_field("operators", |m, _, s| pack_operators(m, s))
        .pack_field("functions", |m, _, s| pack_functions(m, s));
    // #483: the structural steps, entries of the core's gpu.step@1, each with its exactness
    // fixture and planted twin.
    for (name, value) in crate::table::structural_entries() {
        r.entry("gpu.step@1", name, value, "R6");
    }
    for (name, kind) in OPERATOR_KINDS {
        r.kind(operator_entry(name), &[], "")
            .described(operator_description(name));
        r.host_rule(&kind[..kind.len() - 2], rule);
    }
    // #2776: a GPU operator draws into the 3D frame, and says what each path does with it.
    r.in_3d(include_str!("paths.json"));
    r.rule("group", group_rule);
    // #449: a particles@1 item's count against its budget class's cap, wherever the check runs.
    r.rule("particles", particles_rule);
    // #508: effect@1's film kinds, each number ranged, refused naming its field.
    r.rule("effect", effect_rule);
    r.kind(paint_entry(), &[], "")
        .refs(&[Decl::new("params/onto", Holds::Item, names::TARGET)])
        .described("A texture over named faces that folds the stamps a piece's logic emits, newest past its edge on top, and folds them again on a seek.");
    r.rule("paint.layer", crate::paint::rule);
    r.bytes("paint.layer", crate::paint::bytes_of);
    for (code, meaning, fix) in [
        ("paint.onto", "A paint layer's onto names something other than mark.box@1 items.", "Name the boxes whose faces the layer covers."),
        ("paint.density", "A paint layer's density isn't a number of px per m above 0.", "Give a density above 0."),
        ("paint.size", "A paint layer's size is neither 2048 nor 4096.", "Set size to 2048 or 4096."),
        ("paint.stamps", "A paint layer's stamps don't name a logic item's occurrences and a kind.", "Set stamps to {list: <logic>.occurrences, kind}."),
        ("paint.shapes", "A paint layer names a shape that is neither shipped nor in the document's shapes, or one whose radius keys aren't ages rising.", "Name blob, band, drip, speck or a shape the document's shapes holds."),
        ("paint.shape_shrinks", "A paint shape's coverage shrinks as a stamp ages, so a fold in one pass would differ from play.", "Give the shape radius keys that never fall."),
    ] {
        r.code(code, meaning, fix, false);
    }
    for (code, meaning) in [
        ("not_exact", "An operator declared exact computes as less, or a check that holds on any machine reads an operator that isn't exact."),
        ("operator_budget_class", "The document's budget class doesn't run this operator's kind."),
        ("live_only_canonical", "A live-only material with no fallback would draw nothing in canonical renders."),
        ("operator_kind_rule", "A step the operator's kind can't hold, or a compute write at another element's index."),
        ("operator_status_color", "A step reads a status role."),
        ("cost_understated", "The operator's estimated cost is more than 25% over its declaration."),
        ("operator_cycle", "The operator's steps don't form a DAG."),
        ("operator_limit", "The operator passes a limit of its class: steps, trips, fetches, textures or elements."),
        ("operator_source", "The operator carries shader text or code."),
        ("operator_type", "A step's or field's type doesn't fit."),
        ("operator_unbounded", "A loop whose count isn't fixed at check."),
        ("operator_unknown_op", "A step names an op the op table lacks."),
        ("op.octaves_cap", "A 3D fractal noise step asks for more than 8 octaves."),
        ("op.ramp_stops_cap", "A color_ramp step holds more than 16 stops."),
        ("operator.value", "A step can make a NaN or an infinity from the ranges its inputs declare: a divide by zero, a negative root, a log or acos out of its domain, a zero normalized, or an overflow."),
    ] {
        r.code(code, meaning, "Change the operator or the check as the message says.", false);
    }
    // Headless, the kit proves the scene the effects draw on reaches the check with no issue;
    // its pixels need the GPU, and the acceptance suite draws them there.
    // #429's planted documents, each raising the one code it names: a check that holds on any
    // machine reading a same-machine operator's readback, and a composed pass in a core view.
    // Each is planted: the kit runs it, and the `fixtures` call leaves it out (#2085).
    r.fixture("same-machine-check", same_machine_check(), None)
        .planted()
        .sidecar(json!({"codes": ["not_exact"], "covers": {"kinds": ["gpu.compute@1"], "fields": ["gpu.compute@1/params/outputs"]}}));
    r.fixture("composed-in-core-view", composed_in_core_view(), None)
        .planted()
        .sidecar(json!({"codes": ["operator_budget_class"], "covers": {"kinds": ["gpu.pass@1"], "fields": ["gpu.pass@1/params/steps"]}}));
    r.fixture("live-only-material", live_only_material(), None)
        .planted()
        .sidecar(json!({"codes": ["live_only_canonical"], "covers": {"kinds": ["gpu.material@1"], "fields": ["gpu.material@1/params/fallback"]}}));
    r.fixture("scattered-write", scattered_write(), None)
        .planted()
        .sidecar(json!({"codes": ["operator_kind_rule"], "covers": {"kinds": ["gpu.compute@1"], "fields": ["gpu.compute@1/params/steps"]}}));
    // A tint with one step changed for each of the check's other codes.
    for (code, steps, cost) in planted_tints() {
        r.fixture(&format!("tint-{}", code.replace(['_', '.'], "-")), tint_figure(steps, cost), None)
            .planted()
            .sidecar(json!({"codes": [code], "covers": {"kinds": ["gpu.pass@1"], "fields": ["gpu.pass@1/params/steps"]}}));
    }
    for (name, field, code, params) in planted_paints() {
        let mut doc = paint_figure(params);
        let mut codes = vec![code];
        if code == "paint.shape_shrinks" {
            doc["shapes"] = json!({"fade": {"radius": [[0, 0.3], [1, 0.3], [2, 0.1]]}});
            codes.push("unknown_field");
        }
        r.fixture(name, doc, None)
            .planted()
            .sidecar(json!({"codes": codes, "covers": {"kinds": ["paint.layer@1"], "fields": [format!("paint.layer@1/params/{field}")]}}));
    }
    r.fixture("shadowed-box", shadowed_box(), None)
        .sidecar(json!({"codes": [], "covers": {"kinds": ["light.sun@1"], "fields": ["light.sun@1/params/shadow"]}}));
    // #1940: effects.audit is the effects module's, so the loop module depends only on scene3d
    let codes = [
        audit::UNREAD,
        audit::COUNT,
        audit::BOUNDS,
        audit::OVERDRAW,
        audit::GPU_MS,
    ];
    r.check(audit::KIND, "same", &codes, audit::issues)
        .check_report(audit::report)
        .check_frames(1, audit::frames);
    r.code(
        audit::UNREAD,
        "effects.audit couldn't read a reading of an effect: the check input states no limit for it, its span is past the frames read, or no host drew and timed its own pass with particles live.",
        "State count_peak, bounds and gpu_ms in the check input, give the document a span the check reads, and run it where a host draws the effect on a GPU and times its pass.",
        false,
    );
    r.code(
        audit::COUNT,
        "An effect with more particles live at once than count_peak, read from its closed form at each frame of the span.",
        "Scale its count, its bursts' counts and its rate by count_peak over the peak.",
        true,
    );
    r.code(
        audit::BOUNDS,
        "An effect whose particles reach outside the box the check declares, read from its closed-form bounds at each frame of the span.",
        "Give it a kill box of the declared box, keeping its particles inside.",
        true,
    );
    r.code(
        audit::OVERDRAW,
        "An effect whose particles stack more fragments on one px than overdraw max (8) in the frame drawn.",
        "Scale its count, its bursts' counts and its rate by max over the overdraw measured.",
        true,
    );
    r.code(
        audit::GPU_MS,
        "An effect whose own pass takes longer on the GPU, by its timestamps, than the gpu_ms the check declares.",
        "Scale its count, its bursts' counts and its rate by the declared time over the measured.",
        false,
    );
    audit_fixtures(r);
}

fn audit_fixtures(r: &mut Registrar) {
    let roomy = json!({"kind": audit::KIND, "count_peak": 4096, "bounds": [[-4, -4, -2], [4, 4, 7]],
        "overdraw": {"max": 1000}, "gpu_ms": 1000});
    let check = |over: Value| {
        let mut c = roomy.clone();
        for (k, v) in over.as_object().into_iter().flatten() {
            c[k] = v.clone();
        }
        c
    };
    let effect = |id: &str, count: u32, radius: f64, draw: &str, size: u32, motion: Value| {
        let shape = if radius > 0.0 {
            json!({"shape": "sphere", "radius": radius})
        } else {
            json!({"shape": "point"})
        };
        let mut emit = shape;
        emit["bursts"] = json!([{"t": 0, "count": count}]);
        json!({id: {"id": id, "kind": "particles@1", "name": "Effect", "order": "a2", "at": {"pos": [0, 0, 2.5]}, "params": {
            "count": count, "emit": emit, "life": [1, 1], "motion": {"ballistic": motion},
            "draw": draw, "size": size, "opacity": 1, "color": [{"at": 0, "role": "accent"}], "seed": 7}}})
    };
    let still = json!({"velocity": [0, 0, 0], "gravity": [0, 0, 0], "drag": 0});
    let mut planted = |name: &str, title: &str, items: Value, check: Value, code: &str| {
        let mut doc = box_figure(title, "figure", items);
        doc["transport"] = json!({"span": "1s"});
        r.fixture(name, doc, None).sidecar(
            json!({"checks": [check], "oracles": ["analytic"], "codes": [code, "unknown_kind"]}),
        );
    };
    planted(
        "audit-unread",
        "An effects audit whose check input states no limit",
        effect("smoke", 4, 0.0, "puff", 120, still.clone()),
        json!({"kind": audit::KIND}),
        audit::UNREAD,
    );
    planted(
        "audit-count-peak",
        "Sparks over the peak count the audit allows",
        effect("sparks", 64, 1.5, "dot", 2, still.clone()),
        check(json!({"count_peak": 16})),
        audit::COUNT,
    );
    planted(
        "audit-bounds",
        "Embers thrown out of the box the audit declares",
        effect(
            "embers",
            16,
            0.3,
            "dot",
            2,
            json!({"v0": [2, 3], "gravity": [0, 0, 0], "drag": 0}),
        ),
        check(json!({"bounds": [[-1, -1, 1.5], [1, 1, 3.5]]})),
        audit::BOUNDS,
    );
    planted(
        "audit-overdraw",
        "Smoke puffs stacked past overdraw 8",
        effect("smoke", 64, 0.0, "puff", 120, still.clone()),
        check(json!({"overdraw": {"max": 8}})),
        audit::OVERDRAW,
    );
    planted(
        "audit-gpu-ms",
        "Flares over the GPU time the audit declares",
        effect("flare", 256, 1.0, "dot", 4, still),
        check(json!({"gpu_ms": 0.0001})),
        audit::GPU_MS,
    );
}

/// A figure of one box, its camera and `extra` items, in budget class `class`.
fn box_figure(title: &str, class: &str, extra: Value) -> Value {
    let mut items = json!({
        "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                "params": {"projection": "perspective", "position": [0, 2, 6], "target": [0, 0, 0], "fov": 40}},
        "block": {"id": "block", "kind": "mark.box@1", "name": "Block", "order": "a1",
                  "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "accent"}}}}
    });
    if let (Some(i), Some(e)) = (items.as_object_mut(), extra.as_object()) {
        i.extend(e.clone());
    }
    json!({
        "format": 1, "profile": "figure", "title": title,
        "description": "A #429 planted document of the effects module.",
        "size": [320, 180], "camera": "cam", "budget": {"class": class},
        "requires": {"modules": {"scene3d": "^1", "effects": "^1"}}, "items": items
    })
}

/// A check that holds on any machine reading back a compute operator with an f32 step.
fn same_machine_check() -> Value {
    let mut doc = box_figure(
        "A check on a same-machine readback",
        "figure",
        json!({
            "sum": {"id": "sum", "kind": "gpu.compute@1", "name": "Sum", "order": "b0", "params": {
                "about": "One word, squared as an f32, for a check to read back.", "origin": "composed", "inputs": {},
                "steps": {
                    "e": {"op": "element@1", "args": {}},
                    "x": {"op": "bitcast@1", "args": {"x": "e", "to": "f32"}},
                    "m": {"op": "mul@1", "args": {"a": "x", "b": "x"}},
                    "b": {"op": "bitcast@1", "args": {"x": "m", "to": "u32"}},
                    "w": {"op": "write@1", "args": {"buf": "total", "i": "e", "v": "b"}}
                },
                "outputs": {"total": {"readback": {"type": "u32", "count": 1, "bytes": 4}}},
                "elements": 1, "workgroup": 64, "cost": {"ns_per_element": 1000}
            }}
        }),
    );
    doc["checks"] = json!({"total_ok": {"kind": "honest_numbers", "probe": "items/sum/outputs/total", "expect": 0, "machines": "any"}});
    doc
}

/// A material declared live only with no fallback, which canonical renders couldn't draw.
fn live_only_material() -> Value {
    box_figure(
        "A live-only material with no fallback",
        "figure",
        json!({
            "glow": {"id": "glow", "kind": "gpu.material@1", "name": "Glow", "order": "b0", "params": {
                "about": "Emits red, live only, with no fallback.", "origin": "composed", "inputs": {},
                "steps": {"e": {"op": "const@1", "args": {"value": [1, 0, 0], "type": "vec3"}}},
                "outputs": {"emission": "e"}, "determinism": "live_only", "fallback": "none",
                "cost": {"ns_per_px": 50}
            }}
        }),
    )
}

/// A compute write at hash(i) % n, not the element's own index.
fn scattered_write() -> Value {
    box_figure(
        "A compute write at another element's index",
        "figure",
        json!({
            "scatter": {"id": "scatter", "kind": "gpu.compute@1", "name": "Scatter", "order": "b0", "params": {
                "about": "Writes 1 at hash(i) % 64.", "origin": "composed", "inputs": {},
                "steps": {
                    "e": {"op": "element@1", "args": {}},
                    "n": {"op": "const@1", "args": {"value": 64, "type": "u32"}},
                    "one": {"op": "const@1", "args": {"value": 1, "type": "u32"}},
                    "h": {"op": "hash@1", "args": {"a": "e"}},
                    "i": {"op": "rem@1", "args": {"a": "h", "b": "n"}},
                    "w": {"op": "write@1", "args": {"buf": "out", "i": "i", "v": "one"}}
                },
                "outputs": {"out": {"storage": {"type": "u32", "count": 64}}},
                "elements": 64, "workgroup": 64, "cost": {"ns_per_element": 1000}
            }}
        }),
    )
}

/// A figure with one composed pass of `steps` (its output the step `out`), declared at `cost` ns
/// a pixel.
fn tint_figure(steps: Value, cost: f64) -> Value {
    box_figure(
        "A composed pass the check refuses",
        "figure",
        json!({
            "tint": {"id": "tint", "kind": "gpu.pass@1", "name": "Tint", "order": "b0", "params": {
                "about": "A tint with one defect.", "origin": "composed",
                "inputs": {
                    "src": {"type": "texture", "from": {"texture": {"target": {"op": "core", "output": "color"}}}},
                    "n": {"type": "u32", "from": {"param": "params/n"}}
                },
                "steps": steps, "outputs": {"color": "out"}, "chain": "effects", "order": "a0",
                "resolution": "full", "cost": {"ns_per_px": cost}, "fallback": "look"
            }}
        }),
    )
}

/// Each of the check's codes with a tint whose steps raise it alone, and its declared cost.
fn planted_tints() -> Vec<(&'static str, Value, f64)> {
    let base = |extra: Value| {
        let mut s = json!({
            "uv": {"op": "screen_uv@1", "args": {}},
            "c": {"op": "sample@1", "args": {"tex": "src", "uv": "uv", "lod": 0}},
            "red": {"op": "const@1", "args": {"value": [0.6, 0, 0, 0], "type": "vec4"}},
            "out": {"op": "add@1", "args": {"a": "c", "b": "red"}}
        });
        if let (Some(o), Some(e)) = (s.as_object_mut(), extra.as_object()) {
            o.extend(e.clone());
        }
        s
    };
    vec![
        (
            "operator_status_color",
            base(json!({
                "r": {"op": "role@1", "args": {"name": "fail"}},
                "out": {"op": "add@1", "args": {"a": "c", "b": "r"}}
            })),
            50.0,
        ),
        ("cost_understated", base(json!({})), 1e-6),
        (
            "operator_cycle",
            base(json!({
                "a": {"op": "add@1", "args": {"a": "b", "b": 1.0}},
                "b": {"op": "add@1", "args": {"a": "a", "b": 1.0}},
                "out": {"op": "add@1", "args": {"a": "c", "b": "a"}}
            })),
            50.0,
        ),
        (
            "operator_limit",
            base(json!({
                "w": {"op": "split@1", "args": {"x": "uv", "pick": "w"}},
                "out": {"op": "add@1", "args": {"a": "c", "b": "w"}}
            })),
            50.0,
        ),
        (
            "operator_source",
            base(json!({
                "out": {"op": "add@1", "args": {"a": "c", "b": "red"}, "wgsl": "return c + red;"}
            })),
            50.0,
        ),
        (
            "operator_type",
            base(json!({
                "yes": {"op": "const@1", "args": {"value": true}},
                "out": {"op": "add@1", "args": {"a": "c", "b": "yes"}}
            })),
            50.0,
        ),
        (
            "operator_unbounded",
            base(json!({
                "sum": {"op": "repeat@1", "args": {"count": "n", "accumulate": {"acc": [0, 0, 0, 0]},
                        "body": {"acc": {"op": "add@1", "args": {"a": "acc", "b": "c"}}}}},
                "out": {"op": "add@1", "args": {"a": "c", "b": "sum.acc"}}
            })),
            50.0,
        ),
        (
            "operator_unknown_op",
            base(json!({
                "out": {"op": "magic@1", "args": {"a": "c"}}
            })),
            50.0,
        ),
        (
            "op.octaves_cap",
            base(json!({
                "p": {"op": "split@1", "args": {"x": "c", "pick": "xyz"}},
                "f": {"op": "fbm_3d@1", "args": {"p": "p", "seed": 1, "octaves": 12}},
                "out": {"op": "add@1", "args": {"a": "c", "b": "f"}}
            })),
            50.0,
        ),
        (
            "op.ramp_stops_cap",
            base(json!({
                "x": {"op": "split@1", "args": {"x": "c", "pick": "x"}},
                "v": {"op": "color_ramp@1", "args": {"x": "x", "stops": (0..20)
                    .map(|i| json!({"at": f64::from(i) / 19.0, "color": [0.5, 0.5, 0.5, 1.0]}))
                    .collect::<Vec<_>>()}},
                "out": {"op": "add@1", "args": {"a": "c", "b": "v"}}
            })),
            50.0,
        ),
        (
            "operator.value",
            base(json!({
                "out": {"op": "div@1", "args": {"a": "red", "b": "c"}}
            })),
            50.0,
        ),
    ]
}

/// A composed pass in a core view, which runs shipped operators only.
fn composed_in_core_view() -> Value {
    box_figure(
        "A composed pass in a core view",
        "core_view",
        json!({
            "tint": {"id": "tint", "kind": "gpu.pass@1", "name": "Tint", "order": "b0", "params": {
                "about": "Adds red to the frame.", "origin": "composed",
                "inputs": {"src": {"type": "texture", "from": {"texture": {"target": {"op": "core", "output": "color"}}}}},
                "steps": {
                    "uv": {"op": "screen_uv@1", "args": {}},
                    "c": {"op": "sample@1", "args": {"tex": "src", "uv": "uv", "lod": 0}},
                    "red": {"op": "const@1", "args": {"value": [0.6, 0, 0, 0], "type": "vec4"}},
                    "out": {"op": "add@1", "args": {"a": "c", "b": "red"}}
                },
                "outputs": {"color": "out"}, "chain": "effects", "order": "a0", "resolution": "full",
                "cost": {"ns_per_px": 50}, "fallback": "look"
            }}
        }),
    )
}

/// The module's fixture: a box on a floor under a sun that casts its shadow.
fn shadowed_box() -> Value {
    json!({
        "format": 1, "profile": "figure", "title": "A box and its shadow",
        "description": "A box on a floor slab, lit by a sun that casts the box's shadow on the floor.",
        "size": [480, 360], "camera": "cam", "requires": {"modules": {"scene3d": "^1", "effects": "^1"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                    "params": {"projection": "perspective", "position": [3, 3.2, 5.5], "target": [0, 0.4, 0], "fov": 40, "near": 0.1}},
            "floor": {"id": "floor", "kind": "mark.box@1", "name": "Floor", "order": "a1",
                      "params": {"size": [12, 0.1, 12], "paint": {"fill": {"role": "muted"}}}, "at": {"pos": [0, -0.05, 0]}},
            "block": {"id": "block", "kind": "mark.box@1", "name": "Block", "order": "a2",
                      "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, 0.5, 0]}},
            "sun": {"id": "sun", "kind": "light.sun@1", "name": "Sun", "order": "a3",
                    "params": {"illuminance": deep_canvas::ops::PI, "shadow": true}, "at": {"rot": [-55, -40, 0]}}
        }
    })
}

fn planted_paints() -> [(&'static str, &'static str, &'static str, Value); 6] {
    [
        (
            "paint-onto-a-camera",
            "onto",
            "paint.onto",
            json!({"onto": ["cam"]}),
        ),
        (
            "paint-density-zero",
            "density",
            "paint.density",
            json!({"density": 0}),
        ),
        (
            "paint-size-1024",
            "size",
            "paint.size",
            json!({"size": 1024}),
        ),
        (
            "paint-stamps-no-list",
            "stamps",
            "paint.stamps",
            json!({"stamps": {"kind": "splat"}}),
        ),
        (
            "paint-shape-unknown",
            "shapes",
            "paint.shapes",
            json!({"shapes": ["comet"]}),
        ),
        (
            "paint-shape-shrinking",
            "shapes",
            "paint.shape_shrinks",
            json!({"shapes": ["fade"]}),
        ),
    ]
}

fn paint_figure(changed: Value) -> Value {
    let mut params = json!({
        "onto": ["block"], "density": 100, "size": 2048,
        "stamps": {"list": "splats.occurrences", "kind": "splat"}, "shapes": ["blob"]
    });
    for (k, v) in changed.as_object().into_iter().flatten() {
        params[k] = v.clone();
    }
    let mut doc = shadowed_box();
    doc["title"] = json!("A paint layer on a box");
    doc["items"]["paint"] = json!({"id": "paint", "kind": "paint.layer@1", "name": "Paint", "order": "a4", "params": params});
    doc
}

#[cfg(test)]
mod tests {
    use super::*;

    fn codes(doc: &Value, params: Value) -> Vec<&'static str> {
        group_rule(doc, "g", &json!({"params": params}))
            .iter()
            .map(|r| r.code)
            .collect()
    }

    #[test]
    fn a_groups_passes_are_held_to_their_fields() {
        let fx = json!({"packs": ["deepbuild/fx@1.0.0"], "budget": {"class": "figure"}});
        let invert = json!({"op": "fx.invert@1"});
        assert!(codes(&fx, json!({"passes": [invert]})).is_empty());
        assert_eq!(
            codes(&fx, json!({"passes": vec![&invert; 9]})),
            ["operator_limit"]
        );
        assert_eq!(
            codes(&fx, json!({"backdrop": "below"})),
            ["operator_kind_rule"]
        );
        assert_eq!(
            codes(&fx, json!({"passes": [{"op": "fx.no_such@1"}]})),
            ["operator_unknown_op"]
        );
        // A pack's pass needs the document to name the pack.
        assert_eq!(
            codes(&json!({}), json!({"passes": [invert]})),
            ["operator_unknown_op"]
        );
        let core_view = json!({"packs": fx["packs"], "budget": {"class": "core_view"}});
        assert_eq!(
            codes(&core_view, json!({"passes": [invert]})),
            ["operator_budget_class"]
        );
    }

    #[test]
    fn a_groups_pass_reads_only_its_target_and_is_a_pass() {
        let reads = |output: &str| {
            let src = json!({"from": {"texture": {"target": {"op": "core", "output": output}}}});
            json!({"kind": "gpu.pass@1", "params": {"inputs": {"src": src}}})
        };
        let graph = |item: &Value| pass_graph("p", Some(item), &Map::new(), &[]).map(|g| g.grow);
        assert!(graph(&reads("color")).is_ok());
        assert_eq!(graph(&reads("depth")).err(), Some("operator_kind_rule"));
        let compute = json!({"kind": "gpu.compute@1", "params": {}});
        assert_eq!(graph(&compute).err(), Some("operator_kind_rule"));
        // A shipped pass that reads other targets can't run on a group's.
        let shipped = pass_graph("outline.select@1", None, &Map::new(), &[]);
        assert_eq!(shipped.err(), Some("operator_kind_rule"));
    }

    #[test]
    fn a_groups_pass_reading_an_image_by_hash_is_refused_before_it_draws() {
        let sha = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";
        let item = json!({"kind": "gpu.pass@1", "params": {"inputs": {
            "picture": {"type": "texture", "from": {"texture": sha}}}}});
        let graph = pass_graph("p", Some(&item), &Map::new(), &[]);
        assert_eq!(graph.err(), Some("operator_kind_rule"));
    }

    #[test]
    fn the_shipped_blur_is_two_axes_that_pass_the_operator_check_and_reach_its_radius() {
        let params = json!({"radius": 12})
            .as_object()
            .cloned()
            .unwrap_or_default();
        let blur = pass_graph("blur@1", None, &params, &[]).expect("a shipped pass");
        assert_eq!((blur.stages.len(), blur.grow), (2, 12.0));
        for stage in &blur.stages {
            crate::check::read_and_check(stage).unwrap_or_else(|e| panic!("{e:?}"));
        }
    }

    #[test]
    fn a_composited_group_refuses_a_child_in_depth_and_a_plain_group_keeps_it() {
        let doc = |params: Value| {
            json!({"items": {
                "g": {"kind": "group@1", "params": params},
                "inner": {"kind": "group@1", "parent": "g", "params": {}},
                "cube": {"kind": "mark.box@1", "parent": "inner", "params": {}},
            }})
        };
        let codes_of = |params: Value| {
            let d = doc(params.clone());
            group_rule(&d, "g", &d["items"]["g"])
                .iter()
                .map(|r| r.code)
                .collect::<Vec<_>>()
        };
        assert!(codes_of(json!({"opacity": 0.5})).is_empty());
        assert_eq!(
            codes_of(json!({"blend": "subtract"})),
            ["operator_kind_rule"]
        );
        assert_eq!(codes_of(json!({"blend": "multiply"})), Vec::<&str>::new());
    }
}
