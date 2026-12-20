//! life.lib@1's reference library, life.ref (#6005), and its planted libraries, each a cfg:
//! `life_drifts_by_steps`, `life_drops_weights`, `life_no_clamp` and `life_hash_order`. No
//! clock: game time comes from the step and the rate alone, every value lives in the caller's
//! memory from `s`, and slots are held through behave.claim, which this library needs.
//! The layouts (life.table@1, the units block and life.state@1) are in the pack's LAYOUT.md.
//! Built by scripts/life-pack.mjs.
#![allow(clippy::missing_safety_doc, clippy::too_many_arguments)]

#[link(wasm_import_module = "lib:behave.claim")]
extern "C" {
    fn claim_init(s: u32, slots: u32, agents: u32) -> i32;
    fn claim_step(s: u32, asks: u32, nasks: u32, alive: u32, out: u32) -> i32;
}

#[inline(always)]
fn l8(a: u32) -> u32 {
    unsafe { *(a as usize as *const u8) as u32 }
}
#[inline(always)]
fn s8(a: u32, v: u32) {
    unsafe { *(a as usize as *mut u8) = v as u8 }
}
#[inline(always)]
fn l32(a: u32) -> u32 {
    unsafe { (a as usize as *const u32).read_unaligned() }
}
#[inline(always)]
fn s32(a: u32, v: u32) {
    unsafe { (a as usize as *mut u32).write_unaligned(v) }
}
#[inline(always)]
fn li(a: u32) -> i32 {
    l32(a) as i32
}
#[inline(always)]
fn si(a: u32, v: i32) {
    s32(a, v as u32)
}
#[inline(always)]
fn lf32(a: u32) -> f32 {
    unsafe { (a as usize as *const f32).read_unaligned() }
}
#[inline(always)]
fn lf(a: u32) -> f64 {
    unsafe { (a as usize as *const f64).read_unaligned() }
}
#[inline(always)]
fn sf(a: u32, v: f64) {
    unsafe { (a as usize as *mut f64).write_unaligned(v) }
}
#[inline(always)]
fn zero(a: u32, n: u32) {
    unsafe { core::ptr::write_bytes(a as usize as *mut u8, 0, n as usize) }
}
#[inline(always)]
fn clamp(v: f64, lo: f64, hi: f64) -> f64 {
    if v < lo {
        lo
    } else if v > hi {
        hi
    } else {
        v
    }
}

const MAGIC_TABLE: u32 = 0x5446_494c; // "LIFT"
const MAGIC_STATE: u32 = 0x5346_494c; // "LIFS"
const MAGIC_GRAPH: u32 = 0x4756_414e; // "NAVG"
const ALL: u32 = 0xffff_ffff;
const NONE: i32 = -1;
const RELEASE: i32 = -2;

const T_HEAD: u32 = 64;
const T_NEED: u32 = 24;
const T_TEMPER: u32 = 144;
const T_OFFER: u32 = 80;
const T_BLOCK: u32 = 280;

const U_HEAD: u32 = 8;
const U_RECORD: u32 = 144;

const S_HEAD: u32 = 64;
const S_UNIT: u32 = 256;
const MAX_UNITS: u32 = 256;
const MAX_NEEDS: u32 = 16;
const STATE_CAP: u32 = 8 << 20;

// A unit's fields in life.state@1.
const F_TEMPER: u32 = 0;
const F_HOME: u32 = 4;
const F_CHOICE: u32 = 8;
const F_STAMP: u32 = 12;
const F_MOOD: u32 = 16;
const F_TOOK: u32 = 24;
const F_NEEDS: u32 = 32;
// The library's 96 bytes of each unit.
const F_K0: u32 = 160;
const F_READY: u32 = 164;

/// The most nodes one least-cost search settles, and the most a step spends on new searches.
const POPS_A_CALL: u32 = 6_000;
const POPS_A_STEP: u32 = 12_000;

#[derive(Clone, Copy)]
struct Graph {
    cell: f64,
    n: u32,
    m: u32,
    nodes: u32,
    links: u32,
    node_size: u32,
    link_size: u32,
    v2: bool,
}

