use deep_shell::ui::*;

use super::{control, label, Control};
use crate::address::Address;
use crate::chrome::sizes;
use crate::{chrome, copy, states};

pub(super) fn decided_page(now: u64, chrome: &chrome::Chrome) -> Div {
    let settled = crate::decided::read(&crate::record::history());
    let down = crate::rows::hub_down_line(now, chrome);
    let calm = down.is_none().then(|| {
        label("decided-empty", copy::text("views.decided_empty")).text_color(chrome.ink_secondary)
    });
    let content = div().flex().flex_col().gap(sizes().space(0)).children(down);
    if settled.is_empty() {
        return content.children(calm);
    }
    content.children(settled.into_iter().map(|settled| {
        let outcome = crate::codes::outcome(settled.outcome, settled.outcome);
        let outcome = match &settled.answer {
            Some(answer) => copy::fill("views.decided_as", &[&outcome, answer]),
            None => outcome,
        };
        let when = settled
            .at
            .map(|at| states::moment(at, now))
            .unwrap_or_default();
        let said = copy::fill("views.decided_row", &[&settled.question, &outcome, &when]);
        let address = Address::ask(&settled.handle);
        control(
            ElementId::Name(
                format!("decided-row:{}", settled.handle.trim_start_matches("ask:")).into(),
            ),
            Control::Plain,
            said,
            chrome,
        )
        .on_click(move |_, window, cx| {
            crate::open::open(&address, window, cx).ok();
        })
    }))
}
