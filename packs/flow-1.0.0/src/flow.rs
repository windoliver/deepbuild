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
const FLOW_HEADER: usize = 16;
const FLOW_NODE_ROW: usize = 16;
const PINNED_XY: u32 = 3;
const SWEEPS: usize = 4;
const DONE: u32 = u32::MAX;
const GRAPH_BYTES: usize = HEADER + NODE_ROW * NODES + EDGE_ROW * EDGES;
const FLOW_BYTES: usize = FLOW_HEADER + FLOW_NODE_ROW * NODES + 8 * EDGES;

#[no_mangle]
pub static mut params_at: [u8; 32] = [0; 32];
#[no_mangle]
pub static mut assets_at: [u8; 8 + GRAPH_BYTES + FLOW_BYTES] = [0; 8 + GRAPH_BYTES + FLOW_BYTES];
#[no_mangle]
pub static mut out_at: [u8; 4 + 24 * NODES] = [0; 4 + 24 * NODES];

static mut RANK: [u32; NODES] = [0; NODES];
static mut HEIGHT: [u32; NODES] = [0; NODES];
static mut LEFT: [u32; NODES] = [0; NODES];
static mut QUEUE: [u32; NODES] = [0; NODES];
static mut KEY: [f64; NODES] = [0.0; NODES];
static mut SLOT: [u32; NODES] = [0; NODES];
static mut ROW: [u32; NODES] = [0; NODES];
static mut INTO: [f64; NODES] = [0.0; NODES];
static mut OUT: [f64; NODES] = [0.0; NODES];
static mut V: [f64; NODES] = [0.0; NODES];

fn trap() -> ! {
    #[cfg(target_arch = "wasm32")]
    core::arch::wasm32::unreachable();
    #[cfg(not(target_arch = "wasm32"))]
    panic!("trap");
}

fn u32_at(at: usize) -> u32 {
    unsafe { (assets_at.as_ptr().add(at) as *const u32).read_unaligned() }
}

fn f64_at(at: usize) -> f64 {
    unsafe { (assets_at.as_ptr().add(at) as *const f64).read_unaligned() }
}

fn param(k: usize) -> [u8; 8] {
    unsafe {
        let mut b = [0u8; 8];
        b.copy_from_slice(&params_at[8 * k..8 * k + 8]);
        b
    }
}

fn whole(k: usize) -> i64 {
    i64::from_le_bytes(param(k))
}

fn real(k: usize) -> f64 {
    let x = f64::from_le_bytes(param(k));
    if x.is_finite() && x > 0.0 {
        x
    } else {
        0.0
    }
}

fn amount(x: f64) -> f64 {
    if x.is_finite() && x > 0.0 {
        x
    } else {
        0.0
    }
}

fn larger(a: f64, b: f64) -> f64 {
    if b > a {
        b
    } else {
        a
    }
}

struct Graph {
    n: usize,
    m: usize,
    rank_gap: f64,
    flow: Option<usize>,
}

impl Graph {
    fn read() -> Graph {
        let held = u32_at(0) as usize;
        if held < HEADER {
            return Graph {
                n: 0,
                m: 0,
                rank_gap: 0.0,
                flow: None,
            };
        }
        let (n, m) = (u32_at(4) as usize, u32_at(8) as usize);
        if n > NODES || m > EDGES || held < HEADER + NODE_ROW * n + EDGE_ROW * m {
            trap();
        }
        let next = 4 + held;
        let flow = (next + 4 <= 8 + GRAPH_BYTES + FLOW_BYTES)
            .then(|| u32_at(next) as usize)
            .filter(|len| *len >= FLOW_HEADER + FLOW_NODE_ROW * n + 8 * m)
            .filter(|_| u32_at(next + 4) as usize == n && u32_at(next + 8) as usize == m)
            .map(|_| next + 4);
        Graph {
            n,
            m,
            rank_gap: f64_at(4 + 16),
            flow,
        }
    }

    fn node(&self, i: usize) -> usize {
        4 + HEADER + NODE_ROW * i
    }

    fn w(&self, i: usize) -> f64 {
        f64_at(self.node(i))
    }

    fn h(&self, i: usize) -> f64 {
        f64_at(self.node(i) + 8)
    }

    fn kept(&self, i: usize) -> Option<[f64; 2]> {
        let row = self.node(i);
        (u32_at(row + 32) == PINNED_XY).then(|| [f64_at(row + 16), f64_at(row + 24)])
    }

    fn ends(&self, e: usize) -> (usize, usize) {
        let row = 4 + HEADER + NODE_ROW * self.n + EDGE_ROW * e;
        let (a, b) = (u32_at(row) as usize, u32_at(row + 4) as usize);
        if a >= self.n || b >= self.n || a == b {
            trap();
        }
        (a, b)
    }

    fn scale(&self) -> f64 {
        self.flow.map_or(0.0, |at| amount(f64_at(at + 8)))
    }

    fn own(&self, i: usize) -> f64 {
        self.flow.map_or(0.0, |at| {
            let row = at + FLOW_HEADER + FLOW_NODE_ROW * i;
            if u32_at(row + 8) == 1 {
                amount(f64_at(row))
            } else {
                0.0
            }
        })
    }

    fn value(&self, e: usize) -> f64 {
        self.flow.map_or(0.0, |at| {
            amount(f64_at(at + FLOW_HEADER + FLOW_NODE_ROW * self.n + 8 * e))
        })
    }
}

