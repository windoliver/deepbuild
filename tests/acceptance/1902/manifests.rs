use std::collections::{BTreeMap, BTreeSet};
use std::process::Command;

use deep_canvas::registry::Module;
use serde_json::Value;

fn module_crates_with_their_modules() -> Vec<(&'static str, Vec<Module>)> {
    vec![
        (
            "deep-canvas-marks",
            vec![
                deep_canvas_marks::modules::text(),
                deep_canvas_marks::modules::look(),
                deep_canvas_marks::modules::marks2d(),
                deep_canvas_marks::modules::data(),
            ],
        ),
        ("deep-canvas-graph", vec![deep_canvas_graph::module::module()]),
        ("deep-canvas-record", vec![deep_canvas_record::module::module()]),
        ("deep-canvas-sheet", vec![deep_canvas_sheet::module::module()]),
        ("deep-canvas-motion", vec![deep_canvas_motion::module::module()]),
        ("deep-canvas-cells", vec![deep_canvas_cells::module::module()]),
        (
            "deep-canvas-scene3d",
            vec![
                deep_canvas_scene3d::module::module(),
                deep_canvas_scene3d::building::module(),
            ],
        ),
        ("deep-canvas-effects", vec![deep_canvas_effects::module::module()]),
        ("deep-canvas-vector", vec![deep_canvas_vector::module::module()]),
        ("deep-canvas-loop", vec![deep_canvas_loop::module()]),
        ("deep-canvas-media", vec![deep_canvas_media::module::module()]),
        ("deep-canvas-input", vec![deep_canvas_input::module::module()]),
        ("deep-canvas-export", vec![deep_canvas_export::module::module()]),
        (
            "deep-canvas-physics",
            vec![deep_canvas_physics::module::module(
                &deep_physics_rapier::build(),
            )],
        ),
        ("deep-canvas-popup", vec![deep_canvas_popup::module::module()]),
        ("deep-canvas-sandbox", vec![deep_canvas_sandbox::module::module()]),
        ("deep-logic", vec![deep_logic::module::module()]),
        ("deep-net", vec![deep_net::kind::module()]),
    ]
}

fn linked_crates_by_package() -> BTreeMap<String, BTreeSet<String>> {
    let cargo = std::env::var("CARGO").unwrap_or_else(|_| "cargo".into());
    let out = Command::new(cargo)
        .args(["metadata", "--no-deps", "--offline", "--format-version", "1"])
        .current_dir(env!("CARGO_MANIFEST_DIR"))
        .output()
        .expect("cargo metadata runs");
    assert!(
        out.status.success(),
        "cargo metadata failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    let meta: Value = serde_json::from_slice(&out.stdout).expect("cargo metadata prints JSON");
    meta["packages"]
        .as_array()
        .expect("a package list")
        .iter()
        .map(|p| {
            let linked = p["dependencies"]
                .as_array()
                .expect("a dependency list")
                .iter()
                .filter(|d| d["kind"].is_null())
                .filter_map(|d| d["name"].as_str().map(String::from))
                .collect();
            (p["name"].as_str().expect("a package name").to_string(), linked)
        })
        .collect()
}

fn modules_named_through(
    module: &str,
    depends_on: &BTreeMap<String, BTreeSet<String>>,
) -> BTreeSet<String> {
    let mut named = BTreeSet::new();
    let mut next = vec![module.to_string()];
    while let Some(m) = next.pop() {
        for d in depends_on.get(&m).into_iter().flatten() {
            if named.insert(d.clone()) {
                next.push(d.clone());
            }
        }
    }
    named
}

fn links_no_manifest_names() -> Vec<String> {
    let crates = module_crates_with_their_modules();
    let linked = linked_crates_by_package();
    let built: BTreeMap<&str, Vec<String>> = crates
        .iter()
        .map(|(c, ms)| (*c, ms.iter().map(|m| m.manifest.name.clone()).collect()))
        .collect();
    let depends_on: BTreeMap<String, BTreeSet<String>> = crates
        .iter()
        .flat_map(|(_, ms)| ms.iter())
        .map(|m| {
            (
                m.manifest.name.clone(),
                m.manifest.depends_on.keys().cloned().collect(),
            )
        })
        .collect();
    let mut faults = Vec::new();
    for (krate, modules) in &crates {
        let links = linked
            .get(*krate)
            .unwrap_or_else(|| panic!("cargo metadata lists no package {krate}"));
        for other in links.iter().filter(|l| l.as_str() != *krate) {
            let Some(theirs) = built.get(other.as_str()) else {
                continue;
            };
            for m in modules {
                let named = modules_named_through(&m.manifest.name, &depends_on);
                if !theirs.iter().any(|t| named.contains(t)) {
                    faults.push(format!(
                        "{} ({krate}) links {other}, and its manifest names none of {other}'s modules ({})",
                        m.manifest.name,
                        theirs.join(", ")
                    ));
                }
            }
        }
    }
    faults
}

#[test]
fn every_module_manifest_names_a_module_of_each_module_crate_its_crate_links() {
    let faults = links_no_manifest_names();
    assert!(
        faults.is_empty(),
        "the crate graph and the module manifests disagree:\n{}",
        faults.join("\n")
    );
}
