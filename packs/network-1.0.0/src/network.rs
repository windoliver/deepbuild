#![cfg_attr(target_arch = "wasm32", no_std)]
#![allow(dead_code, static_mut_refs, non_upper_case_globals)]

#[cfg(target_arch = "wasm32")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

#[cfg(layout = "force")]
const NODES: usize = 1024;
#[cfg(layout = "stress")]
const NODES: usize = 512;
#[cfg(layout = "spectral")]
const NODES: usize = 256;
#[cfg(not(any(layout = "force", layout = "stress", layout = "spectral")))]
const NODES: usize = 16384;
#[cfg(any(layout = "force", layout = "stress", layout = "spectral"))]
const EDGES: usize = 16384;
#[cfg(not(any(layout = "force", layout = "stress", layout = "spectral")))]
const EDGES: usize = 65536;

const HEADER: usize = 40;
const NODE_ROW: usize = 40;
const EDGE_ROW: usize = 16;
const PINNED_XY: u32 = 3;
const MOST_STEPS: i64 = 3000;

#[no_mangle]
pub static mut params_at: [u8; 16] = [0; 16];
#[no_mangle]
pub static mut assets_at: [u8; 4 + HEADER + NODE_ROW * NODES + EDGE_ROW * EDGES] =
    [0; 4 + HEADER + NODE_ROW * NODES + EDGE_ROW * EDGES];
#[no_mangle]
pub static mut out_at: [u8; 4 + 24 * NODES] = [0; 4 + 24 * NODES];

static mut PLACE: [[f64; 2]; NODES] = [[0.0; 2]; NODES];

fn graph_u32(at: usize) -> u32 {
    unsafe { (assets_at.as_ptr().add(4 + at) as *const u32).read_unaligned() }
}

fn graph_f64(at: usize) -> f64 {
    unsafe { (assets_at.as_ptr().add(4 + at) as *const f64).read_unaligned() }
}

fn steps_asked() -> usize {
    let asked = unsafe { (params_at.as_ptr() as *const i64).read_unaligned() };
    asked.clamp(0, MOST_STEPS) as usize
}

fn trap() -> ! {
    #[cfg(target_arch = "wasm32")]
    core::arch::wasm32::unreachable();
    #[cfg(not(target_arch = "wasm32"))]
    panic!("trap");
}

#[derive(Clone, Copy)]
struct Graph {
    n: usize,
    m: usize,
    node_gap: f64,
    rank_gap: f64,
    across: bool,
}

impl Graph {
    fn read() -> Graph {
        let held = unsafe { (assets_at.as_ptr() as *const u32).read_unaligned() } as usize;
        if held < HEADER {
            return Graph {
                n: 0,
                m: 0,
                node_gap: 0.0,
                rank_gap: 0.0,
                across: false,
            };
        }
        let (n, m) = (graph_u32(0) as usize, graph_u32(4) as usize);
        if n > NODES || m > EDGES || held < HEADER + NODE_ROW * n + EDGE_ROW * m {
            trap();
        }
        Graph {
            n,
            m,
            node_gap: graph_f64(8),
            rank_gap: graph_f64(16),
            across: graph_u32(32) == 1,
        }
    }

    fn w(&self, i: usize) -> f64 {
        graph_f64(HEADER + NODE_ROW * i)
    }

    fn h(&self, i: usize) -> f64 {
        graph_f64(HEADER + NODE_ROW * i + 8)
    }

    fn kept(&self, i: usize) -> Option<[f64; 2]> {
        let row = HEADER + NODE_ROW * i;
        (graph_u32(row + 32) == PINNED_XY).then(|| [graph_f64(row + 16), graph_f64(row + 24)])
    }

    fn set(&self, i: usize) -> i32 {
        graph_u32(HEADER + NODE_ROW * i + 36) as i32
    }

    fn ends(&self, e: usize) -> Option<(usize, usize)> {
        let row = HEADER + NODE_ROW * self.n + EDGE_ROW * e;
        let (a, b) = (graph_u32(row) as usize, graph_u32(row + 4) as usize);
        (a < self.n && b < self.n && a != b).then_some((a, b))
    }