fn depths(g: &Graph, rank: &mut [u32], forward: bool) -> u32 {
    let (left, queue) = unsafe { (&mut LEFT[..g.n], &mut QUEUE[..g.n]) };
    for i in 0..g.n {
        rank[i] = 0;
        left[i] = 0;
    }
    for e in 0..g.m {
        let (a, b) = g.ends(e);
        left[if forward { b } else { a }] += 1;
    }
    let (mut head, mut tail) = (0, 0);
    for i in 0..g.n {
        if left[i] == 0 {
            queue[tail] = i as u32;
            tail += 1;
        }
    }
    let mut most = 0;
    let mut next = 0;
    while tail < g.n || head < tail {
        if head == tail {
            while left[next] == 0 || left[next] == DONE {
                next += 1;
            }
            left[next] = 0;
            queue[tail] = next as u32;
            tail += 1;
        }
        let at = queue[head] as usize;
        head += 1;
        left[at] = DONE;
        for e in 0..g.m {
            let (a, b) = g.ends(e);
            let (from, to) = if forward { (a, b) } else { (b, a) };
            if from != at || left[to] == DONE {
                continue;
            }
            if rank[to] < rank[at] + 1 {
                rank[to] = rank[at] + 1;
            }
            if rank[to] > most {
                most = rank[to];
            }
            if left[to] == 0 {
                continue;
            }
            left[to] -= 1;
            if left[to] == 0 {
                queue[tail] = to as u32;
                tail += 1;
            }
        }
    }
    most
}

fn ranks(g: &Graph, align: i64) {
    let rank = unsafe { &mut RANK[..g.n] };
    let height = unsafe { &mut HEIGHT[..g.n] };
    let most = depths(g, rank, true);
    let tallest = depths(g, height, false);
    let (into, out) = unsafe { (&mut INTO[..g.n], &mut OUT[..g.n]) };
    for i in 0..g.n {
        into[i] = 0.0;
        out[i] = 0.0;
    }
    for e in 0..g.m {
        let (a, b) = g.ends(e);
        out[a] += 1.0;
        into[b] += 1.0;
    }
    for i in 0..g.n {
        match align {
            1 => {}
            2 => rank[i] = tallest - height[i],
            _ => {
                if out[i] == 0.0 && into[i] > 0.0 {
                    rank[i] = most;
                }
            }
        }
    }
}

fn order(g: &Graph) {
    let (rank, key, slot, row) = unsafe {
        (
            &RANK[..g.n],
            &mut KEY[..g.n],
            &mut SLOT[..g.n],
            &mut ROW[..g.n],
        )
    };
    for (i, r) in row.iter_mut().enumerate() {
        *r = i as u32;
    }
    let settle = |key: &mut [f64], slot: &mut [u32], row: &mut [u32]| {
        for i in 1..g.n {
            let mut j = i;
            while j > 0 {
                let (p, q) = (row[j - 1] as usize, row[j] as usize);
                let before = (rank[p], key[p], p) > (rank[q], key[q], q);
                if !before {
                    break;
                }
                row.swap(j - 1, j);
                j -= 1;
            }
        }
        let mut last = u32::MAX;
        let mut k = 0;
        for &r in row.iter() {
            let r = r as usize;
            if rank[r] != last {
                last = rank[r];
                k = 0;
            }
            slot[r] = k;
            k += 1;
        }
    };
    for (i, k) in key.iter_mut().enumerate() {
        *k = i as f64;
    }
    settle(key, slot, row);
    let (into, out) = unsafe { (&mut INTO[..g.n], &mut OUT[..g.n]) };
    for sweep in 0..SWEEPS {
        let down = sweep % 2 == 0;
        for i in 0..g.n {
            into[i] = 0.0;
            out[i] = 0.0;
        }
        for e in 0..g.m {
            let (a, b) = g.ends(e);
            let (at, by) = if down { (b, a) } else { (a, b) };
            into[at] += slot[by] as f64;
            out[at] += 1.0;
        }
        for i in 0..g.n {
            key[i] = if out[i] > 0.0 {
                into[i] / out[i]
            } else {
                slot[i] as f64
            };
        }
        settle(key, slot, row);
    }
}

#[no_mangle]
pub extern "C" fn gen(_seed: i64) -> i32 {
    let g = Graph::read();
    let (align, down, gap, width) = (whole(0), whole(1) == 1, real(2), real(3));
    ranks(&g, align);
    order(&g);
    let (rank, row, into, out, v) = unsafe {
        (
            &RANK[..g.n],
            &ROW[..g.n],
            &mut INTO[..g.n],
            &mut OUT[..g.n],
            &mut V[..g.n],
        )
    };
    let scale = g.scale();
    for i in 0..g.n {
        into[i] = g.own(i);
        out[i] = 0.0;
    }
    for e in 0..g.m {
        let (a, b) = g.ends(e);
        out[a] += g.value(e);
        into[b] += g.value(e);
    }
    let mut last = u32::MAX;
    let mut at = 0.0;
    for &r in row.iter() {
        let r = r as usize;
        if rank[r] != last {
            last = rank[r];
            at = 0.0;
        }
        v[r] = at;
        at += larger(into[r], out[r]) * scale + gap;
    }
    unsafe {
        let o = out_at.as_mut_ptr();
        (o as *mut u32).write_unaligned(g.n as u32);
        for i in 0..g.n {
            let u = rank[i] as f64 * (width + g.rank_gap);
            let (x, y) = if down { (v[i], u) } else { (u, v[i]) };
            let [cx, cy] = g.kept(i).unwrap_or([x + g.w(i) / 2.0, y + g.h(i) / 2.0]);
            (o.add(4 + 8 * i) as *mut i64).write_unaligned(i as i64);
            (o.add(4 + 8 * (g.n + i)) as *mut f64).write_unaligned(cx);
            (o.add(4 + 8 * (2 * g.n + i)) as *mut f64).write_unaligned(cy);
        }
    }
    0
}
