#![allow(dead_code)]

use std::rc::Rc;

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use deep_logic::piece::{self, History, Piece};
use deep_logic::Planted;
use serde_json::{json, Map, Value};

pub const SECOND: i64 = 705_600_000;
pub const PRINT: &str = "DEEP_5364B_RECORD";

pub fn program(text: &str) -> Vec<u8> {
    wat::parse_str(text).unwrap_or_else(|e| panic!("the program assembles: {e}"))
}

pub fn document(seed: i64, controls: Value, items: &[(&str, &[u8], Value)]) -> Value {
    let (mut assets, mut list) = (Map::new(), Map::new());
    for (id, bytes, params) in items {
        let sha = deep_canvas_sandbox::rewrite::hash(bytes);
        assets.insert(sha.clone(), json!(B64.encode(bytes)));
        let mut params = params.clone();
        params["program"] = json!(sha);
        list.insert(id.to_string(), json!({"kind": "logic@1", "params": params}));
    }
    json!({"seed": seed, "controls": controls, "assets": assets, "items": list})
}

pub fn checked(document: &Value) -> Rc<Piece> {
    let piece = piece::check(document, &Planted::default(), &mut History::new()).unwrap_or_else(|r| panic!("the piece is checked: {}", r.0));
    Rc::new(piece)
}

pub fn untimed(v: &Value) -> Value {
    match v {
        Value::Object(o) => Value::Object(
            o.iter()
                .filter(|(k, _)| !(*k == "ns" || *k == "ms" || k.ends_with("_ns") || k.ends_with("_ms") || *k == "compares"))
                .map(|(k, v)| (k.clone(), untimed(v)))
                .collect(),
        ),
        Value::Array(a) => Value::Array(a.iter().map(untimed).collect()),
        other => other.clone(),
    }
}

pub fn sha(v: &Value) -> String {
    use sha2::Digest as _;
    sha2::Sha256::digest(v.to_string().as_bytes()).iter().map(|b| format!("{b:02x}")).collect()
}

pub fn first_difference(a: &[Value], b: &[Value]) -> Option<usize> {
    (0..a.len().max(b.len())).find(|&i| a.get(i) != b.get(i))
}

pub fn recorded_fixture(id: &str, name: &str) -> Value {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/acceptance/2662-redraft-5364b/fixtures").join(name);
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("BLOCKED: {id}: {} reads: {e}", path.display()));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("BLOCKED: {id}: {} is JSON: {e}", path.display()))
}
