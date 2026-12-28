//! #191: the rigid fixtures, with g = 9.81 m/s² at 120 Hz and 4 substeps, each answer worked out
//! from the world's own laws (Physics: behavior kit), and the fast body at a thin wall.

use serde_json::{json, Value};

use super::{Fixture, Measure, Tolerance};
use deep_canvas::ops;

pub const G: f64 = 9.81;
pub const HZ: f64 = 120.0;

/// A world of `parts` at the kit's gravity, rate and substeps.
pub fn world(parts: Value) -> Value {
    let w = json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": HZ, "substeps": 4,
                   "gravity": [0, -G, 0], "mode": "dynamic",
                   "capacity": {"bodies": 32, "shapes": 32, "joints": 4, "contacts": 128, "particles": 0}});
    with(w, parts)
}

pub fn with(mut to: Value, more: Value) -> Value {
    for (k, v) in more.as_object().into_iter().flatten() {
        to[k] = v.clone();
    }
    to
}

pub fn material(friction: f64, restitution: f64) -> Value {
    json!({"friction": friction, "restitution": restitution, "density": 1000})
}

/// A static floor whose top face is y = 0.
pub fn floor(material: &str) -> Value {
    json!({"kind": "static", "shapes": [{"shape": "floor", "contact_material": material}], "pose": {"pos": [0, -0.1, 0]}})
}

pub fn dynamic(shape: &str, material: &str, pos: [f64; 3], extra: Value) -> Value {
    let b = json!({"kind": "dynamic", "shapes": [{"shape": shape, "contact_material": material}],
                   "pose": {"pos": pos}, "sleep": false});
    with(b, extra)
}

pub fn fixture(
    name: impl Into<String>,
    world: Value,
    steps: u64,
    measure: Measure,
    answer: f64,
    tolerance: Tolerance,
) -> Fixture {
    Fixture {
        name: name.into(),
        world,
        steps,
        track: json!([]),
        moves: Vec::new(),
        ramps: Vec::new(),
        lifts: Vec::new(),
        measure,
        answer,
        tolerance,
        never_past: false,
        past: false,
        caps: Vec::new(),
    }
}

pub fn reads(
    name: impl Into<String>,
    world: Value,
    step: usize,
    output: &'static str,
    answer: f64,
    within: f64,
) -> Fixture {
    let read = Measure::Read { output, step };
    let tolerance = Tolerance::Relative(within);
    fixture(name, world, step as u64, read, answer, tolerance)
}

fn free_fall() -> Fixture {
    let w = world(
        json!({"contact_materials": {"m": material(0.0, 0.0)}, "shapes": {"ball": {"kind": "sphere", "radius": 0.1}},
                         "bodies": {"ball": dynamic("ball", "m", [0.0, 10.0, 0.0], json!({}))}}),
    );
    // ½gt² after 1 s.
    fixture(
        "free_fall",
        w,
        120,
        Measure::Travel {
            body: "ball",
            step: 120,
        },
        0.5 * G,
        Tolerance::Relative(0.01),
    )
}

fn projectile() -> Fixture {
    let v = 10.0 * ops::cos(ops::rad(45.0));
    let w = world(
        json!({"contact_materials": {"m": material(0.0, 0.0)}, "shapes": {"ball": {"kind": "sphere", "radius": 0.05}},
                         "bodies": {"ball": dynamic("ball", "m", [0.0, 1.0, 0.0], json!({"velocity": {"linear": [v, v, 0]}}))}}),
    );
    // v² sin 2θ ÷ g.
    fixture(
        "projectile_range",
        w,
        240,
        Measure::Range { body: "ball" },
        100.0 / G,
        Tolerance::Relative(0.01),
    )
}

