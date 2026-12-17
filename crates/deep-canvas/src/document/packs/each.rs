use serde_json::Value;

use super::{Form, Template};

#[derive(Clone, Debug, PartialEq)]
pub struct Each {
    pub input: String,
    pub part: String,
    pub domain: String,
}

impl Each {
    pub(super) fn of(e: Option<&Value>) -> Option<Each> {
        let o = e?.as_object()?;
        if o.keys().any(|k| k != "part" && k != "domain") {
            return None;
        }
        let (input, part) = o.get("part")?.as_str()?.split_once('#')?;
        let domain = match o.get("domain") {
            None => "",
            Some(d) => d.as_str()?,
        };
        (!input.is_empty() && !part.is_empty()).then(|| Each {
            input: input.to_string(),
            part: part.to_string(),
            domain: domain.to_string(),
        })
    }
}

impl Template {
    pub fn each(&self) -> Option<&Each> {
        match &self.form {
            Form::Each(e) => Some(e),
            _ => None,
        }
    }
}
