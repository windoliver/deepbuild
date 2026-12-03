use serde_json::{json, Value};

use crate::copy;

const YOU: &str = "you";

fn is(event: &Value, handle: &str) -> bool {
    event["kind"] == "ask.handed" && event["writer"] == "core" && event["subject"] == handle
}

pub(crate) fn away(event: &Value, handle: &str) -> bool {
    is(event, handle) && event["data"]["from"] == YOU
}

fn to(events: &[Value], handle: &str) -> Option<String> {
    let hand = events.iter().find(|event| away(event, handle))?;
    hand["data"]["to"].as_str().map(str::to_owned)
}

pub(crate) fn left(handle: &str) -> bool {
    crate::record::with_view(|view| view.table().closed_by(handle) == Some("ask.handed"))
        == Some(true)
}

pub(crate) fn words(events: &[Value], handle: &str) -> Option<String> {
    Some(copy::fill("question.handed_to", &[&to(events, handle)?]))
}

pub(crate) fn page(events: &[Value], handle: &str, question: &str) -> Option<String> {
    Some(copy::fill(
        "open.handed",
        &[&question, &to(events, handle)?],
    ))
}

pub(crate) fn reached<'a>(events: &'a [Value], handle: &str) -> Option<&'a Value> {
    events
        .iter()
        .rev()
        .find(|event| is(event, handle) && event["data"]["to"] == YOU)
}

pub(crate) fn field(events: &[Value], handle: &str) -> Option<(String, String)> {
    let hand = reached(events, handle)?;
    let text = |name: &str| hand["data"][name].as_str().unwrap_or_default().to_owned();
    Some((
        copy::text("kinds.field_handed").to_owned(),
        copy::fill("question.field", &[&text("from"), &text("why")]),
    ))
}