fn decimal(x: f32) -> f64 {
    let mut scale = 1.0;
    let mut k = 0;
    while k < 9 {
        let m = (x as f64 * scale + 0.5).floor();
        if (m / scale) as f32 == x {
            return m / scale;
        }
        scale *= 10.0;
        k += 1;
    }
    x as f64
}

fn graph(at: u32) -> Option<Graph> {
    if l32(at) != MAGIC_GRAPH || l32(at + 8) != 0 {
        return None;
    }
    let v2 = l32(at + 4) >= 2;
    let tags = if v2 { 4 + 32 * l32(at + 72) } else { 0 };
    let n = l32(at + 64);
    let node_size = if v2 { 16 } else { 12 };
    let nodes = at + 72 + tags;
    Some(Graph {
        cell: decimal(lf32(at + 28)),
        n,
        m: l32(at + 68),
        nodes,
        links: nodes + n * node_size,
        node_size,
        link_size: if v2 { 24 } else { 16 },
        v2,
    })
}

fn centre(g: &Graph, i: u32) -> [f64; 3] {
    let at = g.nodes + g.node_size * i;
    [(li(at + 4) as f64 + 0.5) * g.cell, lf32(at) as f64, (li(at + 8) as f64 + 0.5) * g.cell]
}

/// Where every part of the state sits, from the counts.
#[derive(Clone, Copy)]
struct St {
    s: u32,
    t: u32,
    g: Graph,
    u: u32,
    n: u32,
    o: u32,
    temps: u32,
    blocks: u32,
    slots: u32,
    rate: f64,
    length: f64,
    start: f64,
    decay: f64,
    reach: f64,
    aff: u32,
    holders: u32,
    claim: u32,
    alive: u32,
    asks: u32,
    out: u32,
    wants: u32,
    taken: u32,
    base: u32,
    aff_base: u32,
    aff_k0: u32,
    slot0: u32,
    order: u32,
    places: u32,
    near_n: u32,
    near: u32,
    limited: u32,
    costs: u32,
    first: u32,
    dist: u32,
    done: u32,
    heap: u32,
    end: u32,
}

#[inline(always)]
fn align8(x: u32) -> u32 {
    (x + 7) & !7
}

fn layout(s: u32, t: u32, g: Graph, u: u32, rate: u32) -> St {
    let n = l32(t + 40);
    let temps = l32(t + 44);
    let o = l32(t + 48);
    let blocks = l32(t + 52);
    let offers = t + T_HEAD + T_NEED * n + T_TEMPER * temps;
    let mut slots = 0;
    let mut i = 0;
    while i < o {
        slots += l32(offers + T_OFFER * i + 4);
        i += 1;
    }
    let aff = s + S_HEAD + S_UNIT * u;
    let holders = aff + 8 * u * u;
    let claim = align8(holders + 4 * slots);
    let alive = align8(claim + 16 + 4 * slots + 8 * u);
    let asks = alive + 4 * u;
    let out = asks + 8 * u;
    let wants = out + 4 * u;
    let taken = align8(wants + 4 * u);
    let base = align8(taken + 4 * slots);
    let aff_base = base + 8 * MAX_NEEDS * u;
    let aff_k0 = aff_base + 8 * u * u;
    let slot0 = aff_k0 + 4 * u * u;
    let order = slot0 + 4 * o;
    let places = order + 4 * u;
    let near_n = places + 4 * u;
    let near = near_n + 4 * o;
    let limited = near + 4 * o * u;
    let costs = align8(limited + 132 * MAX_NEEDS);
    let first = costs + 8 * u * o;
    let dist = align8(first + 4 * (g.n + 1));
    let done = dist + 8 * g.n;
    let heap = align8(done + g.n);
    let end = heap + 16 * (g.m + g.n + 8);
    St {
        s,
        t,
        g,
        u,
        n,
        o,
        temps,
        blocks,
        slots,
        rate: rate as f64,
        length: lf(t + 8),
        start: lf(t + 16),
        decay: lf(t + 24),
        reach: lf(t + 32),
        aff,
        holders,
        claim,
        alive,
        asks,
        out,
        wants,
        taken,
        base,
        aff_base,
        aff_k0,
        slot0,
        order,
        places,
        near_n,
        near,
        limited,
        costs,
        first,
        dist,
        done,
        heap,
        end,
    }
}

