use gpui_kit::{AppContext as _, Context};
use serde_json::{json, Value};

use super::{why, Card};
use crate::hub::HubError;
use crate::question::Offer;

impl Card {
    pub(super) fn offer(&mut self, ask: &str, cx: &mut Context<Self>) {
        let (ask, params) = (ask.to_owned(), json!({ "ask": ask }));
        crate::record::call_off(self, "ask.card", params, cx, move |card, offered, cx| {
            if let (Some(offered), Some(controller)) = (offered, card.controller.as_mut()) {
                controller.offer_hand_on(crate::record::with_history(|events| {
                    Offer::read(&offered, events, &ask)
                }));
                cx.notify();
            }
        });
    }

    pub(super) fn hand_on(&mut self, params: Value, cx: &mut Context<Self>) {
        self.failed = None;
        cx.spawn(async move |card, cx| {
            let sent = cx
                .background_spawn(async move { crate::answer::hand_on(&params) })
                .await;
            if let Err(error) = sent {
                let _ = card.update(cx, |card, cx| {
                    let refused = match &error {
                        HubError::Refused(refusal) => refusal["message"].as_str(),
                        _ => None,
                    };
                    card.failed = Some(refused.map_or_else(|| why(&error), str::to_owned).into());
                    cx.notify();
                });
            }
        })
        .detach();
    }
}
