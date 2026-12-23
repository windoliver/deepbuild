use serde_json::{json, Value};

pub(crate) struct Refusal(pub(crate) Value);

impl Refusal {
    pub(crate) fn new(code: &str, reason: impl Into<String>) -> Refusal {
        Refusal(refused(code, reason))
    }
}

impl From<Value> for Refusal {
    fn from(reply: Value) -> Refusal {
        Refusal(reply)
    }
}

impl From<Refusal> for Value {
    fn from(r: Refusal) -> Value {
        r.0
    }
}

pub fn answered(reply: Result<Value, Value>) -> Value {
    match reply {
        Ok(v) | Err(v) => v,
    }
}

pub fn refused(code: &str, reason: impl Into<String>) -> Value {
    json!({"code": code, "reason": reason.into()})
}