fn state(s: u32) -> St {
    let t = l32(s + 32);
    let g = graph(l32(s + 36)).unwrap_or(Graph { cell: 1.0, n: 0, m: 0, nodes: 0, links: 0, node_size: 12, link_size: 16, v2: false });
    layout(s, t, g, l32(s + 8), l32(s + 20))
}

impl St {
    fn unit(&self, u: u32) -> u32 {
        self.s + S_HEAD + S_UNIT * u
    }
    fn need_row(&self, n: u32) -> u32 {
        self.t + T_HEAD + T_NEED * n
    }
    fn temper(&self, m: u32) -> u32 {
        self.t + T_HEAD + T_NEED * self.n + T_TEMPER * m
    }
    fn offer(&self, o: u32) -> u32 {
        self.t + T_HEAD + T_NEED * self.n + T_TEMPER * self.temps + T_OFFER * o
    }
    fn block(&self, b: u32) -> u32 {
        self.t + T_HEAD + T_NEED * self.n + T_TEMPER * self.temps + T_OFFER * self.o + T_BLOCK * b
    }
    /// Game hours from step 0 to step k: k ÷ rate × 24 ÷ day.length, left to right.
    fn hours(&self, k: i32) -> f64 {
        k as f64 / self.rate * 24.0 / self.length
    }
    /// The hours a need drifts by.
    fn need_hours(&self, k: i32) -> f64 {
        if cfg!(life_drifts_by_steps) {
            k as f64 / 60.0 * 24.0 / self.length
        } else {
            self.hours(k)
        }
    }
    fn hour(&self, k: i32) -> f64 {
        let x = self.start + self.hours(k);
        x - (x / 24.0).floor() * 24.0
    }
    fn weight(&self, m: u32, n: u32) -> f64 {
        if cfg!(life_drops_weights) {
            1.0
        } else {
            lf(self.temper(m) + 8 * n)
        }
    }
    fn offer_of_slot(&self, slot: u32) -> i32 {
        let mut o = 0;
        while o < self.o {
            let first = l32(self.slot0 + 4 * o);
            if slot >= first && slot < first + l32(self.offer(o) + 4) {
                return o as i32;
            }
            o += 1;
        }
        NONE
    }
    /// The rate the need moves by, a game hour, while the unit holds `held`.
    fn course(&self, held: i32, n: u32) -> f64 {
        let mut gain = 0.0;
        if held >= 0 {
            let at = self.offer(held as u32);
            let mut j = 0;
            while j < l32(at + 8) {
                if l32(at + 16 + 16 * j) == n {
                    gain += lf(at + 24 + 16 * j);
                }
                j += 1;
            }
        }
        gain - lf(self.need_row(n))
    }
    fn pair(&self, a: u32, b: u32) -> u32 {
        a * self.u + b
    }
    fn affinity_at(&self, a: u32, b: u32, k: i32) -> f64 {
        let p = self.pair(a, b);
        let base = lf(self.aff_base + 8 * p);
        if base == 0.0 {
            return 0.0;
        }
        let since = self.hours(k) - self.hours(li(self.aff_k0 + 4 * p));
        let mag = (if base < 0.0 { -base } else { base }) - self.decay * since;
        if mag <= 0.0 {
            0.0
        } else if base < 0.0 {
            -mag
        } else {
            mag
        }
    }
}

// The closed function list's noise in one dimension (deep-canvas expr::noise): the fixed hash,
// a slope a lattice point, the quintic fade.
fn hash32(mut x: u32) -> u32 {
    x ^= x >> 16;
    x = x.wrapping_mul(0x7feb_352d);
    x ^= x >> 15;
    x = x.wrapping_mul(0x846c_a68b);
    x ^= x >> 16;
    x
}
fn mix(h: u32, v: u32) -> u32 {
    hash32(h ^ v.wrapping_add(0x9e37_79b9).wrapping_add(h << 6).wrapping_add(h >> 2))
}
fn slope(seed: u32, cell: i64) -> f64 {
    let h = mix(hash32(seed ^ 0x51ed_270b), cell as u32);
    2.0 * ((h >> 8) as f64 / (1u32 << 24) as f64) - 1.0
}
fn noise(x: f64, seed: u32) -> f64 {
    let c = x.floor();
    let f = x - c;
    let cell = c as i64;
    let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    let mut acc = 0.0;
    acc += (1.0 - w) * (slope(seed, cell) * f);
    acc += w * (slope(seed, cell + 1) * (f - 1.0));
    acc
}

