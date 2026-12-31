use super::{kept, let_go, moves, pressed, settle, told, Shifted};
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

struct Pieces {
    doc: Value,
    a: Live,
    b: Live,
    n: i64,
    sent: Vec<String>,
    refuse: bool,
}

impl Pieces {
    fn new() -> Self {
        let doc = piece();
        Self {
            a: Live::of(&doc),
            b: Live::of(&doc),
            doc,
            n: 0,
            sent: Vec::new(),
            refuse: false,
        }
    }

    fn send(&mut self, on: &&str, code: &str, phase: &str) -> bool {
        if self.refuse {
            return false;
        }
        self.n += 1;
        let live = if *on == "A" { &mut self.a } else { &mut self.b };
        live.key(&self.doc, code, phase == "down", self.n, self.n as u32);
        self.sent.push(format!("{on} {code} {phase}"));
        true
    }

    fn plain_j_on_a_completes_nothing(&mut self) -> bool {
        self.a.key(&self.doc, "KeyJ", true, 1000, 1000).is_empty()
    }
}

#[test]
fn a_shift_held_when_the_aim_moves_goes_up_on_the_piece_it_went_down_on() {
    let mut p = Pieces::new();
    let mut shifted = Shifted::default();
    shifted.to(&"A", LEFT, |on, code, phase| p.send(on, code, phase));
    shifted.left(|on, code, phase| p.send(on, code, phase));
    shifted.to(&"B", NONE, |on, code, phase| p.send(on, code, phase));
    shifted.settle(&"A", |on, code, phase| p.send(on, code, phase));
    let sent = ["A ShiftLeft down", "A ShiftLeft up"];
    assert_eq!(
        p.sent, sent,
        "left Shift goes down and up on A, and nothing reaches B"
    );
    assert!(
        p.plain_j_on_a_completes_nothing(),
        "a plain J back on A completes no chord"
    );
}

#[test]
fn an_up_refused_when_the_aim_moves_is_sent_to_its_piece_once_that_piece_is_aimed_again() {
    let mut p = Pieces::new();
    let mut shifted = Shifted::default();
    shifted.to(&"A", LEFT, |on, code, phase| p.send(on, code, phase));
    p.refuse = true;
    shifted.left(|on, code, phase| p.send(on, code, phase));
    p.refuse = false;
    shifted.settle(&"B", |on, code, phase| p.send(on, code, phase));
    assert_eq!(
        p.sent,
        ["A ShiftLeft down"],
        "the up owed to A is not sent while B is aimed"
    );
    shifted.settle(&"A", |on, code, phase| p.send(on, code, phase));
    shifted.settle(&"A", |on, code, phase| p.send(on, code, phase));
    let sent = ["A ShiftLeft down", "A ShiftLeft up"];
    assert_eq!(
        p.sent, sent,
        "the up owed to A goes to A, once, and not to B"
    );
    assert!(
        p.plain_j_on_a_completes_nothing(),
        "a plain J back on A completes no chord"
    );
}

#[test]
fn a_shift_down_refused_while_its_up_is_owed_leaves_the_up_owed() {
    let mut p = Pieces::new();
    let mut shifted = Shifted::default();
    shifted.to(&"A", LEFT, |on, code, phase| p.send(on, code, phase));
    p.refuse = true;
    shifted.left(|on, code, phase| p.send(on, code, phase));
    shifted.to(&"A", LEFT, |on, code, phase| p.send(on, code, phase));
    p.refuse = false;
    shifted.to(&"A", NONE, |on, code, phase| p.send(on, code, phase));
    let sent = ["A ShiftLeft down", "A ShiftLeft up"];
    assert_eq!(
        p.sent, sent,
        "a refused down keeps the owed up, which goes at the next send"
    );
    assert!(
        p.plain_j_on_a_completes_nothing(),
        "a plain J back on A completes no chord"
    );
}

#[test]
fn a_shift_told_to_b_while_another_is_held_on_a_lets_a_go_first() {
    let mut p = Pieces::new();
    let mut shifted = Shifted::default();
    shifted.to(&"A", LEFT, |on, code, phase| p.send(on, code, phase));
    shifted.to(&"B", BOTH, |on, code, phase| p.send(on, code, phase));
    let sent = [
        "A ShiftLeft down",
        "A ShiftLeft up",
        "B ShiftLeft down",
        "B ShiftRight down",
    ];
    assert_eq!(
        p.sent, sent,
        "left Shift goes up on A before both go down on B"
    );
    assert!(
        p.plain_j_on_a_completes_nothing(),
        "a plain J back on A completes no chord"
    );
}
