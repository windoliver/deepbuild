//! The evidence store's files by hash (`packages/evidence`: `<first 2 hex>/<other 62 hex>` under
//! its root), as render-back keeps a revision's issues and snapshots, and reads an image's asset.

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

pub use deep_canvas::canon::sha256_hex;
use deep_canvas::document::Issue;
use serde_json::Value;

use crate::extended::{hashes, texts};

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

fn holds_words(path: &str) -> bool {
    let Some((_, field)) = path.rsplit_once("/params/") else {
        return false;
    };
    let mut steps = field.split('/');
    match steps.next() {
        Some("text" | "alt") => true,
        Some("columns") => steps.next() != Some("asset"),
        _ => false,
    }
}

fn takes(doc: &Value) -> impl Iterator<Item = (String, String, String)> + '_ {
    let mut named = Vec::new();
    texts(&doc["script"], &mut named);
    texts(&doc["strips"], &mut named);
    hashes(doc, true).into_iter().filter(move |(_, path, sha)| {
        let record = path.strip_prefix("assets/");
        let record = record.and_then(|rest| rest.strip_suffix("/sha256"));
        record.is_some_and(|name| named.contains(&name) || named.contains(&sha.as_str()))
    })
}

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
        let before: BTreeSet<String> = (hashes(before, true).into_iter())
            .map(|(_, _, sha)| sha)
            .collect();
        let newly = |sha: &String| !before.contains(sha) && !has(root, sha);
        if !hashes(doc, true).iter().any(|(_, _, sha)| newly(sha)) {
            return Vec::new();
        }
        let what = "the evidence store holds no file with this sha256 (files named only inside another file are not checked)";
        let mut drawn = hashes(doc, false);
        drawn.extend(takes(doc));
        let shipped = |path: &str, sha: &str| {
            let record = path.strip_prefix("assets/");
            let look = record.and_then(|rest| rest.strip_suffix("/sha256"));
            look.is_some_and(|id| {
                let installed = || crate::kinds::installed_look(id);
                self.stored_or_installed(sha, installed).is_ok()
            })
        };
        let mut told = BTreeSet::new();
        drawn
            .into_iter()
            .filter(|(_, path, sha)| !holds_words(path) && newly(sha) && told.insert(path.clone()))
            .filter(|(_, path, sha)| !shipped(path, sha) && !crate::maps::embedded(doc, sha, root))
            .map(|(item, path, sha)| match item.as_str() {
                "" => Issue::envelope("asset_missing", path, Value::from(sha), what),
                item => Issue::error("asset_missing", item, path, Value::from(sha), what),
            })
            .collect()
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
