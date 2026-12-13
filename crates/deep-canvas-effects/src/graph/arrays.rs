use serde_json::Value;

use super::{From, Sc, Ty};

fn lanes_of(as_: &str) -> Option<(Sc, u8)> {
    match as_ {
        "f32" => Some((Sc::F32, 1)),
        "i32" => Some((Sc::I32, 1)),
        "u32" => Some((Sc::U32, 1)),
        "vec2" => Some((Sc::F32, 2)),
        "vec4" => Some((Sc::F32, 4)),
        _ => None,
    }
}

impl From {
    pub fn lanes(&self) -> u8 {
        match self {
            From::Attribute { lanes, .. } => *lanes,
            From::Array { as_, .. } => lanes_of(as_).map_or(1, |l| l.1),
            _ => 1,
        }
    }
}

pub(super) fn array_from(a: &Value) -> From {
    From::Array {
        source: a.get("source").and_then(Value::as_str).unwrap_or("").into(),
        as_: a.get("as").and_then(Value::as_str).unwrap_or("").into(),
        count: a
            .get("count")
            .and_then(Value::as_u64)
            .map_or(0, |n| n.min(u64::from(u32::MAX)) as u32),
    }
}

pub(super) fn layers_from(layers: &[Value]) -> Result<From, &'static str> {
    let sha = |l: &Value| {
        l.as_str()
            .filter(|s| s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()))
            .map(str::to_ascii_lowercase)
    };
    let shas: Option<Vec<String>> = layers.iter().map(sha).collect();
    let shas = shas.filter(|s| !s.is_empty());
    shas.map(From::Layers)
        .ok_or("a layers texture names one or more images by SHA-256")
}

pub(super) fn array_ty(as_: &str, count: u32, declared: Option<Ty>) -> Result<Ty, &'static str> {
    match lanes_of(as_) {
        Some((sc, lanes)) if declared.is_none_or(|t| t == Ty::V(sc, lanes)) => {
            Ok(Ty::Storage(sc, count))
        }
        Some(_) => Err("an array input's type is its as"),
        None => Err("an array input's as is f32, i32, u32, vec2 or vec4"),
    }
}
