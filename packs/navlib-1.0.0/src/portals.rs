use crate::{
    abs, cell_of, centre, cur_at, floor, has_link, joined_near, l32, link_between, link_kind,
    load3, open_cell, rect, store3, vertex, vertex_count, Ask, Graph, WALK,
};

#[inline(always)]
fn holds(r: [i32; 4], x: i32, z: i32) -> bool {
    x >= r[0] && x < r[1] && z >= r[2] && z < r[3]
}

#[inline(always)]
fn cross2(ux: f64, uz: f64, vx: f64, vz: f64) -> f64 {
    ux * vz - uz * vx
}

type Portal = ([f64; 3], [f64; 3]);

#[inline(always)]
fn shrunk(d: (f64, f64), p: [f64; 3], q: [f64; 3], radius: f64) -> Portal {
    let mx = (p[0] + q[0]) / 2.0;
    let mz = (p[2] + q[2]) / 2.0;
    let (l, r) = if cross2(d.0, d.1, p[0] - mx, p[2] - mz) > 0.0 {
        (p, q)
    } else {
        (q, p)
    };
    let (ex, ey, ez) = (r[0] - l[0], r[1] - l[1], r[2] - l[2]);
    let len = (ex * ex + ez * ez).sqrt();
    if len > 2.0 * radius {
        let t = radius / len;
        (
            [l[0] + ex * t, l[1] + ey * t, l[2] + ez * t],
            [r[0] - ex * t, r[1] - ey * t, r[2] - ez * t],
        )
    } else {
        let m = [
            (l[0] + r[0]) / 2.0,
            (l[1] + r[1]) / 2.0,
            (l[2] + r[2]) / 2.0,
        ];
        (m, m)
    }
}

#[inline(always)]
fn corner_end(
    at: [f64; 3],
    u: (f64, f64),
    n: (f64, f64),
    radius: f64,
    side: f64,
    deep: f64,
) -> [f64; 3] {
    if side == 0.0 {
        return [at[0] + u.0 * radius, at[1], at[2] + u.1 * radius];
    }
    let a = radius * core::f64::consts::FRAC_1_SQRT_2;
    let off = side * if a < deep { a } else { deep };
    [
        at[0] + u.0 * a + n.0 * off,
        at[1],
        at[2] + u.1 * a + n.1 * off,
    ]
}

#[inline(always)]
fn cornered(
    d: (f64, f64),
    p: [f64; 3],
    q: [f64; 3],
    radius: f64,
    sides: (f64, f64),
    deep: (f64, f64),
) -> Portal {
    let (ex, ez) = (q[0] - p[0], q[2] - p[2]);
    let len = (ex * ex + ez * ez).sqrt();
    if len <= 2.0 * radius {
        return shrunk(d, p, q, radius);
    }
    let u = (ex / len, ez / len);
    let w = (d.0 * d.0 + d.1 * d.1).sqrt();
    let n = (d.0 / w, d.1 / w);
    let da = if sides.0 > 0.0 { deep.1 } else { deep.0 };
    let db = if sides.1 > 0.0 { deep.1 } else { deep.0 };
    let a = corner_end(p, u, n, radius, sides.0, da);
    let b = corner_end(q, (-u.0, -u.1), n, radius, sides.1, db);
    let (mx, mz) = ((p[0] + q[0]) / 2.0, (p[2] + q[2]) / 2.0);
    if cross2(d.0, d.1, p[0] - mx, p[2] - mz) > 0.0 {
        (a, b)
    } else {
        (b, a)
    }
}

#[inline(always)]
fn side_of(a_ends: bool, b_ends: bool) -> f64 {
    if a_ends == b_ends {
        0.0
    } else if a_ends {
        1.0
    } else {
        -1.0
    }
}

#[inline(always)]
fn mesh_portal(g: &Graph, from: u32, to: u32) -> Portal {
    let (ka, kb) = (vertex_count(g, from), vertex_count(g, to));
    let mut best = (0.0, [0.0; 3], [0.0; 3]);
    let mut i = 0;
    while i < ka {
        let p = vertex(g, from, i);
        let q = vertex(g, from, (i + 1) % ka);
        let (ex, ez) = (q[0] - p[0], q[2] - p[2]);
        let ee = ex * ex + ez * ez;
        let mut j = 0;
        while ee > 0.0 && j < kb {
            let u = vertex(g, to, j);
            let v = vertex(g, to, (j + 1) % kb);
            let scale = ee.sqrt() * 1e-6;
            if abs(cross2(ex, ez, u[0] - p[0], u[2] - p[2])) <= scale
                && abs(cross2(ex, ez, v[0] - p[0], v[2] - p[2])) <= scale
            {
                let tu = ((u[0] - p[0]) * ex + (u[2] - p[2]) * ez) / ee;
                let tv = ((v[0] - p[0]) * ex + (v[2] - p[2]) * ez) / ee;
                let (lo, hi) = if tu < tv { (tu, tv) } else { (tv, tu) };
                let (lo, hi) = (
                    if lo < 0.0 { 0.0 } else { lo },
                    if hi > 1.0 { 1.0 } else { hi },
                );
                if hi - lo > best.0 {
                    let y = floor(g, to);
                    best = (
                        hi - lo,
                        [p[0] + ex * lo, y, p[2] + ez * lo],
                        [p[0] + ex * hi, y, p[2] + ez * hi],
                    );
                }
            }
            j += 1;
        }
        i += 1;
    }
    let (ca, cb) = (centre(g, from), centre(g, to));
    if best.0 > 0.0 {
        shrunk((cb[0] - ca[0], cb[2] - ca[2]), best.1, best.2, g.radius)
    } else {
        (cb, cb)
    }
}

