//! Issue #138: a release build embeds the conformance kit's ledger, named by `DEEP_KIT_LEDGER` at
//! build time, else the committed `kit-ledger.json`, so its seal can refuse every canvas module
//! the kit didn't pass. Issue #855: every build records its Cargo profile and toolchain, which
//! the `costs` call reports beside the coefficients it measures. Issue #1901: every build names
//! the digest of the sources it was built from. Issue #2892: each prebuilt player module set's
//! WebAssembly is stored as gzip once per build, by the web export's own compressor.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use ignore::gitignore::{Gitignore, GitignoreBuilder};
use sha2::{Digest, Sha256};

#[path = "src/export/gzip.rs"]
mod gzip;

fn main() {
    println!("cargo:rerun-if-env-changed=DEEP_KIT_LEDGER");
    let dir = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").expect("cargo sets it"));
    let ledger = std::env::var_os("DEEP_KIT_LEDGER")
        .map(PathBuf::from)
        .unwrap_or_else(|| dir.join("kit-ledger.json"));
    println!("cargo:rerun-if-changed={}", ledger.display());
    let text = std::fs::read_to_string(&ledger).unwrap_or_else(|_| "{}".into());
    let out =
        PathBuf::from(std::env::var("OUT_DIR").expect("cargo sets it")).join("kit-ledger.json");
    std::fs::write(out, text).expect("the ledger is written");

    let spikes = dir.join("../../spikes/302");
    println!("cargo:rerun-if-changed={}", spikes.display());
    let spike = spikes.join("record.json");
    let record = std::fs::read_to_string(&spike).unwrap_or_else(|_| "{}".into());
    let out =
        PathBuf::from(std::env::var("OUT_DIR").expect("cargo sets it")).join("look-spike.json");
    std::fs::write(out, record).expect("the look spike's record is written");

    // The profile's own name: Cargo builds `dev` into `debug` and every other profile into a
    // folder of its name, three levels above OUT_DIR (`<profile>/build/<package>/out`).
    let out_dir = PathBuf::from(std::env::var("OUT_DIR").expect("cargo sets it"));
    let folder = out_dir
        .ancestors()
        .nth(3)
        .and_then(|p| p.file_name())
        .and_then(|f| f.to_str())
        .unwrap_or("")
        .to_string();
    let profile = if folder == "debug" {
        "dev".into()
    } else {
        folder
    };
    println!("cargo:rustc-env=DEEP_PROFILE={profile}");
    let rustc = std::env::var("RUSTC").unwrap_or_else(|_| "rustc".into());
    let toolchain = std::process::Command::new(rustc)
        .arg("-V")
        .output()
        .ok()
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .map(|v| v.trim().to_string())
        .unwrap_or_default();
    println!("cargo:rustc-env=DEEP_TOOLCHAIN={toolchain}");
    println!("cargo:rustc-env=DEEP_SOURCE_DIGEST={}", source_digest(&dir));
    let mut features: Vec<String> = std::env::vars()
        .filter_map(|(name, _)| Some(name.strip_prefix("CARGO_FEATURE_")?.to_lowercase()))
        .filter(|f| f != "default" && f != "full")
        .collect();
    features.sort();
    println!("cargo:rustc-env=DEEP_FEATURES={}", features.join(","));
    stored_players(&dir, &out_dir);
}

/// Issue #2892: each of the player's module sets (crates/deep-player/web/dist) as the web bundle
/// stores it, `<set>.wasm.gz` in OUT_DIR, so no export spends its time deflating the player. Issue
/// #4076: each set's files are laid from the commit sets.json names and checked against their SHA-256
/// first; a set is deflated again only when its player or the compressor changed (the key beside it).
fn stored_players(manifest_dir: &Path, out_dir: &Path) {
    let root = manifest_dir.join("../..");
    let record = root.join("crates/deep-player/web/dist/sets.json");
    println!("cargo:rerun-if-changed={}", record.display());
    let text = std::fs::read_to_string(&record).expect("the player's sets.json is in the checkout");
    let record: serde_json::Value = serde_json::from_str(&text).expect("sets.json parses");
    for set in ["figure", "game2d", "full"] {
        let entry = &record["sets"][set];
        let laid = lay(&root, set, &entry["wasm"])
            .and_then(|wasm| lay(&root, set, &entry["glue"]).map(|_| wasm));
        let bytes = match laid {
            Ok(bytes) => bytes,
            Err(line) => {
                eprintln!("{line}");
                std::process::exit(1);
            }
        };
        let mut key = Sha256::new();
        key.update(include_str!("src/export/gzip.rs"));
        key.update(&bytes);
        let key = hex(key.finalize());
        let (stored, keyed) = (
            out_dir.join(format!("{set}.wasm.gz")),
            out_dir.join(format!("{set}.wasm.gz.key")),
        );
        if stored.exists() && std::fs::read_to_string(&keyed).ok().as_deref() == Some(&key) {
            continue;
        }
        std::fs::write(&stored, gzip::gzip(&bytes)).expect("the stored player is written");
        std::fs::write(&keyed, key).expect("its key is written");
    }
}

