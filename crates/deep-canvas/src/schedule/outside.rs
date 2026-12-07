use std::collections::BTreeMap;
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
        let text = match self.outside.readings.is_empty() {
            true => None,
            false => self.document().map(Value::to_string),
        };
        let named = |handle: &str| text.as_ref().is_none_or(|t| t.contains(handle));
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
