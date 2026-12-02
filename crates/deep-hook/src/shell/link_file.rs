use std::fs;
use std::path::Path;

#[cfg(unix)]
pub(super) fn id(_at: &Path, meta: &fs::Metadata) -> (u64, u64) {
    use std::os::unix::fs::MetadataExt;
    (meta.dev(), meta.ino())
}

#[cfg(windows)]
pub(super) fn id(at: &Path, _meta: &fs::Metadata) -> (u64, u64) {
    use std::hash::{Hash, Hasher};
    let mut name = std::collections::hash_map::DefaultHasher::new();
    at.file_name()
        .map(|name| name.to_string_lossy().to_lowercase())
        .hash(&mut name);
    (0, name.finish())
}
