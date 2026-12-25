#![cfg_attr(target_arch = "wasm32", no_std)]
#![allow(
    unexpected_cfgs,
    dead_code,
    clippy::missing_safety_doc,
    clippy::too_many_arguments
)]

#[cfg(target_arch = "wasm32")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

mod body;
mod layout;
mod maths;

use body::*;
use layout::*;
use maths::*;

const FLICKS: f64 = 705_600_000.0;
const HARD: f64 = 8.0;
const SHORT_OF_LINE: f64 = 0.2;
const STARTS_AT: f64 = 0.2;
const STANDS_BELOW: f64 = 0.05;
const SLOW: f64 = 0.1;
const AT_STOP: f64 = 0.6;
const CHANGE_S: f64 = 2.5;
const CHANGE_LEAST: f64 = 12.0;
const CHANGE_MOST: f64 = 35.0;
const CHANGE_CLEAR: f64 = 3.0;
const CHANGE_FROM: f64 = 2.0;
const CHANGE_AGAIN: f64 = 40.0;
const CHANGE_BRAKES: f64 = 2.0;
const CHANGE_GAIN: f64 = 0.3;
const POLITE: f64 = 0.2;
const TAKES_ANY_TURN: f64 = 30.0;
const ASKS_S: f64 = 2.5;
const ASKS_M: f64 = 8.0;
const MOVING: f64 = 2.0;
const CLOSE: f64 = 2.0;
const NEVER: f64 = f64::INFINITY;

#[derive(Clone, Copy)]
struct World {
    s: u32,
    g: u32,
    lanes: u32,
    paths: u32,
    dt: f64,
    path_at: u32,
    point_at: u32,
    bar_at: u32,
    class_at: u32,
    kept_at: u32,
    vehicle_at: u32,
    light_at: u32,
}

#[derive(Clone, Copy)]
struct Out {
    pos: u32,
    heading: u32,
    speed: u32,
    class: u32,
    state: u32,
    lane: u32,
    alive: u32,
}

impl Out {
    #[inline(always)]
    fn of(g: u32, o: u32) -> Out {
        let at = |i: u32| o + l32(g + T_OUT + 4 * i);
        Out {
            pos: at(0),
            heading: at(1),
            speed: at(2),
            class: at(3),
            state: at(4),
            lane: at(5),
            alive: at(6),
        }
    }
}

impl World {
    #[inline(always)]
    fn of(s: u32) -> World {
        let g = l32(s + S_TABLE);
        World {
            s,
            g,
            lanes: l32(g + T_LANES),
            paths: l32(g + T_LANES) + l32(g + T_CONNECTORS),
            dt: lf(g + T_DT),
            path_at: g + l32(g + T_PATHS),
            point_at: g + l32(g + T_POINTS),
            bar_at: g + l32(g + T_BARS),
            class_at: g + l32(g + T_CLASSES),
            kept_at: l32(s + S_PATHS),
            vehicle_at: l32(s + S_VEHICLES),
            light_at: l32(s + S_LIGHTS),
        }
    }
    #[inline(always)]
    fn path(&self, p: u32) -> u32 {
        self.path_at + PATH * p
    }
    #[inline(always)]
    fn kept(&self, p: u32) -> u32 {
        self.kept_at + KEPT * p
    }
    #[inline(always)]
    fn vehicle(&self, n: i32) -> u32 {
        self.vehicle_at + VEHICLE * (n as u32 >> 1)
    }
    #[inline(always)]
    fn link(&self, n: i32) -> u32 {
        self.vehicle_at + VEHICLE * (n as u32 >> 1) + LINK * (n as u32 & 1)
    }
    #[inline(always)]
    fn class(&self, v: u32) -> u32 {
        self.class_at + CLASS * l32(v + V_CLASS)
    }
    #[inline(always)]
    fn takes(&self, v: u32) -> f64 {
        lf(v + V_LENGTH) + lf(self.class(v) + C_GAP)
    }
    #[inline(always)]
    fn rear(&self, n: i32) -> f64 {
        let v = self.vehicle(n);
        lf(self.link(n) + N_S) - lf(v + V_LONG) - lf(v + V_SLANT)
    }

    #[inline(always)]
    fn unlink(&self, n: i32) {
        let a = self.link(n);
        let k = self.kept(l32(a + N_PATH));
        let (ahead, behind) = (li(a + N_AHEAD), li(a + N_BEHIND));
        if ahead >= 0 {
            si(self.link(ahead) + N_BEHIND, behind);
        } else {
            si(k + K_HEAD, behind);
        }
        if behind >= 0 {
            si(self.link(behind) + N_AHEAD, ahead);
        } else {
            si(k + K_TAIL, ahead);
        }
    }
    #[inline(always)]
    fn insert(&self, n: i32, p: u32, x: f64, ahead: i32, behind: i32) {
        let a = self.link(n);
        let k = self.kept(p);
        sf(a + N_S, x);
        s32(a + N_PATH, p);
        si(a + N_AHEAD, ahead);
        si(a + N_BEHIND, behind);
        if ahead >= 0 {
            si(self.link(ahead) + N_BEHIND, n);
        } else {
            si(k + K_HEAD, n);
        }
        if behind >= 0 {
            si(self.link(behind) + N_AHEAD, n);
        } else {
            si(k + K_TAIL, n);
        }
    }
    #[inline(always)]
    fn append(&self, n: i32, p: u32, x: f64) {
        self.insert(n, p, x, li(self.kept(p) + K_TAIL), -1);
    }

    #[inline(always)]
    fn last_rear(&self, connector: u32) -> f64 {
        let k = self.kept(connector);
        let n = li(k + K_LAST);
        if n < 0 {
            return NEVER;
        }
        let v = self.vehicle(n);
        if l32(v + V_ALIVE) == 0 || l32(v + V_UID) != l32(k + K_UID) {
            return NEVER;
        }
        lf(v + V_ODO) - lf(k + K_ODO) - lf(v + V_LONG)
    }
    #[inline(always)]
    fn last_end(&self, connector: u32) -> f64 {
        let rear = self.last_rear(connector);
        if rear == NEVER {
            return NEVER;
        }
        rear - lf(self.vehicle(li(self.kept(connector) + K_LAST)) + V_SLANT)
    }
    #[inline(always)]
    fn end_on(&self, lane: u32) -> f64 {
        let tail = li(self.kept(lane) + K_TAIL);
        if tail >= 0 {
            return self.rear(tail);
        }
        let p = self.path(lane);
        let mut rear = NEVER;
        let mut i = 0;
        while i < l32(p + P_OUTS) {
            rear = min(rear, self.last_end(l32(p + P_OUT) + i));
            i += 1;
        }
        if rear < 0.0 {
            lf(p + P_LENGTH) + rear
        } else {
            NEVER
        }
    }

