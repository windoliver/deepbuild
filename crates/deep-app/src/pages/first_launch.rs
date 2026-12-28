use deep_shell::ui::*;

use super::Shipped;
use crate::chrome;

impl Shipped {
    pub(super) fn first_launch_page(
        &mut self,
        page: Stateful<Div>,
        chrome: &'static chrome::Chrome,
        cx: &mut Context<Self>,
    ) -> Stateful<Div> {
        page.child(crate::welcome::page(self, chrome, cx))
    }
}
