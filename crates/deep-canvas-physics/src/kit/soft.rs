use deep_canvas::ops;
use serde_json::{json, Value};

use super::fixtures::{dynamic, fixture, floor, material, world, G};
use super::{kind_is, path, reading, Fixture, Measure, Reading, Tolerance, Trace};
use crate::backend::State;
use crate::doc::World;

const STEPS: u64 = 600;
const SOFT: &str = "soft_bodies";
const ROPE_STIFFNESS_HZ: f64 = 480.0;
const ROPE_SUBSTEPS: u32 = 16;
const STRIP_PAST_STRAIN_STEP: f64 = 52.0;
const SCENE_BALL_DETAIL_2_PARTICLES: usize = 92;

fn with_particles(mut w: Value, particles: usize) -> Value {
    w["capacity"]["particles"] = json!(particles);
    w
}

fn soft_fixture(f: Fixture) -> Fixture {
    Fixture {
        caps: vec![SOFT],
        ..f
    }
}

fn catenary_sag(length: f64, span: f64) -> f64 {
    let (half, reach) = (length / 2.0, span / 2.0);
    let (mut lo, mut hi) = (reach / 64.0, 64.0 * length);
    for _ in 0..200 {
        let a = (lo + hi) / 2.0;
        if a * ops::sinh(reach / a) > half {
            lo = a;
        } else {
            hi = a;
        }
    }
    let a = (lo + hi) / 2.0;
    a * (ops::cosh(reach / a) - 1.0)
}

fn rope() -> Fixture {
    let (links, gap, span, depth) = (40usize, 0.05, 1.6, 0.6);
    let (run, drop) = (span / links as f64, 2.0 * depth / links as f64);
    let points: Vec<[f64; 3]> = (0..=links)
        .map(|i| {
            let from_end = i.min(links - i) as f64;
            [-span / 2.0 + run * i as f64, 2.0 - drop * from_end, 0.0]
        })
        .collect();
    let rope = json!({"shape": "rope", "positions": points, "pins": ["0", links.to_string()],
                      "stretch": {"hz": ROPE_STIFFNESS_HZ, "damping_ratio": 1}, "damping": 2});
    let mut w = with_particles(world(json!({"soft": {"rope": rope}})), links + 1);
    w["substeps"] = json!(ROPE_SUBSTEPS);
    let measure = Measure::Dip {
        soft: "rope",
        particle: links / 2,
        ends: [0, links],
        step: STEPS as usize,
    };
    let answer = (catenary_sag(gap * links as f64, span) * 1000.0).round() / 1000.0;
    soft_fixture(fixture(
        "rope_sag",
        w,
        STEPS,
        measure,
        answer,
        Tolerance::Relative(0.05),
    ))
}

fn ball_world(radius: f64, density: f64, body: Value, forces: Value) -> Value {
    let stuff = json!({"friction": 0, "restitution": 0, "density": density});
    world(
        json!({"contact_materials": {"m": stuff}, "shapes": {"ball": {"kind": "sphere", "radius": radius}},
                 "bodies": {"body": body}, "forces": forces}),
    )
}

fn drag() -> Fixture {
    let k = 2.0;
    let body = dynamic("ball", "m", [0.0, 100.0, 0.0], json!({}));
    let forces = json!({"drag": {"kind": {"drag": {"linear": k}}, "applies_to": ["body"]}});
    let measure = Measure::Speed {
        body: "body",
        step: STEPS as usize,
    };
    fixture(
        "linear_drag",
        ball_world(0.1, 1000.0, body, forces),
        STEPS,
        measure,
        G / k,
        Tolerance::Relative(0.01),
    )
}

fn spring() -> Fixture {
    let (hz, released) = (2.0, 0.1);
    let law = json!({"spring_to_point": {"point": [0, 0, 0], "hz": hz, "damping_ratio": 0}});
    let extra = json!({"mass": 4, "gravity_scale": 0});
    let body = dynamic("ball", "m", [released, 0.0, 0.0], extra);
    let forces = json!({"spring": {"kind": law, "applies_to": ["body"]}});
    let mut w = ball_world(0.05, 1000.0, body, forces);
    w["substeps"] = json!(1);
    let measure = Measure::Spring {
        body: "body",
        period: 1.0 / hz,
    };
    fixture(
        "spring_to_point",
        w,
        STEPS,
        measure,
        released,
        Tolerance::M(0.01),
    )
}

