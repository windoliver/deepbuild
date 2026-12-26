use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};

use serde_json::{json, Value};

use super::unwritable;

const CAT_PATH: &str = "/usr/bin/usdcat";
const CHECKER: &str = "/usr/bin/usdchecker";
const PINNED: &str = "Apple USD Tools (0.25.11)";
pub(super) const CAT: &str = "usdcat@0.25.11";

static SCRATCH: AtomicUsize = AtomicUsize::new(0);

fn pinned(tool: &str) -> Result<(), Value> {
    let found = Command::new(tool)
        .arg("--version")
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string());
    match found.as_deref() {
        Some(PINNED) => Ok(()),
        other => Err(
            json!({"code": "tool_missing", "tool": tool, "pinned": PINNED,
            "found": other.unwrap_or("missing"),
            "why": format!("{tool} is pinned at {PINNED}, and {}", other.map_or("it isn't installed".to_string(), |f| format!("it reports {f}")))}),
        ),
    }
}

fn scratch() -> Result<PathBuf, Value> {
    let dir = std::env::temp_dir().join(format!(
        "deep-usd-{}-{}",
        std::process::id(),
        SCRATCH.fetch_add(1, Ordering::Relaxed)
    ));
    std::fs::create_dir_all(&dir).map_err(|e| unwritable(e.to_string()))?;
    Ok(dir)
}

pub(super) fn crate_file(usda: &str) -> Result<Vec<u8>, Value> {
    pinned(CAT_PATH)?;
    let dir = scratch()?;
    let (from, to) = (dir.join("layer.usda"), dir.join("layer.usdc"));
    let converted = std::fs::write(&from, usda)
        .map_err(|e| unwritable(e.to_string()))
        .and_then(|()| {
            Command::new(CAT_PATH)
                .arg(&from)
                .arg("-o")
                .arg(&to)
                .output()
                .map_err(|e| unwritable(format!("{CAT_PATH} didn't start: {e}")))
        })
        .and_then(|out| match std::fs::read(&to) {
            Ok(bytes) if out.status.success() && bytes.starts_with(b"PXR-USDC") => Ok(bytes),
            _ => Err(unwritable(format!(
                "{CAT_PATH} wrote no crate file: {}",
                String::from_utf8_lossy(&out.stderr).trim()
            ))),
        });
    let _ = std::fs::remove_dir_all(&dir);
    converted
}

pub(in crate::export) fn check(file: &Path, arkit: bool) -> Result<Vec<Value>, Value> {
    pinned(CHECKER)?;
    let mut command = Command::new(CHECKER);
    if arkit {
        command.arg("--arkit");
    }
    let out = command.arg(file).output().map_err(|e| {
        json!({"code": "tool_missing", "tool": CHECKER, "why": format!("{CHECKER} didn't start: {e}")})
    })?;
    Ok(errors(
        &String::from_utf8_lossy(&out.stdout),
        &String::from_utf8_lossy(&out.stderr),
        out.status.success(),
    ))
}

pub(in crate::export) fn read_back(file: &Path) -> Result<String, Value> {
    pinned(CAT_PATH)?;
    let out = Command::new(CAT_PATH)
        .arg(file)
        .output()
        .map_err(|e| unwritable(format!("{CAT_PATH} didn't start: {e}")))?;
    match out.status.success() {
        true => Ok(String::from_utf8_lossy(&out.stdout).to_string()),
        false => Err(unwritable(format!(
            "{CAT_PATH} can't read back {}: {}",
            file.display(),
            String::from_utf8_lossy(&out.stderr).trim()
        ))),
    }
}

pub(super) fn errors(stdout: &str, stderr: &str, exited_ok: bool) -> Vec<Value> {
    let mut found = Vec::new();
    let mut verdict = None;
    for line in stdout.lines().chain(stderr.lines()).map(str::trim_end) {
        match line {
            "Success!" => verdict = Some(true),
            "Failed!" => verdict = Some(false),
            _ => {}
        }
        let Some((head, rest)) = line.split_once(": ") else {
            continue;
        };
        if head != "Error" && !head.ends_with(" Error") {
            continue;
        }
        let (code, what) = match rest.strip_prefix('(').and_then(|r| r.split_once(") ")) {
            Some((code, what)) => (code.to_string(), what),
            None => (head.to_lowercase().replace(' ', "_"), rest),
        };
        found.push(json!({"code": code, "what": what}));
    }
    if found.is_empty() {
        let what = match (verdict, exited_ok) {
            (Some(true), true) => return found,
            (Some(true), false) => "it printed Success! and exited with a failure",
            (Some(false), _) => "it printed Failed! with no error line",
            (None, _) => "it printed neither Success! nor Failed!",
        };
        found.push(json!({"code": "usdchecker.verdict", "what": what}));
    }
    found
}
