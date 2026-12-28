use std::collections::BTreeMap;
use std::process::Command;
use std::sync::{Mutex, MutexGuard};
use std::time::Instant;

use deep_canvas_graph::labels::{self, Avoid, BucketCache, Fold, Label, Placement, Spot, NODE_ANCHORS};
use deep_canvas_graph::{layered, read_graph, read_layout};
use serde_json::json;

const ID: &str = "#4432.eb3127e1";
const RANKS: usize = 40;
const PER_RANK: usize = 250;
const NODES: usize = RANKS * PER_RANK;
const BASE_ZOOM: f64 = 1.0;
const PAN_ZOOM: f64 = 1.5;
const PAN_BUCKET: i32 = 1;
const APPROACH: [(f64, i32); 2] = [(1.0, 0), (2.2, 2)];
const VIEW_PX: [f64; 2] = [1600.0, 1000.0];
const PAN_START: [f64; 2] = [500.0, 400.0];
const PAN_STEP: [f64; 2] = [37.0, 5.0];
const PAN_FRAMES: usize = 200;
const RECHAINED_FRAMES: usize = 3;
const CPU_LIMIT_NS: u64 = 500_000;

static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());

fn one_at_a_time() -> MutexGuard<'static, ()> {
    ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner())
}

#[cfg(target_os = "macos")]
fn thread_cpu_ns() -> Option<u64> {
    extern "C" {
        fn clock_gettime_nsec_np(clock_id: u32) -> u64;
    }
    const CLOCK_THREAD_CPUTIME_ID: u32 = 16;
    Some(unsafe { clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID) })
}

#[cfg(not(target_os = "macos"))]
fn thread_cpu_ns() -> Option<u64> {
    None
}

struct Board {
    labels: Vec<Label>,
    avoid: Avoid,
    placement: Placement,
}

fn node_id(r: usize, j: usize) -> String {
    format!("v{r:02}x{j:03}")
}

fn board() -> Board {
    let mut nodes = Vec::with_capacity(NODES);
    let mut edges = Vec::new();
    for r in 0..RANKS {
        for j in 0..PER_RANK {
            nodes.push(json!({"id": node_id(r, j), "kind": "step", "w": 40 + 8 * ((r + j) % 5), "h": 30}));
            if r > 0 {
                edges.push(json!({"id": format!("e{r:02}x{j:03}"), "a": node_id(r - 1, j), "b": node_id(r, j), "kind": "flow"}));
                if j % 2 == 1 {
                    edges.push(json!({"id": format!("f{r:02}x{j:03}"), "a": node_id(r - 1, j - 1), "b": node_id(r, j), "kind": "flow"}));
                }
            }
        }
    }
    let graph = read_graph(&json!({"nodes": nodes, "edges": edges})).expect("the 10,000-node graph reads");
    let layout = read_layout(&json!({"algo": "layered", "direction": "down", "seed": 4432})).expect("a layered layout");
    let memory = layered(&graph, &layout).expect("the 10,000-node graph lays out");
    let mut labels = Vec::with_capacity(NODES);
    let mut boxes = Vec::with_capacity(NODES);
    let (mut x0, mut y0, mut x1, mut y1) = (f64::INFINITY, f64::INFINITY, f64::NEG_INFINITY, f64::NEG_INFINITY);
    for node in &graph.nodes {
        let p = memory[&node.id];
        let target = [p.x, p.y, node.w, node.h];
        (x0, y0, x1, y1) = (x0.min(p.x), y0.min(p.y), x1.max(p.x + node.w), y1.max(p.y + node.h));
        boxes.push(target);
        let k = labels.len();
        labels.push(Label {
            id: format!("label-{}", node.id),
            target,
            w: 36.0,
            h: 10.0,
            priority: ((k * 7) % 5) as i16 - 2,
            needs_you: false,
            anchors: NODE_ANCHORS.to_vec(),
            offset: 4.0,
            padding: 2.0,
            fold: Fold::Dot,
            zoom: [0.0, f64::INFINITY],
            along: None,
        });
    }
    Board {
        labels,
        avoid: Avoid { boxes, status: Vec::new() },
        placement: Placement {
            cell: 2.0,
            base: BASE_ZOOM,
            frame: [x0 - 40.0, y0 - 40.0, x1 - x0 + 80.0, y1 - y0 + 80.0],
            plant: Default::default(),
        },
    }
}

impl Board {
    fn cache(&self) -> BucketCache {
        BucketCache::new(self.labels.clone(), self.avoid.clone(), self.placement)
    }

    fn cold(&self, bucket: i32) -> BTreeMap<String, Spot> {
        labels::place(&self.labels, &self.avoid, &self.placement, bucket)
    }