fn lay(root: &Path, set: &str, wasm: &serde_json::Value) -> Result<Vec<u8>, String> {
    let field = |name: &str| wasm[name].as_str().unwrap_or_default();
    let (path, named, commit) = (field("path"), field("sha256"), field("commit"));
    let file = root.join(path);
    println!("cargo:rerun-if-changed={}", file.display());
    if let Ok(found) = std::fs::read(&file) {
        let hash = hex(Sha256::digest(&found));
        if hash == named {
            return Ok(found);
        }
        if !git_holds(root, &found) {
            return Err(format!(
                "FAIL player set {set}: {path} holds sha256 {hash}, and sets.json names {named}"
            ));
        }
    }
    if commit.len() != 40 || !commit.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(format!(
            "FAIL player set {set}: sets.json names no commit that holds its bytes"
        ));
    }
    let Some(bytes) = git(
        root,
        &["cat-file", "blob", &format!("{commit}:{path}")],
        None,
    ) else {
        return Err(format!("BLOCKED player set {set}: the bytes sets.json names (sha256 {named}, commit {commit}) aren't in this repository; fetch them with git fetch origin refs/player/{set}:refs/player/{set}"));
    };
    let hash = hex(Sha256::digest(&bytes));
    if hash != named {
        return Err(format!("FAIL player set {set}: commit {commit} holds {path} with sha256 {hash}, and sets.json names {named}"));
    }
    let mut fresh = file.clone().into_os_string();
    fresh.push(format!(".laying-{}", std::process::id()));
    let fresh = PathBuf::from(fresh);
    std::fs::write(&fresh, &bytes).expect("the laid player is written");
    let when = git(root, &["show", "-s", "--format=%ct", commit], None)
        .and_then(|out| String::from_utf8(out).ok()?.trim().parse::<u64>().ok())
        .map(|secs| std::time::UNIX_EPOCH + std::time::Duration::from_secs(secs));
    if let Some(when) = when {
        std::fs::File::options()
            .write(true)
            .open(&fresh)
            .and_then(|f| f.set_modified(when))
            .expect("the laid player takes its commit's time");
    }
    std::fs::rename(&fresh, &file).expect("the laid player is in place");
    Ok(bytes)
}

fn git_holds(root: &Path, bytes: &[u8]) -> bool {
    git(root, &["hash-object", "--stdin"], Some(bytes))
        .and_then(|out| String::from_utf8(out).ok())
        .is_some_and(|id| git(root, &["cat-file", "-e", id.trim()], None).is_some())
}

fn git(root: &Path, args: &[&str], input: Option<&[u8]>) -> Option<Vec<u8>> {
    use std::io::Write;
    use std::process::{Command, Stdio};
    let mut command = Command::new("git");
    command.current_dir(root).args(args).stderr(Stdio::null());
    for name in [
        "GIT_DIR",
        "GIT_WORK_TREE",
        "GIT_INDEX_FILE",
        "GIT_OBJECT_DIRECTORY",
        "GIT_ALTERNATE_OBJECT_DIRECTORIES",
        "GIT_COMMON_DIR",
    ] {
        command.env_remove(name);
    }
    command.stdin(if input.is_some() {
        Stdio::piped()
    } else {
        Stdio::null()
    });
    let mut child = command.stdout(Stdio::piped()).spawn().ok()?;
    if let Some(input) = input {
        child.stdin.take()?.write_all(input).ok()?;
    }
    let out = child.wait_with_output().ok()?;
    out.status.success().then_some(out.stdout)
}

fn hex(bytes: impl AsRef<[u8]>) -> String {
    bytes.as_ref().iter().map(|b| format!("{b:02x}")).collect()
}

/// Issue #1901: the build the machine fingerprint names: SHA-256 over the sources of the canvas
/// core, its modules and every other workspace crate this binary is built from (this crate and
/// its path dependencies, transitively, each folder whole but hidden entries and what the
/// workspace's `.gitignore` names), and the workspace's `Cargo.lock`, each file by its path and
/// its bytes. A rebuild from changed sources is another build; one from the same sources is the
/// same build. Issue #3299: the script reruns when one of those files changes or goes, never for
/// a file it doesn't read, so the module a panel load writes into a panel folder rebuilds nothing.
/// Cargo watches a folder only whole, ignored files and all, so a file added where no file it
/// reads names it (a crate's new `build.rs`, which cargo finds by itself) reruns the script only
/// with the next change to one it reads; until then the binary carries the digest it had.
fn source_digest(manifest_dir: &Path) -> String {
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

/// The workspace crates a manifest names by `path = "../<crate>"`.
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
