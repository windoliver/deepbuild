use std::path::{Path, PathBuf};
use std::process::Command;

const WORD: &str = concat!("unit_", "ev100");

fn repository_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .canonicalize()
        .expect("the repository root")
}

fn tracked_files_naming_the_word(root: &Path) -> Vec<String> {
    let out = Command::new("git")
        .current_dir(root)
        .args(["grep", "-I", "-n", "-w", "-e", WORD, "--"])
        .args([
            "crates",
            "packages",
            "scripts",
            "docs",
            ":(glob)tests/**/*.rs",
            ":(glob)tests/**/*.ts",
            ":(glob)tests/**/*.tsx",
            ":(glob)tests/**/*.js",
            ":(glob)tests/**/*.mjs",
            ":(glob)tests/**/*.cjs",
        ])
        .output()
        .expect("git grep runs");
    assert!(
        matches!(out.status.code(), Some(0 | 1)),
        "git grep failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    String::from_utf8_lossy(&out.stdout)
        .lines()
        .map(str::to_string)
        .collect()
}

fn unused_import_warnings_of_the_scene3d_crate(root: &Path) -> Vec<String> {
    let cargo = std::env::var("CARGO").unwrap_or_else(|_| "cargo".to_string());
    let out = Command::new(cargo)
        .current_dir(root)
        .env("CARGO_TARGET_DIR", root.join("target/acceptance-2142"))
        .args([
            "check",
            "--locked",
            "-p",
            "deep-canvas-scene3d",
            "--lib",
            "--message-format",
            "short",
        ])
        .output()
        .expect("cargo check runs");
    let stderr = String::from_utf8_lossy(&out.stderr).to_string();
    assert!(
        out.status.success(),
        "deep-canvas-scene3d does not build: {stderr}"
    );
    stderr
        .lines()
        .filter(|l| l.contains("deep-canvas-scene3d/") && l.contains("unused import"))
        .map(str::to_string)
        .collect()
}

#[test]
fn ac7_the_word_is_nowhere_in_the_tree_and_the_crate_builds_with_no_unused_import() {
    let root = repository_root();
    let hits = tracked_files_naming_the_word(&root);
    assert!(
        hits.is_empty(),
        "a word search for {WORD} finds {} hits: {hits:#?}",
        hits.len()
    );
    let unused = unused_import_warnings_of_the_scene3d_crate(&root);
    assert!(
        unused.is_empty(),
        "deep-canvas-scene3d builds with {} unused imports: {unused:#?}",
        unused.len()
    );
}