    fn largest(&self) -> f64 {
        let mut d = 0.0;
        for i in 0..self.n {
            d = larger(d, larger(self.w(i), self.h(i)));
        }
        d
    }

    fn apart(&self) -> f64 {
        self.largest() + self.node_gap
    }

    fn keep(&self, place: &mut [[f64; 2]]) -> bool {
        let mut any = false;
        for (i, at) in place.iter_mut().enumerate() {
            if let Some(kept) = self.kept(i) {
                *at = kept;
                any = true;
            }
        }
        any
    }
}

fn larger(a: f64, b: f64) -> f64 {
    if b > a {
        b
    } else {
        a
    }
}

fn size(x: f64) -> f64 {
    if x < 0.0 {
        -x
    } else {
        x
    }
}

fn floor(x: f64) -> f64 {
    let whole = x as i64 as f64;
    if whole > x {
        whole - 1.0
    } else {
        whole
    }
}

fn sqrt(x: f64) -> f64 {
    if !(x > 0.0) {
        return 0.0;
    }
    if x == f64::INFINITY {
        return x;
    }
    let mut r = f64::from_bits((x.to_bits() >> 1) + (1023u64 << 51));
    for _ in 0..6 {
        r = 0.5 * (r + x / r);
    }
    r
}

fn sin_cos_turns(turns: f64) -> (f64, f64) {
    let quarters = (turns - floor(turns)) * 4.0;
    let nearest = floor(quarters + 0.5);
    let x = (quarters - nearest) * core::f64::consts::FRAC_PI_2;
    let z = x * x;
    let mut s = 1.0;
    let mut c = 1.0;
    let mut k = 18.0;
    while k >= 2.0 {
        s = 1.0 - z / (k * (k + 1.0)) * s;
        c = 1.0 - z / (k * (k - 1.0)) * c;
        k -= 2.0;
    }
    let s = x * s;
    match (nearest as i64) & 3 {
        0 => (s, c),
        1 => (c, -s),
        2 => (-s, -c),
        _ => (-c, s),
    }
}

fn ring_radius(count: usize, apart: f64) -> f64 {
    if count < 2 {
        return 0.0;
    }
    apart / (2.0 * sin_cos_turns(0.5 / count as f64).0)
}

fn on_circle(centre: [f64; 2], radius: f64, k: usize, of: usize) -> [f64; 2] {
    let (s, c) = sin_cos_turns(k as f64 / of as f64);
    [centre[0] + radius * c, centre[1] + radius * s]
}

fn circular(g: &Graph, place: &mut [[f64; 2]]) {
    let d = g.largest();
    let r = ring_radius(g.n, g.apart());
    for k in 0..g.n {
        place[k] = on_circle([r + d / 2.0, r + d / 2.0], r, k, g.n);
    }
}

fn shell(g: &Graph, place: &mut [[f64; 2]]) {
    let d = g.largest();
    let rings = (0..g.n).map(|i| g.set(i) + 1).max().unwrap_or(0).max(0);
    let ring_of = |i: usize| if g.set(i) < 0 { rings } else { g.set(i) };
    let mut outer = 0.0;
    let mut filled = false;
    for ring in 0..=rings {
        let count = (0..g.n).filter(|&i| ring_of(i) == ring).count();
        if count == 0 {
            continue;
        }
        let own = ring_radius(count, g.apart());
        outer = if filled {
            larger(own, outer + d + g.rank_gap)
        } else {
            own
        };
        filled = true;
        for (k, i) in (0..g.n).filter(|&i| ring_of(i) == ring).enumerate() {
            place[i] = on_circle([0.0, 0.0], outer, k, count);
        }
    }
    for at in place.iter_mut() {
        *at = [at[0] + outer + d / 2.0, at[1] + outer + d / 2.0];
    }
}