fn pendulum() -> Fixture {
    let th = ops::rad(10.0);
    let (s, c) = (ops::sin(th), ops::cos(th));
    let w = world(
        json!({"contact_materials": {"m": material(0.0, 0.0)}, "shapes": {"bob": {"kind": "sphere", "radius": 0.05}},
                         "bodies": {"bob": dynamic("bob", "m", [s, 2.0 - c, 0.0], json!({}))},
                         "joints": {"rod": {"kind": "ball", "a": "world", "b": "bob",
                                            "frame_a": {"anchor": [0, 2, 0]}, "frame_b": {"anchor": [-s, c, 0]}}}}),
    );
    // 2π√(L/g) × (1 + θ²/16), L = 1 m.
    let answer = 2.0 * std::f64::consts::PI * ops::sqrt(1.0 / G) * (1.0 + th * th / 16.0);
    fixture(
        "pendulum_period",
        w,
        720,
        Measure::Period { body: "bob" },
        answer,
        Tolerance::Relative(0.01),
    )
}

/// Restitution 0.5 against 0.9, dropped 1 m: the first bounce's height e²h under `rule`.
fn bounce(rule: &'static str, name: &'static str) -> Fixture {
    let e = match rule {
        "max" => 0.9,
        "min" => 0.5,
        "average" => 0.7,
        "geometric" => ops::sqrt(0.45),
        _ => 0.45,
    };
    let w = world(
        json!({"combine": {"friction": "geometric", "restitution": rule},
                         "contact_materials": {"ball": material(0.0, 0.5), "ground": material(0.0, 0.9)},
                         "shapes": {"ball": {"kind": "sphere", "radius": 0.1}, "floor": {"kind": "box", "half": [10, 0.1, 10]}},
                         "bodies": {"floor": floor("ground"), "ball": dynamic("ball", "ball", [0.0, 1.1, 0.0], json!({}))}}),
    );
    fixture(
        name,
        w,
        240,
        Measure::Apex {
            body: "ball",
            base: 0.1,
        },
        e * e,
        Tolerance::Relative(0.03),
    )
}

/// Friction 0.2 against 0.8, a box sliding from 5 m/s: v² ÷ 2μg under `rule`.
fn slide(rule: &'static str, name: &'static str) -> Fixture {
    let mu = match rule {
        "geometric" => 0.4,
        "average" => 0.5,
        "min" => 0.2,
        "max" => 0.8,
        _ => 0.16,
    };
    let w = world(json!({"combine": {"friction": rule, "restitution": "max"},
                         "contact_materials": {"block": material(0.2, 0.0), "ground": material(0.8, 0.0)},
                         "shapes": {"block": {"kind": "box", "half": [0.25, 0.25, 0.25]}, "floor": {"kind": "box", "half": [30, 0.1, 30]}},
                         "bodies": {"floor": floor("ground"),
                                    "block": dynamic("block", "block", [-15.0, 0.25, 0.0], json!({"velocity": {"linear": [5, 0, 0]}}))}}));
    fixture(
        name,
        w,
        600,
        Measure::Travel {
            body: "block",
            step: 600,
        },
        25.0 / (2.0 * mu * G),
        Tolerance::Relative(0.03),
    )
}

/// A box on a 30° slope of friction `mu` on both sides, over 2 s.
fn slope(mu: f64) -> Value {
    let th = ops::rad(30.0);
    let n = [ops::sin(th), ops::cos(th)];
    world(json!({"contact_materials": {"m": material(mu, 0.0)},
                 "shapes": {"block": {"kind": "box", "half": [0.25, 0.25, 0.25]}, "ramp": {"kind": "box", "half": [10, 0.1, 2]}},
                 "bodies": {"ramp": {"kind": "static", "shapes": [{"shape": "ramp", "contact_material": "m"}],
                                     "pose": {"pos": [-0.1 * n[0], -0.1 * n[1], 0], "rot": [0, 0, -30]}},
                            "block": dynamic("block", "m", [0.25 * n[0], 0.25 * n[1], 0.0], json!({"pose": {"pos": [0.25 * n[0], 0.25 * n[1], 0.0], "rot": [0, 0, -30]}}))}}))
}

