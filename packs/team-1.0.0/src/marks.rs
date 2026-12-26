use crate::maths::*;
use crate::table::*;

const FAR: f64 = 1.0e300;
const OF_ROW: u32 = 0;
const OF_COLUMN: u32 = 96;
const LEAST: u32 = 192;
const ROW_OF: u32 = 288;
const BEFORE: u32 = 336;
const USED: u32 = 384;
const ROWS: u32 = 432;
const COLUMNS: u32 = 480;
const BYTES: u32 = 528;

#[inline(always)]
fn word(at: u32, i: i32) -> u32 {
    at + 4 * i as u32
}
#[inline(always)]
fn real(at: u32, i: i32) -> u32 {
    at + 8 * i as u32
}
#[inline(always)]
fn add(at: u32, v: f64) {
    sf(at, lf(at) + v);
}

#[inline(never)]
fn live(units: Units, side: i32, list: u32) -> i32 {
    let (mut n, mut i) = (0, 0);
    while i < units.count {
        if units.plays(i, side) {
            n += 1;
            si(word(list, n), i);
        }
        i += 1;
    }
    n
}

#[inline(always)]
fn between(units: Units, w: u32, row: i32, column: i32) -> f64 {
    let (a, b) = (li(word(w + ROWS, row)), li(word(w + COLUMNS, column)));
    length(sub(units.place(a), units.place(b)))
}

#[inline(never)]
fn least_total(units: Units, w: u32, rows: i32, columns: i32) {
    let mut row = 1;
    while row <= rows {
        let mut j = 0;
        while j <= columns {
            sf(real(w + LEAST, j), FAR);
            si(word(w + USED, j), 0);
            j += 1;
        }
        let mut column = 0;
        si(w + ROW_OF, row);
        loop {
            si(word(w + USED, column), 1);
            let from = li(word(w + ROW_OF, column));
            let (mut step, mut next) = (FAR, 0);
            let mut j = 1;
            while j <= columns {
                if li(word(w + USED, j)) == 0 {
                    let over = between(units, w, from, j)
                        - lf(real(w + OF_ROW, from))
                        - lf(real(w + OF_COLUMN, j));
                    if over < lf(real(w + LEAST, j)) {
                        sf(real(w + LEAST, j), over);
                        si(word(w + BEFORE, j), column);
                    }
                    if lf(real(w + LEAST, j)) < step {
                        step = lf(real(w + LEAST, j));
                        next = j;
                    }
                }
                j += 1;
            }
            if next == 0 {
                return;
            }
            let mut j = 0;
            while j <= columns {
                if li(word(w + USED, j)) != 0 {
                    add(real(w + OF_ROW, li(word(w + ROW_OF, j))), step);
                    add(real(w + OF_COLUMN, j), -step);
                } else {
                    add(real(w + LEAST, j), -step);
                }
                j += 1;
            }
            column = next;
            if li(word(w + ROW_OF, column)) == 0 {
                break;
            }
        }
        while column != 0 {
            let back = li(word(w + BEFORE, column));
            si(word(w + ROW_OF, column), li(word(w + ROW_OF, back)));
            column = back;
        }
        row += 1;
    }
}

#[inline(never)]
fn greedy(units: Units, w: u32, rows: i32, columns: i32) {
    let mut row = 1;
    while row <= rows {
        let (mut nearest, mut taken) = (FAR, 0);
        let mut j = 1;
        while j <= columns {
            let d = between(units, w, row, j);
            if li(word(w + ROW_OF, j)) == 0 && d < nearest {
                nearest = d;
                taken = j;
            }
            j += 1;
        }
        if taken != 0 {
            si(word(w + ROW_OF, taken), row);
        }
        row += 1;
    }
}

#[inline(always)]
fn presser(rules: Rules, units: Units, side: i32, ball: V2) -> i32 {
    let (mut first, mut least) = (-1, 0.0);
    let mut i = 0;
    while i < units.count {
        if units.plays(i, side) {
            let t = rules.arrival(units.place(i), units.facing(i), ball);
            if first < 0 || t < least {
                first = i;
                least = t;
            }
        }
        i += 1;
    }
    first
}

#[inline(always)]
pub fn mark(rules: Rules, units: Units, side: i32, ball: V2, w: u32, out: u32) -> i32 {
    let mut i = 0;
    while i < 2 * MOST {
        si(word(out + 16, i), -1);
        i += 1;
    }
    let ours = live(units, side, w + ROWS);
    let theirs = live(units, 3 - side, w + COLUMNS);
    let (rows, columns) = if cfg!(team_marks_greedy) {
        greedy(units, w, ours, theirs);
        (ours, theirs)
    } else if ours <= theirs {
        least_total(units, w, ours, theirs);
        (ours, theirs)
    } else {
        live(units, 3 - side, w + ROWS);
        live(units, side, w + COLUMNS);
        least_total(units, w, theirs, ours);
        (theirs, ours)
    };
    let (mut total, mut pairs) = (0.0, 0);
    let mut j = 1;
    while j <= columns {
        let row = li(word(w + ROW_OF, j));
        if row > 0 && row <= rows {
            let (a, b) = (li(word(w + ROWS, row)), li(word(w + COLUMNS, j)));
            si(word(out + 16, a), b);
            si(word(out + 16, b), a);
            total += between(units, w, row, j);
            pairs += 1;
        }
        j += 1;
    }
    let mut a = 0;
    while a < BYTES {
        sl(w + a, 0);
        a += 8;
    }
    let presses = presser(rules, units, side, ball);
    sf(out, total);
    si(out + 8, presses);
    si(out + 12, pairs);
    presses
}
