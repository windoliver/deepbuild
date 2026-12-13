#![cfg_attr(target_arch = "wasm32", no_std)]
#![allow(dead_code, static_mut_refs, non_upper_case_globals)]

#[cfg(target_arch = "wasm32")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

const NODES: usize = 16384;
const EDGES: usize = 65536;
const HEADER: usize = 40;
const NODE_ROW: usize = 40;
const EDGE_ROW: usize = 16;
const PINNED_XY: u32 = 3;
const LEVELS: i64 = 4;
const GRAPH_BYTES: usize = HEADER + NODE_ROW * NODES + EDGE_ROW * EDGES;

#[no_mangle]
pub static mut params_at: [u8; 8] = [0; 8];
#[no_mangle]
pub static mut assets_at: [u8; 4 + GRAPH_BYTES] = [0; 4 + GRAPH_BYTES];
#[no_mangle]
pub static mut out_at: [u8; 4 + 24 * NODES] = [0; 4 + 24 * NODES];

static mut GROUP: [i64; NODES] = [0; NODES];
static mut INDEG: [u32; NODES] = [0; NODES];
static mut START: [u32; NODES + 1] = [0; NODES + 1];
static mut NEXT: [u32; EDGES] = [0; EDGES];
static mut ORDER: [u32; NODES] = [0; NODES];
static mut RANK: [u32; NODES] = [0; NODES];
static mut X: [f64; NODES] = [0.0; NODES];
static mut Y: [f64; NODES] = [0.0; NODES];

fn trap() -> ! {
    #[cfg(target_arch = "wasm32")]
    core::arch::wasm32::unreachable();
    #[cfg(not(target_arch = "wasm32"))]
    panic!("trap");
}

fn u32_at(at: usize) -> u32 {
    unsafe { (assets_at.as_ptr().add(at) as *const u32).read_unaligned() }
}

fn i32_at(at: usize) -> i32 {
    unsafe { (assets_at.as_ptr().add(at) as *const i32).read_unaligned() }
}

fn f64_at(at: usize) -> f64 {
    unsafe { (assets_at.as_ptr().add(at) as *const f64).read_unaligned() }
}

fn size(x: f64) -> f64 {
    if x.is_finite() && x > 0.0 {
        x
    } else {
        0.0
    }
}

struct Graph {
    n: usize,
    m: usize,
    node_gap: f64,
    column_gap: f64,
    edge_gap: f64,
}

impl Graph {
    fn read() -> Graph {
        let held = u32_at(0) as usize;
        if held < HEADER {
            return Graph { n: 0, m: 0, node_gap: 0.0, column_gap: 0.0, edge_gap: 0.0 };
        }
        let (n, m) = (u32_at(4) as usize, u32_at(8) as usize);
        if n > NODES || m > EDGES || held < HEADER + NODE_ROW * n + EDGE_ROW * m {
            trap();
        }
        Graph { n, m, node_gap: size(f64_at(4 + 8)), column_gap: size(f64_at(4 + 16)), edge_gap: size(f64_at(4 + 24)) }
    }

    fn row(&self, i: usize) -> usize {
        4 + HEADER + NODE_ROW * i
    }

    fn w(&self, i: usize) -> f64 {
        size(f64_at(self.row(i)))
    }

    fn h(&self, i: usize) -> f64 {
        size(f64_at(self.row(i) + 8))
    }

    fn kept(&self, i: usize) -> Option<[f64; 2]> {
        let row = self.row(i);
        (u32_at(row + 32) == PINNED_XY).then(|| [f64_at(row + 16), f64_at(row + 24)])
    }

    fn set(&self, i: usize) -> i32 {
        i32_at(self.row(i) + 36)
    }

    fn ends(&self, e: usize) -> (usize, usize) {
        let row = 4 + HEADER + NODE_ROW * self.n + EDGE_ROW * e;
        let (a, b) = (u32_at(row) as usize, u32_at(row + 4) as usize);
        if a >= self.n || b >= self.n {
            trap();
        }
        (a, b)
    }
}

fn groups(g: &Graph) {
    let group = unsafe { &mut GROUP[..g.n] };
    let listed = (0..g.n).all(|i| g.set(i) >= 0);
    for (i, k) in group.iter_mut().enumerate() {
        *k = if listed { i64::from(g.set(i)) } else { i as i64 * LEVELS + 1 };
    }
}

