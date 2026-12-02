use std::collections::{BTreeMap, BTreeSet};

use naga::{AddressSpace, Module, TypeInner};
use serde_json::{json, Map, Value};

use crate::graph::{Issue, Ty};

mod canon;
mod lower;
mod text;
mod written;

pub use canon::{canonical_lined, canonical_op};
pub use written::module as as_written;

pub use lower::source_issue;
use lower::{Lower, Val};

pub const MAX_BYTES: usize = 64 * 1024;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Dialect {
    Wgsl,
    Glsl,
}

impl Dialect {
    pub fn name(self) -> &'static str {
        match self {
            Dialect::Wgsl => "wgsl",
            Dialect::Glsl => "glsl",
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Plants {
    pub swapped_select: bool,
    pub drops_clamp: bool,
    pub parse_only: bool,
    pub while_as_for: bool,
    pub rem_for_mod: bool,
    pub loop_to_wgpu: bool,
    pub declared_exact: bool,
    pub to_naga: bool,
    pub reestimates: bool,
}

pub const PLANTED: &[&str] = &[
    "select_arms_swapped",
    "drops_clamp",
    "precedence_from_parse",
    "while_as_64_trips",
    "glsl_mod_as_rem",
    "loop_left_to_wgpu",
    "function_declared_exact",
    "source_to_naga",
    "reestimates_published",
];

impl Plants {
    pub fn named(name: Option<&str>) -> Plants {
        Plants {
            swapped_select: name == Some(PLANTED[0]),
            drops_clamp: name == Some(PLANTED[1]),
            parse_only: name == Some(PLANTED[2]),
            while_as_for: name == Some(PLANTED[3]),
            rem_for_mod: name == Some(PLANTED[4]),
            loop_to_wgpu: name == Some(PLANTED[5]),
            declared_exact: name == Some(PLANTED[6]),
            to_naga: name == Some(PLANTED[7]),
            reestimates: name == Some(PLANTED[8]),
        }
    }
}

#[derive(Clone, Debug)]
pub struct Lowered {
    pub op: Value,
    pub lines: BTreeMap<String, (u32, u32)>,
}

pub fn asset(op: &Value) -> Option<(Dialect, &str)> {
    let s = op.get("source")?;
    for d in [Dialect::Wgsl, Dialect::Glsl] {
        if let Some(a) = s.get(d.name()).and_then(Value::as_str) {
            return Some((d, a));
        }
    }
    None
}

fn entry_name(kind: &str, d: Dialect) -> &'static str {
    match (d, kind) {
        (Dialect::Glsl, _) => "mainImage",
        (_, "material") => "material",
        (_, "compute") => "compute",
        _ => "p_ss",
    }
}

const ENTRIES: &[&str] = &["material", "p_ss", "compute", "mainImage", "main"];

const STEPS: &[(&str, &str, &str)] = &[
    ("screen_uv", "vec2<f32>", "screen_uv@1"),
    ("uv0", "vec2<f32>", "uv0@1"),
    ("pixel", "vec2<u32>", "pixel@1"),
    ("element", "u32", "element@1"),
    ("seed", "u32", "seed@1"),
];

fn wgsl_type(t: &str) -> Option<String> {
    match Ty::parse(t)? {
        Ty::V(..) | Ty::Mat(_) => Ty::parse(t).map(|x| x.wgsl()),
        _ => None,
    }
}

fn prelude(op: &Value, src: &str, d: Dialect) -> String {
    let kind = op["kind"].as_str().unwrap_or("pass");
    if d == Dialect::Glsl || kind == "function" {
        return String::new();
    }
    let mut p = String::from("\n");
    let inputs = op["inputs"].as_object().cloned().unwrap_or_default();
    let mut binding = 0;
    let mut members = Vec::new();
    for (name, i) in &inputs {
        let t = i["type"].as_str().unwrap_or("f32");
        if t.starts_with("texture") {
            p.push_str(&format!(
                "@group(1) @binding({binding}) var {name}: texture_2d<f32>;\n"
            ));
            p.push_str(&format!(
                "@group(1) @binding({}) var {name}_sampler: sampler;\n",
                binding + 1
            ));
            binding += 2;
        } else if let Some(w) = wgsl_type(t) {
            members.push(format!("{name}: {w}"));
        }
    }
    let bit = match kind {
        "material" => crate::table::MATERIAL,
        "compute" => crate::table::COMPUTE,
        _ => crate::table::PASS,
    };
    for (name, ty, step) in STEPS {
        let usable = crate::table::def(step).is_some_and(|d| d.kinds & bit != 0);
        if usable && !inputs.contains_key(*name) {
            members.push(format!("{name}: {ty}"));
        }
    }
    if members.is_empty() {
        members.push("unused: u32".into());
    }
    p.push_str(&format!("struct In {{ {} }}\n", members.join(", ")));
    let mut outs = Vec::new();
    for (name, o) in op["outputs"].as_object().into_iter().flatten() {
        if let Some(st) = o.get("storage") {
            let sc = st["type"].as_str().unwrap_or("u32");
            let atomic = text::atomic_target(src, name);
            let elem = if atomic {
                format!("atomic<{sc}>")
            } else {
                sc.to_string()
            };
            p.push_str(&format!(
                "@group(2) @binding({binding}) var<storage, read_write> {name}: array<{elem}>;\n"
            ));
            binding += 1;
        } else if let Some(w) = o["type"].as_str().and_then(wgsl_type) {
            outs.push(format!("{name}: {w}"));
        }
    }
    if kind != "compute" {
        if outs.is_empty() {
            outs.push("color: vec4<f32>".into());
        }
        p.push_str(&format!("struct Out {{ {} }}\n", outs.join(", ")));
    }
    p
}

fn parse(full: &str, d: Dialect, own: usize) -> Result<Module, Vec<Issue>> {
    match d {
        Dialect::Wgsl => naga::front::wgsl::parse_str(full).map_err(|e| {
            let at = e
                .location(full)
                .filter(|l| (l.offset as usize) < own)
                .map_or((1, 1), |l| (l.line_number, l.line_position));
            let msg = e.message().to_string();
            let construct = if msg.contains("cyclic") || msg.contains("recursive") {
                "recursion"
            } else {
                "syntax"
            };
            vec![source_issue("operator_source", at, construct, msg)]
        }),
        Dialect::Glsl => {
            let mut f = naga::front::glsl::Frontend::default();
            let opts = naga::front::glsl::Options::from(naga::ShaderStage::Fragment);
            f.parse(&opts, full).map_err(|e| {
                let first = e.errors.into_iter().next();
                let (at, msg) = match first {
                    Some(e) => {
                        let at = e
                            .meta
                            .to_range()
                            .filter(|r| r.start < own)
                            .map_or((1, 1), |r| text::line_col(full, r.start));
                        (at, format!("{}", e.kind))
                    }
                    None => ((1, 1), "the GLSL front end refused the source".to_string()),
                };
                let unknown = msg
                    .strip_prefix("Unknown function '")
                    .and_then(|r| r.split('\'').next())
                    .map(str::to_string);
                let construct = match unknown {
                    Some(f) if text::declares_fn(full, &f) => format!("recursion {f}"),
                    _ if msg.contains("recurs") => "recursion".to_string(),
                    _ => "syntax".to_string(),
                };
                vec![source_issue("operator_source", at, &construct, msg)]
            })
        }
    }
}

pub fn lower(op: &Value, src: &str, plants: &Plants) -> Result<Lowered, Vec<Issue>> {
    let Some((d, _)) = asset(op) else {
        return Err(vec![Issue::at_path(
            "operator_source",
            "source",
            "source is {wgsl: asset ID} or {glsl: asset ID}",
        )]);
    };
    if src.len() > MAX_BYTES {
        return Err(vec![source_issue(
            "operator_limit",
            (1, 1),
            "source",
            format!("the source is {} bytes, more than 64 KB", src.len()),
        )]);
    }
    let kind = op["kind"].as_str().unwrap_or("pass");
    if d == Dialect::Wgsl && !plants.parse_only {
        if let Some((at, construct)) = text::bitwise_mix(src) {
            let lc = text::line_col(src, at);
            return Err(vec![source_issue(
                "operator_source",
                lc,
                &construct,
                format!("WGSL refuses {construct}: parenthesize the bitwise operation"),
            )]);
        }
    }
    if d == Dialect::Glsl {
        if let Some(at) = text::directive(src, "extension") {
            return Err(vec![source_issue(
                "operator_source",
                at,
                "#extension",
                "an extension directive has no public step".into(),
            )]);
        }
    }
    let (mut glsl_src, uniforms) = text::glsl_uniforms(&text::blank_version(src));
    if plants.rem_for_mod {
        glsl_src = "float rem_mod(float a, float b); ".to_string()
            + &glsl_src.replace("mod(", "rem_mod(")
            + "\nfloat rem_mod(float a, float b) { return a - b * trunc(a / b); }\n";
    }
    let pre = prelude(op, src, d);
    let mut full = String::with_capacity(src.len() + pre.len() + 32);
    match d {
        Dialect::Glsl => full.push_str(&glsl_src),
        Dialect::Wgsl => full.push_str(&text::reserved(src)),
    }
    full.push_str(&pre);
    if d == Dialect::Glsl {
        full.push_str("\nvoid main() {}\n");
    }
    let own = if d == Dialect::Glsl {
        glsl_src.len()
    } else {
        src.len()
    };
    let m = parse(&full, d, own)?;
    let function = kind == "function";
    let entry = if function {
        op["entry"].as_str().unwrap_or("main")
    } else {
        entry_name(kind, d)
    };
    let mut issues = Vec::new();
    let mut lw = Lower::new(&m, &full, own, kind == "compute", d == Dialect::Glsl);
    lw.plants = *plants;
    lw.maxima = op["inputs"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(k, i)| Some((k.clone(), i["range"].get(1)?.as_f64()?)))
        .collect();
    lw.inputs = op["inputs"]
        .as_object()
        .map(|o| o.keys().cloned().collect())
        .unwrap_or_default();
    for (name, i) in op["inputs"].as_object().into_iter().flatten() {
        let from = &i["from"];
        let marker = if from == "t" || from == "time" || from["time"] == "t" {
            Some("@t")
        } else if from == "screen_size" || from["view"] == "screen_size" {
            Some("@screen_size")
        } else {
            None
        };
        if let Some(m) = marker {
            lw.markers.insert(name.clone(), m.to_string());
        }
    }
    let declared: BTreeSet<String> = lw.inputs.iter().cloned().collect();
    let outputs: Vec<String> = op["outputs"]
        .as_object()
        .map(|o| o.keys().cloned().collect())
        .unwrap_or_default();
    for (h, g) in m.global_variables.iter() {
        let span = m.global_variables.get_span(h);
        let name = g.name.clone().unwrap_or_default();
        let at = span
            .to_range()
            .map_or((1, 1), |r| text::line_col(&full, r.start));
        let at = if d == Dialect::Glsl {
            text::word_at(src, at.0, &name).unwrap_or(at)
        } else {
            at
        };
        let mine = span.to_range().is_some_and(|r| r.start < own);
        let inner = &m.types[g.ty].inner;
        let opaque = matches!(inner, TypeInner::Image { .. } | TypeInner::Sampler { .. });
        if d == Dialect::Glsl && mine {
            if opaque {
                match inner {
                    TypeInner::Sampler { .. } => {
                        lw.bind.insert(h, Val::Sampler);
                    }
                    _ if declared.contains(&name)
                        && op["inputs"][&name]["type"]
                            .as_str()
                            .is_some_and(|t| t.starts_with("texture")) =>
                    {
                        lw.bind.insert(h, Val::Tex(name));
                    }
                    _ => issues.push(source_issue(
                        "operator_source",
                        at,
                        &format!("sampler {name}"),
                        format!("{name} is a sampler the operator doesn't declare as an input"),
                    )),
                }
                continue;
            }
            if matches!(g.space, AddressSpace::Uniform | AddressSpace::Handle)
                || g.binding.is_some()
            {
                if declared.contains(&name) {
                    let v = Val::A(json!(lw
                        .markers
                        .get(&name)
                        .cloned()
                        .unwrap_or(name.clone())));
                    lw.bind.insert(h, v);
                } else {
                    issues.push(source_issue(
                        "operator_source",
                        at,
                        &format!("uniform {name}"),
                        format!("{name} is a uniform the operator doesn't declare as an input"),
                    ));
                }
                continue;
            }
            if matches!(g.space, AddressSpace::Private)
                && g.name.as_deref().is_some_and(|n| n.starts_with("gl_"))
            {
                continue;
            }
            if uniforms.contains(&name) {
                if declared.contains(&name)
                    && !op["inputs"][&name]["type"]
                        .as_str()
                        .is_some_and(|t| t.starts_with("texture"))
                {
                    lw.bind.insert(
                        h,
                        Val::A(json!(lw
                            .markers
                            .get(&name)
                            .cloned()
                            .unwrap_or(name.clone()))),
                    );
                } else {
                    issues.push(source_issue(
                        "operator_source",
                        at,
                        &format!("uniform {name}"),
                        format!(
                            "{name} is a uniform the operator doesn't declare as a value input"
                        ),
                    ));
                }
                continue;
            }
            if name.ends_with("_smp") && uniforms.contains(name.trim_end_matches("_smp")) {
                lw.bind.insert(h, Val::Sampler);
                continue;
            }
            if matches!(g.space, AddressSpace::Private) {
                issues.push(source_issue(
                    "operator_source",
                    at,
                    &format!("global {name}"),
                    format!("{name} is a global of the source's own"),
                ));
                continue;
            }
            continue;
        }
        if mine {
            let construct = if g.binding.is_some() {
                format!("binding {name}")
            } else {
                format!("global {name}")
            };
            issues.push(source_issue("operator_source", at, &construct, format!("{construct}: a source declares no binding or global of its own; its values come from the operator's declared inputs")));
            continue;
        }
        let v = match inner {
            TypeInner::Sampler { .. } => Val::Sampler,
            TypeInner::Image { .. } => Val::Tex(name),
            _ if outputs.contains(&name) || declared.contains(&name) => Val::Buf(name),
            _ => Val::Void,
        };
        lw.bind.insert(h, v);
    }
    for (h, o) in m.overrides.iter() {
        let at = m
            .overrides
            .get_span(h)
            .to_range()
            .map_or((1, 1), |r| text::line_col(&full, r.start));
        issues.push(source_issue(
            "operator_source",
            at,
            &format!("override {}", o.name.clone().unwrap_or_default()),
            "an override is the source's own".into(),
        ));
    }
    let mut entry_fn = None;
    for (h, f) in m.functions.iter() {
        let name = f.name.as_deref().unwrap_or("");
        let span = m.functions.get_span(h);
        let mine = span.to_range().is_some_and(|r| r.start < own);
        if !mine {
            continue;
        }
        if name == entry {
            entry_fn = Some(h);
        } else if !function && ENTRIES.contains(&name) && !(d == Dialect::Glsl && name == "main") {
            let at = span
                .to_range()
                .map_or((1, 1), |r| text::line_col(&full, r.start));
            issues.push(source_issue(
                "operator_source",
                at,
                &format!("second entry {name}"),
                format!("{name} would be a second entry: a {kind} source has one, fn {entry}"),
            ));
        }
    }
    for ep in &m.entry_points {
        if d == Dialect::Glsl && ep.name == "main" {
            continue;
        }
        issues.push(source_issue(
            "operator_source",
            (1, 1),
            &format!("second entry {}", ep.name),
            format!(
                "{} would be a second entry: a {kind} source has one, fn {entry}",
                ep.name
            ),
        ));
    }
    let Some(entry_fn) = entry_fn else {
        issues.push(source_issue(
            "operator_source",
            (1, 1),
            &format!("entry {entry}"),
            format!("a {kind} source has one entry, fn {entry}"),
        ));
        return Err(issues);
    };
    if !issues.is_empty() {
        return Err(issues);
    }
    let f = &m.functions[entry_fn];
    let args: Vec<Val> = match d {
        _ if function => f
            .arguments
            .iter()
            .enumerate()
            .map(|(k, a)| {
                let n = a
                    .name
                    .clone()
                    .filter(|n| declared.contains(n))
                    .or_else(|| lw.inputs.get(k).cloned());
                n.map_or(Val::Void, |n| Val::A(json!(n)))
            })
            .collect(),
        Dialect::Wgsl => f.arguments.iter().map(|_| Val::In).collect(),
        Dialect::Glsl => vec![Val::Void, Val::A(json!("@coord"))],
    };
    let at = m
        .functions
        .get_span(entry_fn)
        .to_range()
        .map_or((1, 1), |r| text::line_col(&full, r.start));
    let ret = lw.function(entry_fn, args, at, Vec::new());
    let out_value = match d {
        Dialect::Wgsl => ret,
        Dialect::Glsl => lw.glsl_out(),
    };
    if !lw.issues.is_empty() {
        return Err(std::mem::take(&mut lw.issues));
    }
    let mut outs = Map::new();
    match (&out_value, d, kind) {
        (Val::Fields(f), Dialect::Wgsl, _) => {
            let names = out_names(&m, entry_fn);
            for (n, v) in names.iter().zip(f) {
                outs.insert(n.clone(), lw.output_arg(v, at));
            }
        }
        (v, _, "function") => {
            if let Some(n) = outputs.first() {
                outs.insert(n.clone(), lw.output_arg(v, at));
            }
        }
        (_, _, "compute") => {}
        (v, Dialect::Glsl, _) => {
            outs.insert("color".into(), lw.output_arg(v, at));
        }
        _ => {}
    }
    let mut steps = lw.steps.first().cloned().unwrap_or_default();
    let roots: Vec<Value> = outs.values().cloned().collect();
    prune(&mut steps, &roots);
    if function {
        let mut taken = BTreeSet::new();
        for (port, v) in outs.iter_mut() {
            let from = v.as_str().map(str::to_string);
            match from {
                Some(id) if steps.contains_key(&id) && taken.insert(id.clone()) => {
                    lower::rename(&mut steps, &id, port);
                    if let Some(l) = lw.lines.remove(&id) {
                        lw.lines.insert(port.clone(), l);
                    }
                }
                _ => {
                    steps.insert(port.clone(), json!({"op": "select@1", "args": {"f": v.clone(), "t": v.clone(), "cond": true}}));
                    lw.lines.insert(port.clone(), at);
                }
            }
            *v = json!(port);
        }
    }
    let lines: BTreeMap<String, (u32, u32)> = lw
        .lines
        .into_iter()
        .filter(|(k, _)| present(&steps, k))
        .collect();
    let mut lowered = op.clone();
    let o = lowered.as_object_mut().expect("an operator is an object");
    o.remove("source");
    o.insert("steps".into(), Value::Object(steps));
    if let Some(inputs) = o.get_mut("inputs").and_then(Value::as_object_mut) {
        inputs.retain(|k, _| !lw.markers.contains_key(k));
    }
    let mut outputs = op["outputs"].as_object().cloned().unwrap_or_default();
    for (k, v) in outs {
        if outputs.get(&k).is_some_and(|x| x.is_object()) && kind == "compute" {
            continue;
        }
        outputs.insert(k, v);
    }
    o.insert("outputs".into(), Value::Object(outputs));
    let mut out = Lowered { op: lowered, lines };
    apply_plants(&mut out, plants);
    Ok(out)
}

fn apply_plants(l: &mut Lowered, p: &Plants) {
    let Some(steps) = l.op["steps"].as_object_mut() else {
        return;
    };
    if p.swapped_select {
        for s in steps.values_mut() {
            if s["op"] == "select@1" {
                let f = s["args"]["f"].clone();
                s["args"]["f"] = s["args"]["t"].clone();
                s["args"]["t"] = f;
            }
        }
    }
    if p.drops_clamp {
        let ids: Vec<String> = steps
            .iter()
            .filter(|(_, s)| s["op"] == "clamp@1")
            .map(|(k, _)| k.clone())
            .collect();
        for id in ids {
            let x = l.op["steps"][&id]["args"]["x"].clone();
            if let Some(s) = l.op["steps"].as_object_mut() {
                s.remove(&id);
            }
            replace_ref(&mut l.op, &id, &x);
        }
    }
}

fn replace_ref(v: &mut Value, id: &str, with: &Value) {
    match v {
        Value::String(s) if s == id => *v = with.clone(),
        Value::Array(a) => a.iter_mut().for_each(|x| replace_ref(x, id, with)),
        Value::Object(o) => {
            for (k, x) in o.iter_mut() {
                if k != "op" {
                    replace_ref(x, id, with);
                }
            }
        }
        _ => {}
    }
}

fn out_names(m: &Module, f: naga::Handle<naga::Function>) -> Vec<String> {
    let Some(r) = &m.functions[f].result else {
        return Vec::new();
    };
    match &m.types[r.ty].inner {
        TypeInner::Struct { members, .. } => members
            .iter()
            .map(|x| x.name.clone().unwrap_or_default())
            .collect(),
        _ => vec!["color".into()],
    }
}

fn present(steps: &Map<String, Value>, id: &str) -> bool {
    steps.contains_key(id)
        || steps.values().any(|s| {
            s["args"]["body"]
                .as_object()
                .is_some_and(|b| present(b, id))
        })
}

fn refs(v: &Value, out: &mut Vec<String>) {
    match v {
        Value::String(s) => out.push(s.split('.').next().unwrap_or(s).to_string()),
        Value::Array(a) => a.iter().for_each(|x| refs(x, out)),
        Value::Object(o) => {
            for (k, x) in o {
                if !crate::graph::LITERAL_FIELDS.contains(&k.as_str()) && k != "op" {
                    refs(x, out);
                }
            }
        }
        _ => {}
    }
}

const EFFECTS: &[&str] = &[
    "discard_if@1",
    "write@1",
    "atomic_add@1",
    "atomic_min@1",
    "atomic_max@1",
    "atomic_and@1",
    "atomic_or@1",
    "atomic_xor@1",
];

fn effectful(s: &Value) -> bool {
    s["op"].as_str().is_some_and(|o| EFFECTS.contains(&o))
        || s["args"]["body"]
            .as_object()
            .is_some_and(|b| b.values().any(effectful))
}

fn prune(steps: &mut Map<String, Value>, roots: &[Value]) {
    let mut live: BTreeSet<String> = BTreeSet::new();
    let mut todo: Vec<String> = Vec::new();
    for r in roots {
        refs(r, &mut todo);
    }
    for (k, s) in steps.iter() {
        if effectful(s) {
            todo.push(k.clone());
        }
    }
    while let Some(id) = todo.pop() {
        if !steps.contains_key(&id) || !live.insert(id.clone()) {
            continue;
        }
        let s = &steps[&id];
        let mut out = Vec::new();
        let mut args = s["args"].clone();
        if let Some(body) = args.get_mut("body").and_then(Value::as_object_mut) {
            let accs: Vec<Value> = body
                .keys()
                .filter(|k| s["args"]["accumulate"].get(k.as_str()).is_some())
                .map(|k| json!(k))
                .collect();
            let mut extra = accs.clone();
            if let Some(stop) = s["args"].get("stop_if") {
                extra.push(stop.clone());
            }
            prune(body, &extra);
            for b in body.values() {
                refs(&b["args"], &mut out);
                if let Some(w) = b.get("when") {
                    refs(w, &mut out);
                }
            }
            let pruned = Value::Object(body.clone());
            if let Some(x) = steps.get_mut(&id) {
                x["args"]["body"] = pruned;
            }
        }
        let s = &steps[&id];
        refs(&s["args"], &mut out);
        if let Some(w) = s.get("when") {
            refs(w, &mut out);
        }
        todo.extend(out);
    }
    steps.retain(|k, _| live.contains(k));
}

pub fn lined(mut issues: Vec<Issue>, lines: &BTreeMap<String, (u32, u32)>) -> Vec<Issue> {
    for i in &mut issues {
        if i.line.is_some() {
            continue;
        }
        let Some(step) = &i.step else { continue };
        let head = step.split("__").next().unwrap_or(step);
        if let Some((l, c)) = lines.get(step.as_str()).or_else(|| lines.get(head)) {
            i.line = Some(*l);
            i.column = Some(*c);
        }
    }
    issues
}

pub fn canonical(op: &Value) -> Value {
    canon::canonical_lined(op, &BTreeMap::new())
}

type Reader = Box<dyn Fn(&str) -> Option<String> + Send + Sync>;

static READER: std::sync::RwLock<Option<Reader>> = std::sync::RwLock::new(None);

pub fn set_reader(r: Reader) {
    *READER.write().unwrap_or_else(|e| e.into_inner()) = Some(r);
}

pub fn read_asset(sha: &str) -> Option<String> {
    READER
        .read()
        .unwrap_or_else(|e| e.into_inner())
        .as_ref()
        .and_then(|r| r(sha))
}

pub fn lower_function(
    name: &str,
    f: &Value,
    src: &str,
    plants: &Plants,
) -> Result<Lowered, Vec<Issue>> {
    let short = name.split('@').next().unwrap_or(name);
    let short = short.rsplit('.').next().unwrap_or(short);
    let mut inputs = Map::new();
    for (k, t) in f["ports"]["in"].as_object().into_iter().flatten() {
        let t = t.as_str().or_else(|| t["type"].as_str()).unwrap_or("f32");
        inputs.insert(k.clone(), json!({"type": t}));
    }
    let outputs: Map<String, Value> = f["ports"]["out"].as_object().cloned().unwrap_or_default();
    let op = json!({
        "id": name, "kind": "function", "entry": short, "about": f["about"],
        "inputs": inputs, "outputs": outputs, "source": f["source"],
    });
    let l = lower(&op, src, plants)?;
    let mut g = f.clone();
    if let Some(o) = g.as_object_mut() {
        o.remove("source");
        o.insert("steps".into(), l.op["steps"].clone());
    }
    Ok(Lowered {
        op: g,
        lines: l.lines,
    })
}

pub fn pack_asset(manifest: &Value, id: &str) -> Option<String> {
    let a = manifest["assets"]
        .as_array()?
        .iter()
        .find(|a| a["sha256"] == id || a["id"] == id || a["path"] == id)?;
    let hex = a["hex"].as_str()?;
    let bytes: Option<Vec<u8>> = (0..hex.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(hex.get(i..i + 2)?, 16).ok())
        .collect();
    String::from_utf8(bytes?).ok()
}

pub fn canonical_hash(op: &Value) -> String {
    canonical(op)["hash"]
        .as_str()
        .unwrap_or_default()
        .to_string()
}