    #[cfg(not(roads_ignores_red))]
    #[inline(always)]
    fn light(&self, connector: u32) -> i32 {
        let p = self.path(connector);
        let green = l32(p + P_GREEN);
        if green == 0 {
            return GREEN;
        }
        let j = self.light_at + LIGHT * l32(p + P_JUNCTION);
        if green >> l32(j + L_PHASE) & 1 == 0 {
            RED
        } else {
            li(j + L_STAGE)
        }
    }
    #[cfg(roads_ignores_red)]
    #[inline(always)]
    fn light(&self, _: u32) -> i32 {
        GREEN
    }

    #[inline(always)]
    fn connector_for(&self, lane: u32, turn: i32) -> i32 {
        let p = self.path(lane);
        let from = l32(p + P_OUT);
        let mut i = 0;
        while i < l32(p + P_OUTS) {
            if li(self.path(from + i) + P_OF) == turn {
                return (from + i) as i32;
            }
            i += 1;
        }
        -1
    }

    #[inline(always)]
    fn point(&self, p: u32, i: u32) -> u32 {
        self.point_at + POINT * (l32(self.path(p) + P_POINT) + i)
    }
    #[inline(always)]
    fn long(&self, p: u32, i: u32) -> f64 {
        let a = self.point(p, i);
        lf(a + POINT + Q_S) - lf(a + Q_S)
    }
    #[inline(always)]
    fn across(&self, p: u32, i: u32, x: f64, q: u32) -> f64 {
        let share = (x - lf(self.point(p, i) + Q_S)) / self.long(p, i);
        lf(self.point(q, i) + Q_S) + share * self.long(q, i)
    }

    #[inline(always)]
    fn bend(&self, p: u32, i: u32, x: f64, brakes: f64) -> f64 {
        let next = self.point(p, i + 1);
        let most = lf(next + Q_SPEED);
        most * most + 2.0 * brakes * max(lf(next + Q_S) - x, 0.0)
    }
    #[inline(always)]
    fn stop_on(&self, v: u32, lane: u32) -> u32 {
        self.stop(li(v + V_ROUTE), l32(v + V_STOP), lane)
    }
    #[inline(always)]
    fn stop(&self, route: i32, i: u32, lane: u32) -> u32 {
        if cfg!(roads_no_dwell) || route < 0 {
            return 0;
        }
        let r = self.g + l32(self.g + T_ROUTE) + ROUTE * route as u32;
        let stop = self.g + l32(self.g + T_STOPS) + STOP * (l32(r + 8) + i);
        if i < l32(r + 12) && l32(stop) == lane {
            stop
        } else {
            0
        }
    }

    #[inline(always)]
    fn moves(&self, edge: u32) -> (u32, u32) {
        let e = self.g + l32(self.g + T_EDGES) + EDGE * edge;
        (l32(e + 8), l32(e + 12))
    }
    #[inline(always)]
    fn upto(&self, turn: u32) -> f64 {
        lf(self.g + l32(self.g + T_MOVES) + MOVE * turn)
    }
    #[inline(always)]
    fn turn(&self, edge: u32, u: f64) -> i32 {
        let (from, n) = self.moves(edge);
        let mut i = 0;
        while i < n {
            if u < self.upto(from + i) {
                return (from + i) as i32;
            }
            i += 1;
        }
        from as i32 + n as i32 - 1
    }
    #[inline(always)]
    fn choose(&self, v: u32, lane: u32) {
        let p = self.path(lane);
        s32(v + V_GRANTED, 0);
        sf(v + V_KEY, -1.0);
        if li(p + P_JUNCTION) < 0 {
            si(v + V_CONNECTOR, -1);
            si(v + V_MOVE, -1);
            return;
        }
        let route = li(v + V_ROUTE);
        if route >= 0 {
            let r = self.g + l32(self.g + T_ROUTE) + ROUTE * route as u32;
            let hop = l32(v + V_HOP);
            let c = l32(self.g + l32(self.g + T_HOPS) + 4 * (l32(r) + hop));
            s32(v + V_HOP, hop + 1);
            si(v + V_CONNECTOR, c as i32);
            si(v + V_MOVE, li(self.path(c) + P_OF));
            return;
        }
        let turn = self.turn(l32(p + P_OF), drawn(v + V_RNG));
        si(v + V_MOVE, turn);
        si(v + V_CONNECTOR, self.connector_for(lane, turn));
    }
    #[inline(always)]
    fn choose_from(&self, v: u32, lane: u32) {
        let p = self.path(lane);
        let (from, n) = (l32(p + P_OUT), l32(p + P_OUTS));
        let (first, _) = self.moves(l32(p + P_OF));
        let mut total = 0.0;
        let mut i = 0;
        while i < n {
            total += self.share(first, li(self.path(from + i) + P_OF) as u32);
            i += 1;
        }
        let mut u = drawn(v + V_RNG) * total;
        let mut i = 0;
        while i + 1 < n {
            u -= self.share(first, li(self.path(from + i) + P_OF) as u32);
            if u < 0.0 {
                break;
            }
            i += 1;
        }
        si(v + V_CONNECTOR, (from + i) as i32);
        si(v + V_MOVE, li(self.path(from + i) + P_OF));
    }
    #[inline(always)]
    fn share(&self, first: u32, turn: u32) -> f64 {
        let before = if turn > first {
            self.upto(turn - 1)
        } else {
            0.0
        };
        self.upto(turn) - before
    }
}

