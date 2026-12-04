use crate::light::PATTERNS;

pub type Wrap = Option<[f32; 2]>;

fn floor3(p: [f32; 3]) -> [f32; 3] {
    p.map(f32::floor)
}

pub fn hash3(p: [i32; 3], seed: u32) -> f32 {
    let mut h = (p[0] as u32).wrapping_mul(73_856_093)
        ^ (p[1] as u32).wrapping_mul(19_349_663)
        ^ (p[2] as u32).wrapping_mul(83_492_791)
        ^ seed.wrapping_mul(2_654_435_761);
    h = (h ^ (h >> 16)).wrapping_mul(0x45d_9f3b);
    h = (h ^ (h >> 16)).wrapping_mul(0x45d_9f3b);
    h ^= h >> 16;
    (h & 0x00ff_ffff) as f32 / 16_777_216.0
}

fn wrapped(c: [i32; 3], cells: [i32; 2]) -> [i32; 3] {
    let at = |v: i32, n: i32| if n > 0 { v.rem_euclid(n) } else { v };
    [at(c[0], cells[0]), at(c[1], cells[1]), c[2]]
}

fn lattice(p: [f32; 3], seed: u32, cells: [i32; 2]) -> f32 {
    let i = floor3(p).map(|v| v as i32);
    let f = [
        p[0] - p[0].floor(),
        p[1] - p[1].floor(),
        p[2] - p[2].floor(),
    ];
    let w = f.map(|f| f * f * (3.0 - 2.0 * f));
    let mut out = 0.0f32;
    for k in 0..8 {
        let o = [k & 1, (k >> 1) & 1, (k >> 2) & 1];
        let t: [f32; 3] = std::array::from_fn(|a| if o[a] == 1 { w[a] } else { 1.0 - w[a] });
        let c = wrapped([i[0] + o[0], i[1] + o[1], i[2] + o[2]], cells);
        out += hash3(c, seed) * t[0] * t[1] * t[2];
    }
    out
}

pub fn vnoise(p: [f32; 3], seed: u32) -> f32 {
    lattice(p, seed, [0, 0])
}

fn scale(p: [f32; 3], by: [f32; 3]) -> [f32; 3] {
    [p[0] * by[0], p[1] * by[1], p[2] * by[2]]
}

fn fbm_at(q: [f32; 3], frequency: f32, seed: u32, tile: Wrap) -> f32 {
    let mut out = 0.0f32;
    let mut amp = 0.5f32;
    let mut p = scale(q, [frequency; 3]);
    let mut f = frequency;
    for k in 0..4u32 {
        let seed = seed.wrapping_add(k);
        let v = match tile {
            None => lattice(p, seed, [0, 0]),
            Some(t) => {
                let n = [(t[0] * f).round().max(1.0), (t[1] * f).round().max(1.0)];
                let at = [q[0] * (n[0] / t[0]), q[1] * (n[1] / t[1]), p[2]];
                lattice(at, seed, [n[0] as i32, n[1] as i32])
            }
        };
        out += amp * v;
        p = p.map(|v| v * 2.03);
        f *= 2.03;
        amp *= 0.5;
    }
    out
}

pub fn fbm(p: [f32; 3], seed: u32) -> f32 {
    fbm_at(p, 1.0, seed, None)
}

fn face(q: [f32; 3], n: [f32; 3]) -> [f32; 2] {
    let a = n.map(f32::abs);
    if a[1] > a[0].max(a[2]) {
        return [q[0], q[2]];
    }
    [if a[0] > a[2] { q[2] } else { q[0] }, q[1]]
}

fn fract(x: f32) -> f32 {
    x - x.floor()
}