fn stacked(g: &Graph) {
    let (group, indeg, start, next, order, rank) = unsafe {
        (&GROUP[..g.n], &mut INDEG[..g.n], &mut START[..=g.n], &mut NEXT[..g.m], &mut ORDER[..g.n], &mut RANK[..g.n])
    };
    for v in indeg.iter_mut() {
        *v = 0;
    }
    for v in start.iter_mut() {
        *v = 0;
    }
    let inside = |e: usize| {
        let (a, b) = g.ends(e);
        (a != b && group[a] == group[b]).then_some((a, b))
    };
    for e in 0..g.m {
        if let Some((a, b)) = inside(e) {
            start[a + 1] += 1;
            indeg[b] += 1;
        }
    }
    for i in 0..g.n {
        start[i + 1] += start[i];
    }
    for e in 0..g.m {
        if let Some((a, b)) = inside(e) {
            let at = start[a] as usize;
            next[at] = b as u32;
            start[a] += 1;
        }
    }
    for i in (1..=g.n).rev() {
        start[i] = start[i - 1];
    }
    start[0] = 0;
    let mut placed = 0;
    let mut head = 0;
    for i in 0..g.n {
        if indeg[i] == 0 {
            order[placed] = i as u32;
            placed += 1;
        }
    }
    while head < placed {
        let a = order[head] as usize;
        head += 1;
        for k in start[a] as usize..start[a + 1] as usize {
            let b = next[k] as usize;
            indeg[b] -= 1;
            if indeg[b] == 0 {
                order[placed] = b as u32;
                placed += 1;
            }
        }
    }
    for i in 0..g.n {
        if indeg[i] > 0 {
            order[placed] = i as u32;
            placed += 1;
        }
    }
    for (k, &i) in order.iter().enumerate() {
        rank[i as usize] = k as u32;
    }
    order.sort_unstable_by_key(|&i| (group[i as usize], rank[i as usize]));
}

fn placed(g: &Graph) {
    let (group, order, x, y) = unsafe { (&GROUP[..g.n], &ORDER[..g.n], &mut X[..g.n], &mut Y[..g.n]) };
    let column = |i: usize| group[i].div_euclid(LEVELS);
    let level = |i: usize| group[i].rem_euclid(LEVELS);
    let mut band: f64 = 0.0;
    let mut across: f64 = 0.0;
    let mut k = 0;
    while k < g.n {
        let c = column(order[k] as usize);
        let mut stack = 0.0;
        let mut count = 0;
        while k < g.n && column(order[k] as usize) == c {
            let i = order[k] as usize;
            match level(i) {
                1 => {
                    stack += g.h(i);
                    count += 1;
                }
                3 => across = across.max(g.h(i)),
                _ => {}
            }
            k += 1;
        }
        if count > 1 {
            stack += g.node_gap * (count - 1) as f64;
        }
        if stack > band {
            band = stack;
        }
    }
    let band = (band.max(g.column_gap) + 2.0 * g.edge_gap).max(across);
    let mut cursor = 0.0;
    let mut k = 0;
    while k < g.n {
        let first = k;
        let c = column(order[k] as usize);
        let mut width: f64 = 0.0;
        let mut stack = 0.0;
        let mut count = 0;
        while k < g.n && column(order[k] as usize) == c {
            let i = order[k] as usize;
            width = width.max(g.w(i));
            if level(i) == 1 {
                stack += g.h(i);
                count += 1;
            }
            k += 1;
        }
        if count > 1 {
            stack += g.node_gap * (count - 1) as f64;
        }
        let centre = cursor + width / 2.0;
        let (mut top, mut middle, mut bottom) = (0.0, (band - stack) / 2.0, band);
        let (mut top_first, mut bottom_first) = (true, true);
        for &i in &order[first..k] {
            let i = i as usize;
            x[i] = centre;
            let h = g.h(i);
            match level(i) {
                0 => {
                    if !top_first {
                        top -= h / 2.0 + g.node_gap;
                    }
                    y[i] = top;
                    top -= h / 2.0;
                    top_first = false;
                }
                2 => {
                    if !bottom_first {
                        bottom += h / 2.0 + g.node_gap;
                    }
                    y[i] = bottom;
                    bottom += h / 2.0;
                    bottom_first = false;
                }
                3 => y[i] = band / 2.0,
                _ => {
                    y[i] = middle + h / 2.0;
                    middle += h + g.node_gap;
                }
            }
        }
        cursor += width + g.column_gap;
    }
    if g.n == 0 {
        return;
    }
    let (mut left, mut right, mut top, mut bottom) = (f64::MAX, f64::MIN, 0.0_f64, band);
    for i in 0..g.n {
        left = left.min(x[i] - g.w(i) / 2.0);
        right = right.max(x[i] + g.w(i) / 2.0);
        top = top.min(y[i] - g.h(i) / 2.0);
        bottom = bottom.max(y[i] + g.h(i) / 2.0);
    }
    let (dx, dy) = ((left + right) / 2.0, (top + bottom) / 2.0);
    for i in 0..g.n {
        x[i] -= dx;
        y[i] -= dy;
    }
}

#[no_mangle]
pub extern "C" fn gen(_seed: i64) -> i32 {
    let g = Graph::read();
    groups(&g);
    stacked(&g);
    placed(&g);
    let (x, y) = unsafe { (&X[..g.n], &Y[..g.n]) };
    unsafe {
        let o = out_at.as_mut_ptr();
        (o as *mut u32).write_unaligned(g.n as u32);
        for i in 0..g.n {
            let [cx, cy] = g.kept(i).unwrap_or([x[i], y[i]]);
            (o.add(4 + 8 * i) as *mut i64).write_unaligned(i as i64);
            (o.add(4 + 8 * (g.n + i)) as *mut f64).write_unaligned(cx);
            (o.add(4 + 8 * (2 * g.n + i)) as *mut f64).write_unaligned(cy);
        }
    }
    0
}
