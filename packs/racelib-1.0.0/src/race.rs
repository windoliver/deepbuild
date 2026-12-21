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

const PI: f64 = core::f64::consts::PI;
const CHORD: f64 = 2.0;
const OVER: f64 = 0.5;
const SIDEWAYS: f64 = 1.5;
const GRID: f64 = 10.0;
const STOPPED: f64 = 1.0;
const PARKED: f64 = 2.0;
const CLEAR_LENGTHS: f64 = 2.0;
const MAX_CARS: usize = 16;
const CAR_WIDTH: f64 = 1.8;
const OVERHANG: f64 = 1.0;
const FIRST_DECEL: f64 = 0.25;
const CREEP: f64 = 7.0;
const NEAREST: f64 = 0.5;
const MARGIN: f64 = 2.0;
const NUDGE: f64 = 0.8;
const EASE: f64 = 1.0;
const JITTER: f64 = 0.05;
const AWAY: i32 = 2;
#[cfg(race_reports_on_line)]
const OFF_LINE: f64 = 5.0;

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
fn lf(a: u32) -> f64 {
    unsafe { (a as usize as *const f64).read_unaligned() }
}
#[inline(always)]
fn sf(a: u32, v: f64) {
    unsafe { (a as usize as *mut f64).write_unaligned(v) }
}

#[inline(always)]
fn sqrt(x: f64) -> f64 {
    if !(x > 0.0) {
        return 0.0;
    }
    if x == f64::INFINITY {
        return x;
    }
    let mut r = f64::from_bits((x.to_bits() >> 1) + (1023u64 << 51));
    let mut i = 0;
    while i < 7 {
        r = 0.5 * (r + x / r);
        i += 1;
    }
    let s = 0.5 * (r + x / r);
    if s < r {
        s
    } else {
        r
    }
}
#[inline(always)]
fn floor(x: f64) -> f64 {
    let t = x as i64 as f64;
    if t > x {
        t - 1.0
    } else {
        t
    }
}
#[inline(always)]
fn abs(x: f64) -> f64 {
    if x < 0.0 {
        -x
    } else {
        x
    }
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
    max(lo, min(hi, x))
}
#[inline(always)]
fn hypot(x: f64, y: f64) -> f64 {
    sqrt(x * x + y * y)
}
#[inline(always)]
fn wrap(x: f64, n: f64) -> f64 {
    let r = x - floor(x / n) * n;
    if r >= n {
        r - n
    } else {
        r
    }
}

