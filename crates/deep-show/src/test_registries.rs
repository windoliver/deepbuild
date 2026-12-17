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
    #[cfg(feature = "test-data-ladder-kind")]
    for m in out.iter_mut() {
        if m.manifest.name == "data" {
            m.register = |r| {
                (deep_canvas_marks::modules::data().register)(r);
                r.kind(unused_kind("data"), &[], "");
            };
        }
    }
    #[cfg(feature = "test-cells-ladder-kind")]
    for m in out.iter_mut() {
        if m.manifest.name == "cells" {
            m.register = |r| {
                (deep_canvas_cells::module::module().register)(r);
                r.kind(unused_kind("cells"), &[], "");
            };
        }
    }
    #[cfg(feature = "test-media-ladder-kind")]
    for m in out.iter_mut() {
        if m.manifest.name == "media" {
            m.register = |r| {
                (deep_canvas_media::module::module().register)(r);
                r.kind(unused_kind("media"), &[], "");
            };
        }
    }
    #[cfg(feature = "test-motion-ladder-kind")]
    for m in out.iter_mut() {
        if m.manifest.name == "motion" {
            m.register = |r| {
                (deep_canvas_motion::module::module().register)(r);
                let version = deep_canvas::kinds::Version {
                    major: 1,
                    minor: 0,
                    params: Vec::new(),
                };
                let entry = deep_canvas::kinds::Entry {
                    family: "motion",
                    name: "unused",
                    versions: vec![version],
                    migrations: Vec::new(),
                };
                r.kind(entry, &[], "");
            };
        }
    }
    #[cfg(feature = "test-physics-ladder-kind")]
    for m in out.iter_mut() {
        if m.manifest.name == "physics" {
            m.register = |r| {
                (crate::physics::module()
                    .expect("the shipped physics module")
                    .register)(r);
                let version = deep_canvas::kinds::Version {
                    major: 1,
                    minor: 0,
                    params: Vec::new(),
                };
                let entry = deep_canvas::kinds::Entry {
                    family: "physics",
                    name: "unused",
                    versions: vec![version],
                    migrations: Vec::new(),
                };
                r.kind(entry, &[], "");
            };
        }
    }
    #[cfg(feature = "test-effects-ladder-kind")]
    for m in out.iter_mut() {
        if m.manifest.name == "effects" {
            m.register = |r| {
                (deep_canvas_effects::module::module().register)(r);
                let version = deep_canvas::kinds::Version {
                    major: 1,
                    minor: 0,
                    params: Vec::new(),
                };
                let entry = deep_canvas::kinds::Entry {
                    family: "effects",
                    name: "unused",
                    versions: vec![version],
                    migrations: Vec::new(),
                };
                r.kind(entry, &[], "");
            };
        }
    }
    #[cfg(feature = "test-net-ladder-kind")]
    for m in out.iter_mut() {
        if m.manifest.name == "net" {
            m.register = |r| {
                (deep_net::kind::module().register)(r);
                let version = deep_canvas::kinds::Version {
                    major: 1,
                    minor: 0,
                    params: Vec::new(),
                };
                let entry = deep_canvas::kinds::Entry {
                    family: "net",
                    name: "unused",
                    versions: vec![version],
                    migrations: Vec::new(),
                };
                r.kind(entry, &[], "");
            };
        }
    }
    #[cfg(feature = "test-scene3d-ladder-kind")]
    for m in out.iter_mut() {
        if m.manifest.name == "scene3d" {
            m.register = |r| {
                (deep_canvas_scene3d::module::module().register)(r);
                r.kind(unused_kind("scene3d"), &[], "");
            };
        }
    }
    out.extend(modules());
}

#[cfg(any(
    feature = "test-data-ladder-kind",
    feature = "test-cells-ladder-kind",
    feature = "test-media-ladder-kind",
    feature = "test-scene3d-ladder-kind"
))]
fn unused_kind(family: &'static str) -> deep_canvas::kinds::Entry {
    let version = deep_canvas::kinds::Version {
        major: 1,
        minor: 0,
        params: Vec::new(),
    };
    deep_canvas::kinds::Entry {
        family,
        name: "unused",
        versions: vec![version],
        migrations: Vec::new(),
    }
}