fn buoyancy() -> Fixture {
    let radius = 0.5;
    let plane = json!({"point": [0, 0, 0], "normal": [0, 1, 0]});
    let law = json!({"buoyancy": {"fluid_plane": plane, "fluid_density": 1000, "linear_drag": 2}});
    let body = dynamic("ball", "m", [0.0, radius / 2.0, 0.0], json!({}));
    let forces = json!({"water": {"kind": law, "applies_to": ["body"]}});
    let measure = Measure::Height {
        body: "body",
        step: STEPS as usize,
    };
    fixture(
        "buoyancy",
        ball_world(radius, 500.0, body, forces),
        STEPS,
        measure,
        0.0,
        Tolerance::M(0.01),
    )
}

fn midpoint(
    points: &mut Vec<[f64; 3]>,
    made: &mut Vec<([u32; 2], u32)>,
    a: u32,
    b: u32,
    radius: f64,
) -> u32 {
    let key = [a.min(b), a.max(b)];
    if let Some((_, at)) = made.iter().find(|(k, _)| *k == key) {
        return *at;
    }
    let (p, q) = (points[a as usize], points[b as usize]);
    let mid = [0, 1, 2].map(|i| (p[i] + q[i]) / 2.0);
    let size = ops::sqrt(mid.iter().map(|x| x * x).sum());
    points.push(mid.map(|x| x * radius / size));
    let at = points.len() as u32 - 1;
    made.push((key, at));
    at
}

