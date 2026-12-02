use serde_json::{json, Value};

use super::{Controller, Did, Phase, Row, SwitchWaiting};
use crate::{arming::Source, confirm, copy};

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Offer {
    pub to: Vec<String>,
    pub says: Option<String>,
}

impl Offer {
    pub fn read(card: &Value, events: &[Value], ask: &str) -> Offer {
        let hand = &card["hand_on"];
        let handed = events.iter().any(|event| crate::handed::is(event, ask));
        Offer {
            to: hand["to"]
                .as_array()
                .map(|to| {
                    to.iter()
                        .filter_map(Value::as_str)
                        .map(str::to_owned)
                        .collect()
                })
                .unwrap_or_default(),
            says: hand["refused"]
                .as_str()
                .filter(|_| handed)
                .map(str::to_owned),
        }
    }
}

#[derive(Clone, Debug, Default)]
pub(super) struct Hand {
    offer: Offer,
    why_first: bool,
}

impl Controller {
    pub fn offer_hand_on(&mut self, offer: Offer) {
        self.hand.offer = offer;
    }

    pub(super) fn hand_rows(&self) -> Vec<Row> {
        let offer = &self.hand.offer;
        let mut rows: Vec<Row> = offer
            .to
            .iter()
            .enumerate()
            .map(|(index, to)| Row::HandOn {
                index,
                label: copy::fill("question.hand_on", &[to]),
            })
            .collect();
        rows.extend(offer.says.clone().map(Row::Text));
        if self.hand.why_first && self.words.trim().is_empty() {
            rows.push(Row::Text(copy::text("question.hand_on_why").to_owned()));
        }
        rows
    }

    pub(super) fn hand_press(
        &mut self,
        index: usize,
        phase: Phase,
        shown: bool,
        source: Source,
    ) -> Did {
        if phase != Phase::Up || !shown {
            return Did::Nothing;
        }
        let Some(did) = self.hand_did(index) else {
            self.hand.why_first = index < self.hand.offer.to.len();
            return Did::Nothing;
        };
        if source.trusted() {
            return did;
        }
        self.switch_waiting = Some(SwitchWaiting::HandOn(index));
        Did::NeedsConfirmation(confirm::reason(
            &self.model.question,
            &copy::fill("question.hand_on", &[&self.hand.offer.to[index]]),
        ))
    }

    pub(super) fn hand_did(&self, index: usize) -> Option<Did> {
        let to = self.hand.offer.to.get(index)?;
        let why = self.words.trim();
        (!why.is_empty() && !why.contains(['\r', '\n']) && why.chars().count() <= 500)
            .then(|| Did::HandOn(json!({"ask": self.model.ask, "to": to, "why": why})))
    }
}
