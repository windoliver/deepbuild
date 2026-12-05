use std::collections::{BTreeMap, HashMap};
use std::path::PathBuf;
use std::process::Command;
use std::time::Instant;

use deep_canvas::canon::sha256_hex;
use deep_canvas_physics::backend::{Backend, Hit, Query, Targets};
use deep_canvas_physics::doc;
use deep_physics_rapier::Rapier;
use rapier3d::math::Vector;
use rapier3d::prelude::{ColliderBuilder, ColliderHandle, PhysicsWorld, QueryFilter, Ray};
use serde_json::{json, Map, Value};

const AC1: &str = "AC1 #4363.c6a756d6";
const AC2: &str = "AC2 #4363.258565c2";

const KINDS: [&str; 11] = [
    "sphere",
    "box",
    "capsule",
    "cylinder",
    "plane",
    "convex",
    "rounded_convex",
    "mesh",
    "heightfield",
    "compound",
    "tilted_box",
];
const SPACING: f64 = 20.0;
const STEPS_AFTER: usize = 90;
const ALL_GROUPS: u32 = u32::MAX;

const TERRAIN_CELLS: usize = 64;
const RAYS: usize = 2_000;
const BOXES: usize = 50;
const ROUNDS: usize = 9;
const FASTER: f64 = 2.0;

type RayCall = ([f64; 3], [f64; 3]);

fn grid(n: usize) -> Vec<[f64; 3]> {
    let height = |i: usize, j: usize| ((i * 7 + j * 13) % 5) as f64 * 0.2;
    (0..=n)
        .flat_map(|j| (0..=n).map(move |i| [i as f64, height(i, j), j as f64]))
        .collect()
}

fn grid_triangles(n: usize) -> Vec<[u32; 3]> {
    let at = |i: usize, j: usize| (j * (n + 1) + i) as u32;
    (0..n)
        .flat_map(|j| (0..n).map(move |i| (i, j)))
        .flat_map(|(i, j)| {
            [
                [at(i, j), at(i + 1, j), at(i, j + 1)],
                [at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)],
            ]
        })
        .collect()
}

fn centred(vertices: Vec<[f64; 3]>, n: usize) -> Vec<[f64; 3]> {
    let half = n as f64 / 2.0;
    vertices
        .into_iter()
        .map(|[x, y, z]| [x - half, y, z - half])
        .collect()
}

fn world_of(shapes: Value, bodies: Value) -> Value {
    json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": 120.0, "substeps": 4,
           "gravity": [0, -9.81, 0], "mode": "dynamic",
           "capacity": {"bodies": 128, "shapes": 128, "joints": 0, "contacts": 512, "particles": 0},
           "contact_materials": {"m": {"friction": 0.5, "restitution": 0, "density": 1000}},
           "shapes": shapes, "bodies": bodies})
}

fn body(kind: &str, shape: &str, pos: [f64; 3], rot: [f64; 3]) -> Value {
    let mut b = json!({"kind": kind, "shapes": [{"shape": shape, "contact_material": "m"}],
                       "pose": {"pos": pos, "rot": rot}});
    if kind == "dynamic" {
        b["mass"] = json!(1.0);
    }
    b
}

fn every_kind_world() -> Value {
    let cube = [
        [-0.5, -0.4, -0.6],
        [0.6, -0.5, -0.4],
        [0.5, 0.5, -0.5],
        [-0.4, 0.6, -0.5],
        [-0.6, -0.5, 0.5],
        [0.5, -0.4, 0.6],
        [0.4, 0.5, 0.5],
        [-0.5, 0.4, 0.4],
    ];
    let shapes = json!({
        "sphere": {"kind": "sphere", "radius": 0.6},
        "box": {"kind": "box", "half": [0.5, 0.4, 0.7]},
        "capsule": {"kind": "capsule", "half_height": 0.5, "radius": 0.4},
        "cylinder": {"kind": "cylinder", "half_height": 0.5, "radius": 0.45},
        "plane": {"kind": "plane", "normal": [0, 1, 0]},
        "convex": {"kind": "convex", "points": cube},
        "rounded_convex": {"kind": "convex", "points": cube, "radius": 0.1},
        "mesh": {"kind": "mesh", "vertices": centred(grid(8), 8), "triangles": grid_triangles(8)},
        "heightfield": {"kind": "heightfield", "cols": 9, "rows": 9, "scale": [8, 1, 8],
                        "heights": (0..81).map(|k| ((k * 7 + k / 9 * 3) % 5) as f64 * 0.25).collect::<Vec<_>>()},
        "compound_sphere": {"kind": "sphere", "radius": 0.4},
        "compound_box": {"kind": "box", "half": [0.3, 0.5, 0.3]},
        "compound": {"kind": "compound", "children": [
            {"shape": "compound_sphere", "pose": {"pos": [-0.5, 0, 0]}},
            {"shape": "compound_box", "pose": {"pos": [0.5, 0.1, 0], "rot": [0, 30, 0]}}]},
        "tilted_box": {"kind": "box", "half": [1.0, 0.3, 0.8]},
    });
    let dynamic = [
        "sphere",
        "box",
        "capsule",
        "cylinder",
        "convex",
        "rounded_convex",
        "compound",
    ];
    let mut bodies = Map::new();
    for (k, kind) in KINDS.iter().enumerate() {
        let pos = [SPACING * k as f64, 0.0, 0.0];
        let b = match *kind {
            "plane" => body("static", "plane", [pos[0], -8.0, 0.0], [0.0; 3]),
            "tilted_box" => body("static", "tilted_box", pos, [20.0, 30.0, 10.0]),
            "mesh" | "heightfield" => body("static", kind, pos, [0.0; 3]),
            _ if dynamic.contains(kind) => body("dynamic", kind, pos, [10.0, 20.0, 30.0]),
            _ => unreachable!(),
        };
        bodies.insert((*kind).into(), b);
    }
    world_of(shapes, Value::Object(bodies))
}

