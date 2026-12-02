use gpui_kit::Context;
use serde_json::{json, Value};

use super::{why, Card};
use crate::question::{Controller, Offer};

pub(super) fn offer(ask: &str, controller: &mut Controller) {
    if let Some(card) = crate::record::call("ask.card", json!({ "ask": ask })) {
        controller.offer_hand_on(crate::record::with_history(|events| {
            Offer::read(&card, events, ask)
        }));
    }
}

impl Card {
    pub(super) fn hand_on(&mut self, params: Value, cx: &mut Context<Self>) {
        self.failed = None;
        cx.spawn(async move |card, cx| {
            let sent = cx
                .background_spawn(async move { crate::answer::hand_on(&params) })
                .await;
            if let Err(error) = sent {
                let _ = card.update(cx, |card, cx| {
                    card.failed = Some(why(&error).into());
                    cx.notify();
                });
            }
        })
        .detach();
    }
}