#[inline(always)]
fn diagonal_via(k: &Ask, p: u32, q: u32, from: (i32, i32), to: (i32, i32), y: f64) -> i32 {
    let mut t = 0;
    while t < 2 {
        let (x, z) = if t == 0 {
            (to.0, from.1)
        } else {
            (from.0, to.1)
        };
        let c = open_cell(k, x, z, y);
        if c >= 0
            && has_link(&k.g, &k.hints, p, c as u32, WALK)
            && has_link(&k.g, &k.hints, c as u32, q, WALK)
        {
            return c;
        }
        t += 1;
    }
    -1
}

#[derive(Clone, Copy)]
struct Portals {
    i: u32,
    j: u32,
    len: u32,
    first: Portal,
    second: Portal,
    cur: [i32; 4],
    ended: u32,
}

impl Portals {
    #[inline(always)]
    fn new(k: &Ask) -> Portals {
        let cur = if k.g.mesh || k.count == 0 {
            [0; 4]
        } else {
            let first = l32(k.route);
            let (x, z) = cell_of(&k.g, first);
            rect(k, x, z, floor(&k.g, first))
        };
        Portals {
            i: 0,
            j: 0,
            len: 0,
            first: ([0.0; 3], [0.0; 3]),
            second: ([0.0; 3], [0.0; 3]),
            cur,
            ended: 0,
        }
    }

    #[inline(always)]
    fn put(&mut self, p: Portal) {
        if self.len == 0 {
            self.first = p;
        } else {
            self.second = p;
        }
        self.len += 1;
    }

    #[inline(always)]
    fn grid_step(&mut self, k: &Ask, from: (i32, i32), to: (i32, i32), y: f64) {
        if holds(self.cur, to.0, to.1) {
            return;
        }
        let (cur, next) = (self.cur, rect(k, to.0, to.1, y));
        let c = k.g.cell;
        let (dx, dz) = (to.0 - from.0, to.1 - from.1);
        let (p, q, sides, deep) = if dz != 0 {
            let (o0, o1) = (
                if cur[0] > next[0] { cur[0] } else { next[0] },
                if cur[1] < next[1] { cur[1] } else { next[1] },
            );
            let (mut lo, mut hi) = (from.0, from.0 + 1);
            let start = cur_at(k, from.0, from.1);
            let (mut a, mut b) = (start, start);
            while lo > o0 && joined_near(k, &mut a, &mut b, (lo - 1, from.1), (lo - 1, to.1), y) {
                lo -= 1;
            }
            let (mut a, mut b) = (start, start);
            while hi < o1 && joined_near(k, &mut a, &mut b, (hi, from.1), (hi, to.1), y) {
                hi += 1;
            }
            let line = (if dz > 0 { to.1 } else { from.1 }) as f64 * c;
            let sides = (
                side_of(lo <= cur[0], lo <= next[0]),
                side_of(hi >= cur[1], hi >= next[1]),
            );
            let deep = if dz > 0 {
                (line - cur[2] as f64 * c, next[3] as f64 * c - line)
            } else {
                (cur[3] as f64 * c - line, line - next[2] as f64 * c)
            };
            (
                [lo as f64 * c, y, line],
                [hi as f64 * c, y, line],
                sides,
                deep,
            )
        } else {
            let (o0, o1) = (
                if cur[2] > next[2] { cur[2] } else { next[2] },
                if cur[3] < next[3] { cur[3] } else { next[3] },
            );
            let (mut lo, mut hi) = (from.1, from.1 + 1);
            let start = cur_at(k, from.0, from.1);
            let (mut a, mut b) = (start, start);
            while lo > o0 && joined_near(k, &mut a, &mut b, (from.0, lo - 1), (to.0, lo - 1), y) {
                lo -= 1;
            }
            let (mut a, mut b) = (start, start);
            while hi < o1 && joined_near(k, &mut a, &mut b, (from.0, hi), (to.0, hi), y) {
                hi += 1;
            }
            let line = (if dx > 0 { to.0 } else { from.0 }) as f64 * c;
            let sides = (
                side_of(lo <= cur[2], lo <= next[2]),
                side_of(hi >= cur[3], hi >= next[3]),
            );
            let deep = if dx > 0 {
                (line - cur[0] as f64 * c, next[1] as f64 * c - line)
            } else {
                (cur[1] as f64 * c - line, line - next[0] as f64 * c)
            };
            (
                [line, y, lo as f64 * c],
                [line, y, hi as f64 * c],
                sides,
                deep,
            )
        };
        self.cur = next;
        self.put(cornered(
            (dx as f64, dz as f64),
            p,
            q,
            k.g.radius,
            sides,
            deep,
        ));
    }

