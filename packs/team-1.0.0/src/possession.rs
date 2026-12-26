use crate::maths::*;
use crate::state::*;
use crate::table::*;

const PASS: i32 = 1;
const SHOT: i32 = 2;
const TOUCH: i32 = 3;
const TACKLE: i32 = 4;
const RESTART: i32 = 5;
const THROW_IN: i32 = 2;
const GOAL_KICK: i32 = 4;
const SAME: f64 = 1.0e-9;

#[inline(never)]
fn flag(s: State, units: Units, ball: f64, passer: i32) {
    let side = units.side(passer);
    let forward = toward(side);
    let (mut last, mut second) = (f64::NEG_INFINITY, f64::NEG_INFINITY);
    let mut i = 0;
    while i < units.count {
        s2(s.place(i), units.place(i));
        if units.plays(i, 3 - side) {
            let x = forward * units.place(i)[0];
            if x > last {
                second = last;
                last = x;
            } else if x > second {
                second = x;
            }
        }
        i += 1;
    }
    let line = max(max(second, forward * ball), 0.0);
    let (mut flags, mut i) = (0u32, 0);
    while i < units.count {
        if i != passer && units.plays(i, side) && forward * units.place(i)[0] > line {
            flags |= 1 << i;
        }
        i += 1;
    }
    s.set(FLAGGED, flags as i32);
}

fn has(s: State, units: Units, ball: f64, unit: i32) {
    s.touch(unit, units.side(unit));
    if s.get(UNJUDGED) != 0 && unit != s.get(PASSER) {
        if units.side(unit) == units.side(s.get(PASSER)) {
            flag(s, units, ball, s.get(PASSER));
        }
        s.set(UNJUDGED, 0);
    }
    if s.get(FLAGGED) as u32 & (1 << unit) != 0 {
        if s.get(CAUGHT) < 0 {
            s.set(CAUGHT, unit);
        }
    } else {
        s.set(FLAGGED, 0);
    }
}

fn plays_on(s: State, units: Units, ball: f64, unit: i32, passes: bool, k: i32) {
    s.set(HOLDER, -1);
    s.touch(unit, units.side(unit));
    s.set(FLAGGED, 0);
    s.set(UNJUDGED, 0);
    if passes {
        s.set(PASS_STEP, k);
        s.set(PASSER, unit);
        if s.get(FREE_KICK) == 0 && s.rules().offside() {
            if cfg!(team_offside_at_reception) {
                s.set(UNJUDGED, 1);
            } else {
                flag(s, units, ball, unit);
            }
        }
    }
    s.set(FREE_KICK, 0);
}

#[inline(always)]
fn first_to(s: State, units: Units, ball: V2, let_go: u32, k: i32) -> i32 {
    let rules = s.rules();
    let reaches = |i: i32| {
        units.live(i)
            && let_go & (1 << i) == 0
            && length(sub(units.place(i), ball)) <= rules.control_radius()
    };
    let time = |i: i32| rules.arrival(units.place(i), units.facing(i), ball);
    let (mut count, mut first, mut least) = (0, -1, 0.0);
    let mut i = 0;
    while i < units.count {
        if reaches(i) {
            count += 1;
            let t = time(i);
            if first < 0 || t < least {
                first = i;
                least = t;
            }
        }
        i += 1;
    }
    if count < 2 {
        return first;
    }
    let number = s.get(CONTESTS);
    s.set(CONTESTS, number + 1);
    let mut level = 0;
    let mut i = 0;
    while i < units.count {
        level += (reaches(i) && time(i) <= least + SAME) as u64;
        i += 1;
    }
    let number = if cfg!(team_draws_by_step) { k } else { number };
    let mut drawn = hash(s.seed(), number as u64) % if level > 1 { level } else { 1 };
    let mut i = 0;
    while i < units.count {
        if reaches(i) && time(i) <= least + SAME {
            if drawn == 0 {
                return i;
            }
            drawn -= 1;
        }
        i += 1;
    }
    first
}

pub fn settle(s: State, units: Units, b: u32, e: u32, k: i32) -> i32 {
    s.begin(k);
    let ball = l2(b);
    let (mut let_go, mut n) = (0u32, 0);
    while n < 2 {
        let at = e + 16 * n;
        let (kind, unit, other) = (li(at), li(at + 4), li(at + 8));
        n += 1;
        if !units.live(unit) {
            continue;
        }
        if s.get(DEAD) != 0 {
            if kind == RESTART && units.side(unit) == s.get(TO) {
                s.set(DEAD, 0);
                s.set(HOLDER, unit);
                s.set(
                    FREE_KICK,
                    (s.get(CODE) >= THROW_IN && s.get(CODE) <= GOAL_KICK) as i32,
                );
                s.touch(unit, units.side(unit));
            }
            continue;
        }
        let held = s.get(HOLDER);
        if (kind == PASS || kind == SHOT) && held == unit {
            plays_on(s, units, ball[0], unit, kind == PASS, k);
            let_go |= 1 << unit;
        } else if kind == TOUCH {
            s.set(HOLDER, -1);
            has(s, units, ball[0], unit);
            let_go |= 1 << unit;
        } else if kind == TACKLE && held >= 0 && held == other {
            s.set(HOLDER, unit);
            has(s, units, ball[0], unit);
        } else if kind == TACKLE && units.holds(other) && s.get(FOULED) < 0 {
            s.set(FOULS, unit);
            s.set(FOULED, other);
        }
    }
    let speed = [length([lf(b + 24), lf(b + 32)]), lf(b + 40)];
    if s.get(DEAD) == 0 && s.get(HOLDER) < 0 && length(speed) < s.rules().control_speed() {
        let first = first_to(s, units, ball, let_go, k);
        if first >= 0 {
            s.set(HOLDER, first);
            has(s, units, ball[0], first);
        }
    }
    s.get(HOLDER)
}
