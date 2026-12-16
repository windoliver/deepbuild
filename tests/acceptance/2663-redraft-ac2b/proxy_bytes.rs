use std::path::{Path, PathBuf};
use std::process::Command;

use deep_codecs::{run, Caps, Planted};
use serde_json::{json, Value};

const ID: &str = "#2663.56a05dc8";
const PLANT: &str = "proxy_sizes_by_first";
const SCALE: f64 = 0.5;
const GOP: u64 = 1;
const COMMITTED: [&str; 2] = ["hevc12_fixture.mp4", "vp9_10_fixture.mp4"];
const COMMITTED_SIZE: (usize, usize) = (64, 64);
const SIZE_CHANGE: &str = "av1-320x240-then-160x90.mp4";
const PARTS: [(usize, usize); 2] = [(320, 240), (160, 90)];
const FRAMES_PER_PART: usize = 12;

struct Clip {
    name: String,
    path: PathBuf,
    sizes: Vec<(usize, usize)>,
}

struct Frame {
    size: (usize, usize),
    bytes: Vec<u8>,
}

struct MergeBaseProxy {
    head: Vec<u8>,
    frames: Vec<Frame>,
}

struct Scratch(PathBuf);

impl Scratch {
    fn new(tag: &str) -> Scratch {
        let dir = std::env::temp_dir().join(format!(
            "acceptance-2663-ac2b-{}-{tag}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).expect("the test's temp folder is made");
        Scratch(dir)
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn path_str(p: &Path) -> &str {
    p.to_str().expect("a UTF-8 path")
}

fn ffmpeg(args: &[&str]) -> Result<(), String> {
    let out = Command::new("ffmpeg")
        .args(["-hide_banner", "-loglevel", "error", "-y"])
        .args(args)
        .output()
        .map_err(|e| {
            format!("BLOCKED: {ID}: ffmpeg didn't start ({e}); unblock: brew install ffmpeg")
        })?;
    match out.status.success() {
        true => Ok(()),
        false => Err(format!(
            "BLOCKED: {ID}: ffmpeg {} failed: {}",
            args.join(" "),
            String::from_utf8_lossy(&out.stderr).trim()
        )),
    }
}

fn committed_clips() -> Vec<Clip> {
    let src = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("src");
    COMMITTED
        .iter()
        .map(|name| Clip {
            name: name.to_string(),
            path: src.join(name),
            sizes: vec![COMMITTED_SIZE],
        })
        .collect()
}

fn size_changing_clip(dir: &Path) -> Result<Clip, String> {
    let mut list = String::new();
    for (w, h) in PARTS {
        let part = dir.join(format!("part-{w}x{h}.mp4"));
        let source = format!("testsrc2=size={w}x{h}:rate=30:duration=0.4");
        ffmpeg(&[
            "-f",
            "lavfi",
            "-i",
            &source,
            "-c:v",
            "libsvtav1",
            "-g",
            "12",
            "-pix_fmt",
            "yuv420p",
            path_str(&part),
        ])?;
        list.push_str(&format!("file '{}'\n", path_str(&part)));
    }
    let listed = dir.join("parts.txt");
    std::fs::write(&listed, list)
        .map_err(|e| format!("BLOCKED: {ID}: the parts list wasn't written: {e}"))?;
    let path = dir.join(SIZE_CHANGE);
    ffmpeg(&[
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        path_str(&listed),
        "-c",
        "copy",
        path_str(&path),
    ])?;
    Ok(Clip {
        name: SIZE_CHANGE.into(),
        path,
        sizes: PARTS.to_vec(),
    })
}

fn job(v: Value, planted: &Planted) -> Value {
    run(v.as_object().expect("a job is an object"), &Caps::default(), planted).0
}

fn i420_len((w, h): (usize, usize)) -> usize {
    w * h + 2 * w.div_ceil(2) * h.div_ceil(2)
}

fn scaled_as_the_merge_base_scales(planes: &[u8], (pw, ph): (usize, usize)) -> Frame {
    let (w, h) = (
        ((pw as f64 * SCALE) as usize).max(2) & !1,
        ((ph as f64 * SCALE) as usize).max(2) & !1,
    );
    let chroma = (pw.div_ceil(2), ph.div_ceil(2), w / 2, h / 2);
    let mut bytes = Vec::with_capacity(w * h * 3 / 2);
    let mut at = 0;
    for (sw, sh, dw, dh) in [(pw, ph, w, h), chroma, chroma] {
        for y in 0..dh {
            for x in 0..dw {
                bytes.push(planes[at + (y * sh / dh) * sw + x * sw / dw]);
            }
        }
        at += sw * sh;
    }
    Frame {
        size: (w, h),
        bytes,
    }
}

fn merge_base_proxy(clip: &Clip, dir: &Path) -> Result<MergeBaseProxy, String> {
    let blocked = |why: String| format!("BLOCKED: {ID}: {}: {why}", clip.name);
    let out = dir.join(format!("{}.decoded", clip.name));
    let reply = job(
        json!({"op": "decode", "path": path_str(&clip.path), "out": path_str(&out)}),
        &Planted::default(),
    );
    let frames = reply["decoded"]["streams"]
        .as_array()
        .and_then(|s| s.iter().find(|s| s["type"] == "video"))
        .and_then(|s| s["frames"].as_array())
        .filter(|f| !f.is_empty())
        .ok_or_else(|| blocked(format!("the decode job gave no video frames: {reply}")))?;
    let mut pts = Vec::new();
    let mut scaled = Vec::new();
    let mut seen = Vec::new();
    for (k, f) in frames.iter().enumerate() {
        let file = out.join(f["file"].as_str().unwrap_or_default());
        let planes = std::fs::read(&file)
            .map_err(|e| blocked(format!("decoded frame {k} wasn't read: {e}")))?;
        let size = (clip.sizes.iter().copied())
            .find(|s| i420_len(*s) == planes.len())
            .ok_or_else(|| {
                blocked(format!(
                    "decoded frame {k} holds {} bytes, an I420 picture of none of {:?}",
                    planes.len(),
                    clip.sizes
                ))
            })?;
        if !seen.contains(&size) {
            seen.push(size);
        }
        scaled.push(scaled_as_the_merge_base_scales(&planes, size));
        pts.push(f["pts"].clone());
    }
    if seen != clip.sizes {
        return Err(blocked(format!(
            "its pictures decode here at {seen:?}, not at {:?} in turn",
            clip.sizes
        )));
    }
    let (w, h) = scaled.last().map(|f| f.size).unwrap_or_default();
    let head = json!({"proxy": 1, "gop": GOP, "scale": SCALE, "size": [w, h], "pts": pts});
    Ok(MergeBaseProxy {
        head: format!("{head}\n").into_bytes(),
        frames: scaled,
    })
}

fn proxy_bytes(clip: &Clip, dir: &Path, planted: &Planted) -> Result<Vec<u8>, String> {
    let out = dir.join(format!("{}.proxy", clip.name));
    let reply = job(
        json!({"op": "proxy", "path": path_str(&clip.path), "out": path_str(&out),
            "scale": SCALE, "gop": GOP}),
        planted,
    );
    if reply.get("proxy").is_none() {
        return Err(format!(
            "BLOCKED: {ID}: {}: the proxy job wrote no proxy: {reply}",
            clip.name
        ));
    }
    std::fs::read(&out).map_err(|e| {
        format!(
            "BLOCKED: {ID}: {}: the proxy file named by {reply} wasn't read: {e}",
            clip.name
        )
    })
}

fn first_difference(expected: &MergeBaseProxy, got: &[u8]) -> Option<String> {
    let Some(line_end) = got.iter().position(|b| *b == b'\n') else {
        return Some(format!("the proxy's {} bytes hold no header line", got.len()));
    };
    let (head, body) = got.split_at(line_end + 1);
    let n = expected.frames.len();
    let mut at = 0;
    for (k, frame) in expected.frames.iter().enumerate() {
        let ((w, h), len) = (frame.size, frame.bytes.len());
        match body.get(at..at + len) {
            None => {
                return Some(format!(
                    "frame {k} of {n} is missing: the merge base's {w}x{h} frame of {len} bytes \
                     starts at body byte {at}, and the body ends at {}",
                    body.len()
                ))
            }
            Some(b) if b != frame.bytes => {
                let byte = b.iter().zip(&frame.bytes).position(|(a, e)| a != e).unwrap_or(0);
                return Some(format!(
                    "frame {k} of {n} differs from the merge base's {w}x{h} frame of {len} bytes \
                     at body byte {at}, first at its byte {byte}"
                ));
            }
            Some(_) => at += len,
        }
    }
    if head != expected.head {
        return Some(format!(
            "the header line is {} where the merge base's is {}",
            String::from_utf8_lossy(head).trim_end(),
            String::from_utf8_lossy(&expected.head).trim_end()
        ));
    }
    (body.len() != at).then(|| {
        format!(
            "the body holds {} bytes past the merge base's {n} frames",
            body.len() - at
        )
    })
}

fn differences(planted: &Planted, tag: &str) -> Result<Vec<String>, String> {
    let scratch = Scratch::new(tag);
    let mut clips = committed_clips();
    clips.push(size_changing_clip(&scratch.0)?);
    let mut found = Vec::new();
    for clip in &clips {
        let expected = merge_base_proxy(clip, &scratch.0)?;
        let got = proxy_bytes(clip, &scratch.0, planted)?;
        if let Some(d) = first_difference(&expected, &got) {
            found.push(format!("{}: {d}", clip.name));
        }
    }
    Ok(found)
}

#[test]
fn ac2_the_proxys_bytes_equal_the_merge_bases_on_the_codecs_clips_of_one_frame_and_a_clip_whose_size_changes_midway(
) {
    let found = differences(&Planted::default(), "unplanted").unwrap_or_else(|e| panic!("{e}"));
    assert!(
        found.is_empty(),
        "FAIL: {ID}: the proxy's bytes differ from the merge base's: {}",
        found.join("; ")
    );
}

#[test]
fn ac2_a_proxy_that_sizes_every_picture_by_the_first_fails_on_the_size_changing_clip_naming_frame_12(
) {
    let found = differences(&Planted::one(PLANT), "planted").unwrap_or_else(|e| panic!("{e}"));
    let named = format!(
        "{SIZE_CHANGE}: frame {FRAMES_PER_PART} of {} ",
        2 * FRAMES_PER_PART
    );
    assert!(
        found.len() == 1 && found[0].starts_with(&named),
        "FAIL: {ID}: the planted {PLANT} should fail on the last clip alone, {SIZE_CHANGE}, naming \
         frame {FRAMES_PER_PART}, its first {}x{} picture; the check found {found:?}",
        PARTS[1].0,
        PARTS[1].1
    );
}
