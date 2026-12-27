#![allow(clippy::missing_safety_doc)]

#[inline(always)]
fn li(a: u32) -> i32 {
    unsafe { (a as usize as *const i32).read_unaligned() }
}
#[inline(always)]
fn si(a: u32, v: i32) {
    unsafe { (a as usize as *mut i32).write_unaligned(v) }
}
#[inline(always)]
fn lu(a: u32) -> u32 {
    li(a) as u32
}
#[inline(always)]
fn ll(a: u32) -> u64 {
    unsafe { (a as usize as *const u64).read_unaligned() }
}
#[inline(always)]
fn lf(a: u32) -> f64 {
    unsafe { (a as usize as *const f64).read_unaligned() }
}
#[inline(always)]
fn s8(a: u32, v: u8) {
    unsafe { *(a as usize as *mut u8) = v }
}
#[cfg(story_reads_at_start)]
fn l8(a: u32) -> u8 {
    unsafe { *(a as usize as *const u8) }
}
#[inline(always)]
fn fill(a: u32, byte: u8, n: u32) {
    unsafe { core::ptr::write_bytes(a as usize as *mut u8, byte, n as usize) }
}

const NONE: i32 = -1;
const REFUSED: i32 = -1;
const DONE_OK: i32 = 0;

const RATE: u32 = 4;
const SEED: u32 = 8;
const NOW: u32 = 16;
const NODE: u32 = 20;
const SPEAKER: u32 = 24;
const LINE: u32 = 28;
const LISTED: u32 = 32;
const CHOICES: u32 = 36;
const ENDED: u32 = 68;
const DROPPED: u32 = 72;
const POSTED: u32 = 76;
const SAYING: u32 = 80;
const SAID: u32 = 336;
const VALUES: u32 = 592;
const OBJECTIVES: u32 = 1616;
const JOURNAL: u32 = 2640;
const ENTERED: u32 = 3664;
const ENDINGS_ENTERED: u32 = 7760;
const GRAPH: u32 = 7776;
const OPENED_COUNT: u32 = 7780;
const TALK_WAITS: u32 = 7784;
const WAITING_COUNT: u32 = 7788;
const LISTED_INDEX: u32 = 7792;
const STARTS_AT: u32 = 7824;
const NODES_AT: u32 = 7828;
const BARKS_AT: u32 = 7832;
const OBJECTIVES_AT: u32 = 7836;
const OPENED: u32 = 7840;
const ROWS: u32 = 8864;
const WAITING: u32 = 17_056;
#[cfg(story_reads_at_start)]
const HELD_AT_START: u32 = 17_824;
const STATE_BYTES: u32 = 21_920;

const MAX_SPEAKERS: u32 = 64;
const MAX_VALUES: u32 = 256;
const MAX_OBJECTIVES: u32 = 256;
const MAX_CHOICES: u32 = 8;
const MAX_WAITING: u32 = 64;

const NEVER: i32 = 0;
const OPEN: i32 = 1;
const DONE: i32 = 2;

const SPEAKER_BYTES: u32 = 8;
const VALUE_BYTES: u32 = 16;
const NODE_BYTES: u32 = 984;
const CHOICE_BYTES: u32 = 112;
const BARK_BYTES: u32 = 96;
const OBJECTIVE_BYTES: u32 = 32;
const SMALL_BYTES: u32 = 12;
const WAITING_BYTES: u32 = 12;

#[derive(Clone, Copy)]
struct Story(u32);

