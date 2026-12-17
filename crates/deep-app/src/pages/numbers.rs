use deep_shell::ui::*;

use super::{unbuilt_page, Shipped};
use crate::chrome;

pub(super) fn numbers_page(
    page: Stateful<Div>,
    now: u64,
    chrome: &'static chrome::Chrome,
    window: &mut Window,
    cx: &mut Context<Shipped>,
) -> Stateful<Div> {
    unbuilt_page(
        page,
        "numbers",
        ["pages.numbers", "pages.numbers_empty"],
        now,
        chrome,
        window,
        cx,
    )
}
