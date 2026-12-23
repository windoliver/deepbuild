use super::*;

const NAMED_AT: [&str; 3] = ["/emit/anchor", "/anchor", "/arc/to"];

impl Other {
    pub(super) fn placed(items: &Items<'_>, id: &str, kind: &str, params: &Value) -> Self {
        Other {
            id: id.to_string(),
            kind: kind.to_string(),
            params: params.clone(),
            pos: origin(&world(items, id)),
        }
    }

    fn anchors(&self) -> impl Iterator<Item = &str> {
        NAMED_AT
            .into_iter()
            .filter_map(move |at| self.params.pointer(at)?.as_str()?.split('#').next())
    }
}

pub(super) fn anchors(
    items: &Items<'_>,
    others: &[Other],
    size: [u32; 2],
) -> BTreeMap<String, Vec3> {
    others
        .iter()
        .flat_map(Other::anchors)
        .filter_map(|id| Some((id.to_string(), stands(items, id, size)?)))
        .collect()
}

fn stands(items: &Items<'_>, id: &str, size: [u32; 2]) -> Option<Vec3> {
    let item = items.get(id)?;
    if item["kind"] != "camera@1" {
        return Some(origin(&world(items, id)));
    }
    let params = item["params"].as_object()?;
    let seen = camera(params, size.map(f64::from), (&[], &[]), id).ok()?;
    Some(seen.eye)
}
