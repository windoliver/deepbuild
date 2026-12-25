use std::path::{Path, PathBuf};

use deep_canvas_scene3d::gltf::decoded;
use serde_json::{json, Value};

use super::super::usd;
use super::profile::Engine;

pub(super) const CHECKER: &str = "usdchecker@0.25.11";

pub(super) struct Ask<'a> {
    pub format: &'a str,
    pub engine: &'a Engine,
    pub rate: Option<[u64; 2]>,
    pub clip: Option<&'a str>,
    pub plants: usd::Plants,
}

pub(super) struct Staged {
    pub files: Vec<(PathBuf, Vec<u8>)>,
    pub row: Value,
}

pub(super) fn is_stage(format: &str) -> bool {
    matches!(format, "usda" | "usdc" | "usdz")
}

fn instanced(plain: &[u8]) -> Vec<String> {
    let doc = decoded::open(plain).map(|f| f.doc).unwrap_or(Value::Null);
    doc["nodes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|n| n.pointer("/extensions/EXT_mesh_gpu_instancing").is_some())
        .filter_map(|n| {
            n.pointer("/extras/id")
                .or_else(|| n.get("name"))
                .and_then(Value::as_str)
                .map(str::to_string)
        })
        .collect()
}

fn declared<'a>(text: &'a str, key: &str) -> Option<&'a str> {
    text.lines()
        .map(str::trim)
        .find_map(|l| l.strip_prefix(key)?.trim_start().strip_prefix('='))
        .map(|v| v.trim().trim_matches('"'))
}

fn unit_word(meters_per_unit: f64) -> Value {
    match meters_per_unit {
        m if (m - 1.0).abs() < 1e-12 => json!("m"),
        m if (m - 0.01).abs() < 1e-12 => json!("cm"),
        m if (m - 0.001).abs() < 1e-12 => json!("mm"),
        m => json!(format!("{m} m")),
    }
}

pub(super) fn write(plain: &[u8], out: &Path, output: &str, ask: &Ask) -> Result<Staged, Value> {
    let up_axis = match ask.engine.word("up") {
        Some("+Z") => usd::UpAxis::Z,
        _ => usd::UpAxis::Y,
    };
    let meters_per_unit = match ask.engine.word("units") {
        Some("cm") => 0.01,
        Some("mm") => 0.001,
        _ => 1.0,
    };
    let format = match ask.format {
        "usda" => usd::Format::Usda,
        "usdc" => usd::Format::Usdc,
        _ => usd::Format::Usdz { max_size: u32::MAX },
    };
    let stage = usd::Stage {
        up_axis,
        meters_per_unit,
        rate: ask.rate,
    };
    let written = usd::write(plain, format, &stage, &ask.plants)?;
    let name = out
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();
    let dir = out.with_file_name(format!(".{name}.stage-{}", std::process::id()));
    let held = dir.join(&name);
    let mut files = vec![(out.to_path_buf(), written.layer.clone())];
    let beside = out.parent().unwrap_or(Path::new("."));
    for (path, bytes) in &written.textures {
        files.push((beside.join(path), bytes.clone()));
    }
    let staged = (|| -> Result<(Vec<Value>, String), Value> {
        for (path, bytes) in std::iter::once((name.as_str(), &written.layer))
            .chain(written.textures.iter().map(|(p, b)| (p.as_str(), b)))
        {
            let at = dir.join(path);
            if let Some(parent) = at.parent() {
                std::fs::create_dir_all(parent)
                    .map_err(|_| json!({"code": "export_unwritable"}))?;
            }
            std::fs::write(&at, bytes).map_err(|_| json!({"code": "export_unwritable"}))?;
        }
        let errors = usd::check(&held, ask.format == "usdz")?;
        let text = usd::read_back(&held)?;
        Ok((errors, text))
    })();
    let _ = std::fs::remove_dir_all(&dir);
    let (errors, text) = staged?;
    if !errors.is_empty() {
        let issues = errors
            .into_iter()
            .map(|mut e| {
                e["output"] = json!(output);
                e["file"] = json!(name);
                e
            })
            .collect();
        return Err(super::failed(
            "asset.validate",
            issues,
            Some(json!({"tool": CHECKER, "output": output, "file": name})),
        ));
    }
    let read_mpu: f64 = declared(&text, "metersPerUnit")
        .and_then(|v| v.parse().ok())
        .unwrap_or(0.01);
    let read_up = declared(&text, "upAxis").unwrap_or("Y").to_string();
    let read_rate: f64 = declared(&text, "timeCodesPerSecond")
        .and_then(|v| v.parse().ok())
        .unwrap_or(24.0);
    let mut issues = Vec::new();
    let issue = |what: String| json!({"check": "asset.roundtrip", "code": "roundtrip.stage", "severity": "error", "output": output, "file": name, "what": what});
    let said_rate = written.time_codes_per_second.unwrap_or(24.0);
    if written.up_axis != read_up
        || (written.meters_per_unit - read_mpu).abs() > 1e-12
        || (ask.clip.is_some() && (said_rate - read_rate).abs() > 1e-9)
    {
        issues.push(issue(format!(
            "the writer declared upAxis {}, metersPerUnit {} and timeCodesPerSecond {said_rate}, and {name} reads back {read_up}, {read_mpu} and {read_rate}",
            written.up_axis, written.meters_per_unit
        )));
    }
    if (read_mpu - meters_per_unit).abs() > 1e-12 {
        issues.push(issue(format!(
            "the stage {name} reads back metersPerUnit {read_mpu}, where the {} profile's units need {meters_per_unit}: it imports {}× its size",
            ask.engine.name,
            read_mpu / meters_per_unit
        )));
    }
    if let (Some(clip), Some([num, den])) = (ask.clip, ask.rate) {
        let rate = num as f64 / den as f64;
        if (read_rate - rate).abs() > 1e-9 {
            issues.push(issue(format!(
                "clip {clip} is sampled {rate} times a second, and the stage {name} declares timeCodesPerSecond {read_rate}: it plays {}× slow",
                rate / read_rate
            )));
        }
    }
    for item in instanced(plain) {
        let wanted = usd::prim_name(&item, &mut Default::default());
        if !text.contains(&format!("def PointInstancer \"{wanted}\"")) {
            issues.push(issue(format!(
                "the instancer {item} isn't one PointInstancer in {name}: its rows are written as meshes"
            )));
        }
    }
    if !issues.is_empty() {
        return Err(super::failed("asset.roundtrip", issues, None));
    }
    let row = json!({
        "file": super::sha(&written.layer),
        "format": ask.format,
        "tool": written.tool,
        "checker": {"tool": CHECKER, "errors": 0, "arkit": ask.format == "usdz"},
        "up": format!("+{read_up}").to_lowercase(),
        "unit": unit_word(read_mpu),
        "warnings": written.warnings,
    });
    Ok(Staged { files, row })
}
