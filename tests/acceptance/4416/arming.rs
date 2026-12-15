use deep_app::arming::{
    Client, ConfirmationId, Confirming, Machine, Outcome, Press, Rearm, Slot, Source, State, ARM_AFTER,
};

const C2: &str = "#4416.6cd0bd00";
const C3: &str = "#4416.2ca19243";
const C4: &str = "#4416.b424ab10";

const VISIBLE: [i64; 4] = [0, 0, 1512, 982];
const SLOT: Slot = Slot {
    rect: [100, 100, 480, 240],
    visible: VISIBLE,
};
const SHOWN: u64 = 1_000;
const ARMS: u64 = SHOWN + ARM_AFTER;

fn press(t: u64, source: Source, option: Option<usize>, repeat: bool) -> Press {
    Press {
        t,
        source,
        option,
        repeat,
    }
}

fn hardware(t: u64, option: usize) -> Press {
    press(t, Source::Hardware, Some(option), false)
}

fn synthetic(t: u64, option: usize) -> Press {
    press(t, Source::Synthetic { pid: Some(42) }, Some(option), false)
}

fn click(card: &mut Machine, press: Press) -> Outcome {
    match card.press_down(press) {
        Outcome::Ignored => card.press_up(press),
        other => other,
    }
}

fn presented_card() -> Machine {
    let mut card = Machine::numbered([480, 240], 0);
    card.present(SHOWN, SLOT);
    card
}

fn armed_card(id: &str) -> Machine {
    let mut card = presented_card();
    card.tick(ARMS);
    assert_eq!(card.state(), State::Armed { seq: 1 }, "{id}: the card arms {ARM_AFTER} ms after it was presented");
    card
}

fn prompt_of(outcome: Outcome, option: usize, id: &str) -> ConfirmationId {
    match outcome {
        Outcome::NeedsConfirmation { seq: 1, option: chosen, prompt } if chosen == option => prompt,
        other => panic!("{id}: an untrusted click on option {option} opens an OS prompt for it, got {other:?}"),
    }
}

#[test]
fn c2_overlapping_untrusted_clicks_on_option_0_then_1_and_the_os_confirming_prompt_p0_never_answers_option_1() {
    let mut card = armed_card(C2);
    let p0 = prompt_of(click(&mut card, synthetic(2_000, 0)), 0, C2);
    let second = click(&mut card, synthetic(2_100, 1));
    assert!(!matches!(second, Outcome::Answered { .. }), "{C2}: a second untrusted click answers nothing by itself, got {second:?}");
    let answer = card.confirmed(p0, true);
    assert!(
        answer == (Outcome::Answered { seq: 1, option: 0 }) || answer == Outcome::Ignored,
        "{C2}: the OS confirming prompt P0, shown for option 0, answers option 0 or nothing, never option 1; got {answer:?}"
    );
    if answer == Outcome::Ignored {
        assert_ne!(card.state(), State::Answered { seq: 1 }, "{C2}: a stale prompt ignored leaves the card unanswered");
    }
}

#[test]
fn c2_an_os_prompt_answers_only_the_option_it_was_opened_for_and_an_id_never_issued_answers_nothing() {
    let mut card = armed_card(C2);
    let p0 = prompt_of(click(&mut card, synthetic(2_000, 0)), 0, C2);
    let Some(Confirming { prompt, seq, option }) = card.confirming() else {
        panic!("{C2}: an untrusted click leaves a pending confirmation");
    };
    assert_eq!((prompt, seq, option), (p0, 1, 0), "{C2}: the pending confirmation is bound to its prompt, presentation and option");
    let never_issued = ConfirmationId(p0.0.wrapping_add(1));
    assert_eq!(card.confirmed(never_issued, true), Outcome::Ignored, "{C2}: a yes to a prompt never opened answers nothing");
    assert_eq!(card.state(), State::Armed { seq: 1 }, "{C2}: the card stays armed and unanswered");
    assert_eq!(
        card.confirmed(p0, true),
        Outcome::Answered { seq: 1, option: 0 },
        "{C2}: the yes to prompt P0 answers option 0, the option it was opened for"
    );
}

