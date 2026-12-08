#![allow(clippy::missing_safety_doc, clippy::too_many_arguments)]

use core::cell::Cell;

#[inline(always)]
fn l8(a: u32) -> u32 {
    unsafe { *(a as usize as *const u8) as u32 }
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
fn abs(x: f64) -> f64 {
    x.abs()
}
#[inline(always)]
fn distance(a: [f64; 3], b: [f64; 3]) -> f64 {
    let (x, y, z) = (a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    (x * x + y * y + z * z).sqrt()
}

#[inline(always)]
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

const WALK: u32 = 0;
const WALL: u32 = 3;

#[derive(Clone, Copy)]
struct Graph {
    mesh: bool,
    v2: bool,
    sorted: bool,
    radius: f64,
    climb: f64,
    cell: f64,
    n: u32,
    m: u32,
    nodes: u32,
    links: u32,
    link_size: u32,
    node_size: u32,
    table: u32,
}

#[inline(always)]
fn header(at: u32, table: u32) -> Graph {
    let v2 = l32(at + 4) == 2;
    let tags = if v2 { 4 + 32 * l32(at + 72) } else { 0 };
    let mesh = l32(at + 8) == 1;
    Graph {
        mesh,
        v2,
        sorted: false,
        radius: decimal(lf32(at + 12)),
        climb: decimal(lf32(at + 20)),
        cell: decimal(lf32(at + 28)),
        n: l32(at + 64),
        m: l32(at + 68),
        nodes: at + 72 + tags,
        links: 0,
        link_size: if v2 { 24 } else { 16 },
        node_size: if v2 { 16 } else { 12 },
        table: if mesh { table } else { 0 },
    }
}

#[inline(always)]
fn graph(at: u32, table: u32) -> Graph {
    let mut g = header(at, table);
    g.links = if !g.mesh {
        g.nodes + g.n * g.node_size
    } else if table != 0 && g.n > 0 {
        let last = l32(table + 4 * (g.n - 1));
        last + mesh_size(&g, last)
    } else {
        walk_to(&g, g.n)
    };
    g
}

#[inline(always)]
fn mesh_size(g: &Graph, at: u32) -> u32 {
    8 + 12 * l32(at + 4) + if g.v2 { 4 } else { 0 }
}

#[inline(always)]
fn walk_to(g: &Graph, i: u32) -> u32 {
    let mut p = g.nodes;
    let mut k = 0;
    while k < i {
        p += mesh_size(g, p);
        k += 1;
    }
    p
}

#[inline(always)]
fn node_at(g: &Graph, i: u32) -> u32 {
    if !g.mesh {
        g.nodes + i * g.node_size
    } else if g.table != 0 {
        l32(g.table + 4 * i)
    } else {
        walk_to(g, i)
    }
}

#[inline(always)]
fn floor(g: &Graph, i: u32) -> f64 {
    lf32(node_at(g, i)) as f64
}

#[inline(always)]
fn cell_of(g: &Graph, i: u32) -> (i32, i32) {
    let at = node_at(g, i);
    (li(at + 4), li(at + 8))
}

#[inline(always)]
fn vertex_count(g: &Graph, i: u32) -> u32 {
    if g.mesh {
        l32(node_at(g, i) + 4)
    } else {
        4
    }
}

#[inline(always)]
fn vertex(g: &Graph, i: u32, j: u32) -> [f64; 3] {
    let at = node_at(g, i);
    if g.mesh {
        let v = at + 8 + 12 * j;
        return [lf32(v) as f64, lf32(v + 4) as f64, lf32(v + 8) as f64];
    }
    let c = g.cell;
    let (x, z) = (li(at + 4) as f64, li(at + 8) as f64);
    let y = lf32(at) as f64;
    match j {
        0 => [x * c, y, z * c],
        1 => [(x + 1.0) * c, y, z * c],
        2 => [(x + 1.0) * c, y, (z + 1.0) * c],
        _ => [x * c, y, (z + 1.0) * c],
    }
}

#[inline(always)]
fn centre(g: &Graph, i: u32) -> [f64; 3] {
    if !g.mesh {
        let at = node_at(g, i);
        let c = g.cell;
        return [
            (li(at + 4) as f64 + 0.5) * c,
            lf32(at) as f64,
            (li(at + 8) as f64 + 0.5) * c,
        ];
    }
    let k = vertex_count(g, i);
    let (mut x, mut z) = (0.0, 0.0);
    let mut j = 0;
    while j < k {
        let v = vertex(g, i, j);
        x += v[0];
        z += v[2];
        j += 1;
    }
    [x / k as f64, floor(g, i), z / k as f64]
}

#[inline(always)]
fn link_a(g: &Graph, l: u32) -> u32 {
    l32(g.links + g.link_size * l)
}
#[inline(always)]
fn link_b(g: &Graph, l: u32) -> u32 {
    l32(g.links + g.link_size * l + 4)
}
#[inline(always)]
fn link_kind(g: &Graph, l: u32) -> u32 {
    if g.v2 {
        l8(g.links + g.link_size * l + 16)
    } else {
        WALK
    }
}

#[inline(always)]
fn first_link(g: &Graph, a: u32, b: u32) -> u32 {
    let (mut lo, mut hi) = (0, g.m);
    while lo < hi {
        let mid = (lo + hi) / 2;
        let (x, y) = (link_a(g, mid), link_b(g, mid));
        if x < a || (x == a && y < b) {
            lo = mid + 1;
        } else {
            hi = mid;
        }
    }
    lo
}

trait Order {
    fn lt(&self, j: u32) -> bool;
    fn far(&self, h: u32) -> u64;
}

struct CellAt<'a> {
    g: &'a Graph,
    x: i32,
    z: i32,
}

impl Order for CellAt<'_> {
    #[inline(always)]
    fn lt(&self, j: u32) -> bool {
        let (cx, cz) = cell_of(self.g, j);
        cz < self.z || (cz == self.z && cx < self.x)
    }
    #[inline(always)]
    fn far(&self, h: u32) -> u64 {
        let last = self.g.n - 1;
        let (cx, cz) = cell_of(self.g, if h > last { last } else { h });
        ((cz - self.z).unsigned_abs() as u64) << 32 | (cx - self.x).unsigned_abs() as u64
    }
}

