use std::sync::OnceLock;

use serde::Deserialize;

#[derive(Deserialize)]
struct Page {
    words: Option<String>,
    address: Option<String>,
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
        .filter_map(|page| Some((page.words.as_deref()?, page.address.as_deref()?)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_menus_list_the_table_pages_with_words_and_an_address_in_table_order() {
        assert_eq!(
            listed().collect::<Vec<_>>(),
            [
                ("installed.home", "home"),
                ("installed.needs_you", "needs-you"),
                ("installed.agents", "agents"),
                ("installed.rules", "rules"),
                ("installed.decided", "decided"),
                ("pages.first_launch", "welcome"),
                ("pages.numbers", "numbers"),
                ("pages.index", "index"),
                ("pages.document", "document"),
            ]
        );
    }
}
