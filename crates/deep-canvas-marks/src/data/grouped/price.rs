use serde_json::Value;

use super::{told, Kind};
use crate::places::hex::SIDES;

const QUAD: usize = 4;

pub fn vertices(doc: &Value, id: &str, item: &Value) -> Option<f64> {
    let items = doc.get("items")?.as_object()?;
    let set = told((id, item, items), None).ok()??;
    let drawn = match &set.kind {
        Kind::Cluster(_) => set.groups(0).len() * QUAD,
        Kind::Hex { .. } => set.groups(0).len() * SIDES,
        Kind::Heat { .. } => QUAD,
    };
    Some(drawn as f64)
}