fn spiral(g: &Graph, place: &mut [[f64; 2]]) {
    let d = g.largest();
    let golden_turn = (3.0 - sqrt(5.0)) / 2.0;
    let outer = g.apart() * sqrt(g.n.saturating_sub(1) as f64);
    for k in 0..g.n {
        let (s, c) = sin_cos_turns(k as f64 * golden_turn);
        let r = g.apart() * sqrt(k as f64);
        place[k] = [outer + d / 2.0 + r * c, outer + d / 2.0 + r * s];
    }
}

#[cfg(any(layout = "bipartite", layout = "stress"))]
mod reach {
    use super::{Graph, EDGES, NODES};

    static mut START: [u32; NODES + 1] = [0; NODES + 1];
    static mut NEXT: [u32; 2 * EDGES] = [0; 2 * EDGES];
    static mut QUEUE: [u32; NODES] = [0; NODES];
    pub static mut DEPTH: [u32; NODES] = [0; NODES];
    pub const NONE: u32 = u32::MAX;

    pub fn neighbours(g: &Graph) {
        unsafe {
            START[..=g.n].fill(0);
            for e in 0..g.m {
                if let Some((a, b)) = g.ends(e) {
                    START[a + 1] += 1;
                    START[b + 1] += 1;
                }
            }
            for i in 0..g.n {
                START[i + 1] += START[i];
                QUEUE[i] = START[i];
            }
            for e in 0..g.m {
                if let Some((a, b)) = g.ends(e) {
                    NEXT[QUEUE[a] as usize] = b as u32;
                    QUEUE[a] += 1;
                    NEXT[QUEUE[b] as usize] = a as u32;
                    QUEUE[b] += 1;
                }
            }
        }
    }

    pub fn forget(g: &Graph) {
        unsafe { DEPTH[..g.n].fill(NONE) }
    }

    pub fn depths_from(root: usize) {
        unsafe {
            DEPTH[root] = 0;
            QUEUE[0] = root as u32;
            let (mut head, mut tail) = (0, 1);
            while head < tail {
                let at = QUEUE[head] as usize;
                head += 1;
                for k in START[at] as usize..START[at + 1] as usize {
                    let to = NEXT[k] as usize;
                    if DEPTH[to] == NONE {
                        DEPTH[to] = DEPTH[at] + 1;
                        QUEUE[tail] = to as u32;
                        tail += 1;
                    }
                }
            }
        }
    }
}

#[cfg(layout = "bipartite")]
fn bipartite(g: &Graph, place: &mut [[f64; 2]]) {
    reach::neighbours(g);
    reach::forget(g);
    let d = g.largest();
    let mut on_line = [0usize; 2];
    for i in 0..g.n {
        if unsafe { reach::DEPTH[i] } == reach::NONE {
            reach::depths_from(i);
        }
        let line = (unsafe { reach::DEPTH[i] } & 1) as usize;
        let along = d / 2.0 + on_line[line] as f64 * g.apart();
        let down = d / 2.0 + line as f64 * (d + g.rank_gap);
        on_line[line] += 1;
        place[i] = if g.across {
            [down, along]
        } else {
            [along, down]
        };
    }
}

