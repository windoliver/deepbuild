#![no_std]
#![allow(clippy::missing_safety_doc, clippy::needless_range_loop)]

#[cfg(target_arch = "wasm32")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

#[link(wasm_import_module = "lib:team.ref")]
extern "C" {
    #[link_name = "team.init"]
    fn team_init(s: u32, g: u32, rate: i32) -> i32;
    #[link_name = "team.shape"]
    fn team_shape(s: u32, side: i32, phase: i32, b: u32, out: u32) -> i32;
    #[link_name = "team.mark"]
    fn team_mark(s: u32, u: u32, side: i32, b: u32, out: u32) -> i32;
    #[link_name = "team.choose"]
    fn team_choose(s: u32, u: u32, unit: i32, out: u32) -> i32;
    #[link_name = "team.ball"]
    fn team_ball(s: u32, u: u32, b: u32, e: u32, k: i32) -> i32;
    #[link_name = "team.referee"]
    fn team_referee(s: u32, u: u32, b: u32, e: u32, k: i32) -> i32;
}

type V2 = [f64; 2];

const RATE: i32 = 60;
const DT: f64 = 1.0 / 60.0;
const N: usize = 11;
const ALL: usize = 22;
const LIB: u32 = 8 << 20;
const STATE: u32 = LIB + (1 << 17);

const YOU: u32 = 1016;
const DRAWN: u32 = 1032;
const VIEW: u32 = 1056;
const SHOWN: u32 = 1072;
const TAGS: u32 = 1080;
const FOLLOWS: f64 = 0.04;

const TURN_COS: f64 = 0.994_521_895_368_273_3;
const TURN_SIN: f64 = 0.104_528_463_267_653_47;
const TOP: f64 = 7.5;
const CARRIES: f64 = 0.86;
const FEET: f64 = 0.45;
const ROLLS: f64 = 4.5;
const FALLS: f64 = 9.81;
const BOUNCES: f64 = 0.45;
const NET: f64 = 2.0;
const SHOT: f64 = 25.0;
const ARRIVES: f64 = 9.0;
const LEAST_PASS: f64 = 15.0;
const PASS_FORCE: f64 = 0.12;
const PASS_STRAYS: f64 = 0.09;
const TACKLES_AT: f64 = 1.6;
const STUNNED: i32 = 45;
const TACKLE_WINS: [f64; 2] = [0.5, 0.5];
const KNOCKS_LOOSE: f64 = 0.4;
const TACKLE_EVERY: i32 = 18;
const SHOOTS_FROM: f64 = 16.5;
const SHOT_ERROR: f64 = 0.055;
const THINKS: i32 = 28;
const PRESSED: f64 = 3.0;
const COMES_OUT: f64 = 12.0;
const KEEPER_SEES: i32 = 14;
const KEEPER_DIVES: f64 = 1.4;
const KEEPER_REACHES: f64 = 0.9;
const BLOCKS: f64 = 0.45;
const APART: f64 = 0.8;
const CLEARS: f64 = 7.0;

const PASS: i32 = 1;
const SHOOT: i32 = 2;
const TOUCH: i32 = 3;
const TACKLE: i32 = 4;
const RESTART: i32 = 5;
const GOAL: i32 = 1;
const GOAL_KICK: i32 = 4;
const PERIOD: i32 = 7;

#[repr(C)]
struct Unit {
    at: V2,
    facing: f64,
    side: i32,
    alive: i32,
    spare: [i32; 2],
}

#[repr(C)]
struct Ball {
    at: [f64; 3],
    vel: [f64; 3],
}

#[repr(C)]
struct Event {
    kind: i32,
    unit: i32,
    other: i32,
    spare: i32,
}

#[repr(C)]
struct Match {
    units: [Unit; 32],
    ball: Ball,
    events: [Event; 2],
    count: i32,
    holder: i32,
    marks: [i32; 28],
    choice: [f64; 36],
    shape: [V2; 32],
    dir: [V2; 32],
    vel: [V2; 32],
    want: [V2; 32],
    hurry: [f64; 32],
    stunned: [i32; 32],
    controlled: [i32; 2],
    presser: [i32; 2],
    score: [i32; 2],
    stick: V2,
    aim: V2,
    passes_to: i32,
    shoots: i32,
    tackles: i32,
    switches: i32,
    meant: i32,
    held: i32,
    kicked: i32,
    shot: i32,
    dead: i32,
    code: i32,
    taker: i32,
    over: i32,
    tried: i32,
    drawn: i32,
    stands: i32,
    post: i32,
    keys: i32,
    view: V2,
    seed: u64,
}