struct LinkAt<'a> {
    g: &'a Graph,
    a: u32,
    b: u32,
}

impl Order for LinkAt<'_> {
    #[inline(always)]
    fn lt(&self, j: u32) -> bool {
        let (x, y) = (link_a(self.g, j), link_b(self.g, j));
        x < self.a || (x == self.a && y < self.b)
    }
    #[inline(always)]
    fn far(&self, h: u32) -> u64 {
        let last = self.g.m - 1;
        let x = link_a(self.g, if h > last { last } else { h });
        x.abs_diff(self.a) as u64
    }
}

#[inline(always)]
fn gallop<O: Order>(n: u32, h: u32, o: &O) -> u32 {
    let h = if h > n { n } else { h };
    let (mut lo, mut hi);
    let mut step = 1;
    if h < n && o.lt(h) {
        lo = h + 1;
        loop {
            let p = lo + step - 1;
            if p >= n {
                hi = n;
                break;
            }
            if !o.lt(p) {
                hi = p;
                break;
            }
            lo = p + 1;
            step *= 2;
        }
    } else {
        hi = h;
        loop {
            if hi < step {
                lo = 0;
                break;
            }
            let p = hi - step;
            if o.lt(p) {
                lo = p + 1;
                break;
            }
            hi = p;
            step *= 2;
        }
    }
    while lo < hi {
        let mid = lo + (hi - lo) / 2;
        if o.lt(mid) {
            lo = mid + 1;
        } else {
            hi = mid;
        }
    }
    lo
}

struct Hints {
    node: [Cell<u32>; 2],
    link: [Cell<u32>; 2],
}

#[inline(always)]
fn nearer<O: Order>(h: &[Cell<u32>; 2], o: &O) -> usize {
    if o.far(h[1].get()) < o.far(h[0].get()) {
        1
    } else {
        0
    }
}

#[inline(always)]
fn has_link(g: &Graph, hints: &Hints, a: u32, b: u32, kind: u32) -> bool {
    if g.m == 0 {
        return false;
    }
    let at = LinkAt { g, a, b };
    let s = nearer(&hints.link, &at);
    let mut l = gallop(g.m, hints.link[s].get(), &at);
    hints.link[s].set(l);
    while l < g.m && link_a(g, l) == a && link_b(g, l) == b {
        if link_kind(g, l) == kind {
            return true;
        }
        l += 1;
    }
    false
}

#[inline(always)]
fn link_between(g: &Graph, a: u32, b: u32, kinds: u32, link_overlay: u32) -> i32 {
    let mut l = first_link(g, a, b);
    while l < g.m && link_a(g, l) == a && link_b(g, l) == b {
        if followed(g, l, kinds, link_overlay) {
            return l as i32;
        }
        l += 1;
    }
    -1
}

#[inline(always)]
fn blocked(overlay: u32, i: u32) -> bool {
    overlay != 0 && li(overlay + 4 * i) != 0
}

#[inline(always)]
fn followed(g: &Graph, l: u32, kinds: u32, link_overlay: u32) -> bool {
    let kind = link_kind(g, l);
    if kinds & (1 << kind) == 0 {
        return false;
    }
    kind != WALL || (link_overlay != 0 && li(link_overlay + 4 * l) != 0)
}

#[inline(always)]
fn inside(g: &Graph, i: u32, x: f64, z: f64) -> bool {
    let k = vertex_count(g, i);
    let mut odd = false;
    let mut j = 0;
    while j < k {
        let a = vertex(g, i, j);
        let b = vertex(g, i, (j + 1) % k);
        if (a[2] > z) != (b[2] > z) && x < a[0] + (z - a[2]) * (b[0] - a[0]) / (b[2] - a[2]) {
            odd = !odd;
        }
        j += 1;
    }
    odd
}

