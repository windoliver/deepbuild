use deep_shell::ui::*;

use super::{unbuilt_page, Shipped};
use crate::chrome;

pub(super) fn index_page(
    page: Stateful<Div>,
    now: u64,
    chrome: &'static chrome::Chrome,
    window: &mut Window,
    cx: &mut Context<Shipped>,
) -> Stateful<Div> {
    unbuilt_page(
        page,
        "index",
        ["pages.index", "pages.index_empty"],
        now,
        chrome,
        window,
        cx,
    )
}
