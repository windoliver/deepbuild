//! What a backend can run, as data the document check reads (World and backend: `caps()` decides
//! what the document check refuses). A backend's `caps()` returns one of these; the check holds a
//! world to it by field, naming the field and the backend.

/// A backend's caps and its declared gaps.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Caps {
    /// The backend's name, as a world's `backend.name` writes it.
    pub backend: &'static str,
    /// The pinned version, with no `=`.
    pub version: &'static str,
    pub features: &'static [&'static str],
    pub excluded: &'static [&'static str],
    pub dimensions: u8,
    /// Whether it bounces only above a speed; else `solver.restitution_threshold` must be 0.
    pub restitution_threshold: bool,
    pub rolling_resistance: bool,
    /// Whether gear, rack and pulley joints run in dynamic mode, as couplings in one articulation.
    pub dynamic_couplings: bool,
    /// What it does that a world can't change, each as one sentence (World and backend).
    pub declared: &'static [&'static str],
    pub rate_misses: &'static [(&'static str, u32, &'static str)],
    /// #191: the features it claims, each of [`CLAIMS`]; the behavior kit runs a fixture only on a
    /// backend that claims every cap the fixture names, and the check refuses a world needing one
    /// it doesn't claim.
    pub claims: &'static [&'static str],
    /// #2239: what its swept collision holds, which the check and the lint `physics.fast_body`
    /// read.
    pub sweep: Sweep,
    /// #2308: whether it scales its own lengths by `solver.length_unit`; else that must be 1.
    pub scales_lengths: bool,
    pub elliptical_cones: bool,
}

/// #2239: what a backend's swept collision holds, as data, by body kind as a document writes it.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Sweep {
    /// The kinds of body a sweep starts from; `ccd: true` on a kinematic or a static body it
    /// never starts from is refused.
    pub starts: &'static [&'static str],
    /// The kinds of body a sweep holds when the body that starts it has `ccd` off, and with it on.
    pub without_ccd: &'static [&'static str],
    pub with_ccd: &'static [&'static str],
    /// Whether a sweep with `ccd` on holds a body that has `ccd` on too, and one that is itself
    /// fast.
    pub holds_ccd: bool,
    pub holds_fast: bool,
    /// Whether a body with `ccd` on also predicts its contacts along its own move in a step, which
    /// holds a body in its path whatever that body's `ccd`, and reaches neither its own turn nor
    /// the other body's move.
    pub predicts: bool,
}

impl Sweep {
    /// Whether a sweep started by a fast body of `kind` holds the body `other`, given each one's
    /// `ccd` and whether the other is fast too.
    pub fn holds(
        &self,
        (kind, ccd): (&str, bool),
        (other, other_ccd, other_fast): (&str, bool, bool),
    ) -> bool {
        let reached = if ccd { self.with_ccd } else { self.without_ccd };
        self.starts.contains(&kind)
            && reached.contains(&other)
            && (self.holds_ccd || !other_ccd)
            && (self.holds_fast || !other_fast)
    }
}

/// #191: the features a backend's caps may claim: swept collision for a body with `ccd`, soft
/// bodies, a character controller, (#251) a vehicle controller, (#2241) belts, a contact
/// material's `tangent_speed`, (#2310) articulations, the joints of one tree placed from their
/// own coordinates, (#1931) each closed force law by name, and (#4292) a stall motor's line.
pub const CLAIMS: [&str; 14] = [
    "ccd",
    "soft_bodies",
    "character_controller",
    "vehicle_controller",
    "belts",
    "articulations",
    "inverse_square",
    "magnetic",
    "lennard_jones",
    "spin_lift",
    "breakables",
    "swing_cones",
    "stall_motors",
    "wing",
];

