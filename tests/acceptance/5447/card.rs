use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use deep_shell::ui::{AppContext as _, Bounds, Empty, TestAppContext};
use serde_json::{json, Value};

use super::{Card, Controller};
use crate::arming::{Slot, Source, ARM_AFTER};
use crate::hub::HubError;
use crate::question::{Input, Phase, Target};

const REMEDIATION: &str = "ask:01M9ECGRS7KECBVJMYC967JMX0 stays open: it was signed at 1800000000000, more than 10 minutes from now.";
const REASON: &str = "it was signed at 1800000000000, more than 10 minutes from now.";
const BASE_WORDING: &str = "Your answer wasn't sent: ask:01M9ECGRS7KECBVJMYC967JMX0 stays open: it was signed at 1800000000000, more than 10 minutes from now. Answer again to send it.";

fn time_mismatch() -> HubError {
    HubError::Refused(json!({
        "code": "credential",
        "retryable": false,
        "remediation": REMEDIATION,
        "path": "/params/signature/signed/at",
        "actual": "",
        "evidence": []
    }))
}

fn unreachable_hub() -> HubError {
    HubError::Io(std::io::Error::new(
        std::io::ErrorKind::ConnectionRefused,
        "connection refused",
    ))
}

fn lead_of(said: &str) -> String {
    let first_line = said
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or("");
    let before_the_hubs_words = first_line
        .find(REMEDIATION)
        .map_or(first_line, |at| &first_line[..at]);
    before_the_hubs_words.trim().to_owned()
}

fn holds_a_raw_timestamp_or_identifier(text: &str) -> Option<String> {
    let digits = text
        .split(|c: char| !c.is_ascii_digit())
        .find(|run| run.len() >= 6)
        .map(str::to_owned);
    digits
        .or_else(|| text.contains("ask:").then(|| "ask:".to_owned()))
        .or_else(|| {
            text.contains("01M9ECGRS7KECBVJMYC967JMX0")
                .then(|| "01M9ECGRS7KECBVJMYC967JMX0".to_owned())
        })
        .or_else(|| text.contains("/params/").then(|| "/params/".to_owned()))
        .or_else(|| text.contains("credential").then(|| "credential".to_owned()))
}

fn says_not_sent(lead: &str) -> bool {
    let lead = lead.to_lowercase();
    lead.contains("wasn't sent")
        || lead.contains("was not sent")
        || lead.contains("not sent")
        || lead.contains("didn't send")
        || lead.contains("couldn't be sent")
        || lead.contains("failed to send")
        || lead.contains("sending failed")
}

fn judge_time_mismatch_lead(said: &str) -> Result<(), String> {
    let lead = lead_of(said);
    let lower = lead.to_lowercase();
    if !says_not_sent(&lead) {
        return Err(format!(
            "the lead {lead:?} doesn't say sending failed, in {said:?}"
        ));
    }
    if !lower.contains("clock") {
        return Err(format!(
            "the lead {lead:?} doesn't suggest checking the device clock, in {said:?}"
        ));
    }
    if !(lower.contains("again") || lower.contains("retry")) {
        return Err(format!(
            "the lead {lead:?} doesn't say to try again after the clock, in {said:?}"
        ));
    }
    if let Some(raw) = holds_a_raw_timestamp_or_identifier(&lead) {
        return Err(format!("the lead {lead:?} holds {raw:?}, in {said:?}"));
    }
    Ok(())
}

fn judge_full_explanation_kept(said: &str) -> Result<(), String> {
    let collapsed = said.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.contains(REASON) {
        Ok(())
    } else {
        Err(format!("the hub's explanation {REASON:?} isn't in what the card gives assistive technology: {said:?}"))
    }
}

fn judge_unreachable_lead(said: &str) -> Result<(), String> {
    let lead = lead_of(said);
    let lower = lead.to_lowercase();
    if !says_not_sent(&lead) {
        return Err(format!(
            "the lead {lead:?} doesn't say sending failed, in {said:?}"
        ));
    }
    if !(lower.contains("reach") || lower.contains("running") || lower.contains("connect")) {
        return Err(format!(
            "the lead {lead:?} doesn't say DeepBuild couldn't be reached, in {said:?}"
        ));
    }
    if lower.contains("clock") {
        return Err(format!(
            "the lead {lead:?} blames the clock for a hub it couldn't reach, in {said:?}"
        ));
    }
    if let Some(raw) = holds_a_raw_timestamp_or_identifier(&lead) {
        return Err(format!("the lead {lead:?} holds {raw:?}, in {said:?}"));
    }
    Ok(())
}

