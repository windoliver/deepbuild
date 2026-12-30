use super::*;

pub fn page_named(name: &str) -> Option<AnyView> {
    PAGES.with(|pages| {
        pages
            .borrow()
            .iter()
            .find(|(n, _)| n == name)
            .map(|(_, view)| view.clone())
    })
}

pub fn page_names() -> Vec<String> {
    PAGES.with(|pages| pages.borrow().iter().map(|(n, _)| n.clone()).collect())
}

pub(crate) fn shipped_needs_you() {
    NEEDS_YOU_VIEW.with(|view| *view.borrow_mut() = None);
}
