use std::collections::BTreeSet;

use deep_canvas::schedule::{OpError, View};

use crate::modules::Drawing;

pub const SKIPS_TIMED: &str = "in_place_skips_time_driven";

pub(crate) fn changed_items<'a>(v: &mut View<'a>) -> Result<Option<Vec<&'a str>>, OpError> {
    let Some(ids) = v.changed("marks2d.item")? else {
        return Ok(None);
    };
    if v.planted() != Some(SKIPS_TIMED) {
        return Ok(Some(ids));
    }
    let timed: BTreeSet<&str> = v.document()?["channels"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(_, c)| c["target"].as_str()?.strip_prefix("items/"))
        .filter_map(|rest| rest.split('/').next())
        .collect();
    Ok(Some(
        ids.into_iter().filter(|id| !timed.contains(id)).collect(),
    ))
}

pub fn differing_item(a: &Drawing, b: &Drawing) -> Option<String> {
    let (pa, pb) = (a.basis.as_ref()?, b.basis.as_ref()?);
    let (at_a, at_b) = (pa.places.at.as_ref()?, pb.places.at.as_ref()?);
    let marks = |d: &Drawing, (li, first, count): (u32, u32, u32)| {
        let layer = d.frame.layers.get(li as usize)?;
        Some(
            layer
                .marks
                .iter()
                .skip(first as usize)
                .take(count as usize)
                .map(|m| m.as_ref().clone())
                .collect::<Vec<_>>(),
        )
    };
    at_a.iter().find_map(|(id, &place)| {
        let other = at_b.get(id).and_then(|&p| marks(b, p));
        (marks(a, place) != other).then(|| id.clone())
    })
}
