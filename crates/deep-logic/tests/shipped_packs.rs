use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use deep_canvas::document::packs::{digest, manifest_of};

#[test]
fn the_shipped_list_holds_the_digest_of_each_pack_under_packs_that_fills_a_registry() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packs");
    let mut found = BTreeMap::new();
    for folder in fs::read_dir(&root).expect("packs/").flatten() {
        let dir = folder.path();
        let Ok(text) = fs::read_to_string(dir.join("pack.json")) else {
            continue;
        };
        let written: serde_json::Value = serde_json::from_str(&text).expect("pack.json");
        if written.get("entries").is_none() {
            continue;
        }
        let id = format!("deepbuild/{}", written["name"].as_str().expect("a name"));
        let manifest = manifest_of(&id, &|file| {
            fs::read(dir.join(file)).map_err(|e| e.to_string())
        })
        .expect("the pack's files");
        let version = written["version"].as_str().expect("a version");
        found.insert(format!("{id}@{version}"), digest(&manifest));
    }
    let listed = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../deep-canvas/src/document/packs/shipped.json");
    if std::env::var_os("DEEP_SHIPPED_WRITE").is_some() {
        let text = serde_json::to_string_pretty(&found).expect("a list");
        fs::write(&listed, format!("{text}\n")).expect("shipped.json");
    }
    let held: BTreeMap<String, String> =
        serde_json::from_str(&fs::read_to_string(&listed).expect("shipped.json")).expect("a list");
    assert_eq!(
        held, found,
        "shipped.json is stale: run this test once with DEEP_SHIPPED_WRITE=1 after a first-party pack changes"
    );
}
