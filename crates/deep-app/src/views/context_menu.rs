use std::cell::RefCell;

use deep_shell::ui::*;

use super::{observed, LIST_KEYS};
use crate::chrome::{self, sizes};
use crate::copy;

thread_local! {
    // cache: entries 1, bytes one row ID and a point
    static CONTEXT: RefCell<Option<(String, Point<Pixels>)>> = const { RefCell::new(None) };
}

pub(super) fn close() {
    CONTEXT.with(|context| *context.borrow_mut() = None);
}

pub(super) fn open(row: String, at: Point<Pixels>, window: &mut Window, cx: &mut App) {
    CONTEXT.with(|context| *context.borrow_mut() = Some((row.clone(), at)));
    if let Some((keys, list)) = LIST_KEYS.with(|keys| keys.borrow().clone()) {
        if let Some(list) = list.upgrade() {
            list.update(cx, |list, _| list.rows.focused = Some(row));
        }
        crate::card::let_go();
        window.focus(&keys, cx);
    }
    window.refresh();
}

fn items() -> Vec<&'static str> {
    let mut items = crate::actions::session_items();
    if cfg!(feature = "plant-context-only-action") {
        items.push("Reveal in Finder"); // copy-exception: planted wrong program
    }
    items
}

pub(super) fn drawn(window: &Window) -> Option<AnyElement> {
    let (_, at) = CONTEXT.with(|context| context.borrow().clone())?;
    let chrome = chrome::of(window);
    Some(
        observed("context-menu")
            .role(Role::Menu)
            .aria_label(copy::text("views.actions"))
            .absolute()
            .left(at.x)
            .top(at.y)
            .flex()
            .flex_col()
            .p(sizes().space(0))
            .rounded(sizes().radius)
            .bg(chrome.raised)
            .border(sizes().hairline)
            .border_color(chrome.divider)
            .shadow_lg()
            .occlude()
            .on_mouse_down_out(|_, window, _| {
                CONTEXT.with(|context| *context.borrow_mut() = None);
                window.refresh();
            })
            .children(items().into_iter().map(|name| {
                observed(ElementId::Name(format!("context:{name}").into()))
                    .role(Role::MenuItem)
                    .aria_label(crate::actions::label(name))
                    .px(sizes().space(1))
                    .h(sizes().space(4))
                    .flex()
                    .items_center()
                    .rounded(sizes().radius)
                    .hover(|style| style.bg(chrome.hover))
                    .child(crate::actions::label(name))
                    .on_click(move |_, window, cx| {
                        CONTEXT.with(|context| *context.borrow_mut() = None);
                        crate::actions::run(name, window, cx);
                    })
            }))
            .into_any_element(),
    )
}
