#![allow(clippy::missing_safety_doc, clippy::too_many_arguments, dead_code)]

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
fn load3(a: u32) -> [f64; 3] {
    [lf(a), lf(a + 8), lf(a + 16)]
}
#[inline(always)]
fn store3(a: u32, v: [f64; 3]) {
    sf(a, v[0]);
    sf(a + 8, v[1]);
    sf(a + 16, v[2]);
}
#[inline(always)]
fn zero(a: u32, n: u32) {
    unsafe { core::ptr::write_bytes(a as usize as *mut u8, 0, n as usize) }
}
#[inline(always)]
fn distance(a: [f64; 3], b: [f64; 3]) -> f64 {
    let (x, y, z) = (a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    (x * x + y * y + z * z).sqrt()
}
#[inline(always)]
fn steps_of(seconds: f64, rate: f64) -> u32 {
    let n = (seconds * rate + 0.5).floor();
    if n > 0.0 {
        n as u32
    } else {
        0
    }
}

const PI: f64 = core::f64::consts::PI;

fn sin_near(x: f64) -> f64 {
    let x2 = x * x;
    let mut term = x;
    let mut sum = x;
    let mut k = 1.0;
    while k < 21.0 {
        term = -term * x2 / ((k + 1.0) * (k + 2.0));
        sum += term;
        k += 2.0;
    }
    sum
}

fn reduce(x: f64) -> f64 {
    let turns = (x / (2.0 * PI) + 0.5).floor();
    x - turns * 2.0 * PI
}

fn cos(x: f64) -> f64 {
    let h = reduce(x).abs() / 2.0;
    let s = sin_near(h);
    1.0 - 2.0 * s * s
}

fn sin(x: f64) -> f64 {
    let r = reduce(x);
    let q = r / 2.0;
    2.0 * sin_near(q) * cos_half(q)
}

fn cos_half(q: f64) -> f64 {
    let s = sin_near(q / 2.0);
    1.0 - 2.0 * s * s
}

#[cfg(lib_tree)]
mod tree {
    use super::*;

    const SELECTOR: u32 = 0;
    const SEQUENCE: u32 = 1;
    const PARALLEL: u32 = 2;
    const GUARD: u32 = 3;
    const COOLDOWN: u32 = 4;
    const WAIT: u32 = 5;
    const LEAF: u32 = 6;

    const RUNNING: u32 = 0;
    const SUCCESS: u32 = 1;
    const FAILURE: u32 = 2;

    const MAX_NODES: u32 = 256;
    const MAX_DEPTH: u32 = 16;
    const MAX_AGENTS: u32 = 1024;
    const HEADER: u32 = 32;
    const ENTERED: u32 = 32;
    const AGENTS_AT: u32 = 288;
    const AGENT: u32 = 2064;
    const SLOTS: u32 = 16;
    const BOARD: u32 = 256;

    #[inline(always)]
    fn node(t: u32, i: u32) -> u32 {
        t + 16 + 32 * i
    }

    #[derive(Clone, Copy)]
    struct Tick {
        s: u32,
        t: u32,
        agent: u32,
        board: u32,
        out: u32,
        step: u32,
        rate: u32,
    }

    #[inline(always)]
    fn slot(k: Tick, i: u32) -> u32 {
        k.s + AGENTS_AT + AGENT * k.agent + SLOTS + 8 * i
    }

    #[inline(always)]
    fn rate_for_time(k: Tick) -> f64 {
        if cfg!(bt_counts_frames) {
            60.0
        } else {
            k.rate as f64
        }
    }

    #[inline(always)]
    fn flag(k: Tick, f: u32) -> bool {
        f < 32 && l32(k.board + 4 * f) != 0
    }

    #[inline(always)]
    fn reached_last_step(k: Tick, at: u32) -> bool {
        let was = l32(at);
        s32(at, k.step + 1);
        was == k.step
    }

    fn run(s: u32, t: u32, agent: u32, board: u32, out: u32, step: u32, rate: u32, i: u32) -> u32 {
        let k = Tick { s, t, agent, board, out, step, rate };
        let at = node(t, i);
        let (kind, first, count, arg) = (l32(at), l32(at + 4), l32(at + 8), l32(at + 12));
        let child = |c: u32| run(s, t, agent, board, out, step, rate, c);
        match kind {
            LEAF => {
                s8(s + ENTERED + i, 1);
                si(out + 4 * agent, i as i32);
                let answer = if arg < 32 { l32(board + 4 * (32 + arg)) } else { FAILURE };
                let r = match answer {
                    RUNNING => RUNNING,
                    SUCCESS => SUCCESS,
                    _ => FAILURE,
                };
                si(s + AGENTS_AT + AGENT * agent, if r == RUNNING { i as i32 } else { -1 });
                r
            }
            SELECTOR => {
                s8(s + ENTERED + i, 1);
                let mut c = 0;
                while c < count {
                    let r = child(first + c);
                    if r != FAILURE {
                        return r;
                    }
                    c += 1;
                }
                FAILURE
            }
            SEQUENCE => {
                s8(s + ENTERED + i, 1);
                let sl = slot(k, i);
                if !reached_last_step(k, sl) {
                    s32(sl + 4, 0);
                }
                let mut c = l32(sl + 4);
                while c < count {
                    let r = child(first + c);
                    if r == RUNNING {
                        s32(sl + 4, c);
                        return RUNNING;
                    }
                    if r == FAILURE {
                        s32(sl + 4, 0);
                        return FAILURE;
                    }
                    c += 1;
                }
                s32(sl + 4, 0);
                SUCCESS
            }
            PARALLEL => {
                s8(s + ENTERED + i, 1);
                let (mut ok, mut failed) = (0, 0);
                let mut c = 0;
                while c < count {
                    match child(first + c) {
                        SUCCESS => ok += 1,
                        FAILURE => failed += 1,
                        _ => {}
                    }
                    c += 1;
                }
                if ok >= arg {
                    SUCCESS
                } else if failed > count - arg.min(count) {
                    FAILURE
                } else {
                    RUNNING
                }
            }
            GUARD => {
                if !flag(k, arg) || count == 0 {
                    return FAILURE;
                }
                s8(s + ENTERED + i, 1);
                child(first)
            }
            COOLDOWN => {
                let sl = slot(k, i);
                let n = steps_of(lf(at + 16), rate_for_time(k));
                let last = l32(sl);
                if last != 0 && step < last - 1 + n {
                    return FAILURE;
                }
                if count == 0 {
                    return FAILURE;
                }
                s8(s + ENTERED + i, 1);
                let r = child(first);
                if r == SUCCESS {
                    s32(sl, step + 1);
                }
                r
            }
            WAIT => {
                s8(s + ENTERED + i, 1);
                let sl = slot(k, i);
                if !reached_last_step(k, sl + 4) {
                    s32(sl, 0);
                }
                let n = steps_of(lf(at + 16), rate_for_time(k));
                if l32(sl) == 0 {
                    s32(sl, step + 1);
                }
                if step - (l32(sl) - 1) >= n {
                    s32(sl, 0);
                    SUCCESS
                } else {
                    RUNNING
                }
            }
            _ => FAILURE,
        }
    }

    fn check(t: u32) -> i32 {
        if l32(t) != 0x3152_5442 || l32(t + 4) != 1 {
            return -3;
        }
        let n = l32(t + 8);
        if n > MAX_NODES {
            return -1;
        }
        if n == 0 {
            return -3;
        }
        let (mut next, mut depth, mut level_end) = (1, 1, 1);
        let mut i = 0;
        while i < n {
            if i > 0 && i >= next {
                return -3;
            }
            if i == level_end {
                depth += 1;
                level_end = next;
                if depth > MAX_DEPTH {
                    return -2;
                }
            }
            let at = node(t, i);
            let (kind, first, count) = (l32(at), l32(at + 4), l32(at + 8));
            if kind > LEAF {
                return -3;
            }
            let wants = match kind {
                GUARD | COOLDOWN => count == 1,
                WAIT | LEAF => count == 0,
                _ => true,
            };
            if !wants {
                return -3;
            }
            if count > 0 {
                if first != next || first + count > n {
                    return -3;
                }
                next += count;
            }
            i += 1;
        }
        if next != n {
            return -3;
        }
        0
    }

    #[no_mangle]
    pub unsafe extern "C" fn bt_init(s: u32, t: u32, n: u32, rate: u32) -> i32 {
        let ok = check(t);
        if ok != 0 {
            return ok;
        }
        if n == 0 || n > MAX_AGENTS || rate == 0 {
            return -4;
        }
        zero(s, AGENTS_AT + AGENT * n);
        s32(s, 0x3153_5442);
        s32(s + 4, n);
        s32(s + 8, l32(t + 8));
        s32(s + 12, rate);
        s32(s + 16, t);
        let mut a = 0;
        while a < n {
            si(s + AGENTS_AT + AGENT * a, -1);
            a += 1;
        }
        0
    }

    #[inline(always)]
    fn mix(mut x: u32) -> u32 {
        x ^= x >> 16;
        x = x.wrapping_mul(0x7feb_352d);
        x ^= x >> 15;
        x = x.wrapping_mul(0x846c_a68b);
        x ^ (x >> 16)
    }

    fn next_agent(n: u32, k: u32, before: u32) -> u32 {
        if !cfg!(bt_hash_order) {
            return k;
        }
        let (mut best, mut key) = (n, u32::MAX);
        let mut a = 0;
        while a < n {
            let m = mix(a);
            if (k == 0 || m > before) && m <= key {
                best = a;
                key = m;
            }
            a += 1;
        }
        best
    }

    #[no_mangle]
    pub unsafe extern "C" fn bt_step(s: u32, boards: u32, out: u32) -> i32 {
        let n = l32(s + 4);
        let rate = l32(s + 12);
        let t = l32(s + 16);
        let step = l32(s + 20);
        let mut before = 0;
        let mut k = 0;
        while k < n {
            let agent = next_agent(n, k, before);
            before = mix(agent);
            let a = s + AGENTS_AT + AGENT * agent;
            let held = li(a);
            si(a, -1);
            si(out + 4 * agent, -1);
            let board = boards + BOARD * agent;
            if cfg!(bt_guards_on_leaf_end) && held >= 0 {
                run(s, t, agent, board, out, step, rate, held as u32);
            } else {
                run(s, t, agent, board, out, step, rate, 0);
            }
            s32(a + 4, l32(s + 24));
            s32(s + 24, l32(s + 24) + 1);
            k += 1;
        }
        s32(s + 20, step + 1);
        n as i32
    }
}

#[cfg(lib_sense)]
mod sense {
    use super::*;

    const REQUEST: u32 = 160;
    const RESULT: u32 = 520;
    const HEAD: u32 = 128;
    const PENDING: u32 = 32;
    const PAIR: u32 = 48;
    const HEARD: u32 = 32;
    const MAX_PAIRS: u32 = 65_536;
    const MAX_CAP: u32 = 1024;

    const SEEN: u32 = 1;
    const MEMORY: u32 = 2;
    const DROP: u32 = 4;

    struct State {
        s: u32,
        n: u32,
        m: u32,
        world: u32,
        cap: u32,
    }

    impl State {
        fn of(s: u32) -> State {
            State { s, n: l32(s + 4), m: l32(s + 8), world: l32(s + 12), cap: l32(s + 16) }
        }
        fn pending(&self, i: u32) -> u32 {
            self.s + HEAD + PENDING * i
        }
        fn pair(&self, p: u32) -> u32 {
            self.s + HEAD + PENDING * self.cap + PAIR * p
        }
        fn heard(&self, a: u32) -> u32 {
            self.pair(self.n * self.m) + HEARD * a
        }
        fn step(&self) -> i32 {
            li(self.s + 24)
        }
        fn radius(&self) -> f64 {
            lf(self.s + 40)
        }
        fn lose(&self) -> f64 {
            if cfg!(sense_lose_is_radius) {
                lf(self.s + 40)
            } else {
                lf(self.s + 48)
            }
        }
        fn max_age(&self) -> i32 {
            li(self.s + 64)
        }
        fn groups(&self) -> u32 {
            l32(self.s + 68)
        }
        fn eye_height(&self) -> f64 {
            lf(self.s + 72)
        }
        fn cone(&self) -> f64 {
            lf(self.s + 80)
        }
    }

    #[no_mangle]
    pub unsafe extern "C" fn sense_init(s: u32, n: u32, m: u32, world: u32, cap: u32, form: u32) -> i32 {
        let (radius, lose) = (lf(form), lf(form + 8));
        if !(lose >= radius) {
            return -1;
        }
        if n == 0 || m == 0 || n * m > MAX_PAIRS || cap == 0 || cap > MAX_CAP {
            return -2;
        }
        let st = State { s, n, m, world, cap };
        zero(s, st.heard(n) - s);
        s32(s, 0x314e_5342);
        s32(s + 4, n);
        s32(s + 8, m);
        s32(s + 12, world);
        s32(s + 16, cap);
        s32(s + 20, 0);
        si(s + 24, -1);
        s32(s + 28, 0);
        sf(s + 40, radius);
        sf(s + 48, lose);
        sf(s + 56, lf(form + 16));
        si(s + 64, li(form + 24));
        s32(s + 68, l32(form + 28));
        sf(s + 72, lf(form + 32));
        sf(s + 80, cos(lf(form + 16) * PI / 180.0));
        let mut p = 0;
        while p < n * m {
            si(st.pair(p) + 4, -1);
            si(st.pair(p) + 8, -1);
            p += 1;
        }
        let mut a = 0;
        while a < n {
            si(st.heard(a) + 24, -1);
            a += 1;
        }
        0
    }

    fn lost(st: &State, p: u32, now: i32) {
        let at = st.pair(p);
        let flags = l32(at);
        if flags & SEEN != 0 {
            si(at + 4, now);
        }
        s32(at, flags & !(SEEN | DROP));
    }

    fn answers(st: &State, services: u32, now: i32) {
        let asked = l32(st.s + 28);
        let results = services + 8 + REQUEST * st.cap;
        let answered = l32(results).min(asked);
        let mut i = 0;
        while i < answered {
            let q = st.pending(i);
            let p = l32(q);
            let at = st.pair(p);
            si(at + 8, -1);
            if l32(results + 8 + RESULT * i) == 0 {
                s32(at, l32(at) | SEEN | MEMORY);
                si(at + 4, -1);
                sf(at + 16, lf(q + 8));
                sf(at + 24, lf(q + 16));
                sf(at + 32, lf(q + 24));
            } else {
                lost(st, p, now);
            }
            i += 1;
        }
        let mut p = 0;
        while p < st.n * st.m {
            let at = st.pair(p);
            if l32(at) & DROP != 0 {
                lost(st, p, now);
            }
            let flags = l32(at);
            if flags & SEEN == 0 && flags & MEMORY != 0 && now - li(at + 4) >= st.max_age() {
                s32(at, flags & !MEMORY);
                si(at + 4, -1);
            }
            p += 1;
        }
    }

    fn hear(st: &State, agents: u32, sounds: u32, count: u32, now: i32) {
        let mut k = 0;
        while k < count {
            let sound = sounds + 32 * k;
            let (at, loud) = (load3(sound), lf(sound + 24));
            let mut a = 0;
            while a < st.n {
                if distance(load3(agents + 48 * a), at) <= loud {
                    store3(st.heard(a), at);
                    si(st.heard(a) + 24, now);
                }
                a += 1;
            }
            k += 1;
        }
    }

    fn ask(st: &State, agents: u32, targets: u32, services: u32, now: i32) -> u32 {
        let total = st.n * st.m;
        if st.m == 0 || total == 0 {
            s32(services, 0);
            s32(services + 4, 0);
            return 0;
        }
        let cursor = l32(st.s + 20);
        let mut p = if cursor < total { cursor } else { 0 };
        let (mut a, mut t) = (p / st.m, p % st.m);
        let mut asked = 0;
        let mut next = p;
        let mut k = 0;
        while k < total {
            let agent = agents + 48 * a;
            let pos = load3(agent);
            let eye = [pos[0], pos[1] + st.eye_height(), pos[2]];
            let facing = load3(agent + 24);
            let target = load3(targets + 24 * t);
            let d = distance(eye, target);
            let at = st.pair(p);
            let reach = if l32(at) & SEEN != 0 { st.lose() } else { st.radius() };
            let f = (facing[0] * facing[0] + facing[1] * facing[1] + facing[2] * facing[2]).sqrt();
            let dir = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]];
            let inside = d == 0.0 || (dir[0] * facing[0] + dir[1] * facing[1] + dir[2] * facing[2]) / (d * f) >= st.cone();
            if !(d <= reach && inside) {
                s32(at, l32(at) | DROP);
                si(at + 8, -1);
            } else if (cfg!(sense_asks_all) && now > 0) || asked < st.cap {
                let r = services + 8 + REQUEST * asked;
                zero(r, REQUEST);
                s32(r, 0);
                s32(r + 4, st.world);
                s32(r + 8, st.groups());
                sf(r + 16, d);
                store3(r + 24, eye);
                let unit = if d > 0.0 { [dir[0] / d, dir[1] / d, dir[2] / d] } else { [1.0, 0.0, 0.0] };
                store3(r + 48, unit);
                let q = st.pending(asked.min(st.cap - 1));
                if asked < st.cap {
                    s32(q, p);
                    store3(q + 8, target);
                }
                si(at + 8, asked as i32);
                asked += 1;
                next = if p + 1 == total { 0 } else { p + 1 };
            }
            k += 1;
            p += 1;
            t += 1;
            if t == st.m {
                t = 0;
                a += 1;
            }
            if p == total {
                p = 0;
                a = 0;
                t = 0;
            }
        }
        s32(st.s + 20, next);
        s32(services, asked);
        s32(services + 4, 0);
        asked
    }

    #[no_mangle]
    pub unsafe extern "C" fn sense_step(s: u32, agents: u32, targets: u32, services: u32, sounds: u32, nsounds: u32) -> i32 {
        let st = State::of(s);
        let now = st.step() + 1;
        si(s + 24, now);
        answers(&st, services, now);
        hear(&st, agents, sounds, nsounds, now);
        let asked = ask(&st, agents, targets, services, now);
        s32(s + 28, asked.min(st.cap));
        asked as i32
    }

    #[no_mangle]
    pub unsafe extern "C" fn sense_seen(s: u32, a: u32, t: u32) -> i32 {
        let st = State::of(s);
        if a >= st.n || t >= st.m {
            return 0;
        }
        (l32(st.pair(a * st.m + t)) & SEEN != 0) as i32
    }

    #[no_mangle]
    pub unsafe extern "C" fn sense_memory(s: u32, a: u32, t: u32, out: u32) -> i32 {
        let st = State::of(s);
        if a >= st.n || t >= st.m {
            return -1;
        }
        let at = st.pair(a * st.m + t);
        let flags = l32(at);
        if flags & MEMORY == 0 {
            return -1;
        }
        store3(out, load3(at + 16));
        if flags & SEEN != 0 {
            0
        } else {
            st.step() - li(at + 4)
        }
    }

    #[no_mangle]
    pub unsafe extern "C" fn sense_heard(s: u32, a: u32, out: u32) -> i32 {
        let st = State::of(s);
        if a >= st.n {
            return -1;
        }
        let at = st.heard(a);
        if li(at + 24) < 0 {
            return -1;
        }
        store3(out, load3(at));
        st.step() - li(at + 24)
    }
}