fn slope_hold() -> Fixture {
    fixture(
        "slope_hold",
        slope(0.6),
        240,
        Measure::Travel {
            body: "block",
            step: 240,
        },
        0.0,
        Tolerance::M(0.001),
    )
}

fn slope_slide() -> Fixture {
    let th = ops::rad(30.0);
    // g(sin θ − μ cos θ)t²/2 over 2 s.
    let answer = G * (ops::sin(th) - 0.5 * ops::cos(th)) * 2.0;
    fixture(
        "slope_slide",
        slope(0.5),
        240,
        Measure::Travel {
            body: "block",
            step: 240,
        },
        answer,
        Tolerance::Relative(0.03),
    )
}

/// A 1 m bar from the world on a hinge about `axis`, `joint` its extra fields.
fn hinged(axis: [f64; 3], joint: Value) -> Value {
    let pin = json!({"kind": "hinge", "a": "world", "b": "bar",
                     "frame_a": {"anchor": [0, 2, 0], "axis": axis}, "frame_b": {"anchor": [-0.5, 0, 0], "axis": axis}});
    world(
        json!({"contact_materials": {"m": material(0.0, 0.0)}, "shapes": {"bar": {"kind": "box", "half": [0.5, 0.05, 0.05]}},
                 "bodies": {"bar": dynamic("bar", "m", [0.5, 2.0, 0.0], json!({}))}, "joints": {"pin": with(pin, joint)}}),
    )
}

fn hinge_limit() -> Fixture {
    let w = hinged([0.0, 0.0, 1.0], json!({"limits": {"min": -30, "max": 30}}));
    let mut f = fixture(
        "hinge_limit",
        w,
        240,
        Measure::Peak { joint: "pin" },
        30.0,
        Tolerance::Deg(0.5),
    );
    f.never_past = true;
    f
}

fn slider_limit() -> Fixture {
    let w = world(
        json!({"contact_materials": {"m": material(0.0, 0.0)}, "shapes": {"car": {"kind": "box", "half": [0.1, 0.1, 0.1]}},
                         "bodies": {"car": dynamic("car", "m", [0.0, 2.0, 0.0], json!({}))},
                         "joints": {"rail": {"kind": "slider", "a": "world", "b": "car",
                                             "frame_a": {"anchor": [0, 2, 0], "axis": [0, -1, 0]}, "frame_b": {"anchor": [0, 0, 0], "axis": [0, -1, 0]},
                                             "limits": {"min": 0, "max": 0.5}}}}),
    );
    let mut f = fixture(
        "slider_limit",
        w,
        240,
        Measure::Peak { joint: "rail" },
        0.5,
        Tolerance::M(0.005),
    );
    f.never_past = true;
    f
}

fn hinge_motor() -> Fixture {
    // Torque to spare: a 5 kg bar turning about the vertical, which gravity doesn't turn, on a motor
    // of 1,000 N·m answering at 10 Hz.
    let w = hinged(
        [0.0, 1.0, 0.0],
        json!({"motor": {"mode": "velocity", "target": 90, "max_torque": 1000, "hz": 10}}),
    );
    fixture(
        "hinge_motor",
        w,
        60,
        Measure::Spin {
            body: "bar",
            step: 60,
        },
        90.0,
        Tolerance::Relative(0.01),
    )
}

/// A 0.1 m ball whose lowest point falls 1 m to a floor, through a sensor slab whose top is 0.5 m
/// below it.
fn dropped(name: &str, measure: Measure, answer: f64, tolerance: Tolerance) -> Fixture {
    let w = world(json!({"contact_materials": {"m": material(0.5, 0.0)},
                 "shapes": {"ball": {"kind": "sphere", "radius": 0.1}, "floor": {"kind": "box", "half": [10, 0.1, 10]},
                            "gate": {"kind": "box", "half": [1, 0.05, 1]}},
                 "bodies": {"floor": floor("m"), "ball": dynamic("ball", "m", [0.0, 1.1, 0.0], json!({})),
                            "gate": {"kind": "static", "shapes": [{"shape": "gate", "contact_material": "m", "sensor": true}],
                                     "pose": {"pos": [0, 0.45, 0]}}}}));
    fixture(name, w, 120, measure, answer, tolerance)
}