#[inline(always)]
fn gap_across(g: &Graph, i: u32, p: [f64; 3]) -> f64 {
    if inside(g, i, p[0], p[2]) {
        return 0.0;
    }
    let k = vertex_count(g, i);
    let mut best = f64::INFINITY;
    let mut j = 0;
    while j < k {
        let a = vertex(g, i, j);
        let b = vertex(g, i, (j + 1) % k);
        let (ex, ez, px, pz) = (b[0] - a[0], b[2] - a[2], p[0] - a[0], p[2] - a[2]);
        let ee = ex * ex + ez * ez;
        let t = if ee == 0.0 {
            0.0
        } else {
            (px * ex + pz * ez) / ee
        };
        let t = t.clamp(0.0, 1.0);
        let d = (px - t * ex) * (px - t * ex) + (pz - t * ez) * (pz - t * ez);
        if d < best {
            best = d;
        }
        j += 1;
    }
    best
}

#[inline(always)]
fn cells_from(g: &Graph, x: i32, z: i32) -> u32 {
    let (mut lo, mut hi) = (0, g.n);
    while lo < hi {
        let mid = (lo + hi) / 2;
        let (cx, cz) = cell_of(g, mid);
        if cz < z || (cz == z && cx < x) {
            lo = mid + 1;
        } else {
            hi = mid;
        }
    }
    lo
}

#[inline(always)]
fn cell_key(p: u32) -> i64 {
    (unsafe { (p as usize as *const u64).read_unaligned() } ^ 0x8000_0000) as i64
}

#[inline(always)]
fn in_order(g: &Graph) -> bool {
    if g.mesh || g.n == 0 {
        return false;
    }
    let end = g.nodes + g.n * g.node_size + 4;
    let mut last = cell_key(g.nodes + 4);
    let mut p = g.nodes + g.node_size + 4;
    while p < end {
        let k = cell_key(p);
        if k < last {
            return false;
        }
        last = k;
        p += g.node_size;
    }
    true
}

#[inline(always)]
fn under_better(g: &Graph, i: u32, p: [f64; 3], best: &mut (i32, f64, f64)) {
    let up = abs(p[1] - floor(g, i));
    if up > g.climb {
        return;
    }
    let across = gap_across(g, i, p);
    if across > g.radius * g.radius {
        return;
    }
    let (b, ba, bu) = *best;
    if b < 0 || across < ba || (across == ba && (up < bu || (up == bu && (i as i32) < b))) {
        *best = (i as i32, across, up);
    }
}

#[inline(always)]
fn node_under(g: &Graph, p: [f64; 3]) -> i32 {
    let mut best = (-1, 0.0, 0.0);
    if !g.sorted {
        let mut i = 0;
        while i < g.n {
            under_better(g, i, p, &mut best);
            i += 1;
        }
        return best.0;
    }
    let (c, r) = (g.cell, g.radius);
    let (x0, x1) = (
        ((p[0] - r) / c).floor() as i32,
        ((p[0] + r) / c).floor() as i32,
    );
    let (z0, z1) = (
        ((p[2] - r) / c).floor() as i32,
        ((p[2] + r) / c).floor() as i32,
    );
    let mut z = z0;
    while z <= z1 {
        let mut i = cells_from(g, x0, z);
        while i < g.n {
            let (cx, cz) = cell_of(g, i);
            if cz != z || cx > x1 {
                break;
            }
            under_better(g, i, p, &mut best);
            i += 1;
        }
        z += 1;
    }
    best.0
}

const Q_KINDS: u32 = 48;
const Q_OVERLAY: u32 = 52;
const Q_LINK_OVERLAY: u32 = 56;
const Q_ROUTE: u32 = 60;
const Q_CAP: u32 = 64;
const Q_ASKED: u32 = 68;
const Q_COST: u32 = 72;

const S_GRAPH: u32 = 0;
const S_N: u32 = 4;
const S_M: u32 = 8;
const S_STATUS: u32 = 12;
const S_GOAL: u32 = 16;
const S_HEAP: u32 = 20;
const S_QUERY: u32 = 24;
const S_ASKED: u32 = 28;
const S_SORTED: u32 = 96;
const S_ARRAYS: u32 = 128;

const IDLE: i32 = 0;
const PENDING: i32 = 1;
const FOUND: i32 = 2;
const NONE: i32 = 3;
const OFF: i32 = 4;

struct Arrays {
    first: u32,
    table: u32,
    cost: u32,
    heap: u32,
    parent: u32,
    pos: u32,
}

#[inline(always)]
fn arrays(s: u32, n: u32) -> Arrays {
    let first = s + S_ARRAYS;
    let table = first + 4 * (n + 1);
    let cost = (table + 4 * n + 7) & !7;
    let heap = cost + 8 * n;
    let parent = heap + 16 * (n + 1);
    let pos = parent + 4 * n;
    Arrays {
        first,
        table,
        cost,
        heap,
        parent,
        pos,
    }
}