#[inline(always)]
fn game() -> &'static mut Match {
    unsafe { &mut *(STATE as usize as *mut Match) }
}
#[inline(always)]
fn address<T>(v: &T) -> u32 {
    v as *const T as usize as u32
}
#[inline(always)]
fn li(a: u32) -> i32 {
    unsafe { (a as usize as *const i32).read_unaligned() }
}
#[inline(always)]
fn si(a: u32, v: i32) {
    unsafe { (a as usize as *mut i32).write_unaligned(v) }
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
fn abs(x: f64) -> f64 {
    f64::from_bits(x.to_bits() & (u64::MAX >> 1))
}
#[inline(always)]
fn min(a: f64, b: f64) -> f64 {
    if a < b {
        a
    } else {
        b
    }
}
#[inline(always)]
fn max(a: f64, b: f64) -> f64 {
    if a > b {
        a
    } else {
        b
    }
}
#[inline(always)]
fn clamp(x: f64, lo: f64, hi: f64) -> f64 {
    min(max(x, lo), hi)
}
#[inline(always)]
fn sqrt(x: f64) -> f64 {
    if x <= 0.0 {
        return 0.0;
    }
    let mut r = f64::from_bits((x.to_bits() >> 1) + (1023u64 << 51));
    let mut i = 0;
    while i < 5 {
        r = 0.5 * (r + x / r);
        i += 1;
    }
    r
}
#[inline(always)]
fn add(a: V2, b: V2, share: f64) -> V2 {
    [a[0] + b[0] * share, a[1] + b[1] * share]
}
#[inline(always)]
fn sub(a: V2, b: V2) -> V2 {
    [a[0] - b[0], a[1] - b[1]]
}
#[inline(always)]
fn dot(a: V2, b: V2) -> f64 {
    a[0] * b[0] + a[1] * b[1]
}
#[inline(always)]
fn far(a: V2, b: V2) -> f64 {
    let d = sub(a, b);
    sqrt(dot(d, d))
}
#[inline(always)]
fn toward(from: V2, to: V2, or: V2) -> V2 {
    let d = sub(to, from);
    let long = sqrt(dot(d, d));
    if long < 1.0e-6 {
        or
    } else {
        [d[0] / long, d[1] / long]
    }
}
#[inline(always)]
fn tilted(d: V2, by: f64) -> V2 {
    let (cos, sin) = (1.0 - by * by / 2.0, by - by * by * by / 6.0);
    [d[0] * cos - d[1] * sin, d[0] * sin + d[1] * cos]
}
#[inline(never)]
fn bearing(x: f64, y: f64) -> f64 {
    let (ax, ay) = (abs(x), abs(y));
    let (small, large) = if ay <= ax { (ay, ax) } else { (ax, ay) };
    if large == 0.0 {
        return 0.0;
    }
    let mut z = small / large;
    let folds = z > 0.414_213_562_373_095_03;
    if folds {
        z = (z - 1.0) / (z + 1.0);
    }
    let z2 = z * z;
    let (mut s, mut n) = (1.0 / 33.0, 16);
    while n > 0 {
        n -= 1;
        s = 1.0 / (2 * n + 1) as f64 - z2 * s;
    }
    let deg = z * s * 57.295_779_513_082_32 + if folds { 45.0 } else { 0.0 };
    let deg = if ay <= ax { deg } else { 90.0 - deg };
    let deg = if x < 0.0 { 180.0 - deg } else { deg };
    if y < 0.0 {
        -deg
    } else {
        deg
    }
}
#[inline(always)]
fn mix(mut z: u64) -> u64 {
    z = z.wrapping_add(0x9e3779b97f4a7c15);
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d049bb133111eb);
    z ^ (z >> 31)
}
#[inline(always)]
fn draw(m: &mut Match) -> f64 {
    let h = mix(mix(m.seed ^ 0x7465_616d) ^ m.drawn as u64);
    m.drawn += 1;
    (h >> 11) as f64 / (1u64 << 53) as f64
}

#[inline(always)]
fn index(i: i32) -> usize {
    i as usize & 31
}
#[inline(always)]
fn side_of(i: usize) -> i32 {
    if i < N {
        1
    } else {
        2
    }
}
#[inline(always)]
fn forward(side: i32) -> f64 {
    if side == 1 {
        1.0
    } else {
        -1.0
    }
}
#[inline(always)]
fn half(table: u32) -> V2 {
    [lf(table + 24) / 2.0, lf(table + 32) / 2.0]
}
#[inline(always)]
fn ground(m: &Match) -> V2 {
    [m.ball.at[0], m.ball.at[1]]
}
#[inline(always)]
fn rolls(m: &Match) -> V2 {
    [m.ball.vel[0], m.ball.vel[1]]
}
#[inline(always)]
fn happens(m: &mut Match, kind: i32, unit: usize, other: i32) -> bool {
    if m.count >= 2 {
        return false;
    }
    m.events[m.count as usize & 1] = Event {
        kind,
        unit: unit as i32,
        other,
        spare: 0,
    };
    m.count += 1;
    true
}

#[inline(never)]
fn nearest(m: &Match, x: f64, y: f64, side: i32, but: i32, from: usize) -> i32 {
    let (mut best, mut least) = (-1, 1.0e9);
    for i in from..ALL {
        if m.units[i].side == side && i as i32 != but && m.units[i].alive != 0 {
            let d = far(m.units[i].at, [x, y]);
            if d < least {
                least = d;
                best = i as i32;
            }
        }
    }
    best
}

#[inline(always)]
fn kick(m: &mut Match, unit: usize, to: V2, speed: f64, lift: f64) {
    let d = toward(ground(m), to, m.dir[unit & 31]);
    m.ball.vel = [d[0] * speed, d[1] * speed, lift];
    m.held = 0;
}

