use crate::maths::*;
use crate::state::*;
use crate::table::*;

const GOAL: i32 = 1;
const THROW_IN: i32 = 2;
const CORNER: i32 = 3;
const GOAL_KICK: i32 = 4;
const OFFSIDE: i32 = 5;
const FOUL: i32 = 6;
const PERIOD_ENDS: i32 = 7;
const CENTRE: V2 = [0.0, 0.0];

fn period_ends(s: State, k: i32) -> bool {
    let rules = s.rules();
    let running = s.get(PERIOD);
    if running >= rules.periods() {
        return false;
    }
    let (mut whole, mut p) = (0.0, 0);
    while p <= running {
        whole += rules.period(p);
        p += 1;
    }
    k as i64 == (s.rate() as f64 * whole + 0.5) as i64
}

#[inline(always)]
fn crossed(was: f64, now: f64, line: f64) -> (bool, f64) {
    if now <= line {
        (false, 0.0)
    } else if was > line {
        (true, 1.0)
    } else {
        (true, (line - was) / (now - was))
    }
}

#[inline(always)]
fn past_lines(s: State, units: Units, was: [f64; 3], now: [f64; 3], k: i32) -> i32 {
    let rules = s.rules();
    let (half, r) = (rules.half(), rules.radius());
    let over = if cfg!(team_tests_centre) { 0.0 } else { r };
    let end = if now[0] < 0.0 { -1.0 } else { 1.0 };
    let edge = if now[1] < 0.0 { -1.0 } else { 1.0 };
    let (goal_line, at_goal) = crossed(end * was[0], end * now[0], half[0] + over);
    let (touchline, at_touch) = crossed(edge * was[1], edge * now[1], half[1] + over);
    let last = s.get(LAST_TOUCH);
    let touched = if units.holds(last) {
        units.side(last)
    } else {
        0
    };
    let at = |was: f64, now: f64, t: f64| was + (now - was) * t;
    let out_first = |was: f64, line: f64, t: f64| if was > line { 0.0 } else { t };
    let goal_first = !touchline
        || out_first(end * was[0], half[0] + over, at_goal)
            <= out_first(edge * was[1], half[1] + over, at_touch);
    if goal_line && goal_first {
        let (y, z) = (at(was[1], now[1], at_goal), at(was[2], now[2], at_goal));
        let attacks = if end > 0.0 { 1 } else { 2 };
        let defends = 3 - attacks;
        if abs(y) + r < rules.goal_width() / 2.0 && z + r < rules.goal_height() {
            let score = SCORE + 4 * (attacks - 1) as u32;
            s.set(score, s.get(score) + 1);
            return s.call(k, GOAL, last, defends, CENTRE);
        }
        if touched == defends {
            let corner = [end * half[0], if y < 0.0 { -half[1] } else { half[1] }];
            return s.call(k, CORNER, last, attacks, corner);
        }
        let kick = [end * (half[0] - rules.goal_width()), 0.0];
        return s.call(k, GOAL_KICK, last, defends, kick);
    }
    if touchline {
        let to = if touched == 1 { 2 } else { 1 };
        return s.call(
            k,
            THROW_IN,
            last,
            to,
            [at(was[0], now[0], at_touch), edge * half[1]],
        );
    }
    s.quiet()
}

pub fn judge(s: State, units: Units, b: u32, k: i32) -> i32 {
    let ball = s.0 + BALL;
    let was = [lf(ball), lf(ball + 8), lf(ball + 16)];
    let now = [lf(b), lf(b + 8), lf(b + 16)];
    s2(ball, [now[0], now[1]]);
    sf(ball + 16, now[2]);
    if period_ends(s, k) {
        let next = s.get(PERIOD) + 1;
        s.set(PERIOD, next);
        let to = if next < s.rules().periods() {
            1 + next % 2
        } else {
            0
        };
        return s.call(k, PERIOD_ENDS, -1, to, CENTRE);
    }
    if s.get(DEAD) != 0 {
        return s.quiet();
    }
    let fouled = s.get(FOULED);
    if fouled >= 0 {
        return s.call(
            k,
            FOUL,
            s.get(FOULS),
            units.side(fouled),
            units.place(fouled),
        );
    }
    let caught = s.get(CAUGHT);
    if caught >= 0 {
        return s.call(
            k,
            OFFSIDE,
            caught,
            3 - units.side(caught),
            l2(s.place(caught)),
        );
    }
    past_lines(s, units, was, now, k)
}
