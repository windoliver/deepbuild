use deep_canvas::kinds::{Entry, Param, ParamType, Version};
use deep_canvas::refs::{kind as names, Decl, Holds};
use deep_canvas::registry::{Module, Raised, Registrar, Services};
use deep_canvas_scene3d::gpu::{grouped, GROUP_KIND};
use serde_json::{json, Map, Value};

use super::{box_figure, manifest, operator_of, raised, register_with, rule_with};
use crate::check;
use crate::graph::{self, groups};
use crate::source::FrontEnd;

const FIELDS: [(&str, &str); 4] = [
    ("about", "string ≤ 400 (chars)"),
    (
        "inputs",
        "{name → bool | i32 | u32 | f32 | vec2<T> | vec3<T> | vec4<T> | mat3x3<f32> | mat4x4<f32>}",
    ),
    (
        "outputs",
        "{name → bool | i32 | u32 | f32 | vec2<T> | vec3<T> | vec4<T> | mat3x3<f32> | mat4x4<f32>} (each the value of the step of its name)",
    ),
    (
        "steps",
        "{step ID → {op: <name>@<major>, args?}} ≤ 256 (use@1 calls another group, at most 4 deep)",
    ),
];

pub fn counts_top_steps_only() -> Module {
    Module {
        manifest: manifest(),
        register: |r| register_with(r, top_steps_rule),
    }
}

pub fn operator_in(doc: &Value, id: &str, item: &Value) -> Option<Value> {
    operator_of(id, &grouped(item, |g| doc["items"].get(g)))
}

fn top_steps_rule(doc: &Value, id: &str, item: &Value, services: &Services) -> Vec<Raised> {
    let options = check::CheckOptions {
        flattening: check::Flattening::planted(Some(check::FLATTENING_PLANTED[0])),
        ..Default::default()
    };
    rule_with(doc, id, item, options, services)
}

fn entry() -> Entry {
    let params = FIELDS.iter().map(|&(name, form)| Param {
        name,
        ty: ParamType::Json(form),
        unit: "",
        default: Value::Null,
        min: None,
        max: None,
        minor: 0,
        module: "",
        operator: "",
    });
    Entry {
        family: "op",
        name: "group",
        versions: vec![Version {
            major: 1,
            minor: 0,
            params: params.collect(),
        }],
        migrations: Vec::new(),
    }
}

const CALLED: [Decl; 2] = [
    Decl::new("params/steps/*/args/name", Holds::Item, names::TARGET),
    Decl::new(
        "params/steps/*/args/body/*/args/name",
        Holds::Item,
        names::TARGET,
    ),
];

pub(super) fn called_by(operator: &str) -> &'static [Decl] {
    match operator {
        "material" => &CALLED,
        _ => &[],
    }
}

const CALL: &str = "group__call";

fn calling(id: &str, group: &Value) -> Value {
    let inputs = group["inputs"].as_object();
    let inputs = || inputs.into_iter().flatten();
    let mut args: Map<String, Value> = inputs().map(|(k, _)| (k.clone(), json!(k))).collect();
    args.insert("name".into(), json!(id));
    let given: Map<String, Value> = inputs()
        .map(|(k, t)| (k.clone(), json!({"type": t, "from": {"param": k}})))
        .collect();
    json!({"kind": "gpu.material@1", "params": {
        "about": format!("Calls {id} alone."), "origin": "composed", "inputs": given,
        "steps": {CALL: {"op": "use@1", "args": args}}, "outputs": {}, "cost": {"ns_per_px": f64::MAX}
    }})
}

fn refused(op: &Value, services: &Services) -> Vec<graph::Issue> {
    let options = check::CheckOptions {
        wide_fetches: true,
        table: services.get::<FrontEnd>().and_then(|f| (f.op_table)()),
        ..Default::default()
    };
    let checked = graph::read(op).and_then(|o| check::check_with(&o, options).map(drop));
    let issues = checked.err().into_iter().flatten();
    issues.filter(|i| i.code != "operator.value").collect()
}

pub(super) fn in_a_pack(
    name: &str,
    functions: &graph::Functions,
    services: &Services,
) -> Option<String> {
    let called = operator_of(name, &calling(name, &functions[name]))?;
    let issues = match graph::inline_functions(&called, functions, true) {
        Ok(flat) => refused(&flat, services),
        Err(issues) => issues,
    };
    let said: Vec<String> = issues.iter().map(|i| i.to_json().to_string()).collect();
    (!said.is_empty()).then(|| said.join("; "))
}