#[no_mangle]
pub extern "C" fn graph(s: u32, g: u32) {
    let (entries, routes) = (l32(g + T_ENTRIES), l32(g + T_ROUTES));
    let (junctions, most) = (l32(g + T_JUNCTIONS), l32(g + T_MOST));
    let paths = l32(g + T_LANES) + l32(g + T_CONNECTORS);
    s32(s + S_TABLE, g);
    let mut at = s + S_HEAD;
    s32(s + S_PATHS, at);
    let mut p = 0;
    while p < paths {
        let k = at + KEPT * p;
        si(k + K_HEAD, -1);
        si(k + K_TAIL, -1);
        si(k + K_LAST, -1);
        si(k + K_ASKS, -1);
        p += 1;
    }
    at += KEPT * paths;
    s32(s + S_LIGHTS, at);
    at += LIGHT * junctions;
    s32(s + S_ENTRIES, at);
    let mut e = 0;
    while e < entries {
        let entry = g + l32(g + T_ENTRY) + ENTRY * e;
        sf(
            at + KEPT_ENTRY * e,
            waits(l64(g + T_SEED), l32(entry + 12), 0),
        );
        e += 1;
    }
    at += KEPT_ENTRY * entries;
    s32(s + S_ROUTES, at);
    at += KEPT_ROUTE * routes;
    s32(s + S_RING, at);
    let mut i = 0;
    while i < most {
        s32(at + 4 * i, i);
        i += 1;
    }
    at += 4 * most;
    s32(s + S_VEHICLES, (at + 7) & !7);
    s32(s + S_FREES, most);
}

#[inline(always)]
fn waits(seed: u64, key: u32, n: u32) -> f64 {
    let z = mix(mix(mix(seed) ^ key as u64) ^ n as u64);
    let u = ((z >> 11) as f64 + 0.5) / (1u64 << 53) as f64;
    -ln(u)
}

#[inline(never)]
fn signals(s: u32) {
    let g = l32(s + S_TABLE);
    let now = max_i(l64(s + S_STEP) as i64, 0) * l64(g + T_STEP) as i64;
    let mut j = 0;
    while j < l32(g + T_JUNCTIONS) {
        let a = g + l32(g + T_JUNCTION) + JUNCTION * j;
        let k = l32(s + S_LIGHTS) + LIGHT * j;
        let (from, n) = (l32(a), l32(a + 4));
        if n > 0 {
            let into = rem(now, l64(a + 8) as i64);
            let phase = |i: u32| g + l32(g + T_PHASES) + PHASE * (from + i);
            let mut i = 0;
            while i + 1 < n && into >= l64(phase(i) + 16) as i64 {
                i += 1;
            }
            let amber = l64(phase(i) + 8) as i64;
            s32(k + L_PHASE, i);
            si(
                k + L_STAGE,
                if into < l64(phase(i)) as i64 {
                    GREEN
                } else if into < amber {
                    AMBER
                } else {
                    RED
                },
            );
            sf(k + L_LEFT, (amber - into) as f64 / FLICKS);
        }
        j += 1;
    }
}

#[inline(always)]
fn seat(w: World, lane: u32, x: f64, speed: f64, class: u32, rng: u64, route: i32) -> i32 {
    let frees = l32(w.s + S_FREES);
    if frees == 0 {
        return -1;
    }
    let most = l32(w.g + T_MOST);
    let free = l32(w.s + S_FREE);
    let slot = l32(l32(w.s + S_RING) + 4 * free);
    s32(w.s + S_FREE, if free + 1 == most { 0 } else { free + 1 });
    s32(w.s + S_FREES, frees - 1);
    let n = (slot * 2) as i32;
    let v = w.vehicle(n);
    let uid = l32(w.s + S_UID) + 1;
    s32(w.s + S_UID, uid);
    s32(w.s + S_ENTERED, l32(w.s + S_ENTERED) + 1);
    s32(v + V_UID, uid);
    s32(v + V_ALIVE, 1);
    s32(v + V_CLASS, class);
    s64(v + V_RNG, rng);
    si(v + V_ROUTE, route);
    s32(v + V_HOP, 0);
    s32(v + V_STOP, 0);
    s32(v + V_DWELL, 0);
    s32(v + V_SEGMENT, 0);
    s64(v + V_TRAIL, u64::MAX);
    s64(v + V_TRAIL + 8, u64::MAX);
    sf(v + V_V, speed);
    sf(v + V_NEXT, speed);
    sf(v + V_ODO, 0.0);
    sf(v + V_LENGTH, lf(w.class_at + CLASS * class + C_LENGTH));
    s32(v + V_ASIDE, 0);
    sf(v + V_SIDE_FROM, 0.0);
    si(v + V_PARTED + D_NODE, -1);
    si(v + V_PARTED + PARTED + D_NODE, -1);
    s32(v + V_STAMP, 0);
    let k = w.kept(lane);
    let mut ahead = li(k + K_TAIL);
    let mut behind = -1;
    while ahead >= 0 && lf(w.link(ahead) + N_S) < x {
        behind = ahead;
        ahead = li(w.link(ahead) + N_AHEAD);
    }
    w.insert(n, lane, x, ahead, behind);
    pose(w, n, v, lane, x);
    sf(k + K_HELD, lf(k + K_HELD) + w.takes(v));
    w.choose(v, lane);
    n
}

#[no_mangle]
pub extern "C" fn vehicle(s: u32, lane: u32, before: f64, speed: f64, class: u32) {
    let w = World::of(s);
    let x = lf(w.path(lane) + P_LENGTH) - before;
    let rng = mix(mix(l64(w.g + T_SEED)) ^ l32(s + S_UID) as u64);
    seat(w, lane, x, speed, class, rng, -1);
}

#[inline(always)]
fn place(w: World, lane: u32, class: u32, rng: u64, route: i32) -> bool {
    let c = w.class_at + CLASS * class;
    let (length, gap) = (lf(c + C_LENGTH), lf(c + C_GAP));
    let p = w.path(lane);
    let room = w.end_on(lane) - length - gap;
    if room < 1.0 {
        return false;
    }
    let bend = w.bend(lane, segment(w, lane, length, 0), length, lf(c + C_B));
    let most = min(lf(p + P_SPEED) * lf(c + C_SPEED), sqrt(bend));
    let mut speed = min(most, room / lf(c + C_HEADWAY));
    let stop = w.stop(route, 0, lane);
    if stop > 0 || li(p + P_JUNCTION) >= 0 {
        let to = if stop > 0 { stop + 8 } else { p + P_LENGTH };
        let room = max(lf(to) - length, 0.0);
        speed = min(speed, sqrt(2.0 * lf(c + C_B) * room));
    }
    seat(w, lane, length, speed, class, rng, route) >= 0
}

