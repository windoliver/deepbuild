pub(super) fn item_at(items: &[crate::list::Item], on: &str) -> Option<usize> {
    items
        .iter()
        .position(|item| match (item, on.strip_prefix("project:")) {
            (crate::list::Item::Heading { id, .. }, Some(project)) => {
                id.strip_prefix("heading:").is_some_and(|name| {
                    crate::list::project_id((name != "none").then_some(name)) == project
                })
            }
            (item, None) => item.id() == on,
            _ => false,
        })
}
