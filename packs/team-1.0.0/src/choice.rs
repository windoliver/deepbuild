use crate::maths::*;
use crate::table::*;

const SHORTEST: f64 = 0.001;
const SHOT: i32 = -2;
const NONE: i32 = -1;
const OPEN_AT: u32 = 16;
const SCORES_AT: u32 = 104;

#[inline(always)]
fn off_path(from: V2, d: V2, at: V2) -> f64 {
    let whole = dot(d, d);
    let share = if whole > 0.0 {
        clamp(dot(sub(at, from), d) / whole, 0.0, 1.0)
    } else {
        0.0
    };
    length(sub(at, along(from, d, share)))
}

#[inline(never)]
fn beats(rules: Rules, units: Units, i: i32, x: f64, y: f64, dx: f64, dy: f64) -> bool {
    let (from, d) = ([x, y], [dx, dy]);
    let (at, facing) = (units.place(i), units.facing(i));
    let nearest = off_path(from, d, at);
    if cfg!(team_tests_distance) {
        return nearest <= rules.control_radius();
    }
    let whole = length(d);
    let (top, turn, pass, reaction) = (rules.top(), rules.turn(), rules.pass(), rules.reaction());
    if nearest / top + reaction > whole / pass {
        return false;
    }
    let mut s = 0.0;
    loop {
        let p = along(from, d, if whole > 0.0 { s / whole } else { 0.0 });
        let spare = rules.arrival(at, facing, p) + reaction - s / pass;
        if spare <= 0.0 {
            return true;
        }
        if s >= whole {
            return false;
        }
        let near = max(length(sub(p, at)), SHORTEST);
        let falls = 1.0 / top + 1.0 / pass + 60.0 / (near * turn);
        s = min(whole, s + max(SHORTEST, min(spare / falls, near / 2.0)));
    }
}

#[inline(always)]
fn open(rules: Rules, units: Units, side: i32, from: V2, to: V2) -> bool {
    let d = sub(to, from);
    let mut i = 0;
    while i < units.count {
        if units.plays(i, 3 - side) && beats(rules, units, i, from[0], from[1], d[0], d[1]) {
            return false;
        }
        i += 1;
    }
    true
}

pub fn choose(rules: Rules, units: Units, unit: i32, out: u32) -> i32 {
    let mut a = 0;
    while a < 280 {
        sl(out + a, 0);
        a += 8;
    }
    let mut i = 0;
    while i < 2 * MOST {
        si(out + OPEN_AT + 4 * i as u32, NONE);
        i += 1;
    }
    si(out, NONE);
    if !units.live(unit) {
        return NONE;
    }
    let (from, side) = (units.place(unit), units.side(unit));
    let goal = [toward(side) * rules.half()[0], 0.0];
    let (mut best, mut most) = (NONE, 0.0);
    let mut i = 0;
    while i < units.count {
        if i != unit && units.plays(i, side) {
            let to = units.place(i);
            let is_open = open(rules, units, side, from, to);
            si(out + OPEN_AT + 4 * i as u32, is_open as i32);
            if is_open {
                let score =
                    -(length(sub(to, from)) / rules.pass() + length(sub(goal, to)) / rules.top());
                sf(out + SCORES_AT + 8 * i as u32, score);
                if best == NONE || score > most {
                    best = i;
                    most = score;
                }
            }
        }
        i += 1;
    }
    let shot = -length(sub(goal, from)) / rules.pass();
    if open(rules, units, side, from, goal) {
        si(out + 4, 1);
        sf(out + 8, shot);
        if best == NONE || shot >= most {
            best = SHOT;
        }
    }
    si(out, best);
    best
}