fn ball_mesh(radius: f64, splits: u32) -> (Vec<[f64; 3]>, Vec<[u32; 3]>) {
    let r = radius;
    let mut points = vec![
        [r, 0.0, 0.0],
        [-r, 0.0, 0.0],
        [0.0, r, 0.0],
        [0.0, -r, 0.0],
        [0.0, 0.0, r],
        [0.0, 0.0, -r],
    ];
    let mut faces: Vec<[u32; 3]> = vec![
        [0, 2, 4],
        [2, 1, 4],
        [1, 3, 4],
        [3, 0, 4],
        [2, 0, 5],
        [1, 2, 5],
        [3, 1, 5],
        [0, 3, 5],
    ];
    for _ in 0..splits {
        let mut made = Vec::new();
        let mut next = Vec::with_capacity(faces.len() * 4);
        for [a, b, c] in faces {
            let ab = midpoint(&mut points, &mut made, a, b, radius);
            let bc = midpoint(&mut points, &mut made, b, c, radius);
            let ca = midpoint(&mut points, &mut made, c, a, radius);
            next.extend([[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]);
        }
        faces = next;
    }
    (points, faces)
}

fn cube_mesh(side: f64, base: [f64; 3]) -> (Vec<[f64; 3]>, Vec<[u32; 3]>) {
    let corner = |i: u32| {
        let bit = |k: u32| f64::from((i >> k) & 1) * side;
        [
            base[0] - side / 2.0 + bit(0),
            base[1] + bit(1),
            base[2] - side / 2.0 + bit(2),
        ]
    };
    let points = (0..8).map(corner).collect();
    let faces = vec![
        [0, 1, 3],
        [0, 3, 2],
        [4, 6, 7],
        [4, 7, 5],
        [0, 4, 5],
        [0, 5, 1],
        [2, 3, 7],
        [2, 7, 6],
        [0, 2, 6],
        [0, 6, 4],
        [1, 5, 7],
        [1, 7, 3],
    ];
    (points, faces)
}

fn mesh_json(mesh: (Vec<[f64; 3]>, Vec<[u32; 3]>)) -> (Value, usize) {
    let n = mesh.0.len();
    (json!({"vertices": mesh.0, "triangles": mesh.1}), n)
}

fn volume_fixture(name: &str, w: Value, soft: &'static str) -> Fixture {
    let measure = Measure::Enclosed {
        soft,
        step: STEPS as usize,
    };
    soft_fixture(fixture(
        name,
        w,
        STEPS,
        measure,
        1.2,
        Tolerance::Relative(0.02),
    ))
}

fn balloon() -> Fixture {
    let (center, radius) = ([0.0, 2.0, 0.0], 0.5);
    let (mut points, faces) = ball_mesh(radius, 2);
    for p in &mut points {
        *p = [0, 1, 2].map(|i| p[i] + center[i]);
    }
    let (mesh, n) = mesh_json((points, faces));
    let balloon = json!({"shape": "balloon", "center": center, "radius": radius, "inflate": 1.2, "mesh": mesh});
    let mut w = world(json!({"soft": {"balloon": balloon}}));
    w["gravity"] = json!([0, 0, 0]);
    let most = n.max(SCENE_BALL_DETAIL_2_PARTICLES);
    volume_fixture("balloon_volume", with_particles(w, most), "balloon")
}

fn soft_volume() -> Fixture {
    let (mesh, n) = mesh_json(cube_mesh(1.0, [0.0; 3]));
    let volume = json!({"shape": "volume", "from": "cube", "inflate": 1.2, "mesh": mesh, "contact_material": "m"});
    let w = world(json!({"contact_materials": {"m": material(0.5, 0.0)},
                         "shapes": {"floor": {"kind": "box", "half": [5, 0.1, 5]}},
                         "bodies": {"floor": floor("m")}, "soft": {"cube": volume}}));
    volume_fixture("soft_volume", with_particles(w, n), "cube")
}

fn tear() -> Fixture {
    let (nu, nv, gap, strain, pull) = (11usize, 3usize, 0.1, 0.25, 0.5);
    let column = |c: usize| (0..nv).map(move |r| format!("r{r}c{c}"));
    let near: Vec<String> = column(0).collect();
    let far: Vec<String> = column(nu - 1).collect();
    let cloth = json!({"shape": "cloth", "origin": [0, 2, 0], "du": [gap, 0, 0], "dv": [0, 0, gap],
                       "nu": nu, "nv": nv, "tear": {"strain": strain},
                       "clusters": {"near": near, "far": far}, "pins": ["near"], "pinned_to": {"far": "puller"}});
    let puller = json!({"kind": "kinematic", "shapes": [], "pose": {"pos": [gap * (nu - 1) as f64, 2.0, 0.0]}});
    let w = world(json!({"bodies": {"puller": puller}, "soft": {"strip": cloth}}));
    let measure = Measure::Tear {
        soft: "strip",
        strain,
    };
    let mut f = soft_fixture(fixture(
        "tear",
        with_particles(w, nu * nv),
        STEPS / 2,
        measure,
        STRIP_PAST_STRAIN_STEP,
        Tolerance::Steps(1.0),
    ));
    f.moves = vec![("puller", [pull, 0.0, 0.0])];
    f
}

pub fn all() -> Vec<Fixture> {
    vec![
        rope(),
        drag(),
        spring(),
        buoyancy(),
        balloon(),
        soft_volume(),
        tear(),
    ]
}

fn particles<'a>(s: &'a State, soft: &str) -> Option<&'a [[f64; 3]]> {
    let found = s.soft.iter().find(|x| x.id == soft)?;
    Some(found.positions.as_slice())
}

pub(super) fn dip_of(
    t: &Trace,
    soft: &str,
    particle: usize,
    ends: [usize; 2],
    step: usize,
) -> Reading {
    let height = t.states.get(step).and_then(|s| {
        let p = particles(s, soft)?;
        let pins = (p.get(ends[0])?[1] + p.get(ends[1])?[1]) / 2.0;
        Some(pins - p.get(particle)?[1])
    });
    reading(
        height,
        json!({"soft": soft, "particle": particle, "step": step}),
    )
}

fn enclosed(points: &[[f64; 3]], triangles: &[[u32; 3]]) -> Option<f64> {
    let mut sum = 0.0;
    for t in triangles {
        let [a, b, c] = t.map(|i| points.get(i as usize).copied());
        let (a, b, c) = (a?, b?, c?);
        let cross = [
            b[1] * c[2] - b[2] * c[1],
            b[2] * c[0] - b[0] * c[2],
            b[0] * c[1] - b[1] * c[0],
        ];
        sum += (0..3).map(|i| a[i] * cross[i]).sum::<f64>();
    }
    Some(sum / 6.0)
}

pub(super) fn ratio_of(t: &Trace, w: &World, soft: &str, step: usize) -> Reading {
    let ratio = w.soft.get(soft).and_then(|s| {
        let rest = enclosed(&s.positions, &s.triangles)?;
        let now = enclosed(particles(t.states.get(step)?, soft)?, &s.triangles)?;
        Some(now / rest)
    });
    reading(ratio, json!({"soft": soft, "step": step}))
}