#[inline(always)]
fn open(s: u32, at: u32) -> (Graph, Arrays) {
    let n = l32(at + 64);
    let a = arrays(s, n);
    if l32(s + S_GRAPH) == at && l32(s + S_N) == n && l32(s + S_M) == l32(at + 68) {
        let mut g = graph(at, a.table);
        g.sorted = l32(s + S_SORTED) != 0;
        return (g, a);
    }
    let mut g = graph(at, 0);
    if g.mesh {
        let mut p = g.nodes;
        let mut i = 0;
        while i < n {
            s32(a.table + 4 * i, p);
            p += mesh_size(&g, p);
            i += 1;
        }
        g.table = a.table;
    }
    let mut i = 0;
    let mut l = 0;
    let mut r = g.links;
    while l < g.m {
        let x = l32(r);
        while i <= x {
            s32(a.first + 4 * i, l);
            i += 1;
        }
        l += 1;
        r += g.link_size;
    }
    while i <= n {
        s32(a.first + 4 * i, g.m);
        i += 1;
    }
    g.sorted = in_order(&g);
    s32(s + S_SORTED, g.sorted as u32);
    s32(s + S_GRAPH, at);
    s32(s + S_N, n);
    s32(s + S_M, g.m);
    si(s + S_STATUS, IDLE);
    (g, a)
}

#[inline(always)]
fn place(a: &Arrays, k: u32, key: f64, node: u32) {
    let e = a.heap + 16 * k;
    sf(e, key);
    s32(e + 8, node);
    s32(a.pos + 4 * node, k);
}

#[inline(always)]
fn rise(a: &Arrays, mut k: u32, key: f64, node: u32) {
    while k > 0 {
        let up = (k - 1) / 2;
        let e = a.heap + 16 * up;
        let uk = lf(e);
        if key > uk || (key == uk && node > l32(e + 8)) {
            break;
        }
        place(a, k, uk, l32(e + 8));
        k = up;
    }
    place(a, k, key, node);
}

#[inline(always)]
fn pop(a: &Arrays, size: u32) -> u32 {
    let node = l32(a.heap + 8);
    let last = a.heap + 16 * size;
    let (key, moved) = (lf(last), l32(last + 8));
    sf(last, f64::INFINITY);
    if size > 0 {
        let mut k = 0;
        let mut c = 1;
        while c < size {
            let mut e = a.heap + 16 * c;
            let (kl, kr) = (lf(e), lf(e + 16));
            if kr < kl || (kr == kl && l32(e + 24) < l32(e + 8)) {
                e += 16;
                c += 1;
            }
            place(a, k, lf(e), l32(e + 8));
            k = c;
            c = 2 * c + 1;
        }
        rise(a, k, key, moved);
    }
    node
}

#[cfg(not(nav_heuristic_1_5))]
const WEIGHT: f64 = 1.0;
#[cfg(nav_heuristic_1_5)]
const WEIGHT: f64 = 1.5;

#[inline(always)]
fn begin(s: u32, q: u32, g: &Graph, a: &Arrays) -> i32 {
    s32(s + S_QUERY, q);
    let mut k = 0;
    while k < Q_ASKED {
        s32(s + S_ASKED + k, l32(q + k));
        k += 4;
    }
    s32(s + S_HEAP, 0);
    let start = node_under(g, load3(q));
    let goal = node_under(g, load3(q + 24));
    si(s + S_GOAL, goal);
    if start < 0 || goal < 0 {
        return OFF;
    }
    let overlay = l32(q + Q_OVERLAY);
    if blocked(overlay, start as u32) || blocked(overlay, goal as u32) {
        return NONE;
    }
    unsafe { core::ptr::write_bytes(a.pos as usize as *mut u8, 0xFF, 4 * g.n as usize) };
    let start = start as u32;
    sf(a.cost + 8 * start, 0.0);
    si(a.parent + 4 * start, -1);
    place(
        a,
        0,
        distance(centre(g, start), centre(g, goal as u32)) * WEIGHT,
        start,
    );
    sf(a.heap + 16, f64::INFINITY);
    s32(s + S_HEAP, 1);
    PENDING
}

#[inline(always)]
fn advance(s: u32, g: &Graph, a: &Arrays, budget: u32) -> i32 {
    let goal = l32(s + S_GOAL);
    let aim = centre(g, goal);
    let kinds = l32(s + S_ASKED + Q_KINDS);
    let overlay = l32(s + S_ASKED + Q_OVERLAY);
    let link_overlay = l32(s + S_ASKED + Q_LINK_OVERLAY);
    let mut size = l32(s + S_HEAP);
    let mut spent = 0;
    loop {
        if size == 0 {
            s32(s + S_HEAP, 0);
            return NONE;
        }
        if budget > 0 && spent >= budget {
            s32(s + S_HEAP, size);
            return PENDING;
        }
        size -= 1;
        let node = pop(a, size);
        si(a.pos + 4 * node, -2);
        spent += 1;
        if node == goal {
            s32(s + S_HEAP, size);
            return FOUND;
        }
        let here = lf(a.cost + 8 * node);
        let mut l = l32(a.first + 4 * node);
        let end = l32(a.first + 4 * (node + 1));
        let mut r = g.links + g.link_size * l;
        while l < end {
            let b = l32(r + 4);
            let p = li(a.pos + 4 * b);
            let kind = if g.v2 { l8(r + 16) } else { WALK };
            if p != -2
                && kinds & (1 << kind) != 0
                && (kind != WALL || (link_overlay != 0 && li(link_overlay + 4 * l) != 0))
                && !blocked(overlay, b)
            {
                let c = here + lf32(r + 8) as f64;
                if p == -1 || c < lf(a.cost + 8 * b) {
                    sf(a.cost + 8 * b, c);
                    si(a.parent + 4 * b, node as i32);
                    let key = c + distance(centre(g, b), aim) * WEIGHT;
                    if p == -1 {
                        size += 1;
                        sf(a.heap + 16 * size, f64::INFINITY);
                        rise(a, size - 1, key, b);
                    } else {
                        rise(a, p as u32, key, b);
                    }
                }
            }
            l += 1;
            r += g.link_size;
        }
    }
}