#[inline(never)]
fn pass(m: &mut Match, unit: usize, to: usize, k: i32) {
    if !happens(m, PASS, unit, to as i32) {
        return;
    }
    let (at, runs) = (m.units[to & 31].at, m.vel[to & 31]);
    let time = far(ground(m), at) / 13.0;
    let lead = add(at, runs, time * 0.6);
    let d = far(ground(m), lead);
    let speed = max(LEAST_PASS, sqrt(ARRIVES * ARRIVES + 2.0 * ROLLS * d));
    let speed = speed * (1.0 + PASS_FORCE * (2.0 * draw(m) - 1.0));
    let from = ground(m);
    let strays = tilted(sub(lead, from), PASS_STRAYS * (2.0 * draw(m) - 1.0));
    kick(m, unit, add(from, strays, 1.0), speed, 0.0);
    m.meant = to as i32;
    m.kicked = k;
    m.shot = 0;
}

#[inline(never)]
fn shoot(m: &mut Match, unit: usize, x: f64, y: f64, k: i32) {
    if !happens(m, SHOOT, unit, -1) {
        return;
    }
    let time = far(ground(m), [x, y]) / (SHOT - 1.5);
    let high = 0.15 + 2.35 * draw(m);
    let lift = (high + FALLS / 2.0 * time * time) / max(time, 0.1);
    kick(m, unit, [x, y], SHOT, min(lift, 9.0));
    m.meant = -1;
    m.kicked = k;
    m.shot = 1;
}

#[inline(always)]
fn slides(m: &mut Match, unit: usize, k: i32) {
    let side = m.units[unit & 31].side;
    let holder = m.holder;
    let at = m.units[unit & 31].at;
    let theirs = holder >= 0 && m.units[index(holder)].side != side;
    let left = m.count > 0 && m.events[0].unit == holder && m.events[0].kind != TACKLE;
    if theirs && far(at, m.units[index(holder)].at) < TACKLES_AT + 0.4 {
        let keeper = unit == 0 || unit == N;
        let wins = keeper || draw(m) < TACKLE_WINS[(side - 1) as usize & 1];
        let knocks = !left && !keeper && draw(m) < KNOCKS_LOOSE;
        let kind = if knocks { TOUCH } else { TACKLE };
        if (wins || left) && happens(m, kind, unit, holder) {
            m.held = 0;
            if left {
                m.stunned[unit & 31] = k + STUNNED;
            } else {
                m.stunned[index(holder)] = k + STUNNED / 2;
            }
            if knocks {
                let turn = 2.0 * draw(m) - 1.0;
                let speed = 5.0 + 7.0 * draw(m);
                let across = [-m.dir[unit & 31][1], m.dir[unit & 31][0]];
                let out = toward(
                    [0.0, 0.0],
                    add(m.dir[unit & 31], across, 2.0 * turn),
                    [1.0, 0.0],
                );
                m.ball.vel = [out[0] * speed, out[1] * speed, 0.0];
                m.shot = 0;
                m.meant = -1;
            }
            return;
        }
        m.stunned[unit & 31] = k + STUNNED;
    }
}

#[inline(always)]
fn pressure(m: &Match, unit: usize) -> f64 {
    let at = m.units[unit & 31].at;
    let by = nearest(m, at[0], at[1], 3 - m.units[unit & 31].side, -1, 0);
    if by < 0 {
        1.0e9
    } else {
        far(at, m.units[index(by)].at)
    }
}

#[inline(always)]
fn carries_to(m: &Match, unit: usize, goal: V2) -> V2 {
    let (at, side) = (m.units[unit & 31].at, m.units[unit & 31].side);
    let f = toward(at, goal, m.dir[unit & 31]);
    let across = [-f[1], f[0]];
    let mut aside = 0.0;
    for i in 0..ALL {
        if m.units[i].side != side && m.units[i].alive != 0 {
            let d = sub(m.units[i].at, at);
            let (along, off) = (dot(d, f), dot(d, across));
            if along > 0.0 && along < 6.0 && abs(off) < 6.0 {
                let near = (1.0 - along / 6.0) * (1.0 - abs(off) / 6.0);
                aside -= if off < 0.0 { -near } else { near };
            }
        }
    }
    let to = add(at, f, 6.0);
    add(to, across, 6.0 * clamp(aside, -1.0, 1.0))
}

#[inline(never)]
fn plays(m: &mut Match, unit: usize, table: u32, k: i32) {
    let side = m.units[unit & 31].side;
    let at = m.units[unit & 31].at;
    let goal = [forward(side) * half(table)[0], 0.0];
    let to = carries_to(m, unit, goal);
    m.want[unit & 31] = to;
    m.hurry[unit & 31] = 1.0;
    if m.held < THINKS || (m.held - THINKS) % 6 != 0 {
        return;
    }
    let close = far(at, goal);
    if close < SHOOTS_FROM {
        let keeper = m.units[if side == 1 { N } else { 0 }].at;
        let post = lf(table + 40) / 2.0 - 0.9;
        let y = if keeper[1] > 0.0 { -post } else { post };
        let error = (2.0 * draw(m) - 1.0) * SHOT_ERROR;
        let d = tilted(sub([goal[0], y], at), error);
        shoot(m, unit, at[0] + d[0], at[1] + d[1], k);
        return;
    }
    let (units, choice) = (address(&m.units), address(&m.choice));
    let best = unsafe { team_choose(LIB, units, unit as i32, choice) };
    if best < 0 {
        return;
    }
    let gains = close - far(m.units[index(best)].at, goal);
    let pressed = pressure(m, unit) < PRESSED;
    if gains > 4.0 || (pressed && gains > -12.0) || m.held > 240 {
        pass(m, unit, best as usize, k);
    }
}