/// The test canvas modules this build holds.
#[allow(clippy::vec_init_then_push)]
fn modules() -> Vec<Module> {
    #[allow(unused_mut)]
    let mut out: Vec<Module> = Vec::new();
    #[cfg(feature = "test-mark")]
    out.push(deep_canvas_test_modules::registries::mark());
    // Issue #202's test canvas module: an item kind of 0.20 ms of CPU.
    #[cfg(feature = "test-weight")]
    out.push(deep_canvas_test_modules::weight::module());
    // Issue #223's test canvas module: an item that builds a streams@1 table.
    #[cfg(feature = "test-swirl")]
    out.push(deep_canvas_test_modules::swirl::module());
    #[cfg(feature = "test-column-source")]
    out.push(deep_canvas_test_modules::registries::columns());
    // Issue #522's test canvas module: an item that fires a world's launch input.
    #[cfg(any(feature = "test-launch-module", feature = "test-launch-module-first"))]
    out.push(deep_canvas_test_modules::launch::module());
    // Issue #412's test canvas modules.
    #[cfg(feature = "test-preview")]
    out.push(deep_canvas_test_modules::kinds::preview());
    // Issue #1802's: the same module once it removed its preview kind, with a migration and without.
    #[cfg(feature = "test-preview-removed")]
    out.push(deep_canvas_test_modules::kinds::preview_removed());
    #[cfg(feature = "test-preview-removed-bare")]
    out.push(deep_canvas_test_modules::kinds::preview_removed_bare());
    #[cfg(feature = "test-cue")]
    out.push(deep_canvas_test_modules::kinds::cue());
    #[cfg(feature = "test-cue-span")]
    out.push(deep_canvas_test_modules::kinds::cue_span());
    #[cfg(feature = "test-ring-a")]
    out.push(deep_canvas_test_modules::kinds::ring_a());
    #[cfg(feature = "test-ring-b")]
    out.push(deep_canvas_test_modules::kinds::ring_b());
    #[cfg(feature = "test-sheet-wordy")]
    out.push(deep_canvas_test_modules::kinds::wordy());
    #[cfg(feature = "test-bare")]
    out.push(deep_canvas_test_modules::described::bare());
    #[cfg(feature = "test-rounded-restated")]
    out.push(deep_canvas_test_modules::described::rounded_restated());
    #[cfg(feature = "test-rounded")]
    out.push(deep_canvas_test_modules::described::rounded());
    #[cfg(feature = "test-rounded-copied")]
    out.push(deep_canvas_test_modules::described::rounded_copied());
    #[cfg(feature = "test-long-descriptions")]
    out.push(deep_canvas_test_modules::described::long());
    #[cfg(feature = "test-mark-dot-9")]
    out.push(deep_canvas_test_modules::registries::mark_dot_9());
    #[cfg(feature = "test-mark-no-planted")]
    out.push(deep_canvas_test_modules::registries::mark_no_planted());
    #[cfg(feature = "test-mark-no-since")]
    out.push(deep_canvas_test_modules::registries::mark_no_since());
    #[cfg(feature = "test-mark-dot-twice")]
    out.extend([
        deep_canvas_test_modules::registries::mark(),
        deep_canvas_test_modules::registries::mark_other(),
    ]);
    #[cfg(feature = "test-mark-binds-author")]
    out.push(deep_canvas_test_modules::registries::mark_binds_author());
    #[cfg(feature = "test-mark-schema-changed")]
    out.push(deep_canvas_test_modules::registries::mark_schema_changed());
    #[cfg(feature = "test-mark-v2")]
    out.push(deep_canvas_test_modules::registries::mark_v2());
    #[cfg(feature = "test-mode-closed")]
    out.push(deep_canvas_test_modules::registries::mode_closed());
    // Issue #2777's test canvas module: a kind whose field takes three words, unclosed or closed.
    #[cfg(feature = "test-tone-unclosed")]
    out.push(deep_canvas_test_modules::tone::unclosed());
    #[cfg(feature = "test-tone-closed")]
    out.push(deep_canvas_test_modules::tone::closed());
    #[cfg(feature = "test-mode-registry")]
    out.push(deep_canvas_test_modules::registries::mode_registry());
    #[cfg(feature = "test-mode-renumbered")]
    out.push(deep_canvas_test_modules::registries::mode_renumbered());
    #[cfg(feature = "test-fill-a")]
    out.push(deep_canvas_test_modules::registries::fill_a());
    #[cfg(all(feature = "test-fill-b", not(feature = "test-fill-b-part")))]
    out.push(deep_canvas_test_modules::registries::fill_b());
    #[cfg(feature = "test-fill-b-part")]
    out.push(deep_canvas_test_modules::registries::fill_b_part());
    #[cfg(feature = "test-fill-c")]
    out.push(deep_canvas_test_modules::registries::fill_c());
    #[cfg(feature = "test-gpustep")]
    out.push(deep_canvas_test_modules::registries::gpustep());
    #[cfg(feature = "test-gpustep-no-fixture")]
    out.push(deep_canvas_test_modules::registries::gpustep_no_fixture());
    #[cfg(feature = "test-gpustep-no-twin")]
    out.push(deep_canvas_test_modules::registries::gpustep_no_twin());
    #[cfg(feature = "test-rules-shared")]
    out.push(deep_canvas_test_modules::registries::rules_shared());
    #[cfg(feature = "test-rules-isolated")]
    out.push(deep_canvas_test_modules::registries::rules_isolated());
    #[cfg(feature = "test-registries-load")]
    out.push(deep_canvas_test_modules::registries::load());
    #[cfg(feature = "test-export-target")]
    out.push(deep_canvas_test_modules::registries::export_raw());
    #[cfg(feature = "test-export-target-self-read")]
    out.push(deep_canvas_test_modules::registries::export_self_read());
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