#[cfg(lib_claim)]
mod claim {
    use super::*;

    const HEAD: u32 = 16;
    const NONE: i32 = -1;
    const ANY: i32 = -1;
    const RELEASE: i32 = -2;
    const NO_ASK: i32 = i32::MAX;

    struct State {
        s: u32,
        slots: u32,
        agents: u32,
    }

    impl State {
        fn of(s: u32) -> State {
            State { s, slots: l32(s + 4), agents: l32(s + 8) }
        }
        fn holder(&self, slot: u32) -> u32 {
            self.s + HEAD + 4 * slot
        }
        fn held(&self, a: u32) -> u32 {
            self.s + HEAD + 4 * self.slots + 4 * a
        }
        fn ask(&self, a: u32) -> u32 {
            self.s + HEAD + 4 * self.slots + 4 * self.agents + 4 * a
        }
        fn release(&self, a: u32) {
            let h = li(self.held(a));
            if h >= 0 {
                si(self.holder(h as u32), NONE);
                si(self.held(a), NONE);
            }
        }
        fn grant(&self, a: u32, want: i32) -> bool {
            let slot = if want == ANY {
                let mut s = 0;
                while s < self.slots && li(self.holder(s)) != NONE {
                    s += 1;
                }
                if s == self.slots {
                    return false;
                }
                s
            } else if want >= 0 && (want as u32) < self.slots && li(self.holder(want as u32)) == NONE {
                want as u32
            } else {
                return false;
            };
            si(self.holder(slot), a as i32);
            si(self.held(a), slot as i32);
            true
        }
    }

