use serde_json::Value;

use super::packs::{Pack, Packs, Resolved};
use crate::kinds::{Lookup, Registry};
use crate::registry::{Fault, Sealed};

fn foreign(text: &str, sealed: &Sealed, resolved: &Resolved<'_>, packs: &Packs) -> bool {
    if matches!(
        sealed.close_fault,
        Some(Fault::NoCloseNames | Fault::CloseBySpelling | Fault::CensusSkipped)
    ) {
        return false;
    }
    let named = |pack: &Pack| resolved.by_name.values().any(|p| std::ptr::eq(*p, pack));
    let rows: Vec<(&Pack, &str)> = packs
        .all()
        .flat_map(|p| p.census.iter().map(move |r| (p, r)))
        .filter(|(_, r)| r.word == text && r.of.is_none())
        .map(|(p, r)| (p, r.state.as_str()))
        .collect();
    !rows.iter().any(|(_, s)| *s == "refused")
        && rows
            .iter()
            .any(|(p, s)| *s == "mapped" || (*s == "open" && named(p)))
}

pub(super) fn unnamed(
    text: &str,
    packs: &Packs,
    sealed: &Sealed,
    resolved: &Resolved<'_>,
) -> Vec<Value> {
    let mut census = super::close::census(text, packs, sealed.close_fault);
    census.retain(|c| {
        c.get("maps").is_none() || !resolved.by_name.values().any(|p| c["name"] == p.id.text())
    });
    census
}

pub(super) fn lookup<'a>(
    kinds: &'a Registry,
    text: &str,
    instance: bool,
    (sealed, resolved, packs): (&Sealed, &Resolved<'_>, &Packs),
) -> Lookup<'a> {
    match crate::kinds::lookup(kinds, text) {
        Lookup::Malformed if instance || foreign(text, sealed, resolved, packs) => {
            Lookup::UnknownKind
        }
        found => found,
    }
}
