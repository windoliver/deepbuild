use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::process::Command;

use ignore::gitignore::{Gitignore, GitignoreBuilder};
use sha2::{Digest, Sha256};

pub fn fingerprint(manifest_dir: &Path) -> String {
    let rustc = std::env::var("RUSTC").unwrap_or_else(|_| "rustc".into());
    let toolchain = Command::new(rustc)
        .arg("-V")
        .output()
        .ok()
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .map(|v| v.trim().to_string())
        .unwrap_or_default();
    let target = std::env::var("TARGET").unwrap_or_default();
    let mut features: Vec<String> = std::env::vars()
        .filter_map(|(name, _)| Some(name.strip_prefix("CARGO_FEATURE_")?.to_lowercase()))
        .collect();
    features.sort();
    let mut hash = Sha256::new();
    for part in [
        source_digest(manifest_dir),
        toolchain,
        target,
        features.join(","),
    ] {
        hash.update((part.len() as u64).to_le_bytes());
        hash.update(part.as_bytes());
    }
    hex(hash.finalize())
}

pub fn source_digest(manifest_dir: &Path) -> String {
    let crates = manifest_dir.parent().expect("a crate sits in crates/");
    let root = crates.parent().expect("crates/ sits in the workspace");
    let mut seen = BTreeSet::new();
    let mut stack = vec![manifest_dir.file_name().expect("named").to_owned()];
    while let Some(name) = stack.pop() {
        if !seen.insert(name.clone()) {
            continue;
        }
        let toml = std::fs::read_to_string(crates.join(&name).join("Cargo.toml"));
        stack.extend(path_dependencies(&toml.unwrap_or_default()).map(Into::into));
    }
    let rules = root.join(".gitignore");
    let mut ignore = GitignoreBuilder::new(root);
    if let Some(error) = ignore.add(&rules) {
        panic!("the workspace's .gitignore is read: {error}");
    }
    let ignore = ignore.build().expect("the workspace's .gitignore parses");
    let mut files = vec![rules, root.join("Cargo.lock")];
    for name in &seen {
        walk(&crates.join(name), &ignore, &mut files);
    }
    files.sort();
    let mut hash = Sha256::new();
    for file in &files {
        println!("cargo:rerun-if-changed={}", file.display());
        let at = file.strip_prefix(root).unwrap_or(file).to_string_lossy();
        let bytes = std::fs::read(file).unwrap_or_default();
        for part in [at.as_bytes(), &bytes] {
            hash.update((part.len() as u64).to_le_bytes());
            hash.update(part);
        }
    }
    hex(hash.finalize())
}

fn path_dependencies(toml: &str) -> impl Iterator<Item = &str> {
    toml.lines().filter_map(|line| {
        let rest = line.split("path = \"../").nth(1)?;
        let name = &rest[..rest.find('"')?];
        (!name.contains('/')).then_some(name)
    })
}

fn walk(folder: &Path, ignore: &Gitignore, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(folder) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let dir = path.is_dir();
        if entry.file_name().to_string_lossy().starts_with('.')
            || ignore.matched(&path, dir).is_ignore()
        {
            continue;
        }
        if dir {
            walk(&path, ignore, out);
        } else {
            out.push(path);
        }
    }
}

fn hex(bytes: impl AsRef<[u8]>) -> String {
    bytes.as_ref().iter().map(|b| format!("{b:02x}")).collect()
}