fn built(world: &Value) -> Rapier {
    let w = doc::read(world).unwrap_or_else(|why| panic!("the world reads: {why:?}"));
    let mut b = Rapier::default();
    b.build(&w)
        .unwrap_or_else(|why| panic!("the world builds: {why:?}"));
    b
}

fn stepped(mut b: Rapier, steps: usize) -> Rapier {
    for _ in 0..steps {
        b.step(&[], &Targets::default()).expect("the step runs");
    }
    b
}

fn rays_at(x: f64) -> Vec<Query> {
    let ray = |from: [f64; 3], dir: [f64; 3], max: f64| Query::Ray { from, dir, max };
    vec![
        ray([x + 0.1, 10.0, 0.05], [0.0, -1.0, 0.0], 100.0),
        ray([x - 0.3, 10.0, 0.2], [0.05, -1.0, 0.02], 100.0),
        ray([x - 6.0, 3.0, -0.2], [1.0, -0.2, 0.05], 100.0),
        ray([x + 2.3, 6.0, 1.7], [0.0, -1.0, 0.0], 100.0),
        ray([x - 3.1, 6.0, -2.9], [0.01, -1.0, 0.03], 100.0),
        ray([x + 0.2, 4.0, -0.1], [0.0, -1.0, 0.0], 4.2),
    ]
}

fn bits(v: f64) -> String {
    format!("{:016x}", v.to_bits())
}

fn written(hits: &[Hit]) -> String {
    hits.iter()
        .map(|h| {
            let floats: Vec<String> = std::iter::once(h.distance)
                .chain(h.point)
                .chain(h.normal)
                .map(bits)
                .collect();
            format!("{}#{} {}", h.shape.body, h.shape.index, floats.join(" "))
        })
        .collect::<Vec<_>>()
        .join(";")
}

fn readings_of(b: &Rapier, stage: &str) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    for (k, kind) in KINDS.iter().enumerate() {
        let hits: Vec<Vec<Hit>> = rays_at(SPACING * k as f64)
            .iter()
            .map(|q| b.hits(q, ALL_GROUPS))
            .collect();
        assert!(
            hits.iter().flatten().any(|h| h.shape.body == *kind),
            "{AC1}: no ray of the {kind} cell meets the {kind} {stage}"
        );
        let text = hits.iter().map(|h| written(h)).collect::<Vec<_>>().join("|");
        out.insert(format!("{stage}/{kind}"), sha256_hex(text.as_bytes()));
    }
    out
}

fn base_readings_file() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../tests/acceptance/4363/base-readings.json")
}

fn recorded() -> BTreeMap<String, String> {
    let text = std::fs::read_to_string(base_readings_file()).expect("base-readings.json reads");
    serde_json::from_str(&text).expect("base-readings.json is an object of strings")
}

fn as_at_base(stage: &str, now: &BTreeMap<String, String>) {
    let base = recorded();
    let differ: Vec<String> = now
        .iter()
        .filter(|(k, v)| base.get(*k) != Some(*v))
        .map(|(k, v)| format!("{k}: base {:?}, now {v}", base.get(k)))
        .collect();
    assert!(
        differ.is_empty(),
        "{AC1}: ray hits {stage} differ from the merge base's, bit for bit, for {} of {} shape kinds: {}",
        differ.len(),
        now.len(),
        differ.join("; ")
    );
}