#[inline(always)]
fn rolled(m: &Match, t: f64) -> V2 {
    let v = rolls(m);
    let speed = sqrt(dot(v, v));
    if speed < 0.01 {
        return ground(m);
    }
    let t = min(t, speed / ROLLS);
    add(ground(m), v, t - ROLLS * t * t / (2.0 * speed))
}

#[inline(never)]
fn meets(m: &Match, unit: usize) -> f64 {
    let at = m.units[unit & 31].at;
    let mut t = 0.0;
    for _ in 0..5 {
        t = max(0.0, far(at, rolled(m, t)) - 0.6) / TOP;
    }
    t
}

#[inline(never)]
fn chase(m: &mut Match, unit: usize) {
    m.want[unit & 31] = rolled(m, meets(m, unit));
    m.hurry[unit & 31] = 1.0;
}

#[inline(always)]
fn offside_line(m: &Match, side: i32) -> f64 {
    let f = forward(side);
    let (mut last, mut second) = (-1.0e9, -1.0e9);
    for i in 0..ALL {
        if m.units[i].side != side {
            let x = f * m.units[i].at[0];
            if x > last {
                second = last;
                last = x;
            } else if x > second {
                second = x;
            }
        }
    }
    max(max(second, f * m.ball.at[0]), 0.0)
}

#[inline(never)]
fn keeps_goal(m: &mut Match, unit: usize, table: u32, k: i32) {
    let side = m.units[unit & 31].side;
    let f = forward(side);
    let goal = [-f * half(table)[0], 0.0];
    let v = rolls(m);
    let comes = -f * v[0];
    let mut at = m.units[unit & 31].at;
    let loose = m.holder < 0 && m.dead < 0;
    let mut dives_to = 1.0e9;
    if loose && m.shot != 0 && comes > 8.0 && k - m.kicked > KEEPER_SEES {
        let time = abs(at[0] - m.ball.at[0]) / comes;
        let y = m.ball.at[1] + v[1] * time;
        if abs(y) < lf(table + 40) / 2.0 + 1.0 {
            let step = KEEPER_DIVES * DT;
            at[1] += clamp(y - at[1], -step, step);
            m.units[unit & 31].at = at;
            dives_to = y;
        }
    }
    let reach = [far(at, ground(m)), m.ball.at[2]];
    if loose && comes > 6.0 && k > m.kicked && reach[0] < KEEPER_REACHES && reach[1] < 2.4 {
        if happens(m, TOUCH, unit, -1) {
            let wide = if m.ball.at[1] < at[1] { -1.0 } else { 1.0 };
            let out = 3.0 + 6.0 * draw(m);
            m.ball.vel = [f * (6.0 * draw(m) - 4.0), wide * out, 1.0];
            m.shot = 0;
            m.meant = -1;
        }
        return;
    }
    if dives_to < 1.0e8 {
        m.want[unit & 31] = [at[0], dives_to];
        return;
    }
    let ball = ground(m);
    let near = far(goal, ball);
    let theirs = m.holder >= 0 && m.units[index(m.holder)].side != side;
    let out = if theirs && near < COMES_OUT {
        near
    } else {
        clamp(near * 0.12, 0.8, 5.0)
    };
    m.want[unit & 31] = add(goal, toward(goal, ball, [f, 0.0]), out);
    m.hurry[unit & 31] = 1.0;
}

#[inline(always)]
fn stays(m: &Match, unit: usize) -> bool {
    m.stands != 0 && m.units[unit & 31].side == 2
}

#[inline(never)]
fn plans(m: &mut Match, table: u32, k: i32) {
    let (units, ball) = (address(&m.units), address(&m.ball));
    for side in 1..3 {
        let holds = m.holder >= 0 && m.units[index(m.holder)].side == side;
        let last = li(LIB + 24);
        let ours = holds || (m.holder < 0 && last >= 0 && m.units[index(last)].side == side);
        let first = if side == 1 { 0 } else { N };
        if k % 10 == 0 {
            let out = address(&m.shape) + 16 * first as u32;
            unsafe { team_shape(LIB, side, !ours as i32, ball, out) };
        }
        if k % 20 == 5 * side || m.presser[(side - 1) as usize & 1] < 0 {
            let p = unsafe { team_mark(LIB, units, side, ball, address(&m.marks)) };
            m.presser[(side - 1) as usize & 1] = p;
        }
        let line = offside_line(m, side);
        let f = forward(side);
        for i in first..first + N {
            let i = i & 31;
            let mut to = m.shape[i];
            m.hurry[i] = if far(to, m.units[i].at) > 9.0 {
                1.0
            } else {
                0.7
            };
            let runs = i >= first + 8 && (k / 90 + i as i32) % 4 == 0;
            let holds_at = line + if runs { 0.9 } else { -0.8 };
            if ours && (runs || f * to[0] > holds_at) {
                to[0] = f * min(holds_at, half(table)[0] - 6.0);
            }
            if !ours && i != first {
                let mark = li(address(&m.marks) + 16 + 4 * i as u32);
                if k % 20 >= 5 * side && mark >= 0 && far(m.units[index(mark)].at, to) < 14.0 {
                    let goal = [-f * half(table)[0], 0.0];
                    let theirs = m.units[index(mark)].at;
                    to = add(theirs, toward(theirs, goal, [0.0, 0.0]), 1.8);
                }
            }
            m.want[i] = to;
        }
    }
}