#[inline(always)]
fn enter(w: World, entry: u32, count: u32) -> bool {
    let edge = w.g + l32(w.g + T_EDGES) + EDGE * l32(entry);
    let rng = mix(mix(mix(!l64(w.g + T_SEED)) ^ l32(entry + 12) as u64) ^ count as u64);
    let turning = l32(edge + 12) > 0;
    let turn = if turning {
        w.turn(l32(entry), fraction(mix(rng.wrapping_add(GOLDEN))))
    } else {
        -1
    };
    let mut best = -1;
    let mut most = -1.0;
    let mut i = 0;
    while i < l32(edge + 4) {
        let lane = l32(edge) + i;
        if !turning || w.connector_for(lane, turn) >= 0 {
            let room = w.end_on(lane);
            if room > most {
                best = lane as i32;
                most = room;
            }
        }
        i += 1;
    }
    best >= 0 && place(w, best as u32, l32(entry + 24), rng, -1)
}

#[inline(never)]
fn arrivals(s: u32) {
    let w = World::of(s);
    let g = w.g;
    let now = l64(s + S_STEP) as f64 * w.dt;
    let mut r = 0;
    while r < l32(g + T_ROUTES) {
        let route = g + l32(g + T_ROUTE) + ROUTE * r;
        let k = l32(s + S_ROUTES) + KEPT_ROUTE * r;
        let (n, times) = (l32(k), l32(route + 28));
        let headway = lf(route + 32);
        let due = if headway > 0.0 {
            n as f64 * headway
        } else if n < times {
            lf(g + l32(g + T_TIMES) + 8 * (l32(route + 24) + n))
        } else {
            NEVER
        };
        if now >= due - 1e-9 {
            s32(k, n + 1);
            s32(k + 4, l32(k + 4) + 1);
        }
        if l32(k + 4) > 0 {
            if place(w, l32(route + 16), l32(route + 20), 0, r as i32) {
                s32(k + 4, l32(k + 4) - 1);
            }
        }
        r += 1;
    }
    let mut e = 0;
    while e < l32(g + T_ENTRIES) {
        let entry = g + l32(g + T_ENTRY) + ENTRY * e;
        let k = l32(s + S_ENTRIES) + KEPT_ENTRY * e;
        let quarter = (now / lf(entry + 16)) as u32;
        let rate = if quarter < l32(entry + 8) {
            lf(g + l32(g + T_RATES) + 8 * (l32(entry + 4) + quarter))
        } else {
            0.0
        };
        let mut waiting = l32(k + 8);
        let mut need = lf(k) - rate * w.dt;
        let mut entered = l32(k + 12);
        while need <= 0.0 {
            waiting += 1;
            need += waits(l64(g + T_SEED), l32(entry + 12), entered + waiting);
        }
        sf(k, need);
        if waiting > 0 && enter(w, entry, entered) {
            waiting -= 1;
            entered += 1;
        }
        s32(k + 8, waiting);
        s32(k + 12, entered);
        e += 1;
    }
}

#[inline(always)]
fn give_up(w: World, v: u32) {
    let c = l32(v + V_CONNECTOR);
    let to = w.kept(l32(w.path(c) + P_TO));
    let k = w.kept(c);
    s32(v + V_GRANTED, 0);
    sf(v + V_KEY, -1.0);
    s32(k + K_COMING, l32(k + K_COMING) - 1);
    sf(to + K_INBOUND, lf(to + K_INBOUND) - w.takes(v));
    sf(to + K_HELD, lf(to + K_HELD) - w.takes(v));
}

#[inline(always)]
fn goes_on(w: World, v: u32, to_line: f64) -> bool {
    let c = l32(v + V_CONNECTOR);
    let light = w.light(c);
    if light == GREEN {
        return true;
    }
    let u = lf(v + V_V);
    if u * w.dt + u * u / (2.0 * HARD) > to_line {
        return true;
    }
    if light == RED || u * u <= 2.0 * lf(w.class(v) + C_B) * to_line {
        return false;
    }
    let left = lf(w.light_at + LIGHT * l32(w.path(c) + P_JUNCTION) + L_LEFT);
    u * (left - w.dt) >= to_line
}

#[inline(always)]
fn has_room(w: World, v: u32, lane: u32) -> bool {
    let k = w.kept(lane);
    let takes = w.takes(v);
    let held = lf(k + K_HELD);
    let swept = lf(w.path(lane) + P_SWEPT);
    if held > 0.0 && swept + held + takes > lf(w.path(lane) + P_LENGTH) {
        return false;
    }
    let tail = li(k + K_TAIL);
    tail < 0
        || lf(w.vehicle(tail) + V_V) >= MOVING
        || w.rear(tail) >= swept + lf(k + K_INBOUND) + takes
}

#[inline(never)]
fn grants(s: u32) {
    let w = World::of(s);
    let now = l64(s + S_STEP) as f64 * w.dt;
    let approaches = w.g + l32(w.g + T_APPROACHES);
    let count = l32(w.g + T_APPROACHED);
    let mut i = 0;
    while i < w.lanes {
        sf(w.kept(i) + K_FULL, NEVER);
        i += 1;
    }
    let mut i = 0;
    while i < count {
        let lane = l32(approaches + 4 * i);
        let k = w.kept(lane);
        let length = lf(w.path(lane) + P_LENGTH);
        let mut n = li(k + K_HEAD);
        while n >= 0 && n & 1 == 0 && l32(w.vehicle(n) + V_GRANTED) != 0 {
            let v = w.vehicle(n);
            if !goes_on(w, v, length - lf(w.link(n) + N_S)) {
                give_up(w, v);
                break;
            }
            n = li(w.link(n) + N_BEHIND);
        }
        let mut asks = -1;
        if n >= 0 {
            let mut m = li(w.link(n) + N_BEHIND);
            while m >= 0 && m & 1 == 0 && l32(w.vehicle(m) + V_GRANTED) != 0 {
                give_up(w, w.vehicle(m));
                m = li(w.link(m) + N_BEHIND);
            }
            if n & 1 == 0 {
                let v = w.vehicle(n);
                let to_line = length - lf(w.link(n) + N_S);
                if li(v + V_CONNECTOR) < 0 && to_line < TAKES_ANY_TURN {
                    w.choose_from(v, lane);
                }
                let c = li(v + V_CONNECTOR);
                let u = lf(v + V_V);
                let from = u * u / (2.0 * lf(w.class(v) + C_B)) + ASKS_S * u + ASKS_M;
                if c < 0 || to_line > from || w.stop_on(v, lane) > 0 {
                    sf(v + V_KEY, -1.0);
                } else if w.light(c as u32) == GREEN {
                    if lf(v + V_KEY) < 0.0 {
                        sf(v + V_KEY, now + lf(w.path(c as u32) + P_YIELD));
                    }
                    if l32(v + V_ASIDE) == 0 || li(w.link(n + 1) + N_AHEAD) < 0 {
                        asks = n;
                    }
                }
            }
        }
        si(k + K_ASKS, asks);
        if asks >= 0 {
            let v = w.vehicle(asks);
            let to = l32(w.path(l32(v + V_CONNECTOR)) + P_TO);
            if !has_room(w, v, to) {
                let full = w.kept(to) + K_FULL;
                sf(full, min(lf(full), lf(v + V_KEY)));
            }
        }
        i += 1;
    }
    let mut i = 0;
    while i < count {
        let lane = l32(approaches + 4 * i);
        let n = li(w.kept(lane) + K_ASKS);
        if n >= 0 {
            let v = w.vehicle(n);
            let c = l32(v + V_CONNECTOR);
            if has_room(w, v, l32(w.path(c) + P_TO)) && free(w, n, v, c) {
                let to = w.kept(l32(w.path(c) + P_TO));
                let k = w.kept(c);
                s32(v + V_GRANTED, 1);
                s32(k + K_COMING, l32(k + K_COMING) + 1);
                sf(to + K_INBOUND, lf(to + K_INBOUND) + w.takes(v));
                sf(to + K_HELD, lf(to + K_HELD) + w.takes(v));
            }
        }
        i += 1;
    }
}

