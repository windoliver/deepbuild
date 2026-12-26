use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Map, Value};

use super::check::{costs::CostCache, strings_in};
use super::{kind_text, member};
use crate::document::entries_in;
use crate::kinds::parse_kind;
use crate::registry::Sealed;

#[derive(Clone, Debug, Default)]
pub struct Referrers {
    pub(super) named_by: BTreeMap<String, BTreeSet<String>>,
    pub(super) children: BTreeMap<String, BTreeSet<String>>,
    pub(super) kinds: BTreeSet<String>,
    pub(super) costless: bool,
    pub(super) costs: CostCache,
}

impl Referrers {
    pub fn costless(&mut self, costless: bool) {
        self.costless = costless;
    }

    pub fn of(doc: &Value) -> Referrers {
        let mut out = Referrers::default();
        for (id, item) in entries_in(member(doc, "items")) {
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
            if let Some(kind) = kind_text(item).filter(|k| add && !self.kinds.contains(*k)) {
                self.kinds.insert(kind.to_string());
            }
        }
    }
}

pub(super) fn expanding(
    doc: &Value,
    changed: &BTreeSet<String>,
    index: Option<&Referrers>,
    sealed: &Sealed,
) -> bool {
    let packs = member(doc, "packs").and_then(Value::as_array);
    let items = member(doc, "items");
    let made = |id: &String| kind_text(member(items?, id)?);
    let expanded = |kind: &str| super::expands::expanded(sealed, kind);
    packs.is_some_and(|p| !p.is_empty())
        || match index {
            Some(refs) => {
                let kinds = refs.kinds.iter().map(String::as_str);
                kinds.chain(changed.iter().filter_map(made)).any(expanded)
            }
            None => (entries_in(items).filter_map(|(_, item)| kind_text(item))).any(expanded),
        }
}

pub(super) fn together(
    items: &Map<String, Value>,
    changed: &BTreeSet<String>,
    sealed: &Sealed,
) -> BTreeSet<String> {
    let mut out = changed.clone();
    for kinds in sealed.modules.iter().map(|m| &m.shapes.rule_reads.together) {
        let read = |item: &Value| {
            kind_text(item)
                .and_then(parse_kind)
                .is_some_and(|(full, _)| kinds.contains(&full))
        };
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
