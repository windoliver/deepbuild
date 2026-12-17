use std::collections::BTreeMap;

use serde_json::Value;

use crate::graph::Issue;

mod canon;

pub use canon::{canonical_lined, canonical_op};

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

pub type Lower = fn(&Value, &str, &Plants) -> Result<Lowered, Vec<Issue>>;

pub type LowerFunction = fn(&str, &Value, &str, &Plants) -> Result<Lowered, Vec<Issue>>;

pub struct FrontEnd {
    pub lower: Lower,
    pub lower_function: LowerFunction,
    pub read: fn(&str) -> Option<String>,
    pub op_table: fn() -> Option<&'static crate::table::Override>,
}

pub fn refs(v: &Value, out: &mut Vec<String>) {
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
    "store@1",
    "atomic_add@1",
    "atomic_min@1",
    "atomic_max@1",
    "atomic_and@1",
    "atomic_or@1",
    "atomic_xor@1",
];

pub fn effectful(s: &Value) -> bool {
    s["op"].as_str().is_some_and(|o| EFFECTS.contains(&o))
        || s["args"]["body"]
            .as_object()
            .is_some_and(|b| b.values().any(effectful))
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
