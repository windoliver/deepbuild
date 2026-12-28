#![cfg_attr(target_arch = "wasm32", no_std)]
#![allow(
    non_upper_case_globals,
    unexpected_cfgs,
    dead_code,
    clippy::missing_safety_doc
)]

#[cfg(target_arch = "wasm32")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

const PARAMS: usize = 64;
#[cfg(cam)]
const ASSETS: usize = 2 * (4 + 16 + 16 * 4096);
#[cfg(not(cam))]
const ASSETS: usize = 16;
#[cfg(gear)]
const VERTICES: usize = 196_608;
#[cfg(not(gear))]
const VERTICES: usize = 16_384;
const INDICES: usize = 3 * VERTICES;
const OUT: usize = 8 + 32 * VERTICES + 4 * INDICES;
const POINTS: usize = VERTICES / 2;

#[no_mangle]
pub static mut params_at: [u8; PARAMS] = [0; PARAMS];
#[no_mangle]
pub static mut assets_at: [u8; ASSETS] = [0; ASSETS];
#[no_mangle]
pub static mut out_at: [u8; OUT] = [0; OUT];
static mut OUTLINE: [[f64; 2]; POINTS] = [[0.0; 2]; POINTS];

const PI: f64 = core::f64::consts::PI;
const METRES_PER_MM: f64 = 0.001;
const WELD_CLEAR_MM: f64 = 0.02;
const CHORD_ERROR_MM: f64 = 0.0005;
const SMOOTH_COSINE: f64 = 0.94;

fn refuse() -> ! {
    #[cfg(target_arch = "wasm32")]
    core::arch::wasm32::unreachable();
    #[cfg(not(target_arch = "wasm32"))]
    panic!("refused");
}

fn require(holds: bool) {
    if !holds {
        refuse();
    }
}

fn abs(x: f64) -> f64 {
    if x < 0.0 {
        -x
    } else {
        x
    }
}