#[test]
fn a_time_mismatch_refusal_leads_with_not_sent_and_check_the_device_clock_with_no_raw_timestamp_or_identifier(
) {
    let said = super::refusal::why(&time_mismatch());
    judge_time_mismatch_lead(&said).unwrap();
}

#[test]
fn planted_twin_the_base_wording_with_the_hubs_words_in_the_lead_fails_the_time_mismatch_lead() {
    let caught = judge_time_mismatch_lead(BASE_WORDING).unwrap_err();
    assert!(
        caught.contains("clock") || caught.contains("holds"),
        "{caught}"
    );
}

#[test]
fn a_time_mismatch_refusal_keeps_the_hubs_full_explanation_on_the_card() {
    let said = super::refusal::why(&time_mismatch());
    judge_full_explanation_kept(&said).unwrap();
}

#[test]
fn planted_twin_a_card_that_drops_the_hubs_explanation_fails() {
    let dropped = "Your answer wasn't sent. Check your device's clock, then answer again.";
    judge_full_explanation_kept(dropped).unwrap_err();
}

#[test]
fn an_unreachable_hub_gets_its_own_not_sent_and_reach_instruction_not_the_clock() {
    let said = super::refusal::why(&unreachable_hub());
    judge_unreachable_lead(&said).unwrap();
    let mismatch = super::refusal::why(&time_mismatch());
    assert_ne!(
        lead_of(&said),
        lead_of(&mismatch),
        "an unreachable hub and a time mismatch lead the same way: {said:?}"
    );
}

#[test]
fn planted_twin_an_unreachable_hub_told_to_check_the_clock_fails() {
    let wrong = "Your answer wasn't sent: check your device's clock, then answer again.";
    judge_unreachable_lead(wrong).unwrap_err();
}

struct StandInHub {
    tries: Arc<AtomicUsize>,
    recorded: Arc<Mutex<Vec<Value>>>,
}

static STAND_IN: Mutex<()> = Mutex::new(());

fn stand_in_hub(refuse_first: usize) -> StandInHub {
    let tries = Arc::new(AtomicUsize::new(0));
    let recorded = Arc::new(Mutex::new(Vec::new()));
    let (counted, kept) = (tries.clone(), recorded.clone());
    crate::hub::set_local(Some(Arc::new(move |method: &str, params: &Value| {
        if method != "ask.answer" {
            return Ok(json!({}));
        }
        if counted.fetch_add(1, Ordering::SeqCst) < refuse_first {
            return Err(time_mismatch());
        }
        kept.lock().unwrap().push(params.clone());
        Ok(json!({"answered": params["ask"]}))
    })));
    StandInHub { tries, recorded }
}

fn choice_ask() -> Vec<Value> {
    vec![
        json!({"kind": "ask.created", "id": "01M9ECGRS7KECBVJMYC967JMX0", "session": "S", "log_pos": 1, "data": {
            "kind": "choice", "question": "Which store?", "recommended": "files", "default": "files", "key": "k", "deadline": 4_000_000_000_000_u64,
            "options": [{"id": "files", "label": "Plain files", "decision": "none"}, {"id": "db", "label": "A database", "decision": "none"}],
            "pinned_to": {"kind": "commit", "ref": "abc"},
        }}),
    ]
}

const HANDLE: &str = "ask:01M9ECGRS7KECBVJMYC967JMX0";

struct Reading {
    state: &'static str,
    answered_lines: usize,
    lines: Vec<String>,
}

fn read(card: &mut Card) -> Reading {
    let controller = card.controller.as_mut().unwrap();
    controller.tick(crate::views::now());
    let lines = controller.lines();
    Reading {
        state: controller.state_name(),
        answered_lines: lines
            .iter()
            .filter(|line| line.contains("Answered"))
            .count(),
        lines,
    }
}

fn press_once_armed(
    cx: &mut TestAppContext,
    card: &deep_shell::ui::Entity<Card>,
    events: &[Value],
) {
    cx.update(|cx| {
        card.update(cx, |card, cx| {
            let controller = card.controller.as_mut().unwrap();
            let at = crate::views::now() + ARM_AFTER + 50;
            controller.tick(at);
            assert_eq!(
                controller.state_name(),
                "armed",
                "the card arms before the press"
            );
            for (dt, phase) in [(0, Phase::Down), (30, Phase::Up)] {
                let t = at + dt;
                controller.press(
                    Input {
                        t,
                        source: Source::Hardware,
                        target: Target::Option(0),
                        phase,
                    },
                    events,
                    t,
                );
            }
            card.send(cx);
        })
    });
    cx.run_until_parked();
}