pub(crate) fn close(inbox: &mut [Value], event: &Value) {
    let Some(handle) = event["subject"].as_str().filter(|ask| away(event, ask)) else {
        return;
    };
    for row in inbox
        .iter_mut()
        .filter(|row| row["ask"] == handle && row["status"] != "closed")
    {
        row["status"] = json!("closed");
        row["outcome"] = json!("handed");
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use serde_json::{json, Value};

    use crate::arming::{Slot, Source};
    use crate::notify::{Notification, Notifier};
    use crate::question::{Controller, Did, Input, Offer, Phase, Target};
    use crate::record::View;

    const NOW: u64 = 1_800_000_000_000;
    const SLOT: Slot = Slot {
        rect: [100, 100, 480, 240],
        visible: [0, 0, 1512, 982],
    };

    fn created() -> Value {
        json!({"kind": "ask.created", "id": "H", "session": "S", "log_pos": 1, "data": {
            "kind": "choice", "question": "Keep the draft state?", "recommended": null,
            "options": [{"id": "yes", "label": "Yes", "decision": "none"}, {"id": "no", "label": "No", "decision": "none"}],
            "deadline": NOW + 3 * 86_400_000, "default": "yes", "key": "k",
            "pinned_to": {"kind": "commit", "ref": "abc"}}})
    }

    fn handed(from: &str, to: &str, why: &str) -> Value {
        json!({"kind": "ask.handed", "id": format!("H{from}"), "writer": "core", "subject": "ask:H",
            "session": "S", "log_pos": 3, "data": {"from": from, "to": to, "why": why}})
    }

    fn listed() -> Value {
        json!({"kind": "row.set", "writer": "core", "session": "S", "log_pos": 2,
            "data": {"id": "ask:H", "listed": true, "order": "0001", "session": "S"}})
    }

    fn view(events: &[Value]) -> View {
        let mut view = View::default();
        view.inbox.push(json!({"ask": "ask:H", "kind": "choice", "session": "S", "status": "shown", "outcome": "unanswered"}));
        for event in events {
            view.apply(event.clone());
        }
        view
    }

    fn card(events: &[Value]) -> Controller {
        Controller::present(events, "ask:H", NOW, SLOT, Default::default()).unwrap()
    }

    fn offered(to: &[&str], refused: Option<&str>) -> Value {
        json!({"hand_on": {"to": to, "refused": refused}})
    }

    fn up(source: Source, target: Target) -> Input {
        Input {
            t: NOW + 10,
            source,
            target,
            phase: Phase::Up,
        }
    }

    fn ids(rows: Vec<&Value>) -> Vec<String> {
        rows.iter()
            .map(|row| {
                row["id"]
                    .as_str()
                    .or(row["ask"].as_str())
                    .unwrap_or_default()
                    .to_owned()
            })
            .collect()
    }

    #[test]
    fn an_ask_you_handed_on_leaves_needs_you_and_the_list_as_its_event_arrives_and_a_later_row_set_does_not_bring_it_back(
    ) {
        let before = view(&[created(), listed()]);
        assert_eq!(ids(before.needs_you()), ["ask:H"]);
        assert_eq!(ids(before.table().list()), ["ask:H"]);
        let after = view(&[
            created(),
            listed(),
            handed("you", "maya", "Maya owns orders"),
            listed(),
        ]);
        assert!(ids(after.needs_you()).is_empty());
        assert!(ids(after.table().list()).is_empty());
        assert!(!after.table().is_open("ask:H"));
        let row = after
            .inbox
            .iter()
            .find(|row| row["ask"] == "ask:H")
            .unwrap();
        assert_eq!(
            (row["status"].as_str(), row["outcome"].as_str()),
            (Some("closed"), Some("handed"))
        );
    }

    #[test]
    fn an_ask_handed_between_two_other_people_stays_on_your_list() {
        let events = [created(), listed(), handed("maya", "bob", "Bob wrote it")];
        let after = view(&events);
        let lines = card(&events).lines();
        assert!(
            !lines.iter().any(|line| line.starts_with("handed on by")),
            "{lines:?}"
        );
        assert_eq!(ids(after.needs_you()), ["ask:H"]);
        assert_eq!(ids(after.table().list()), ["ask:H"]);
        assert!(after.table().is_open("ask:H"));
    }

    #[test]
    fn the_second_persons_card_says_who_handed_it_on_and_why() {
        let lines = card(&[created(), handed("maya", "you", "You own orders")]).lines();
        assert!(
            lines.contains(&"handed on by: maya: You own orders".to_owned()),
            "{lines:?}"
        );
        let lines = card(&[created()]).lines();
        assert!(
            !lines.iter().any(|line| line.starts_with("handed on by")),
            "{lines:?}"
        );
    }

    #[test]
    fn the_first_persons_open_card_reads_closed_handed_to_the_named_person_with_no_undo() {
        let mut events = vec![created()];
        let mut card = card(&events);
        events.push(handed("you", "maya", "Maya owns orders"));
        card.follow(&events, NOW + 1_000);
        let lines = card.lines();
        assert!(lines.contains(&"Handed to maya.".to_owned()), "{lines:?}");
        assert!(
            !lines.iter().any(|line| line == "Yes" || line == "Undo"),
            "{lines:?}"
        );
        events.push(json!({"kind": "ask.defaulted", "id": "D", "writer": "core", "subject": "ask:H", "session": "S", "log_pos": 4, "data": {"answer": "yes"}}));
        assert!(!crate::question::by_default(&events, "ask:H"));
        let mut late = self::card(&events[..1]);
        late.follow(&events, NOW + 2_000);
        let lines = late.lines();
        assert!(lines.contains(&"Handed to maya.".to_owned()), "{lines:?}");
        assert!(!lines.iter().any(|line| line == "Undo"), "{lines:?}");
        assert_eq!(
            super::page(&events, "ask:H", "Keep the draft state?").as_deref(),
            Some("Keep the draft state? Handed to maya. Nothing is left to answer.")
        );
    }

    #[test]
    fn a_notification_of_an_ask_you_handed_on_is_withdrawn_and_none_follows() {
        let held = Notification {
            ask: Some("ask:H".into()),
            session: "S".into(),
            title: String::new(),
            text: String::new(),
            sound: None,
        };
        let mut notifier = Notifier::new(Duration::from_secs(1));
        notifier.start(&View::default(), vec![held]);
        let events = [
            created(),
            listed(),
            handed("you", "maya", "Maya owns orders"),
        ];
        let posted = notifier.due(&view(&events), NOW + 5_000, None, false);
        assert!(posted.is_empty(), "{posted:?}");
        assert!(
            notifier.delivered().is_empty(),
            "{:?}",
            notifier.delivered()
        );
    }

    #[test]
    fn the_card_offers_each_person_the_hub_names_and_a_press_with_a_why_line_hands_it_on() {
        let events = vec![created()];
        let mut card = card(&events);
        assert!(!card
            .lines()
            .iter()
            .any(|line| line.starts_with("Hand on to")));
        card.offer_hand_on(Offer::read(
            &offered(&["maya", "bob"], None),
            &events,
            "ask:H",
        ));
        let lines = card.lines();
        assert!(
            lines.contains(&"Hand on to maya".to_owned())
                && lines.contains(&"Hand on to bob".to_owned()),
            "{lines:?}"
        );
        assert_eq!(
            card.press(up(Source::Hardware, Target::HandOn(1)), &events, NOW + 10),
            Did::Nothing
        );
        assert!(card
            .lines()
            .contains(&"Say why in one line first, in the box below.".to_owned()));
        card.type_words("Bob wrote the orders page");
        assert_eq!(
            card.press(up(Source::Hardware, Target::HandOn(1)), &events, NOW + 10),
            Did::HandOn(json!({"ask": "ask:H", "to": "bob", "why": "Bob wrote the orders page"}))
        );
        assert!(card.take_answers().is_empty());
        card.type_words("two\nlines");
        assert_eq!(
            card.press(up(Source::Hardware, Target::HandOn(1)), &events, NOW + 10),
            Did::Nothing
        );
        let hint = "Say why in one line first, in the box below.".to_owned();
        assert!(card.lines().contains(&hint));
        card.type_words("ok");
        assert!(!card.lines().contains(&hint));
        card.type_words(&"\u{1d49c}".repeat(251));
        assert_eq!(
            card.press(up(Source::Hardware, Target::HandOn(1)), &events, NOW + 10),
            Did::Nothing
        );
        assert!(card.lines().contains(&hint));
        card.offer_hand_on(Offer::read(
            &offered(&["ma\u{202e}ya"], None),
            &events,
            "ask:H",
        ));
        assert!(
            card.lines()
                .contains(&"Hand on to ma\\u{202e}ya".to_owned()),
            "{:?}",
            card.lines()
        );
    }

    #[test]
    fn a_hand_on_press_the_os_cannot_vouch_for_waits_for_its_confirmation() {
        let events = vec![created()];
        let mut card = card(&events);
        card.offer_hand_on(Offer::read(&offered(&["maya"], None), &events, "ask:H"));
        card.type_words("Maya owns orders");
        let pressed = card.press(
            up(Source::Synthetic { pid: Some(4242) }, Target::HandOn(0)),
            &events,
            NOW + 10,
        );
        assert!(matches!(pressed, Did::NeedsConfirmation(_)), "{pressed:?}");
        assert_eq!(card.confirmed(false, &events, NOW + 20), Did::Nothing);
        card.press(
            up(Source::Synthetic { pid: Some(4242) }, Target::HandOn(0)),
            &events,
            NOW + 30,
        );
        assert_eq!(
            card.confirmed(true, &events, NOW + 40),
            Did::HandOn(json!({"ask": "ask:H", "to": "maya", "why": "Maya owns orders"}))
        );
    }

    #[test]
    fn a_card_handed_on_twice_says_it_cannot_be_handed_on_again_and_an_authority_ask_offers_nobody()
    {
        let twice = "ask:H was handed on twice, so it can't be handed on again: it stays with you";
        let events = vec![
            created(),
            handed("maya", "bob", "Bob wrote it"),
            handed("bob", "you", "You decide"),
        ];
        let mut card = card(&events);
        card.offer_hand_on(Offer::read(&offered(&[], Some(twice)), &events, "ask:H"));
        let lines = card.lines();
        assert!(lines.contains(&twice.to_owned()), "{lines:?}");
        assert!(
            !lines.iter().any(|line| line.starts_with("Hand on to")),
            "{lines:?}"
        );
        let fresh = vec![created()];
        let mut card = self::card(&fresh);
        let authority = "ask:H is an authority ask, which spends the plan or budget of the person it reached, so it can't be handed on";
        card.offer_hand_on(Offer::read(&offered(&[], Some(authority)), &fresh, "ask:H"));
        let lines = card.lines();
        assert!(
            !lines
                .iter()
                .any(|line| line.starts_with("Hand on to") || line.contains("handed on")),
            "{lines:?}"
        );
    }
    fn row_word_after_it_leaves(events: Vec<Value>) -> String {
        use crate::list::{build, Ask, Item, Kept};
        let ask = |handle: &str| Ask {
            handle: handle.to_owned(),
            question: "Q".to_owned(),
            kind: "choice".to_owned(),
            status: "open".to_owned(),
            applies: None,
        };
        crate::record::install_local(events);
        let mut kept = Kept::default();
        kept.settle(build(&[ask("ask:H"), ask("ask:K")], &[]), true, 0);
        let drawn = kept.settle(build(&[ask("ask:K")], &[]), true, 1_000);
        drawn
            .iter()
            .find_map(|item| match item {
                Item::Row(row) if row.id == "ask:H" && row.left => {
                    Some(format!("{}/{}", row.word, row.value))
                }
                _ => None,
            })
            .unwrap_or_default()
    }

    #[test]
    fn the_row_of_an_ask_you_handed_on_keeps_its_slot_reading_handed_on_and_an_answered_one_reads_answered(
    ) {
        let handed_on = vec![created(), listed(), handed("you", "bob", "Bob wrote it")];
        assert_eq!(
            row_word_after_it_leaves(handed_on.clone()),
            "handed on/handed"
        );
        let later = (0..300).map(
            |n| json!({"kind": "turn.note", "writer": "core", "session": "S", "log_pos": 10 + n}),
        );
        let busy: Vec<Value> = handed_on.into_iter().chain(later).collect();
        assert_eq!(
            row_word_after_it_leaves(busy),
            "handed on/handed",
            "300 events on"
        );
        assert_eq!(
            row_word_after_it_leaves(vec![created(), listed()]),
            "answered/answered"
        );
    }
    #[test]
    fn a_card_you_handed_on_still_reads_handed_when_the_asker_stops_later() {
        let mut events = vec![created()];
        let mut card = card(&events);
        events.push(handed("you", "maya", "Maya owns orders"));
        card.follow(&events, NOW + 1_000);
        events.push(json!({"kind": "ask.unanswerable", "id": "U", "writer": "core", "subject": "ask:H", "session": "S",
            "log_pos": 5, "ts": NOW + 2_000, "data": {"session": "session:S"}}));
        card.follow(&events, NOW + 3_000);
        let mut late = self::card(&events[..1]);
        late.follow(&events, NOW + 3_000);
        for lines in [card.lines(), late.lines()] {
            assert!(lines.contains(&"Handed to maya.".to_owned()), "{lines:?}");
            assert!(
                !lines.iter().any(|line| line.contains("stopped")),
                "{lines:?}"
            );
        }
    }
}