fn first_contact() -> Fixture {
    let m = Measure::When {
        kind: "contact_begin",
        a: "ball",
        b: "floor",
    };
    let answer = ops::sqrt(2.0 / G);
    dropped("first_contact_time", m, answer, Tolerance::Steps(1.0))
}

fn contact_speed() -> Fixture {
    let m = Measure::Field {
        kind: "hit",
        a: "ball",
        b: "floor",
        field: "speed",
    };
    let answer = ops::sqrt(2.0 * G);
    dropped("first_contact_speed", m, answer, Tolerance::Relative(0.02))
}

fn sensor_entry() -> Fixture {
    let m = Measure::When {
        kind: "sensor_enter",
        a: "ball",
        b: "gate",
    };
    let answer = ops::sqrt(1.0 / G);
    dropped("sensor_entry", m, answer, Tolerance::Steps(1.0))
}

/// A box dropped 0.5 m that settles, under a world whose sleep is `on`.
fn settle(on: bool) -> Value {
    world(
        json!({"solver": {"sleep": {"on": on, "speed": 0.05, "time": 0.5}}, "contact_materials": {"m": material(0.5, 0.0)},
                 "shapes": {"block": {"kind": "box", "half": [0.25, 0.25, 0.25]}, "floor": {"kind": "box", "half": [10, 0.1, 10]}},
                 "bodies": {"floor": floor("m"), "block": dynamic("block", "m", [0.0, 0.75, 0.0], json!({"sleep": true}))}}),
    )
}

fn sleep() -> Fixture {
    // The world's sleep time, 0.5 s, in steps.
    let mut f = fixture(
        "sleep",
        settle(true),
        360,
        Measure::SleepSteps {
            body: "block",
            speed: 0.05,
        },
        0.5 * HZ,
        Tolerance::Steps(2.0),
    );
    f.never_past = true;
    f
}

fn sleep_off() -> Fixture {
    fixture(
        "sleep_off",
        settle(false),
        360,
        Measure::Count {
            kind: "rest",
            body: "block",
        },
        0.0,
        Tolerance::Relative(0.0),
    )
}

/// #2309: five 1 m cubes stacked on the floor at rest. A contact is a spring at 30 Hz, twice that
/// against the static floor, and two equal cubes share their contact's spring, so under its loads
/// the stack's top sinks 2 × (4 + 3 + 2 + 1) × g ÷ (2π × 30)² + 5 × g ÷ (2π × 60)², 5.87 mm.
fn resting_stack() -> Fixture {
    let mut bodies = json!({"floor": floor("m")});
    for i in 0..5 {
        let pos = [0.0, f64::from(i) + 0.5, 0.0];
        bodies[format!("cube{}", i + 1)] = dynamic("cube", "m", pos, json!({}));
    }
    let w = world(json!({"contact_materials": {"m": material(0.5, 0.0)},
                         "shapes": {"cube": {"kind": "box", "half": [0.5, 0.5, 0.5]}, "floor": {"kind": "box", "half": [10, 0.1, 10]}},
                         "bodies": bodies}));
    let sink = |hz: f64| {
        let w = 2.0 * std::f64::consts::PI * hz;
        G / (w * w)
    };
    fixture(
        "resting_stack",
        w,
        720,
        Measure::Sink {
            body: "cube5",
            step: 720,
        },
        2.0 * 10.0 * sink(30.0) + 5.0 * sink(60.0),
        Tolerance::M(0.0003),
    )
}

