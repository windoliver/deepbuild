use serde_json::Value;

pub(crate) struct Refusal(pub(crate) Value);

impl Refusal {
    pub(crate) fn new(code: &str, reason: impl Into<String>) -> Refusal {
        Refusal(crate::refused(code, reason))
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
