//! The evidence store's files by hash (`packages/evidence`: `<first 2 hex>/<other 62 hex>` under
//! its root), as render-back keeps a revision's issues and snapshots, and reads an image's asset.

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

pub use deep_canvas::canon::sha256_hex;
use deep_canvas::document::packs::resolve;
use deep_canvas::document::Issue;
use serde_json::Value;

use crate::extended::{drawn_from, files_that_must_be_stored, is_given_as_words, records_by_hash};

pub(crate) fn file_of(root: &Path, sha: &str) -> PathBuf {
    root.join(&sha[..2]).join(&sha[2..])
}

/// Keeps `bytes` by their SHA-256, written whole before it is named: a temporary file renamed.
static OWN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

pub(crate) fn own(name: &str) -> String {
    let n = OWN.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    format!("{name}-{}-{n}", std::process::id())
}

pub fn put(root: &Path, bytes: &[u8]) -> std::io::Result<String> {
    let sha = sha256_hex(bytes);
    let path = file_of(root, &sha);
    if fs::read(&path).is_ok_and(|found| found == bytes) {
        return Ok(sha);
    }
    let dir = path.parent().expect("a hash's file has a folder");
    fs::create_dir_all(dir)?;
    let temp = dir.join(format!(".tmp-{}-{}", own("put"), &sha[..16]));
    fs::write(&temp, bytes)?;
    fs::rename(&temp, &path)?;
    Ok(sha)
}

pub fn keep_pictures(root: &Path, kind: &str, rows: &mut [serde_json::Value]) {
    use deep_canvas_scene3d::building::plan;
    let names: &[&str] = if kind == plan::KIND {
        &plan::PICTURES
    } else {
        &[]
    };
    for row in rows {
        for name in names {
            let png = row
                .get(*name)
                .and_then(serde_json::Value::as_str)
                .and_then(deep_canvas::base64::decode)
                .and_then(|png| image::load_from_memory(&png).ok())
                .map(|png| png.to_rgb8());
            if let Some(png) = png {
                let mut bytes = Vec::new();
                let written = png.write_to(
                    &mut std::io::Cursor::new(&mut bytes),
                    image::ImageFormat::Png,
                );
                row[*name] = match written {
                    Ok(()) => put(root, &bytes).map_or(serde_json::Value::Null, |sha| sha.into()),
                    Err(_) => serde_json::Value::Null,
                };
            }
        }
    }
}

pub(crate) fn named<'a>(value: &'a Value, into: &mut impl Extend<&'a str>) {
    match value {
        Value::String(s) if s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()) => {
            into.extend([s.as_str()])
        }
        Value::Array(list) => list.iter().for_each(|v| named(v, into)),
        Value::Object(map) => map.values().for_each(|v| named(v, into)),
        _ => {}
    }
}

/// Whether bytes are kept under `sha` (#1172), unread.
pub fn has(root: &Path, sha: &str) -> bool {
    deep_canvas::stored::is_name(sha) && file_of(root, sha).exists()
}

/// The bytes kept under `sha`, if they are there and still match it.
pub fn read(root: &Path, sha: &str) -> Option<Vec<u8>> {
    checked(root, sha).ok()
}

pub(crate) fn checked(root: &Path, sha: &str) -> Result<Vec<u8>, deep_canvas::stored::Unread> {
    deep_canvas::stored::read(sha, |name| fs::read(file_of(root, name)).ok())
}

pub const CHECK_REFUSES_INDEXED_DRIVER_TARGETS: &str = "check_refuses_indexed_driver_targets";
pub const READ_REFUSES_EVERY_NAME: &str = "read_refuses_every_name";
pub const PLANTED: [&str; 2] = [
    CHECK_REFUSES_INDEXED_DRIVER_TARGETS,
    READ_REFUSES_EVERY_NAME,
];

