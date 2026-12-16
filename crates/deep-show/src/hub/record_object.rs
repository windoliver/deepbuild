use std::collections::BTreeMap;

use serde_json::{Map, Value};

use crate::{entries, optional};

pub struct RecordObject {
    pub session: Option<String>,
    pub state: Option<String>,
    pub value: Option<f64>,
    pub as_of: Option<i64>,
}

pub(crate) fn record_objects(input: &Map<String, Value>) -> Option<BTreeMap<String, RecordObject>> {
    entries(input, "record", |o| {
        Some(RecordObject {
            session: match o.get("session")? {
                Value::Null => None,
                v => Some(v.as_str()?.to_string()),
            },
            state: optional(o.get("state"), |s| Some(s.as_str()?.to_string()))?,
            value: optional(o.get("value"), Value::as_f64)?,
            as_of: optional(o.get("as_of"), Value::as_i64)?,
        })
    })
}
