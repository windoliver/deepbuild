use serde_json::{json, Value};

pub(super) fn redact(value: Value) -> Value {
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
