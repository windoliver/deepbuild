use std::collections::BTreeSet;

use serde_json::{Map, Value};

use crate::registry::Sealed;

pub(super) fn by_name(sealed: &Sealed, name: &str, fields: &Map<String, Value>) -> bool {
    let registered: BTreeSet<&str> = (sealed.kinds_ref().entries().iter())
        .filter(|e| e.family == name)
        .map(|e| e.name)
        .collect();
    let family = format!("{name}.");
    let names_a_modules_kind = ["recipes", "kinds"]
        .iter()
        .filter_map(|section| fields.get(*section).and_then(Value::as_object))
        .flat_map(|section| section.keys())
        .map(|key| key.split_once('@').map_or(key.as_str(), |(full, _)| full))
        .any(|full| registered.contains(full.strip_prefix(&family).unwrap_or(full)));
    sealed.module(name).is_some() || names_a_modules_kind
}