    #[no_mangle]
    pub unsafe extern "C" fn claim_init(s: u32, slots: u32, agents: u32) -> i32 {
        if slots == 0 || slots > 4096 || agents == 0 || agents > 65_536 {
            return -1;
        }
        s32(s, 0x314c_4342);
        s32(s + 4, slots);
        s32(s + 8, agents);
        s32(s + 12, 0);
        let st = State::of(s);
        let mut i = 0;
        while i < slots {
            si(st.holder(i), NONE);
            i += 1;
        }
        i = 0;
        while i < agents {
            si(st.held(i), NONE);
            i += 1;
        }
        0
    }

    #[no_mangle]
    pub unsafe extern "C" fn claim_step(s: u32, asks: u32, nasks: u32, alive: u32, out: u32) -> i32 {
        let st = State::of(s);
        let mut a = 0;
        while a < st.agents {
            si(st.ask(a), NO_ASK);
            if li(alive + 4 * a) == 0 {
                st.release(a);
            }
            a += 1;
        }
        let mut k = 0;
        while k < nasks {
            let (agent, slot) = (l32(asks + 8 * k), li(asks + 8 * k + 4));
            if agent < st.agents && slot < li(st.ask(agent)) {
                si(st.ask(agent), slot);
            }
            k += 1;
        }
        a = 0;
        while a < st.agents {
            if li(st.ask(a)) == RELEASE {
                st.release(a);
            }
            a += 1;
        }
        let mut grants = 0;
        if cfg!(claim_read_order) {
            k = 0;
            while k < nasks {
                let (agent, slot) = (l32(asks + 8 * k), li(asks + 8 * k + 4));
                if agent < st.agents && li(alive + 4 * agent) != 0 && li(st.held(agent)) == NONE && slot >= ANY && st.grant(agent, slot) {
                    grants += 1;
                }
                k += 1;
            }
        } else {
            a = 0;
            while a < st.agents {
                let want = li(st.ask(a));
                if want != NO_ASK && want >= ANY && li(alive + 4 * a) != 0 && li(st.held(a)) == NONE && st.grant(a, want) {
                    grants += 1;
                }
                a += 1;
            }
        }
        a = 0;
        while a < st.agents {
            si(out + 4 * a, li(st.held(a)));
            a += 1;
        }
        grants
    }
}