    fn window(&self, frame: usize, zoom: f64) -> [f64; 4] {
        let [fx, fy, _, _] = self.placement.frame;
        [
            fx + PAN_START[0] + PAN_STEP[0] * frame as f64,
            fy + PAN_START[1] + PAN_STEP[1] * frame as f64,
            VIEW_PX[0] / zoom,
            VIEW_PX[1] / zoom,
        ]
    }

    fn cold_view(&self, cold: &BTreeMap<String, Spot>, window: [f64; 4]) -> Vec<(usize, Spot)> {
        self.labels
            .iter()
            .enumerate()
            .filter(|(_, l)| in_view(l.target, window))
            .map(|(i, l)| (i, cold[&l.id].clone()))
            .collect()
    }
}

fn in_view(target: [f64; 4], window: [f64; 4]) -> bool {
    target[0] < window[0] + window[2]
        && window[0] < target[0] + target[2]
        && target[1] < window[1] + window[3]
        && window[1] < target[1] + target[3]
}

fn same_spot(a: &Spot, b: &Spot) -> bool {
    match (a, b) {
        (Spot::At { anchor: p, x: px, y: py }, Spot::At { anchor: q, x: qx, y: qy }) => {
            p == q && px.to_bits() == qx.to_bits() && py.to_bits() == qy.to_bits()
        }
        (Spot::Folded(f, _), Spot::Folded(g, _)) => f == g,
        _ => false,
    }
}

fn parity_problem(labels: &[Label], got: &[(usize, Spot)], want: &[(usize, Spot)]) -> Option<String> {
    let got_ids: Vec<usize> = got.iter().map(|(i, _)| *i).collect();
    let want_ids: Vec<usize> = want.iter().map(|(i, _)| *i).collect();
    if got_ids != want_ids {
        let stray = got_ids.iter().chain(&want_ids).find(|i| got_ids.contains(i) != want_ids.contains(i));
        return Some(format!(
            "the view shows {} labels where the cold evaluation shows {}; first differing: {}",
            got.len(),
            want.len(),
            stray.map_or("their order".to_string(), |&i| labels[i].id.clone())
        ));
    }
    got.iter()
        .zip(want)
        .find(|((_, g), (_, w))| !same_spot(g, w))
        .map(|((i, g), (_, w))| format!("{} is at {g:?} where the cold evaluation puts it at {w:?}", labels[*i].id))
}

fn chain_problem(chains_per_frame: &[u64]) -> Option<String> {
    chains_per_frame
        .iter()
        .enumerate()
        .find(|(_, &n)| n > 0)
        .map(|(frame, n)| format!("pan frame {frame} at a fixed zoom ran {n} occupancy chains"))
}

fn placed_count(view: &[(usize, Spot)]) -> usize {
    view.iter().filter(|(_, s)| matches!(s, Spot::At { .. })).count()
}

fn load() -> Option<f64> {
    let text = std::fs::read_to_string("/proc/loadavg").ok().or_else(|| {
        let out = Command::new("sysctl").args(["-n", "vm.loadavg"]).output().ok()?;
        String::from_utf8(out.stdout).ok()
    })?;
    text.split_whitespace().find_map(|w| w.parse::<f64>().ok())
}

#[test]
fn ac3_eb3127e1_panning_the_10000_node_graph_at_a_fixed_zoom_runs_0_occupancy_chains_and_every_frame_equals_a_cold_evaluation_at_that_view() {
    let _one = one_at_a_time();
    let board = board();
    assert_eq!(labels::bucket(PAN_ZOOM, BASE_ZOOM), PAN_BUCKET, "{ID}: zoom {PAN_ZOOM} lies in bucket {PAN_BUCKET}");
    let mut cache = board.cache();
    for (zoom, bucket) in APPROACH {
        let window = board.window(0, zoom);
        let shown = cache.view(zoom, window);
        if let Some(problem) = parity_problem(&board.labels, &shown, &board.cold_view(&board.cold(bucket), window)) {
            panic!("{ID}: on the way in, at zoom {zoom}: {problem}");
        }
    }
    let cold = board.cold(PAN_BUCKET);
    let mut chains = Vec::with_capacity(PAN_FRAMES);
    let mut last = Vec::new();
    for frame in 0..=PAN_FRAMES {
        let window = board.window(frame, PAN_ZOOM);
        let before = cache.chains();
        let shown = cache.view(PAN_ZOOM, window);
        if frame > 0 {
            chains.push(cache.chains() - before);
        }
        if let Some(problem) = parity_problem(&board.labels, &shown, &board.cold_view(&cold, window)) {
            panic!("{ID}: pan frame {frame}: {problem}");
        }
        assert!(placed_count(&shown) > 0, "{ID}: pan frame {frame} shows some placed label");
        last = shown;
    }
    if let Some(problem) = chain_problem(&chains) {
        panic!("{ID}: {problem}");
    }
    let mut jumped = board.cache();
    let fresh = jumped.view(PAN_ZOOM, board.window(PAN_FRAMES, PAN_ZOOM));
    assert!(jumped.chains() > 0, "{ID}: a cold jump to zoom {PAN_ZOOM} counts the occupancy chains it ran");
    if let Some(problem) = parity_problem(&board.labels, &last, &fresh) {
        panic!("{ID}: the panned view against a cold jump to it: {problem}");
    }
    eprintln!(
        "{ID}: {PAN_FRAMES} pan frames ran 0 chains; the last showed {} labels, {} placed; a cold jump ran {}",
        last.len(),
        placed_count(&last),
        jumped.chains()
    );
}

