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

pub(super) fn anchors(items: &Items<'_>, others: &[Other]) -> BTreeMap<String, Vec3> {
    others
        .iter()
        .flat_map(Other::anchors)
        .filter(|id| items.get(id).is_some_and(|i| i["kind"] != "camera@1"))
        .map(|id| (id.to_string(), origin(&world(items, id))))
        .collect()
}
