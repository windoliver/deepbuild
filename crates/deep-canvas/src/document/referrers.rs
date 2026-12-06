use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use super::check::{costs::CostCache, strings_in};
use super::member;

#[derive(Clone, Debug, Default)]
pub struct Referrers {
    pub(super) named_by: BTreeMap<String, BTreeSet<String>>,
    pub(super) children: BTreeMap<String, BTreeSet<String>>,
    pub(super) costless: bool,
    pub(super) costs: CostCache,
}

impl Referrers {
    pub fn costless(&mut self, costless: bool) {
        self.costless = costless;
    }

    pub fn of(doc: &Value) -> Referrers {
        let mut out = Referrers::default();
        for (id, item) in member(doc, "items")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
        {
            out.update(id, None, Some(item));
        }
        out
    }

    pub fn update(&mut self, id: &str, was: Option<&Value>, now: Option<&Value>) {
        self.costs.stale(id);
        for (item, add) in [(was, false), (now, true)] {
            let Some(item) = item else { continue };
            let entry = |map: &mut BTreeMap<String, BTreeSet<String>>, key: &str| {
                if add {
                    map.entry(key.to_string())
                        .or_default()
                        .insert(id.to_string());
                } else if let Some(set) = map.get_mut(key) {
                    set.remove(id);
                }
            };
            if let Some(params) = member(item, "params") {
                strings_in(params, &mut |s| entry(&mut self.named_by, s));
            }
            if let Some(parent) = member(item, "parent").and_then(Value::as_str) {
                entry(&mut self.children, parent);
            }
        }
    }
}
