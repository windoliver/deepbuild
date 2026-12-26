pub mod flip;
pub mod lab;
pub mod metrics;
pub mod truth;
pub mod twins;

use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use metrics::Frame;

pub const FLIP_COMMIT: &str = "330a18fa7a487c3de9b86abb960309fdf9e646b6";
pub const EXPECTED_MEAN: f64 = 0.159691;
const PINS: [(&str, &str); 2] = [
    (
        "reference.png",
        "2ef97595be5d17ea33bddb272afcf67b76842d91c625611c249e455072d4d653",
    ),
    (
        "test.png",
        "554504b6c0183d66fb931a5f61b204ed805dfa81d3d5f28921cfcf38514243a3",
    ),
];
const UNBLOCK: &str = "DEEP_FETCH_NETWORK=1 node scripts/fetch-lock.mjs fetch";

pub fn rgb8(path: &Path) -> Result<(Vec<u8>, u32, u32), String> {
    let img = image::open(path)
        .map_err(|e| format!("{} can't be read: {e}", path.display()))?
        .into_rgb8();
    let (w, h) = (img.width(), img.height());
    Ok((img.into_raw(), w, h))
}

fn fetched(name: &str) -> PathBuf {
    PathBuf::from(std::env::var_os("HOME").unwrap_or_default())
        .join(".deepbuild/fetched/flip")
        .join(FLIP_COMMIT)
        .join("images")
        .join(name)
}

pub fn shifted_one_pixel(rgb: &[u8], width: u32, height: u32) -> Vec<u8> {
    let (w, h) = (width as usize, height as usize);
    let mut out = rgb.to_vec();
    for y in 0..h {
        for x in (1..w).rev() {
            let (to, from) = ((y * w + x) * 3, (y * w + x - 1) * 3);
            out.copy_within(from..from + 3, to);
        }
    }
    out
}

pub fn check(shift_test: bool) -> Value {
    let blocked = |reason: String| json!({"verdict": "BLOCKED", "expected": EXPECTED_MEAN, "mean": null, "flip_commit": FLIP_COMMIT, "reason": reason});
    let mut images = Vec::new();
    for (name, pin) in PINS {
        let path = fetched(name);
        let Ok(bytes) = std::fs::read(&path) else {
            return blocked(format!(
                "flip_images: {} isn't in the fetch cache; unblock: {UNBLOCK}",
                path.display()
            ));
        };
        let found = format!("{:x}", Sha256::digest(&bytes));
        if found != pin {
            return blocked(format!(
                "flip_images: {} hashes to {found}, not its pinned {pin}; unblock: {UNBLOCK}",
                path.display()
            ));
        }
        match rgb8(&path) {
            Ok(image) => images.push(image),
            Err(e) => return blocked(format!("flip_images: {e}")),
        }
    }
    let ((reference, w, h), (test, tw, th)) = (images.remove(0), images.remove(0));
    if (w, h) != (tw, th) {
        return blocked(format!("flip_images: {w}x{h} and {tw}x{th} differ in size"));
    }
    let test = if shift_test {
        shifted_one_pixel(&test, w, h)
    } else {
        test
    };
    let map = flip::flip(&reference, &test, w, h);
    let mean = f64::from(flip::pooled_mean(&map, w, h));
    let rounded = (mean * 1e6).round() / 1e6;
    let pass = (rounded - EXPECTED_MEAN).abs() < 5e-7;
    json!({
        "verdict": if pass { "PASS" } else { "FAIL" },
        "expected": EXPECTED_MEAN, "mean": mean, "flip_commit": FLIP_COMMIT, "ppd": flip::ppd(),
        "reason": if pass { Value::Null } else { json!(format!("flip_mean: FLIP's own test expects {EXPECTED_MEAN} and our oracle gives {rounded:.6}")) },
    })
}

fn frame_of(frame: &Value, ids: &Value) -> Result<Frame, String> {
    let read = |v: &Value| -> Result<Value, String> {
        let path = v.as_str().ok_or("a frame path is missing")?;
        let text = std::fs::read_to_string(path).map_err(|e| format!("{path}: {e}"))?;
        serde_json::from_str(&text).map_err(|e| format!("{path}: {e}"))
    };
    let (f, i) = (read(frame)?, read(ids)?);
    let (width, height) = (
        f["width"].as_u64().unwrap_or(0) as usize,
        f["height"].as_u64().unwrap_or(0) as usize,
    );
    let channels = f["channels"].as_u64().unwrap_or(3) as usize;
    let data = f["data"].as_array().ok_or("a frame has no data")?;
    let ids_data = i["data"]
        .as_array()
        .ok_or("an object_id pass has no data")?;
    if data.len() < width * height * channels || ids_data.len() < width * height {
        return Err("a frame's data is shorter than its size".into());
    }
    let rgb = (0..width * height)
        .flat_map(|p| {
            (0..3).map(move |c| {
                lab::srgb_encode(
                    data[p * channels + c.min(channels - 1)]
                        .as_f64()
                        .unwrap_or(0.0),
                )
            })
        })
        .collect();
    let ids = (0..width * height)
        .map(|p| ids_data[p].as_u64().unwrap_or(0) as u32)
        .collect();
    Ok(Frame {
        width,
        height,
        rgb,
        ids,
    })
}