fn rule(doc: &Value, id: &str, item: &Value, services: &Services) -> Vec<Raised> {
    let called = operator_in(doc, id, &calling(id, &item["params"])).unwrap_or_default();
    let params = format!("items/{id}/params");
    refused(&called, services)
        .into_iter()
        .map(|i| {
            let step = i.step.as_deref().and_then(|s| s.strip_prefix(CALL));
            let path = match step.map(|s| s.trim_start_matches("__")) {
                Some(s) if !s.is_empty() => format!("{params}/steps/{s}"),
                _ => format!("{params}/steps"),
            };
            raised(i.code, path, i.message)
        })
        .collect()
}

pub(super) fn register(r: &mut Registrar) {
    r.kind(entry(), &[], "").refs(&CALLED).described("Steps a material's operators call by name, through typed inputs and outputs: flattened into each caller, up to 4 deep, before it is checked, costed and drawn.");
    r.host_rule("op.group", rule);
    for (code, meaning, fix) in [
        (
            groups::CYCLE,
            "An operator group reaches itself through the groups it calls.",
            "Break the cycle: give one of the groups the steps it needs in place of the call.",
        ),
        (
            groups::DEPTH,
            "Operator groups call each other more than 4 deep.",
            "Give a group near the bottom the steps of the one it calls.",
        ),
        (
            groups::SOCKET_TYPE,
            "A value that crosses into or out of an operator group doesn't fit the type its input or output declares.",
            "Give every input a value of its type, and every output a step of its name and type.",
        ),
    ] {
        r.code(code, meaning, fix, false);
    }
    let group = |id: &str, order: &str, input: &str, steps: Value| {
        json!({"id": id, "kind": GROUP_KIND, "name": id, "order": order, "params": {
            "about": "One link of a chain.", "inputs": {"x": input}, "outputs": {"y": "f32"}, "steps": steps
        }})
    };
    let calls = |next: &str| json!({"then": {"op": "use@1", "args": {"name": next, "x": "x"}}, "y": {"op": "add@1", "args": {"a": "then.y", "b": 0.1}}});
    let ends = || json!({"y": {"op": "mul@1", "args": {"a": "x", "b": 0.5}}});
    let figure = |title: &str, groups: &[Value]| {
        let material = json!({"id": "wear", "kind": "gpu.material@1", "name": "Wear", "order": "b0", "params": {
            "about": "Roughness from the first group.", "origin": "composed", "inputs": {},
            "steps": {"g": {"op": "use@1", "args": {"name": "g1", "x": 0.25}}},
            "outputs": {"roughness": "g.y"}, "cost": {"ns_per_px": 50}
        }});
        let mut items = json!({ "wear": material });
        for g in groups {
            items[g["id"].as_str().unwrap_or_default()] = g.clone();
        }
        box_figure(title, "figure", items)
    };
    let chain = |links: usize| -> Vec<Value> {
        (1..=links)
            .map(|k| {
                let steps = if k == links {
                    ends()
                } else {
                    calls(&format!("g{}", k + 1))
                };
                group(&format!("g{k}"), &format!("c{k}"), "f32", steps)
            })
            .collect()
    };
    let covers = json!({"kinds": [GROUP_KIND], "fields": [format!("{GROUP_KIND}/params/steps")]});
    r.fixture("groups", figure("Groups nested four deep", &chain(4)), None)
        .sidecar(json!({"codes": [], "covers": covers}));
    let around = [
        group("g1", "c1", "f32", calls("g2")),
        group("g2", "c2", "f32", calls("g1")),
    ];
    let mistyped = [group("g1", "c1", "vec3<f32>", ends())];
    for (name, title, groups, code) in [
        (
            "group-cycle",
            "Two groups that call each other",
            &around[..],
            groups::CYCLE,
        ),
        (
            "group-depth",
            "Groups nested five deep",
            &chain(5)[..],
            groups::DEPTH,
        ),
        (
            "group-socket",
            "A vector that leaves through an output typed as a number",
            &mistyped[..],
            groups::SOCKET_TYPE,
        ),
    ] {
        r.fixture(name, figure(title, groups), None)
            .planted()
            .sidecar(json!({"codes": [code], "covers": covers}));
    }
}
