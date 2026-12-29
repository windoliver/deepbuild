use deep_canvas::registry::SealError;
use serde_json::{json, Value};

pub(crate) fn seal_refused(err: &SealError) -> Value {
    let mut line = json!({
        "ok": false,
        "code": "seal_refused",
        "reason": err.code,
        "modules": err.modules,
        "operators": err.operators,
        "arrays": err.arrays,
        "what": err.what,
    });
    if let Some(interface) = &err.interface {
        line["interface"] = json!(interface);
    }
    if !err.implementations.is_empty() {
        line["implementations"] = json!(err.implementations);
    }
    if let Some(r) = &err.registry {
        line["registry"] = json!(r.name);
        line["entries"] = json!(r.entries);
        line["rules"] = json!(r.rules);
        for (k, v) in &r.report {
            line[k.as_str()] = v.clone();
        }
        if !r.passes.is_empty() {
            line["passes"] = json!(r.passes);
        }
    }
    if let Some(over) = err.overrun_bytes {
        line["overrun_bytes"] = json!(over);
    }
    if !err.kinds.is_empty() {
        line["kinds"] = json!(err.kinds);
    }
    line
}