fn write_pictures(dir: &Path, oracle: &Frame, ours: &Frame, map: &[f32]) -> Result<Value, String> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let (w, h) = (oracle.width as u32, oracle.height as u32);
    let save = |name: &str, rgb: Vec<u8>| -> Result<String, String> {
        let path = dir.join(name);
        image::RgbImage::from_raw(w, h, rgb)
            .ok_or("a picture's size")?
            .save(&path)
            .map_err(|e| e.to_string())?;
        Ok(path.to_string_lossy().into_owned())
    };
    Ok(json!({
        "oracle": save("oracle.png", oracle.rgb.clone())?,
        "ours": save("ours.png", ours.rgb.clone())?,
        "flip_map": save("flip.png", flip::magma(map, w, h))?,
    }))
}

pub fn compare(request: &Value) -> Result<Value, String> {
    let oracle = frame_of(&request["oracle"]["frame"], &request["oracle"]["ids"])?;
    let mut ours = frame_of(&request["ours"]["frame"], &request["ours"]["ids"])?;
    if (oracle.width, oracle.height) != (ours.width, ours.height) {
        return Err(format!(
            "size: {}x{} and {}x{} differ",
            oracle.width, oracle.height, ours.width, ours.height
        ));
    }
    let subject = request["subject"].as_u64().map(|v| v as u32);
    if let Some(edit) = request["edit"].as_str() {
        ours = twins::apply(edit, &ours, subject)?;
    }
    let shares =
        json!({"oracle": metrics::dark_share(&oracle), "ours": metrics::dark_share(&ours)});
    let blank_side = [("oracle", &oracle), ("ours", &ours)]
        .into_iter()
        .find(|(_, f)| metrics::is_blank(f))
        .map(|(side, _)| side);
    if let Some(side) = blank_side {
        return Ok(json!({"blank": {"side": side, "dark_share": shares[side], "shares": shares}}));
    }
    let (w, h) = (oracle.width, oracle.height);
    let map = flip::flip(&oracle.rgb, &ours.rgb, w as u32, h as u32);
    let pooling = request["pooling"].as_str().unwrap_or("p95");
    let subject_mask = subject.map(|id| metrics::mask_of(&oracle.ids, id));
    let flip_pooled = match (pooling, &subject_mask) {
        ("subject", Some(mask)) => metrics::subject_mean(&map, mask)
            .ok_or("no_subject: the oracle's object_id pass shows no pixel of the subject")?,
        ("subject", None) => {
            return Err("no_subject: a subject-pooled fixture names no subject".into())
        }
        _ => metrics::percentile_95(&map),
    };
    let region = match (pooling, &subject_mask) {
        ("subject", Some(mask)) => mask.clone(),
        _ => vec![true; w * h],
    };
    let structure_region = match (pooling, &subject_mask) {
        ("subject", Some(mask)) => metrics::dilate(mask, w, h, 2),
        _ => region.clone(),
    };
    let iou = match &subject_mask {
        Some(mask) => metrics::iou(mask, &metrics::mask_of(&ours.ids, subject.unwrap_or(0))),
        None => metrics::lowest_item_iou(&oracle.ids, &ours.ids),
    };
    let mut answer = json!({
        "blank": null, "pooling": pooling, "flip": flip_pooled,
        "gmsd": metrics::gmsd(&oracle, &ours, &structure_region),
        "delta_e": metrics::delta_e_exposure_removed(&oracle, &ours, &region),
        "crushed": {"ours": metrics::crushed_share(&ours), "oracle": metrics::crushed_share(&oracle)},
        "iou": iou, "shares": shares, "source": flip::SOURCE,
    });
    if let Some(file) = request["map"].as_str() {
        std::fs::write(file, flip::little_endian(&map)).map_err(|e| e.to_string())?;
        answer["map"] = json!(file);
    }
    if let Some(dir) = request["pictures"].as_str() {
        answer["pictures"] = write_pictures(Path::new(dir), &oracle, &ours, &map)?;
    }
    Ok(answer)
}