fn push(heap: u32, size: u32, key: f64, node: u32) {
    let mut k = size;
    while k > 0 {
        let p = (k - 1) / 2;
        if lf(heap + 16 * p) <= key {
            break;
        }
        sf(heap + 16 * k, lf(heap + 16 * p));
        s32(heap + 16 * k + 8, l32(heap + 16 * p + 8));
        k = p;
    }
    sf(heap + 16 * k, key);
    s32(heap + 16 * k + 8, node);
}

fn pop(heap: u32, size: u32) -> (f64, u32) {
    let top = (lf(heap), l32(heap + 8));
    let last = heap + 16 * (size - 1);
    let (key, node) = (lf(last), l32(last + 8));
    let n = size - 1;
    let mut k = 0;
    loop {
        let mut c = 2 * k + 1;
        if c >= n {
            break;
        }
        if c + 1 < n && lf(heap + 16 * (c + 1)) < lf(heap + 16 * c) {
            c += 1;
        }
        if lf(heap + 16 * c) >= key {
            break;
        }
        sf(heap + 16 * k, lf(heap + 16 * c));
        s32(heap + 16 * k + 8, l32(heap + 16 * c + 8));
        k = c;
    }
    if n > 0 {
        sf(heap + 16 * k, key);
        s32(heap + 16 * k + 8, node);
    }
    top
}

/// The unit's least path cost to each offer from its home, by a search over the graph's walk
/// links that settles at most POPS_A_CALL nodes; an offer it doesn't settle is unreachable.
/// Returns the nodes settled.
fn search(st: &St, u: u32) -> u32 {
    let g = &st.g;
    let row = st.costs + 8 * st.o * u;
    let home = l32(st.unit(u) + F_HOME);
    let mut v = 0;
    while v < u {
        if l32(st.unit(v) + F_READY) != 0 && l32(st.unit(v) + F_HOME) == home {
            let from = st.costs + 8 * st.o * v;
            let mut o = 0;
            while o < st.o {
                sf(row + 8 * o, lf(from + 8 * o));
                o += 1;
            }
            return 0;
        }
        v += 1;
    }
    let mut i = 0;
    while i < g.n {
        sf(st.dist + 8 * i, f64::INFINITY);
        i += 1;
    }
    zero(st.done, g.n);
    sf(st.dist + 8 * home, 0.0);
    push(st.heap, 0, 0.0, home);
    let mut size = 1;
    let mut pops = 0;
    while size > 0 && pops < POPS_A_CALL {
        let (here, a) = pop(st.heap, size);
        size -= 1;
        if l8(st.done + a) != 0 {
            continue;
        }
        s8(st.done + a, 1);
        pops += 1;
        let mut l = l32(st.first + 4 * a);
        let end = l32(st.first + 4 * (a + 1));
        while l < end {
            let r = g.links + g.link_size * l;
            let kind = if g.v2 { l8(r + 16) } else { 0 };
            let b = l32(r + 4);
            if kind == 0 && b < g.n && l8(st.done + b) == 0 {
                let c = here + lf32(r + 8) as f64;
                if c < lf(st.dist + 8 * b) && size < g.m + g.n + 8 {
                    sf(st.dist + 8 * b, c);
                    push(st.heap, size, c, b);
                    size += 1;
                }
            }
            l += 1;
        }
    }
    let mut o = 0;
    while o < st.o {
        let node = l32(st.offer(o));
        let c = if node < g.n && l8(st.done + node) != 0 { lf(st.dist + 8 * node) } else { f64::INFINITY };
        sf(row + 8 * o, c);
        o += 1;
    }
    pops
}

