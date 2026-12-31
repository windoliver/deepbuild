use super::{kept, let_go, moves, pressed, settle, told};
use deep_canvas_input::actions::Live;
use deep_shell::ui::Shifts;
use serde_json::{json, Value};

const NONE: Shifts = Shifts {
    left: false,
    right: false,
};
const LEFT: Shifts = Shifts {
    left: true,
    right: false,
};
const RIGHT: Shifts = Shifts {
    left: false,
    right: true,
};
const BOTH: Shifts = Shifts {
    left: true,
    right: true,
};

fn piece() -> Value {
    json!({
        "items": {"rules": {"kind": "logic@1", "params": {"step_rate": 60, "reads": ["moves"]}}},
        "controls": {"moves": {"kind": "actions", "actions": {"dash": {"keys": ["ShiftLeft+KeyJ"]}}}},
    })
}

fn dashes(held: &[(Shifts, Shifts)]) -> bool {
    let doc = piece();
    let mut live = Live::of(&doc);
    let codes = held.iter().flat_map(|(was, now)| moves(*was, *now));
    for (n, (code, phase)) in codes.enumerate() {
        live.key(&doc, code, phase == "down", n as i64, n as u32);
    }
    !live.key(&doc, "KeyJ", true, 100, 100).is_empty()
}

#[test]
fn left_shift_with_j_completes_the_left_shift_chord_and_right_shift_does_not() {
    assert!(
        dashes(&[(NONE, LEFT)]),
        "left Shift then J completes ShiftLeft+KeyJ"
    );
    assert!(
        !dashes(&[(NONE, RIGHT)]),
        "right Shift then J leaves ShiftLeft+KeyJ undone"
    );
}

#[test]
fn letting_go_one_of_two_shifts_leaves_the_other_held_and_each_moves_once() {
    let down = [("ShiftLeft", "down"), ("ShiftRight", "down")];
    assert_eq!(moves(NONE, BOTH), down, "both Shifts go down, each once");
    let up = [("ShiftRight", "up")];
    assert_eq!(
        moves(BOTH, LEFT),
        up,
        "letting go of right Shift moves it alone"
    );
    assert_eq!(moves(LEFT, LEFT), [], "a Shift still held moves nothing");
    assert!(
        dashes(&[(NONE, BOTH), (BOTH, LEFT)]),
        "left Shift kept completes the chord"
    );
    assert!(
        !dashes(&[(NONE, BOTH), (BOTH, RIGHT)]),
        "left Shift let go leaves it undone"
    );
}

#[test]
fn a_shift_held_when_focus_is_lost_is_let_go() {
    let up = [("ShiftLeft", "up"), ("ShiftRight", "up")];
    assert_eq!(
        moves(BOTH, kept(BOTH, false)),
        up,
        "a Shift held when focus is lost goes up"
    );
    assert_eq!(
        kept(LEFT, true),
        LEFT,
        "a Shift held while focused stays held"
    );
    assert!(
        !dashes(&[(NONE, LEFT), (LEFT, kept(LEFT, false))]),
        "no chord after focus is lost"
    );
}

#[test]
fn only_a_move_the_piece_was_told_of_changes_what_it_holds() {
    let sent = |was: Shifts, now: Shifts| {
        let moved = moves(was, now).into_iter();
        moved.fold(was, |held, (code, phase)| told(held, code, phase))
    };
    assert_eq!(sent(NONE, BOTH), BOTH, "both Shifts told down are held");
    assert_eq!(sent(BOTH, RIGHT), RIGHT, "left Shift told up is let go");
    assert_eq!(
        told(LEFT, "ShiftRight", "down"),
        BOTH,
        "right Shift told down joins left"
    );
}

#[test]
fn a_shift_whose_up_was_refused_on_focus_loss_goes_up_before_the_next_key() {
    let doc = piece();
    let mut live = Live::of(&doc);
    let mut n = 0;
    let mut press = |live: &mut Live, code: &str, phase: &str| {
        n += 1;
        live.key(&doc, code, phase == "down", n, n as u32);
        true
    };
    for (code, phase) in moves(NONE, LEFT) {
        press(&mut live, code, phase);
    }
    let owed = let_go(LEFT, |_, _| false);
    assert_eq!(owed, LEFT, "a Shift whose up was refused is owed");
    let owed = settle(owed, |code, phase| press(&mut live, code, phase));
    assert_eq!(owed, NONE, "the owed up is sent once a send goes through");
    let j = live.key(&doc, "KeyJ", true, 100, 100);
    assert!(
        j.is_empty(),
        "a plain J after focus is back completes no chord"
    );
}

#[test]
fn a_shift_pressed_again_while_its_up_is_owed_is_owed_no_longer() {
    assert_eq!(
        pressed(LEFT, LEFT),
        NONE,
        "left Shift down again owes no left up"
    );
    assert_eq!(
        pressed(BOTH, RIGHT),
        LEFT,
        "right Shift down again still owes the left up"
    );
    assert_eq!(
        pressed(LEFT, NONE),
        LEFT,
        "no Shift down still owes the left up"
    );
}
