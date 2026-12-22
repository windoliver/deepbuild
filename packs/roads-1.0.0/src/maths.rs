pub const GOLDEN: u64 = 0x9e3779b97f4a7c15;

#[inline(always)]
pub fn l32(a: u32) -> u32 {
    unsafe { (a as usize as *const u32).read_unaligned() }
}
#[inline(always)]
pub fn s32(a: u32, v: u32) {
    unsafe { (a as usize as *mut u32).write_unaligned(v) }
}
#[inline(always)]
pub fn li(a: u32) -> i32 {
    l32(a) as i32
}
#[inline(always)]
pub fn si(a: u32, v: i32) {
    s32(a, v as u32)
}
#[inline(always)]
pub fn l64(a: u32) -> u64 {
    unsafe { (a as usize as *const u64).read_unaligned() }
}
#[inline(always)]
pub fn s64(a: u32, v: u64) {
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
pub fn abs(x: f64) -> f64 {
    if x < 0.0 {
        -x
    } else {
        x
    }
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
    max(lo, min(hi, x))
}
#[inline(always)]
pub fn ln(x: f64) -> f64 {
    let bits = x.to_bits();
    let mut e = ((bits >> 52) & 0x7ff) as i32 - 1023;
    let mut m = f64::from_bits((bits & 0x000f_ffff_ffff_ffff) | (1023u64 << 52));
    if m > core::f64::consts::SQRT_2 {
        m *= 0.5;
        e += 1;
    }
    let z = (m - 1.0) / (m + 1.0);
    let w = z * z;
    let series = 1.0
        + w * (1.0 / 3.0
            + w * (0.2
                + w * (1.0 / 7.0
                    + w * (1.0 / 9.0 + w * (1.0 / 11.0 + w * (1.0 / 13.0 + w * (1.0 / 15.0)))))));
    e as f64 * core::f64::consts::LN_2 + 2.0 * z * series
}
#[inline(always)]
pub fn atan(x: f64) -> f64 {
    let negative = x < 0.0;
    let mut x = abs(x);
    let (hi, reduced) = if x < 0.4375 {
        (0.0, false)
    } else if x < 0.6875 {
        x = (2.0 * x - 1.0) / (2.0 + x);
        (4.63647609000806093515e-01, true)
    } else if x < 1.1875 {
        x = (x - 1.0) / (x + 1.0);
        (7.85398163397448278999e-01, true)
    } else if x < 2.4375 {
        x = (x - 1.5) / (1.0 + 1.5 * x);
        (9.82793723247329054082e-01, true)
    } else {
        x = -1.0 / x;
        (1.57079632679489655800e+00, true)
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
        hi - (x * (s1 + s2) - x)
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
pub fn atan2(y: f64, x: f64) -> f64 {
    const PI: f64 = core::f64::consts::PI;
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
pub fn mix(mut z: u64) -> u64 {
    z = z.wrapping_add(GOLDEN);
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d049bb133111eb);
    z ^ (z >> 31)
}
#[inline(always)]
pub fn drawn(at: u32) -> f64 {
    let z = l64(at).wrapping_add(GOLDEN);
    s64(at, z);
    fraction(mix(z))
}
#[inline(always)]
pub fn fraction(z: u64) -> f64 {
    (z >> 11) as f64 / (1u64 << 53) as f64
}
#[inline(always)]
pub fn rem(a: i64, n: i64) -> i64 {
    match a.checked_rem(n) {
        Some(r) if r < 0 => r + n,
        Some(r) => r,
        None => 0,
    }
}

#[inline(always)]
pub fn max_i(a: i64, b: i64) -> i64 {
    if a > b {
        a
    } else {
        b
    }
}
