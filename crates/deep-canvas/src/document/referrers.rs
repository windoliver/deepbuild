use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Map, Value};

use super::check::{costs::CostCache, strings_in};
use super::{kind_text, member};
use crate::kinds::parse_kind;
use crate::registry::Sealed;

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

fn one_of(item: &Value, kinds: &[String]) -> bool {
    kind_text(item)
        .and_then(parse_kind)
        .is_some_and(|(full, _)| kinds.contains(&full))
}

pub(super) fn reads_whole<'a>(
    items: &Map<String, Value>,
    reached: impl Iterator<Item = &'a String>,
    sealed: &Sealed,
) -> bool {
    let modules = sealed.modules.iter();
    let kinds: Vec<String> = modules
        .flat_map(|m| m.shapes.rule_reads.whole.clone())
        .collect();
    let mut reached = reached.filter_map(|id| items.get(id));
    !kinds.is_empty() && reached.any(|item| one_of(item, &kinds))
}

pub(super) fn together(
    items: &Map<String, Value>,
    changed: &BTreeSet<String>,
    sealed: &Sealed,
) -> BTreeSet<String> {
    let mut out = changed.clone();
    for kinds in sealed.modules.iter().map(|m| &m.shapes.rule_reads.together) {
        let read = |item: &Value| one_of(item, kinds);
        if !kinds.is_empty() && changed.iter().any(|id| items.get(id).is_none_or(read)) {
            out.extend(
                items
                    .iter()
                    .filter(|(_, item)| read(item))
                    .map(|(id, _)| id.clone()),
            );
        }
    }
    out
}
