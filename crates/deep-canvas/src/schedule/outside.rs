use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use serde_json::Value;

use super::{canonical, HashVersion, Hasher, Key, Outside, Session};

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
    let bindings = ["bound_values", "status_bindings"]
        .iter()
        .filter_map(|k| doc.get(k).and_then(Value::as_object))
        .flat_map(|bindings| bindings.values());
    bindings
        .filter_map(|b| b.get("source").and_then(Value::as_str))
        .map(str::to_string)
        .collect()
}

impl Outside {
    pub(super) fn key(&self, v: HashVersion, named: impl Fn(&str) -> bool) -> Key {
        let mut h = Hasher::of(v, "outside");
        for (handle, v) in self.readings.iter().filter(|(handle, _)| named(handle)) {
            h.text(handle).bytes(&canonical(v));
        }
        for (name, c) in &self.columns {
            h.text(name).bytes(&c.sha256);
        }
        for handle in self.decoded.keys() {
            h.text(handle);
        }
        h.finish()
    }
}
