use crate::maths::*;
use crate::table::*;

const RATE: u32 = 4;
const SEED: u32 = 8;
const STEP: u32 = 16;
pub const HOLDER: u32 = 20;
pub const LAST_TOUCH: u32 = 24;
pub const CONTESTS: u32 = 28;
pub const DEAD: u32 = 32;
const CALL: u32 = 36;
const CALLED: u32 = 40;
pub const CODE: u32 = 44;
const BY: u32 = 48;
pub const PASS_STEP: u32 = 52;
pub const PASSER: u32 = 56;
pub const FLAGGED: u32 = 60;
pub const TO: u32 = 64;
pub const PERIOD: u32 = 68;
pub const SCORE: u32 = 72;
const PHASE: u32 = 80;
const GIVEN_AT: u32 = 88;
pub const BALL: u32 = 104;
pub const FREE_KICK: u32 = 128;
pub const CAUGHT: u32 = 132;
pub const FOULS: u32 = 136;
pub const FOULED: u32 = 140;
pub const UNJUDGED: u32 = 144;
const PLACES: u32 = 152;
const RULES: u32 = 512;
const WORK: u32 = 2_048;

#[derive(Clone, Copy)]
pub struct State(pub u32);

impl State {
    #[inline(always)]
    pub fn get(self, at: u32) -> i32 {
        li(self.0 + at)
    }
    #[inline(always)]
    pub fn set(self, at: u32, v: i32) {
        si(self.0 + at, v)
    }
    #[inline(always)]
    pub fn rules(self) -> Rules {
        Rules(self.0 + RULES)
    }
    #[inline(always)]
    pub fn work(self) -> u32 {
        self.0 + WORK
    }
    #[inline(always)]
    pub fn rate(self) -> i32 {
        self.get(RATE)
    }
    #[inline(always)]
    pub fn seed(self) -> u64 {
        ll(self.0 + SEED)
    }
    #[inline(always)]
    pub fn place(self, unit: i32) -> u32 {
        self.0 + PLACES + 16 * unit as u32
    }

    pub fn start(self, rules: Rules, rate: i32) {
        let seed = self.seed();
        let mut a = 0;
        while a < WORK {
            sl(self.0 + a, 0);
            a += 8;
        }
        self.set(0, i32::from_le_bytes(*b"TMS1"));
        self.set(RATE, rate);
        sl(self.0 + SEED, seed);
        let mut a = 0;
        while a < rules.bytes() {
            sl(self.0 + RULES + a, ll(rules.0 + a));
            a += 8;
        }
        for at in [
            STEP, HOLDER, LAST_TOUCH, CALLED, BY, PASS_STEP, PASSER, CAUGHT, FOULS, FOULED,
        ] {
            self.set(at, -1);
        }
        for at in [DEAD, TO, PHASE, PHASE + 4] {
            self.set(at, 1);
        }
    }

    pub fn begin(self, k: i32) {
        self.set(STEP, k);
        self.set(CAUGHT, -1);
        self.set(FOULS, -1);
        self.set(FOULED, -1);
    }

    pub fn touch(self, unit: i32, side: i32) {
        self.set(LAST_TOUCH, unit);
        self.set(PHASE, (side != 1) as i32);
        self.set(PHASE + 4, (side != 2) as i32);
    }

    pub fn quiet(self) -> i32 {
        self.set(CALL, 0);
        0
    }

    #[inline(always)]
    pub fn call(self, k: i32, code: i32, by: i32, to: i32, at: V2) -> i32 {
        self.set(CALL, code);
        self.set(CALLED, k);
        self.set(CODE, code);
        self.set(BY, by);
        self.set(TO, to);
        s2(self.0 + GIVEN_AT, at);
        self.set(DEAD, 1);
        self.set(HOLDER, -1);
        self.set(FLAGGED, 0);
        self.set(UNJUDGED, 0);
        code
    }
}