#[cfg(not(nav_ignores_budget))]
#[inline(always)]
fn share(budget: u32) -> u32 {
    budget
}
#[cfg(nav_ignores_budget)]
#[inline(always)]
fn share(_: u32) -> u32 {
    0
}

#[inline(always)]
fn asked_again(s: u32, q: u32) -> bool {
    if l32(s + S_QUERY) != q {
        return false;
    }
    let mut k = 0;
    while k < Q_ASKED {
        if l32(s + S_ASKED + k) != l32(q + k) {
            return false;
        }
        k += 4;
    }
    true
}

#[inline(always)]
fn found(s: u32, q: u32, a: &Arrays) -> i32 {
    let goal = l32(s + S_GOAL);
    sf(q + Q_COST, lf(a.cost + 8 * goal));
    let mut count = 0;
    let mut at = goal as i32;
    while at >= 0 {
        count += 1;
        at = li(a.parent + 4 * at as u32);
    }
    if count > l32(q + Q_CAP) {
        return -3;
    }
    let route = l32(q + Q_ROUTE);
    let mut k = count;
    at = goal as i32;
    while at >= 0 {
        k -= 1;
        s32(route + 4 * k, at as u32);
        at = li(a.parent + 4 * at as u32);
    }
    count as i32
}

#[no_mangle]
pub unsafe extern "C" fn path(s: u32, graph_at: u32, q: u32, budget: u32) -> i32 {
    let (g, a) = open(s, graph_at);
    let mut status = li(s + S_STATUS);
    if status == IDLE || !asked_again(s, q) {
        status = begin(s, q, &g, &a);
    }
    if status == PENDING {
        status = advance(s, &g, &a, share(budget));
    }
    si(s + S_STATUS, status);
    match status {
        FOUND => found(s, q, &a),
        NONE => -1,
        OFF => -2,
        _ => 0,
    }
}

#[inline(always)]
fn nearest_on(route: u32, from: u32, count: u32, p: [f64; 3]) -> (u32, f64, f64) {
    if count == 1 {
        return (0, 0.0, distance(p, load3(route)));
    }
    let mut best = (from, 0.0, f64::INFINITY);
    let mut j = from;
    while j + 1 < count {
        let a = load3(route + 24 * j);
        let b = load3(route + 24 * (j + 1));
        let e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        let ee = e[0] * e[0] + e[1] * e[1] + e[2] * e[2];
        let t = if ee > 0.0 {
            ((p[0] - a[0]) * e[0] + (p[1] - a[1]) * e[1] + (p[2] - a[2]) * e[2]) / ee
        } else {
            0.0
        };
        let t = t.clamp(0.0, 1.0);
        let d = distance(p, [a[0] + t * e[0], a[1] + t * e[1], a[2] + t * e[2]]);
        if d < best.2 {
            best = (j, t, d);
        }
        j += 1;
    }
    best
}

#[cfg(not(nav_follow_waits_for_arrival))]
#[inline(always)]
fn passed(route: u32, at: u32, count: u32, p: [f64; 3], _: f64) -> bool {
    let (a, w) = (load3(route + 24 * (at - 1)), load3(route + 24 * at));
    let ahead = (0..3).map(|c| (p[c] - w[c]) * (w[c] - a[c])).sum::<f64>();
    let (j, t, _) = nearest_on(route, at - 1, count, p);
    ahead >= 0.0 || j > at || (j == at && t > 0.0)
}
#[cfg(nav_follow_waits_for_arrival)]
#[inline(always)]
fn passed(route: u32, at: u32, _: u32, p: [f64; 3], arrival: f64) -> bool {
    distance(p, load3(route + 24 * at)) <= arrival
}

#[cfg(not(any(nav_follow_never_reports, nav_follow_to_next_waypoint)))]
#[inline(always)]
fn off_route(route: u32, at: u32, count: u32, p: [f64; 3], radius: f64, arrival: f64) -> bool {
    let mut from = if at > 0 { at - 1 } else { 0 };
    while from > 0 && distance(p, load3(route + 24 * from)) <= arrival {
        from -= 1;
    }
    nearest_on(route, from, count, p).2 > 2.0 * radius
}
#[cfg(nav_follow_never_reports)]
#[inline(always)]
fn off_route(_: u32, _: u32, _: u32, _: [f64; 3], _: f64, _: f64) -> bool {
    false
}
#[cfg(nav_follow_to_next_waypoint)]
#[inline(always)]
fn off_route(route: u32, at: u32, _: u32, p: [f64; 3], radius: f64, _: f64) -> bool {
    distance(p, load3(route + 24 * at)) > 2.0 * radius
}

#[cfg(not(nav_follow_never_slows))]
#[inline(always)]
fn slowed(d: f64, arrival: f64) -> f64 {
    if d < arrival {
        d / arrival
    } else {
        1.0
    }
}
#[cfg(nav_follow_never_slows)]
#[inline(always)]
fn slowed(_: f64, _: f64) -> f64 {
    1.0
}