const RAPIER3D_RATE_MISSES: &[(&str, u32, &str)] = &[
    ("bounce_min", 60, "3.5% under its answer"),
    ("bounce_min", 240, "4.7% under its answer"),
    ("bounce_multiply", 60, "3.8% under its answer"),
    ("bounce_multiply", 240, "6.1% under its answer"),
    ("ccd/bounce_min", 60, "9.7% under its answer"),
    ("contact_pair_bounce_a_f", 60, "3.5% under its answer"),
    ("first_contact_time", 240, "1.6 steps late"),
    ("first_contact_time", 480, "1.3 steps late"),
    ("turntable", 60, "0.10 m off its circle"),
    (
        "character/sliding_50",
        480,
        "sliding false at its first step",
    ),
    ("inverse_square_orbit", 60, "1.3% off its radius"),
    ("friction_static_rest", 60, "19.3 m of slide where it rests"),
    (
        "friction_static_slope_30",
        60,
        "6.8 m of slide where it rests",
    ),
    ("friction_static_launch", 60, "18.8% past its answer"),
    ("spin_long_axis", 480, "0.17% fast"),
    ("curl", 60, "6.7% wide of its radius"),
    ("float", 60, "1.18 m below its launch height"),
    ("tyre_four_wheel_lock", 240, "2.14° off its velocity"),
    ("tyre_four_wheel_lock", 480, "2.26° off its velocity"),
    ("balance_stoppie", 60, "7.0% past its answer"),
];

/// Rapier 0.36.1 in 3D, as the design pins it.
pub const RAPIER3D: Caps = Caps {
    backend: "rapier3d",
    version: "0.36.1",
    features: &["enhanced-determinism", "serde-serialize"],
    excluded: &["simd8", "parallel"],
    dimensions: 3,
    restitution_threshold: false,
    rolling_resistance: false,
    dynamic_couplings: true,
    declared: &[
        "Each substep caps a body's linear speed at solver.max_speed and its turn at about 45° a step; a step it caps writes fault {kind: speed_cap}.",
        "It has no restitution threshold: a new contact bounces at any approach speed.",
        "A joint's impulses are its last substep's; a contact's reported impulse sums every substep.",
        "A balloon or a soft volume holds inflate times its rest volume, since it takes no pressure; its volume constraint runs at 8 times its stretch's frequency, so its edges can't hold it smaller.",
        "It has no rolling resistance; a ball that should roll to rest takes angular damping.",
        "It runs a gear, rack or pulley joint in dynamic mode only as a coupling of two coordinates of one articulation, held exactly and never slack, and runs path joints only in kinematic mode.",
        "A contact with restitution 1 or more never comes to rest.",
        "A contact is a spring at solver.contact_hz, twice that against a static body, so a resting body sinks g ÷ (2π × f)² under its own weight at the frequency f of its contact, and a stack sinks by its loads.",
        "Only a dynamic body starts a sweep: with ccd off it sweeps fixed shapes only, and with ccd on it also holds a body that moves or rests, but only one that has ccd off and is not itself fast.",
        "A body with ccd on also predicts its contacts along its own move in a step, which holds a body in its path whatever that body's ccd, and reaches neither its own turn nor the other body's move.",
        "An articulated joint's turning coordinates are damped at 0.1 N·m·s/rad, the engine's own, which no world field sets; a sliding one's aren't, nor is one a gear or rack couples.",
        "A body an articulated joint holds moves by its joints' coordinates alone: a velocity written on it, a launch and a poke are refused, and a grab's force moves it.",
        "Two bodies keep their contact points while they have moved less than solver.length_unit ÷ 20 against each other; a pair that touches a kinematic body or a dynamic body a hinge's motor turns finds them anew at every step, and so does a dynamic body thinner than that distance in each step after it has moved a twentieth of its own thinnest extent.",
        "A pair one of whose contact materials sets friction_static takes its static or its kinetic friction from its two bodies' slip at the step's start, against solver.slip_speed, through the contact hook, so such a pair finds its contacts anew at every step and keeps none of the points a stack of small things rests on, such as five 1 cm cubes at solver.length_unit 0.01; a kinematic body's slip is read from its last step's velocity, and a soft body's contacts take its kinetic friction alone; every other pair is solved as before.",
        "A contact between two materials a contact_pairs row names takes the row's friction and restitution through the contact hook, which is on for a shape use in each step that starts with a body of the row's other material within a step's reach of it, so in such a step every pair that shape use is in finds its contacts anew and keeps none of the points a stack of small things rests on; a shape use with no such partner within reach is solved as before.",
        "A cylinder on its side rolls down a slope from 2% slower than a rigid one would, at 60 Hz and 1 substep, to 0.4% faster, across step rates, substeps and cylinder lengths; the cause is not known.",
        "A ball joint's swing is held inside a circular cone, both swing axes under one limit, so its two swing angles must be equal.",
        "A ball dropped 1 m tops its first bounce under e²h by more than the behavior kit's 3% at 60 and 240 Hz: under the min rule 3.5% under at 60 Hz and 4.7% under at 240 Hz, under the multiply rule 3.8% and 6.1% (bounce_min, bounce_multiply).",
        "A ball with ccd on, its contacts predicted along its move, tops its first bounce under the min rule 9.7% under e²h at 60 Hz (ccd/bounce_min).",
        "A ball whose contact a contact_pairs row gives restitution 0.5 tops its first bounce 3.5% under e²h at 60 Hz, past the behavior kit's 3% (contact_pair_bounce_a_f).",
        "A ball's first contact_begin with the floor comes 1.6 steps after the touch at 240 Hz and 1.3 steps after it at 480 Hz, past the kit's 1 step (first_contact_time).",
        "A box a turntable carries 1 m from its axis drifts 0.10 m outward at 60 Hz, past the kit's 0.06 m (turntable).",
        "A character standing on a 50° slope reads sliding false at its first step at 480 Hz (character/sliding_50).",
        "An inverse-square orbit of radius 2 m strays 1.3% from it at 60 Hz, past the kit's 1% (inverse_square_orbit).",
        "Static friction doesn't hold a block on a 30° slope at 60 Hz: at rest it slides 19.3 m in 5 s and 6.8 m in 3 s, and launched down it it travels 18.8% past its answer (friction_static_rest, friction_static_slope_30, friction_static_launch).",
        "A body spun about its long axis turns 0.17% fast at 480 Hz, past the kit's 0.1% (spin_long_axis).",
        "A ball spun 2,880°/s turns at most about 45° a step at 60 Hz, so spin_lift's curl circles 6.7% wide of its radius and its float drops 1.18 m in 2 s, past the kit's 1% and 1 cm (curl, float).",
        "A car whose brake locks all four tyred wheels at once turns 2.14° off its velocity at 240 Hz and 2.26° at 480 Hz, past the kit's 2° (tyre_four_wheel_lock).",
        "A braked bike lifts its rear wheel at 7.0% more force than it should at 60 Hz, past the kit's 5% (balance_stoppie).",
    ],
    rate_misses: RAPIER3D_RATE_MISSES,
    claims: &CLAIMS,
    sweep: Sweep {
        starts: &["dynamic"],
        without_ccd: &["static"],
        with_ccd: &["static", "kinematic", "dynamic"],
        holds_ccd: false,
        holds_fast: false,
        predicts: true,
    },
    scales_lengths: true,
    elliptical_cones: false,
};

