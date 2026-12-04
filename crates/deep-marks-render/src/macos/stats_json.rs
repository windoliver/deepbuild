use serde_json::{json, Value};

pub(super) fn stats_json(s: &deep_images::Stats) -> Value {
    json!({
        "bytes": s.bytes, "budget": s.budget, "entries": s.entries, "pending": s.pending,
        "decoded": s.decoded, "failed": s.failed, "cancelled": s.cancelled, "evicted": s.evicted,
        "decode_ms": s.decode_ms,
    })
}
