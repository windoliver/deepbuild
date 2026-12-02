use std::collections::BTreeMap;
use std::sync::Arc;

use serde_json::Value;

use super::Session;

impl Session {
    pub fn set_readings(&mut self, readings: BTreeMap<String, Value>) {
        if readings != self.outside.readings {
            self.outside.readings = readings;
            self.outside_key = self.outside.key(self.hash);
            self.reading_at = self.bump();
        }
    }

    pub fn set_decoded(&mut self, decoded: BTreeMap<String, Arc<dyn std::any::Any + Send + Sync>>) {
        if !decoded.keys().eq(self.outside.decoded.keys()) {
            self.outside.decoded = decoded;
            self.outside_key = self.outside.key(self.hash);
            self.reading_at = self.bump();
        }
    }
}