/// #2098: Rapier 0.36.1 in 2D, which a `dimensions: 2` world runs on, beside `RAPIER3D`.
pub const RAPIER2D: Caps = Caps {
    backend: "rapier2d",
    dimensions: 2,
    dynamic_couplings: false,
    declared: &[
        "Each substep caps a body's linear speed at solver.max_speed and its turn at about 45° a step; a step it caps writes fault {kind: speed_cap}.",
        "It has no restitution threshold: a new contact bounces at any approach speed.",
        "It has no rolling resistance; a disc that should roll to rest takes angular damping.",
        "A contact with restitution 1 or more never comes to rest.",
        "A contact is a spring at solver.contact_hz, twice that against a static body, so a resting body sinks g ÷ (2π × f)² under its own weight at the frequency f of its contact, and a stack sinks by its loads.",
        "The lint physics.fast_body watches no body of a 2D world, so a fast one raises no issue.",
    ],
    rate_misses: &[],
    claims: &[],
    sweep: Sweep {
        starts: &[],
        without_ccd: &[],
        with_ccd: &[],
        holds_ccd: false,
        holds_fast: false,
        predicts: false,
    },
    scales_lengths: false,
    ..RAPIER3D
};

/// #2098: the backend of this build that `doc` asks for: the one its `backend.name` names, else
/// the one that runs its `dimensions`; Rapier in 3D for a name or a dimension neither has, which
/// its check then refuses.
pub fn asked(doc: &serde_json::Value) -> &'static Caps {
    let name = doc.pointer("/backend/name").and_then(|n| n.as_str());
    let dimensions = doc.get("dimensions").and_then(|d| d.as_f64());
    let all = [&RAPIER3D, &RAPIER2D];
    let named = all.iter().find(|c| name == Some(c.backend));
    let sized = all
        .iter()
        .find(|c| dimensions == Some(f64::from(c.dimensions)));
    named.or(sized).copied().unwrap_or(&RAPIER3D)
}
