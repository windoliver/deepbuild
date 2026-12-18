use serde_json::{json, Map, Value};

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Issue {
    pub code: &'static str,
    pub step: Option<String>,
    pub item: Option<String>,
    pub path: Option<String>,
    pub line: Option<u32>,
    pub column: Option<u32>,
    pub construct: Option<String>,
    pub reason: Option<&'static str>,
    pub op: Option<String>,
    pub input: Option<String>,
    pub function: Option<String>,
    pub message: String,
}

impl Issue {
    pub fn new(code: &'static str, message: impl Into<String>) -> Issue {
        Issue {
            code,
            message: message.into(),
            ..Issue::default()
        }
    }

    pub fn at_step(code: &'static str, step: &str, message: impl Into<String>) -> Issue {
        Issue {
            step: Some(step.into()),
            ..Issue::new(code, message)
        }
    }

    pub fn at_path(code: &'static str, path: &str, message: impl Into<String>) -> Issue {
        Issue {
            path: Some(path.into()),
            ..Issue::new(code, message)
        }
    }

    pub fn to_json(&self) -> Value {
        let mut o = Map::new();
        o.insert("code".into(), json!(self.code));
        o.insert("severity".into(), json!("error"));
        for (k, v) in [
            ("step", &self.step),
            ("item", &self.item),
            ("path", &self.path),
            ("construct", &self.construct),
            ("op", &self.op),
            ("input", &self.input),
            ("function", &self.function),
        ] {
            if let Some(v) = v {
                o.insert(k.into(), json!(v));
            }
        }
        if let Some(r) = self.reason {
            o.insert("reason".into(), json!(r));
            if self.code == "operator.value" {
                o.insert("why".into(), json!(r));
            }
        }
        for (k, v) in [("line", self.line), ("column", self.column)] {
            if let Some(v) = v {
                o.insert(k.into(), json!(v));
            }
        }
        o.insert("message".into(), json!(self.message));
        Value::Object(o)
    }
}
