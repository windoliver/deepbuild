//! Issue #200: the test canvas modules each `test-*` feature of the #200 acceptance README puts
//! in a build, and the registries the core declares in such a build (`test.shape@1`, filled by
//! `test.fill.a` and `test.fill.b`).

use deep_canvas::registry::lists::RegistryDef;
use deep_canvas::registry::Module;

/// The registries the core declares in this build beside its own.
// Each push is under its own feature, so a build holds any subset.
#[allow(clippy::vec_init_then_push)]
pub fn core() -> Vec<RegistryDef> {
    #[allow(unused_mut)]
    let mut out = Vec::new();
    #[cfg(any(
        feature = "test-fill-a",
        feature = "test-fill-b",
        feature = "test-fill-b-part",
        feature = "test-fill-c"
    ))]
    out.push(deep_canvas_test_modules::registries::shape_def());
    out
}

pub fn extend(out: &mut Vec<Module>) {
    #[cfg(feature = "test-input-ladder-kind")]
    for m in out.iter_mut() {
        if m.manifest.name == "input" {
            *m = deep_canvas_input::module::with_unused_kind();
        }
    }
    macro_rules! ladder_kind {
        ($feature:literal, $name:literal, $shipped:expr) => {
            #[cfg(feature = $feature)]
            for m in out.iter_mut().filter(|m| m.manifest.name == $name) {
                m.register = |r| {
                    ($shipped.register)(r);
                    r.kind(unused_kind($name), &[], "");
                };
            }
        };
        ($feature:literal, $name:literal) => {
            ladder_kind!($feature, $name, crate::shipped($name));
        };
    }
    ladder_kind!("test-data-ladder-kind", "data");
    ladder_kind!("test-cells-ladder-kind", "cells");
    ladder_kind!("test-media-ladder-kind", "media");
    ladder_kind!("test-motion-ladder-kind", "motion");
    ladder_kind!(
        "test-physics-ladder-kind",
        "physics",
        crate::physics::module(crate::shipped("physics")).expect("the shipped physics module")
    );
    ladder_kind!("test-effects-ladder-kind", "effects");
    ladder_kind!("test-net-ladder-kind", "net");
    ladder_kind!("test-scene3d-ladder-kind", "scene3d");
    out.extend(modules());
}

#[allow(dead_code)]
fn unused_kind(family: &'static str) -> deep_canvas::kinds::Entry {
    deep_canvas::kinds::Entry::first(family, "unused", Vec::new())
}

/// The test canvas modules this build holds.
#[allow(clippy::vec_init_then_push)]
fn modules() -> Vec<Module> {
    #[allow(unused_mut)]
    let mut out: Vec<Module> = Vec::new();
    with_module! { out, "test-mark", deep_canvas_test_modules::registries::mark() }
    // Issue #202's test canvas module: an item kind of 0.20 ms of CPU.
    with_module! { out, "test-weight", deep_canvas_test_modules::weight::module() }
    // Issue #223's test canvas module: an item that builds a streams@1 table.
    with_module! { out, "test-swirl", deep_canvas_test_modules::swirl::module() }
    with_module! { out, "test-column-source", deep_canvas_test_modules::registries::columns() }
    // Issue #522's test canvas module: an item that fires a world's launch input.
    #[cfg(any(feature = "test-launch-module", feature = "test-launch-module-first"))]
    out.push(deep_canvas_test_modules::launch::module());
    // Issue #412's test canvas modules.
    with_module! { out, "test-preview", deep_canvas_test_modules::kinds::preview() }
    // Issue #1802's: the same module once it removed its preview kind, with a migration and without.
    with_module! { out, "test-preview-removed", deep_canvas_test_modules::kinds::preview_removed() }
    with_module! { out, "test-preview-removed-bare", deep_canvas_test_modules::kinds::preview_removed_bare() }
    with_module! { out, "test-cue", deep_canvas_test_modules::kinds::cue() }
    with_module! { out, "test-cue-span", deep_canvas_test_modules::kinds::cue_span() }
    with_module! { out, "test-ring-a", deep_canvas_test_modules::kinds::ring_a() }
    with_module! { out, "test-ring-b", deep_canvas_test_modules::kinds::ring_b() }
    with_module! { out, "test-sheet-wordy", deep_canvas_test_modules::kinds::wordy() }
    with_module! { out, "test-bare", deep_canvas_test_modules::described::bare() }
    with_module! { out, "test-rounded-restated", deep_canvas_test_modules::described::rounded_restated() }
    with_module! { out, "test-rounded", deep_canvas_test_modules::described::rounded() }
    with_module! { out, "test-rounded-copied", deep_canvas_test_modules::described::rounded_copied() }
    with_module! { out, "test-long-descriptions", deep_canvas_test_modules::described::long() }
    with_module! { out, "test-mark-dot-9", deep_canvas_test_modules::registries::mark_dot_9() }
    with_module! { out, "test-mark-no-planted", deep_canvas_test_modules::registries::mark_no_planted() }
    with_module! { out, "test-mark-no-since", deep_canvas_test_modules::registries::mark_no_since() }
    #[cfg(feature = "test-mark-dot-twice")]
    out.extend([
        deep_canvas_test_modules::registries::mark(),
        deep_canvas_test_modules::registries::mark_other(),
    ]);
    with_module! { out, "test-mark-binds-author", deep_canvas_test_modules::registries::mark_binds_author() }
    with_module! { out, "test-mark-schema-changed", deep_canvas_test_modules::registries::mark_schema_changed() }
    with_module! { out, "test-mark-v2", deep_canvas_test_modules::registries::mark_v2() }
    with_module! { out, "test-mode-closed", deep_canvas_test_modules::registries::mode_closed() }
    // Issue #2777's test canvas module: a kind whose field takes three words, unclosed or closed.
    with_module! { out, "test-tone-unclosed", deep_canvas_test_modules::tone::unclosed() }
    with_module! { out, "test-tone-closed", deep_canvas_test_modules::tone::closed() }
    with_module! { out, "test-mode-registry", deep_canvas_test_modules::registries::mode_registry() }
    with_module! { out, "test-mode-renumbered", deep_canvas_test_modules::registries::mode_renumbered() }
    with_module! { out, "test-fill-a", deep_canvas_test_modules::registries::fill_a() }
    #[cfg(all(feature = "test-fill-b", not(feature = "test-fill-b-part")))]
    out.push(deep_canvas_test_modules::registries::fill_b());
    with_module! { out, "test-fill-b-part", deep_canvas_test_modules::registries::fill_b_part() }
    with_module! { out, "test-fill-c", deep_canvas_test_modules::registries::fill_c() }
    with_module! { out, "test-gpustep", deep_canvas_test_modules::registries::gpustep() }
    with_module! { out, "test-gpustep-no-fixture", deep_canvas_test_modules::registries::gpustep_no_fixture() }
    with_module! { out, "test-gpustep-no-twin", deep_canvas_test_modules::registries::gpustep_no_twin() }
    with_module! { out, "test-rules-shared", deep_canvas_test_modules::registries::rules_shared() }
    with_module! { out, "test-rules-isolated", deep_canvas_test_modules::registries::rules_isolated() }
    with_module! { out, "test-registries-load", deep_canvas_test_modules::registries::load() }
    with_module! { out, "test-export-target", deep_canvas_test_modules::registries::export_raw() }
    with_module! { out, "test-export-target-self-read", deep_canvas_test_modules::registries::export_self_read() }
    out
}