#[test]
fn ac1_every_shape_kind_hits_at_step_0_bit_for_bit_as_the_merge_base() {
    let b = built(&every_kind_world());
    as_at_base("at step 0", &readings_of(&b, "step0"));
}

#[test]
fn ac1_every_shape_kind_hits_after_90_steps_bit_for_bit_as_the_merge_base() {
    let b = stepped(built(&every_kind_world()), STEPS_AFTER);
    as_at_base("after 90 steps", &readings_of(&b, "step90"));
}

fn terrain_world() -> Value {
    let mut bodies = Map::new();
    bodies.insert(
        "terrain".into(),
        body("static", "terrain", [0.0; 3], [0.0; 3]),
    );
    for (n, at) in crate_positions().into_iter().enumerate() {
        bodies.insert(format!("crate{n}"), body("static", "crate", at, [0.0; 3]));
    }
    world_of(
        json!({"terrain": {"kind": "mesh", "vertices": grid(TERRAIN_CELLS), "triangles": grid_triangles(TERRAIN_CELLS)},
               "crate": {"kind": "box", "half": [0.4, 0.4, 0.4]}}),
        Value::Object(bodies),
    )
}

fn unit_randoms(seed: u64) -> impl FnMut() -> f64 {
    let mut seed = seed;
    move || {
        seed = seed
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        (seed >> 33) as f64 / (1_u64 << 31) as f64
    }
}

fn crate_positions() -> Vec<[f64; 3]> {
    let mut next = unit_randoms(7);
    (0..BOXES)
        .map(|_| [1.0 + next() * 62.0, 1.5, 1.0 + next() * 62.0])
        .collect()
}

fn terrain_rays() -> Vec<RayCall> {
    let mut next = unit_randoms(11);
    (0..RAYS)
        .map(|_| {
            let from = [1.0 + next() * 62.0, 20.0, 1.0 + next() * 62.0];
            (from, [(next() - 0.5) * 0.04, -1.0, (next() - 0.5) * 0.04])
        })
        .collect()
}

fn v(p: [f64; 3]) -> Vector {
    Vector::new(p[0] as f32, p[1] as f32, p[2] as f32)
}

struct TripleCast {
    world: PhysicsWorld,
    bodies: HashMap<ColliderHandle, usize>,
}

fn triple_cast_world() -> TripleCast {
    let mut world = PhysicsWorld::default();
    let mut bodies = HashMap::new();
    let terrain = ColliderBuilder::trimesh(
        grid(TERRAIN_CELLS).into_iter().map(v).collect(),
        grid_triangles(TERRAIN_CELLS),
    )
    .expect("the terrain mesh builds");
    bodies.insert(world.insert_collider(terrain, None), 0);
    for (n, at) in crate_positions().into_iter().enumerate() {
        let c = ColliderBuilder::cuboid(0.4, 0.4, 0.4).translation(v(at));
        bodies.insert(world.insert_collider(c, None), n + 1);
    }
    world.step();
    TripleCast { world, bodies }
}

impl TripleCast {
    fn hits(&self, from: [f64; 3], dir: [f64; 3]) -> Vec<(usize, f32, Vector, Vector)> {
        let ray = Ray::new(v(from), v(dir).normalize());
        let max = 100.0_f32;
        let found: Vec<_> = self
            .world
            .intersect_ray(ray, max, true, QueryFilter::default())
            .map(|(h, c, _)| (h, c))
            .collect();
        let mut hits: Vec<_> = found
            .into_iter()
            .filter_map(|(h, c)| {
                let toi = c.shape().cast_ray(c.position(), &ray, max, true)?;
                let normal = c
                    .shape()
                    .cast_ray_and_get_normal(c.position(), &ray, max, true)
                    .map_or(Vector::ZERO, |i| i.normal);
                Some((self.bodies[&h], toi, ray.point_at(toi), normal))
            })
            .collect();
        hits.sort_by(|a, b| a.1.total_cmp(&b.1).then(a.0.cmp(&b.0)));
        hits
    }
}

fn one_minute_load() -> Option<f64> {
    let text = std::fs::read_to_string("/proc/loadavg").ok().or_else(|| {
        let out = Command::new("sysctl")
            .args(["-n", "vm.loadavg"])
            .output()
            .ok()?;
        String::from_utf8(out.stdout).ok()
    })?;
    text.split_whitespace().find_map(|word| word.parse().ok())
}

fn median(mut times: Vec<f64>) -> f64 {
    times.sort_by(f64::total_cmp);
    times[times.len() / 2]
}

fn seconds(work: &dyn Fn()) -> f64 {
    let at = Instant::now();
    work();
    at.elapsed().as_secs_f64()
}

