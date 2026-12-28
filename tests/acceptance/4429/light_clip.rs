#[path = "fixture.rs"]
mod fixture;

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;

use deep_canvas_scene3d::scene::Scene;
use deep_scene3d_render::shadow;
use fixture::*;

const AC2: &str = "AC2 #4429.a86b9a87";

struct Counting;

thread_local! {
    static COUNTING: Cell<bool> = const { Cell::new(false) };
    static ALLOCS: Cell<u64> = const { Cell::new(0) };
}

fn note() {
    if COUNTING.try_with(Cell::get).unwrap_or(false) {
        ALLOCS.with(|a| a.set(a.get() + 1));
    }
}

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        note();
        unsafe { System.alloc(layout) }
    }
    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        note();
        unsafe { System.alloc_zeroed(layout) }
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        unsafe { System.dealloc(ptr, layout) }
    }
    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        note();
        unsafe { System.realloc(ptr, layout, new_size) }
    }
}

#[global_allocator]
static ALLOCATOR: Counting = Counting;

fn heap_allocations<R>(f: impl FnOnce() -> R) -> (R, u64) {
    ALLOCS.with(|a| a.set(0));
    COUNTING.with(|c| c.set(true));
    let r = std::hint::black_box(f());
    COUNTING.with(|c| c.set(false));
    (r, ALLOCS.with(Cell::get))
}

fn base_dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn base_cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

fn base_normalize(a: [f64; 3]) -> [f64; 3] {
    let n = base_dot(a, a).sqrt();
    if n > 0.0 {
        [a[0] / n, a[1] / n, a[2] / n]
    } else {
        [0.0; 3]
    }
}

fn base_light_clip(scene: &Scene, toward: [f64; 3], ground: f64) -> Option<[f64; 16]> {
    fitted(scene, toward, ground, true)
}

fn planted_clip_without_ground_shadows(scene: &Scene, toward: [f64; 3], ground: f64) -> Option<[f64; 16]> {
    fitted(scene, toward, ground, false)
}

fn fitted(scene: &Scene, toward: [f64; 3], ground: f64, ground_shadows: bool) -> Option<[f64; 16]> {
    let l = base_normalize(toward);
    let mut points = Vec::new();
    for layer in &scene.layers {
        for s in &layer.solids {
            let m = s.model;
            for corner in 0..8 {
                let c = [
                    if corner & 1 == 0 { -0.5 } else { 0.5 },
                    if corner & 2 == 0 { -0.5 } else { 0.5 },
                    if corner & 4 == 0 { -0.5 } else { 0.5 },
                ];
                let p = [
                    m[0][0] * c[0] + m[0][1] * c[1] + m[0][2] * c[2] + m[0][3],
                    m[1][0] * c[0] + m[1][1] * c[1] + m[1][2] * c[2] + m[1][3],
                    m[2][0] * c[0] + m[2][1] * c[1] + m[2][2] * c[2] + m[2][3],
                ];
                points.push(p);
                if ground_shadows && l[1] > 1e-6 && p[1] > ground {
                    let k = (p[1] - ground) / l[1];
                    points.push([p[0] - l[0] * k, ground, p[2] - l[2] * k]);
                }
            }
        }
    }
    if points.is_empty() {
        return None;
    }
    let z = [-l[0], -l[1], -l[2]];
    let helper = if l[1].abs() > 0.99 { [1.0, 0.0, 0.0] } else { [0.0, 1.0, 0.0] };
    let x = base_normalize(base_cross(helper, z));
    let y = base_cross(z, x);
    let (mut lo, mut hi) = ([f64::MAX; 3], [f64::MIN; 3]);
    for p in &points {
        let q = [base_dot(*p, x), base_dot(*p, y), base_dot(*p, z)];
        for i in 0..3 {
            lo[i] = lo[i].min(q[i]);
            hi[i] = hi[i].max(q[i]);
        }
    }
    let pad = 0.05 * (hi[0] - lo[0]).max(hi[1] - lo[1]).max(0.1);
    for i in 0..2 {
        lo[i] -= pad;
        hi[i] += pad;
    }
    lo[2] -= pad;
    hi[2] += pad;
    let sx = 2.0 / (hi[0] - lo[0]);
    let sy = 2.0 / (hi[1] - lo[1]);
    let sz = 1.0 / (hi[2] - lo[2]);
    let cx = -(hi[0] + lo[0]) / (hi[0] - lo[0]);
    let cy = -(hi[1] + lo[1]) / (hi[1] - lo[1]);
    let cz = -lo[2] * sz;
    let rows = [
        [sx * x[0], sx * x[1], sx * x[2], cx],
        [sy * y[0], sy * y[1], sy * y[2], cy],
        [sz * z[0], sz * z[1], sz * z[2], cz],
        [0.0, 0.0, 0.0, 1.0],
    ];
    let mut m = [0.0; 16];
    for (r, row) in rows.iter().enumerate() {
        for (c, v) in row.iter().enumerate() {
            m[c * 4 + r] = *v;
        }
    }
    Some(m)
}