#[inline(always)]
fn free(w: World, n: i32, v: u32, c: u32) -> bool {
    let p = w.path(c);
    let from = w.bar_at + BAR * l32(p + P_BAR);
    let key = lf(v + V_KEY);
    let mut parting = 0;
    let mut i = 0;
    while i < l32(p + P_BARS) {
        let b = from + BAR * i;
        let other = l32(b + B_PATH);
        let clear = w.last_rear(other) >= lf(b + B_CLEAR);
        if l32(b + B_PARTS) != 0 {
            if !clear {
                parting += 1;
            }
        } else {
            if !clear || l32(w.kept(other) + K_COMING) > 0 {
                return false;
            }
            let rival = li(w.kept(l32(w.path(other) + P_FROM)) + K_ASKS);
            if rival >= 0 {
                let r = w.vehicle(rival);
                let theirs = lf(r + V_KEY);
                let to = l32(w.path(other) + P_TO);
                if l32(r + V_CONNECTOR) == other
                    && (theirs < key || (theirs == key && rival < n))
                    && (to == l32(p + P_TO) || theirs < lf(w.kept(to) + K_FULL))
                {
                    return false;
                }
            }
        }
        i += 1;
    }
    parting <= 2
}

#[derive(Clone, Copy)]
struct Near {
    ratio: f64,
    room: f64,
}

#[inline(always)]
fn behind(w: World, near: Near, v: u32, gap: f64, lead: f64) -> Near {
    let c = w.class(v);
    let u = lf(v + V_V);
    let least = lf(c + C_GAP);
    let closing = u * lf(c + C_HEADWAY) + u * (u - lead) * lf(c + C_CLOSING);
    let wants = least + max(closing, 0.0);
    Near {
        ratio: max(near.ratio, wants / max(gap, 0.01)),
        room: min(
            near.room,
            gap - least + max(lead * lead / (2.0 * HARD) - 0.5 * lead * w.dt, 0.0),
        ),
    }
}
#[inline(always)]
fn after(w: World, near: Near, v: u32, o: u32, gap: f64) -> Near {
    let gap = if gap < lf(w.class(v) + C_GAP) + CLOSE {
        min(gap, ahead(w, v, o))
    } else {
        gap
    };
    behind(w, near, v, gap, lf(o + V_V))
}
#[inline(always)]
fn before(w: World, near: Near, v: u32, to_line: f64) -> Near {
    let gap = lf(w.class(v) + C_GAP);
    let held = behind(w, near, v, to_line + gap - SHORT_OF_LINE, 0.0);
    Near {
        ratio: held.ratio,
        room: min(near.room, to_line - 0.02),
    }
}

#[inline(always)]
fn wanted(c: u32, u: f64, most: f64, near: Near) -> f64 {
    let q = u / most;
    let q2 = q * q;
    let mut free = 1.0 - q2 * q2;
    let least = -lf(c + C_B) / lf(c + C_A);
    if free < least {
        free = least;
    }
    lf(c + C_A) * (free - near.ratio * near.ratio)
}