/// #2241: a 0.5 m box of friction 0.5 set at rest on a static belt of friction 0.5 whose top face
/// passes through the origin, its `tangent_speed` `speed` and its body turned `rot`, degrees: about
/// +Y, or about +Z to tilt it up along its +X, the box with it.
fn belt(speed: f64, rot: [f64; 3]) -> Value {
    let (s, c) = (ops::sin(ops::rad(rot[2])), ops::cos(ops::rad(rot[2])));
    let mut surface = material(0.5, 0.0);
    surface["tangent_speed"] = json!(speed);
    let at = [-0.25 * s, 0.25 * c, 0.0];
    let tilted = json!({"pose": {"pos": at, "rot": [0.0, 0.0, rot[2]]}});
    world(
        json!({"contact_materials": {"belt": surface, "box": material(0.5, 0.0)},
                 "shapes": {"belt": {"kind": "box", "half": [10, 0.1, 10]}, "box": {"kind": "box", "half": [0.25, 0.25, 0.25]}},
                 "bodies": {"belt": {"kind": "static", "shapes": [{"shape": "belt", "contact_material": "belt"}],
                                     "pose": {"pos": [0.1 * s, -0.1 * c, 0], "rot": rot}},
                            "box": dynamic("box", "box", at, tilted)}}),
    )
}

/// #2241: a belt at `sign` m/s has carried its box `sign` × (v·t − v² ÷ (2μg)) along `along` at
/// 2 s: it slips for v ÷ (μg), then rides at the belt's speed.
fn belt_carries(name: &str, sign: f64, rot: [f64; 3], along: [f64; 3]) -> Fixture {
    let m = Measure::Along {
        body: "box",
        along,
        step: 240,
    };
    let answer = sign * (2.0 - 1.0 / (2.0 * 0.5 * G));
    let mut f = fixture(
        name,
        belt(sign, rot),
        240,
        m,
        answer,
        Tolerance::Relative(0.01),
    );
    f.caps = vec!["belts"];
    f
}

/// #2241: on the belt tilted 10° the box reaches the belt's speed up the slope at
/// 1 ÷ (g × (0.5 cos 10° − sin 10°)) = 0.320 s, step 38.4, within 2 steps, so by step 41, and
/// holds it from then on.
fn belt_tilted() -> Fixture {
    let th = ops::rad(10.0);
    let m = Measure::Held {
        body: "box",
        along: [ops::cos(th), ops::sin(th), 0.0],
        from: 41,
    };
    let mut f = fixture(
        "belt_tilted",
        belt(1.0, [0.0, 0.0, 10.0]),
        240,
        m,
        1.0,
        Tolerance::Relative(0.01),
    );
    f.caps = vec!["belts"];
    f
}

/// The fast body: a 0.05 m sphere at 200 m/s with `ccd` on, its centre 10 m before a static wall
/// 0.02 m thick and 2 m tall.
pub fn fast_world(ccd: Option<bool>) -> Value {
    let mut ball = dynamic(
        "ball",
        "m",
        [0.0, 1.0, 0.0],
        json!({"velocity": {"linear": [200, 0, 0]}}),
    );
    if let Some(on) = ccd {
        ball["ccd"] = json!(on);
    }
    // The document's default friction, 0.5.
    world(json!({"contact_materials": {"m": material(0.5, 0.0)},
                 "shapes": {"ball": {"kind": "sphere", "radius": 0.05}, "wall": {"kind": "box", "half": [0.01, 1, 1]}},
                 "bodies": {"wall": {"kind": "static", "shapes": [{"shape": "wall", "contact_material": "m"}], "pose": {"pos": [10.01, 1, 0]}},
                            "ball": ball}}))
}

fn ccd_wall() -> Fixture {
    // The first contact at (10 − 0.05) ÷ 200 s, the ball's centre never past the far face.
    let m = Measure::Wall {
        body: "ball",
        wall: "wall",
        far: 10.02,
    };
    let mut f = fixture(
        "ccd_wall",
        fast_world(Some(true)),
        120,
        m,
        9.95 / 200.0,
        Tolerance::Steps(1.0),
    );
    f.caps = vec!["ccd"];
    f
}

