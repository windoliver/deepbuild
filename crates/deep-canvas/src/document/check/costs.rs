use std::collections::{BTreeMap, BTreeSet};
use std::sync::Mutex;

use serde_json::{json, Map, Value};

use super::{kind_text, member, strings_in, Issue, FRAME_CPU_MS, ID_MAPS};
use crate::kinds::parse_kind;
use crate::registry::operators::AppliesIn;
use crate::registry::{Cost, Sealed};

#[derive(Clone, Debug, Default, PartialEq)]
struct Terms {
    kind: Vec<f64>,
    ops: Vec<(usize, f64)>,
}

#[derive(Clone, Debug, Default)]
struct Costs {
    built: bool,
    stale: BTreeSet<String>,
    terms: BTreeMap<String, Terms>,
}

#[derive(Debug, Default)]
pub(in crate::document) struct CostCache(Mutex<Costs>);

impl Clone for CostCache {
    fn clone(&self) -> Self {
        CostCache(Mutex::new(
            self.0.lock().unwrap_or_else(|e| e.into_inner()).clone(),
        ))
    }
}

impl CostCache {
    pub(in crate::document) fn stale(&mut self, id: &str) {
        let costs = self.0.get_mut().unwrap_or_else(|e| e.into_inner());
        if costs.built {
            costs.stale.insert(id.to_owned());
        }
    }
}

pub(super) fn costly(doc: &Value, sealed: &Sealed) -> bool {
    member(doc, "items")
        .and_then(Value::as_object)
        .is_some_and(|items| {
            sealed.ops.iter().filter(|o| o.op.cost.is_some()).any(|o| {
                let applies = o.op.applies_in(doc);
                items.iter().any(|(id, item)| applies(id, item))
            })
        })
}

pub(super) fn maps_name(doc: &Value, ids: &BTreeSet<String>) -> bool {
    ID_MAPS
        .iter()
        .filter_map(|map| member(doc, map).and_then(Value::as_object))
        .flatten()
        .any(|(key, entry)| {
            let mut named = ids.contains(key);
            strings_in(entry, &mut |s| {
                named |= s.split(['/', '#']).any(|step| ids.contains(step));
            });
            named
        })
}

pub(super) fn frame_issue(cost: f64, costly: Vec<String>) -> Option<Issue> {
    (cost > FRAME_CPU_MS).then(|| {
        let mut issue = Issue::envelope(
            "over_budget",
            "items".into(),
            json!(cost),
            &format!("the items cost {cost} ms of CPU a frame, past the {FRAME_CPU_MS} ms budget"),
        );
        issue.severity = "warning";
        issue.ids = costly;
        issue
    })
}

pub(super) fn frame_warning(issue: &Issue) -> bool {
    issue.code == "over_budget" && issue.path == "items"
}

type Costed<'a> = (usize, Cost, AppliesIn<'a>);

fn costed<'a>(doc: &'a Value, sealed: &Sealed) -> Vec<Costed<'a>> {
    sealed
        .ops
        .iter()
        .enumerate()
        .filter_map(|(k, o)| Some((k, o.op.cost?, o.op.applies_in(doc))))
        .collect()
}

fn terms_of(id: &str, item: &Value, sealed: &Sealed, costed: &[Costed<'_>]) -> Terms {
    let mut terms = Terms::default();
    if let Some((full, _)) = kind_text(item).and_then(parse_kind) {
        terms.kind = sealed
            .costs_for(&full)
            .iter()
            .map(|c| c(item))
            .filter(|ms| *ms > 0.0)
            .collect();
    }
    for (k, c, applies) in costed {
        if applies(id, item) {
            let ms = c(item);
            if ms > 0.0 {
                terms.ops.push((*k, ms));
            }
        }
    }
    terms
}

pub(super) fn frame_cost(
    cache: &CostCache,
    doc: &Value,
    items: &Map<String, Value>,
    affected: &BTreeSet<String>,
    sealed: &Sealed,
) -> Option<Issue> {
    if !sealed.has_costs() && !sealed.ops.iter().any(|o| o.op.cost.is_some()) {
        return None;
    }
    let costed = costed(doc, sealed);
    let mut costs = cache.0.lock().unwrap_or_else(|e| e.into_inner());
    if !costs.built {
        costs.terms = items
            .iter()
            .filter(|(id, _)| !affected.contains(*id))
            .map(|(id, item)| (id.clone(), terms_of(id, item, sealed, &costed)))
            .filter(|(_, terms)| *terms != Terms::default())
            .collect();
        costs.stale = affected.clone();
        costs.built = true;
    }
    let ready: Vec<String> = costs
        .stale
        .iter()
        .filter(|id| !affected.contains(*id))
        .cloned()
        .collect();
    for id in ready {
        costs.stale.remove(&id);
        match items
            .get(&id)
            .map(|item| terms_of(&id, item, sealed, &costed))
            .filter(|terms| *terms != Terms::default())
        {
            Some(terms) => costs.terms.insert(id, terms),
            None => costs.terms.remove(&id),
        };
    }
    let fresh: Vec<(&String, Terms)> = affected
        .iter()
        .filter_map(|id| Some((id, terms_of(id, items.get(id)?, sealed, &costed))))
        .filter(|(_, terms)| *terms != Terms::default())
        .collect();
    let positive: BTreeMap<&str, &Terms> = costs
        .terms
        .iter()
        .filter(|(id, _)| !affected.contains(*id))
        .map(|(id, terms)| (id.as_str(), terms))
        .chain(fresh.iter().map(|(id, terms)| (id.as_str(), terms)))
        .collect();
    if positive.is_empty() {
        return None;
    }
    let ordered: Vec<(&String, &Terms)> = items
        .keys()
        .filter_map(|id| Some((id, *positive.get(id.as_str())?)))
        .collect();
    let mut cost = 0.0;
    let mut costly: Vec<String> = Vec::new();
    for (id, terms) in &ordered {
        for ms in &terms.kind {
            cost += *ms;
            costly.push((*id).clone());
        }
    }
    for k in 0..sealed.ops.len() {
        for (id, terms) in &ordered {
            for (_, ms) in terms.ops.iter().filter(|(op, _)| *op == k) {
                cost += *ms;
                if !costly.contains(*id) {
                    costly.push((*id).clone());
                }
            }
        }
    }
    frame_issue(cost, costly)
}