enum Reading {
    Pass,
    Fail(String),
    Inconclusive(String),
}

fn judged_against_the_triple_cast(
    wrapper: &TripleCast,
    rays: &[RayCall],
    program: &dyn Fn(&RayCall) -> usize,
) -> Reading {
    if cfg!(debug_assertions) {
        return Reading::Inconclusive(
            "a debug build; the criterion's ratio is read in release: cargo test --release".into(),
        );
    }
    let run_program = || {
        std::hint::black_box(rays.iter().map(program).sum::<usize>());
    };
    let run_wrapper = || {
        std::hint::black_box(
            rays.iter()
                .map(|(from, dir)| wrapper.hits(*from, *dir).len())
                .sum::<usize>(),
        );
    };
    let before = one_minute_load();
    let (mut program_s, mut wrapper_s) = (Vec::new(), Vec::new());
    for round in 0..ROUNDS {
        if round % 2 == 0 {
            program_s.push(seconds(&run_program));
            wrapper_s.push(seconds(&run_wrapper));
        } else {
            wrapper_s.push(seconds(&run_wrapper));
            program_s.push(seconds(&run_program));
        }
    }
    let after = one_minute_load();
    let cores = std::thread::available_parallelism().map_or(1, |n| n.get());
    let load = match (before, after) {
        (Some(a), Some(b)) => a.max(b),
        _ => f64::INFINITY,
    };
    let (program_ms, wrapper_ms) = (median(program_s) * 1000.0, median(wrapper_s) * 1000.0);
    let ratio = wrapper_ms / program_ms;
    let readings = format!(
        "median of {ROUNDS} alternated runs of {RAYS} rays: {program_ms:.3} ms, the planted triple-cast wrapper's {wrapper_ms:.3} ms, {ratio:.2}x faster, one-minute load {load:.2} on {cores} cores"
    );
    if load >= cores as f64 {
        return Reading::Inconclusive(format!("read at or above the cores: {readings}"));
    }
    if ratio < FASTER {
        return Reading::Fail(format!("not at least {FASTER}x faster: {readings}"));
    }
    Reading::Pass
}

fn every_ray_meets_the_terrain_and_agrees_with_the_wrapper(
    b: &Rapier,
    wrapper: &TripleCast,
    rays: &[RayCall],
) {
    for (from, dir) in rays {
        let query = Query::Ray {
            from: *from,
            dir: *dir,
            max: 100.0,
        };
        let hits = b.hits(&query, ALL_GROUPS);
        assert!(
            hits.iter().any(|h| h.shape.body == "terrain"),
            "{AC2}: the ray from {from:?} along {dir:?} meets no terrain"
        );
        let distances: Vec<f64> = hits.iter().map(|h| h.distance).collect();
        let planted: Vec<f64> = wrapper
            .hits(*from, *dir)
            .iter()
            .map(|h| f64::from(h.1))
            .collect();
        assert_eq!(
            distances, planted,
            "{AC2}: the ray from {from:?} along {dir:?} gives the wrapper's other distances"
        );
    }
}

#[test]
fn ac2_hits_on_a_64_by_64_terrain_mesh_runs_2_times_faster_than_the_planted_triple_cast_wrapper() {
    let b = stepped(built(&terrain_world()), 1);
    let (wrapper, rays) = (triple_cast_world(), terrain_rays());
    every_ray_meets_the_terrain_and_agrees_with_the_wrapper(&b, &wrapper, &rays);
    let program = |(from, dir): &RayCall| {
        let query = Query::Ray {
            from: *from,
            dir: *dir,
            max: 100.0,
        };
        b.hits(&query, ALL_GROUPS).len()
    };
    match judged_against_the_triple_cast(&wrapper, &rays, &program) {
        Reading::Pass => {}
        Reading::Fail(why) => panic!("{AC2}: hits(): {why}"),
        Reading::Inconclusive(why) => {
            panic!("INCONCLUSIVE: {AC2}: hits(): {why}; this is not a pass")
        }
    }
}

#[test]
fn ac2_the_planted_triple_cast_wrapper_fails_the_same_judge() {
    let (wrapper, rays) = (triple_cast_world(), terrain_rays());
    let program = |(from, dir): &RayCall| wrapper.hits(*from, *dir).len();
    match judged_against_the_triple_cast(&wrapper, &rays, &program) {
        Reading::Fail(_) => {}
        Reading::Pass => panic!("{AC2}: the planted triple-cast wrapper passes the judge it must fail"),
        Reading::Inconclusive(why) => {
            panic!("INCONCLUSIVE: {AC2}: the planted triple-cast wrapper: {why}; this is not a pass")
        }
    }
}