fn card_on(cx: &mut TestAppContext, events: &[Value]) -> deep_shell::ui::Entity<Card> {
    let slot = Slot {
        rect: [0, 0, 1000, 1000],
        visible: [0, 0, 1000, 1000],
    };
    let controller = Controller::present(
        events,
        HANDLE,
        crate::views::now(),
        slot,
        Default::default(),
    )
    .unwrap();
    cx.add_window(|_, _| Empty);
    cx.new(|cx| {
        Card::new(
            "Which store?".into(),
            Vec::new(),
            Bounds::default(),
            Some(controller),
            cx,
        )
    })
}

fn judge_refused(reading: &Reading, recorded: usize) -> Result<(), String> {
    if reading.answered_lines > 0 {
        return Err(format!(
            "{HANDLE}: the card reads \"Answered\" after the hub refused it: {:?}",
            reading.lines
        ));
    }
    if reading.state != "presented" {
        return Err(format!(
            "{HANDLE}: the card reads {:?} after the hub refused it, not presented and unarmed",
            reading.state
        ));
    }
    if recorded != 0 {
        return Err(format!(
            "{HANDLE}: the hub recorded {recorded} answers to a refused send"
        ));
    }
    Ok(())
}

fn judge_retried(reading: &Reading, recorded: usize) -> Result<(), String> {
    if recorded != 1 {
        return Err(format!(
            "{HANDLE}: a deliberate retry recorded {recorded} answers, not one"
        ));
    }
    if reading.answered_lines != 1 {
        return Err(format!(
            "{HANDLE}: after the retry the card shows {} \"Answered\" receipts, not one: {:?}",
            reading.answered_lines, reading.lines
        ));
    }
    Ok(())
}

#[test]
fn a_refused_answer_leaves_the_question_open_and_unarmed_with_no_answered_receipt() {
    let _one = STAND_IN.lock().unwrap_or_else(|e| e.into_inner());
    let hub = stand_in_hub(usize::MAX);
    let cx = &mut TestAppContext::single();
    let events = choice_ask();
    let card = card_on(cx, &events);
    press_once_armed(cx, &card, &events);
    let reading = cx.update(|cx| card.update(cx, |card, _| read(card)));
    let recorded = hub.recorded.lock().unwrap().len();
    crate::hub::set_local(None);
    assert_eq!(
        hub.tries.load(Ordering::SeqCst),
        1,
        "the press sent one answer"
    );
    judge_refused(&reading, recorded).unwrap();
}

#[test]
fn planted_twin_a_card_that_keeps_answered_after_a_refusal_fails_naming_the_ask() {
    let kept = Reading {
        state: "answered",
        answered_lines: 1,
        lines: vec!["Answered: Plain files".into()],
    };
    let caught = judge_refused(&kept, 0).unwrap_err();
    assert!(caught.starts_with(HANDLE), "{caught}");
    let armed = Reading {
        state: "armed",
        answered_lines: 0,
        lines: Vec::new(),
    };
    judge_refused(&armed, 0).unwrap_err();
}

#[test]
fn a_deliberate_retry_after_a_refusal_records_one_answer_and_shows_one_receipt() {
    let _one = STAND_IN.lock().unwrap_or_else(|e| e.into_inner());
    let hub = stand_in_hub(1);
    let cx = &mut TestAppContext::single();
    let events = choice_ask();
    let card = card_on(cx, &events);
    press_once_armed(cx, &card, &events);
    let refused = cx.update(|cx| card.update(cx, |card, _| read(card)));
    judge_refused(&refused, hub.recorded.lock().unwrap().len()).unwrap();
    press_once_armed(cx, &card, &events);
    let retried = cx.update(|cx| card.update(cx, |card, _| read(card)));
    let recorded = hub.recorded.lock().unwrap().clone();
    crate::hub::set_local(None);
    assert_eq!(
        hub.tries.load(Ordering::SeqCst),
        2,
        "one refused send and one retry"
    );
    assert!(
        recorded
            .iter()
            .all(|answer| answer["ask"] == HANDLE || answer["ask"] == "01M9ECGRS7KECBVJMYC967JMX0"),
        "{recorded:?}"
    );
    judge_retried(&retried, recorded.len()).unwrap();
}

#[test]
fn planted_twin_a_retry_that_records_twice_or_shows_two_receipts_fails() {
    let one = Reading {
        state: "answered",
        answered_lines: 1,
        lines: vec!["Answered: Plain files".into()],
    };
    judge_retried(&one, 2).unwrap_err();
    let two = Reading {
        state: "answered",
        answered_lines: 2,
        lines: vec![
            "Answered: Plain files".into(),
            "Answered: Plain files".into(),
        ],
    };
    judge_retried(&two, 1).unwrap_err();
}