fn mixed(seed: u64, number: i32) -> u64 {
    let mut x = seed ^ (number as u32 as u64 + 1).wrapping_mul(0x9e37_79b9_7f4a_7c15);
    x = (x ^ (x >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    x ^ (x >> 31)
}

impl Story {
    fn at(self, field: u32) -> i32 {
        li(self.0 + field)
    }
    fn address(self, field: u32) -> u32 {
        lu(self.0 + field)
    }
    fn graph(self) -> u32 {
        self.address(GRAPH)
    }
    fn put(self, field: u32, v: i32) {
        si(self.0 + field, v)
    }
    fn node(self, n: i32) -> u32 {
        self.address(NODES_AT) + NODE_BYTES * n as u32
    }
    fn bark(self, row: i32) -> u32 {
        self.address(BARKS_AT) + BARK_BYTES * row as u32
    }
    fn row(self, row: i32) -> u32 {
        self.0 + ROWS + 8 * row as u32
    }
    fn waiting(self, i: u32) -> u32 {
        self.0 + WAITING + WAITING_BYTES * i
    }

    fn after(self, start: i32, seconds: f64) -> i32 {
        let x = seconds * self.at(RATE) as f64;
        let whole = x.floor();
        let n = if x - whole >= 0.5 { whole + 1.0 } else { whole };
        start.saturating_add(n as i32)
    }

    fn free(self, speaker: i32) -> bool {
        cfg!(story_cuts_line) || self.at(SAID + 4 * speaker as u32) <= self.at(NOW)
    }

    fn say(self, n: i32) {
        let node = self.node(n);
        let speaker = li(node) as u32;
        self.put(SAYING + 4 * speaker, li(node + 4));
        self.put(SAID + 4 * speaker, self.after(self.at(NOW), lf(node + 16)));
    }

    fn say_bark(self, row: i32, n: i32) {
        self.say(n);
        s8(self.0 + ENTERED + n as u32, 1);
        si(
            self.row(row),
            self.after(self.at(NOW), lf(self.bark(row) + 16)),
        );
        si(self.row(row) + 4, n);
    }

    fn holds(self, choice: u32) -> bool {
        (0..lu(choice + 8)).all(|i| {
            let when = choice + 16 + SMALL_BYTES * i;
            let v = self.at(VALUES + 4 * lu(when));
            let to = li(when + 8);
            match lu(when + 4) {
                0 => v == to,
                1 => v != to,
                2 => v < to,
                3 => v <= to,
                4 => v > to,
                _ => v >= to,
            }
        })
    }

    #[cfg(story_reads_at_start)]
    fn read_all(self) {
        for n in 0..lu(self.graph() + 20) {
            let node = self.node(n as i32);
            let held = (0..lu(node + 28))
                .filter(|c| self.holds(node + 88 + CHOICE_BYTES * c))
                .fold(0u8, |held, c| held | 1 << c);
            s8(self.0 + HELD_AT_START + n, held);
        }
    }

    #[cfg(story_reads_at_start)]
    fn lists(self, n: i32, c: u32) -> bool {
        l8(self.0 + HELD_AT_START + n as u32) >> c & 1 != 0
    }

    #[cfg(not(story_reads_at_start))]
    fn lists(self, n: i32, c: u32) -> bool {
        self.holds(self.node(n) + 88 + CHOICE_BYTES * c)
    }

    fn hold(self, value: u32, v: i64) {
        let row = self.graph() + 64 + SPEAKER_BYTES * lu(self.graph() + 8) + VALUE_BYTES * value;
        let v = v.min(li(row + 4) as i64).max(li(row) as i64);
        self.put(VALUES + 4 * value, v as i32);
    }

    fn open(self, objective: u32) {
        if self.at(OBJECTIVES + 4 * objective) == NEVER {
            self.opened(objective);
            self.put(OBJECTIVES + 4 * objective, OPEN);
        }
    }

    fn opened(self, objective: u32) {
        let n = lu(self.0 + OPENED_COUNT);
        self.put(OPENED + 4 * n, objective as i32);
        self.put(OPENED_COUNT, n as i32 + 1);
    }

    fn move_objective(self, objective: u32, to: i32) {
        let was = self.at(OBJECTIVES + 4 * objective);
        if to == OPEN {
            return self.open(objective);
        }
        if to == DONE && was == DONE {
            return;
        }
        if was == NEVER {
            self.opened(objective);
        }
        self.put(OBJECTIVES + 4 * objective, to);
        if to == DONE {
            let row = self.address(OBJECTIVES_AT) + OBJECTIVE_BYTES * objective;
            for i in 0..lu(row + 12) {
                self.open(lu(row + 16 + 4 * i));
            }
        }
    }

    fn write_journal(self) {
        let mut n = 0;
        for state in [OPEN, DONE] {
            for i in 0..lu(self.0 + OPENED_COUNT) {
                let objective = self.at(OPENED + 4 * i);
                if self.at(OBJECTIVES + 4 * objective as u32) == state {
                    self.put(JOURNAL + 4 * n, objective);
                    n += 1;
                }
            }
        }
        fill(self.0 + JOURNAL + 4 * n, 0xff, 4 * (MAX_OBJECTIVES - n));
    }

    fn apply(self, effects: u32, count: u32) {
        for i in 0..count {
            let effect = effects + SMALL_BYTES * i;
            let (index, by) = (lu(effect + 4), li(effect + 8));
            match lu(effect) {
                0 => self.hold(index, by as i64),
                1 => self.hold(index, self.at(VALUES + 4 * index) as i64 + by as i64),
                _ => self.move_objective(index, by),
            }
        }
        self.write_journal();
    }

    fn list_none(self) {
        self.put(LISTED, 0);
        fill(self.0 + CHOICES, 0xff, 4 * MAX_CHOICES);
    }

    fn close(self) {
        self.put(NODE, NONE);
        self.put(SPEAKER, NONE);
        self.put(LINE, NONE);
        self.put(TALK_WAITS, 0);
        self.list_none();
    }

    fn enter(self, n: i32) {
        let node = self.node(n);
        let speaker = li(node);
        self.put(NODE, n);
        self.put(SPEAKER, speaker);
        self.put(LINE, li(node + 4));
        s8(self.0 + ENTERED + n as u32, 1);
        self.apply(node + 40, lu(node + 32));
        self.list_none();
        let mut listed = 0;
        for c in 0..lu(node + 28) {
            if self.lists(n, c) {
                self.put(CHOICES + 4 * listed, li(node + 88 + CHOICE_BYTES * c));
                self.put(LISTED_INDEX + 4 * listed, c as i32);
                listed += 1;
            }
        }
        self.put(LISTED, listed as i32);
        let free = self.free(speaker);
        self.put(TALK_WAITS, !free as i32);
        if free {
            self.say(n);
        }
        let ending = li(node + 24);
        if ending != NONE {
            self.put(ENDED, ending);
            s8(self.0 + ENDINGS_ENTERED + ending as u32, 1);
        }
    }

    fn go(self, to: i32) {
        if to == NONE {
            self.close();
        } else {
            self.enter(to);
        }
    }

    fn talks(self) -> bool {
        self.at(ENDED) == NONE && self.at(NODE) != NONE
    }

    fn waits_for(self, speaker: i32) -> bool {
        (self.at(TALK_WAITS) != 0 && self.at(SPEAKER) == speaker)
            || (0..lu(self.0 + WAITING_COUNT))
                .any(|i| li(self.bark(li(self.waiting(i))) + 4) == speaker)
    }

    fn unqueue(self, i: u32) {
        let last = lu(self.0 + WAITING_COUNT) - 1;
        for j in i..last {
            for field in [0, 4, 8] {
                si(self.waiting(j) + field, li(self.waiting(j + 1) + field));
            }
        }
        fill(self.waiting(last), 0, WAITING_BYTES);
        self.put(WAITING_COUNT, last as i32);
    }

    fn drops(self) {
        self.put(DROPPED, self.at(DROPPED).saturating_add(1));
    }

    fn picked_row(self, kind: i32, speaker: i32) -> i32 {
        let mut best = (NONE, NONE);
        for row in 0..li(self.graph() + 24) {
            let bark = self.bark(row);
            if li(bark) == kind
                && li(bark + 4) == speaker
                && li(bark + 12) > 0
                && li(self.row(row)) <= self.at(NOW)
                && li(bark + 8) > best.0
            {
                best = (li(bark + 8), row);
            }
        }
        best.1
    }

    fn picked_line(self, row: i32, number: i32) -> i32 {
        let bark = self.bark(row);
        let lines = lu(bark + 12);
        let line = |i: u32| li(bark + 32 + 4 * i);
        let last = if cfg!(story_keeps_no_last) {
            NONE
        } else {
            li(self.row(row) + 4)
        };
        let others = (0..lines).filter(|i| line(*i) != last).count() as u64;
        let (skip, count) = if others == 0 {
            (NONE, lines as u64)
        } else {
            (last, others)
        };
        let drawn = if cfg!(story_picks_by_step) {
            self.at(NOW)
        } else {
            number
        };
        let mut left = mixed(ll(self.0 + SEED), drawn) % count.max(1);
        for i in 0..lines {
            if line(i) == skip {
                continue;
            }
            if left == 0 {
                return line(i);
            }
            left -= 1;
        }
        NONE
    }
}

#[no_mangle]
pub extern "C" fn story_init(s: u32, g: u32, rate: i32) -> i32 {
    if li(g) != i32::from_le_bytes(*b"STG1") || li(g + 4) != 1 || rate < 1 {
        return REFUSED;
    }
    fill(s + NOW, 0, STATE_BYTES - NOW);
    si(s, i32::from_le_bytes(*b"STS1"));
    si(s + RATE, rate);
    si(s + GRAPH, g as i32);
    let values = g + 64 + SPEAKER_BYTES * lu(g + 8);
    let starts = values + VALUE_BYTES * lu(g + 12);
    let nodes = starts + 8 * lu(g + 16).div_ceil(2);
    let barks = nodes + NODE_BYTES * lu(g + 20);
    let t = Story(s);
    t.put(STARTS_AT, starts as i32);
    t.put(NODES_AT, nodes as i32);
    t.put(BARKS_AT, barks as i32);
    t.put(OBJECTIVES_AT, (barks + BARK_BYTES * lu(g + 24)) as i32);
    t.close();
    t.put(ENDED, NONE);
    fill(s + SAYING, 0xff, 8 * MAX_SPEAKERS);
    fill(s + JOURNAL, 0xff, 4 * MAX_OBJECTIVES);
    for v in 0..lu(g + 12).min(MAX_VALUES) {
        t.put(VALUES + 4 * v, li(values + VALUE_BYTES * v + 8));
    }
    for row in 0..li(g + 24) {
        si(t.row(row) + 4, NONE);
    }
    DONE_OK
}

#[no_mangle]
pub extern "C" fn talk(s: u32, node: i32) -> i32 {
    let t = Story(s);
    let starts = (0..lu(t.graph() + 16)).any(|i| li(t.address(STARTS_AT) + 4 * i) == node);
    if t.at(ENDED) != NONE || t.at(NODE) != NONE || !starts {
        return REFUSED;
    }
    #[cfg(story_reads_at_start)]
    t.read_all();
    t.enter(node);
    DONE_OK
}

#[no_mangle]
pub extern "C" fn choose(s: u32, i: i32) -> i32 {
    let t = Story(s);
    if !t.talks() || i < 0 || i >= t.at(LISTED) {
        return REFUSED;
    }
    let c = lu(s + LISTED_INDEX + 4 * i as u32);
    let choice = t.node(t.at(NODE)) + 88 + CHOICE_BYTES * c;
    t.apply(choice + 64, lu(choice + 12));
    t.go(li(choice + 4));
    DONE_OK
}

#[no_mangle]
pub extern "C" fn advance(s: u32) -> i32 {
    let t = Story(s);
    if !t.talks() || t.at(LISTED) > 0 {
        return REFUSED;
    }
    t.go(li(t.node(t.at(NODE)) + 12));
    DONE_OK
}

#[no_mangle]
pub extern "C" fn situation(s: u32, kind: i32, speaker: i32) -> i32 {
    let t = Story(s);
    if t.at(ENDED) != NONE {
        return REFUSED;
    }
    let number = t.at(POSTED);
    t.put(POSTED, number.wrapping_add(1));
    let row = t.picked_row(kind, speaker);
    if row == NONE {
        return NONE;
    }
    let line = t.picked_line(row, number);
    let count = lu(s + WAITING_COUNT);
    if t.free(speaker) && !t.waits_for(speaker) {
        t.say_bark(row, line);
    } else if count == MAX_WAITING {
        t.drops();
    } else {
        let w = t.waiting(count);
        si(w, row);
        si(w + 4, line);
        si(w + 8, t.after(t.at(NOW), lf(t.bark(row) + 24)));
        t.put(WAITING_COUNT, count as i32 + 1);
        si(t.row(row), i32::MAX);
    }
    row
}

#[no_mangle]
pub extern "C" fn set(s: u32, value: i32, v: i32) -> i32 {
    let t = Story(s);
    if value < 0 || value >= li(t.graph() + 12) {
        return REFUSED;
    }
    t.hold(value as u32, v as i64);
    DONE_OK
}

#[no_mangle]
pub extern "C" fn step(s: u32, k: i32) -> i32 {
    let t = Story(s);
    if k < t.at(NOW) {
        return REFUSED;
    }
    t.put(NOW, k);
    for speaker in 0..lu(t.graph() + 8) {
        if t.at(SAID + 4 * speaker) <= k {
            t.put(SAYING + 4 * speaker, NONE);
        }
    }
    for speaker in (0..li(t.graph() + 8)).filter(|p| t.free(*p)) {
        if t.at(TALK_WAITS) != 0 && t.at(SPEAKER) == speaker {
            t.put(TALK_WAITS, 0);
            t.say(t.at(NODE));
            continue;
        }
        let mut best = (NONE, 0);
        for i in 0..lu(s + WAITING_COUNT) {
            let bark = t.bark(li(t.waiting(i)));
            if li(bark + 4) == speaker && li(bark + 8) > best.0 {
                best = (li(bark + 8), i);
            }
        }
        if best.0 != NONE {
            let w = t.waiting(best.1);
            t.say_bark(li(w), li(w + 4));
            t.unqueue(best.1);
        }
    }
    let mut i = 0;
    while i < lu(s + WAITING_COUNT) {
        let w = t.waiting(i);
        if k >= li(w + 8) {
            si(t.row(li(w)), 0);
            t.unqueue(i);
            t.drops();
        } else {
            i += 1;
        }
    }
    DONE_OK
}