const SUNS: [[f64; 3]; 5] = [
    [0.35, 0.8, 0.5],
    [-0.6, 0.45, 0.2],
    [0.05, 0.999, 0.02],
    [0.7, 0.0005, -0.3],
    [0.2, -0.4, 0.9],
];

type Clip = fn(&Scene, [f64; 3], f64) -> Option<[f64; 16]>;

fn allocation_problems(clip: Clip, scene: &Scene) -> Vec<String> {
    let _ = clip(scene, SUNS[0], 0.0);
    SUNS.iter()
        .filter_map(|&toward| {
            let (_, n) = heap_allocations(|| clip(scene, toward, 0.0));
            (n > 0).then(|| format!("toward {toward:?}: {n} heap allocations, not 0"))
        })
        .collect()
}

fn bit_problems(clip: Clip, scene: &Scene) -> Vec<String> {
    let mut out = Vec::new();
    for toward in SUNS {
        for ground in [0.0, -0.25, 0.4] {
            let (got, want) = (clip(scene, toward, ground), base_light_clip(scene, toward, ground));
            match (got, want) {
                (Some(g), Some(w)) => {
                    let off: Vec<String> = (0..16)
                        .filter(|&i| g[i].to_bits() != w[i].to_bits())
                        .map(|i| format!("[{i}] {} vs the merge base's {}", g[i], w[i]))
                        .collect();
                    if !off.is_empty() {
                        out.push(format!("toward {toward:?}, ground {ground}: {}", off.join(", ")));
                    }
                }
                (g, w) => out.push(format!("toward {toward:?}, ground {ground}: {g:?} vs the merge base's {w:?}")),
            }
        }
    }
    out
}

#[test]
fn ac2_light_clip_over_10000_solids_makes_no_heap_allocation() {
    let scene = ten_thousand_solids();
    let problems = allocation_problems(shadow::light_clip, &scene);
    assert!(problems.is_empty(), "{AC2}: shadow::light_clip over 10,000 solids:\n  {}", problems.join("\n  "));
}

#[test]
fn ac2_light_clip_over_10000_solids_is_bit_identical_to_the_merge_base() {
    let scene = ten_thousand_solids();
    let problems = bit_problems(shadow::light_clip, &scene);
    assert!(problems.is_empty(), "{AC2}: shadow::light_clip differs from the merge base's:\n  {}", problems.join("\n  "));
    let mut empty = scene.clone();
    empty.layers.iter_mut().for_each(|l| l.solids.clear());
    assert_eq!(shadow::light_clip(&empty, SUNS[0], 0.0), None, "{AC2}: a scene with no solid has no light clip, as at the merge base");
}

#[test]
fn ac2_planted_the_merge_base_light_clip_that_collects_points_in_a_vec_fails_the_allocation_check() {
    let scene = ten_thousand_solids();
    let problems = allocation_problems(base_light_clip, &scene);
    assert_eq!(problems.len(), SUNS.len(), "{AC2}: the merge base's Vec of points is caught at every sun: {problems:?}");
}

#[test]
fn ac2_planted_light_clip_that_leaves_out_where_shadows_land_fails_the_bit_check() {
    let scene = ten_thousand_solids();
    let problems = bit_problems(planted_clip_without_ground_shadows, &scene);
    assert!(!problems.is_empty(), "{AC2}: a light clip fitted without the ground shadows passed the bit check");
}