#[inline(never)]
fn thinks(m: &mut Match, table: u32, k: i32) {
    plans(m, table, k);
    let holder = m.holder;
    for side in 1..3 {
        let slot = (side - 1) as usize & 1;
        let first = if side == 1 { 0 } else { N };
        let holds = holder >= 0 && m.units[index(holder)].side == side;
        if !holds && holder >= 0 {
            let p = m.presser[slot];
            if p >= 0 {
                let i = index(p);
                let h = index(holder);
                m.want[i] = add(m.units[h].at, m.vel[h], 0.25);
                m.hurry[i] = 1.0;
            }
            for i in first..first + N {
                let near = far(m.units[i & 31].at, m.units[index(holder)].at) < TACKLES_AT;
                let ready = k >= m.stunned[i & 31] && k >= m.tried && m.held > 10;
                if side == 2 && near && ready && m.stands == 0 {
                    m.tried = k + TACKLE_EVERY;
                    slides(m, i, k);
                }
            }
        }
        if holder < 0 {
            let (mut best, mut least) = (first, 1.0e9);
            for i in first..first + N {
                let t = meets(m, i);
                if t < least {
                    least = t;
                    best = i;
                }
            }
            chase(m, best);
            let meant = m.meant;
            if meant >= 0 && m.units[index(meant)].side == side {
                chase(m, index(meant));
            }
        }
        if holder >= 0 || m.shot != 0 || m.presser[slot] != first as i32 {
            keeps_goal(m, first, table, k);
        }
    }
    if holder >= N as i32 && m.stands == 0 {
        plays(m, holder as usize, table, k);
    } else if holder >= 0 {
        m.hurry[index(holder)] = 0.0;
    }
}

#[inline(never)]
fn takes_control(m: &mut Match, k: i32) {
    let me = m.controlled[0];
    let i = index(me);
    if m.switches != 0 {
        let b = ground(m);
        let to = nearest(m, b[0], b[1], 1, -1, 0);
        if to >= 0 {
            m.controlled[0] = to;
        }
    }
    let tilt = min(1.0, sqrt(dot(m.stick, m.stick)));
    let now = index(m.controlled[0]);
    m.want[now] = add(m.units[now].at, m.stick, 10.0);
    m.hurry[now] = tilt;
    if m.holder == me {
        if m.shoots != 0 {
            shoot(m, i, m.aim[0], m.aim[1], k);
        } else if m.passes_to >= 0 && m.passes_to < N as i32 && m.passes_to != me {
            pass(m, i, m.passes_to as usize, k);
        }
    } else if m.tackles != 0 && k >= m.stunned[i] {
        slides(m, i, k);
    }
}

#[inline(never)]
fn moves(m: &mut Match, table: u32, k: i32) {
    let half = half(table);
    for i in 0..ALL {
        let old = m.units[i].at;
        if stays(m, i) {
            m.vel[i] = [0.0, 0.0];
            continue;
        }
        let left = far(old, m.want[i]);
        let to = toward(old, m.want[i], m.dir[i]);
        let d = m.dir[i];
        let (cos, across) = (dot(d, to), d[0] * to[1] - d[1] * to[0]);
        let still = left < 0.3 || m.hurry[i] < 0.05;
        let look = if still { toward(old, ground(m), d) } else { to };
        let (lcos, lacross) = if still {
            (dot(d, look), d[0] * look[1] - d[1] * look[0])
        } else {
            (cos, across)
        };
        m.dir[i] = if lcos >= TURN_COS {
            look
        } else {
            let s = if lacross < 0.0 { -TURN_SIN } else { TURN_SIN };
            let t = [d[0] * TURN_COS - d[1] * s, d[0] * s + d[1] * TURN_COS];
            toward([0.0, 0.0], t, d)
        };
        let mut speed = TOP * m.hurry[i] * clamp(0.35 + 0.65 * cos, 0.0, 1.0);
        speed = min(speed, left * 4.0);
        if i as i32 == m.holder {
            speed *= CARRIES;
        }
        if k < m.stunned[i] {
            speed *= 0.25;
        }
        if still {
            speed = 0.0;
        }
        let v = m.vel[i];
        let goes = [m.dir[i][0] * speed, m.dir[i][1] * speed];
        m.vel[i] = add(v, sub(goes, v), 0.18);
        m.units[i].at = add(old, m.vel[i], DT);
    }
    for i in 0..ALL {
        for j in i + 1..ALL {
            let d = sub(m.units[j].at, m.units[i].at);
            let near = dot(d, d);
            if near < APART * APART {
                let long = sqrt(near);
                let push = toward([0.0, 0.0], d, [1.0, 0.0]);
                let by = (APART - long) / 2.0;
                if !stays(m, i) && i as i32 != m.taker {
                    m.units[i].at = add(m.units[i].at, push, -by);
                }
                if !stays(m, j) && j as i32 != m.taker {
                    m.units[j].at = add(m.units[j].at, push, by);
                }
            }
        }
    }
    for i in 0..ALL {
        let u = &mut m.units[i];
        u.at = [
            clamp(u.at[0], -half[0] - 2.0, half[0] + 2.0),
            clamp(u.at[1], -half[1] - 2.0, half[1] + 2.0),
        ];
        u.facing = bearing(m.dir[i][0], m.dir[i][1]);
    }
}

