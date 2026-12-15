//! DeepBuild patch (windoliver/deepbuild#4426): a flexbox pass takes its item and line lists from these stacks and
//! gives them back emptied, so a container laid out again allocates nothing once each nesting depth's lists have grown.
use super::{FlexItem, FlexLine};
use crate::util::sys::Vec;
use core::cell::RefCell;

std::thread_local! {
    static ITEMS: RefCell<Vec<Vec<FlexItem>>> = const { RefCell::new(Vec::new()) };
    static LINES: RefCell<Vec<Vec<FlexLine<'static>>>> = const { RefCell::new(Vec::new()) };
}

/// An empty list of flex items, with the room an earlier pass at this depth left it.
pub(super) fn items() -> Vec<FlexItem> {
    ITEMS.with(|spare| spare.borrow_mut().pop()).unwrap_or_default()
}

/// An empty list of flex lines, with the room an earlier pass at this depth left it.
pub(super) fn lines<'a>() -> Vec<FlexLine<'a>> {
    LINES.with(|spare| spare.borrow_mut().pop()).unwrap_or_default()
}

/// Gives a pass's lines back, emptied; collecting an emptied list in place keeps its buffer.
pub(super) fn give_lines(mut lines: Vec<FlexLine<'_>>) {
    lines.clear();
    let lines: Vec<FlexLine<'static>> = lines.into_iter().map(|_| unreachable!()).collect();
    LINES.with(|spare| spare.borrow_mut().push(lines));
}

/// Gives a pass's items back, emptied.
pub(super) fn give_items(mut items: Vec<FlexItem>) {
    items.clear();
    ITEMS.with(|spare| spare.borrow_mut().push(items));
}
