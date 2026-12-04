use std::cell::RefCell;

use serde_json::Value;

use super::{canonical, Hasher};
use crate::canon::{self, NoShape};

thread_local! {
    static BYTES: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

pub(super) fn canonical_in(h: &mut Hasher, value: &Value) {
    BYTES.with(|bytes| match bytes.try_borrow_mut() {
        Ok(mut out) => {
            out.clear();
            if canon::canonical_into(value, &NoShape, &mut out).is_err() {
                *out = serde_json::to_vec(value).unwrap_or_default();
            }
            h.bytes(&out);
        }
        Err(_) => {
            h.bytes(&canonical(value));
        }
    });
}
