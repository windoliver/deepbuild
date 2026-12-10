use serde_json::{json, Map, Value};

use crate::piece::PAGE;
use crate::world::{Shared, Stored, World};

impl World {
    pub fn ring(&self) -> Map<String, Value> {
        let mut out = Map::new();
        for (item, l) in self.piece.items.iter().zip(&self.lives) {
            let list: Vec<Value> = l
                .stored
                .iter()
                .map(|s| {
                    let (whole, pages): (bool, Vec<u32>) = match &s.memory {
                        Shared::Whole(m) => (true, (0..m.len() as u32).collect()),
                        Shared::Pages(p) => (false, p.keys().copied().collect()),
                    };
                    json!({"step": s.step, "whole": whole, "memory": pages.len() as u64 * PAGE, "pages": pages,
                        "globals": 8 * s.globals.len(), "bytes": s.bytes(), "ns": s.ns})
                })
                .collect();
            let bytes: u64 = l.stored.iter().map(Stored::bytes).sum();
            out.insert(
                item.id.clone(),
                json!({"budget": item.ring, "bytes": bytes, "spacing": l.spacing, "checkpoints": list}),
            );
        }
        out
    }
}
