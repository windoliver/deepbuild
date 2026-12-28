use deep_shell::ui::*;

use super::{in_lane, page_title, title, Shipped};
use crate::{chrome, copy};

impl Shipped {
    pub(super) fn agents_page(
        &mut self,
        page: Stateful<Div>,
        chrome: &'static chrome::Chrome,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Stateful<Div> {
        let inner =
            crate::agents::agents_page(div().id("agents-page").flex().flex_col(), self, chrome, cx);
        let heading = page_title(title("agents-title", copy::text("views.agents")), chrome);
        page.child(in_lane(
            Some("agents".into()),
            Some(crate::find::titled(heading, chrome, window, cx)),
            inner,
            true,
        ))
    }
}
