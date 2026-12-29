use std::path::{Path, PathBuf};

fn files_under(dir: &Path, into: &mut Vec<PathBuf>) {
    let mut entries: Vec<PathBuf> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .collect();
    entries.sort();
    for entry in entries {
        if entry.is_dir() {
            files_under(&entry, into);
        } else {
            into.push(entry);
        }
    }
}

fn sources(dir: &Path) -> String {
    let crates = dir.parent().expect("a crate sits in crates/");
    let mut seen = std::collections::BTreeSet::new();
    let mut stack = vec![dir.to_path_buf()];
    while let Some(at) = stack.pop() {
        let Ok(toml) = std::fs::read_to_string(at.join("Cargo.toml")) else {
            continue;
        };
        if !seen.insert(at.clone()) {
            continue;
        }
        stack.extend(toml.lines().filter_map(|l| {
            let rest = l.split("path = \"../").nth(1)?;
            let name = &rest[..rest.find('"')?];
            (!name.contains('/')).then(|| crates.join(name))
        }));
    }
    let root = crates.parent().expect("crates/ sits in the workspace");
    let mut files = vec![root.join("Cargo.lock")];
    println!("cargo:rerun-if-changed={}", files[0].display());
    for at in &seen {
        println!("cargo:rerun-if-changed={}", at.join("src").display());
        println!("cargo:rerun-if-changed={}", at.join("Cargo.toml").display());
        files.push(at.join("Cargo.toml"));
        files_under(&at.join("src"), &mut files);
    }
    let digest = files.iter().fold(0xcbf2_9ce4_8422_2325u64, |d, file| {
        let name = file
            .strip_prefix(root)
            .unwrap_or(file.as_path())
            .to_string_lossy();
        let bytes = std::fs::read(file).unwrap_or_default();
        name.bytes()
            .chain(bytes)
            .fold(d, |d, b| (d ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3))
    });
    let target = std::env::var("TARGET").unwrap_or_default();
    let rustc = std::process::Command::new(std::env::var("RUSTC").unwrap_or_default())
        .arg("-V")
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default();
    format!("{digest:016x};{target};{rustc}")
}

fn main() {
    let dir = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").expect("a manifest folder"));
    println!("cargo:rustc-env=DEEP_LOGIC_SOURCES={}", sources(&dir));
    let record = dir.join("../../benchmarks/step-blocks.json");
    println!("cargo:rerun-if-changed={}", record.display());
    let text = std::fs::read_to_string(&record).unwrap_or_else(|e| {
        panic!(
            "the step-block benchmark's record, {}: {e}",
            record.display()
        )
    });
    let stored: Vec<&str> = ["one_instance", "worker_buffers"]
        .into_iter()
        .filter(|verdict| text.contains(&format!("\n \"verdict\": \"{verdict}\"")))
        .collect();
    let [verdict] = stored[..] else {
        panic!(
            "{} stores {} verdicts, not one",
            record.display(),
            stored.len()
        );
    };
    println!("cargo:rustc-env=DEEP_LOGIC_STEP_BLOCKS_VERDICT={verdict}");
}