#[cfg(layout = "force")]
fn force(g: &Graph, place: &mut [[f64; 2]], seed: i64) {
    static mut MOVE: [[f64; 2]; NODES] = [[0.0; 2]; NODES];
    let moves = unsafe { &mut MOVE[..g.n] };
    let d = g.largest();
    let apart = if g.apart() > 0.0 { g.apart() } else { 1.0 };
    let side = apart * sqrt(g.n as f64);
    let mut state = seed as u64;
    let mut drawn = || {
        state = state.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        ((z ^ (z >> 31)) >> 11) as f64 / (1u64 << 53) as f64
    };
    for at in place.iter_mut() {
        *at = [d / 2.0 + drawn() * side, d / 2.0 + drawn() * side];
    }
    g.keep(place);
    let steps = steps_asked();
    for step in 0..steps {
        let heat = side / 10.0 * (1.0 - step as f64 / steps as f64);
        moves.fill([0.0; 2]);
        for i in 0..g.n {
            for j in i + 1..g.n {
                let mut by = [place[i][0] - place[j][0], place[i][1] - place[j][1]];
                let mut far = by[0] * by[0] + by[1] * by[1];
                if far < 1e-18 {
                    by = [1e-6 * (j - i) as f64, 1e-6];
                    far = by[0] * by[0] + by[1] * by[1];
                }
                let push = apart * apart / far;
                moves[i] = [moves[i][0] + by[0] * push, moves[i][1] + by[1] * push];
                moves[j] = [moves[j][0] - by[0] * push, moves[j][1] - by[1] * push];
            }
        }
        for e in 0..g.m {
            let Some((a, b)) = g.ends(e) else { continue };
            let by = [place[a][0] - place[b][0], place[a][1] - place[b][1]];
            let pull = sqrt(by[0] * by[0] + by[1] * by[1]) / apart;
            moves[a] = [moves[a][0] - by[0] * pull, moves[a][1] - by[1] * pull];
            moves[b] = [moves[b][0] + by[0] * pull, moves[b][1] + by[1] * pull];
        }
        for i in 0..g.n {
            let long = sqrt(moves[i][0] * moves[i][0] + moves[i][1] * moves[i][1]);
            if g.kept(i).is_none() && long > 0.0 {
                let taken = if long < heat { long } else { heat } / long;
                let within = |at: f64| larger(d / 2.0, -larger(-at, -(d / 2.0 + side)));
                place[i] = [
                    within(place[i][0] + moves[i][0] * taken),
                    within(place[i][1] + moves[i][1] * taken),
                ];
            }
        }
    }
}

#[cfg(layout = "stress")]
fn stress(g: &Graph, place: &mut [[f64; 2]]) {
    static mut HOPS: [u16; NODES * NODES] = [0; NODES * NODES];
    static mut SAVED: [[f64; 2]; NODES] = [[0.0; 2]; NODES];
    const NO_PATH: u16 = u16::MAX;
    let n = g.n;
    let hops = unsafe { &mut HOPS[..n * n] };
    let saved = unsafe { &mut SAVED[..n] };
    reach::neighbours(g);
    let mut longest = 0;
    for i in 0..n {
        reach::forget(g);
        reach::depths_from(i);
        for j in 0..n {
            let depth = unsafe { reach::DEPTH[j] };
            hops[i * n + j] = if depth == reach::NONE {
                NO_PATH
            } else {
                depth as u16
            };
            if depth != reach::NONE && depth as u16 > longest {
                longest = depth as u16;
            }
        }
    }
    let edges = |i: usize, j: usize| {
        let between = hops[i * n + j];
        (if between == NO_PATH {
            longest + 1
        } else {
            between
        }) as f64
    };
    let apart = g.apart();
    let energy = |place: &[[f64; 2]]| {
        let mut sum = 0.0;
        for i in 0..n {
            for j in i + 1..n {
                let h = edges(i, j);
                let by = [place[i][0] - place[j][0], place[i][1] - place[j][1]];
                let off = sqrt(by[0] * by[0] + by[1] * by[1]) - apart * h;
                sum += off * off / (h * h);
            }
        }
        sum
    };
    circular(g, place);
    g.keep(place);
    let mut held = energy(place);
    for _ in 0..steps_asked() {
        saved.copy_from_slice(place);
        for i in 0..n {
            if g.kept(i).is_some() {
                continue;
            }
            let (mut to, mut weights) = ([0.0, 0.0], 0.0);
            for j in (0..n).filter(|&j| j != i) {
                let h = edges(i, j);
                let weight = 1.0 / (h * h);
                let by = [place[i][0] - place[j][0], place[i][1] - place[j][1]];
                let far = sqrt(by[0] * by[0] + by[1] * by[1]);
                let reach = if far > 0.0 { apart * h / far } else { 0.0 };
                to = [
                    to[0] + weight * (place[j][0] + reach * by[0]),
                    to[1] + weight * (place[j][1] + reach * by[1]),
                ];
                weights += weight;
            }
            if weights > 0.0 {
                place[i] = [to[0] / weights, to[1] / weights];
            }
        }
        let lowered = energy(place);
        if !(lowered < held * (1.0 - 1e-12)) {
            place.copy_from_slice(saved);
            break;
        }
        held = lowered;
    }
}

