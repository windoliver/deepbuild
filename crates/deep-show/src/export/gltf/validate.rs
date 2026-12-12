use std::path::{Path, PathBuf};
use std::process::Command;

use serde_json::{json, Value};

pub(super) const TOOL: &str = "gltf-validator@2.0.0-dev.3.10";
const VERSION: &str = "2.0.0-dev.3.10";

const SCRIPT: &str = r#"
const v = require(process.env.DEEP_GLTF_VALIDATOR);
const bytes = require('fs').readFileSync(process.env.DEEP_GLTF_FILE);
v.validateBytes(new Uint8Array(bytes), {maxIssues: 0, externalResourceFunction: (u) => Promise.reject(new Error('the file names an outside resource ' + u))})
  .then((r) => process.stdout.write(JSON.stringify(r)))
  .catch((e) => { process.stderr.write(String(e)); process.exit(2); });
"#;

pub(super) fn package() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../node_modules/gltf-validator")
}

fn pinned(dir: &Path) -> bool {
    std::fs::read(dir.join("package.json"))
        .ok()
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
        .is_some_and(|p| p.get("version").and_then(Value::as_str) == Some(VERSION))
}

pub(super) fn blocked(why: &str) -> Value {
    json!({"outcome": "blocked", "code": "tool_missing", "check": "asset.validate", "tool": TOOL,
        "why": why, "remediation": "run `npm ci` in the checkout, which installs the pinned glTF validator"})
}

pub(super) fn run(file: &Path) -> Result<Value, Value> {
    let dir = package();
    if !pinned(&dir) {
        return Err(blocked(&format!(
            "{TOOL} isn't installed in the checkout's node_modules"
        )));
    }
    let out = Command::new("node")
        .args(["-e", SCRIPT])
        .env("DEEP_GLTF_VALIDATOR", &dir)
        .env("DEEP_GLTF_FILE", file)
        .output()
        .map_err(|e| blocked(&format!("node, which runs {TOOL}, didn't start: {e}")))?;
    if !out.status.success() {
        return Err(blocked(&format!(
            "{TOOL} stopped: {}",
            String::from_utf8_lossy(&out.stderr)
        )));
    }
    serde_json::from_slice(&out.stdout)
        .map_err(|e| blocked(&format!("{TOOL}'s report isn't JSON: {e}")))
}

pub(super) fn count(report: &Value, k: &str) -> u64 {
    report
        .pointer(&format!("/issues/{k}"))
        .and_then(Value::as_u64)
        .unwrap_or(0)
}

pub(super) fn errors(report: &Value, ids_at: &dyn Fn(&str) -> Vec<String>) -> Vec<Value> {
    report
        .pointer("/issues/messages")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|m| m.get("severity").and_then(Value::as_u64) == Some(0))
        .map(|m| {
            let path = m.get("pointer").and_then(Value::as_str).unwrap_or("");
            json!({"check": "asset.validate", "code": m.get("code"), "severity": "error",
                "ids": ids_at(path), "path": path, "what": m.get("message")})
        })
        .collect()
}