fn sqrt(x: f64) -> f64 {
    if !(x > 0.0) {
        return 0.0;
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

fn cube_root(y: f64, near: f64) -> f64 {
    if !(y > 0.0) {
        return 0.0;
    }
    let mut t = if near > 0.0 { near } else { 1.0 };
    let mut i = 0;
    while i < 48 {
        t = (2.0 * t + y / (t * t)) / 3.0;
        i += 1;
    }
    t
}

fn floor(x: f64) -> f64 {
    let t = x as i64 as f64;
    if t > x {
        t - 1.0
    } else {
        t
    }
}

fn ceil(x: f64) -> f64 {
    -floor(-x)
}

fn sine_kernel(x: f64) -> f64 {
    let z = x * x;
    let r = 8.33333333332248946124e-03
        + z * (-1.98412698298579493134e-04
            + z * (2.75573137070700676789e-06
                + z * (-2.50507602534068634195e-08 + z * 1.58969099521155010221e-10)));
    x + z * x * (-1.66666666666666324348e-01 + z * r)
}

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

fn quarter_turns(x: f64) -> (i64, f64) {
    let n = floor(x * (2.0 / PI) + 0.5);
    let y = (x - n * 1.57079632673412561417e+00) - n * 6.07710050650619224932e-11;
    (((n as i64) % 4 + 4) % 4, y)
}

fn sin(x: f64) -> f64 {
    let (q, y) = quarter_turns(x);
    match q {
        0 => sine_kernel(y),
        1 => cosine_kernel(y),
        2 => -sine_kernel(y),
        _ => -cosine_kernel(y),
    }
}

fn cos(x: f64) -> f64 {
    let (q, y) = quarter_turns(x);
    match q {
        0 => cosine_kernel(y),
        1 => -sine_kernel(y),
        2 => -cosine_kernel(y),
        _ => sine_kernel(y),
    }
}

fn atan(x: f64) -> f64 {
    const HI: [f64; 4] = [
        4.63647609000806093515e-01,
        7.85398163397448278999e-01,
        9.82793723247329054082e-01,
        1.57079632679489655800e+00,
    ];
    const LO: [f64; 4] = [
        2.26987774529616870924e-17,
        3.06161699786838301793e-17,
        1.39033110312309984516e-17,
        6.12323399573676603587e-17,
    ];
    const T: [f64; 11] = [
        3.33333333333329318027e-01,
        -1.99999999998764832476e-01,
        1.42857142725034663711e-01,
        -1.11111104054623557880e-01,
        9.09088713343650656196e-02,
        -7.69187620504482999495e-02,
        6.66107313738753120669e-02,
        -5.83357013379057348645e-02,
        4.97687799461593236017e-02,
        -3.65315727442169155270e-02,
        1.62858201153657823623e-02,
    ];
    let negative = x < 0.0;
    let mut x = abs(x);
    let id: i32;
    if x < 0.4375 {
        if x < 7.450580596923828e-9 {
            return if negative { -x } else { x };
        }
        id = -1;
    } else if x < 1.1875 {
        if x < 0.6875 {
            id = 0;
            x = (2.0 * x - 1.0) / (2.0 + x);
        } else {
            id = 1;
            x = (x - 1.0) / (x + 1.0);
        }
    } else if x < 2.4375 {
        id = 2;
        x = (x - 1.5) / (1.0 + 1.5 * x);
    } else {
        id = 3;
        x = -1.0 / x;
    }
    let z = x * x;
    let w = z * z;
    let s1 = z * (T[0] + w * (T[2] + w * (T[4] + w * (T[6] + w * (T[8] + w * T[10])))));
    let s2 = w * (T[1] + w * (T[3] + w * (T[5] + w * (T[7] + w * T[9]))));
    if id < 0 {
        let r = x - x * (s1 + s2);
        return if negative { -r } else { r };
    }
    let k = id as usize;
    let r = HI[k] - ((x * (s1 + s2) - LO[k]) - x);
    if negative {
        -r
    } else {
        r
    }
}

unsafe fn number(slot: usize) -> f64 {
    (core::ptr::addr_of!(params_at) as *const f64)
        .add(slot)
        .read_unaligned()
}

unsafe fn whole(slot: usize) -> i64 {
    (core::ptr::addr_of!(params_at) as *const i64)
        .add(slot)
        .read_unaligned()
}

unsafe fn outline(k: usize) -> [f64; 2] {
    require(k < POINTS);
    (core::ptr::addr_of!(OUTLINE) as *const [f64; 2])
        .add(k)
        .read()
}

unsafe fn set_outline(k: usize, p: [f64; 2]) {
    require(k < POINTS);
    (core::ptr::addr_of_mut!(OUTLINE) as *mut [f64; 2])
        .add(k)
        .write(p);
}

struct Mesh {
    writing: bool,
    total: usize,
    vertices: usize,
    indices: usize,
}

impl Mesh {
    unsafe fn vertex(&mut self, p: [f64; 2], z: f64, n: [f64; 3]) -> u32 {
        let k = self.vertices;
        if self.writing {
            let base = core::ptr::addr_of_mut!(out_at) as *mut u8;
            let at = base.add(8 + 12 * k) as *mut f32;
            at.write_unaligned((p[0] * METRES_PER_MM) as f32);
            at.add(1).write_unaligned((p[1] * METRES_PER_MM) as f32);
            at.add(2).write_unaligned((z * METRES_PER_MM) as f32);
            let normal = base.add(8 + 12 * self.total + 12 * k) as *mut f32;
            normal.write_unaligned(n[0] as f32);
            normal.add(1).write_unaligned(n[1] as f32);
            normal.add(2).write_unaligned(n[2] as f32);
        }
        self.vertices += 1;
        k as u32
    }

    unsafe fn triangle(&mut self, a: u32, b: u32, c: u32) {
        if self.writing {
            let base = core::ptr::addr_of_mut!(out_at) as *mut u8;
            let at = base.add(8 + 32 * self.total + 4 * self.indices) as *mut u32;
            at.write_unaligned(a);
            at.add(1).write_unaligned(b);
            at.add(2).write_unaligned(c);
        }
        self.indices += 3;
    }

    unsafe fn facing(&mut self, front: bool, a: u32, b: u32, c: u32) {
        if front {
            self.triangle(a, b, c);
        } else {
            self.triangle(a, c, b);
        }
    }
}

unsafe fn edge_normal(first: usize, count: usize, j: usize, outward: f64) -> [f64; 2] {
    let a = outline(first + j % count);
    let b = outline(first + (j + 1) % count);
    let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
    let length = sqrt(dx * dx + dy * dy);
    require(length >= WELD_CLEAR_MM * 0.6);
    [outward * dy / length, -outward * dx / length]
}

unsafe fn corner(first: usize, count: usize, j: usize, outward: f64) -> Option<[f64; 2]> {
    let before = edge_normal(first, count, j + count - 1, outward);
    let after = edge_normal(first, count, j, outward);
    if before[0] * after[0] + before[1] * after[1] <= SMOOTH_COSINE {
        return None;
    }
    let (x, y) = (before[0] + after[0], before[1] + after[1]);
    let length = sqrt(x * x + y * y);
    Some([x / length, y / length])
}

unsafe fn rail(mesh: &mut Mesh, at: usize, n: [f64; 2], half: f64) -> (u32, u32) {
    let p = outline(at);
    (
        mesh.vertex(p, half, [n[0], n[1], 0.0]),
        mesh.vertex(p, -half, [n[0], n[1], 0.0]),
    )
}

unsafe fn walls(mesh: &mut Mesh, first: usize, count: usize, half: f64, outward: f64) {
    let mut opening = None;
    let mut carried = (0u32, 0u32);
    let mut j = 0;
    while j < count {
        let flat = edge_normal(first, count, j, outward);
        let start = match corner(first, count, j, outward) {
            Some(n) if j == 0 => {
                let made = rail(mesh, first, n, half);
                opening = Some(made);
                made
            }
            Some(_) => carried,
            None => rail(mesh, first + j, flat, half),
        };
        let next = (j + 1) % count;
        let end = match corner(first, count, next, outward) {
            Some(n) if next != 0 => rail(mesh, first + next, n, half),
            Some(n) => match opening {
                Some(made) => made,
                None => rail(mesh, first + next, n, half),
            },
            None => rail(mesh, first + next, flat, half),
        };
        carried = end;
        mesh.facing(outward > 0.0, start.0, start.1, end.1);
        mesh.facing(outward > 0.0, start.0, end.1, end.0);
        j += 1;
    }
}

unsafe fn caps(mesh: &mut Mesh, points: usize, half: f64) -> (u32, u32) {
    let front = mesh.vertices as u32;
    let mut k = 0;
    while k < points {
        mesh.vertex(outline(k), half, [0.0, 0.0, 1.0]);
        k += 1;
    }
    let back = mesh.vertices as u32;
    k = 0;
    while k < points {
        mesh.vertex(outline(k), -half, [0.0, 0.0, -1.0]);
        k += 1;
    }
    (front, back)
}

unsafe fn both(mesh: &mut Mesh, sides: (u32, u32), a: usize, b: usize, c: usize) {
    mesh.triangle(sides.0 + a as u32, sides.0 + b as u32, sides.0 + c as u32);
    mesh.triangle(sides.1 + a as u32, sides.1 + c as u32, sides.1 + b as u32);
}

unsafe fn spaced(first: usize, count: usize) {
    let mut j = 0;
    while j < count {
        let a = outline(first + j);
        let b = outline(first + (j + 1) % count);
        let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
        require(dx * dx + dy * dy >= WELD_CLEAR_MM * WELD_CLEAR_MM * 0.36);
        j += 1;
    }
}

#[cfg(gear)]
mod shape {
    use super::*;

    const MOST_CHORDS: usize = 64;

    struct Tooth {
        chords: usize,
        flank: [[f64; 2]; MOST_CHORDS + 1],
        rooted: bool,
        root: f64,
        root_half: f64,
        tip: f64,
        tip_half: f64,
        tips: usize,
        gaps: usize,
        gap: f64,
    }

    impl Tooth {
        fn points(&self) -> usize {
            2 * (self.rooted as usize) + 2 * (self.chords + 1) + self.tips + self.gaps
        }
        fn rising(&self, i: usize) -> usize {
            self.rooted as usize + i
        }
        fn tip_point(&self, j: usize) -> usize {
            self.rooted as usize + self.chords + 1 + j
        }
        fn falling(&self, i: usize) -> usize {
            self.rooted as usize + self.chords + 1 + self.tips + (self.chords - i)
        }
        fn base_left(&self) -> usize {
            self.points() - self.gaps - 1
        }
    }

    fn tooth(teeth: f64, module: f64, alpha: f64, backlash: f64) -> Tooth {
        let pitch = teeth * module / 2.0;
        let base = pitch * cos(alpha);
        let tip = pitch + module;
        let root = pitch - 1.25 * module;
        let involute = sin(alpha) / cos(alpha) - alpha;
        let half_at_pitch = (PI * module / 2.0 - backlash) / (2.0 * pitch);
        let rooted = root < base;
        let start = if !rooted {
            root
        } else if base - root < 1.5 * WELD_CLEAR_MM {
            root + 1.5 * WELD_CLEAR_MM
        } else {
            base
        };
        let roll = |radius: f64| sqrt((radius / base) * (radius / base) - 1.0);
        let half = |t: f64| half_at_pitch + involute - (t - atan(t));
        let (t0, t1) = (roll(start), roll(tip));
        let (w0, w1) = (t0 * sqrt(t0), t1 * sqrt(t1));
        let wanted = ceil(sqrt(base * (w1 - w0) * (w1 - w0) / (18.0 * CHORD_ERROR_MM)));
        let mut chords = if wanted < 4.0 {
            4
        } else if wanted > MOST_CHORDS as f64 {
            MOST_CHORDS
        } else {
            wanted as usize
        };
        let mut flank = [[0.0; 2]; MOST_CHORDS + 1];
        loop {
            let mut shortest = f64::INFINITY;
            let mut i = 0;
            while i <= chords {
                let w = w0 + (w1 - w0) * i as f64 / chords as f64;
                let near = t0 + (t1 - t0) * i as f64 / chords as f64;
                let t = if i == 0 {
                    t0
                } else if i == chords {
                    t1
                } else {
                    cube_root(w * w, near)
                };
                let radius = base * sqrt(1.0 + t * t);
                let angle = half(t);
                flank[i] = [radius * cos(angle), radius * sin(angle)];
                if i > 0 {
                    let (dx, dy) = (flank[i][0] - flank[i - 1][0], flank[i][1] - flank[i - 1][1]);
                    let length = sqrt(dx * dx + dy * dy);
                    if length < shortest {
                        shortest = length;
                    }
                }
                i += 1;
            }
            if shortest >= WELD_CLEAR_MM || chords == 1 {
                require(shortest >= WELD_CLEAR_MM);
                break;
            }
            chords -= 1;
        }
        #[cfg(straight_teeth)]
        {
            let (a, b) = (flank[0], flank[chords]);
            let mut i = 1;
            while i < chords {
                let s = i as f64 / chords as f64;
                flank[i] = [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
                i += 1;
            }
        }
        let tip_half = half(t1);
        let root_half = half(t0);
        let tip_land = 2.0 * tip_half * tip;
        require(tip_land >= WELD_CLEAR_MM);
        let gap = 2.0 * PI / teeth - 2.0 * root_half;
        require(gap * root >= WELD_CLEAR_MM);
        Tooth {
            chords,
            flank,
            rooted,
            root,
            root_half,
            tip,
            tip_half,
            tips: if tip_land >= 10.0 * WELD_CLEAR_MM {
                2
            } else {
                0
            },
            gaps: if gap * root >= 10.0 * WELD_CLEAR_MM {
                2
            } else {
                0
            },
            gap,
        }
    }

    unsafe fn around(k: &mut usize, turn: (f64, f64), radius: f64, angle: f64) {
        let (x, y) = (radius * cos(angle), radius * sin(angle));
        set_outline(*k, [x * turn.0 - y * turn.1, x * turn.1 + y * turn.0]);
        *k += 1;
    }

    unsafe fn placed(k: &mut usize, turn: (f64, f64), p: [f64; 2], side: f64) {
        let (x, y) = (p[0], side * p[1]);
        set_outline(*k, [x * turn.0 - y * turn.1, x * turn.1 + y * turn.0]);
        *k += 1;
    }

    fn bore_points(radius: f64) -> usize {
        let wanted = ceil(PI * sqrt(radius / (8.0 * CHORD_ERROR_MM)));
        let most = floor(2.0 * PI * radius / WELD_CLEAR_MM);
        let n = if wanted > most { most } else { wanted };
        if n < 12.0 {
            12
        } else if n > 256.0 {
            256
        } else {
            n as usize
        }
    }

    pub unsafe fn build(mesh: &mut Mesh) {
        let (backlash, bore, module) = (number(0), number(1), number(2));
        let (alpha, teeth, width) = (number(3) * PI / 180.0, whole(4), number(5));
        require(teeth >= 3 && teeth <= 400 && module > 0.0 && width > 0.0);
        require(alpha > 0.0 && alpha < PI / 4.0 && backlash >= 0.0 && bore >= 0.0);
        let count = teeth as usize;
        let t = tooth(teeth as f64, module, alpha, backlash);
        let per = t.points();
        let outer = count * per;
        let hole = bore / 2.0;
        require(hole == 0.0 || (hole >= 5.0 * WELD_CLEAR_MM && hole <= t.root - 0.25 * module));
        let inner = if hole > 0.0 { bore_points(hole) } else { 1 };
        let step = 2.0 * PI / teeth as f64;
        let mut k = 0;
        let mut tooth_at = 0;
        while tooth_at < count {
            let angle = step * tooth_at as f64;
            let turn = (cos(angle), sin(angle));
            if t.rooted {
                around(&mut k, turn, t.root, -t.root_half);
            }
            let mut i = 0;
            while i <= t.chords {
                placed(&mut k, turn, t.flank[i], -1.0);
                i += 1;
            }
            let mut j = 1;
            while j <= t.tips {
                let a = -t.tip_half + 2.0 * t.tip_half * j as f64 / (t.tips + 1) as f64;
                around(&mut k, turn, t.tip, a);
                j += 1;
            }
            i = t.chords + 1;
            while i > 0 {
                i -= 1;
                placed(&mut k, turn, t.flank[i], 1.0);
            }
            if t.rooted {
                around(&mut k, turn, t.root, t.root_half);
            }
            j = 1;
            while j <= t.gaps {
                let a = t.root_half + t.gap * j as f64 / (t.gaps + 1) as f64;
                around(&mut k, turn, t.root, a);
                j += 1;
            }
            tooth_at += 1;
        }
        let first_angle = -t.root_half;
        if hole > 0.0 {
            let mut i = 0;
            while i < inner {
                let a = first_angle + 2.0 * PI * i as f64 / inner as f64;
                set_outline(k, [hole * cos(a), hole * sin(a)]);
                k += 1;
                i += 1;
            }
            spaced(outer, inner);
        } else {
            set_outline(k, [0.0, 0.0]);
            k += 1;
        }
        spaced(0, outer);
        let half = width / 2.0;
        let sides = caps(mesh, k, half);
        tooth_at = 0;
        while tooth_at < count {
            let at = tooth_at * per;
            let mut low = (at, at + t.base_left());
            let mut i = if t.rooted { 0 } else { 1 };
            while i <= t.chords {
                let high = (at + t.rising(i), at + t.falling(i));
                both(mesh, sides, low.0, high.0, high.1);
                both(mesh, sides, low.0, high.1, low.1);
                low = high;
                i += 1;
            }
            let mut j = 0;
            while j < t.tips {
                let next = if j + 1 == t.tips {
                    at + t.falling(t.chords)
                } else {
                    at + t.tip_point(j + 1)
                };
                both(
                    mesh,
                    sides,
                    at + t.rising(t.chords),
                    at + t.tip_point(j),
                    next,
                );
                j += 1;
            }
            tooth_at += 1;
        }
        let rim = 2 + t.gaps;
        let rim_point = |n: usize| {
            let (tooth_at, q) = ((n / rim) % count, n % rim);
            let at = tooth_at * per;
            match q {
                0 => at,
                1 => at + t.base_left(),
                _ => at + t.base_left() + q - 1,
            }
        };
        let rim_angle = |n: usize| {
            let (turns, q) = (n / rim, n % rim);
            let within = match q {
                0 => -t.root_half,
                1 => t.root_half,
                _ => t.root_half + t.gap * (q - 1) as f64 / (t.gaps + 1) as f64,
            };
            step * turns as f64 + within
        };
        let (mut o, mut i) = (0, 0);
        let rims = count * rim;
        while o < rims || (hole > 0.0 && i < inner) {
            let here = outer + if hole > 0.0 { i % inner } else { 0 };
            let inner_next = first_angle + 2.0 * PI * (i + 1) as f64 / inner as f64;
            let advance_rim =
                hole == 0.0 || i >= inner || (o < rims && rim_angle(o + 1) <= inner_next);
            if advance_rim {
                both(mesh, sides, here, rim_point(o), rim_point(o + 1));
                o += 1;
            } else {
                both(mesh, sides, here, rim_point(o), outer + (i + 1) % inner);
                i += 1;
            }
        }
        walls(mesh, 0, outer, half, 1.0);
        if hole > 0.0 {
            walls(mesh, outer, inner, half, -1.0);
        }
    }
}

#[cfg(rack)]
mod shape {
    use super::*;

    pub unsafe fn build(mesh: &mut Mesh) {
        let (height, module, alpha) = (number(0), number(1), number(2) * PI / 180.0);
        let (teeth, width) = (whole(3), number(4));
        require(teeth >= 1 && teeth <= 400 && module > 0.0 && width > 0.0);
        require(alpha > 0.0 && alpha < PI / 4.0);
        let count = teeth as usize;
        let pitch = PI * module;
        let slope = sin(alpha) / cos(alpha);
        let at_root = pitch / 4.0 + 1.25 * module * slope;
        let at_tip = pitch / 4.0 - module * slope;
        let (tip, root, back) = (module, -1.25 * module, module - height);
        require(2.0 * at_tip >= WELD_CLEAR_MM && pitch - 2.0 * at_root >= 2.0 * WELD_CLEAR_MM);
        require(root - back >= WELD_CLEAR_MM);
        let length = count as f64 * pitch;
        let centre = |tooth: usize| (tooth as f64 - (count as f64 - 1.0) / 2.0) * pitch;
        set_outline(0, [-length / 2.0, back]);
        set_outline(1, [length / 2.0, back]);
        set_outline(2, [length / 2.0, root]);
        let mut k = 3;
        let mut tooth = count;
        while tooth > 0 {
            tooth -= 1;
            let x = centre(tooth);
            set_outline(k, [x + at_root, root]);
            set_outline(k + 1, [x + at_tip, tip]);
            set_outline(k + 2, [x - at_tip, tip]);
            set_outline(k + 3, [x - at_root, root]);
            k += 4;
        }
        set_outline(k, [-length / 2.0, root]);
        k += 1;
        spaced(0, k);
        let half = width / 2.0;
        let sides = caps(mesh, k, half);
        both(mesh, sides, 0, 1, 2);
        let mut last_on_root = 2;
        let mut right = 3;
        while right + 3 < k {
            both(mesh, sides, 0, last_on_root, right);
            both(mesh, sides, 0, right, right + 3);
            both(mesh, sides, right + 3, right, right + 1);
            both(mesh, sides, right + 3, right + 1, right + 2);
            last_on_root = right + 3;
            right += 4;
        }
        both(mesh, sides, 0, last_on_root, k - 1);
        walls(mesh, 0, k, half, 1.0);
    }
}

#[cfg(cam)]
mod shape {
    use super::*;

    const DIRECTIONS: usize = 1440;
    const KNOTS: usize = 4096;

    #[derive(Clone, Copy)]
    struct Knots {
        at: usize,
        count: usize,
    }

    struct Lift {
        knots: Knots,
        monotone: bool,
        slopes: [f64; KNOTS],
    }

    unsafe fn word(at: usize) -> u32 {
        (core::ptr::addr_of!(assets_at) as *const u8)
            .add(at)
            .cast::<u32>()
            .read_unaligned()
    }

    unsafe fn knot(knots: Knots, column: usize, i: usize) -> f64 {
        (core::ptr::addr_of!(assets_at) as *const u8)
            .add(knots.at + 20 + 8 * (column * knots.count + i))
            .cast::<f64>()
            .read_unaligned()
    }

    unsafe fn lift() -> Lift {
        let shipped = word(0) as usize;
        require(shipped >= 16 && shipped + 8 <= ASSETS / 2);
        let at = if word(4 + shipped) != 0 {
            4 + shipped
        } else {
            0
        };
        let length = word(at) as usize;
        require(length >= 16 && at + 4 + length <= ASSETS);
        require(word(at + 4) == 0x4241_5446 && word(at + 8) == 1 && word(at + 12) <= 1);
        let count = word(at + 16) as usize;
        require(count >= 2 && count <= KNOTS && length == 16 + 16 * count);
        let knots = Knots { at, count };
        let mut table = Lift {
            knots,
            monotone: word(at + 12) == 1,
            slopes: [0.0; KNOTS],
        };
        require(knot(knots, 0, 0) <= 0.0 && knot(knots, 0, count - 1) >= 360.0);
        if !table.monotone {
            return table;
        }
        let secant = |i: usize| {
            (knot(knots, 1, i + 1) - knot(knots, 1, i))
                / (knot(knots, 0, i + 1) - knot(knots, 0, i))
        };
        let m = &mut table.slopes;
        m[0] = secant(0);
        m[count - 1] = secant(count - 2);
        let mut i = 1;
        while i + 1 < count {
            let (before, after) = (secant(i - 1), secant(i));
            m[i] = if before * after <= 0.0 {
                0.0
            } else {
                (before + after) / 2.0
            };
            i += 1;
        }
        i = 0;
        while i + 1 < count {
            let d = secant(i);
            if d == 0.0 {
                m[i] = 0.0;
                m[i + 1] = 0.0;
                i += 1;
                continue;
            }
            let (a, b) = (m[i] / d, m[i + 1] / d);
            if a < 0.0 {
                m[i] = 0.0;
            }
            if b < 0.0 {
                m[i + 1] = 0.0;
            }
            let (a, b) = (if a > 0.0 { a } else { 0.0 }, if b > 0.0 { b } else { 0.0 });
            let s = a * a + b * b;
            if s > 9.0 {
                let tau = 3.0 / sqrt(s);
                m[i] = tau * a * d;
                m[i + 1] = tau * b * d;
            }
            i += 1;
        }
        table
    }

    unsafe fn lift_at(table: &Lift, t: f64) -> f64 {
        let (n, table_knots) = (table.knots.count, table.knots);
        if t <= knot(table_knots, 0, 0) {
            return knot(table_knots, 1, 0);
        }
        if t >= knot(table_knots, 0, n - 1) {
            return knot(table_knots, 1, n - 1);
        }
        let (mut low, mut high) = (0, n - 1);
        while high - low > 1 {
            let middle = (low + high) / 2;
            if knot(table_knots, 0, middle) <= t {
                low = middle;
            } else {
                high = middle;
            }
        }
        let (x0, x1) = (knot(table_knots, 0, low), knot(table_knots, 0, low + 1));
        let (y0, y1) = (knot(table_knots, 1, low), knot(table_knots, 1, low + 1));
        let h = x1 - x0;
        let s = (t - x0) / h;
        let v = if table.monotone {
            let (s2, s3) = (s * s, s * s * s);
            (2.0 * s3 - 3.0 * s2 + 1.0) * y0
                + (s3 - 2.0 * s2 + s) * h * table.slopes[low]
                + (-2.0 * s3 + 3.0 * s2) * y1
                + (s3 - s2) * h * table.slopes[low + 1]
        } else {
            y0 + (y1 - y0) * s
        };
        let (least, most) = if y0 < y1 { (y0, y1) } else { (y1, y0) };
        if v < least {
            least
        } else if v > most {
            most
        } else {
            v
        }
    }

    #[cfg(other_table)]
    unsafe fn shown_lift(table: &Lift, degrees: f64) -> f64 {
        let mut most = 0.0;
        let mut i = 0;
        while i < table.knots.count {
            let y = knot(table.knots, 1, i);
            if y > most {
                most = y;
            }
            i += 1;
        }
        most / 2.0 * (1.0 - cos(degrees * PI / 180.0))
    }

    #[cfg(not(other_table))]
    unsafe fn shown_lift(table: &Lift, degrees: f64) -> f64 {
        lift_at(table, degrees)
    }

    static mut TURNS: [[f64; 2]; DIRECTIONS] = [[0.0; 2]; DIRECTIONS];

    unsafe fn turn_every_direction() {
        let mut i = 0;
        while i < DIRECTIONS {
            let a = 2.0 * PI * i as f64 / DIRECTIONS as f64;
            (core::ptr::addr_of_mut!(TURNS) as *mut [f64; 2])
                .add(i)
                .write([sin(a), cos(a)]);
            i += 1;
        }
    }

    unsafe fn direction(i: usize) -> (f64, f64) {
        let t = (core::ptr::addr_of!(TURNS) as *const [f64; 2])
            .add(i % DIRECTIONS)
            .read();
        (t[0], t[1])
    }

    fn crossing(a: (f64, f64, f64), b: (f64, f64, f64)) -> [f64; 2] {
        let det = a.0 * b.1 - a.1 * b.0;
        [(a.2 * b.1 - a.1 * b.2) / det, (a.0 * b.2 - a.2 * b.0) / det]
    }

    unsafe fn under_a_flat_face(reach: &[f64; DIRECTIONS]) -> usize {
        let mut dual = [[0.0f64; 2]; DIRECTIONS];
        let mut start = 0;
        let mut i = 0;
        while i < DIRECTIONS {
            let (x, y) = direction(i);
            dual[i] = [x / reach[i], y / reach[i]];
            if reach[i] < reach[start] {
                start = i;
            }
            i += 1;
        }
        let mut kept = [0usize; DIRECTIONS + 1];
        let mut held = 0;
        let mut step = 0;
        while step <= DIRECTIONS {
            let at = (start + step) % DIRECTIONS;
            let c = dual[at];
            while held >= 2 {
                let (a, b) = (dual[kept[held - 2]], dual[kept[held - 1]]);
                let turn = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
                if turn < 0.0 {
                    break;
                }
                held -= 1;
            }
            kept[held] = at;
            held += 1;
            step += 1;
        }
        held -= 1;
        require(held >= 3);
        let line = |i: usize| {
            let (x, y) = direction(i);
            (x, y, reach[i])
        };
        let mut made = 0;
        let mut j = held;
        while j > 0 {
            j -= 1;
            let p = crossing(line(kept[j]), line(kept[(j + 1) % held]));
            made = add_clear(made, p);
        }
        close_clear(made)
    }

    unsafe fn under_a_roller(reach: &[f64; DIRECTIONS], roller: f64) -> usize {
        let mut made = 0;
        let mut i = DIRECTIONS;
        while i > 0 {
            i -= 1;
            let mut nearest = f64::INFINITY;
            let mut j = 0;
            while j < DIRECTIONS {
                let (sine, cosine) = direction(i + DIRECTIONS - j);
                let centre = reach[j] + roller;
                let (along, across) = (centre * cosine, centre * sine);
                if along > 0.0 && abs(across) < roller {
                    let edge = along - sqrt(roller * roller - across * across);
                    if edge < nearest {
                        nearest = edge;
                    }
                }
                j += 1;
            }
            require(nearest > WELD_CLEAR_MM && nearest < f64::INFINITY);
            let (x, y) = direction(i);
            made = add_clear(made, [nearest * x, nearest * y]);
        }
        close_clear(made)
    }

    unsafe fn add_clear(made: usize, p: [f64; 2]) -> usize {
        if made > 0 {
            let last = outline(made - 1);
            let (dx, dy) = (p[0] - last[0], p[1] - last[1]);
            if dx * dx + dy * dy < WELD_CLEAR_MM * WELD_CLEAR_MM {
                return made;
            }
        }
        set_outline(made, p);
        made + 1
    }

    unsafe fn close_clear(mut made: usize) -> usize {
        while made > 3 {
            let (first, last) = (outline(0), outline(made - 1));
            let (dx, dy) = (first[0] - last[0], first[1] - last[1]);
            if dx * dx + dy * dy >= WELD_CLEAR_MM * WELD_CLEAR_MM {
                break;
            }
            made -= 1;
        }
        require(made >= 3);
        made
    }

    pub unsafe fn build(mesh: &mut Mesh) {
        let (base, roller, width) = (number(0), number(1), number(2));
        require(base > 0.0 && roller >= 0.0 && width > 0.0);
        let table = lift();
        turn_every_direction();
        require(abs(lift_at(&table, 0.0) - lift_at(&table, 360.0)) <= 1e-9);
        let mut reach = [0.0f64; DIRECTIONS];
        let mut i = 0;
        while i < DIRECTIONS {
            reach[i] = base + shown_lift(&table, 360.0 * i as f64 / DIRECTIONS as f64);
            require(reach[i] > 10.0 * WELD_CLEAR_MM);
            i += 1;
        }
        let rim = if roller > 0.0 {
            under_a_roller(&reach, roller)
        } else {
            under_a_flat_face(&reach)
        };
        set_outline(rim, [0.0, 0.0]);
        let half = width / 2.0;
        let sides = caps(mesh, rim + 1, half);
        i = 0;
        while i < rim {
            both(mesh, sides, rim, i, (i + 1) % rim);
            i += 1;
        }
        walls(mesh, 0, rim, half, 1.0);
    }
}

#[no_mangle]
pub unsafe extern "C" fn gen(_seed: i64) -> i32 {
    let mut mesh = Mesh {
        writing: false,
        total: 0,
        vertices: 0,
        indices: 0,
    };
    shape::build(&mut mesh);
    let (vertices, indices) = (mesh.vertices, mesh.indices);
    let head = core::ptr::addr_of_mut!(out_at) as *mut u32;
    head.write_unaligned(vertices as u32);
    head.add(1).write_unaligned(indices as u32);
    if vertices > VERTICES {
        return 1;
    }
    require(indices <= INDICES);
    mesh = Mesh {
        writing: true,
        total: vertices,
        vertices: 0,
        indices: 0,
    };
    shape::build(&mut mesh);
    0
}