#[inline(always)]
fn speed_of(w: World, p: u32, n: i32, ahead: i32) {
    let v = w.vehicle(n);
    let c = w.class(v);
    let x = lf(w.link(n) + N_S);
    let u = lf(v + V_V);
    let path = w.path(p);
    let to_end = lf(path + P_LENGTH) - x;
    let brakes = lf(c + C_B);
    let mut near = Near {
        ratio: 0.0,
        room: NEVER,
    };
    let mut turn = w.bend(p, l32(v + V_SEGMENT), x, brakes);
    let mut pulls_in = false;
    let mut stop = w.stop_on(v, p);
    let mut from = -x;
    if ahead >= 0 {
        near = after(w, near, v, w.vehicle(ahead), w.rear(ahead) - x);
    }
    if l32(v + V_ASIDE) != 0 {
        let other = li(w.link(n + 1) + N_AHEAD);
        if other >= 0 {
            let gap = w.rear(other) - lf(w.link(n + 1) + N_S);
            near = after(w, near, v, w.vehicle(other), gap);
        }
    }
    if p < w.lanes {
        if li(path + P_JUNCTION) >= 0 {
            let connector = li(v + V_CONNECTOR);
            let granted = l32(v + V_GRANTED) != 0;
            if granted {
                let on = connector as u32;
                let bend = lf(w.point(on, 0) + Q_SPEED);
                turn = min(turn, bend * bend + 2.0 * brakes * to_end);
            }
            if ahead < 0 {
                near = leaving(w, near, v, p, to_end);
                if granted {
                    near = beyond(w, near, v, connector as u32, to_end);
                    near = parting(w, near, v, connector as u32, to_end);
                }
            }
            if !granted
                && (connector < 0 || lf(v + V_KEY) >= 0.0 || w.light(connector as u32) != GREEN)
            {
                near = before(w, near, v, to_end);
            }
            if stop == 0 && granted {
                let on = w.path(connector as u32);
                stop = w.stop_on(v, l32(on + P_TO));
                from = to_end + lf(on + P_LENGTH);
            }
        }
    } else {
        stop = w.stop_on(v, l32(path + P_TO));
        from = to_end;
        if ahead < 0 {
            near = onto(w, near, v, l32(path + P_TO), to_end);
        }
        let mut i = 0;
        while i < 2 {
            let d = v + V_PARTED + PARTED * i;
            let other = li(d + D_NODE);
            if other >= 0 {
                let o = w.vehicle(other);
                let rear = lf(o + V_ODO) - lf(d + D_ODO) - lf(o + V_LONG);
                if l32(o + V_ALIVE) == 0
                    || l32(o + V_UID) != l32(d + D_UID)
                    || rear >= lf(d + D_CLEAR)
                {
                    si(d + D_NODE, -1);
                } else {
                    near = after(w, near, v, o, rear - lf(o + V_SLANT) - x);
                }
            }
            i += 1;
        }
    }
    if stop > 0 {
        let to_stop = from + lf(stop + 8);
        let dwells = l32(v + V_DWELL);
        if dwells > 1 {
            s32(v + V_DWELL, dwells - 1);
            sf(v + V_NEXT, 0.0);
            return;
        }
        if dwells == 1 {
            s32(v + V_DWELL, 0);
            s32(v + V_STOP, l32(v + V_STOP) + 1);
        } else if u == 0.0 && to_stop < AT_STOP {
            s32(v + V_DWELL, l32(stop + 4));
            sf(v + V_NEXT, 0.0);
            return;
        } else {
            let held = before(w, near, v, to_stop);
            pulls_in = held.ratio > near.ratio;
            near = held;
        }
    }
    let most = lf(path + P_SPEED) * lf(c + C_SPEED);
    let a = wanted(c, u, most, near);
    let mut next = u + max(a, -HARD) * w.dt;
    s32(v + V_PULLS_IN, pulls_in as u32);
    let starts_at = if pulls_in { 0.0 } else { STARTS_AT };
    if (u == 0.0 && a < starts_at * lf(c + C_A)) || (a < 0.0 && next < STANDS_BELOW) {
        next = 0.0;
    }
    if next * next > turn {
        next = sqrt(turn);
    }
    if next * w.dt + next * next / (2.0 * HARD) > near.room {
        next = if near.room <= 0.0 {
            0.0
        } else {
            HARD * (sqrt(w.dt * w.dt + 2.0 * near.room / HARD) - w.dt)
        };
    }
    sf(v + V_NEXT, next);
}

#[inline(always)]
fn beyond(w: World, near: Near, v: u32, connector: u32, to_line: f64) -> Near {
    let tail = li(w.kept(connector) + K_TAIL);
    if tail >= 0 {
        return after(w, near, v, w.vehicle(tail), to_line + w.rear(tail));
    }
    let p = w.path(connector);
    onto(w, near, v, l32(p + P_TO), to_line + lf(p + P_LENGTH))
}

#[inline(always)]
fn onto(w: World, near: Near, v: u32, lane: u32, to_lane: f64) -> Near {
    let tail = li(w.kept(lane) + K_TAIL);
    if tail >= 0 {
        return after(w, near, v, w.vehicle(tail), to_lane + w.rear(tail));
    }
    leaving(w, near, v, lane, to_lane + lf(w.path(lane) + P_LENGTH))
}

#[inline(always)]
fn leaving(w: World, mut near: Near, v: u32, lane: u32, to_end: f64) -> Near {
    let from = l32(w.path(lane) + P_OUT);
    let mut i = 0;
    while i < l32(w.path(lane) + P_OUTS) {
        if w.last_end(from + i) < lf(w.class(v) + C_GAP) + CLOSE {
            near = follow(w, near, v, from + i, to_end);
        }
        i += 1;
    }
    near
}

#[inline(always)]
fn follow(w: World, near: Near, v: u32, connector: u32, to: f64) -> Near {
    let o = w.vehicle(li(w.kept(connector) + K_LAST));
    after(w, near, v, o, to + w.last_end(connector))
}

#[inline(always)]
fn parting(w: World, mut near: Near, v: u32, connector: u32, to_line: f64) -> Near {
    let p = w.path(connector);
    let from = w.bar_at + BAR * l32(p + P_BAR);
    let mut i = 0;
    while i < l32(p + P_BARS) {
        let b = from + BAR * i;
        if l32(b + B_PARTS) != 0 {
            let other = l32(b + B_PATH);
            if w.last_rear(other) < lf(b + B_CLEAR) {
                near = follow(w, near, v, other, to_line);
            }
        }
        i += 1;
    }
    near
}

#[inline(never)]
fn speeds(s: u32) {
    let w = World::of(s);
    let mut p = 0;
    while p < w.paths {
        let mut n = li(w.kept(p) + K_HEAD);
        let mut ahead = -1;
        while n >= 0 {
            if n & 1 == 0 {
                speed_of(w, p, n, ahead);
            }
            ahead = n;
            n = li(w.link(n) + N_BEHIND);
        }
        p += 1;
    }
}

#[inline(always)]
fn follows(w: World, n: i32, ahead: i32, gap: f64) -> f64 {
    let v = w.vehicle(n);
    let c = w.class(v);
    let p = w.path(l32(w.link(n) + N_PATH));
    let mut near = Near {
        ratio: 0.0,
        room: NEVER,
    };
    if ahead >= 0 {
        near = behind(w, near, v, gap, lf(w.vehicle(ahead) + V_V));
    }
    wanted(c, lf(v + V_V), lf(p + P_SPEED) * lf(c + C_SPEED), near)
}

#[inline(always)]
fn leads_to(w: World, mut lane: i32, side: u32, turn: i32) -> bool {
    while lane >= 0 {
        if w.connector_for(lane as u32, turn) >= 0 {
            return true;
        }
        lane = li(w.path(lane as u32) + side);
    }
    false
}