#[no_mangle]
pub unsafe extern "C" fn follow(route: u32, count: u32, unit: u32, out: u32) -> i32 {
    let p = load3(unit);
    let (speed, arrival, radius) = (lf(unit + 24), lf(unit + 32), lf(unit + 40));
    if count == 0 {
        store3(out, [0.0; 3]);
        si(out + 24, 0);
        si(out + 28, 0);
        return 0;
    }
    let last = count - 1;
    let next = li(unit + 48);
    let low = if last > 0 { 1 } else { 0 };
    let mut at = if next < low as i32 {
        low
    } else if next as u32 > last {
        last
    } else {
        next as u32
    };
    while at < last && passed(route, at, count, p, arrival) {
        at += 1;
    }
    let w = load3(route + 24 * at);
    let d = distance(p, w);
    let v = if d > 0.0 {
        let k = speed * if at == last { slowed(d, arrival) } else { 1.0 } / d;
        [(w[0] - p[0]) * k, (w[1] - p[1]) * k, (w[2] - p[2]) * k]
    } else {
        [0.0; 3]
    };
    store3(out, v);
    si(out + 24, at as i32);
    si(out + 28, off_route(route, at, count, p, radius, arrival) as i32);
    at as i32
}

#[inline(always)]
fn clip(g: &Graph, i: u32, p: [f64; 3], e: [f64; 3]) -> (f64, f64) {
    let k = vertex_count(g, i);
    let mut area = 0.0;
    let mut j = 0;
    while j < k {
        let a = vertex(g, i, j);
        let b = vertex(g, i, (j + 1) % k);
        area += a[0] * b[2] - b[0] * a[2];
        j += 1;
    }
    let turn = if area < 0.0 { -1.0 } else { 1.0 };
    let (mut lo, mut hi) = (0.0f64, 1.0f64);
    j = 0;
    while j < k {
        let a = vertex(g, i, j);
        let b = vertex(g, i, (j + 1) % k);
        let nx = -(b[2] - a[2]) * turn;
        let nz = (b[0] - a[0]) * turn;
        let num = nx * (p[0] - a[0]) + nz * (p[2] - a[2]);
        let den = nx * e[0] + nz * e[2];
        if den == 0.0 {
            if num < 0.0 {
                return (1.0, 0.0);
            }
        } else {
            let t = -num / den;
            if den > 0.0 {
                if t > lo {
                    lo = t;
                }
            } else if t < hi {
                hi = t;
            }
        }
        j += 1;
    }
    (lo, hi)
}

#[inline(always)]
fn walkable(g: &Graph, i: u32, y: f64) -> bool {
    abs(floor(g, i) - y) <= g.climb
}

#[inline(always)]
fn reach(g: &Graph, p: [f64; 3], e: [f64; 3]) -> f64 {
    let mut far = -1.0;
    let mut grew = true;
    while grew && far < 1.0 {
        grew = false;
        let from = if far < 0.0 { 0.0 } else { far };
        let mut i = 0;
        while i < g.n {
            if walkable(g, i, p[1]) {
                let (lo, hi) = clip(g, i, p, e);
                if lo <= hi && lo <= from && hi >= from && hi > far {
                    far = hi;
                    grew = true;
                }
            }
            i += 1;
        }
    }
    far
}

#[cfg(not(nav_clamp_end_only))]
#[inline(always)]
fn reached(g: &Graph, p: [f64; 3], e: [f64; 3]) -> f64 {
    reach(g, p, e)
}
#[cfg(nav_clamp_end_only)]
#[inline(always)]
fn reached(g: &Graph, p: [f64; 3], e: [f64; 3]) -> f64 {
    let mut i = 0;
    while i < g.n {
        if walkable(g, i, p[1]) && inside(g, i, p[0] + e[0], p[2] + e[2]) {
            return 1.0;
        }
        i += 1;
    }
    reach(g, p, e)
}

#[no_mangle]
pub unsafe extern "C" fn clamp(
    at: u32,
    fx: f64,
    fy: f64,
    fz: f64,
    tx: f64,
    ty: f64,
    tz: f64,
    out: u32,
) -> i32 {
    let g = graph(at, 0);
    let p = [fx, fy, fz];
    let e = [tx - fx, ty - fy, tz - fz];
    let far = reached(&g, p, e);
    if far >= 1.0 {
        store3(out, [tx, ty, tz]);
        return 0;
    }
    if far < 0.0 {
        store3(out, p);
        return 1;
    }
    store3(out, [fx + far * e[0], fy + far * e[1], fz + far * e[2]]);
    1
}

struct Ask {
    g: Graph,
    route: u32,
    count: u32,
    overlay: u32,
    kinds: u32,
    link_overlay: u32,
    to: [f64; 3],
    hints: Hints,
    rects: Rects,
}

#[inline(always)]
fn find_cell(k: &Ask, x: i32, z: i32) -> u32 {
    let g = &k.g;
    let at = CellAt { g, x, z };
    let s = nearer(&k.hints.node, &at);
    let i = gallop(g.n, k.hints.node[s].get(), &at);
    k.hints.node[s].set(i);
    i
}

