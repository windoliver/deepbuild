use crate::maths::*;

pub const HEAD: u32 = 144;
pub const SLOT: u32 = 80;
pub const MOST: i32 = 11;

#[derive(Clone, Copy)]
pub struct Rules(pub u32);

impl Rules {
    #[inline(always)]
    pub fn valid(self) -> bool {
        li(self.0) == i32::from_le_bytes(*b"TMR1") && li(self.0 + 4) == 1
    }
    #[inline(always)]
    pub fn per_side(self) -> i32 {
        li(self.0 + 8)
    }
    #[inline(always)]
    pub fn offside(self) -> bool {
        li(self.0 + 12) != 0
    }
    #[inline(always)]
    pub fn periods(self) -> i32 {
        li(self.0 + 16)
    }
    #[inline(always)]
    pub fn half(self) -> V2 {
        [lf(self.0 + 24) / 2.0, lf(self.0 + 32) / 2.0]
    }
    #[inline(always)]
    pub fn goal_width(self) -> f64 {
        lf(self.0 + 40)
    }
    #[inline(always)]
    pub fn goal_height(self) -> f64 {
        lf(self.0 + 48)
    }
    #[inline(always)]
    pub fn radius(self) -> f64 {
        lf(self.0 + 56)
    }
    #[inline(always)]
    pub fn top(self) -> f64 {
        lf(self.0 + 64)
    }
    #[inline(always)]
    pub fn turn(self) -> f64 {
        lf(self.0 + 72)
    }
    #[inline(always)]
    pub fn pass(self) -> f64 {
        lf(self.0 + 80)
    }
    #[inline(always)]
    pub fn reaction(self) -> f64 {
        lf(self.0 + 88)
    }
    #[inline(always)]
    pub fn control_radius(self) -> f64 {
        lf(self.0 + 96)
    }
    #[inline(always)]
    pub fn control_speed(self) -> f64 {
        lf(self.0 + 104)
    }
    #[inline(always)]
    pub fn period(self, p: i32) -> f64 {
        lf(self.0 + 112 + 8 * p as u32)
    }
    #[inline(always)]
    pub fn slot(self, i: i32) -> u32 {
        self.0 + HEAD + SLOT * i as u32
    }
    #[inline(always)]
    pub fn bytes(self) -> u32 {
        HEAD + SLOT * self.per_side() as u32
    }
    #[inline(always)]
    pub fn arrival(self, from: V2, facing: f64, to: V2) -> f64 {
        let d = sub(to, from);
        if d[0] == 0.0 && d[1] == 0.0 {
            return 0.0;
        }
        length(d) / self.top() + turned(facing, bearing(d[0], d[1])) / self.turn()
    }
}

#[derive(Clone, Copy)]
pub struct Units {
    pub at: u32,
    pub count: i32,
}

impl Units {
    #[inline(always)]
    fn row(self, i: i32) -> u32 {
        self.at + 40 * i as u32
    }
    #[inline(always)]
    pub fn holds(self, i: i32) -> bool {
        i >= 0 && i < self.count
    }
    #[inline(always)]
    pub fn place(self, i: i32) -> V2 {
        l2(self.row(i))
    }
    #[inline(always)]
    pub fn facing(self, i: i32) -> f64 {
        lf(self.row(i) + 16)
    }
    #[inline(always)]
    pub fn side(self, i: i32) -> i32 {
        li(self.row(i) + 24)
    }
    #[inline(always)]
    pub fn live(self, i: i32) -> bool {
        self.holds(i) && li(self.row(i) + 28) != 0
    }
    #[inline(always)]
    pub fn plays(self, i: i32, side: i32) -> bool {
        self.live(i) && self.side(i) == side
    }
}

#[inline(always)]
pub fn toward(side: i32) -> f64 {
    if side == 1 {
        1.0
    } else {
        -1.0
    }
}