fn smoothstep(e0: f32, e1: f32, x: f32) -> f32 {
    let t = ((x - e0) / (e1 - e0)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

fn whole(v: f32, unit: f32) -> Option<i32> {
    let n = (v / unit).round();
    ((v / unit - n).abs() < 1e-4 && n >= 1.0).then_some(n as i32)
}

fn stone_courses(q: [f32; 3], f: [f32; 2], seed: u32, tile: Wrap) -> Result<[f32; 2], String> {
    let cells = match tile {
        None => None,
        Some(t) => match (whole(t[0], 0.6), whole(t[1], 0.3)) {
            (Some(stones), Some(rows)) if rows % 2 == 0 => Some([stones, rows]),
            _ => {
                return Err(format!(
                    "stone_courses tiles only across whole 0.6 m stones and an even count of 0.3 m courses; a {} × {} m tile at its pattern_scale holds neither",
                    t[0], t[1]
                ))
            }
        },
    };
    let row = (f[1] / 0.3).floor();
    let x = f[0] / 0.6 + 0.5 * row;
    let mut cell = [x.floor() as i32, row as i32, 0];
    if let Some([stones, rows]) = cells {
        let r = cell[1].rem_euclid(rows);
        cell = [(cell[0] - (cell[1] - r) / 2).rem_euclid(stones), r, 0];
    }
    let across = fract(x).min(1.0 - fract(x)) * 0.6;
    let up = fract(f[1] / 0.3).min(1.0 - fract(f[1] / 0.3)) * 0.3;
    if across.min(up) < 0.012 {
        return Ok([0.55, 0.2]);
    }
    let grain = fbm_at(q, 9.0, seed, tile);
    Ok([0.75 + 0.35 * hash3(cell, seed) + 0.08 * (grain - 0.5), 0.05])
}

fn cobbles(f: [f32; 2], seed: u32) -> [f32; 2] {
    let g = [f[0] / 0.18, f[1] / 0.18];
    let i = [g[0].floor() as i32, g[1].floor() as i32];
    let (mut d1, mut d2, mut near) = (9.0f32, 9.0f32, [0i32; 2]);
    for y in -1..=1 {
        for x in -1..=1 {
            let c = [i[0] + x, i[1] + y];
            let at = [
                c[0] as f32 + hash3([c[0], c[1], 2], seed),
                c[1] as f32 + hash3([c[0], c[1], 3], seed),
            ];
            let d = sqrt((g[0] - at[0]) * (g[0] - at[0]) + (g[1] - at[1]) * (g[1] - at[1]));
            if d < d1 {
                d2 = d1;
                d1 = d;
                near = c;
            } else if d < d2 {
                d2 = d;
            }
        }
    }
    if d2 - d1 < 0.12 {
        return [0.4, 0.2];
    }
    [0.7 + 0.35 * hash3([near[0], near[1], 4], seed), 0.0]
}

pub fn pattern(
    id: u32,
    q: [f32; 3],
    n: [f32; 3],
    seed: u32,
    tile: Wrap,
) -> Result<[f32; 2], String> {
    let f = face(q, n);
    if tile.is_some() && id != 2 && id != 0 {
        let name = PATTERNS
            .get(id as usize - 1)
            .copied()
            .unwrap_or("this pattern");
        return Err(format!("{name} has no periodic form, so it can't tile"));
    }
    Ok(match id {
        1 => [0.9 + 0.2 * fbm(scale(q, [4.0; 3]), seed), 0.1],
        2 => return stone_courses(q, f, seed, tile),
        3 => {
            let row = (f[1] / 0.2).floor();
            let x = f[0] / 0.3 + 0.5 * row;
            let down = fract(f[1] / 0.2);
            let tone = 0.7 + 0.25 * hash3([x.floor() as i32, row as i32, 1], seed) + 0.15 * down;
            let joint = down < 0.08 || fract(x).min(1.0 - fract(x)) < 0.03;
            [if joint { 0.45 } else { tone }, 0.0]
        }
        4 => {
            let r =
                sqrt(q[0] * q[0] + q[2] * q[2]) * 9.0 + 2.0 * fbm(scale(q, [2.0, 0.4, 2.0]), seed);
            [0.7 + 0.3 * smoothstep(0.2, 0.8, fract(r)), 0.0]
        }
        5 => {
            let ridge = 1.0 - (2.0 * fbm(scale(q, [3.0; 3]), seed) - 1.0).abs();
            [0.55 + 0.6 * ridge * ridge, 0.2]
        }
        6 => [0.6 + 0.6 * vnoise(scale(q, [60.0, 12.0, 60.0]), seed), 0.25],
        7 => cobbles(f, seed),
        8 => {
            let size = [1.5f32, 3.5];
            let g = [0usize, 1].map(|a| (fract(f[a] / size[a] + 0.5) - 0.5).abs() * size[a]);
            if g[0].min(g[1]) < 0.05 {
                [0.35, 0.3]
            } else {
                [1.0, -0.45]
            }
        }
        9 => {
            let pore = if hash3(floor3(scale(q, [220.0; 3])).map(|v| v as i32), seed) > 0.985 {
                0.6
            } else {
                1.0
            };
            [
                (0.9 + 0.15 * (fbm(scale(q, [6.0; 3]), seed) - 0.5)) * pore,
                0.05,
            ]
        }
        10 => [
            0.7 + 0.6 * (vnoise(scale(q, [90.0; 3]), seed) - 0.5)
                + 0.2 * (fbm(scale(q, [3.0; 3]), seed) - 0.5),
            0.15,
        ],
        _ => [1.0, 0.0],
    })
}

fn sqrt(x: f32) -> f32 {
    deep_canvas::ops::sqrt(f64::from(x)) as f32
}