#[cfg(lib_pick)]
mod pick {
    use super::*;

    const REQUEST: u32 = 160;
    const RESULT: u32 = 520;
    const MAX_CANDIDATES: u32 = 256;
    const RAYS_A_STEP: u32 = 32;
    const POPS_A_CALL: u32 = 6000;
    const MAX_SLOTS: u32 = 1024;

    const REACHABLE: u32 = 1;
    const UNSEEN: u32 = 2;
    const AWAY: u32 = 4;

    const BEGIN: u32 = 0;
    const SEARCH: u32 = 1;
    const RAYS: u32 = 2;
    const ANSWERS: u32 = 3;
    const DONE: u32 = 4;

    const H_SERIAL: u32 = 0;
    const H_PHASE: u32 = 4;
    const H_STATUS: u32 = 8;
    const H_COUNT: u32 = 12;
    const H_NODES: u32 = 16;
    const H_LINKS: u32 = 20;
    const H_HEAP: u32 = 24;
    const H_FROM: u32 = 28;
    const H_RAY_AT: u32 = 32;
    const H_ASKED: u32 = 36;
    const H_GRAPH: u32 = 40;
    const H_ACTIVE: u32 = 44;
    const H_CELL: u32 = 48;
    const HEAD: u32 = 64;
    const CAND: u32 = 32;

