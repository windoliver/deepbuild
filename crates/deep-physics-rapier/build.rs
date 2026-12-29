// Issue #2010: what this build is, as cargo resolved it, for the bake key and the runtime digest
// (Bake: `key`): rapier3d and the crates under it whose results it depends on, each with its
// resolved version and features, read from `cargo tree` over the lockfile this build uses (the
// workspace's, or the one `resolver.lockfile-path` names), plus the target triple and rustc. A
// moved pin is a new key and a new digest.
use std::path::{Path, PathBuf};
use std::process::Command;

const BACKEND: &str = "rapier3d";
const PINNED: [&str; 6] = ["parry3d", "wide", "glam", "glamx", "simba", "libm"];
// Issue #2098: a 2D world's backend and the crates under it, parry2d in parry3d's place. They
// are a build of their own, so a 3D world's key and digest stay what they were.
const BACKEND_2D: &str = "rapier2d";
const PINNED_2D: [&str; 6] = ["parry2d", "wide", "glam", "glamx", "simba", "libm"];

fn var(k: &str) -> String {
    std::env::var(k).unwrap_or_else(|_| panic!("cargo sets {k} for a build script"))
}

fn files_under(dir: &Path, into: &mut Vec<PathBuf>) {
    let mut entries: Vec<PathBuf> = std::fs::read_dir(dir)
        .unwrap_or_else(|e| panic!("{} lists: {e}", dir.display()))
        .map(|entry| entry.expect("a folder entry reads").path())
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

fn fnv1a_of_manifest_and_sources(carried: &Path) -> u64 {
    let mut files = vec![carried.join("Cargo.toml")];
    files_under(&carried.join("src"), &mut files);
    files.iter().fold(0xcbf2_9ce4_8422_2325, |digest, file| {
        let inner = file.strip_prefix(carried).expect("a file of the crate");
        let name: Vec<_> = inner.iter().map(|part| part.to_string_lossy()).collect();
        let bytes = std::fs::read(file).unwrap_or_else(|e| panic!("{} reads: {e}", file.display()));
        name.join("/").bytes().chain(bytes).fold(digest, |d, b| {
            (d ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)
        })
    })
}

fn fnv1a(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0xcbf2_9ce4_8422_2325, |d, b| {
        (d ^ u64::from(*b)).wrapping_mul(0x0100_0000_01b3)
    })
}

fn sources(dir: &Path, lock: &str) -> String {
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
    let mut parts: Vec<String> = seen
        .iter()
        .map(|at| {
            println!("cargo:rerun-if-changed={}", at.join("src").display());
            println!("cargo:rerun-if-changed={}", at.join("Cargo.toml").display());
            let name = at.file_name().unwrap_or_default().to_string_lossy();
            format!("{name} {:016x}", fnv1a_of_manifest_and_sources(at))
        })
        .collect();
    let lock = std::fs::read(lock).unwrap_or_default();
    parts.push(format!("Cargo.lock {:016x}", fnv1a(&lock)));
    parts.join(";")
}

