#![no_std]
#![allow(clippy::missing_safety_doc)]

#[inline(always)]
fn l32(a: u32) -> u32 {
    unsafe { (a as usize as *const u32).read_unaligned() }
}
#[inline(always)]
fn l8(a: u32) -> u32 {
    unsafe { u32::from(*(a as usize as *const u8)) }
}
#[inline(always)]
fn s32(a: u32, v: u32) {
    unsafe { (a as usize as *mut u32).write_unaligned(v) }
}

#[inline(always)]
fn side(j: u32) -> i32 {
    let j = j % 8;
    i32::from((1..=3).contains(&j)) - i32::from(j >= 5)
}
#[inline(always)]
fn around(j: u32) -> (i32, i32) {
    (side(j), side(j + 6))
}
#[inline(always)]
fn pointy(k: u32, s: i32) -> (i32, i32) {
    let (r, half) = (k % 3, k % 6 >= 3);
    let sign = if half { -1 } else { 1 };
    if r == 0 {
        (sign, 0)
    } else {
        (s - i32::from((r == 2) != half), -sign)
    }
}
const HEX: u32 = 3;
const CORNERS_AND_SIDES: u32 = 2;
const NONE: u32 = u32::MAX;

struct Grid {
    terrain: u32,
    tile: u32,
    flip: u32,
    cols: u32,
    rows: u32,
    rule: u32,
    flat: bool,
    odd: bool,
    terrains: u32,
    rank: u32,
    index: u32,
    entries: u32,
    all: u32,
    list: u32,
    #[cfg_attr(counter_variants, allow(dead_code))]
    words: u32,
    masks: u32,
    #[cfg_attr(not(counter_variants), allow(dead_code))]
    state: u32,
}

#[inline(always)]
fn grid(t: u32) -> Grid {
    let table = l32(t);
    let h = |i: u32| l32(table + 4 * i);
    let flags = h(3);
    Grid {
        terrain: l32(t + 4),
        tile: l32(t + 8),
        flip: l32(t + 12),
        cols: h(0),
        rows: h(1),
        rule: h(2),
        flat: flags & 1 != 0,
        odd: flags & 2 != 0,
        terrains: h(4),
        rank: table + h(5),
        index: table + h(6),
        entries: table + h(7),
        all: table + h(8),
        list: table + h(9),
        words: table + h(10),
        masks: table + h(12),
        state: t + 16,
    }
}

impl Grid {
    #[inline(always)]
    fn cells(&self) -> u32 {
        self.cols.wrapping_mul(self.rows)
    }

    #[inline(always)]
    fn at(&self, x: i32, y: i32) -> Option<u32> {
        (x >= 0 && y >= 0 && (x as u32) < self.cols && (y as u32) < self.rows).then(|| y as u32 * self.cols + x as u32)
    }

    #[inline(always)]
    fn xy(&self, i: u32) -> (i32, i32) {
        (i.checked_rem(self.cols).unwrap_or(0) as i32, i.checked_div(self.cols).unwrap_or(0) as i32)
    }

    #[inline(always)]
    fn terrain_of(&self, i: u32) -> u32 {
        l32(self.terrain + 4 * i)
    }

    #[inline(always)]
    fn rank_of(&self, v: u32) -> u32 {
        if v < self.terrains {
            l32(self.rank + 4 * v)
        } else {
            NONE
        }
    }

    #[inline(always)]
    fn count(&self) -> u32 {
        match self.rule {
            CORNERS_AND_SIDES => 8,
            HEX => 6,
            _ => 4,
        }
    }

    #[inline(always)]
    fn step(&self, j: u32, x: i32, y: i32) -> (i32, i32) {
        match self.rule {
            0 => around(2 * j),
            1 => around(2 * j + 1),
            CORNERS_AND_SIDES => around(j),
            _ => {
                let line = if self.flat { x } else { y };
                let s = i32::from((line.rem_euclid(2) == 1) == self.odd);
                if self.flat {
                    let (a, b) = pointy(10 - j % 6, s);
                    (b, a)
                } else {
                    pointy(j, s)
                }
            }
        }
    }

