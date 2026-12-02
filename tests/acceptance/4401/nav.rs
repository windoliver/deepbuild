use std::process::Command;
use std::time::Instant;

use super::*;
use crate::doc;

const AC1: &str = "AC1 #4401.80ba6c28";
const AC2: &str = "AC2 #4401.c61ca847";
const AC3: &str = "AC3 #4401.efa01fe1";
const AC4: &str = "AC4 #4401.f47ac5a7";

const COLLINEAR: [V3; 3] = [[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [2.0, 0.0, 0.0]];
const FAR_ALONG: V3 = [1000.0, 0.0, 0.0];

const L_SHAPE: [V3; 6] = [
    [0.0, 0.0, 0.0],
    [2.0, 0.0, 0.0],
    [2.0, 0.0, 1.0],
    [1.0, 0.0, 1.0],
    [1.0, 0.0, 2.0],
    [0.0, 0.0, 2.0],
];
const INSIDE_THE_ARM: V3 = [0.5, 0.0, 1.5];
const IN_THE_NOTCH: V3 = [1.5, 0.0, 1.25];

const COLUMNS: usize = 100;
const ROWS: usize = 50;
const WALK: usize = 0;
const JUMP: usize = 1;
const DROP: usize = 2;
const STARTS: [(usize, usize); 2] = [(3, 2), (60, 20)];
const GOALS: [(usize, usize); 2] = [(97, 45), (10, 10)];
const NEED: ((usize, usize), (usize, usize)) = ((3, 2), (97, 45));
const UNDER_MS: f64 = 10.0;
const FASTER: f64 = 20.0;

fn one_node_graph(polygon: &[V3]) -> Graph {
    let mesh = Mesh {
        radius: 0.5,
        climb: 1.0,
        nodes: vec![(0.0, polygon.iter().map(|v| v.map(|c| c as f32)).collect())],
        links: Vec::new(),
    };
    graph(&navg_bytes(&mesh)).expect("the one-node NAVG buffer reads")
}

#[test]
fn ac1_a_collinear_node_reads_998_squared_across_at_1000_m() {
    let gap = gap_across(&COLLINEAR, FAR_ALONG);
    let expected = 998.0_f64 * 998.0;
    assert!(
        (gap - expected).abs() <= expected * 1e-9,
        "{AC1}: gap_across on the node [(0,0,0), (1,0,0), (2,0,0)] at (1000, 0, 0) reads {gap}, not 998² = {expected}"
    );
}

#[test]
fn ac1_a_point_1000_m_along_a_collinear_node_lies_under_no_node() {
    let under = node_under(&one_node_graph(&COLLINEAR), FAR_ALONG);
    assert_eq!(
        under, None,
        "{AC1}: node_under places (1000, 0, 0) on the collinear node [(0,0,0), (1,0,0), (2,0,0)], 998 m away"
    );
}

#[test]
fn ac2_a_point_inside_the_arm_of_an_l_shaped_node_reads_0_across() {
    let gap = gap_across(&L_SHAPE, INSIDE_THE_ARM);
    assert!(
        gap == 0.0,
        "{AC2}: gap_across at (0.5, 0, 1.5), inside the L [(0,0), (2,0), (2,1), (1,1), (1,2), (0,2)] in XZ, reads {gap}, not 0"
    );
}

#[test]
fn ac2_a_point_in_the_notch_of_an_l_shaped_node_reads_its_squared_distance_to_the_nearest_edge() {
    let gap = gap_across(&L_SHAPE, IN_THE_NOTCH);
    assert!(
        (gap - 0.0625).abs() <= 1e-12,
        "{AC2}: gap_across at (1.5, 0, 1.25), in the L's notch 0.25 m from its edge (2,1)-(1,1), reads {gap}, not 0.25² = 0.0625"
    );
}

#[derive(Clone)]
struct Mesh {
    radius: f32,
    climb: f32,
    nodes: Vec<(f32, Vec<[f32; 3]>)>,
    links: Vec<(usize, usize, usize)>,
}

fn two_square_mesh() -> Mesh {
    let square = |x: f32| {
        vec![
            [x, 0.0, 0.0],
            [x + 1.0, 0.0, 0.0],
            [x + 1.0, 0.0, 1.0],
            [x, 0.0, 1.0],
        ]
    };
    Mesh {
        radius: 0.3,
        climb: 0.4,
        nodes: vec![(0.0, square(0.0)), (0.0, square(1.0))],
        links: vec![(0, 1, WALK), (1, 0, WALK)],
    }
}

fn navg_bytes(mesh: &Mesh) -> Vec<u8> {
    let mut b = b"NAVG".to_vec();
    for word in [2_u32, 1] {
        b.extend(word.to_le_bytes());
    }
    for value in [mesh.radius, 1.8, mesh.climb, 45.0, 0.1] {
        b.extend(value.to_le_bytes());
    }
    b.extend([0_u8; 32]);
    for word in [mesh.nodes.len() as u32, mesh.links.len() as u32, 0] {
        b.extend(word.to_le_bytes());
    }
    for (floor, polygon) in &mesh.nodes {
        b.extend(floor.to_le_bytes());
        b.extend((polygon.len() as u32).to_le_bytes());
        for c in polygon.iter().flatten() {
            b.extend(c.to_le_bytes());
        }
        b.extend(0_u32.to_le_bytes());
    }
    for &(a, to, kind) in &mesh.links {
        b.extend((a as u32).to_le_bytes());
        b.extend((to as u32).to_le_bytes());
        b.extend(1.0_f32.to_le_bytes());
        b.extend(0.0_f32.to_le_bytes());
        b.extend([kind as u8, 0, 0, 0, 0, 0, 0, 0]);
    }
    b
}

fn each_field_set_to(value: f32) -> Vec<(String, Mesh)> {
    let clean = two_square_mesh();
    let mut out = Vec::new();
    let mut with = |name: String, set: &dyn Fn(&mut Mesh)| {
        let mut mesh = clean.clone();
        set(&mut mesh);
        out.push((name, mesh));
    };
    with("radius".into(), &|m| m.radius = value);
    with("climb".into(), &|m| m.climb = value);
    for n in 0..clean.nodes.len() {
        with(format!("nodes[{n}].floor"), &|m| m.nodes[n].0 = value);
        for v in 0..clean.nodes[n].1.len() {
            for c in 0..3 {
                with(format!("nodes[{n}].polygon[{v}][{c}]"), &|m| {
                    m.nodes[n].1[v][c] = value
                });
            }
        }
    }
    out
}

fn accepted_by_graph(meshes: Vec<(String, Mesh)>) -> Vec<String> {
    meshes
        .into_iter()
        .filter(|(_, mesh)| graph(&navg_bytes(mesh)).is_ok())
        .map(|(name, _)| name)
        .collect()
}

#[test]
fn ac3_graph_refuses_a_nan_or_infinite_radius_climb_floor_or_vertex() {
    if let Err(what) = graph(&navg_bytes(&two_square_mesh())) {
        panic!("{AC3}: nav::graph() refuses the clean two-square NAVG buffer: {what}");
    }
    let taken: Vec<String> = [f32::NAN, f32::INFINITY, f32::NEG_INFINITY]
        .into_iter()
        .flat_map(|value| {
            accepted_by_graph(each_field_set_to(value))
                .into_iter()
                .map(move |field| format!("{field} = {value}"))
        })
        .collect();
    assert!(
        taken.is_empty(),
        "{AC3}: nav::graph() accepts {} NAVG buffers it must refuse: {}",
        taken.len(),
        taken.join(", ")
    );
}

#[test]
fn ac3_graph_refuses_a_negative_radius_or_climb() {
    let mut negative = two_square_mesh();
    negative.radius = -0.3;
    let mut sinking = two_square_mesh();
    sinking.climb = -0.4;
    let taken = accepted_by_graph(vec![
        ("radius = -0.3".into(), negative),
        ("climb = -0.4".into(), sinking),
    ]);
    assert!(
        taken.is_empty(),
        "{AC3}: nav::graph() accepts a NAVG buffer with {}",
        taken.join(" and with ")
    );
}

#[test]
fn ac3_read_in_with_a_zero_quaternion_stays_finite() {
    let pose = Pose {
        pos: [1.0, 2.0, 3.0],
        rot: Rot::Quat([0.0; 4]),
    };
    let local = read_in(&pose, [4.0, 6.0, 8.0]);
    assert!(
        local.iter().all(|x| x.is_finite()) && local == [3.0, 4.0, 5.0],
        "{AC3}: read_in at a pose [1, 2, 3] turned by the zero quaternion [0, 0, 0, 0] reads (4, 6, 8) as {local:?}, not the identity's [3, 4, 5]"
    );
}

fn cell(x: usize, z: usize) -> usize {
    z * COLUMNS + x
}

fn centre((x, z): (usize, usize)) -> V3 {
    [x as f64 + 0.5, 0.0, z as f64 + 0.5]
}

fn walled((x, z): (usize, usize)) -> bool {
    x >= 90 && z < 30
}

fn ring_grid() -> Graph {
    let mut nodes = Vec::new();
    let mut links = Vec::new();
    for z in 0..ROWS {
        for x in 0..COLUMNS {
            let (x0, x1, z0, z1) = (x as f32, x as f32 + 1.0, z as f32, z as f32 + 1.0);
            nodes.push((0.0, vec![[x0, 0.0, z0], [x1, 0.0, z0], [x1, 0.0, z1], [x0, 0.0, z1]]));
            let a = cell(x, z);
            links.push((a, cell((x + 1) % COLUMNS, z), WALK));
            links.push((a, cell((x + COLUMNS - 1) % COLUMNS, z), WALK));
            links.push(if z + 1 < ROWS {
                (a, cell(x, z + 1), DROP)
            } else {
                (a, cell(x, 0), JUMP)
            });
        }
    }
    links.sort();
    let mesh = Mesh {
        radius: 0.3,
        climb: 0.4,
        nodes,
        links,
    };
    graph(&navg_bytes(&mesh)).unwrap_or_else(|what| panic!("{AC4}: nav::graph() refuses the grid: {what}"))
}

fn walled_world() -> World {
    doc::read(&json!({
        "kind": "physics.world@1",
        "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 0, "particles": 0},
        "shapes": {"wall": {"kind": "box", "half": [5.0, 1.0, 15.0]}},
        "bodies": {"wall": {"kind": "static", "shapes": [{"shape": "wall"}], "pose": {"pos": [95.0, 0.0, 15.0]}}}
    }))
    .expect("the walled world reads")
}

fn grid_call() -> Value {
    json!({
        "starts": STARTS.map(centre),
        "goals": GOALS.map(centre),
        "kinds": ["walk", "drop"],
        "needs": [{"start": centre(NEED.0), "goal": centre(NEED.1), "through": ["wall"]}]
    })
}

struct FullScan {
    reached: Vec<bool>,
    from: Vec<Option<(usize, usize)>>,
}

fn full_g_links_scan(g: &Graph, start: usize, followed: &[bool; 4], closed: &[bool]) -> FullScan {
    let mut s = FullScan {
        reached: vec![false; g.nodes.len()],
        from: vec![None; g.nodes.len()],
    };
    s.reached[start] = true;
    let mut queue = VecDeque::from([start]);
    while let Some(at) = queue.pop_front() {
        for (i, link) in g.links.iter().enumerate() {
            if link.a == at && followed[link.kind] && !closed[link.b] && !s.reached[link.b] {
                s.reached[link.b] = true;
                s.from[link.b] = Some((at, i));
                queue.push_back(link.b);
            }
        }
    }
    s
}

fn route_back(s: &FullScan, goal: usize) -> (Vec<usize>, Vec<usize>) {
    let (mut nodes, mut links, mut at) = (vec![goal], Vec::new(), goal);
    while let Some((before, link)) = s.from[at] {
        nodes.push(before);
        links.push(link);
        at = before;
    }
    nodes.reverse();
    links.reverse();
    (nodes, links)
}

fn nearest_reached(s: &FullScan, goal: V3) -> Option<usize> {
    let away = |i: usize| {
        let p = centre((i % COLUMNS, i / COLUMNS));
        (0..3).map(|k| (p[k] - goal[k]) * (p[k] - goal[k])).sum::<f64>()
    };
    (0..s.reached.len())
        .filter(|i| s.reached[*i])
        .min_by(|a, b| away(*a).total_cmp(&away(*b)))
}

fn full_scan_reach(g: &Graph) -> Value {
    let followed = [true, false, true, false];
    let open = vec![false; g.nodes.len()];
    let (mut pairs, mut failures) = (Vec::new(), Vec::new());
    for start in STARTS {
        for goal in GOALS {
            let s = full_g_links_scan(g, cell(start.0, start.1), &followed, &open);
            let joined = s.reached[cell(goal.0, goal.1)];
            let near = nearest_reached(&s, centre(goal));
            let (start, goal) = (centre(start), centre(goal));
            pairs.push(json!({"start": start, "goal": goal, "reachable": joined, "nearest": near}));
            if !joined {
                failures.push(json!({"start": start, "goal": goal, "nearest": near}));
            }
        }
    }
    let closed: Vec<bool> = (0..g.nodes.len())
        .map(|i| walled((i % COLUMNS, i / COLUMNS)))
        .collect();
    let ((sx, sz), (gx, gz)) = NEED;
    let s = full_g_links_scan(g, cell(sx, sz), &followed, &closed);
    if s.reached[cell(gx, gz)] {
        let (nodes, links) = route_back(&s, cell(gx, gz));
        failures.push(json!({"code": "nav.skipped", "start": centre(NEED.0), "goal": centre(NEED.1), "through": ["wall"], "route": {"nodes": nodes, "links": links}}));
    }
    let verdict = if failures.is_empty() { "PASS" } else { "FAIL" };
    json!({"ok": true, "kind": "nav.reach", "verdict": verdict, "failures": failures, "inconclusive": [], "result": {"pairs": pairs}})
}

fn without_what(mut reply: Value) -> Value {
    for failure in reply["failures"].as_array_mut().into_iter().flatten() {
        if let Some(fields) = failure.as_object_mut() {
            fields.remove("what");
        }
    }
    reply
}

fn reach_on_the_grid(world: &World, g: &Graph, call: &Value) -> Value {
    reach(world, g, call).unwrap_or_else(|what| panic!("{AC4}: nav::reach() refuses the grid call: {what}"))
}

fn one_minute_load() -> Option<f64> {
    let text = std::fs::read_to_string("/proc/loadavg").ok().or_else(|| {
        let out = Command::new("sysctl").args(["-n", "vm.loadavg"]).output().ok()?;
        String::from_utf8(out.stdout).ok()
    })?;
    text.split_whitespace().find_map(|word| word.parse().ok())
}

fn median_ms(runs: usize, program: &dyn Fn() -> Value) -> f64 {
    let mut times: Vec<f64> = (0..runs)
        .map(|_| {
            let at = Instant::now();
            std::hint::black_box(program());
            at.elapsed().as_secs_f64() * 1000.0
        })
        .collect();
    times.sort_by(f64::total_cmp);
    times[runs / 2]
}

enum Reading {
    Pass,
    Fail(String),
    Inconclusive(String),
}

fn judged_against_the_full_scan(g: &Graph, program: &dyn Fn() -> Value) -> Reading {
    let expected = full_scan_reach(g);
    let got = without_what(program());
    if got != expected {
        return Reading::Fail(format!(
            "its reply isn't the full scan's: {got} against {expected}"
        ));
    }
    if cfg!(debug_assertions) {
        return Reading::Inconclusive(
            "a debug build; the criterion's 10 ms is read in release: cargo test --release".into(),
        );
    }
    let before = one_minute_load();
    let program_ms = median_ms(5, program);
    let full_scan_ms = median_ms(3, &|| full_scan_reach(g));
    let after = one_minute_load();
    let cores = std::thread::available_parallelism().map_or(1, |n| n.get());
    let load = match (before, after) {
        (Some(a), Some(b)) => a.max(b),
        _ => f64::INFINITY,
    };
    let ratio = full_scan_ms / program_ms;
    let readings = format!(
        "median of 5 runs {program_ms:.3} ms, the full g.links scan's median of 3 runs {full_scan_ms:.3} ms, {ratio:.1}× faster, one-minute load {load:.2} on {cores} cores"
    );
    if load >= cores as f64 {
        return Reading::Inconclusive(format!("read at or above the cores: {readings}"));
    }
    if program_ms >= UNDER_MS || ratio < FASTER {
        return Reading::Fail(format!(
            "not under {UNDER_MS} ms and at least {FASTER}× faster: {readings}"
        ));
    }
    Reading::Pass
}

#[test]
fn ac4_reach_on_a_5000_node_15000_link_grid_gives_the_full_scans_pairs_and_route() {
    let g = ring_grid();
    assert_eq!(
        (g.nodes.len(), g.links.len()),
        (5_000, 15_000),
        "{AC4}: the grid's nodes and links"
    );
    let expected = full_scan_reach(&g);
    assert_eq!(
        expected["failures"].as_array().map(Vec::len),
        Some(2),
        "{AC4}: the full scan gives the grid one unjoined pair and one nav.skipped route: {expected}"
    );
    let got = without_what(reach_on_the_grid(&walled_world(), &g, &grid_call()));
    assert_eq!(
        got, expected,
        "{AC4}: nav::reach() on the 5,000-node, 15,000-link grid gives other pairs or another route than the full g.links scan"
    );
}

#[test]
fn ac4_reach_on_the_grid_runs_under_10_ms_in_release_and_20_times_faster_than_the_full_scan() {
    let (g, world, call) = (ring_grid(), walled_world(), grid_call());
    match judged_against_the_full_scan(&g, &|| reach_on_the_grid(&world, &g, &call)) {
        Reading::Pass => {}
        Reading::Fail(why) => panic!("{AC4}: nav::reach(): {why}"),
        Reading::Inconclusive(why) => {
            panic!("INCONCLUSIVE: {AC4}: nav::reach(): {why}; this is not a pass")
        }
    }
}

#[test]
fn ac4_the_planted_full_g_links_scan_fails_the_same_judge() {
    let g = ring_grid();
    match judged_against_the_full_scan(&g, &|| full_scan_reach(&g)) {
        Reading::Fail(_) => {}
        Reading::Pass => panic!("{AC4}: the planted full g.links scan passes the judge it must fail"),
        Reading::Inconclusive(why) => panic!(
            "INCONCLUSIVE: {AC4}: the planted full g.links scan: {why}; this is not a pass"
        ),
    }
}
