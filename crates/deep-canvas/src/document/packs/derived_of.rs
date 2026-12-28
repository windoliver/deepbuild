use serde_json::{Map, Value};

use super::cap::{expand_counted, Spent};
use super::{Planted, Recipe, Resolved};
use crate::document::kind_text;

pub fn derived_of(
    items: &Map<String, Value>,
    instance: &str,
    resolved: &Resolved<'_>,
) -> Option<Map<String, Value>> {
    let item = items.get(instance)?;
    let kind = kind_text(item)?;
    let (pack, recipe) = resolved.recipe(kind)?;
    let mut scratch = items.clone();
    let expansion = expand_counted(
        &mut scratch,
        instance,
        (pack, recipe),
        resolved,
        Planted::default(),
        &mut 0,
        &mut Spent::default(),
        &mut Vec::new(),
    )?;
    let mut out: Map<String, Value> = expansion
        .derived
        .into_iter()
        .filter(|(id, _)| own(recipe, instance, id))
        .collect();
    for broken in &expansion.broken_out {
        if let Some(held) = items.get(broken) {
            out.insert(broken.clone(), held.clone());
        }
    }
    Some(out)
}

fn own(recipe: &Recipe, instance: &str, id: &str) -> bool {
    let Some(rest) = id.strip_prefix(instance).and_then(|r| r.strip_prefix('.')) else {
        return false;
    };
    let (step, repeated) = match rest.split_once('.') {
        Some((s, i)) if i.parse::<u64>().is_ok() => (s, true),
        Some(_) => return false,
        None => (rest, false),
    };
    recipe
        .steps
        .iter()
        .any(|s| s.id == step && s.repeat.is_some() == repeated)
}
