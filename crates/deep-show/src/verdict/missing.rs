use deep_canvas::document::Notice;
use serde_json::{json, Value};
use std::collections::BTreeMap;

pub(super) fn missing_packs(notices: &[Notice]) -> impl Iterator<Item = &Notice> {
    notices
        .iter()
        .filter(|n| n.code == "pack_missing" && !n.ids.is_empty())
}

pub(super) fn missing_rows(notices: &[Notice]) -> Vec<Value> {
    missing_packs(notices)
        .map(|n| json!({"code": "pack_missing", "pack": n.actual["pack"], "version": n.actual["version"], "ids": n.ids}))
        .collect()
}

pub(super) fn blocked_rows(by_kind: BTreeMap<String, Vec<String>>) -> Vec<Value> {
    by_kind
        .into_iter()
        .map(|(kind, ids)| json!({"code": "unknown_kind", "kind": kind, "ids": ids}))
        .collect()
}
