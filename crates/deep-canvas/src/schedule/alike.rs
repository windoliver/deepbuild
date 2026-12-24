use std::sync::Arc;

use serde_json::Value;

use super::{Scheduler, Session};
use crate::registry::Per;

impl Session {
    pub(super) fn documents_apply_alike(
        &mut self,
        s: &Scheduler<'_>,
        doc: &Value,
        ids: &[&str],
    ) -> bool {
        let per_document: Vec<_> = s
            .sealed
            .ops
            .iter()
            .filter_map(|sop| match (sop.op.applies, sop.op.per) {
                (Some(f), Per::Document) => Some(f),
                _ => None,
            })
            .collect();
        let Some(l) = self.loaded.as_mut() else {
            return false;
        };
        if ids.is_empty() || per_document.is_empty() {
            return true;
        }
        let own = Arc::make_mut(&mut l.doc);
        let only = |from: &serde_json::Map<String, Value>| {
            Value::Object(
                ids.iter()
                    .filter_map(|id| Some((id.to_string(), from.get(*id)?.clone())))
                    .collect(),
            )
        };
        let (Some(Value::Object(all)), Some(Value::Object(items))) =
            (own.get("items"), doc.get("items"))
        else {
            return false;
        };
        let (was, now) = (only(all), only(items));
        let whole = std::mem::replace(&mut own["items"], was);
        let before: Vec<bool> = per_document
            .iter()
            .map(|f| f(own, "", &Value::Null))
            .collect();
        own["items"] = now;
        let alike = per_document
            .iter()
            .zip(before)
            .all(|(f, before)| f(own, "", &Value::Null) == before);
        own["items"] = whole;
        #[cfg(test)]
        assert!(
            !alike
                || per_document
                    .iter()
                    .all(|f| f(own, "", &Value::Null) == f(doc, "", &Value::Null)),
            "a per-document applies read more of the items than whether one of them is such"
        );
        alike
    }
}

pub fn written_alike(a: &Value, b: &Value) -> bool {
    if std::ptr::eq(a, b) {
        return true;
    }
    match (a, b) {
        (Value::Object(x), Value::Object(y)) => {
            x.len() == y.len()
                && x.iter()
                    .zip(y)
                    .all(|((j, v), (k, w))| j == k && written_alike(v, w))
        }
        (Value::Array(x), Value::Array(y)) => {
            x.len() == y.len() && x.iter().zip(y).all(|(v, w)| written_alike(v, w))
        }
        _ => a == b,
    }
}