/// The test fixture of criterion 4, in a test build's kit only: a free fall of a body with `ccd`
/// on, which a backend whose caps leave out `ccd` is refused.
pub fn test_capped() -> Fixture {
    let w = world(
        json!({"contact_materials": {"m": material(0.0, 0.0)}, "shapes": {"ball": {"kind": "sphere", "radius": 0.1}},
                         "bodies": {"ball": dynamic("ball", "m", [0.0, 10.0, 0.0], json!({"ccd": true}))}}),
    );
    let mut f = fixture(
        "test_capped",
        w,
        120,
        Measure::Travel {
            body: "ball",
            step: 120,
        },
        0.5 * G,
        Tolerance::Relative(0.01),
    );
    f.caps = vec!["ccd"];
    f
}

/// Every fixture of the behavior part, in report order.
pub fn all() -> Vec<Fixture> {
    let mut out = vec![free_fall(), projectile(), pendulum()];
    for (rule, name) in [
        ("max", "bounce_max"),
        ("min", "bounce_min"),
        ("average", "bounce_average"),
        ("geometric", "bounce_geometric"),
        ("multiply", "bounce_multiply"),
    ] {
        out.push(bounce(rule, name));
    }
    for (rule, name) in [
        ("geometric", "slide_geometric"),
        ("average", "slide_average"),
        ("min", "slide_min"),
        ("max", "slide_max"),
        ("multiply", "slide_multiply"),
    ] {
        out.push(slide(rule, name));
    }
    out.extend([
        slope_hold(),
        slope_slide(),
        hinge_limit(),
        slider_limit(),
        hinge_motor(),
    ]);
    out.extend([
        first_contact(),
        contact_speed(),
        sensor_entry(),
        sleep(),
        sleep_off(),
    ]);
    out.push(super::scan::queries());
    out.push(ccd_wall());
    out.push(resting_stack());
    // #2241: a belt runs along its own +X: level, turned 90° about +Y (world −Z) and backwards.
    out.extend([
        belt_carries("belt_level", 1.0, [0.0; 3], [1.0, 0.0, 0.0]),
        belt_carries("belt_turned", 1.0, [0.0, 90.0, 0.0], [0.0, 0.0, -1.0]),
        belt_carries("belt_reversed", -1.0, [0.0; 3], [1.0, 0.0, 0.0]),
        belt_tilted(),
    ]);
    out.extend(super::small::all());
    out.push(super::turns::turntable());
    out.extend(super::sensors::all());
    out.extend(super::walks::all());
    out.extend(super::vehicles::all());
    out.extend(super::centres::all());
    out.push(super::tilted::cross_coupling());
    // #2310: the loaded chain and the swing, and the pendulum, here its ball of 1 kg, the hinge
    // limit and the hinge motor a second time, each on articulated joints.
    out.extend(super::chains::all());
    let mut swings = articulated(pendulum());
    swings.world["bodies"]["bob"]["mass"] = json!(1);
    out.extend([
        swings,
        articulated(hinge_limit()),
        articulated(hinge_motor()),
    ]);
    out.extend(super::coupled::all());
    out.extend(super::frames::all());
    out.extend(super::ragdolls::all());
    out.extend(super::laws::all());
    out.extend(super::still::all());
    out.extend(super::pairs::all());
    out.extend(super::rolls::all());
    out.extend(super::scales::all());
    out.extend(super::grips::all());
    out.extend(super::speeds::all());
    out.extend(super::soft::all());
    out.extend(super::seams::all());
    out.extend(super::stalls::all());
    out.extend(super::wings::all());
    out
}

/// #2310: `f` a second time, every joint of its world articulated, for a backend that claims
/// articulations.
pub(super) fn articulated(mut f: Fixture) -> Fixture {
    f.name = format!("articulated/{}", f.name);
    for (_, j) in f.world["joints"].as_object_mut().into_iter().flatten() {
        j["articulated"] = json!(true);
    }
    f.caps.push("articulations");
    f
}