#[inline(never)]
fn ball_moves(m: &mut Match, table: u32, k: i32) {
    let r = lf(table + 56);
    let holder = m.holder;
    let left = (0..2).any(|q| (PASS..TACKLE).contains(&m.events[q].kind));
    if holder >= 0 && !left {
        let i = index(holder);
        let at = add(m.units[i].at, m.dir[i], FEET);
        let was = ground(m);
        let to = add(was, sub(at, was), 0.5);
        m.ball.vel = [m.vel[i][0], m.vel[i][1], 0.0];
        m.ball.at = [to[0], to[1], r];
        return;
    }
    let b = &mut m.ball;
    let speed = sqrt(b.vel[0] * b.vel[0] + b.vel[1] * b.vel[1]);
    let flies = b.at[2] > r + 0.02 || b.vel[2] > 0.2;
    let slows = if flies { 1.2 } else { ROLLS } * if m.dead >= 0 { 6.0 } else { 1.0 };
    let kept = if speed > 0.0 {
        max(0.0, speed - slows * DT) / speed
    } else {
        0.0
    };
    b.vel[0] *= kept;
    b.vel[1] *= kept;
    b.vel[2] = if flies { b.vel[2] - FALLS * DT } else { 0.0 };
    for a in 0..3 {
        b.at[a] += b.vel[a] * DT;
    }
    if m.dead >= 0 && m.code == GOAL {
        let (back, side) = (lf(table + 24) / 2.0 + NET - r, lf(table + 40) / 2.0 - r);
        if abs(b.at[0]) > back {
            b.at[0] = if b.at[0] > 0.0 { back } else { -back };
            b.vel = [0.0, 0.0, min(b.vel[2], 0.0)];
        }
        b.at[1] = clamp(b.at[1], -side, side);
    }
    if b.at[2] < r {
        b.at[2] = r;
        b.vel[2] = if b.vel[2] < -1.0 {
            -b.vel[2] * BOUNCES
        } else {
            0.0
        };
    }
    if m.dead >= 0 || k <= m.kicked || m.count >= 2 || m.shot == 0 {
        return;
    }
    for i in 0..ALL {
        let kicker = li(LIB + 24);
        let theirs = m.units[i].side != m.units[index(kicker)].side;
        if theirs && i != 0 && i != N && m.ball.at[2] < 1.7 && !stays(m, i) {
            let d = sub(ground(m), m.units[i].at);
            if dot(d, d) < BLOCKS * BLOCKS && happens(m, TOUCH, i, -1) {
                let out = toward([0.0, 0.0], d, [1.0, 0.0]);
                let speed = 4.0 + 4.0 * draw(m);
                m.ball.vel = [out[0] * speed, out[1] * speed, 1.0];
                m.shot = 0;
                return;
            }
        }
    }
}

#[inline(always)]
fn puts(m: &mut Match, i: usize, at: V2, dir: V2) {
    m.units[i & 31].at = at;
    m.dir[i & 31] = dir;
    m.vel[i & 31] = [0.0, 0.0];
    m.units[i & 31].facing = bearing(dir[0], dir[1]);
}

#[inline(never)]
fn lines_up(m: &mut Match, table: u32, to: i32) {
    for i in 0..ALL {
        if stays(m, i) && m.over == 0 && m.drawn > 0 {
            continue;
        }
        let side = side_of(i);
        let f = forward(side);
        let slot = table + 144 + 80 * (i - if side == 1 { 0 } else { N }) as u32;
        let home = [min(lf(slot + 16), -1.0), lf(slot + 24)];
        let mut at = [f * home[0], f * home[1]];
        let near = sqrt(dot(at, at));
        if side != to && near < 9.6 {
            at = if near < 0.5 {
                [-f * -9.6, 0.0]
            } else {
                [at[0] * 9.6 / near, at[1] * 9.6 / near]
            };
            at[0] = f * min(f * at[0], -1.0);
        }
        puts(m, i, at, [f, 0.0]);
        m.stunned[i] = 0;
    }
    m.drawn += 1;
}