    #[inline(always)]
    fn fill(&mut self, k: &Ask) {
        let g = &k.g;
        let p = l32(k.route + 4 * self.i);
        let q = l32(k.route + 4 * (self.i + 1));
        let l = link_between(g, p, q, k.kinds, k.link_overlay);
        if l < 0 || link_kind(g, l as u32) != WALK {
            let (fp, fq) = (centre(g, p), centre(g, q));
            self.put((fp, fp));
            self.put((fq, fq));
            if !g.mesh {
                let (x, z) = cell_of(g, q);
                self.cur = rect(k, x, z, floor(g, q));
            }
        } else if g.mesh {
            self.put(mesh_portal(g, p, q));
        } else {
            let (cp, cq) = (cell_of(g, p), cell_of(g, q));
            let y = floor(g, q);
            if cp.0 != cq.0 && cp.1 != cq.1 {
                let via = diagonal_via(k, p, q, cp, cq, y);
                if via >= 0 {
                    let cv = cell_of(g, via as u32);
                    self.grid_step(k, cp, cv, floor(g, via as u32));
                    self.grid_step(k, cv, cq, y);
                } else {
                    let c = g.cell;
                    let corner = [
                        (if cq.0 > cp.0 { cq.0 } else { cp.0 }) as f64 * c,
                        y,
                        (if cq.1 > cp.1 { cq.1 } else { cp.1 }) as f64 * c,
                    ];
                    self.put((corner, corner));
                    self.cur = rect(k, cq.0, cq.1, y);
                }
            } else {
                self.grid_step(k, cp, cq, y);
            }
        }
    }

    #[inline(always)]
    fn next(&mut self, k: &Ask) -> Option<Portal> {
        loop {
            if self.j < self.len {
                self.j += 1;
                return Some(if self.j == 1 { self.first } else { self.second });
            }
            if self.i + 1 < k.count {
                self.len = 0;
                self.j = 0;
                self.fill(k);
                self.i += 1;
                continue;
            }
            if self.ended != 0 {
                return None;
            }
            self.ended = 1;
            return Some((k.to, k.to));
        }
    }
}

#[inline(always)]
fn triarea2(a: [f64; 3], b: [f64; 3], c: [f64; 3]) -> f64 {
    let (ax, az) = (b[0] - a[0], b[2] - a[2]);
    let (bx, bz) = (c[0] - a[0], c[2] - a[2]);
    bx * az - ax * bz
}

#[inline(always)]
fn same(a: [f64; 3], b: [f64; 3]) -> bool {
    a[0] == b[0] && a[2] == b[2]
}

pub(crate) struct Ways {
    pub(crate) at: u32,
    pub(crate) count: u32,
    pub(crate) cap: u32,
    pub(crate) over: bool,
}

impl Ways {
    #[inline(always)]
    fn push(&mut self, p: [f64; 3]) {
        if self.count > 0 && same(load3(self.at + 24 * (self.count - 1)), p) {
            return;
        }
        if self.count >= self.cap {
            self.over = true;
            return;
        }
        store3(self.at + 24 * self.count, p);
        self.count += 1;
    }
}

#[cfg(not(nav_funnel_skips_corner))]
#[inline(always)]
pub(crate) fn pull(k: &Ask, from: [f64; 3], w: &mut Ways) {
    let mut gen = Portals::new(k);
    let mut apex = from;
    let (mut left, mut right) = (apex, apex);
    let (mut at_left, mut at_right) = (gen, gen);
    w.push(apex);
    while let Some((l, r)) = gen.next(k) {
        if triarea2(apex, right, r) <= 0.0 {
            if same(apex, right) || triarea2(apex, left, r) > 0.0 {
                right = r;
                at_right = gen;
            } else {
                w.push(left);
                apex = left;
                right = apex;
                gen = at_left;
                at_right = at_left;
                continue;
            }
        }
        if triarea2(apex, left, l) >= 0.0 {
            if same(apex, left) || triarea2(apex, right, l) < 0.0 {
                left = l;
                at_left = gen;
            } else {
                w.push(right);
                apex = right;
                left = apex;
                gen = at_right;
                at_left = at_right;
                continue;
            }
        }
    }
    w.push(k.to);
}
#[cfg(nav_funnel_skips_corner)]
#[inline(always)]
pub(crate) fn pull(k: &Ask, from: [f64; 3], w: &mut Ways) {
    w.push(from);
    w.push(k.to);
}
