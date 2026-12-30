//! The sandbox canvas module's manifest and register call (Canvas module; #238): `sandbox@1`, bit
//! and canonical, on core alone, its implementation pinning the wasmtime the app runs.

use std::collections::BTreeMap;

use deep_canvas::registry::{
    Equivalence, Implementation, Manifest, Module, Pin, Registrar, Semver, StateClass,
};

/// The interface this module implements.
pub const INTERFACE: &str = "sandbox@1";
/// The wasmtime the shipped implementation pins, and the features it builds with.
pub const WASMTIME: &str = "=49.0.5";
pub const WASMTIME_FEATURES: [&str; 4] = ["addr2line", "cranelift", "runtime", "std"];

/// The shipped module.
pub fn module() -> Module {
    implementation("sandbox", WASMTIME)
}

/// The sandbox module as the implementation `name`, pinning wasmtime at `wasmtime`.
pub fn implementation(name: &str, wasmtime: &str) -> Module {
    let mut pins = BTreeMap::new();
    pins.insert(
        "wasmtime".to_string(),
        Pin {
            version: wasmtime.into(),
            features: WASMTIME_FEATURES.iter().map(|f| f.to_string()).collect(),
        },
    );
    Module {
        manifest: Manifest {
            implementation: Implementation {
                name: name.into(),
                version: Semver::parse("1.0.0").expect("a version"),
                pins,
                equivalence: Equivalence::Bit,
                state: StateClass::Canonical,
            },
            ..Manifest::first("sandbox", &[], &[])
        },
        register,
    }
}

/// The module registers no kind, array or operator: it runs programs only at check, for the items,
/// packs and registries that name one, so a document that names none costs it nothing. It fills
/// the core's `data.layout@1` with the first-party layouts, whose validators it runs (#415), and
/// declares `lib.interface@1`, which packs fill (#416).
fn register(r: &mut Registrar) {
    r.registry(crate::interfaces::registry());
    for l in crate::layouts::first_party() {
        r.entry("data.layout@1", l.name, l.entry(), "R6");
        if let Some(text) = layout_description(l.name) {
            r.entry_described(text);
        }
    }
}

fn layout_description(name: &str) -> Option<&'static str> {
    Some(match name {
        "nav.graph@3" => "a navigation graph with tags and walk, jump, drop, wall and gap links, each gap link with the fewest jumps that reach its far side",
        "nav.graph@4" => "a navigation graph with nav.graph@3's links and one-way ride links across moving platforms, which a piece's logic opens",
        "static.shapes@1" => "a world's static boxes, spheres, capsules and cylinders, each with its body's ID, pose and sizes, for logic that collides against its own copy of a level",
        "static.shapes@2" => "a world's static shapes as static.shapes@1 holds them, and mesh and convex shapes with their points and a mesh's triangles",
        "bt.tree@1" => "a decision tree of up to 256 nodes, laid out breadth first: selectors, sequences, parallels, guards, cooldowns, waits and leaves",
        "life.table@1" => "the needs, temperaments, offers and day's schedule a life.lib@1 library reads, with the game day's length and start",
        "story.graph@1" => "a story for a story.lib@1 library: speakers, values, nodes with choices, barks, objectives and endings, its text held as copy keys",
        "team.rules@1" => "a two-sided ball game for a team.lib@1 library: pitch, goal and ball sizes, units a side, offside, periods, speeds and each unit's slot",
        _ => return None,
    })
}
