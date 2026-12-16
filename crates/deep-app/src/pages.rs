use std::sync::OnceLock;

use serde::Deserialize;

#[derive(Deserialize)]
struct Page {
    #[serde(borrow)]
    words: Option<&'static str>,
    #[serde(borrow)]
    address: Option<&'static str>,
}

#[derive(Deserialize)]
struct Table {
    pages: Vec<Page>,
}

fn table() -> &'static [Page] {
    // fixed: the page table, read from pages.json on first use
    static TABLE: OnceLock<Table> = OnceLock::new();
    &TABLE
        .get_or_init(|| {
            serde_json::from_str(include_str!("../pages.json"))
                .expect("pages.json is the page table")
        })
        .pages
}

pub fn listed() -> impl Iterator<Item = (&'static str, &'static str)> {
    table()
        .iter()
        .filter_map(|page| Some((page.words?, page.address?)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_menus_list_home_needs_you_agents_rules_decided_and_first_launch_in_that_order() {
        assert_eq!(
            listed().collect::<Vec<_>>(),
            [
                ("installed.home", "home"),
                ("installed.needs_you", "needs-you"),
                ("installed.agents", "agents"),
                ("installed.rules", "rules"),
                ("installed.decided", "decided"),
                ("pages.first_launch", "welcome"),
            ]
        );
    }
}