#[test]
fn c3_a_synthetic_repeat_or_off_option_press_down_stamped_since_plus_arm_after_never_arms_before_real_host_time_does() {
    let spoofed = [
        ("synthetic", press(ARMS, Source::Synthetic { pid: Some(42) }, Some(0), false)),
        ("accessibility", press(ARMS, Source::Accessibility { client: Client::Unknown }, Some(0), false)),
        ("repeat", press(ARMS, Source::Hardware, Some(0), true)),
        ("off-option", press(ARMS, Source::Hardware, None, false)),
    ];
    for (kind, spoof) in spoofed {
        let mut card = presented_card();
        card.tick(ARMS - 1);
        let outcome = card.press_down(spoof);
        assert!(!matches!(outcome, Outcome::Answered { .. }), "{C3}: a {kind} press_down answers nothing, got {outcome:?}");
        assert_eq!(
            card.state(),
            State::Presented { seq: 1, t: SHOWN },
            "{C3}: a {kind} press_down stamped since + ARM_AFTER leaves the card presented while host time is since + ARM_AFTER - 1"
        );
        card.tick(ARMS);
        assert_eq!(card.state(), State::Armed { seq: 1 }, "{C3}: host time reaching since + ARM_AFTER arms the card after a {kind} press");
    }
}

fn moved_by_one_point(card: &mut Machine, t: u64) {
    card.present(t, Slot { rect: [101, 100, 480, 240], visible: VISIBLE });
}

fn covered(card: &mut Machine, t: u64) {
    assert!(card.rearm(Rearm::Occluded { seen: false }, VISIBLE, t), "{C4}: covering the card is news to it");
}

fn text_changed(card: &mut Machine, t: u64) {
    card.present(t, SLOT);
}

type Change = fn(&mut Machine, u64);

#[test]
fn c4_moving_the_slot_by_1_pt_covering_the_card_or_changing_its_text_while_armed_disarms_it_cancels_its_down_and_prompt_and_needs_a_fresh_500_ms() {
    let changes: [(&str, Change); 3] = [
        ("moving the slot by 1 pt", moved_by_one_point),
        ("covering the card", covered),
        ("changing its text", text_changed),
    ];
    for (change, apply) in changes {
        let mut card = armed_card(C4);
        let prompt = prompt_of(click(&mut card, synthetic(2_000, 1)), 1, C4);
        assert_eq!(card.press_down(hardware(2_100, 0)), Outcome::Ignored, "{C4}: a hardware down on an armed option is held");
        let at = 2_200;
        apply(&mut card, at);
        assert!(
            matches!(card.state(), State::Presented { t, .. } if t == at),
            "{C4}: {change} while armed returns the card to presented at once, got {:?}",
            card.state()
        );
        assert!(card.confirming().is_none(), "{C4}: {change} cancels the pending OS confirmation");
        let mut from = at;
        if change == "covering the card" {
            from = at + ARM_AFTER;
            card.tick(from);
            assert!(matches!(card.state(), State::Presented { .. }), "{C4}: a covered card never arms");
            assert!(card.rearm(Rearm::Occluded { seen: true }, VISIBLE, from), "{C4}: uncovering the card is news to it");
        }
        card.tick(from + ARM_AFTER - 1);
        assert!(
            matches!(card.state(), State::Presented { .. }),
            "{C4}: after {change}, the card does not re-arm 499 ms on, got {:?}",
            card.state()
        );
        card.tick(from + ARM_AFTER);
        assert!(matches!(card.state(), State::Armed { .. }), "{C4}: after {change}, the card re-arms a full 500 ms on");
        assert_eq!(card.confirmed(prompt, true), Outcome::Ignored, "{C4}: the prompt opened before {change} answers nothing");
        assert_eq!(
            card.press_up(hardware(from + ARM_AFTER, 0)),
            Outcome::Ignored,
            "{C4}: the down held before {change} answers nothing on release"
        );
        assert!(!matches!(card.state(), State::Answered { .. }), "{C4}: after {change}, nothing held before it answers the card");
    }
}
