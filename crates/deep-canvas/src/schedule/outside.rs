use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use serde_json::Value;

use super::{Key, Session};

impl Session {
    pub fn set_readings(&mut self, readings: BTreeMap<String, Value>) {
        if readings != self.outside.readings {
            self.outside.readings = readings;
            let key = self.outside_key_now();
            if key != self.outside_key {
                self.outside_key = key;
                self.reading_at = self.bump();
            }
        }
    }

    pub(super) fn outside_key_now(&self) -> Key {
        let sources = self.sources.as_ref();
        let named = |handle: &str| sources.is_none_or(|s| s.contains(handle));
        self.outside.key(self.hash, named)
    }

    pub fn set_decoded(&mut self, decoded: BTreeMap<String, Arc<dyn std::any::Any + Send + Sync>>) {
        if !decoded.keys().eq(self.outside.decoded.keys()) {
            self.outside.decoded = decoded;
            self.outside_key = self.outside_key_now();
            self.reading_at = self.bump();
        }
    }
}

pub(super) fn sources_of(doc: &Value) -> BTreeSet<String> {
    let mut sources = BTreeSet::new();
    let mut open = vec![doc];
    while let Some(value) = open.pop() {
        match value {
            Value::Object(fields) => {
                if let Some(Value::String(source)) = fields.get("source") {
                    sources.insert(source.clone());
                }
                open.extend(fields.values());
            }
            Value::Array(values) => open.extend(values),
            _ => {}
        }
    }
    sources
}