#[test]
fn ac3_eb3127e1_a_pan_frame_of_the_10000_node_graph_at_a_fixed_zoom_takes_under_0_5_ms_cpu() {
    let _one = one_at_a_time();
    let board = board();
    let mut cache = board.cache();
    cache.view(PAN_ZOOM, board.window(0, PAN_ZOOM));
    let Some(_) = thread_cpu_ns() else {
        panic!("INCONCLUSIVE: {ID}: this platform gives no thread CPU clock to read; this is not a pass");
    };
    let mut cpu = Vec::with_capacity(PAN_FRAMES);
    let mut wall = Vec::with_capacity(PAN_FRAMES);
    for frame in 1..=PAN_FRAMES {
        let window = board.window(frame, PAN_ZOOM);
        let started = Instant::now();
        let cpu_start = thread_cpu_ns().unwrap_or(0);
        let shown = cache.view(PAN_ZOOM, window);
        let cpu_end = thread_cpu_ns().unwrap_or(0);
        wall.push(started.elapsed().as_nanos() as u64);
        cpu.push(cpu_end - cpu_start);
        assert!(!shown.is_empty(), "{ID}: pan frame {frame} shows labels");
    }
    let worst = cpu.iter().copied().max().unwrap_or(0);
    let worst_wall = wall.iter().copied().max().unwrap_or(0);
    let cores = std::thread::available_parallelism().map_or(1, |n| n.get());
    let load = load().unwrap_or(f64::INFINITY);
    let reading = format!(
        "the slowest of {PAN_FRAMES} pan frames at zoom {PAN_ZOOM} took {worst} ns of thread CPU ({worst_wall} ns wall at most); one-minute load {load:.2} on {cores} cores"
    );
    eprintln!("{ID}: {reading}");
    if worst < CPU_LIMIT_NS {
        return;
    }
    let why = format!("{reading}; every frame must stay under {CPU_LIMIT_NS} ns");
    if load >= cores as f64 / 2.0 {
        panic!("INCONCLUSIVE: {ID}: {why}; this is not a pass");
    }
    panic!("{ID}: {why}");
}

#[test]
fn ac3_eb3127e1_planted_pan_that_chains_its_buckets_again_each_frame_fails_the_zero_chains_check() {
    let _one = one_at_a_time();
    let board = board();
    let chains: Vec<u64> = (1..=RECHAINED_FRAMES)
        .map(|frame| {
            let mut afresh = board.cache();
            afresh.view(PAN_ZOOM, board.window(frame, PAN_ZOOM));
            afresh.chains()
        })
        .collect();
    let problem = chain_problem(&chains);
    eprintln!("{ID}: the planted re-chaining pan: {problem:?}");
    assert!(problem.is_some(), "{ID}: a pan that places its bucket afresh each frame passed the zero-chains check: {chains:?}");
}

#[test]
fn ac3_eb3127e1_planted_cached_placement_kept_from_the_zoom_before_fails_the_cold_parity_check() {
    let board = board();
    let window = board.window(0, PAN_ZOOM);
    let stale = board.cold_view(&board.cold(APPROACH[0].1), window);
    let cold = board.cold_view(&board.cold(PAN_BUCKET), window);
    let problem = parity_problem(&board.labels, &stale, &cold);
    eprintln!("{ID}: the planted stale placement: {problem:?}");
    assert!(
        problem.as_deref().is_some_and(|p| p.starts_with("label-")),
        "{ID}: bucket {}'s placement served at zoom {PAN_ZOOM} passed the parity check against a cold evaluation",
        APPROACH[0].1
    );
}