#[inline(never)]
fn restarts(m: &mut Match, table: u32, k: i32) {
    let to = li(LIB + 64);
    let waited = k - m.dead;
    if to == 0 {
        return;
    }
    let spot = [lf(LIB + 88), lf(LIB + 96)];
    let centre = m.code == 0 || m.code == GOAL || m.code == PERIOD;
    let r = lf(table + 56);
    if centre {
        let cut = if m.code == 0 { 0 } else { 120 };
        if waited < cut {
            return;
        }
        if waited == cut {
            if m.code != 0 {
                lines_up(m, table, to);
            }
            m.taker = nearest(m, spot[0], spot[1], to, -1, 0);
            let f = forward(to);
            puts(m, index(m.taker), [-f * FEET, 0.0], [f, 0.0]);
            m.ball.at = [0.0, 0.0, r];
            m.ball.vel = [0.0, 0.0, 0.0];
        }
        if waited < cut + 45 {
            return;
        }
    } else {
        let into = toward(spot, [spot[0] * 0.6, 0.0], [forward(to), 0.0]);
        if waited == 1 {
            let keeper = if to == 1 { 0 } else { N as i32 };
            m.taker = if m.code == GOAL_KICK {
                keeper
            } else {
                nearest(m, spot[0], spot[1], to, keeper, 0)
            };
        }
        if waited < 30 {
            return;
        }
        m.ball.at = [spot[0], spot[1], r];
        m.ball.vel = [0.0, 0.0, 0.0];
        let t = index(m.taker);
        let stand = add(spot, into, -FEET);
        m.want[t] = stand;
        m.hurry[t] = 1.0;
        let there = far(m.units[t].at, stand) < 0.4;
        if !(there && waited > 60) && waited < 240 {
            return;
        }
        puts(m, t, stand, into);
    }
    let taker = m.taker;
    if happens(m, RESTART, index(taker), -1) {
        m.controlled[(to - 1) as usize & 1] = taker;
        m.held = 0;
        m.meant = -1;
        m.shot = 0;
    }
}

#[inline(always)]
fn clears_off(m: &mut Match) {
    let to = li(LIB + 64);
    let spot = [lf(LIB + 88), lf(LIB + 96)];
    for i in 0..ALL {
        if to != 0 && m.units[i].side != to && far(m.want[i], spot) < CLEARS {
            m.want[i] = add(spot, toward(spot, m.want[i], [-forward(to), 0.0]), CLEARS);
        }
    }
}

#[inline(always)]
fn reads(m: &mut Match, pad: u32, to: u32, aim: u32) {
    m.passes_to = -1;
    m.shoots = 0;
    m.tackles = 0;
    m.switches = 0;
    for q in 0..min(li(pad) as f64, 16.0) as u32 {
        let e = pad + 8 + 24 * q;
        let (tag, of) = (li(e + 8), li(e + 12));
        if tag == 1 && of == 0 {
            m.stick = [li(e + 16) as f64 / 64.0, li(e + 20) as f64 / 64.0];
        } else if tag == 0 && of == 4 {
            m.tackles = 1;
        } else if tag == 0 && of == 3 {
            m.switches = 1;
        } else if (tag == 0 || tag == 3) && (of < 3 || of == 5) {
            let key = 1 << ((of + 1) % 6);
            m.keys = if tag == 0 {
                m.keys | key
            } else {
                m.keys & !key
            };
            let held = |a: i32, b: i32| ((m.keys >> a & 1) - (m.keys >> b & 1)) as f64;
            m.stick = [held(3, 2), held(1, 0)];
        }
    }
    let n = li(to);
    if n > 0 {
        m.passes_to = lf(to + 8 + 16 * (n as u32 - 1) + 8) as i32;
    }
    for q in 0..min(li(aim) as f64, 16.0) as u32 {
        let e = aim + 8 + 2312 * q + 8;
        if li(e) & 0xff == 0 && li(e) >> 24 & 2 != 0 {
            m.aim = [lf(e + 8), lf(e + 24)];
            m.shoots = 1;
        }
    }
}

#[inline(always)]
fn row(at: u32, n: &mut i32, action: i32, a: i32) {
    let e = at + 12 * *n as u32;
    si(e, action);
    si(e + 4, a);
    si(e + 8, 0);
    *n += 1;
}

#[inline(never)]
fn lists(m: &Match, at: u32, k: i32) -> i32 {
    let mut n = 0;
    if m.over != 0 {
        return 0;
    }
    let me = m.controlled[0];
    row(at, &mut n, 0, 0);
    if m.holder == me {
        for i in 0..N {
            if i as i32 != me {
                row(at, &mut n, 1, i as i32);
            }
        }
        row(at, &mut n, 2, 0);
        return n;
    }
    let h = m.holder;
    let mine = m.units[index(me)].at;
    if h >= N as i32 && k >= m.stunned[index(me)] && far(m.units[index(h)].at, mine) < TACKLES_AT {
        row(at, &mut n, 3, 0);
    }
    if nearest(m, m.ball.at[0], m.ball.at[1], 1, -1, 0) != me {
        row(at, &mut n, 4, 0);
    }
    n
}

#[inline(always)]
fn post_goal(m: &mut Match, table: u32, was: f64, k: i32) -> bool {
    let (half, b) = (half(table), m.ball.at);
    let post = lf(table + 40) / 2.0;
    let past = abs(b[0]) > half[0] + lf(table + 56) && abs(was) <= half[0] + lf(table + 56);
    let wide = abs(b[1]) >= post - 0.11 && abs(b[1]) < post + 2.0;
    if m.post == 0 || !past || !wide || b[2] > lf(table + 48) {
        return false;
    }
    let attacks = if b[0] > 0.0 { 0 } else { 1 };
    si(LIB + 72 + 4 * attacks, li(LIB + 72 + 4 * attacks) + 1);
    si(LIB + 44, GOAL);
    si(LIB + 40, k);
    si(LIB + 64, 2 - attacks as i32);
    sf(LIB + 88, 0.0);
    sf(LIB + 96, 0.0);
    true
}

