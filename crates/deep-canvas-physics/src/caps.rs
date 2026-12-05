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
    /// Whether gear, rack, pulley and path joints run in dynamic mode.
    pub dynamic_couplings: bool,
    /// What it does that a world can't change, each as one sentence (World and backend).
    pub declared: &'static [&'static str],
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
/// own coordinates, and (#1931) each closed force law by name.
pub const CLAIMS: [&str; 11] = [
    "ccd",
    "soft_bodies",
    "character_controller",
    "vehicle_controller",
    "belts",
    "articulations",
    "inverse_square",
    "magnetic",
    "lennard_jones",
    "breakables",
    "swing_cones",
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
    dynamic_couplings: false,
    declared: &[
        "Each substep caps a body's linear speed at solver.max_speed and its turn at about 45° a step; a step it caps writes fault {kind: speed_cap}.",
        "It has no restitution threshold: a new contact bounces at any approach speed.",
        "A joint's impulses are its last substep's; a contact's reported impulse sums every substep.",
        "A balloon or a soft volume holds inflate times its rest volume, since it takes no pressure; its volume constraint runs at 8 times its stretch's frequency, so its edges can't hold it smaller.",
        "It has no rolling resistance; a ball that should roll to rest takes angular damping.",
        "It runs gear, rack, pulley and path joints only in kinematic mode.",
        "A contact with restitution 1 or more never comes to rest.",
        "A contact is a spring at solver.contact_hz, twice that against a static body, so a resting body sinks g ÷ (2π × f)² under its own weight at the frequency f of its contact, and a stack sinks by its loads.",
        "Only a dynamic body starts a sweep: with ccd off it sweeps fixed shapes only, and with ccd on it also holds a body that moves or rests, but only one that has ccd off and is not itself fast.",
        "A body with ccd on also predicts its contacts along its own move in a step, which holds a body in its path whatever that body's ccd, and reaches neither its own turn nor the other body's move.",
        "An articulated joint's turning coordinates are damped at 0.1 N·m·s/rad, the engine's own, which no world field sets; a sliding one's aren't.",
        "A body an articulated joint holds moves by its joints' coordinates alone: a velocity written on it, a launch and a poke are refused, and a grab's force moves it.",
        "Two bodies keep their contact points while they have moved less than solver.length_unit ÷ 20 against each other; a pair that touches a kinematic body or a dynamic body a hinge's motor turns finds them anew at every step, and so does a dynamic body thinner than that distance in each step after it has moved a twentieth of its own thinnest extent.",
        "A pair one of whose contact materials sets friction_static takes its static or its kinetic friction from its two bodies' slip at the step's start, against solver.slip_speed, through the contact hook, so such a pair finds its contacts anew at every step and keeps none of the points a stack of small things rests on, such as five 1 cm cubes at solver.length_unit 0.01; a kinematic body's slip is read from its last step's velocity, and a soft body's contacts take its kinetic friction alone; every other pair is solved as before.",
        "A cylinder on its side rolls down a slope from 2% slower than a rigid one would, at 60 Hz and 1 substep, to 0.4% faster, across step rates, substeps and cylinder lengths; the cause is not known.",
        "A ball joint's swing is held inside a circular cone, both swing axes under one limit, so its two swing angles must be equal.",
    ],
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
    declared: &[
        "Each substep caps a body's linear speed at solver.max_speed and its turn at about 45° a step; a step it caps writes fault {kind: speed_cap}.",
        "It has no restitution threshold: a new contact bounces at any approach speed.",
        "It has no rolling resistance; a disc that should roll to rest takes angular damping.",
        "A contact with restitution 1 or more never comes to rest.",
        "A contact is a spring at solver.contact_hz, twice that against a static body, so a resting body sinks g ÷ (2π × f)² under its own weight at the frequency f of its contact, and a stack sinks by its loads.",
        "The lint physics.fast_body watches no body of a 2D world, so a fast one raises no issue.",
    ],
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
