use deep_shell::ui::prelude::FluentBuilder as _;
use deep_shell::ui::*;

use super::{look, Card, BOX_TALL, CARD_ID, LET_GO};
use crate::chrome::{sizes, Chrome, Typed as _};
use crate::question::{self, Controller};

const CARD_HEADER_ID: &str = "card-header";
const CARD_BODY_ID: &str = "card-body";

impl Card {
    pub(super) fn page_card(
        &mut self,
        chrome: &Chrome,
        viewport: Size<Pixels>,
        cx: &mut Context<Self>,
    ) -> AnyElement {
        let (above, mut last) = self
            .controller
            .as_ref()
            .map(Controller::page_parts)
            .unwrap_or_default();
        if crate::plain::planted("quiet-card-controls-alike") {
            last.push(question::Row::Send);
        }
        let mut above: Vec<AnyElement> = above
            .iter()
            .enumerate()
            .map(|(index, row)| self.row(index, row, chrome, cx))
            .collect();
        let after = above.len();
        let header_rows = self.controller.as_ref().map_or(0, Controller::header_rows);
        let header: Vec<AnyElement> = above.drain(..header_rows.min(after)).collect();
        let mut last: Vec<AnyElement> = last
            .iter()
            .enumerate()
            .map(|(index, row)| self.row(after + index, row, chrome, cx))
            .collect();
        let open = matches!(self.drawn, Some("presented" | "armed"));
        let holds = self
            .controller
            .as_ref()
            .is_some_and(Controller::holds_a_line);
        if open && !holds {
            last.push(
                div()
                    .typed(sizes().body)
                    .invisible()
                    .child(crate::copy::text(crate::arming::HOLD_STILL))
                    .into_any_element(),
            );
        }
        let kept_tall = self
            .tall_while_open
            .filter(|(_, within)| !open && *within == viewport)
            .map(|(tall, _)| tall);
        last.extend(
            self.failed
                .as_deref()
                .map(|failed| super::refusal::drawn(failed, chrome))
                .unwrap_or_default(),
        );
        let card = cx.entity().downgrade();
        let (rows, held) = (self.rows.clone(), self.last.clone());
        let measure = canvas(
            move |bounds, window, cx| {
                let below = BOX_TALL.with(std::cell::Cell::get);
                let cut = held.get().is_some_and(|last| {
                    f32::from(last.bottom()) > f32::from(bounds.bottom()) + 0.5
                });
                let tall = f32::from(bounds.size.height).ceil() as i64;
                let tall = if crate::plain::planted("card-min-height-560") {
                    tall.max(question::CARD_SIZE[1])
                } else {
                    tall
                };
                let size = [
                    f32::from(bounds.size.width).ceil() as i64,
                    if cut { i64::MAX / 4 } else { tall + below },
                ];
                let most = f32::from(rows.max_offset().y);
                let shown = most <= 0.5 || -f32::from(rows.offset().y) >= most - 0.5;
                let now = crate::views::now();
                let changed = card
                    .update(cx, |card, _| {
                        if open {
                            card.tall_while_open = Some((bounds.size.height, viewport));
                        }
                        let heard = |c: &&mut Controller| !look::resize_unheard(c, window);
                        let Some(controller) = card.controller.as_mut().filter(heard) else {
                            return false;
                        };
                        let was = (controller.state_name(), controller.lines());
                        controller.measured_on_page(size, now);
                        controller.end_shown(shown, now);
                        was != (controller.state_name(), controller.lines())
                    })
                    .unwrap_or(false);
                if changed {
                    let card = card.clone();
                    cx.defer(move |cx| {
                        card.update(cx, |_, cx| cx.notify()).ok();
                    });
                }
            },
            |_, _, _, _| {},
        )
        .absolute()
        .size_full();
        let held = self.last.clone();
        div()
            .relative()
            .w_full()
            .flex_initial()
            .min_h_0()
            .flex()
            .flex_col()
            .child(
                crate::views::observed(CARD_ID)
                    .role(Role::Group)
                    .when_some(self.controller.as_ref(), |card, controller| {
                        card.aria_value(controller.state_name())
                    })
                    .track_focus(&self.focus)
                    .on_key_down(cx.listener(|card, event: &KeyDownEvent, window, cx| {
                        card.key_down(event, window, cx)
                    }))
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(|_, _, _, _| LET_GO.with(|l| l.set(false))),
                    )
                    .occlude()
                    .w_full()
                    .flex_initial()
                    .min_h_0()
                    .when_some(kept_tall, |card, tall| card.min_h(tall))
                    .flex()
                    .flex_col()
                    .gap(sizes().space(0))
                    .child(
                        crate::views::observed(CARD_HEADER_ID)
                            .role(Role::Group)
                            .w_full()
                            .flex_none()
                            .flex()
                            .flex_col()
                            .gap(sizes().space(0))
                            .children(header),
                    )
                    .child(
                        crate::views::observed(CARD_BODY_ID)
                            .role(Role::Group)
                            .w_full()
                            .flex_initial()
                            .min_h_0()
                            .flex()
                            .flex_col()
                            .overflow_y_scroll()
                            .track_scroll(&self.rows)
                            .child(
                                div()
                                    .w_full()
                                    .flex_none()
                                    .flex()
                                    .flex_col()
                                    .gap(sizes().space(0))
                                    .children(above),
                            ),
                    )
                    .child(
                        div()
                            .relative()
                            .w_full()
                            .flex_none()
                            .flex()
                            .flex_col()
                            .gap(sizes().space(0))
                            .child(
                                canvas(move |bounds, _, _| held.set(Some(bounds)), |_, _, _, _| {})
                                    .absolute()
                                    .size_full(),
                            )
                            .children(last),
                    )
                    .when(crate::plain::planted("card-field-and-box"), |card| {
                        card.child(
                            crate::views::observed("card-words")
                                .role(Role::TextInput)
                                .aria_label("Your words") // copy-exception: planted wrong program
                                .h(sizes().space(5))
                                .w_full(),
                        )
                    }),
            )
            .child(measure)
            .into_any_element()
    }
}