    const LIVE: u32 = 1;

    #[derive(Clone, Copy)]
    struct Graph {
        at: u32,
        v2: bool,
        cell: f64,
        n: u32,
        m: u32,
        nodes: u32,
        links: u32,
        node_size: u32,
        link_size: u32,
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
        if l32(at) != 0x4756_414e || l32(at + 8) != 0 {
            return None;
        }
        let version = l32(at + 4);
        let v2 = version >= 2;
        let tags = if v2 { 4 + 32 * l32(at + 72) } else { 0 };
        let n = l32(at + 64);
        let node_size = if v2 { 16 } else { 12 };
        let nodes = at + 72 + tags;
        Some(Graph {
            at,
            v2,
            cell: decimal(lf32(at + 28)),
            n,
            m: l32(at + 68),
            nodes,
            links: nodes + n * node_size,
            node_size,
            link_size: if v2 { 24 } else { 16 },
        })
    }

    struct Areas {
        cand: u32,
        first: u32,
        cost: u32,
        heap: u32,
        done: u32,
    }

    fn areas(s: u32, n: u32) -> Areas {
        let cand = s + HEAD;
        let first = cand + CAND * MAX_CANDIDATES;
        let cost = (first + 4 * (n + 1) + 7) & !7;
        let heap = cost + 8 * n;
        let done = heap + 16 * (8 * n + 8);
        Areas { cand, first, cost, heap, done }
    }