fn table_ok(t: u32) -> bool {
    if l32(t) != MAGIC_TABLE || l32(t + 4) != 1 {
        return false;
    }
    let (n, temps, o, blocks) = (l32(t + 40), l32(t + 44), l32(t + 48), l32(t + 52));
    let length = lf(t + 8);
    let period_ok = |m: u32| lf(t + T_HEAD + T_NEED * n + T_TEMPER * m + 136) > 0.0;
    if !(1..=MAX_NEEDS).contains(&n) || !(1..=16).contains(&temps) || !(1..=1024).contains(&o) || blocks > 32 || length.partial_cmp(&0.0) != Some(core::cmp::Ordering::Greater) {
        return false;
    }
    let mut m = 0;
    while m < temps {
        if !period_ok(m) {
            return false;
        }
        m += 1;
    }
    let offers = t + T_HEAD + T_NEED * n + T_TEMPER * temps;
    let mut i = 0;
    while i < o {
        let at = offers + T_OFFER * i;
        let (slots, count) = (l32(at + 4), l32(at + 8));
        if !(1..=255).contains(&slots) || !(1..=4).contains(&count) {
            return false;
        }
        let mut j = 0;
        while j < count {
            if l32(at + 16 + 16 * j) >= n {
                return false;
            }
            j += 1;
        }
        i += 1;
    }
    let blocks_at = offers + T_OFFER * o;
    let mut b = 0;
    while b < blocks {
        let at = blocks_at + T_BLOCK * b;
        let (temper, count) = (l32(at), l32(at + 4));
        if (temper != ALL && temper >= temps) || count > 64 {
            return false;
        }
        let mut j = 0;
        while j < count {
            if l32(at + 24 + 4 * j) >= o {
                return false;
            }
            j += 1;
        }
        b += 1;
    }
    true
}

#[no_mangle]
pub unsafe extern "C" fn life_init(s: u32, t: u32, g: u32, units: u32, rate: u32) -> i32 {
    if !table_ok(t) || rate == 0 {
        return -1;
    }
    let Some(gr) = graph(g) else { return -1 };
    let u = l32(units);
    if u == 0 || u > MAX_UNITS {
        return -3;
    }
    let st = layout(s, t, gr, u, rate);
    if st.end - s > STATE_CAP {
        return -1;
    }
    let mut i = 0;
    while i < u {
        let at = units + U_HEAD + U_RECORD * i;
        if l32(at) >= st.temps || l32(at + 4) >= gr.n {
            return -2;
        }
        let mut n = 0;
        while n < st.n {
            let v = lf(at + 16 + 8 * n);
            if !(0.0..=100.0).contains(&v) {
                return -4;
            }
            n += 1;
        }
        i += 1;
    }
    zero(s, st.end - s);
    s32(s, MAGIC_STATE);
    s32(s + 4, 1);
    s32(s + 8, u);
    s32(s + 12, st.n);
    s32(s + 16, st.o);
    s32(s + 20, rate);
    si(s + 24, -1);
    s32(s + 32, t);
    s32(s + 36, g);
    i = 0;
    while i < u {
        let at = units + U_HEAD + U_RECORD * i;
        let me = st.unit(i);
        s32(me + F_TEMPER, l32(at));
        s32(me + F_HOME, l32(at + 4));
        si(me + F_CHOICE, NONE);
        si(me + F_TOOK, NONE);
        let mut n = 0;
        while n < st.n {
            let v = lf(at + 16 + 8 * n);
            sf(me + F_NEEDS + 8 * n, v);
            sf(st.base + 8 * (MAX_NEEDS * i + n), v);
            n += 1;
        }
        si(st.alive + 4 * i, 1);
        s32(st.order + 4 * i, i);
        i += 1;
    }
    if cfg!(life_hash_order) {
        // A hash map's order: units sorted by the fixed hash of their ID.
        let mut a = 1;
        while a < u {
            let x = l32(st.order + 4 * a);
            let mut b = a;
            while b > 0 && hash32(l32(st.order + 4 * (b - 1))) > hash32(x) {
                s32(st.order + 4 * b, l32(st.order + 4 * (b - 1)));
                b -= 1;
            }
            s32(st.order + 4 * b, x);
            a += 1;
        }
    }
    let mut slot = 0;
    let mut o = 0;
    while o < st.o {
        s32(st.slot0 + 4 * o, slot);
        slot += l32(st.offer(o) + 4);
        o += 1;
    }
    i = 0;
    while i < st.slots {
        si(st.holders + 4 * i, NONE);
        i += 1;
    }
    let mut l = 0;
    let mut a = 0;
    while l < gr.m {
        let x = l32(gr.links + gr.link_size * l);
        while a <= x && a < gr.n {
            s32(st.first + 4 * a, l);
            a += 1;
        }
        l += 1;
    }
    while a <= gr.n {
        s32(st.first + 4 * a, gr.m);
        a += 1;
    }
    if claim_init(st.claim, st.slots, u) != 0 {
        return -1;
    }
    0
}