#[inline(always)]
fn pick(k: &Ask, from: u32, x: i32, z: i32, y: f64) -> i32 {
    let g = &k.g;
    let mut i = from;
    let mut best = (-1i32, 0.0);
    while i < g.n {
        let (cx, cz) = cell_of(g, i);
        if cx == x && cz == z {
            let up = abs(floor(g, i) - y);
            if !blocked(k.overlay, i) && 2.0 * up <= g.climb && (best.0 < 0 || up < best.1) {
                best = (i as i32, up);
            }
        } else if g.sorted {
            break;
        }
        i += 1;
    }
    best.0
}

#[inline(always)]
fn open_cell(k: &Ask, x: i32, z: i32, y: f64) -> i32 {
    pick(k, if k.g.sorted { find_cell(k, x, z) } else { 0 }, x, z, y)
}

#[derive(Clone, Copy)]
struct Cur {
    i: u32,
    l: u32,
    d: u32,
}

#[inline(always)]
fn cur_at(k: &Ask, x: i32, z: i32) -> Cur {
    Cur {
        i: if k.g.sorted { find_cell(k, x, z) } else { 0 },
        l: k.hints.link[0].get(),
        d: 0,
    }
}

#[inline(always)]
fn open_near(k: &Ask, c: &mut Cur, x: i32, z: i32, y: f64) -> i32 {
    let g = &k.g;
    if !g.sorted {
        return pick(k, 0, x, z, y);
    }
    let i = c.i;
    if i + 1 < g.n {
        let ((cx, cz), (nx, nz)) = (cell_of(g, i), cell_of(g, i + 1));
        if cx == x && cz == z {
            return pick(k, i, x, z, y);
        }
        if nx == x && nz == z && (cz < z || (cz == z && cx < x)) {
            c.i = i + 1;
            return pick(k, i + 1, x, z, y);
        }
    }
    c.i = gallop(g.n, i, &CellAt { g, x, z });
    pick(k, c.i, x, z, y)
}

#[inline(always)]
fn links_of(g: &Graph, c: &mut Cur, a: u32) -> u32 {
    let guess = c.l + c.d;
    if c.d > 0
        && guess <= g.m
        && link_a(g, guess - 1) < a
        && (guess == g.m || link_a(g, guess) >= a)
    {
        c.l = guess;
        return guess;
    }
    let mut l = c.l;
    let mut t = 0;
    while t < 16 && l < g.m && link_a(g, l) < a {
        l += 1;
        t += 1;
    }
    if t == 16 || (l > 0 && link_a(g, l - 1) >= a) {
        l = gallop(g.m, l, &LinkAt { g, a, b: 0 });
    }
    c.d = l.saturating_sub(c.l);
    c.l = l;
    l
}

#[inline(always)]
fn walks_on(g: &Graph, l: &mut u32, a: u32, b: u32) -> bool {
    while *l < g.m && link_a(g, *l) == a {
        let to = link_b(g, *l);
        if to > b {
            return false;
        }
        if to == b && link_kind(g, *l) == WALK {
            return true;
        }
        *l += 1;
    }
    false
}

#[inline(always)]
fn walk_link(g: &Graph, l: u32, a: u32, b: u32, dx: i32, dz: i32) -> bool {
    let raw = ((dz + 1) * 3 + dx + 1) as u32;
    let at = l + raw - (raw > 4) as u32;
    if at < g.m && link_a(g, at) == a && link_b(g, at) == b && link_kind(g, at) == WALK {
        return true;
    }
    let mut from = l;
    walks_on(g, &mut from, a, b)
}

#[inline(always)]
fn joined_near(k: &Ask, c: &mut Cur, d: &mut Cur, a: (i32, i32), b: (i32, i32), y: f64) -> bool {
    let g = &k.g;
    let p = open_near(k, c, a.0, a.1, y);
    if p < 0 {
        return false;
    }
    let q = open_near(k, d, b.0, b.1, y);
    if q < 0 {
        return false;
    }
    let (p, q) = (p as u32, q as u32);
    let (dx, dz) = (b.0 - a.0, b.1 - a.1);
    walk_link(g, links_of(g, c, p), p, q, dx, dz) && walk_link(g, links_of(g, d, q), q, p, -dx, -dz)
}

#[inline(always)]
fn run(k: &Ask, c: Cur, x: i32, z: i32, y: f64) -> (i32, i32) {
    let (mut x0, mut x1) = (x, x + 1);
    let (mut a, mut b) = (c, c);
    while joined_near(k, &mut a, &mut b, (x0 - 1, z), (x0, z), y) {
        x0 -= 1;
    }
    let (mut a, mut b) = (c, c);
    while joined_near(k, &mut a, &mut b, (x1 - 1, z), (x1, z), y) {
        x1 += 1;
    }
    (x0, x1)
}