#[inline(always)]
fn change(w: World, n: i32) {
    let v = w.vehicle(n);
    if l32(v + V_ALIVE) == 0
        || l32(v + V_GRANTED) != 0
        || li(v + V_ROUTE) >= 0
        || l32(v + V_ASIDE) != 0
        || lf(v + V_V) < CHANGE_FROM
    {
        return;
    }
    let lane = l32(w.link(n) + N_PATH);
    if lane >= w.lanes {
        return;
    }
    let p = w.path(lane);
    if li(p + P_LEFT) < 0 && li(p + P_RIGHT) < 0 {
        return;
    }
    let (x, u, length) = (lf(w.link(n) + N_S), lf(v + V_V), lf(v + V_LONG));
    let over = clamp(CHANGE_S * u, CHANGE_LEAST, CHANGE_MOST);
    let since = lf(v + V_ODO) - lf(v + V_SIDE_FROM);
    if x < length
        || lf(p + P_LENGTH) - x < over + length + CHANGE_CLEAR
        || (lf(v + V_SIDE_FROM) > 0.0 && since < CHANGE_AGAIN)
    {
        return;
    }
    let turn = li(v + V_MOVE);
    let must = turn >= 0 && li(v + V_CONNECTOR) < 0;
    let gap = lf(w.class(v) + C_GAP);
    let ahead = li(w.link(n) + N_AHEAD);
    let after = li(w.link(n) + N_BEHIND);
    let my_gap = if ahead >= 0 { w.rear(ahead) - x } else { NEVER };
    if ahead >= 0 && my_gap - gap < over * (1.0 - lf(w.vehicle(ahead) + V_V) / u) {
        return;
    }
    let mine = follows(w, n, ahead, my_gap);
    let mut i = 0;
    while i < 2 {
        let side = if i == 0 { P_LEFT } else { P_RIGHT };
        i += 1;
        let next = li(p + side);
        if next < 0 {
            continue;
        }
        let q = next as u32;
        let connector = if turn >= 0 {
            w.connector_for(q, turn)
        } else {
            -1
        };
        if turn >= 0 && connector < 0 && !(must && leads_to(w, next, side, turn)) {
            continue;
        }
        let at = w.across(lane, l32(v + V_SEGMENT), x, q);
        if at - length < lf(w.path(q) + P_SWEPT) {
            continue;
        }
        let mut leader = li(w.kept(q) + K_TAIL);
        while leader >= 0 && lf(w.link(leader) + N_S) <= at {
            leader = li(w.link(leader) + N_AHEAD);
        }
        let follower = if leader >= 0 {
            li(w.link(leader) + N_BEHIND)
        } else {
            li(w.kept(q) + K_HEAD)
        };
        let lead_gap = if leader >= 0 {
            w.rear(leader) - at
        } else {
            NEVER
        };
        if lead_gap < gap {
            continue;
        }
        let theirs = follows(w, n, leader, lead_gap);
        if theirs < -CHANGE_BRAKES {
            continue;
        }
        let mut others = 0.0;
        if follower >= 0 {
            let f = lf(w.link(follower) + N_S);
            let room = at - length - f;
            if room < lf(w.class(w.vehicle(follower)) + C_GAP) {
                continue;
            }
            let then = follows(w, follower, n, room);
            if then < -CHANGE_BRAKES {
                continue;
            }
            let was = if leader >= 0 {
                w.rear(leader) - f
            } else {
                NEVER
            };
            others += then - follows(w, follower, leader, was);
        }
        if after >= 0 {
            let f = lf(w.link(after) + N_S);
            let then = if ahead >= 0 { w.rear(ahead) - f } else { NEVER };
            others += follows(w, after, ahead, then) - follows(w, after, n, x - length - f);
        }
        if !must && theirs - mine + POLITE * others <= CHANGE_GAIN {
            continue;
        }
        let shadow = n + 1;
        w.unlink(n);
        w.insert(shadow, lane, x, ahead, after);
        w.insert(n, q, at, leader, follower);
        let (from, to) = (w.kept(lane), w.kept(q));
        sf(from + K_HELD, lf(from + K_HELD) - w.takes(v));
        sf(to + K_HELD, lf(to + K_HELD) + w.takes(v));
        s32(v + V_ASIDE, 1);
        sf(v + V_SIDE_FROM, lf(v + V_ODO));
        sf(v + V_SIDE_OVER, over);
        si(v + V_CONNECTOR, connector);
        sf(v + V_KEY, -1.0);
        return;
    }
}

#[inline(never)]
fn changes(s: u32) {
    let w = World::of(s);
    let look = l32(w.g + T_LOOK);
    let most = l32(w.g + T_MOST);
    let mut i = rem(l64(s + S_STEP) as i64, look as i64) as u32;
    while i < most {
        change(w, (i * 2) as i32);
        i += look;
    }
}

#[inline(always)]
fn cross(w: World, n: i32, v: u32, lane: u32, connector: u32, x: f64) {
    let k = w.kept(connector);
    let p = w.path(connector);
    let from = w.bar_at + BAR * l32(p + P_BAR);
    let mut slot = 0;
    let mut i = 0;
    while i < l32(p + P_BARS) {
        let b = from + BAR * i;
        let other = l32(b + B_PATH);
        if l32(b + B_PARTS) != 0 && slot < 2 && w.last_rear(other) < lf(b + B_CLEAR) {
            let o = w.kept(other);
            let d = v + V_PARTED + PARTED * slot;
            si(d + D_NODE, li(o + K_LAST));
            s32(d + D_UID, l32(o + K_UID));
            sf(d + D_ODO, lf(o + K_ODO));
            sf(d + D_CLEAR, lf(b + B_CLEAR));
            slot += 1;
        }
        i += 1;
    }
    while slot < 2 {
        si(v + V_PARTED + PARTED * slot + D_NODE, -1);
        slot += 1;
    }
    let held = w.kept(lane);
    sf(held + K_HELD, lf(held + K_HELD) - w.takes(v));
    w.unlink(n);
    w.append(n, connector, x);
    s32(k + K_COMING, l32(k + K_COMING) - 1);
    si(k + K_LAST, n);
    s32(k + K_UID, l32(v + V_UID));
    sf(k + K_ODO, lf(v + V_ODO) - x);
    let mut i = TRAIL - 1;
    while i > 0 {
        s32(v + V_TRAIL + 4 * i, l32(v + V_TRAIL + 4 * (i - 1)));
        i -= 1;
    }
    s32(v + V_TRAIL, connector);
    s32(v + V_SEGMENT, 0);
}

#[inline(always)]
fn gone(w: World, n: i32, v: u32, o: Out) {
    let held = w.kept(l32(w.link(n) + N_PATH));
    sf(held + K_HELD, lf(held + K_HELD) - w.takes(v));
    w.unlink(n);
    if l32(v + V_ASIDE) != 0 {
        w.unlink(n + 1);
    }
    let most = l32(w.g + T_MOST);
    let free = l32(w.s + S_FREE) + l32(w.s + S_FREES);
    let at = if free >= most { free - most } else { free };
    let slot = n as u32 >> 1;
    s32(l32(w.s + S_RING) + 4 * at, slot);
    s32(w.s + S_FREES, l32(w.s + S_FREES) + 1);
    s32(v + V_ALIVE, 0);
    shown(o, slot, 0.0, 0.0, 0.0, 0.0, 0, 0, 0, 0);
}