fn x_passes(p: &[[f64; 3]], rate: f64) -> Vec<(usize, f64)> {
    (1..p.len())
        .filter(|&k| p[k - 1][0] > 0.0 && p[k][0] <= 0.0)
        .map(|k| {
            (
                k,
                (k as f64 - 1.0 + p[k - 1][0] / (p[k - 1][0] - p[k][0])) / rate,
            )
        })
        .collect()
}

fn swings(p: &[[f64; 3]]) -> Vec<(usize, f64)> {
    let mut out = Vec::new();
    let (mut most, mut at) = (0.0f64, 0usize);
    for k in 0..p.len() {
        if k > 0 && (p[k - 1][0] > 0.0) != (p[k][0] > 0.0) {
            out.push((at, most));
            most = 0.0;
        }
        if p[k][0].abs() > most {
            (most, at) = (p[k][0].abs(), k);
        }
    }
    out
}

pub(super) fn spring_of(t: &Trace, body: &str, (swing, period): (f64, f64)) -> Reading {
    let p = path(t, body);
    let worst = super::farthest(swings(&p).into_iter(), swing);
    let mut r = reading(
        worst.map(|w| w.1),
        json!({"body": body, "step": worst.map(|w| w.0)}),
    );
    let passes = x_passes(&p, t.rate);
    let periods = passes.windows(2).map(|w| (w[1].0, w[1].1 - w[0].1));
    let off = super::farthest(periods, period);
    match off {
        None => {
            r.broke = Some(format!("{body} passes the point in the same direction {} times in {} steps, too few to read the {period} s due between passes", passes.len(), p.len().saturating_sub(1)));
        }
        Some((k, read)) if (read - period).abs() > 0.01 * period => {
            r.broke = Some(format!("{body} passes the point in the same direction {read} s after its last pass, at step {k}, where every {period} s within 1% is due"));
        }
        Some(_) => {}
    }
    r
}

pub(super) fn height_of(t: &Trace, body: &str, step: usize) -> Reading {
    let y = path(t, body).get(step).map(|p| p[1]);
    reading(y, json!({"body": body, "step": step}))
}

fn over(s: &State, w: &World, soft: &str, strain: f64) -> Option<[u32; 2]> {
    let lattice = w.soft.get(soft)?;
    let now = particles(s, soft)?;
    let rest = &lattice.positions;
    let length = |p: &[[f64; 3]], [a, b]: [u32; 2]| {
        let (a, b) = (p.get(a as usize)?, p.get(b as usize)?);
        Some(super::dist(*a, *b))
    };
    let edges = lattice.edges.iter().chain(&lattice.shear_edges);
    edges.copied().find(|e| {
        let (Some(l), Some(r)) = (length(now, *e), length(rest, *e)) else {
            return false;
        };
        l > (1.0 + strain) * r
    })
}

pub(super) fn tear_of(t: &Trace, w: &World, soft: &str, strain: f64) -> Reading {
    let torn = t
        .rows
        .iter()
        .find(|r| kind_is(r, "tear") && r.raw.a == soft)
        .map(|r| r.step as usize);
    let before_the_tear = torn.map_or(t.states.len(), |k| (k + 1).min(t.states.len()));
    let stretched =
        (1..before_the_tear).find_map(|k| over(&t.states[k], w, soft, strain).map(|e| (k, e)));
    let addressed = |e: [u32; 2]| {
        let named = w.soft.get(soft).map(|s| &s.addresses);
        e.map(|i| named.and_then(|a| a.get(i as usize)).cloned())
    };
    let mut r = reading(
        torn.map(|k| k as f64),
        json!({"soft": soft, "edge": stretched.map(|s| addressed(s.1))}),
    );
    if let Some((k, _)) = stretched {
        r.extra.insert("answer".into(), json!(k as f64));
    } else {
        let (say, by) = torn.map_or_else(
            || ("no step".into(), "at any step".into()),
            |k| (format!("step {k}"), format!("by step {k}")),
        );
        r.broke = Some(format!("{soft}'s tear occurrence is at {say}, and the kit measures no edge of it past {} × its rest length {by}", 1.0 + strain));
    }
    r
}