/// Whether block b holds at hour h: from ≤ h < to, or across midnight when from > to.
fn holds(from: f64, to: f64, h: f64) -> bool {
    if from <= to {
        from <= h && h < to
    } else {
        h >= from || h < to
    }
}

fn allowed(st: &St, m: u32, o: u32) -> bool {
    let at = st.limited + 132 * m;
    l32(at) == 0 || l32(at + 4 + 4 * (o >> 5)) & (1 << (o & 31)) != 0
}

fn free(st: &St, u: u32, o: u32) -> bool {
    let first = l32(st.slot0 + 4 * o);
    let mut j = 0;
    while j < l32(st.offer(o) + 4) {
        let h = li(st.taken + 4 * (first + j));
        if h == NONE || h == u as i32 {
            return true;
        }
        j += 1;
    }
    false
}

/// The offer's score for unit u, needs read from the state, `low` whether any need is at or under
/// its low (then only those count, and an offer serving none of them scores 0).
fn score(st: &St, u: u32, o: u32, low: bool, mood: f64) -> f64 {
    let me = st.unit(u);
    let m = l32(me + F_TEMPER);
    let at = st.offer(o);
    let cost = lf(st.costs + 8 * (st.o * u + o));
    let mut sum = 0.0;
    let mut counted = false;
    let mut j = 0;
    while j < l32(at + 8) {
        let n = l32(at + 16 + 16 * j);
        let v = lf(me + F_NEEDS + 8 * n);
        if !low || v <= lf(st.need_row(n) + 8) {
            counted = true;
            let urgency = st.weight(m, n) * (100.0 - v) / 100.0 * (1.0 + mood);
            sum += urgency * lf(at + 24 + 16 * j) / (1.0 + cost / 10.0);
        }
        j += 1;
    }
    if !counted {
        return 0.0;
    }
    let mut i = 0;
    while i < l32(st.near_n + 4 * o) {
        let v = l32(st.near + 4 * (st.u * o + i));
        if v != u {
            sum += lf(st.aff + 8 * st.pair(u, v)) / 200.0;
        }
        i += 1;
    }
    sum
}

fn candidate(st: &St, u: u32, o: u32) -> bool {
    let m = l32(st.unit(u) + F_TEMPER);
    lf(st.costs + 8 * (st.o * u + o)) < f64::INFINITY && allowed(st, m, o) && free(st, u, o)
}

/// What unit u holds after its visit at step k: the offer it keeps or turns to, −1 for none.
fn decide(st: &St, u: u32) -> i32 {
    let me = st.unit(u);
    let held = li(me + F_CHOICE);
    let mood = lf(me + F_MOOD);
    let mut low = false;
    let mut n = 0;
    while n < st.n {
        if lf(me + F_NEEDS + 8 * n) <= lf(st.need_row(n) + 8) {
            low = true;
        }
        n += 1;
    }
    if l32(me + F_READY) == 0 {
        return if held >= 0 && candidate(st, u, held as u32) { held } else { NONE };
    }
    let mut best = NONE;
    let mut top = 0.0;
    let mut o = 0;
    while o < st.o {
        if candidate(st, u, o) {
            let sc = score(st, u, o, low, mood);
            if best < 0 || sc > top {
                best = o as i32;
                top = sc;
            }
        }
        o += 1;
    }
    if held < 0 || !candidate(st, u, held as u32) {
        return best;
    }
    let at = st.offer(held as u32);
    let mut met = true;
    let mut j = 0;
    while j < l32(at + 8) {
        let n = l32(at + 16 + 16 * j);
        if lf(me + F_NEEDS + 8 * n) < lf(st.need_row(n) + 16) {
            met = false;
        }
        j += 1;
    }
    if met {
        return best;
    }
    let mine = score(st, u, held as u32, low, mood);
    let bar = mine + 0.5 * (if mine < 0.0 { -mine } else { mine });
    if best != held && top > bar {
        best
    } else {
        held
    }
}