#[no_mangle]
pub unsafe extern "C" fn match_init(table: u32, seed: u64) {
    let m = game();
    let fixture = table + 144 + 80 * li(table + 8) as u32 + 4;
    m.seed = seed;
    m.stands = li(fixture);
    m.post = li(fixture + 4);
    (LIB as usize as *mut u64).add(1).write(seed);
    team_init(LIB, table, RATE);
    for i in 0..32 {
        m.units[i].side = side_of(i);
        m.units[i].alive = (i < ALL) as i32;
    }
    lines_up(m, table, 1);
    m.holder = -1;
    m.meant = -1;
    m.taker = -1;
    m.presser = [-1, -1];
    m.controlled = [9, N as i32 + 9];
    m.ball.at = [0.0, 0.0, lf(table + 56)];
}

#[no_mangle]
pub unsafe extern "C" fn match_step(table: u32, reads_at: u32, out: u32, k: i32) {
    let m = game();
    reads(m, reads_at, reads_at + 392, reads_at + 656);
    m.count = 0;
    m.events[0].kind = 0;
    m.events[1].kind = 0;
    m.events[0].unit = -1;
    m.events[1].unit = -1;
    m.events[0].other = -1;
    m.events[1].other = -1;
    let (mut call, mut had) = (0, -1);
    if m.over == 0 {
        plans_step(m, table, k);
        let was = m.ball.at[0];
        moves(m, table, k);
        ball_moves(m, table, k);
        let (units, ball, events) = (address(&m.units), address(&m.ball), address(&m.events));
        let before = m.holder;
        m.holder = team_ball(LIB, units, ball, events, k);
        had = m.holder;
        call = team_referee(LIB, units, ball, events, k);
        if call != 0 && call != GOAL && call != PERIOD && post_goal(m, table, was, k) {
            call = GOAL;
        }
        if call != 0 {
            m.dead = k;
            m.code = call;
            m.holder = -1;
            m.taker = -1;
            m.shot = 0;
            m.meant = -1;
            m.over = (li(LIB + 64) == 0) as i32;
        } else if li(LIB + 32) == 0 {
            m.dead = -1;
        }
        m.held = if m.holder >= 0 && m.holder == before {
            m.held + 1
        } else {
            0
        };
        if m.holder >= 0 {
            let side = m.units[index(m.holder)].side;
            m.controlled[(side - 1) as usize & 1] = m.holder;
            m.meant = -1;
            m.taker = -1;
        }
    }
    m.score = [li(LIB + 72), li(LIB + 76)];
    m.view = add(m.view, sub([m.ball.at[0], m.ball.at[1]], m.view), FOLLOWS);
    writes(m, out, call, had);
    si(out + 1008, lists(m, out + 824, k));
}

#[inline(always)]
fn plans_step(m: &mut Match, table: u32, k: i32) {
    thinks(m, table, k);
    if m.dead >= 0 {
        clears_off(m);
        restarts(m, table, k);
    }
    if m.taker != m.controlled[0] || m.dead < 0 {
        takes_control(m, k);
    }
}

#[inline(always)]
fn writes(m: &Match, out: u32, call: i32, had: i32) {
    for i in 0..ALL {
        let at = out + 24 * i as u32;
        sf(at, m.units[i].at[0]);
        sf(at + 8, 0.0);
        sf(at + 16, m.units[i].at[1]);
        si(out + 528 + 4 * i as u32, m.units[i].side);
        si(out + 616 + 4 * i as u32, m.units[i].alive);
    }
    let b = &m.ball;
    for (at, v) in [(704, &b.at), (728, &b.vel)] {
        sf(out + at, v[0]);
        sf(out + at + 8, v[2]);
        sf(out + at + 16, v[1]);
    }
    si(out + 752, had);
    for q in 0..2 {
        let at = out + 760 + 16 * q as u32;
        si(at, m.events[q].kind);
        si(at + 4, m.events[q].unit);
        si(at + 8, m.events[q].other);
        si(at + 12, 0);
    }
    si(out + 792, call);
    si(out + 800, m.controlled[0]);
    si(out + 804, m.controlled[1]);
    si(out + 808, m.score[0]);
    si(out + 812, m.score[1]);
    si(out + 816, m.over);
    let mine = m.units[index(m.controlled[0])].at;
    sf(out + YOU, mine[0]);
    sf(out + YOU + 8, mine[1]);
    sf(out + DRAWN, m.ball.at[0]);
    sf(out + DRAWN + 8, m.ball.at[2]);
    sf(out + DRAWN + 16, m.ball.at[1]);
    sf(out + VIEW, m.view[0]);
    sf(out + VIEW + 8, m.view[1]);
    si(out + SHOWN, if m.dead >= 0 { m.code } else { 0 });
    let mut i = 0;
    while i < N {
        let at = m.units[index(i as i32)].at;
        sf(out + TAGS + 16 * i as u32, at[0]);
        sf(out + TAGS + 8 + 16 * i as u32, at[1]);
        i += 1;
    }
}
