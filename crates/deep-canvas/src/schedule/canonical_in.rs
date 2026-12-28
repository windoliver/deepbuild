use std::sync::Mutex;

use serde_json::Value;

use super::{canonical, Hasher};
use crate::canon::{self, NoShape};

#[derive(Default)]
pub(super) struct CanonicalBytes(Mutex<Vec<u8>>);

impl Clone for CanonicalBytes {
    fn clone(&self) -> CanonicalBytes {
        CanonicalBytes::default()
    }
}

impl CanonicalBytes {
    pub(super) fn hash(&self, h: &mut Hasher, value: &Value) {
        let Ok(mut out) = self.0.try_lock() else {
            h.bytes(&canonical(value));
            return;
        };
        out.clear();
        if canon::canonical_into(value, &NoShape, &mut out).is_err() {
            *out = serde_json::to_vec(value).unwrap_or_default();
        }
        h.bytes(&out);
    }
}