#[inline(always)]
fn shown(
    o: Out,
    slot: u32,
    x: f64,
    y: f64,
    heading: f64,
    speed: f64,
    class: u32,
    state: i32,
    lane: u32,
    alive: u32,
) {
    sf(o.pos + 16 * slot, x);
    sf(o.pos + 16 * slot + 8, y);
    sf(o.heading + 8 * slot, heading);
    sf(o.speed + 8 * slot, speed);
    s32(o.class + 4 * slot, class);
    si(o.state + 4 * slot, state);
    s32(o.lane + 4 * slot, lane);
    s32(o.alive + 4 * slot, alive);
}

#[cfg(roads_drives_backwards)]
#[inline(always)]
fn backwards(w: World, v: u32, p: u32, x: f64, at: (f64, f64, f64)) -> (f64, f64, f64) {
    if p >= w.lanes || l32(w.path(p) + P_ONE_WAY) == 0 || l32(v + V_UID) % 5 != 0 {
        return at;
    }
    let along = lf(w.path(p) + P_LENGTH) - x + 0.5 * lf(v + V_LENGTH);
    let a = w.point_at + POINT * (l32(w.path(p) + P_POINT) + segment(w, p, along, 0));
    let into = along - lf(a + Q_S);
    (
        lf(a + Q_X) + lf(a + Q_DX) * into,
        lf(a + Q_Y) + lf(a + Q_DY) * into,
        at.2 - core::f64::consts::PI,
    )
}

#[inline(always)]
fn show(w: World, n: i32, v: u32, p: u32, x: f64, faster: bool, o: Out) {
    let slot = n as u32 >> 1;
    let (cx, cy, heading) = pose(w, n, v, p, x);
    let u = lf(v + V_V);
    let state = if l32(v + V_DWELL) > 0 {
        DWELLING
    } else if u >= SLOW || faster || l32(v + V_PULLS_IN) != 0 {
        DRIVING
    } else {
        let c = li(v + V_CONNECTOR);
        let first = li(w.link(n) + N_AHEAD) < 0;
        if first && p < w.lanes && c >= 0 && w.light(c as u32) != GREEN {
            AT_LIGHT
        } else {
            QUEUED
        }
    };
    let unit = lf(w.g + T_UNIT);
    #[cfg(roads_drives_backwards)]
    let (cx, cy, heading) = backwards(w, v, p, x, (cx, cy, heading));
    shown(
        o,
        slot,
        cx * unit,
        cy * unit,
        heading,
        u,
        l32(v + V_CLASS),
        state,
        p,
        1,
    );
}

#[inline(always)]
fn drive(w: World, n: i32, mut p: u32, o: Out) {
    let v = w.vehicle(n);
    let mut u = lf(v + V_NEXT);
    let on = u * w.dt;
    let mut x = lf(w.link(n) + N_S) + on;
    if l32(v + V_ASIDE) != 0 {
        let shadow = w.link(n + 1);
        let (was, i) = (l32(shadow + N_PATH), l32(v + V_SEGMENT));
        let since = lf(v + V_ODO) - lf(v + V_SIDE_FROM);
        let longer = w.long(was, i) / w.long(p, i) - 1.0;
        x += on / (1.0 + aside(v, since) * longer) - on;
        let i = segment(w, p, x, i);
        sf(shadow + N_S, w.across(p, i, x, was));
        if since + on - lf(v + V_LENGTH) >= lf(v + V_SIDE_OVER) {
            w.unlink(n + 1);
            s32(v + V_ASIDE, 0);
        }
    }
    sf(v + V_ODO, lf(v + V_ODO) + on);
    let mut hops = 0;
    while hops < 8 {
        let path = w.path(p);
        let length = lf(path + P_LENGTH);
        if x < length {
            break;
        }
        if p < w.lanes {
            if li(path + P_JUNCTION) < 0 {
                s32(w.s + S_LEFT, l32(w.s + S_LEFT) + 1);
                gone(w, n, v, o);
                return;
            }
            if l32(v + V_GRANTED) == 0 {
                x = length - 1e-6;
                u = 0.0;
                break;
            }
            let c = l32(v + V_CONNECTOR);
            x -= length;
            #[cfg(roads_drops_vehicle)]
            if l32(v + V_UID) % 7 == 0 {
                give_up(w, v);
                gone(w, n, v, o);
                return;
            }
            cross(w, n, v, p, c, x);
            p = c;
        } else {
            let to = l32(path + P_TO);
            let k = w.kept(to);
            x -= length;
            w.unlink(n);
            w.append(n, to, x);
            sf(k + K_INBOUND, lf(k + K_INBOUND) - w.takes(v));
            s32(v + V_SEGMENT, 0);
            sf(v + V_SIDE_FROM, 0.0);
            w.choose(v, to);
            p = to;
        }
        hops += 1;
    }
    let faster = u > lf(v + V_V);
    sf(v + V_V, u);
    sf(w.link(n) + N_S, x);
    show(w, n, v, p, x, faster, o);
}

#[inline(never)]
fn moves(s: u32, at: u32) {
    let w = World::of(s);
    let o = Out::of(w.g, at);
    let started = l64(s + S_STEP) as i64 >= 0;
    let stamp = l64(s + S_STEP) as u32 + 2;
    let mut p = 0;
    while p < w.paths {
        let mut n = li(w.kept(p) + K_HEAD);
        while n >= 0 {
            let next = li(w.link(n) + N_BEHIND);
            let v = w.vehicle(n);
            if n & 1 == 0 && l32(v + V_STAMP) != stamp {
                s32(v + V_STAMP, stamp);
                if started {
                    drive(w, n, p, o);
                } else {
                    show(w, n, v, p, lf(w.link(n) + N_S), false, o);
                }
            }
            n = next;
        }
        p += 1;
    }
}

#[no_mangle]
pub extern "C" fn go(s: u32, k: i64, o: u32) {
    s64(s + S_STEP, (k - 1) as u64);
    signals(s);
    if k > 0 {
        arrivals(s);
        grants(s);
        changes(s);
        speeds(s);
    }
    moves(s, o);
    let g = l32(s + S_TABLE);
    s32(o + l32(g + T_OUT + 28), l32(s + S_ENTERED));
    s32(o + l32(g + T_OUT + 32), l32(s + S_LEFT));
}