    fn node_at(g: &Graph, p: [f64; 3]) -> i32 {
        let x = (p[0] / g.cell).floor() as i32;
        let z = (p[2] / g.cell).floor() as i32;
        let (mut lo, mut hi) = (0, g.n);
        while lo < hi {
            let mid = (lo + hi) / 2;
            let at = g.nodes + g.node_size * mid;
            let (cx, cz) = (li(at + 4), li(at + 8));
            if cz < z || (cz == z && cx < x) {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        let mut best = -1;
        let mut gap = f64::INFINITY;
        let mut i = lo;
        while i < g.n {
            let at = g.nodes + g.node_size * i;
            if li(at + 4) != x || li(at + 8) != z {
                break;
            }
            let d = (lf32(at) as f64 - p[1]).abs();
            if best < 0 || d < gap {
                best = i as i32;
                gap = d;
            }
            i += 1;
        }
        best
    }

    fn centre_of(g: &Graph, i: u32) -> [f64; 3] {
        let at = g.nodes + g.node_size * i;
        [(li(at + 4) as f64 + 0.5) * g.cell, lf32(at) as f64, (li(at + 8) as f64 + 0.5) * g.cell]
    }

    fn push(a: &Areas, size: u32, key: f64, node: u32) {
        let mut k = size;
        while k > 0 {
            let up = (k - 1) / 2;
            let e = a.heap + 16 * up;
            if lf(e) <= key {
                break;
            }
            sf(a.heap + 16 * k, lf(e));
            s32(a.heap + 16 * k + 8, l32(e + 8));
            k = up;
        }
        sf(a.heap + 16 * k, key);
        s32(a.heap + 16 * k + 8, node);
    }

    fn pop(a: &Areas, size: u32) -> (f64, u32) {
        let top = (lf(a.heap), l32(a.heap + 8));
        let last = a.heap + 16 * (size - 1);
        let (key, node) = (lf(last), l32(last + 8));
        let n = size - 1;
        let mut k = 0;
        loop {
            let mut c = 2 * k + 1;
            if c >= n {
                break;
            }
            if c + 1 < n && lf(a.heap + 16 * (c + 1)) < lf(a.heap + 16 * c) {
                c += 1;
            }
            if lf(a.heap + 16 * c) >= key {
                break;
            }
            sf(a.heap + 16 * k, lf(a.heap + 16 * c));
            s32(a.heap + 16 * k + 8, l32(a.heap + 16 * c + 8));
            k = c;
        }
        if n > 0 {
            sf(a.heap + 16 * k, key);
            s32(a.heap + 16 * k + 8, node);
        }
        top
    }

    fn candidates(s: u32, q: u32, g: &Graph, a: &Areas) -> u32 {
        let (kind, count) = (li(q + 4), li(q + 8).max(0) as u32);
        let centre = load3(q + 16);
        let radius = lf(q + 40);
        let mut c = 0;
        let mut put = |p: [f64; 3]| {
            if c < MAX_CANDIDATES {
                let e = a.cand + CAND * c;
                store3(e, p);
                si(e + 24, node_at(g, p));
                s32(e + 28, LIVE);
                c += 1;
            }
        };
        match kind {
            0 => {
                let mut i = 0;
                while i < count {
                    let t = 2.0 * PI * i as f64 / count as f64;
                    put([centre[0] + radius * cos(t), centre[1], centre[2] + radius * sin(t)]);
                    i += 1;
                }
            }
            1 => {
                let mut zi = 0;
                while zi < count {
                    let mut xi = 0;
                    while xi < count {
                        let f = |j: u32| if count > 1 { -radius + 2.0 * radius * j as f64 / (count - 1) as f64 } else { 0.0 };
                        put([centre[0] + f(xi), centre[1], centre[2] + f(zi)]);
                        xi += 1;
                    }
                    zi += 1;
                }
            }
            _ => {
                let mut i = 0;
                while i < g.n {
                    let p = centre_of(g, i);
                    if distance(p, centre) <= radius {
                        put(p);
                    }
                    i += 1;
                }
            }
        }
        s32(s + H_COUNT, c);
        c
    }

    fn begin(s: u32, q: u32, g: &Graph) -> u32 {
        let a = areas(s, g.n);
        s32(s + H_SERIAL, l32(q));
        s32(s + H_GRAPH, g.at);
        s32(s + H_NODES, g.n);
        s32(s + H_LINKS, g.m);
        candidates(s, q, g, &a);
        s32(s + H_RAY_AT, 0);
        s32(s + H_ASKED, 0);
        if l32(q + 12) & REACHABLE == 0 {
            return RAYS;
        }
        let mut i = 0;
        let mut l = 0;
        while l < g.m {
            let x = l32(g.links + g.link_size * l);
            while i <= x && i < g.n {
                s32(a.first + 4 * i, l);
                i += 1;
            }
            l += 1;
        }
        while i <= g.n {
            s32(a.first + 4 * i, g.m);
            i += 1;
        }
        zero(a.done, g.n);
        let from = node_at(g, load3(q + 48));
        si(s + H_FROM, from);
        s32(s + H_HEAP, 0);
        if from >= 0 {
            let mut j = 0;
            while j < g.n {
                sf(a.cost + 8 * j, f64::INFINITY);
                j += 1;
            }
            sf(a.cost + 8 * from as u32, 0.0);
            push(&a, 0, 0.0, from as u32);
            s32(s + H_HEAP, 1);
        }
        SEARCH
    }

    fn search(s: u32, q: u32, g: &Graph) -> bool {
        let a = areas(s, g.n);
        let max = lf(q + 72);
        let mut size = l32(s + H_HEAP);
        let mut pops = 0;
        while size > 0 && pops < POPS_A_CALL {
            if lf(a.heap) > max {
                size = 0;
                break;
            }
            let (here, u) = pop(&a, size);
            size -= 1;
            pops += 1;
            if l8(a.done + u) != 0 {
                continue;
            }
            s8(a.done + u, 1);
            let mut l = l32(a.first + 4 * u);
            let end = l32(a.first + 4 * (u + 1));
            while l < end {
                let r = g.links + g.link_size * l;
                let kind = if g.v2 { l8(r + 16) } else { 0 };
                let b = l32(r + 4);
                if kind == 0 && b < g.n {
                    let c = here + lf32(r + 8) as f64;
                    if c < lf(a.cost + 8 * b) {
                        sf(a.cost + 8 * b, c);
                        push(&a, size, c, b);
                        size += 1;
                    }
                }
                l += 1;
            }
        }
        s32(s + H_HEAP, size);
        size == 0
    }

    fn reached(s: u32, q: u32, g: &Graph) -> u32 {
        let a = areas(s, g.n);
        let count = l32(s + H_COUNT);
        let max = lf(q + 72);
        let from = li(s + H_FROM);
        let mut left = 0;
        let mut c = 0;
        while c < count {
            let e = a.cand + CAND * c;
            let n = li(e + 24);
            let ok = from >= 0 && n >= 0 && lf(a.cost + 8 * n as u32) <= max;
            if !ok {
                s32(e + 28, 0);
            } else {
                left += 1;
            }
            c += 1;
        }
        left
    }

    fn live(s: u32) -> u32 {
        let a = areas(s, l32(s + H_NODES));
        let mut left = 0;
        let mut c = 0;
        while c < l32(s + H_COUNT) {
            if l32(a.cand + CAND * c + 28) & LIVE != 0 {
                left += 1;
            }
            c += 1;
        }
        left
    }

    fn rays(s: u32, q: u32, services: u32) -> bool {
        let a = areas(s, l32(s + H_NODES));
        let eye = load3(q + 80);
        let lift = lf(q + 104);
        let count = l32(s + H_COUNT);
        let mut c = l32(s + H_RAY_AT);
        let mut asked = 0;
        while c < count && asked < RAYS_A_STEP {
            let e = a.cand + CAND * c;
            if l32(e + 28) & LIVE != 0 {
                let p = load3(e);
                let to = [p[0], p[1] + lift, p[2]];
                let d = distance(eye, to);
                let r = services + 8 + REQUEST * asked;
                zero(r, REQUEST);
                s32(r + 4, l32(q + 112));
                s32(r + 8, l32(q + 116));
                sf(r + 16, d);
                store3(r + 24, eye);
                let unit = if d > 0.0 { [(to[0] - eye[0]) / d, (to[1] - eye[1]) / d, (to[2] - eye[2]) / d] } else { [1.0, 0.0, 0.0] };
                store3(r + 48, unit);
                si(e + 24, asked as i32);
                s32(e + 28, LIVE | (1 << 8));
                asked += 1;
            }
            c += 1;
        }
        s32(services, asked);
        s32(services + 4, 0);
        s32(s + H_ASKED, asked);
        s32(s + H_ACTIVE, l32(s + H_RAY_AT));
        s32(s + H_RAY_AT, c);
        asked > 0
    }

    fn results_of(services: u32, asked: u32) -> u32 {
        let mut slot = asked;
        while slot <= MAX_SLOTS {
            let at = services + 8 + REQUEST * slot;
            if l32(at) == asked && l32(at + 4) == 0 {
                return at;
            }
            slot += 1;
        }
        0
    }

    fn read_rays(s: u32, services: u32) {
        let a = areas(s, l32(s + H_NODES));
        let asked = l32(s + H_ASKED);
        let results = results_of(services, asked);
        let mut c = l32(s + H_ACTIVE);
        while c < l32(s + H_RAY_AT) {
            let e = a.cand + CAND * c;
            if l32(e + 28) & (1 << 8) != 0 {
                let i = l32(e + 24);
                let hit = results != 0 && l32(results + 8 + RESULT * i) > 0;
                s32(e + 28, if hit { LIVE } else { 0 });
            }
            c += 1;
        }
        s32(services, 0);
        s32(s + H_ASKED, 0);
    }

    fn away_of(q: u32, p: [f64; 3]) -> f64 {
        let (n, at) = (li(q + 120).max(0) as u32, l32(q + 124));
        let mut best = f64::INFINITY;
        let mut k = 0;
        while k < n {
            let d = distance(p, load3(at + 24 * k));
            if d < best {
                best = d;
            }
            k += 1;
        }
        best
    }

    fn finish(s: u32, q: u32) -> i32 {
        let n = l32(s + H_NODES);
        let a = areas(s, n);
        let filters = l32(q + 12);
        if filters & AWAY != 0 {
            let min = lf(q + 128);
            let mut c = 0;
            while c < l32(s + H_COUNT) {
                let e = a.cand + CAND * c;
                if l32(e + 28) & LIVE != 0 && away_of(q, load3(e)) < min {
                    s32(e + 28, 0);
                }
                c += 1;
            }
            if live(s) == 0 {
                return none(s, q, AWAY);
            }
        }
        let centre = load3(q + 16);
        let terms = (li(q + 136).max(0) as u32).min(8);
        let mut best = -1i32;
        let mut score = f64::NEG_INFINITY;
        let mut c = 0;
        while c < l32(s + H_COUNT) {
            let e = a.cand + CAND * c;
            if l32(e + 28) & LIVE != 0 {
                let p = load3(e);
                let mut sum = 0.0;
                let mut t = 0;
                while t < terms {
                    let term = q + 144 + 16 * t;
                    let value = match li(term) {
                        0 => distance(p, centre),
                        1 => {
                            let node = match graph(l32(s + H_GRAPH)) {
                                Some(g) => node_at(&g, p),
                                None => -1,
                            };
                            if node >= 0 && filters & REACHABLE != 0 { lf(a.cost + 8 * node as u32) } else { 0.0 }
                        }
                        _ => away_of(q, p),
                    };
                    sum += lf(term + 8) * value;
                    t += 1;
                }
                if best < 0 || sum > score {
                    best = c as i32;
                    score = sum;
                }
            }
            c += 1;
        }
        si(q + 272, best);
        si(q + 276, 0);
        store3(q + 280, load3(a.cand + CAND * best as u32));
        s32(s + H_STATUS, 1);
        s32(s + H_PHASE, DONE);
        1
    }

    fn none(s: u32, q: u32, why: u32) -> i32 {
        si(q + 272, -1);
        si(q + 276, why as i32);
        store3(q + 280, [0.0; 3]);
        si(s + H_STATUS, -1);
        s32(s + H_PHASE, DONE);
        -1
    }

    #[no_mangle]
    pub unsafe extern "C" fn pick(s: u32, g: u32, q: u32, services: u32) -> i32 {
        let Some(gr) = graph(g) else {
            return none(s, q, REACHABLE);
        };
        let fresh = l32(s + H_SERIAL) != l32(q) || l32(s + H_GRAPH) != g || l32(s + 60) != 0x314b_4350;
        if fresh {
            s32(s + 60, 0x314b_4350);
            s32(s + H_PHASE, BEGIN);
        }
        let filters = l32(q + 12);
        let unseen = filters & UNSEEN != 0 && !cfg!(pick_skips_unseen);
        loop {
            match l32(s + H_PHASE) {
                BEGIN => {
                    let next = begin(s, q, &gr);
                    s32(s + H_PHASE, next);
                    if next == SEARCH {
                        return 0;
                    }
                }
                SEARCH => {
                    if !search(s, q, &gr) {
                        return 0;
                    }
                    if reached(s, q, &gr) == 0 {
                        return none(s, q, REACHABLE);
                    }
                    s32(s + H_PHASE, RAYS);
                }
                RAYS => {
                    if !unseen || l32(s + H_RAY_AT) >= l32(s + H_COUNT) {
                        if unseen && live(s) == 0 {
                            return none(s, q, UNSEEN);
                        }
                        if live(s) == 0 {
                            return none(s, q, REACHABLE);
                        }
                        return finish(s, q);
                    }
                    if rays(s, q, services) {
                        s32(s + H_PHASE, ANSWERS);
                        return 0;
                    }
                }
                ANSWERS => {
                    read_rays(s, services);
                    s32(s + H_PHASE, RAYS);
                }
                _ => return li(s + H_STATUS),
            }
        }
    }
}