impl crate::hub::Hub<'_> {
    pub(crate) fn planted_as(&self, name: &str) -> bool {
        self.scenario.module_planted.as_deref() == Some(name)
    }

    pub(crate) fn stored(&self, sha: &str) -> Result<Vec<u8>, deep_canvas::stored::Unread> {
        self.stored_or_installed(sha, || None)
    }

    pub(crate) fn stored_or_installed(
        &self,
        sha: &str,
        installed: impl FnOnce() -> Option<Vec<u8>>,
    ) -> Result<Vec<u8>, deep_canvas::stored::Unread> {
        if self.planted_as(READ_REFUSES_EVERY_NAME) {
            return Err(deep_canvas::stored::Unread::Missing);
        }
        deep_canvas::stored::read(sha, |name| {
            match fs::read(file_of(&self.scenario.evidence, name)) {
                Ok(bytes) => Some(bytes),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => installed(),
                Err(_) => None,
            }
        })
    }

    pub(crate) fn newly_missing(&self, id: &str, doc: &Value) -> Vec<Issue> {
        let root = &self.scenario.evidence;
        let held = self.closures.held_to_files.get() && !root.as_os_str().is_empty();
        let Some(before) = self.current(id).filter(|_| held).map(|row| &row.doc) else {
            return Vec::new();
        };
        let all_named = |doc: &Value| -> BTreeSet<String> {
            let by_hash = files_that_must_be_stored(doc).into_iter();
            let by_hash = by_hash.map(|(_, sha)| sha);
            by_hash
                .chain(records_by_hash(doc).map(|(_, sha)| sha.to_string()))
                .collect()
        };
        let known = all_named(before);
        let mut missing = all_named(doc);
        missing.retain(|sha| !known.contains(sha) && read(root, sha).is_none());
        if missing.is_empty() {
            return Vec::new();
        }
        let gone = records_by_hash(doc).filter(|(_, sha)| missing.contains(*sha));
        let packs = resolve(doc, &self.packs, None, &mut Vec::new());
        let drawn = drawn_from(doc, gone.collect(), &packs).into_iter();
        let mut named: Vec<(String, String)> = drawn
            .filter(|(name, sha)| {
                let installed = || crate::kinds::installed_look(name);
                self.stored_or_installed(sha, installed).is_err()
            })
            .map(|(name, sha)| (format!("assets/{name}/sha256"), sha.to_string()))
            .collect();
        for (_, sha) in records_by_hash(doc) {
            missing.remove(sha);
        }
        let by_hash = files_that_must_be_stored(doc).into_iter();
        let by_hash = by_hash.filter(|(path, _)| !is_given_as_words(doc, path, &packs));
        named.extend(by_hash.filter(|(_, sha)| missing.remove(sha)));
        let what = "the evidence store holds no whole file with this sha256 (files named only inside another file are not checked)";
        named.retain(|(_, sha)| !crate::maps::embedded(doc, sha, root));
        let issues = named.into_iter().map(|(path, sha)| {
            let item = path
                .strip_prefix("items/")
                .and_then(|p| p.split('/').next());
            match item.map(str::to_string) {
                Some(item) => Issue::error("asset_missing", &item, path, Value::from(sha), what),
                None => Issue::envelope("asset_missing", path, Value::from(sha), what),
            }
        });
        issues.collect()
    }

    pub(crate) fn tables_store(&self) -> Option<&Path> {
        (!self.planted_as(READ_REFUSES_EVERY_NAME)).then_some(self.scenario.evidence.as_path())
    }

    pub(crate) fn plant_indexed_targets(
        &self,
        doc: &serde_json::Value,
        issues: &mut Vec<deep_canvas::document::Issue>,
    ) {
        if !self.planted_as(CHECK_REFUSES_INDEXED_DRIVER_TARGETS) {
            return;
        }
        let drivers = doc.get("drivers").and_then(serde_json::Value::as_object);
        for (id, driver) in drivers.into_iter().flatten() {
            let Some(target) = driver.get("target").and_then(serde_json::Value::as_str) else {
                continue;
            };
            if target.split('/').any(|step| step.parse::<usize>().is_ok()) {
                issues.push(deep_canvas::document::Issue::error(
                    "ref_unresolved",
                    id,
                    format!("drivers/{id}/target"),
                    serde_json::json!(target),
                    "an indexed driver target",
                ));
            }
        }
    }
}