    #[inline(always)]
    fn key_at(&self, m: u32) -> u64 {
        let e = self.entries + 12 * m;
        u64::from(l32(e)) | (u64::from(l32(e + 4)) << 32)
    }

    #[inline(always)]
    fn pick(&self, _i: u32, n: u32) -> u32 {
        #[cfg(counter_variants)]
        {
            if n > 1 {
                let c = l32(self.state);
                s32(self.state, c.wrapping_add(1));
                return c.checked_rem(n).unwrap_or(0);
            }
            0
        }
        #[cfg(not(counter_variants))]
        {
            let w = self.words + 8 * _i;
            let word = u64::from(l32(w)) | (u64::from(l32(w + 4)) << 32);
            word.checked_rem(u64::from(n)).unwrap_or(0) as u32
        }
    }

    #[inline(always)]
    fn tile_of(&self, i: u32) -> i32 {
        let own = self.terrain_of(i);
        if own >= self.terrains {
            return -1;
        }
        let (x, y) = self.xy(i);
        let mut key = 0u64;
        let mut exact = true;
        let (mut other, mut mixed, mut raw) = (NONE, false, 0u32);
        for j in 0..self.count() {
            let (dx, dy) = self.step(j, x, y);
            let label = match self.at(x + dx, y + dy) {
                None => own,
                #[cfg(ignores_diagonals)]
                Some(_) if self.rule == CORNERS_AND_SIDES && j % 2 == 1 => own,
                Some(c) if self.rule == HEX => {
                    let (v, a, b) = (self.terrain_of(c), self.rank_of(self.terrain_of(c)), self.rank_of(own));
                    if a != NONE && b != NONE && a < b {
                        v
                    } else {
                        own
                    }
                }
                Some(c) => self.terrain_of(c),
            };
            exact &= label < self.terrains;
            key |= u64::from(label & 0xff) << (8 * j);
            if label != own {
                if other == NONE {
                    other = label;
                }
                mixed |= label != other;
                raw |= u32::from(label == other) << j;
            }
        }
        if exact && self.rule != HEX && other != NONE && !mixed {
            let m = l8(self.masks + raw);
            key = 0;
            for j in 0..self.count() {
                key |= u64::from(if m >> j & 1 == 1 { other } else { own }) << (8 * j);
            }
        }
        let (lo, hi) = (l32(self.index + 8 * own), l32(self.index + 8 * own + 4));
        let (mut a, mut b) = (lo, hi);
        while exact && a < b {
            let m = a + (b - a) / 2;
            if self.key_at(m) < key {
                a = m + 1;
            } else {
                b = m;
            }
        }
        let mut end = a;
        while exact && end < hi && self.key_at(end) == key {
            end += 1;
        }
        if exact && end > a {
            let p = self.pick(i, end - a);
            return l32(self.entries + 12 * (a + p) + 8) as i32;
        }
        if self.rule == HEX {
            return -1;
        }
        let (lo, hi) = (l32(self.all + 8 * own), l32(self.all + 8 * own + 4));
        if hi <= lo {
            return -1;
        }
        let p = self.pick(i, hi - lo);
        l32(self.list + 4 * (lo + p)) as i32
    }

    #[inline(always)]
    fn write(&self, i: u32) {
        s32(self.tile + 4 * i, self.tile_of(i) as u32);
        s32(self.flip + 4 * i, 0);
    }
}

#[no_mangle]
pub unsafe extern "C" fn fill(t: u32) {
    let g = grid(t);
    for i in 0..g.cells() {
        g.write(i);
    }
}

#[no_mangle]
pub unsafe extern "C" fn retile(t: u32, cells: u32, n: u32) {
    let g = grid(t);
    for k in 0..n {
        let c = l32(cells + 4 * k);
        if c >= g.cells() {
            continue;
        }
        g.write(c);
        #[cfg(not(edited_cell_only))]
        {
            let (x, y) = g.xy(c);
            let m = if g.rule == HEX { 6 } else { 8 };
            for j in 0..m {
                let (dx, dy) = if g.rule == HEX { g.step(j, x, y) } else { around(j) };
                if let Some(b) = g.at(x + dx, y + dy) {
                    g.write(b);
                }
            }
        }
    }
}
