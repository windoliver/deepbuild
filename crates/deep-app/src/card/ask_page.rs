use deep_shell::ui::prelude::FluentBuilder as _;
use deep_shell::ui::{
    canvas, div, px, App, Context, Entity, EventEmitter, FocusHandle, Focusable,
    InteractiveElement, IntoElement, ParentElement, Render, Styled, Window,
};

use super::{look, shown, PAGE};
use crate::chrome::{sizes, Typed as _};
use crate::question::Controller;

pub const ASK_PAGE: &str = "deepbuild/ask";

pub struct AskPage {
    focus: FocusHandle,
}

impl AskPage {
    pub fn new(cx: &mut Context<Self>) -> Self {
        crate::record::observe(cx);
        AskPage {
            focus: cx.focus_handle(),
        }
    }
}

impl deep_shell::ui::dock::Panel for AskPage {
    fn panel_name(&self) -> &'static str {
        ASK_PAGE
    }
}

impl EventEmitter<deep_shell::ui::dock::PanelEvent> for AskPage {}

impl Focusable for AskPage {
    fn focus_handle(&self, _: &App) -> FocusHandle {
        self.focus.clone()
    }
}

impl Render for AskPage {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let chrome = crate::chrome::of(window);
        let replica_only =
            crate::plain::planted("card-replica-only") && !cfg!(feature = "fixtures");
        let card = shown().map(|(_, card)| card).filter(|_| !replica_only);
        let placed = card.as_ref().map(Entity::downgrade);
        let page = canvas(
            move |bounds, window, cx| {
                let visible = look::content_area(window);
                let rect = [
                    f32::from(bounds.origin.x) as i64,
                    f32::from(bounds.origin.y) as i64,
                    f32::from(bounds.size.width).ceil() as i64,
                    f32::from(bounds.size.height).ceil() as i64,
                ];
                PAGE.with(|page| page.set(Some(rect)));
                if let Some(card) = placed.as_ref() {
                    card.update(cx, |card, cx| {
                        let controller = card.controller.as_mut();
                        let heard = |c: &&mut Controller| !look::resize_unheard(c, window);
                        if let Some(controller) = controller.filter(heard) {
                            let slot = crate::arming::Slot { rect, visible };
                            let was = controller.state_name();
                            controller.placed(slot, crate::views::now());
                            if controller.state_name() != was {
                                let card = cx.entity_id();
                                cx.defer(move |cx| cx.notify(card));
                            }
                        }
                    })
                    .ok();
                }
            },
            |_, _, _, _| {},
        )
        .absolute()
        .size_full();
        let title = crate::views::narrow()
            .then(|| crate::views::page_title(div(), chrome).into_any_element());
        let title = if crate::plain::planted("find-on-ask") {
            crate::find::read(cx);
            let row = crate::views::page_title(div(), chrome);
            Some(crate::find::titled(row, chrome, window, cx))
        } else {
            title
        };
        let evidence = card
            .as_ref()
            .and_then(|card| card.update(cx, |card, cx| card.evidence(window, cx)));
        let judged = evidence
            .is_some()
            .then(|| card.as_ref().map(Entity::downgrade))
            .flatten();
        let ended = card.as_ref().is_some_and(|card| {
            card.read(cx)
                .controller
                .as_ref()
                .is_some_and(|controller| controller.state_name() == "closed")
        });
        let lane = crate::views::in_lane(
            None,
            title,
            div()
                .flex_1()
                .min_h_0()
                .flex()
                .flex_col()
                .pt(sizes().space(4))
                .text_color(chrome.ink_primary)
                .children(crate::rows::hub_down_line(crate::views::now(), chrome))
                .children(card),
            !ended,
        );
        let fixed = crate::plain::planted("ask-page-fixed-lane");
        let zero = crate::plain::planted("zero-column-arms");
        let lane = match evidence {
            Some(evidence) => div()
                .size_full()
                .flex()
                .child(
                    div()
                        .flex_1()
                        .min_w(if fixed || zero {
                            px(0.)
                        } else {
                            sizes().page_min / 2.
                        })
                        .when(zero, |column| column.flex_none().w(px(0.)))
                        .h_full()
                        .child(evidence),
                )
                .child(
                    div()
                        .when(fixed, |lane| lane.flex_none())
                        .min_w_0()
                        .h_full()
                        .w(sizes().lane + sizes().space(4) * 2.)
                        .child(lane),
                )
                .into_any_element(),
            None => lane.into_any_element(),
        };
        let region = crate::open::page_of(crate::open::Region::Ask, cx);
        div()
            .id("ask-page")
            .size_full()
            .relative()
            .typed(sizes().body)
            .child(page)
            .child(crate::views::page_region(region, lane))
            .children(judged.map(|card| {
                canvas(
                    move |_, window, cx| {
                        card.update(cx, |card, cx| card.frame_drawn(window, cx))
                            .ok();
                    },
                    |_, _, _, _| {},
                )
                .absolute()
                .size_full()
            }))
    }
}