#[no_mangle]
pub unsafe extern "C" fn life_step(s: u32, k: i32) -> i32 {
    if l32(s) != MAGIC_STATE {
        return -1;
    }
    let st = state(s);
    let hours = st.hours(k);
    let need_hours = st.need_hours(k);
    let hour = st.hour(k);
    // Needs, by the course each unit held since it last changed.
    let mut u = 0;
    while u < st.u {
        let me = st.unit(u);
        let held = li(me + F_CHOICE);
        let since = need_hours - st.need_hours(li(me + F_K0));
        let mut n = 0;
        while n < st.n {
            let v = lf(st.base + 8 * (MAX_NEEDS * u + n)) + st.course(held, n) * since;
            sf(me + F_NEEDS + 8 * n, clamp(v, 0.0, 100.0));
            n += 1;
        }
        let m = l32(me + F_TEMPER);
        let amp = lf(st.temper(m) + 128);
        let wave = clamp(2.0 * noise(hours / lf(st.temper(m) + 136), u), -1.0, 1.0);
        sf(me + F_MOOD, amp * wave);
        u += 1;
    }
    // Affinities decay toward 0.
    let mut a = 0;
    while a < st.u {
        let mut b = a + 1;
        while b < st.u {
            let v = st.affinity_at(a, b, k);
            sf(st.aff + 8 * st.pair(a, b), v);
            sf(st.aff + 8 * st.pair(b, a), v);
            b += 1;
        }
        a += 1;
    }
    // Each temperament's offers under the blocks that hold now.
    let mut m = 0;
    while m < st.temps {
        let at = st.limited + 132 * m;
        zero(at, 132);
        let mut b = 0;
        while b < st.blocks {
            let blk = st.block(b);
            let temper = l32(blk);
            if (temper == ALL || temper == m) && holds(lf(blk + 8), lf(blk + 16), hour) {
                s32(at, 1);
                let mut j = 0;
                while j < l32(blk + 4) {
                    let o = l32(blk + 24 + 4 * j);
                    s32(at + 4 + 4 * (o >> 5), l32(at + 4 + 4 * (o >> 5)) | (1 << (o & 31)));
                    j += 1;
                }
            }
            b += 1;
        }
        m += 1;
    }
    // Each unit's place (its held offer's node, else its home) and the units near each offer.
    u = 0;
    while u < st.u {
        let me = st.unit(u);
        let held = li(me + F_CHOICE);
        s32(st.places + 4 * u, if held >= 0 { l32(st.offer(held as u32)) } else { l32(me + F_HOME) });
        u += 1;
    }
    let mut o = 0;
    while o < st.o {
        let c = centre(&st.g, l32(st.offer(o)));
        let mut count = 0;
        u = 0;
        while u < st.u {
            let p = centre(&st.g, l32(st.places + 4 * u));
            let (x, y, z) = (p[0] - c[0], p[1] - c[1], p[2] - c[2]);
            if (x * x + y * y + z * z).sqrt() <= st.reach {
                s32(st.near + 4 * (st.u * o + count), u);
                count += 1;
            }
            u += 1;
        }
        s32(st.near_n + 4 * o, count);
        o += 1;
    }
    // New searches, a step's worth.
    let mut pops = 0;
    u = 0;
    while u < st.u && pops < POPS_A_STEP {
        let me = st.unit(u);
        if l32(me + F_READY) == 0 {
            pops += search(&st, u);
            s32(me + F_READY, 1);
        }
        u += 1;
    }
    // Visits: each unit once, in ID order, choosing against the slots the units before it left.
    let mut j = 0;
    while j < st.slots {
        si(st.taken + 4 * j, li(st.holders + 4 * j));
        j += 1;
    }
    let mut visits = l32(s + 28);
    let mut releases = 0;
    let mut i = 0;
    while i < st.u {
        let u = l32(st.order + 4 * i);
        let me = st.unit(u);
        s32(me + F_STAMP, visits);
        visits += 1;
        let held = li(me + F_CHOICE);
        let want = decide(&st, u);
        si(st.wants + 4 * u, NONE);
        if want != held {
            if held >= 0 {
                let first = l32(st.slot0 + 4 * held as u32);
                let mut q = 0;
                while q < l32(st.offer(held as u32) + 4) {
                    if li(st.taken + 4 * (first + q)) == u as i32 {
                        si(st.taken + 4 * (first + q), NONE);
                    }
                    q += 1;
                }
                s32(st.asks + 8 * releases, u);
                si(st.asks + 8 * releases + 4, RELEASE);
                releases += 1;
            }
            if want >= 0 {
                let first = l32(st.slot0 + 4 * want as u32);
                let mut q = 0;
                while q < l32(st.offer(want as u32) + 4) {
                    if li(st.taken + 4 * (first + q)) == NONE {
                        si(st.taken + 4 * (first + q), u as i32);
                        si(st.wants + 4 * u, (first + q) as i32);
                        break;
                    }
                    q += 1;
                }
            }
        }
        i += 1;
    }
    s32(s + 28, visits);
    claim_step(st.claim, st.asks, releases, st.alive, st.out);
    let mut asks = 0;
    i = 0;
    while i < st.u {
        let u = l32(st.order + 4 * i);
        let want = li(st.wants + 4 * u);
        if li(st.out + 4 * u) == NONE && want >= 0 {
            s32(st.asks + 8 * asks, u);
            si(st.asks + 8 * asks + 4, want);
            asks += 1;
        }
        i += 1;
    }
    claim_step(st.claim, st.asks, asks, st.alive, st.out);
    // What each unit holds now; a need changes course at the step its holding changes.
    u = 0;
    while u < st.u {
        let me = st.unit(u);
        let slot = li(st.out + 4 * u);
        let now = if slot >= 0 { st.offer_of_slot(slot as u32) } else { NONE };
        if now != li(me + F_CHOICE) {
            let mut n = 0;
            while n < st.n {
                sf(st.base + 8 * (MAX_NEEDS * u + n), lf(me + F_NEEDS + 8 * n));
                n += 1;
            }
            si(me + F_K0, k);
            si(me + F_TOOK, k);
            si(me + F_CHOICE, now);
        }
        u += 1;
    }
    j = 0;
    while j < st.slots {
        si(st.holders + 4 * j, li(st.claim + 16 + 4 * j));
        j += 1;
    }
    si(s + 24, k);
    st.u as i32
}

