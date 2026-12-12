use std::collections::HashMap;

use super::ListRow;
use crate::address::Address;

pub(super) fn keyboard_id(item: &crate::list::Item) -> Option<String> {
    match item {
        crate::list::Item::Row(row) => Some(row.id.clone()),
        crate::list::Item::Heading { id, .. } if id != crate::list::HEADING => {
            let name = id.strip_prefix("heading:")?;
            Some(format!(
                "project:{}",
                crate::list::project_id((name != "none").then_some(name))
            ))
        }
        crate::list::Item::Heading { .. } => None,
    }
}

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

pub(super) fn keyboard_rows(items: &[crate::list::Item]) -> Vec<ListRow> {
    let ask_projects: HashMap<String, String> = crate::record::with_view(|view| {
        let table = view.table();
        view.inbox
            .iter()
            .filter_map(|ask| {
                let session = ask["session"].as_str()?;
                Some((ask["ask"].as_str()?.to_owned(), table.project(session)))
            })
            .collect()
    })
    .unwrap_or_default();
    let mut rows = Vec::new();
    let mut project = String::new();
    for item in items {
        match item {
            crate::list::Item::Heading { id, title, .. } if id != crate::list::HEADING => {
                let Some(name) = id.strip_prefix("heading:") else {
                    continue;
                };
                let id = crate::list::project_id((name != "none").then_some(name));
                project = title.clone();
                rows.push(ListRow {
                    id: format!("project:{id}"),
                    title: title.clone(),
                    project: title.clone(),
                    address: Address::new(crate::address::Place::Project, &id),
                });
            }
            crate::list::Item::Heading { .. } => {}
            crate::list::Item::Row(row) => rows.push(ListRow {
                id: row.id.clone(),
                title: row.title.clone(),
                project: match ask_projects.get(&row.id) {
                    Some(project) => project.clone(),
                    None => project.clone(),
                },
                address: row.address.clone(),
            }),
        }
    }
    rows
}