#[inline(always)]
fn rows_merge(k: &Ask, row: Cur, x0: i32, x1: i32, z: i32, z2: i32, y: f64) -> Option<Cur> {
    let g = &k.g;
    let mut next = row;
    let q = open_near(k, &mut next, x0, z2, y);
    if q < 0 {
        return None;
    }
    let (mut a, mut b) = (next, next);
    if joined_near(k, &mut a, &mut b, (x0 - 1, z2), (x0, z2), y) {
        return None;
    }
    let (mut a, mut b) = (next, next);
    if joined_near(k, &mut a, &mut b, (x1 - 1, z2), (x1, z2), y) {
        return None;
    }
    let (mut up, mut here, mut ahead) = (row, next, next);
    let (mut q, mut prev) = (q as u32, 0);
    let mut x = x0;
    while x < x1 {
        let p = open_near(k, &mut up, x, z, y);
        if p < 0 {
            return None;
        }
        let p = p as u32;
        if !walk_link(g, links_of(g, &mut up, p), p, q, 0, z2 - z) {
            return None;
        }
        let r = if x + 1 < x1 {
            let r = open_near(k, &mut ahead, x + 1, z2, y);
            if r < 0 {
                return None;
            }
            r as u32
        } else {
            u32::MAX
        };
        let l = links_of(g, &mut here, q);
        if !walk_link(g, l, q, p, 0, z - z2)
            || (x > x0 && !walk_link(g, l, q, prev, -1, 0))
            || (r != u32::MAX && !walk_link(g, l, q, r, 1, 0))
        {
            return None;
        }
        if r != u32::MAX {
            prev = q;
            q = r;
        }
        x += 1;
    }
    Some(next)
}

type Kept = Cell<((i32, i32, u64), [i32; 4])>;

struct Rects {
    a: Kept,
    b: Kept,
    c: Kept,
    d: Kept,
    e: Kept,
    f: Kept,
    g: Kept,
    h: Kept,
}

#[inline(always)]
fn rect(k: &Ask, x: i32, z: i32, y: f64) -> [i32; 4] {
    let key = (x, z, y.to_bits());
    let m = &k.rects;
    let a = m.a.get();
    if a.0 == key {
        return a.1;
    }
    let b = m.b.get();
    if b.0 == key {
        return b.1;
    }
    let c = m.c.get();
    if c.0 == key {
        return c.1;
    }
    let d = m.d.get();
    if d.0 == key {
        return d.1;
    }
    let e = m.e.get();
    if e.0 == key {
        return e.1;
    }
    let f = m.f.get();
    if f.0 == key {
        return f.1;
    }
    let g = m.g.get();
    if g.0 == key {
        return g.1;
    }
    let h = m.h.get();
    if h.0 == key {
        return h.1;
    }
    let r = grow(k, x, z, y);
    m.h.set(g);
    m.g.set(f);
    m.f.set(e);
    m.e.set(d);
    m.d.set(c);
    m.c.set(b);
    m.b.set(a);
    m.a.set((key, r));
    r
}

#[inline(always)]
fn grow(k: &Ask, x: i32, z: i32, y: f64) -> [i32; 4] {
    let start = cur_at(k, x, z);
    let (x0, x1) = run(k, start, x, z, y);
    let (mut z0, mut z1) = (z, z + 1);
    let mut row = start;
    while let Some(next) = rows_merge(k, row, x0, x1, z0, z0 - 1, y) {
        row = next;
        z0 -= 1;
    }
    let mut row = start;
    while let Some(next) = rows_merge(k, row, x0, x1, z1 - 1, z1, y) {
        row = next;
        z1 += 1;
    }
    [x0, x1, z0, z1]
}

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

struct Ways {
    at: u32,
    count: u32,
    cap: u32,
    over: bool,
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
fn pull(k: &Ask, from: [f64; 3], w: &mut Ways) {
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
fn pull(k: &Ask, from: [f64; 3], w: &mut Ways) {
    w.push(from);
    w.push(k.to);
}

#[no_mangle]
pub unsafe extern "C" fn funnel(graph_at: u32, q: u32, count: u32, out: u32, cap: u32) -> i32 {
    let mut g = graph(graph_at, 0);
    g.sorted = in_order(&g);
    let k = Ask {
        g,
        route: l32(q + Q_ROUTE),
        count,
        overlay: l32(q + Q_OVERLAY),
        kinds: l32(q + Q_KINDS),
        link_overlay: l32(q + Q_LINK_OVERLAY),
        to: load3(q + 24),
        hints: Hints {
            node: [Cell::new(0), Cell::new(0)],
            link: [Cell::new(0), Cell::new(0)],
        },
        rects: Rects {
            a: Cell::new(((i32::MIN, i32::MIN, 0), [0; 4])),
            b: Cell::new(((i32::MIN, i32::MIN, 0), [0; 4])),
            c: Cell::new(((i32::MIN, i32::MIN, 0), [0; 4])),
            d: Cell::new(((i32::MIN, i32::MIN, 0), [0; 4])),
            e: Cell::new(((i32::MIN, i32::MIN, 0), [0; 4])),
            f: Cell::new(((i32::MIN, i32::MIN, 0), [0; 4])),
            g: Cell::new(((i32::MIN, i32::MIN, 0), [0; 4])),
            h: Cell::new(((i32::MIN, i32::MIN, 0), [0; 4])),
        },
    };
    let mut w = Ways {
        at: out,
        count: 0,
        cap,
        over: false,
    };
    pull(&k, load3(q), &mut w);
    if w.over {
        -3
    } else {
        w.count as i32
    }
}
