use std::path::Path;

use deep_hdr::{Image, Limits, Stored};
use serde_json::{json, Map, Value};

use crate::{refused, Caps, Planted};

fn limits(caps: &Caps, planted: &Planted) -> Limits {
    Limits {
        cap: caps.max_decoded_bytes,
        planted: deep_hdr::Planted::from_names(planted.names()),
        exact: false,
    }
}

fn stream(image: &Image, limits: &Limits) -> Value {
    json!({"index": 0, "type": "image", "codec": image.kind.name(), "size": image.size,
        "hdr": image.hdr, "max_luminance": image.max_luminance(),
        "mean_luminance": image.mean_luminance(), "store": "rgb9e5",
        "bytes": image.stored_bytes(&limits.planted),
        "color": {"primaries": "bt709", "transfer": "linear", "matrix": "rgb", "range": "full",
            "assumed": ["primaries"]}})
}

fn written(
    image: &Image,
    out: &str,
    format: Option<&str>,
    limits: &Limits,
) -> Result<Value, String> {
    let out = Path::new(out);
    std::fs::create_dir_all(out).map_err(|e| e.to_string())?;
    let (file, bytes): (&str, Vec<u8>) = match format {
        Some("rgba32f") => (
            "0.rgba32f",
            image
                .rgb
                .iter()
                .flat_map(|p| [p[0], p[1], p[2], 1.0])
                .flat_map(f32::to_le_bytes)
                .collect(),
        ),
        None => (
            "0.rgb9e5",
            Stored::of(image)
                .texels
                .iter()
                .flat_map(|w| w.to_le_bytes())
                .collect(),
        ),
        Some(other) => {
            return Err(format!(
                "no decoded format {other}; rgba32f or none for rgb9e5"
            ))
        }
    };
    std::fs::write(out.join(file), bytes).map_err(|e| e.to_string())?;
    let mut s = stream(image, limits);
    s["format"] = json!(format.unwrap_or("rgb9e5"));
    s["frames"] = json!([{"file": file}]);
    Ok(json!({"streams": [s]}))
}

pub fn job(
    op: &str,
    data: &[u8],
    sha: &str,
    job: &Map<String, Value>,
    caps: &Caps,
    planted: &Planted,
) -> Value {
    let limits = limits(caps, planted);
    let image = match deep_hdr::decode(data, &limits) {
        Ok(image) => image,
        Err(r) => return r,
    };
    let asset = json!({"sha256": sha, "kind": "image",
        "probe": {"streams": [stream(&image, &limits)]},
        "dropped": image.dropped, "warnings": image.warnings,
        "decoder": {"name": "deep-hdr", "version": env!("CARGO_PKG_VERSION")}});
    if op == "probe" {
        return json!({"asset": asset});
    }
    let Some(out) = job.get("out").and_then(Value::as_str) else {
        return json!({"error": "a decode names out"});
    };
    match written(
        &image,
        out,
        job.get("format").and_then(Value::as_str),
        &limits,
    ) {
        Ok(d) => json!({"asset": asset, "decoded": d}),
        Err(e) => refused("undecodable", json!({"why": e})),
    }
}

pub fn environment(data: &[u8], job: &Map<String, Value>, caps: &Caps, planted: &Planted) -> Value {
    let Some(out) = job.get("out").and_then(Value::as_str) else {
        return json!({"error": "a transcode names its out file"});
    };
    let bc = job.get("bc").and_then(Value::as_bool).unwrap_or(true);
    match deep_hdr::transcode_environment(data, bc, &limits(caps, planted)) {
        Ok(t) => match std::fs::write(out, &t.data) {
            Ok(()) => json!({"role": "environment", "format": t.format, "size": t.size,
                "mips": t.mips, "bytes": t.data.len(), "source": "ktx2"}),
            Err(e) => json!({"error": e.to_string()}),
        },
        Err(r) => r,
    }
}