#[cfg(layout = "spectral")]
mod eigen {
    use super::{size, sqrt, Graph, NODES};

    static mut A: [f64; NODES * NODES] = [0.0; NODES * NODES];
    static mut V: [f64; NODES * NODES] = [0.0; NODES * NODES];
    static mut ORDER: [u16; NODES] = [0; NODES];
    static mut FLIP: [f64; NODES] = [0.0; NODES];
    pub static mut AXES: [[f64; NODES]; 2] = [[0.0; NODES]; 2];
    const NON_ZERO: f64 = 1e-9;

    fn solve(n: usize) {
        let (a, v) = unsafe { (&mut A[..n * n], &mut V[..n * n]) };
        for sweep in 0..64 {
            let mut off = 0.0;
            for p in 0..n {
                for q in p + 1..n {
                    off += a[p * n + q] * a[p * n + q];
                }
            }
            if off < 1e-26 || sweep == 63 {
                return;
            }
            for p in 0..n {
                for q in p + 1..n {
                    let between = a[p * n + q];
                    if size(between) < 1e-300 {
                        continue;
                    }
                    let lean = (a[q * n + q] - a[p * n + p]) / (2.0 * between);
                    let side = if lean < 0.0 { -1.0 } else { 1.0 };
                    let t = side / (size(lean) + sqrt(lean * lean + 1.0));
                    let c = 1.0 / sqrt(t * t + 1.0);
                    let s = t * c;
                    for k in 0..n {
                        let (kp, kq) = (a[k * n + p], a[k * n + q]);
                        a[k * n + p] = c * kp - s * kq;
                        a[k * n + q] = s * kp + c * kq;
                    }
                    for k in 0..n {
                        let (pk, qk) = (a[p * n + k], a[q * n + k]);
                        a[p * n + k] = c * pk - s * qk;
                        a[q * n + k] = s * pk + c * qk;
                    }
                    for k in 0..n {
                        let (kp, kq) = (v[k * n + p], v[k * n + q]);
                        v[k * n + p] = c * kp - s * kq;
                        v[k * n + q] = s * kp + c * kq;
                    }
                }
            }
        }
    }

    fn returned(n: usize, j: usize) -> (usize, f64) {
        if cfg!(reversed) {
            (n - 1 - j, -1.0)
        } else {
            (j, 1.0)
        }
    }

    fn value(n: usize, j: usize) -> f64 {
        unsafe { A[returned(n, j).0 * (n + 1)] }
    }

    fn entry(n: usize, j: usize, k: usize) -> f64 {
        let (column, sign) = returned(n, j);
        unsafe { sign * FLIP[j] * V[k * n + column] }
    }

    fn before(n: usize, i: usize, j: usize) -> bool {
        if value(n, i) != value(n, j) {
            return value(n, i) < value(n, j);
        }
        for k in 0..n {
            if entry(n, i, k) != entry(n, j, k) {
                return entry(n, i, k) < entry(n, j, k);
            }
        }
        false
    }