fn main() {
    let dir = var("CARGO_MANIFEST_DIR");
    let target = var("TARGET");
    let lock = std::env::var("CARGO_RESOLVER_LOCKFILE_PATH")
        .unwrap_or_else(|_| format!("{dir}/../../Cargo.lock"));
    println!("cargo:rerun-if-env-changed=CARGO_RESOLVER_LOCKFILE_PATH");
    println!("cargo:rerun-if-changed={lock}");
    println!("cargo:rerun-if-changed={dir}/../../Cargo.toml");
    println!("cargo:rerun-if-changed={dir}/Cargo.toml");
    // `--locked`, not `--frozen`: cargo tree loads every git source the lockfile names, which a
    // build in fresh caches hasn't fetched when it needs none of them (issue #2012).
    let tree = Command::new(var("CARGO"))
        .args([
            "tree",
            "--locked",
            "-p",
            "deep-physics-rapier",
            "-e",
            "normal",
            "--prefix",
            "none",
            "-f",
            "{p}|{f}",
            "--target",
            &target,
        ])
        .current_dir(&dir)
        .output()
        .expect("cargo runs");
    assert!(
        tree.status.success(),
        "cargo tree couldn't read this build's resolution: {}",
        String::from_utf8_lossy(&tree.stderr)
    );
    // `name vX.Y.Z[ (source)]|f1,f2[ (*)]`, each package once.
    let mut pins: Vec<(String, String, String)> = String::from_utf8_lossy(&tree.stdout)
        .lines()
        .filter_map(|l| {
            let (p, f) = l.trim().split_once('|')?;
            let mut words = p.split(' ');
            let name = words.next()?.to_string();
            let version = words.next()?.strip_prefix('v')?.to_string();
            let mut features: Vec<&str> = f
                .trim_end_matches(" (*)")
                .split(',')
                .filter(|x| !x.is_empty())
                .collect();
            features.sort_unstable();
            Some((name, version, features.join(",")))
        })
        .collect();
    pins.sort();
    pins.dedup();
    let line = |(n, v, f): &(String, String, String)| format!("{n} {v} {f}");
    let of = |names: &[&str]| -> Vec<String> {
        let named = pins.iter().filter(|p| names.contains(&p.0.as_str()));
        named.map(line).collect()
    };
    let one = |name: &str| {
        let backend = of(&[name]);
        assert!(
            backend.len() == 1,
            "this build resolves one {name}: {backend:?}"
        );
        backend[0].clone()
    };
    let vendor = Path::new(&dir).join("../../vendor").canonicalize().ok();
    let carried = |names: &[&str]| -> String {
        let mut found: Vec<String> = String::from_utf8_lossy(&tree.stdout)
            .lines()
            .filter_map(|l| {
                let (p, _) = l.trim().split_once('|')?;
                let (name, rest) = p.split_once(' ')?;
                let at = Path::new(rest.split_once(" (")?.1.strip_suffix(')')?);
                let inner = at.strip_prefix(vendor.as_ref()?).ok()?;
                names.contains(&name).then(|| {
                    println!("cargo:rerun-if-changed={}", at.display());
                    let digest = fnv1a_of_manifest_and_sources(at);
                    format!("vendor/{} {digest:016x}", inner.display())
                })
            })
            .collect();
        found.sort();
        found.dedup();
        found.join(";")
    };
    let (backend, others) = (one(BACKEND), of(&PINNED));
    let (backend_2d, others_2d) = (one(BACKEND_2D), of(&PINNED_2D));
    let rustc = Command::new(var("RUSTC"))
        .arg("-V")
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default();
    println!("cargo:rustc-env=DEEP_PHYSICS_BACKEND={backend}");
    println!("cargo:rustc-env=DEEP_PHYSICS_PINS={}", others.join(";"));
    println!("cargo:rustc-env=DEEP_PHYSICS_BACKEND_2D={backend_2d}");
    println!(
        "cargo:rustc-env=DEEP_PHYSICS_PINS_2D={}",
        others_2d.join(";")
    );
    println!(
        "cargo:rustc-env=DEEP_PHYSICS_CARRIED={}",
        carried(&[&[BACKEND], &PINNED[..]].concat())
    );
    println!(
        "cargo:rustc-env=DEEP_PHYSICS_CARRIED_2D={}",
        carried(&[&[BACKEND_2D], &PINNED_2D[..]].concat())
    );
    println!("cargo:rustc-env=DEEP_PHYSICS_TARGET={target}");
    println!("cargo:rustc-env=DEEP_PHYSICS_RUSTC={rustc}");
    println!(
        "cargo:rustc-env=DEEP_PHYSICS_SOURCES={};{target};{rustc}",
        sources(Path::new(&dir), &lock)
    );
}