/// The effects module of the planted layout `test-steps-in-effects`: it fills the op table's
/// base steps into `gpu.step@1`, which the core then leaves to it.
pub fn effects_with_base_steps() -> Module {
    let mut m = deep_canvas_effects::module::module();
    m.register = |r| {
        (deep_canvas_effects::module::module().register)(r);
        r.entries
            .extend(deep_canvas::registry::core_lists::base_steps());
    };
    m
}

/// The motion module of the planted layout `test-follow-stream-in-motion` (#225): it fills the
/// data module's `follow_stream` in `constraint@1` itself, so its interface digest changes.
#[cfg_attr(not(feature = "test-follow-stream-in-motion"), allow(dead_code))]
pub fn motion_filling_follow_stream() -> Module {
    let mut m = deep_canvas_motion::module::module();
    m.register = |r| {
        (deep_canvas_motion::module::module().register)(r);
        r.entry(
            "constraint@1",
            deep_canvas_marks::vector_field::FOLLOW,
            deep_canvas_marks::vector_field::entry(),
            "R6",
        );
    };
    m
}

/// The effects module of the planted layout `test-gpu-output-in-effects` (#485): it declares
/// `gpu.output@1` with today's outputs, which the core then leaves to it.
#[cfg_attr(not(feature = "test-gpu-output-in-effects"), allow(dead_code))]
pub fn effects_declaring_outputs() -> Module {
    let mut m = deep_canvas_effects::module::module();
    m.register = |r| {
        (deep_canvas_effects::module::module().register)(r);
        let (def, entries) = deep_canvas::registry::core_lists::gpu_output_registry();
        r.registry(def);
        r.entries.extend(entries);
    };
    m
}

/// #501: the writer of a test module's `export.target@1` entry, whose delivery is the frames'
/// BGRA8 rows, one after another, in one file (#157: the export appends each as it is drawn);
/// `None` for a target no test module writes.
pub(crate) fn write_export(target: &str, entry: &serde_json::Value) -> Option<serde_json::Value> {
    if !entry["writer"].as_str()?.starts_with("test.") {
        return None;
    }
    Some(serde_json::json!({"name": target, "writer": entry["writer"]}))
}

#[cfg(any(feature = "test-crash", feature = "test-crash-fixed"))]
pub fn crash(feature: &str) -> Module {
    use deep_canvas::{kinds::Entry, registry::Manifest};
    Module {
        manifest: Manifest {
            feature: feature.into(),
            ..Manifest::first("test.crash", &[], &[])
        },
        register: |r| {
            r.kind(Entry::first("test", "crash", Vec::new()), &[], "");
            r.expands("test.crash", |request| {
                if cfg!(feature = "test-crash") && request.id == "boom" {
                    std::process::abort();
                }
                if request.id == "stall" {
                    loop {
                        std::thread::park();
                    }
                }
                Ok(Default::default())
            });
        },
    }
}
