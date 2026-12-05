use std::path::Path;

use serde_json::{json, Value};

pub(super) fn copy_agents(socket: &Path, token: &str) -> Option<Value> {
    let mut client = deep_app::hub::HubClient::connect(socket).ok()?;
    client.hello_app(token).ok()?;
    client.call("agents.read", json!({})).ok().map(redact)
}

pub(super) fn copy_record(socket: &Path, token: &str) -> Result<Vec<Value>, String> {
    const PAGE: usize = 1000;
    let mut client = deep_app::hub::HubClient::connect(socket).map_err(|e| format!("{e:?}"))?;
    client.hello_app(token).map_err(|e| format!("{e:?}"))?;
    let (mut events, mut after) = (Vec::new(), 0);
    loop {
        let page = client
            .call("events.read", json!({"after": after, "limit": PAGE}))
            .map_err(|e| format!("{e:?}"))?;
        let read = page["events"].as_array().cloned().unwrap_or_default();
        let full = read.len() == PAGE || page["more"] == true;
        events.extend(read.into_iter().map(redact));
        after = page["log_pos"].as_u64().unwrap_or(after);
        if !full {
            return Ok(events);
        }
    }
}

fn redact(value: Value) -> Value {
    const KEYS: &[&str] = &[
        "token",
        "secret",
        "password",
        "credential",
        "authorization",
        "cookie",
        "api_key",
        "private_key",
    ];
    const SHAPES: &[&str] = &[
        "sk-",
        "ghp_",
        "gho_",
        "github_pat_",
        "xoxb-",
        "xoxp-",
        "AKIA",
        "-----BEGIN",
    ];
    match value {
        Value::Object(fields) => Value::Object(
            fields
                .into_iter()
                .map(|(key, v)| {
                    let lower = key.to_ascii_lowercase();
                    if KEYS.iter().any(|k| lower.contains(k)) && !v.is_null() {
                        (key, json!("[redacted]"))
                    } else {
                        (key, redact(v))
                    }
                })
                .collect(),
        ),
        Value::Array(items) => Value::Array(items.into_iter().map(redact).collect()),
        Value::String(s) if SHAPES.iter().any(|shape| s.contains(shape)) => json!("[redacted]"),
        other => other,
    }
}
