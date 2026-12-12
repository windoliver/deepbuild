//! A picture a taste call judges, drawn while the window is hidden, isn't one you were shown (#3234): GPUI draws a hidden
//! window for an assistive client that asked for its tree (vendor/gpui-pre, `unseen`).
use deep_shell::ui::{
    point, px, size, AppContext as _, Bounds, Empty, TestAppContext, WindowVisibility,
};

use super::{Card, Controller};
use crate::arming::{Slot, ARM_AFTER};
use crate::chrome::sizes;

fn left_after_a_draw(
    cx: &mut TestAppContext,
    visibility: WindowVisibility,
) -> Option<(usize, usize)> {
    let (manifest, hash) = ("a".repeat(64), "b".repeat(64));
    let listed = crate::pictures::Listed {
        hash: hash.clone(),
        size: [100, 100],
    };
    crate::pictures::keep(&manifest, vec![listed]);
    let asked = serde_json::json!([{"kind": "ask.created", "id": "T", "session": "S", "log_pos": 1, "data": {
        "kind": "taste", "question": "Keep it?", "recommended": "yes", "default": "yes", "key": "k", "deadline": 4_000_000_000_000_u64,
        "options": [{"id": "yes", "label": "Keep it", "decision": "none"}, {"id": "no", "label": "Send back", "decision": "none"}],
        "pinned_to": {"kind": "evidence", "ref": manifest},
    }}]);
    let slot = Slot {
        rect: [0, 0, 1000, 1000],
        visible: [0, 0, 1000, 1000],
    };
    let now = crate::views::now();
    let events = asked.as_array().unwrap();
    let controller = Controller::present(events, "ask:T", now, slot, Default::default()).unwrap();
    assert_eq!(controller.left(), Some((1, 1)));
    let window = cx.add_window(|_, _| Empty);
    let card = cx.new(|cx| {
        Card::new(
            "Keep it?".into(),
            Vec::new(),
            Bounds::default(),
            Some(controller),
            cx,
        )
    });
    cx.simulate_window_visibility_change(window.into(), visibility);
    let whole = Bounds::new(point(px(0.), px(0.)), size(sizes().band, sizes().band));
    cx.update_window(window.into(), |_, window, cx| {
        card.update(cx, |card, cx| {
            card.pictures.borrow_mut().push((hash, whole));
            card.frame_drawn(window, cx);
            let controller = card.controller.as_mut().unwrap();
            controller.tick(crate::views::now() + ARM_AFTER);
            controller.left()
        })
    })
    .unwrap()
}

#[test]
fn a_picture_drawn_in_a_window_you_can_see_counts_as_shown() {
    let cx = &mut TestAppContext::single();
    assert_eq!(
        left_after_a_draw(cx, WindowVisibility::Visible),
        Some((0, 1))
    );
}

#[test]
fn a_picture_drawn_in_a_hidden_window_does_not() {
    let cx = &mut TestAppContext::single();
    assert_eq!(
        left_after_a_draw(cx, WindowVisibility::Hidden),
        Some((1, 1))
    );
}

#[test]
fn a_refused_answer_says_why_in_the_hubs_own_words() {
    let refusal = serde_json::json!({
        "code": "credential",
        "retryable": false,
        "remediation": "ask:01M9ECGRS7KECBVJMYC967JMX0 stays open: it was signed at 1800000000000, more than 10 minutes from now.",
        "path": "/params/signature/signed/at",
        "actual": "",
        "evidence": []
    });
    let said = super::refusal::why(&crate::hub::HubError::Refused(refusal));
    assert!(
        said.contains("it was signed at 1800000000000, more than 10 minutes from now."),
        "{said}"
    );
}

#[test]
fn a_card_the_commands_covered_arms_only_after_its_interval_runs_anew() {
    let cx = &mut TestAppContext::single();
    let asked = serde_json::json!([{"kind": "ask.created", "id": "C", "session": "S", "log_pos": 1, "data": {
        "kind": "choice", "question": "Go ahead?", "recommended": "yes", "default": "no", "key": "k", "deadline": 4_000_000_000_000_u64,
        "options": [{"id": "yes", "label": "Go ahead", "decision": "none"}, {"id": "no", "label": "Hold", "decision": "none"}],
    }}]);
    let window = cx.add_window(|_, _| Empty);
    cx.simulate_window_visibility_change(window.into(), WindowVisibility::Visible);
    let visible = cx
        .update_window(window.into(), |_, window, _| {
            super::look::content_area(window)
        })
        .unwrap();
    let slot = Slot {
        rect: visible,
        visible,
    };
    let events = asked.as_array().unwrap();
    let controller = Controller::present(
        events,
        "ask:C",
        crate::views::now(),
        slot,
        Default::default(),
    )
    .unwrap();
    let card = cx.new(|cx| {
        Card::new(
            "Go ahead?".into(),
            Vec::new(),
            Bounds::default(),
            Some(controller),
            cx,
        )
    });
    let seen = crate::shown::Seen {
        visible: true,
        minimized: false,
        display_awake: true,
        session_locked: false,
    };
    let states = cx
        .update_window(window.into(), |_, window, cx| {
            card.update(cx, |card, cx| {
                let mut states = Vec::new();
                let state = |card: &mut Card, t: u64| {
                    let controller = card.controller.as_mut().unwrap();
                    controller.tick(t);
                    controller.state_name()
                };
                card.cover(false, seen, window, cx);
                states.push(state(card, crate::views::now() + 10 * ARM_AFTER));
                card.cover(true, seen, window, cx);
                states.push(state(card, crate::views::now() + 20 * ARM_AFTER));
                let uncovered = crate::views::now();
                card.cover(false, seen, window, cx);
                states.push(state(card, uncovered + ARM_AFTER - 1));
                states.push(state(card, uncovered + 30 * ARM_AFTER));
                states
            })
        })
        .unwrap();
    assert_eq!(
        states,
        ["armed", "presented", "presented", "armed"],
        "in a slot of {visible:?}"
    );
}

#[test]
fn a_clock_refusal_leads_with_checking_the_clock_and_keeps_the_hubs_words_below() {
    let remediation = "ask:01M9ECGRS7KECBVJMYC967JMX0 stays open: the signature's at doesn't hold (it was signed at 1800000000000, more than 10 minutes from now). Sign it again with a device you paired, for ask.answer on this hub, over exactly the params it sends.";
    let refusal = serde_json::json!({
        "code": "credential",
        "retryable": false,
        "remediation": remediation,
        "path": "/params/signature/signed/at",
        "actual": 1_800_000_000_000_u64,
        "evidence": []
    });
    let said = super::refusal::why(&crate::hub::HubError::Refused(refusal));
    let (lead, detail) = said.split_once('\n').unwrap_or((&said, ""));
    assert!(
        lead.contains("wasn't sent") && lead.contains("clock"),
        "{lead}"
    );
    assert!(lead.contains("again"), "{lead}");
    assert!(
        !lead.contains("1800000000000") && !lead.contains("01M9ECGRS7KECBVJMYC967JMX0"),
        "{lead}"
    );
    assert_eq!(detail, remediation);
}

#[test]
fn an_unreachable_hub_says_to_check_deepbuild_is_running_and_not_the_clock() {
    let said = super::refusal::why(&crate::hub::HubError::Io(
        std::io::ErrorKind::ConnectionRefused.into(),
    ));
    assert!(
        said.contains("isn't reachable") && said.contains("running"),
        "{said}"
    );
    assert!(!said.contains("clock") && !said.contains('\n'), "{said}");
}