#[inline(always)]
fn sine_kernel(x: f64) -> f64 {
    let z = x * x;
    let r = 8.33333333332248946124e-03
        + z * (-1.98412698298579493134e-04
            + z * (2.75573137070700676789e-06
                + z * (-2.50507602534068634195e-08 + z * 1.58969099521155010221e-10)));
    x + z * x * (-1.66666666666666324348e-01 + z * r)
}
#[inline(always)]
fn cosine_kernel(x: f64) -> f64 {
    let z = x * x;
    let r = z
        * (4.16666666666666019037e-02
            + z * (-1.38888888888741095749e-03
                + z * (2.48015872894767294178e-05
                    + z * (-2.75573143513906633035e-07
                        + z * (2.08757232129817482790e-09 + z * -1.13596475577881948265e-11)))));
    1.0 - (0.5 * z - z * r)
}
#[inline(always)]
fn quarter_turns(x: f64) -> (i64, f64) {
    let n = floor(x * (2.0 / PI) + 0.5);
    let y = (x - n * 1.57079632673412561417e+00) - n * 6.07710050650619224932e-11;
    (((n as i64) % 4 + 4) % 4, y)
}
#[inline(always)]
fn sin(x: f64) -> f64 {
    let (q, y) = quarter_turns(x);
    match q {
        0 => sine_kernel(y),
        1 => cosine_kernel(y),
        2 => -sine_kernel(y),
        _ => -cosine_kernel(y),
    }
}
#[inline(always)]
fn cos(x: f64) -> f64 {
    let (q, y) = quarter_turns(x);
    match q {
        0 => cosine_kernel(y),
        1 => -sine_kernel(y),
        2 => -cosine_kernel(y),
        _ => sine_kernel(y),
    }
}
#[inline(always)]
fn atan(x: f64) -> f64 {
    let negative = x < 0.0;
    let mut x = abs(x);
    let (hi, lo, reduced) = if x < 0.4375 {
        if x < 7.450580596923828e-9 {
            return if negative { -x } else { x };
        }
        (0.0, 0.0, false)
    } else if x < 0.6875 {
        x = (2.0 * x - 1.0) / (2.0 + x);
        (4.63647609000806093515e-01, 2.26987774529616870924e-17, true)
    } else if x < 1.1875 {
        x = (x - 1.0) / (x + 1.0);
        (7.85398163397448278999e-01, 3.06161699786838301793e-17, true)
    } else if x < 2.4375 {
        x = (x - 1.5) / (1.0 + 1.5 * x);
        (9.82793723247329054082e-01, 1.39033110312309984516e-17, true)
    } else {
        x = -1.0 / x;
        (1.57079632679489655800e+00, 6.12323399573676603587e-17, true)
    };
    let z = x * x;
    let w = z * z;
    let s1 = z
        * (3.33333333333329318027e-01
            + w * (1.42857142725034663711e-01
                + w * (9.09088713343650656196e-02
                    + w * (6.66107313738753120669e-02
                        + w * (4.97687799461593236017e-02 + w * 1.62858201153657823623e-02)))));
    let s2 = w
        * (-1.99999999998764832476e-01
            + w * (-1.11111104054623557880e-01
                + w * (-7.69187620504482999495e-02
                    + w * (-5.83357013379057348645e-02 + w * -3.65315727442169155270e-02))));
    let r = if reduced {
        hi - ((x * (s1 + s2) - lo) - x)
    } else {
        x - x * (s1 + s2)
    };
    if negative {
        -r
    } else {
        r
    }
}
#[inline(always)]
fn atan2(y: f64, x: f64) -> f64 {
    if x == 0.0 && y == 0.0 {
        return 0.0;
    }
    if abs(y) <= abs(x) {
        let a = atan(y / x);
        if x > 0.0 {
            a
        } else if y >= 0.0 {
            a + PI
        } else {
            a - PI
        }
    } else {
        let a = PI / 2.0 - atan(x / y);
        if y > 0.0 {
            a
        } else {
            a - PI
        }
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
fn unit(seed: u64, car: u64, lap: i64, cell: i64) -> f64 {
    let h = mix(mix(mix(mix(seed) ^ car) ^ lap as u64) ^ cell as u64);
    (h >> 11) as f64 / (1u64 << 53) as f64
}

const HEAD: u32 = 40;
const CAR: u32 = 64;
const READ: u32 = 40;
const DRIVE_AT: u32 = 0;
const STEER_AT: u32 = 128;
const BRAKE_AT: u32 = 256;
const LANE_AT: u32 = 384;
const ALONG_AT: u32 = 512;
const STATE_AT: u32 = 640;
const KEPT: u32 = 64;
const SEEN: u32 = 56;
const STATE_HEAD: u32 = 32;
const KEPT_AT: u32 = STATE_HEAD;
const SEEN_AT: u32 = KEPT_AT + KEPT * MAX_CARS as u32;
const RADII_AT: u32 = SEEN_AT + SEEN * MAX_CARS as u32;
const STATE_BYTES: u32 = 65_536;
const MAX_POINTS: u32 = (STATE_BYTES - RADII_AT) / 8;

const RACING: i32 = 0;
const PASSING: i32 = 1;
const FOLLOWING: i32 = 2;
const WAITING: i32 = 3;

#[derive(Clone, Copy)]
struct Course {
    at: u32,
    n: u32,
    closed: bool,
    cars: u32,
    width: f64,
    g: f64,
    dt: f64,
}

#[derive(Clone, Copy)]
struct Car {
    skill: f64,
    drive_max: f64,
    brake_max: f64,
    line_error: f64,
    wheelbase: f64,
    grip: f64,
    steer_max: f64,
    width: f64,
    length: f64,
}

#[derive(Clone, Copy)]
struct Line {
    course: Course,
    state: u32,
    length: f64,
    h: f64,
}

#[derive(Clone, Copy)]
struct Params {
    player: i32,
    look_ahead: f64,
    gap: f64,
    pass: f64,
    catch_up: bool,
    lead: f64,
    ease: f64,
    push: f64,
    seed: u64,
}

#[derive(Clone, Copy)]
struct Seen {
    p: [f64; 2],
    yaw: f64,
    speed: f64,
    s: f64,
    lateral: f64,
    along: f64,
}

#[derive(Clone, Copy)]
struct Kept {
    lane: f64,
    target: f64,
    last_s: f64,
    lap: i32,
    braking: i32,
    passing: i32,
    state: i32,
    started: i32,
    still: i32,
    decel: f64,
    along: f64,
}

#[inline(always)]
fn rem(a: i64, n: i64) -> i64 {
    match a.checked_rem(n) {
        Some(r) if r < 0 => r + n,
        Some(r) => r,
        None => 0,
    }
}

impl Course {
    #[inline(always)]
    fn of(at: u32) -> Course {
        Course {
            at,
            n: l32(at),
            closed: l32(at + 4) != 0,
            width: lf(at + 8),
            cars: l32(at + 16),
            g: lf(at + 24),
            dt: lf(at + 32),
        }
    }
    #[inline(always)]
    fn point(&self, i: u32) -> [f64; 2] {
        let a = self.at + HEAD + CAR * self.cars + 16 * i;
        [lf(a), lf(a + 8)]
    }
    #[inline(always)]
    fn wrapped(&self, i: i64) -> [f64; 2] {
        self.point(rem(i, self.n as i64) as u32)
    }
    #[inline(always)]
    fn car(&self, i: u32) -> Car {
        let a = self.at + HEAD + CAR * i;
        let wheelbase = lf(a + 32);
        Car {
            skill: lf(a),
            drive_max: lf(a + 8),
            brake_max: lf(a + 16),
            line_error: lf(a + 24),
            wheelbase,
            grip: lf(a + 40),
            steer_max: lf(a + 48),
            width: CAR_WIDTH,
            length: wheelbase + OVERHANG,
        }
    }
}

#[inline(always)]
fn circumradius(a: [f64; 2], b: [f64; 2], c: [f64; 2]) -> f64 {
    let cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if abs(cross) < 1e-9 {
        return f64::INFINITY;
    }
    let ab = hypot(b[0] - a[0], b[1] - a[1]);
    let bc = hypot(c[0] - b[0], c[1] - b[1]);
    let ca = hypot(a[0] - c[0], a[1] - c[1]);
    ab * bc * ca / (2.0 * abs(cross))
}

impl Line {
    #[inline(always)]
    fn segments(&self) -> u32 {
        if self.course.closed {
            self.course.n
        } else {
            self.course.n - 1
        }
    }
    #[inline(always)]
    fn radius_at(&self, i: u32) -> f64 {
        lf(self.state + RADII_AT + 8 * i)
    }
    #[inline(always)]
    fn index(&self, s: f64) -> u32 {
        let i = floor(s / self.h + 0.5) as i64;
        let n = self.course.n as i64;
        if self.course.closed {
            rem(i, n) as u32
        } else if i < 0 {
            0
        } else if i > n - 1 {
            (n - 1) as u32
        } else {
            i as u32
        }
    }
    #[inline(always)]
    fn point(&self, s: f64) -> [f64; 2] {
        let n = self.course.n as i64;
        let (i, t) = if self.course.closed {
            let f = wrap(s, self.length) / self.h;
            let i = floor(f);
            (i as i64, f - i)
        } else {
            let s = clamp(s, 0.0, self.length);
            let i = min(floor(s / self.h), (n - 2) as f64);
            (i as i64, (s - i * self.h) / self.h)
        };
        let (a, b) = (self.course.wrapped(i), self.course.wrapped(i + 1));
        [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
    }
    #[inline(always)]
    fn tangent(&self, s: f64) -> [f64; 2] {
        let (a, b) = (self.point(s - 0.5), self.point(s + 0.5));
        let (dx, dz) = (b[0] - a[0], b[1] - a[1]);
        let n = max(hypot(dx, dz), 1e-12);
        [dx / n, dz / n]
    }
    #[inline(always)]
    fn nearest(&self, p: [f64; 2]) -> (f64, f64) {
        let mut best = (f64::INFINITY, 0.0, 0.0);
        let mut i = 0;
        while i < self.segments() {
            let (a, b) = (self.course.point(i), self.course.wrapped(i as i64 + 1));
            let (ex, ez) = (b[0] - a[0], b[1] - a[1]);
            let len = ex * ex + ez * ez;
            let t = if len == 0.0 {
                0.0
            } else {
                clamp(((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / len, 0.0, 1.0)
            };
            let (rx, rz) = (p[0] - a[0] - t * ex, p[1] - a[1] - t * ez);
            let d = rx * rx + rz * rz;
            if d < best.0 {
                let side = if ez * rx - ex * rz >= 0.0 { 1.0 } else { -1.0 };
                best = (d, (i as f64 + t) * self.h, side * sqrt(d));
            }
            i += 1;
        }
        (best.1, best.2)
    }
    #[inline(always)]
    fn hold(&self, from: f64, over: f64, lane: f64, skill: f64) -> f64 {
        let k = (max(over, 0.0) / self.h) as u32 + 1;
        let mut least = f64::INFINITY;
        let mut j = 0;
        while j <= k {
            let bend = self.radius_at(self.index(from + j as f64 * self.h));
            if abs(bend) < f64::INFINITY {
                let (line, inward) = if bend < 0.0 {
                    (-bend, -lane)
                } else {
                    (bend, lane)
                };
                let turned = max(line - inward, 1.0);
                least = min(least, min(skill * turned * sqrt(turned / line), turned));
            }
            j += 1;
        }
        least
    }
    #[inline(always)]
    fn ahead(&self, from: &Seen, to: &Seen) -> f64 {
        let d = to.s - from.s;
        if self.course.closed {
            wrap(d, self.length)
        } else {
            d
        }
    }
    #[inline(always)]
    fn half(&self) -> f64 {
        if self.course.closed {
            0.5 * self.length
        } else {
            f64::INFINITY
        }
    }
    #[inline(always)]
    fn kept(&self, i: u32) -> Kept {
        let a = self.state + KEPT_AT + KEPT * i;
        Kept {
            lane: lf(a),
            target: lf(a + 8),
            last_s: lf(a + 16),
            lap: li(a + 24),
            braking: li(a + 28),
            passing: li(a + 32),
            state: li(a + 36),
            started: li(a + 40),
            still: li(a + 44),
            decel: lf(a + 48),
            along: lf(a + 56),
        }
    }
    #[inline(always)]
    fn parked(&self, j: u32) -> bool {
        self.kept(j).still as f64 * self.course.dt >= PARKED
    }
    #[inline(always)]
    fn apart(&self, lateral: f64, j: u32) -> f64 {
        min(
            abs(lateral - self.seen(j).lateral),
            abs(lateral - self.kept(j).lane),
        )
    }
    #[inline(always)]
    fn keep(&self, i: u32, k: &Kept) {
        let a = self.state + KEPT_AT + KEPT * i;
        sf(a, k.lane);
        sf(a + 8, k.target);
        sf(a + 16, k.last_s);
        si(a + 24, k.lap);
        si(a + 28, k.braking);
        si(a + 32, k.passing);
        si(a + 36, k.state);
        si(a + 40, k.started);
        si(a + 44, k.still);
        sf(a + 48, k.decel);
        sf(a + 56, k.along);
    }
    #[inline(always)]
    fn seen(&self, i: u32) -> Seen {
        let a = self.state + SEEN_AT + SEEN * i;
        Seen {
            p: [lf(a), lf(a + 8)],
            yaw: lf(a + 16),
            speed: lf(a + 24),
            s: lf(a + 32),
            lateral: lf(a + 40),
            along: lf(a + 48),
        }
    }
    #[inline(always)]
    fn see(&self, i: u32, v: &Seen) {
        let a = self.state + SEEN_AT + SEEN * i;
        sf(a, v.p[0]);
        sf(a + 8, v.p[1]);
        sf(a + 16, v.yaw);
        sf(a + 24, v.speed);
        sf(a + 32, v.s);
        sf(a + 40, v.lateral);
        sf(a + 48, v.along);
    }
}

#[inline(always)]
fn line_of(s: u32, course: Course) -> Line {
    let mut line = Line {
        course,
        state: s,
        length: lf(s + 8),
        h: lf(s + 16),
    };
    if l32(s) == course.at && l32(s + 4) == course.n && course.n > 0 {
        return line;
    }
    let n = course.n;
    let mut length = 0.0;
    let mut i = 0;
    while i < line.segments() {
        let (a, b) = (course.point(i), course.wrapped(i as i64 + 1));
        length += hypot(b[0] - a[0], b[1] - a[1]);
        i += 1;
    }
    line.length = length;
    line.h = length / line.segments() as f64;
    let k = max(floor(CHORD / line.h + 0.5), 1.0) as i64;
    let mut i = 0;
    while i < n {
        let (lo, hi) = (i as i64 - k, i as i64 + k);
        let r = if course.closed || (lo >= 0 && hi < n as i64) {
            let (a, b, c) = (course.wrapped(lo), course.point(i), course.wrapped(hi));
            let turn = (b[1] - a[1]) * (c[0] - b[0]) - (b[0] - a[0]) * (c[1] - b[1]);
            let r = circumradius(a, b, c);
            if turn < 0.0 {
                -r
            } else {
                r
            }
        } else {
            f64::INFINITY
        };
        sf(s + RADII_AT + 8 * i, r);
        i += 1;
    }
    let mut c = 0;
    while c < MAX_CARS as u32 {
        line.keep(
            c,
            &Kept {
                lane: 0.0,
                target: 0.0,
                last_s: 0.0,
                lap: 0,
                braking: 0,
                passing: -1,
                state: RACING,
                started: 0,
                still: 0,
                decel: 0.0,
                along: 0.0,
            },
        );
        c += 1;
    }
    s32(s, course.at);
    s32(s + 4, n);
    sf(s + 8, length);
    sf(s + 16, line.h);
    line
}

#[inline(always)]
fn clearance(a: &Car, b: &Car) -> f64 {
    0.5 * (a.width + b.width) + 0.4
}

#[inline(always)]
fn beside(a: &Car, b: &Car) -> f64 {
    0.5 * (a.width + b.width) + 0.2
}

#[inline(always)]
fn alongside(a: &Car, b: &Car) -> f64 {
    0.5 * (a.length + b.length) + 1.0
}

#[inline(always)]
fn decel(line: &Line, car: &Car, i: u32) -> f64 {
    let grip = car.grip * line.course.g;
    let learned = line.kept(i).decel;
    let a = if learned > 0.0 {
        learned
    } else {
        FIRST_DECEL * grip
    };
    max(min(a, grip), 0.1)
}

#[inline(always)]
fn grip_target(line: &Line, car: &Car, i: u32, skill: f64, seen: &Seen) -> f64 {
    let reach = seen.speed * seen.speed / (2.0 * decel(line, car, i));
    let hold = line.hold(seen.s, reach, line.kept(i).lane, skill);
    if hold == f64::INFINITY {
        return f64::INFINITY;
    }
    sqrt(car.grip * line.course.g * hold)
}

#[cfg(not(race_ignores_curvature))]
#[inline(always)]
fn bend_target(line: &Line, car: &Car, i: u32, skill: f64, seen: &Seen) -> f64 {
    grip_target(line, car, i, skill, seen)
}
#[cfg(race_ignores_curvature)]
#[inline(always)]
fn bend_target(_: &Line, _: &Car, _: u32, _: f64, _: &Seen) -> f64 {
    f64::INFINITY
}

#[cfg(not(race_ignores_skill))]
#[inline(always)]
fn skill_of(car: &Car) -> f64 {
    clamp(car.skill, 0.0, 1.0)
}
#[cfg(race_ignores_skill)]
#[inline(always)]
fn skill_of(_: &Car) -> f64 {
    0.65
}

#[cfg(not(race_ignores_catch_up))]
#[inline(always)]
fn caught_up(line: &Line, car: &Car, q: &Params, i: u32, target: f64) -> f64 {
    if !q.catch_up || q.player < 0 || q.player as u32 == i || q.player as u32 >= line.course.cars {
        return target;
    }
    let mine = line.seen(i);
    let lead = mine.along - line.seen(q.player as u32).along;
    if lead > q.lead {
        target * (1.0 - q.ease)
    } else if lead < -q.lead {
        min(
            target * (1.0 + q.push),
            grip_target(line, car, i, 1.0, &mine),
        )
    } else {
        target
    }
}
#[cfg(race_ignores_catch_up)]
#[inline(always)]
fn caught_up(_: &Line, _: &Car, _: &Params, _: u32, target: f64) -> f64 {
    target
}

#[inline(always)]
fn lane_free(line: &Line, i: u32, lane: f64, skip: u32, moving: bool) -> bool {
    let me = line.course.car(i);
    let mine = line.seen(i);
    let mut k = 0;
    while k < line.course.cars {
        if k != i && k != skip {
            let other = line.course.car(k);
            let them = line.seen(k);
            let planned = line.kept(k).lane;
            let side = min(abs(them.lateral - lane), abs(planned - lane)) < clearance(&me, &other);
            let ahead = line.ahead(&mine, &them);
            let behind = line.ahead(&them, &mine);
            if side && (ahead < me.length + 8.0 || (moving && behind < alongside(&me, &other))) {
                return false;
            }
        }
        k += 1;
    }
    true
}

#[cfg(not(any(race_never_passes, race_ignores_cars_ahead)))]
#[inline(always)]
fn pass_lane(line: &Line, i: u32, k: &Kept, j: u32, q: &Params) -> Option<f64> {
    let me = line.course.car(i);
    let limit = 0.5 * line.course.width - 0.5 * me.width - me.line_error;
    let wide = beside(&me, &line.course.car(j));
    let theirs = line.seen(j).lateral;
    if line.apart(k.lane, j) >= wide && lane_free(line, i, k.lane, j, false) {
        return Some(k.lane);
    }
    let first = if line.seen(j).lateral <= 0.0 {
        1.0
    } else {
        -1.0
    };
    let mut side = first;
    let mut n = 0;
    while n < 4 {
        let from = if n < 2 { k.lane } else { theirs };
        let lane = from + side * q.pass;
        if abs(lane) <= limit
            && line.apart(lane, j) >= wide
            && lane_free(line, i, lane, j, true)
            && !squeezes(line, q, i, k.lane, lane - k.lane)
        {
            return Some(lane);
        }
        side = -side;
        n += 1;
    }
    None
}
#[cfg(any(race_never_passes, race_ignores_cars_ahead))]
#[inline(always)]
fn pass_lane(_: &Line, _: u32, _: &Kept, _: u32, _: &Params) -> Option<f64> {
    None
}

#[inline(always)]
fn swerve(q: &Params, mine: &Seen) -> f64 {
    mine.speed * q.pass / SIDEWAYS
}

#[inline(always)]
fn in_lane(line: &Line, me: &Car, other: &Car, mine: &Seen, k: &Kept, j: u32, d: f64) -> bool {
    if d < 0.5 * (me.length + other.length) {
        abs(mine.lateral - line.seen(j).lateral) < beside(me, other)
    } else {
        min(line.apart(mine.lateral, j), line.apart(k.lane, j)) < clearance(me, other)
    }
}

#[cfg(not(race_ignores_cars_ahead))]
#[inline(always)]
fn blocking(line: &Line, i: u32, q: &Params, k: &Kept) -> Option<(u32, f64)> {
    let me = line.course.car(i);
    let a = decel(line, &me, i);
    let mine = line.seen(i);
    let mut best: Option<(u32, f64)> = None;
    let mut j = 0;
    while j < line.course.cars {
        if j != i {
            let other = line.course.car(j);
            let them = line.seen(j);
            let d = line.ahead(&mine, &them);
            let closing = max(mine.speed * mine.speed - them.speed * them.speed, 0.0) / (2.0 * a);
            let early = if line.parked(j) {
                swerve(q, &mine)
            } else {
                0.0
            };
            let horizon = q.gap
                + 0.5 * (me.length + other.length)
                + closing
                + mine.speed * 0.25
                + q.look_ahead
                + MARGIN
                + early;
            let nearer = match best {
                None => true,
                Some(b) => d < b.1,
            };
            let side = in_lane(line, &me, &other, &mine, k, j, d);
            if d > 0.0 && d < line.half() && d <= horizon && side && nearer {
                best = Some((j, d));
            }
        }
        j += 1;
    }
    best
}
#[cfg(race_ignores_cars_ahead)]
#[inline(always)]
fn blocking(_: &Line, _: u32, _: &Params, _: &Kept) -> Option<(u32, f64)> {
    None
}

#[cfg(not(race_ignores_cars_ahead))]
#[inline(always)]
fn follow_limit(line: &Line, q: &Params, i: u32, k: &Kept) -> Option<(f64, u32)> {
    let car = line.course.car(i);
    let mine = line.seen(i);
    let a = decel(line, &car, i);
    let mut best: Option<(f64, u32)> = None;
    let mut j = 0;
    while j < line.course.cars {
        if j != i {
            let other = line.course.car(j);
            let them = line.seen(j);
            let d = line.ahead(&mine, &them);
            let apart = min(line.apart(mine.lateral, j), line.apart(k.lane, j));
            if d > 0.0 && d < line.half() && in_lane(line, &car, &other, &mine, k, j, d) {
                let reach = 0.5 * (car.length + other.length);
                let side = beside(&car, &other);
                let passing = k.passing == j as i32 && line.apart(k.lane, j) >= side;
                let parked = line.parked(j);
                let wait = if them.speed < STOPPED && k.started == AWAY {
                    reach + q.gap
                } else {
                    max(q.gap, reach + NEAREST)
                };
                let near = reach + NEAREST;
                let limit = if passing && apart >= side {
                    f64::INFINITY
                } else if passing && parked {
                    let creep = clamp(sqrt(max(2.0 * a * (d - near), 0.0)), NUDGE, CREEP);
                    max(sqrt(max(2.0 * a * (d - wait), 0.0)), creep)
                } else if passing {
                    sqrt(them.speed * them.speed + 2.0 * a * max(d - near, 0.0))
                } else if d >= wait {
                    min(
                        them.speed + sqrt(2.0 * a * (d - wait)),
                        sqrt(them.speed * them.speed + 2.0 * a * (d - near)),
                    )
                } else {
                    max(them.speed - min(0.5 * (wait - d), EASE), 0.0)
                };
                let tighter = match best {
                    None => true,
                    Some(b) => limit < b.0,
                };
                if tighter {
                    best = Some((limit, j));
                }
            }
        }
        j += 1;
    }
    best
}
#[cfg(race_ignores_cars_ahead)]
#[inline(always)]
fn follow_limit(_: &Line, _: &Params, _: u32, _: &Kept) -> Option<(f64, u32)> {
    None
}

#[inline(always)]
fn parked_ahead(line: &Line, i: u32, q: &Params) -> bool {
    let me = line.course.car(i);
    let mine = line.seen(i);
    let mut j = 0;
    while j < line.course.cars {
        if j != i && line.parked(j) {
            let other = line.course.car(j);
            let near = 2.0 * (q.gap + q.look_ahead) + 0.5 * (me.length + other.length);
            if line.ahead(&mine, &line.seen(j)) < near
                && abs(line.seen(j).lateral) < clearance(&me, &other)
            {
                return true;
            }
        }
        j += 1;
    }
    false
}

#[inline(always)]
fn crowded(line: &Line, q: &Params, i: u32) -> bool {
    let me = line.course.car(i);
    let mine = line.seen(i);
    let mut k = 0;
    while k < line.course.cars {
        if k != i {
            let other = line.course.car(k);
            let them = line.seen(k);
            let reach = q.gap + 0.5 * (me.length + other.length);
            let near = line.ahead(&mine, &them) < reach || line.ahead(&them, &mine) < reach;
            if near && abs(mine.lateral - them.lateral) < clearance(&me, &other) + 1.0 {
                return true;
            }
        }
        k += 1;
    }
    false
}

#[inline(always)]
fn squeezes(line: &Line, q: &Params, i: u32, lane: f64, moved: f64) -> bool {
    if moved == 0.0 {
        return false;
    }
    let me = line.course.car(i);
    let mine = line.seen(i);
    let mut k = 0;
    while k < line.course.cars {
        if k != i {
            let other = line.course.car(k);
            let them = line.seen(k);
            let ahead = line.ahead(&mine, &them);
            let behind = line.ahead(&them, &mine);
            let reach = q.gap + 0.5 * (me.length + other.length);
            let planned = line.kept(k).lane;
            let toward = (them.lateral - lane) * moved > 0.0 || (planned - lane) * moved > 0.0;
            let room = min(
                abs(them.lateral - lane - moved),
                abs(planned - lane - moved),
            );
            let closing = behind < alongside(&me, &other)
                || (behind < reach && them.speed > mine.speed + OVER);
            if (ahead < reach || closing) && toward && room < clearance(&me, &other) {
                return true;
            }
        }
        k += 1;
    }
    false
}

#[cfg(not(race_reports_on_line))]
#[inline(always)]
fn steered_off(_: &Line) -> f64 {
    0.0
}
#[cfg(race_reports_on_line)]
#[inline(always)]
fn steered_off(_: &Line) -> f64 {
    OFF_LINE
}

#[cfg(not(race_reports_on_line))]
#[inline(always)]
fn reported(k: &Kept, mine: &Seen) -> (f64, f64) {
    (k.lane, mine.along)
}
#[cfg(race_reports_on_line)]
#[inline(always)]
fn reported(k: &Kept, _: &Seen) -> (f64, f64) {
    (0.0, k.along)
}

#[inline(always)]
fn steer_of(line: &Line, car: &Car, q: &Params, i: u32, k: &Kept, seen: &Seen) -> f64 {
    let ahead = seen.s + q.look_ahead;
    let [px, pz] = line.point(ahead);
    let [tx, tz] = line.tangent(ahead);
    let (point_lap, at) = if line.course.closed {
        (
            floor((seen.along + q.look_ahead) / line.length) as i64,
            wrap(ahead, line.length),
        )
    } else {
        (0, ahead)
    };
    let cell = floor(at / GRID) as i64;
    let error = if k.passing >= 0 || crowded(line, q, i) {
        0.0
    } else {
        (2.0 * unit(q.seed, i as u64, point_lap, cell) - 1.0) * car.line_error
    };
    let off = k.lane + error + steered_off(line);
    let (dx, dz) = (px + tz * off - seen.p[0], pz - tx * off - seen.p[1]);
    let psi = seen.yaw * (PI / 180.0);
    let (sp, cp) = (sin(psi), cos(psi));
    let (fwd, left) = (dx * sp + dz * cp, dx * cp - dz * sp);
    let alpha = atan2(left, fwd);
    let delta = atan(2.0 * car.wheelbase * sin(alpha) / q.look_ahead) * (180.0 / PI);
    clamp(delta, -car.steer_max, car.steer_max)
}

#[inline(always)]
fn look(line: &Line, i: u32, reads: u32) {
    let a = reads + READ * i;
    let p = [lf(a), lf(a + 16)];
    let (s, lateral) = line.nearest(p);
    let speed = lf(a + 32);
    let car = line.course.car(i);
    let mut k = line.kept(i);
    if k.started == 0 {
        k.lap = 0;
        k.started = 1;
        let limit = max(
            0.5 * line.course.width - 0.5 * car.width - car.line_error,
            0.0,
        );
        k.lane = clamp(lateral, -limit, limit);
        k.target = 0.0;
        k.along = s;
    } else {
        if line.course.closed {
            if k.last_s - s > 0.5 * line.length {
                k.lap += 1;
            } else if s - k.last_s > 0.5 * line.length {
                k.lap -= 1;
            }
        }
        let slowed = (line.seen(i).speed - speed) / line.course.dt;
        if k.braking != 0 && speed > STOPPED && slowed > k.decel {
            k.decel = min(slowed, car.grip * line.course.g);
        }
        k.along += speed * line.course.dt;
    }
    if speed >= STOPPED {
        k.started = AWAY;
    }
    k.still = if speed < STOPPED {
        k.still.saturating_add(1)
    } else {
        0
    };
    k.last_s = s;
    let along = if line.course.closed {
        k.lap as f64 * line.length + s
    } else {
        s
    };
    line.see(
        i,
        &Seen {
            p,
            yaw: lf(a + 24),
            speed,
            s,
            lateral,
            along,
        },
    );
    line.keep(i, &k);
}

#[inline(always)]
fn decide(line: &Line, q: &Params, i: u32, out: u32) {
    let car = line.course.car(i);
    let mine = line.seen(i);
    let mut k = line.kept(i);
    if k.passing >= 0 {
        let them = line.seen(k.passing as u32);
        let clear = line.ahead(&them, &mine);
        if clear >= CLEAR_LENGTHS * car.length && clear < line.half() {
            k.passing = -1;
        }
    }
    if k.passing < 0 {
        k.target = if parked_ahead(line, i, q) {
            k.lane
        } else {
            0.0
        };
    }
    let skill = skill_of(&car);
    let bend = bend_target(line, &car, i, skill, &mine);
    let here = bend_target(line, &car, i, skill, &Seen { speed: 0.0, ..mine });
    let entering = bend < here && mine.speed > bend + JITTER;
    let mut target = caught_up(line, &car, q, i, bend);
    k.state = if k.passing >= 0 { PASSING } else { RACING };
    let mut held = false;
    if let Some((j, d)) = blocking(line, i, q, &k) {
        let them = line.seen(j);
        let a = decel(line, &car, i);
        let other = line.course.car(j);
        let reach = 0.5 * (car.length + other.length);
        let parked = line.parked(j);
        let room = if parked {
            q.gap + mine.speed * mine.speed / (2.0 * a) + q.look_ahead + MARGIN + swerve(q, &mine)
        } else {
            q.gap + max(mine.speed - them.speed, 0.0) + MARGIN
        };
        let there = bend_target(line, &car, i, skill, &Seen { s: them.s, ..mine });
        let slower = them.speed < min(mine.speed, there) - OVER || parked;
        if slower && k.passing != j as i32 && d - reach <= room {
            if let Some(lane) = pass_lane(line, i, &k, j, q) {
                k.passing = j as i32;
                k.target = lane;
                k.state = PASSING;
            }
        }
    }
    if let Some((limit, j)) = follow_limit(line, q, i, &k) {
        if limit < target {
            target = limit;
        }
        if limit < target + OVER && limit <= mine.speed + OVER {
            held = true;
            if k.passing != j as i32 {
                let them = line.seen(j);
                k.state = if them.speed < STOPPED {
                    WAITING
                } else {
                    FOLLOWING
                };
            }
        }
    }
    let v = mine.speed;
    let (drive, brake) = if v < target {
        k.braking = 0;
        (car.drive_max, 0.0)
    } else if v > target + OVER
        || entering
        || (k.braking != 0 && v > target)
        || (held && target < STOPPED)
    {
        k.braking = 1;
        (0.0, car.brake_max)
    } else {
        k.braking = 0;
        (0.0, 0.0)
    };
    let most = SIDEWAYS * line.course.dt;
    let moved = clamp(k.target - k.lane, -most, most);
    if !squeezes(line, q, i, k.lane, moved) {
        k.lane += moved;
    }
    let steer = steer_of(line, &car, q, i, &k, &mine);
    let (lane, along) = reported(&k, &mine);
    sf(out + DRIVE_AT + 8 * i, drive);
    sf(out + STEER_AT + 8 * i, steer);
    sf(out + BRAKE_AT + 8 * i, brake);
    sf(out + LANE_AT + 8 * i, lane);
    sf(out + ALONG_AT + 8 * i, along);
    si(out + STATE_AT + 4 * i, k.state);
    line.keep(i, &k);
}

#[inline(always)]
fn race(line: &Line, q: &Params, reads: u32, out: u32) -> i32 {
    let cars = line.course.cars;
    let mut i = 0;
    while i < cars {
        look(line, i, reads);
        i += 1;
    }
    let mut i = 0;
    while i < cars {
        decide(line, q, i, out);
        i += 1;
    }
    cars as i32
}

#[inline(always)]
fn params_of(q: u32) -> Params {
    Params {
        player: li(q),
        catch_up: li(q + 4) != 0,
        look_ahead: lf(q + 8),
        gap: lf(q + 16),
        pass: lf(q + 24),
        lead: lf(q + 32),
        ease: lf(q + 40),
        push: lf(q + 48),
        seed: l32(q + 56) as u64 | (l32(q + 60) as u64) << 32,
    }
}

#[no_mangle]
pub unsafe extern "C" fn step(s: i32, t: i32, q: i32, c: i32, o: i32) -> i32 {
    let course = Course::of(t as u32);
    if course.n < 3
        || course.n > MAX_POINTS
        || course.cars as usize > MAX_CARS
        || !(course.dt > 0.0)
    {
        return -1;
    }
    let line = line_of(s as u32, course);
    race(&line, &params_of(q as u32), c as u32, o as u32)
}
