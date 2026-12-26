pub const PI: f64 = core::f64::consts::PI;
const RADIAN: f64 = 180.0 / PI;

pub type V2 = [f64; 2];

#[inline(always)]
pub fn li(a: u32) -> i32 {
    unsafe { (a as usize as *const i32).read_unaligned() }
}
#[inline(always)]
pub fn si(a: u32, v: i32) {
    unsafe { (a as usize as *mut i32).write_unaligned(v) }
}
#[inline(always)]
pub fn ll(a: u32) -> u64 {
    unsafe { (a as usize as *const u64).read_unaligned() }
}
#[inline(always)]
pub fn sl(a: u32, v: u64) {
    unsafe { (a as usize as *mut u64).write_unaligned(v) }
}
#[inline(always)]
pub fn lf(a: u32) -> f64 {
    unsafe { (a as usize as *const f64).read_unaligned() }
}
#[inline(always)]
pub fn sf(a: u32, v: f64) {
    unsafe { (a as usize as *mut f64).write_unaligned(v) }
}
#[inline(always)]
pub fn l2(a: u32) -> V2 {
    [lf(a), lf(a + 8)]
}
#[inline(always)]
pub fn s2(a: u32, v: V2) {
    sf(a, v[0]);
    sf(a + 8, v[1]);
}

#[inline(always)]
pub fn abs(x: f64) -> f64 {
    f64::from_bits(x.to_bits() & (u64::MAX >> 1))
}
#[inline(always)]
pub fn min(a: f64, b: f64) -> f64 {
    if a < b {
        a
    } else {
        b
    }
}
#[inline(always)]
pub fn max(a: f64, b: f64) -> f64 {
    if a > b {
        a
    } else {
        b
    }
}
#[inline(always)]
pub fn clamp(x: f64, lo: f64, hi: f64) -> f64 {
    min(max(x, lo), hi)
}
#[inline(always)]
pub fn sub(a: V2, b: V2) -> V2 {
    [a[0] - b[0], a[1] - b[1]]
}
#[inline(always)]
pub fn dot(a: V2, b: V2) -> f64 {
    a[0] * b[0] + a[1] * b[1]
}
#[inline(always)]
pub fn along(a: V2, d: V2, share: f64) -> V2 {
    [a[0] + d[0] * share, a[1] + d[1] * share]
}

#[inline(always)]
pub fn sqrt(x: f64) -> f64 {
    if !(x > 0.0) {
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
pub fn length(a: V2) -> f64 {
    sqrt(dot(a, a))
}

const TERMS: u32 = 22;
const FOLD: f64 = 0.414_213_562_373_095_03;

#[inline(always)]
fn atan_unit(x: f64) -> f64 {
    let (from, z) = if x > FOLD {
        (PI / 4.0, (x - 1.0) / (x + 1.0))
    } else {
        (0.0, x)
    };
    let z2 = z * z;
    let mut s = 1.0 / (2 * TERMS + 1) as f64;
    let mut n = TERMS;
    while n > 0 {
        n -= 1;
        s = 1.0 / (2 * n + 1) as f64 - z2 * s;
    }
    from + z * s
}
#[inline(never)]
pub fn bearing(along: f64, across: f64) -> f64 {
    let (x, y) = (abs(along), abs(across));
    if x == 0.0 && y == 0.0 {
        return 0.0;
    }
    let a = if y <= x {
        atan_unit(y / x)
    } else {
        PI / 2.0 - atan_unit(x / y)
    };
    let a = if along < 0.0 { PI - a } else { a };
    (if across < 0.0 { -a } else { a }) * RADIAN
}
#[inline(always)]
pub fn turned(from: f64, to: f64) -> f64 {
    let d = abs(to - from);
    let d = d - ((d / 360.0) as i64 * 360) as f64;
    if d > 180.0 {
        360.0 - d
    } else {
        d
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
pub fn hash(seed: u64, number: u64) -> u64 {
    mix(mix(seed) ^ number)
}