    pub fn axes(g: &Graph) -> usize {
        let n = g.n;
        unsafe {
            A[..n * n].fill(0.0);
            V[..n * n].fill(0.0);
            for i in 0..n {
                V[i * (n + 1)] = 1.0;
            }
            for e in 0..g.m {
                if let Some((a, b)) = g.ends(e) {
                    A[a * n + b] -= 1.0;
                    A[b * n + a] -= 1.0;
                    A[a * (n + 1)] += 1.0;
                    A[b * (n + 1)] += 1.0;
                }
            }
        }
        solve(n);
        let mut widest: f64 = 1.0;
        for j in 0..n {
            unsafe { FLIP[j] = 1.0 };
            let first = (0..n).map(|k| entry(n, j, k)).find(|e| size(*e) > NON_ZERO);
            if first.is_some_and(|e| e < 0.0) {
                unsafe { FLIP[j] = -1.0 };
            }
            if value(n, j) > widest {
                widest = value(n, j);
            }
        }
        let order = unsafe { &mut ORDER[..n] };
        for j in 0..n {
            let mut at = j;
            while at > 0 && before(n, j, order[at - 1] as usize) {
                order[at] = order[at - 1];
                at -= 1;
            }
            order[at] = j as u16;
        }
        let axes = unsafe { &mut AXES };
        let mut taken = 0;
        let mut from = 0;
        while from < n && value(n, order[from] as usize) <= NON_ZERO * widest {
            from += 1;
        }
        while taken < 2 && from < n {
            let mut end = from + 1;
            while end < n
                && value(n, order[end] as usize) - value(n, order[end - 1] as usize)
                    <= 10.0 * NON_ZERO * widest
            {
                end += 1;
            }
            let mut of_space = 0;
            for node in 0..n {
                if taken == 2 || of_space == end - from {
                    break;
                }
                let (earlier, rest) = axes.split_at_mut(taken);
                let axis = &mut rest[0][..n];
                axis.fill(0.0);
                for &j in &order[from..end] {
                    let share = entry(n, j as usize, node);
                    for k in 0..n {
                        axis[k] += share * entry(n, j as usize, k);
                    }
                }
                for held in earlier.iter() {
                    let along: f64 = (0..n).map(|k| axis[k] * held[k]).sum();
                    for k in 0..n {
                        axis[k] -= along * held[k];
                    }
                }
                let long = sqrt(axis.iter().map(|x| x * x).sum());
                if long > 1e-6 {
                    for x in axis.iter_mut() {
                        *x /= long;
                    }
                    taken += 1;
                    of_space += 1;
                }
            }
            from = end;
        }
        taken
    }
}

#[cfg(layout = "spectral")]
fn spectral(g: &Graph, place: &mut [[f64; 2]]) {
    let taken = eigen::axes(g);
    let half = g.apart() * sqrt(g.n as f64) / 2.0;
    place.fill([0.0; 2]);
    for axis in 0..taken {
        let held = unsafe { &eigen::AXES[axis][..g.n] };
        let most = held.iter().fold(0.0, |most, x| larger(most, size(*x)));
        for (at, x) in place.iter_mut().zip(held) {
            at[axis] = x * half / most;
        }
    }
}

fn lay(g: &Graph, place: &mut [[f64; 2]], seed: i64) {
    let _ = seed;
    #[cfg(layout = "circular")]
    circular(g, place);
    #[cfg(layout = "shell")]
    shell(g, place);
    #[cfg(layout = "spiral")]
    spiral(g, place);
    #[cfg(layout = "bipartite")]
    bipartite(g, place);
    #[cfg(layout = "force")]
    force(g, place, seed);
    #[cfg(layout = "stress")]
    stress(g, place);
    #[cfg(layout = "spectral")]
    spectral(g, place);
}

#[no_mangle]
pub extern "C" fn gen(seed: i64) -> i32 {
    let g = Graph::read();
    let place = unsafe { &mut PLACE[..g.n] };
    lay(&g, place, seed);
    if !g.keep(place) {
        let mut least = [f64::INFINITY; 2];
        for (i, at) in place.iter().enumerate() {
            let corner = [at[0] - g.w(i) / 2.0, at[1] - g.h(i) / 2.0];
            least = [
                -larger(-least[0], -corner[0]),
                -larger(-least[1], -corner[1]),
            ];
        }
        for at in place.iter_mut() {
            *at = [at[0] - least[0], at[1] - least[1]];
        }
    }
    unsafe {
        let out = out_at.as_mut_ptr();
        (out as *mut u32).write_unaligned(g.n as u32);
        for (i, at) in place.iter().enumerate() {
            (out.add(4 + 8 * i) as *mut i64).write_unaligned(i as i64);
            (out.add(4 + 8 * (g.n + i)) as *mut f64).write_unaligned(at[0]);
            (out.add(4 + 8 * (2 * g.n + i)) as *mut f64).write_unaligned(at[1]);
        }
    }
    0
}