#[no_mangle]
pub unsafe extern "C" fn choice(s: u32, unit: u32) -> i32 {
    if unit >= l32(s + 8) {
        return NONE;
    }
    li(s + S_HEAD + S_UNIT * unit + F_CHOICE)
}

#[no_mangle]
pub unsafe extern "C" fn need(s: u32, unit: u32, n: u32) -> f64 {
    if unit >= l32(s + 8) || n >= l32(s + 12) {
        return 0.0;
    }
    lf(s + S_HEAD + S_UNIT * unit + F_NEEDS + 8 * n)
}

#[no_mangle]
pub unsafe extern "C" fn affinity_add(s: u32, a: u32, b: u32, by: f64) -> i32 {
    let st = state(s);
    if a == b || a >= st.u || b >= st.u {
        return -1;
    }
    let last = li(s + 24);
    let k0 = if last < 0 { 0 } else { last };
    let v = lf(st.aff + 8 * st.pair(a, b)) + by;
    let v = if cfg!(life_no_clamp) { v } else { clamp(v, -100.0, 100.0) };
    for p in [st.pair(a, b), st.pair(b, a)] {
        sf(st.aff + 8 * p, v);
        sf(st.aff_base + 8 * p, v);
        si(st.aff_k0 + 4 * p, k0);
    }
    0
}

#[no_mangle]
pub unsafe extern "C" fn affinity(s: u32, a: u32, b: u32) -> f64 {
    let u = l32(s + 8);
    if a >= u || b >= u {
        return 0.0;
    }
    lf(s + S_HEAD + S_UNIT * u + 8 * (a * u + b))
}

#[no_mangle]
pub unsafe extern "C" fn hour(s: u32, k: i32) -> f64 {
    state(s).hour(k)
}
