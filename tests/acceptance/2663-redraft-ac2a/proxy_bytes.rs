use std::path::{Path, PathBuf};
use std::process::Command;

use deep_codecs::{run, Caps, Planted};
use serde_json::{json, Value};

const ID: &str = "#2663.56a05dc8";
const PLANT: &str = "proxy_sizes_by_first";
const SCALE: f64 = 0.5;
const GOP: u64 = 10;
const FIRST_PART: (usize, usize) = (320, 240);
const SECOND_PART: (usize, usize) = (160, 90);
const FRAMES_A_PART: usize = 12;

struct Clip {
    stem: &'static str,
    about: &'static str,
    path: PathBuf,
    sizes: Vec<(usize, usize)>,
}

struct Frame {
    pts: Value,
    picture: (usize, usize),
    scaled: (usize, usize),
    bytes: Vec<u8>,
}

enum Verdict {
    Same,
    Differs(String),
    Blocked(String),
}

struct Scratch(PathBuf);

impl Scratch {
    fn new(tag: &str) -> Scratch {
        let dir = std::env::temp_dir().join(format!("acceptance-2663-redraft-ac2a-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("a scratch folder");
        Scratch(dir)
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn ffmpeg() -> PathBuf {
    ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"]
        .into_iter()
        .map(PathBuf::from)
        .find(|p| p.exists())
        .unwrap_or_else(|| "ffmpeg".into())
}

fn made_by_ffmpeg(args: &[&str]) -> Result<(), String> {
    let out = Command::new(ffmpeg())
        .args(["-v", "error", "-y"])
        .args(args)
        .output()
        .map_err(|e| format!("ffmpeg didn't start: {e}"))?;
    match out.status.success() {
        true => Ok(()),
        false => Err(format!(
            "ffmpeg {} answered {}",
            args.join(" "),
            String::from_utf8_lossy(&out.stderr).trim()
        )),
    }
}

fn committed_clip(stem: &'static str, about: &'static str) -> Clip {
    Clip {
        stem,
        about,
        path: PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("src").join(format!("{stem}.mp4")),
        sizes: vec![(64, 64)],
    }
}

fn clip_whose_size_changes_midway(dir: &Path) -> Result<Clip, String> {
    let mut list = String::new();
    for (k, (w, h)) in [FIRST_PART, SECOND_PART].into_iter().enumerate() {
        let part = dir.join(format!("part-{k}.mp4"));
        let source = format!("testsrc2=size={w}x{h}:rate=30:duration=0.4");
        let part_path = part.to_string_lossy().to_string();
        made_by_ffmpeg(&[
            "-f", "lavfi", "-i", &source, "-c:v", "libsvtav1", "-g", "12", "-pix_fmt", "yuv420p", &part_path,
        ])?;
        list.push_str(&format!("file '{part_path}'\n"));
    }
    let listed = dir.join("parts.txt");
    std::fs::write(&listed, list).map_err(|e| format!("the concat list wasn't written: {e}"))?;
    let path = dir.join("size-change.mp4");
    made_by_ffmpeg(&[
        "-f", "concat", "-safe", "0", "-i", &listed.to_string_lossy(), "-c", "copy", &path.to_string_lossy(),
    ])?;
    Ok(Clip {
        stem: "size-change",
        about: "the clip whose size changes midway (AV1, 12 frames of 320 × 240, then 12 of 160 × 90)",
        path,
        sizes: [vec![FIRST_PART; FRAMES_A_PART], vec![SECOND_PART; FRAMES_A_PART]].concat(),
    })
}

fn clips(dir: &Path) -> Result<Vec<Clip>, String> {
    Ok(vec![
        committed_clip("hevc12_fixture", "the codecs' fixture hevc12_fixture.mp4 (HEVC 12-bit, one 64 × 64 frame)"),
        committed_clip("vp9_10_fixture", "the codecs' fixture vp9_10_fixture.mp4 (VP9 10-bit, one 64 × 64 frame)"),
        clip_whose_size_changes_midway(dir).map_err(|why| {
            format!("BLOCKED: {ID}: the clip whose size changes midway can't be made here ({why}); unblock: brew install ffmpeg, with libsvtav1")
        })?,
    ])
}

fn ran(job: Value, planted: &Planted) -> Value {
    run(job.as_object().expect("a job object"), &Caps::default(), planted).0
}

fn i420_bytes((w, h): (usize, usize)) -> usize {
    w * h + 2 * w.div_ceil(2) * h.div_ceil(2)
}

fn scaled_size((w, h): (usize, usize)) -> (usize, usize) {
    (
        ((w as f64 * SCALE) as usize).max(2) & !1,
        ((h as f64 * SCALE) as usize).max(2) & !1,
    )
}

fn scaled_as_the_merge_base_scales(planes: &[u8], (pw, ph): (usize, usize)) -> Vec<u8> {
    let (w, h) = scaled_size((pw, ph));
    let luma = (pw, ph, w, h);
    let chroma = (pw.div_ceil(2), ph.div_ceil(2), w / 2, h / 2);
    let mut out = Vec::with_capacity(i420_bytes((w, h)));
    let mut at = 0;
    for (sw, sh, dw, dh) in [luma, chroma, chroma] {
        for y in 0..dh {
            for x in 0..dw {
                out.push(planes[at + (y * sh / dh) * sw + x * sw / dw]);
            }
        }
        at += sw * sh;
    }
    out
}

fn merge_base_frames(clip: &Clip, dir: &Path) -> Result<Vec<Frame>, String> {
    let out = dir.join(format!("{}-decoded", clip.stem));
    let reply = ran(json!({"op": "decode", "path": clip.path, "out": out}), &Planted::default());
    let blocked = |why: String| format!("BLOCKED: {ID}: the merge base's proxy of {} can't be made here: {why}", clip.about);
    let frames = reply["decoded"]["streams"]
        .as_array()
        .and_then(|s| s.iter().find(|s| s["type"] == "video"))
        .and_then(|s| s["frames"].as_array())
        .ok_or_else(|| blocked(format!("the decode job gave no video frames; it answered {reply}")))?;
    if frames.len() != clip.sizes.len() {
        return Err(blocked(format!(
            "the decode job gave {} frames, and the clip holds {}",
            frames.len(),
            clip.sizes.len()
        )));
    }
    frames
        .iter()
        .zip(&clip.sizes)
        .enumerate()
        .map(|(k, (frame, &picture))| {
            let file = out.join(frame["file"].as_str().unwrap_or_default());
            let planes = std::fs::read(&file).map_err(|e| blocked(format!("frame {k}'s planes don't read: {e}")))?;
            if planes.len() != i420_bytes(picture) {
                return Err(blocked(format!(
                    "the decode job's frame {k} holds {} B, not the {} B of the clip's {} × {} picture there",
                    planes.len(),
                    i420_bytes(picture),
                    picture.0,
                    picture.1
                )));
            }
            Ok(Frame {
                pts: frame["pts"].clone(),
                picture,
                scaled: scaled_size(picture),
                bytes: scaled_as_the_merge_base_scales(&planes, picture),
            })
        })
        .collect()
}

fn merge_base_head(frames: &[Frame]) -> String {
    let size = frames.last().map_or([0, 0], |f| [f.scaled.0, f.scaled.1]);
    let pts: Vec<Value> = frames.iter().map(|f| f.pts.clone()).collect();
    format!("{}\n", json!({"proxy": 1, "gop": GOP, "scale": SCALE, "size": size, "pts": pts}))
}

fn judged(clip: &Clip, dir: &Path, planted: &Planted) -> Verdict {
    let frames = match merge_base_frames(clip, dir) {
        Ok(frames) => frames,
        Err(why) => return Verdict::Blocked(why),
    };
    let out = dir.join(format!("{}.proxy", clip.stem));
    let reply = ran(
        json!({"op": "proxy", "path": clip.path, "out": out, "scale": SCALE, "gop": GOP}),
        planted,
    );
    let Ok(bytes) = std::fs::read(&out) else {
        return Verdict::Differs(format!("{}: the proxy job wrote no file; it answered {reply}", clip.about));
    };
    let Some(cut) = bytes.iter().position(|b| *b == b'\n') else {
        return Verdict::Differs(format!("{}: the proxy holds no head line", clip.about));
    };
    let (head, body) = bytes.split_at(cut + 1);
    let mut at = 0;
    for (k, frame) in frames.iter().enumerate() {
        let end = at + frame.bytes.len();
        let wrote = body.get(at..end);
        if wrote != Some(frame.bytes.as_slice()) {
            let how = match wrote {
                None => format!("the proxy's frames end at byte {} of its body", body.len()),
                Some(w) => {
                    let first = w.iter().zip(&frame.bytes).position(|(a, b)| a != b).unwrap_or(0);
                    format!("its bytes first differ at byte {first} of the frame")
                }
            };
            return Verdict::Differs(format!(
                "{}: frame {k} of {} (pts {}, a {} × {} picture the merge base scales to {} × {}, bytes {at}..{end} of the body) isn't the merge base's: {how}",
                clip.about,
                frames.len(),
                frame.pts,
                frame.picture.0,
                frame.picture.1,
                frame.scaled.0,
                frame.scaled.1
            ));
        }
        at = end;
    }
    if body.len() != at {
        return Verdict::Differs(format!(
            "{}: the proxy's body holds {} B, and the merge base's {at} B",
            clip.about,
            body.len()
        ));
    }
    let want = merge_base_head(&frames);
    if head != want.as_bytes() {
        return Verdict::Differs(format!(
            "{}: the proxy's head line {} isn't the merge base's {}",
            clip.about,
            String::from_utf8_lossy(head).trim_end(),
            want.trim_end()
        ));
    }
    Verdict::Same
}

fn verdicts(tag: &str, planted: &Planted) -> Vec<(String, Verdict)> {
    let scratch = Scratch::new(tag);
    let clips = clips(&scratch.0).unwrap_or_else(|why| panic!("{why}"));
    clips
        .iter()
        .map(|clip| (clip.about.to_string(), judged(clip, &scratch.0, planted)))
        .collect()
}

fn listed(verdicts: &[(String, Verdict)]) -> String {
    verdicts
        .iter()
        .map(|(clip, v)| match v {
            Verdict::Same => format!("{clip}: the merge base's bytes"),
            Verdict::Differs(why) | Verdict::Blocked(why) => why.clone(),
        })
        .collect::<Vec<_>>()
        .join("; ")
}

#[test]
fn ac2_the_proxys_bytes_equal_the_merge_bases_for_the_codecs_fixtures_and_a_clip_whose_size_changes_midway() {
    let verdicts = verdicts("same", &Planted::default());
    println!("{ID}: {}", listed(&verdicts));
    let differs = verdicts.iter().any(|(_, v)| matches!(v, Verdict::Differs(_)));
    let blocked = verdicts.iter().any(|(_, v)| matches!(v, Verdict::Blocked(_)));
    assert!(
        !differs,
        "{ID}: the proxy's bytes equal the merge base's for every clip: {}",
        listed(&verdicts)
    );
    assert!(!blocked, "BLOCKED: {ID}: {}", listed(&verdicts));
}

#[test]
fn ac2_a_planted_proxy_that_sizes_every_picture_by_the_first_fails_on_the_size_changing_clip_naming_frame_12() {
    let verdicts = verdicts("planted", &Planted::one(PLANT));
    println!("{ID}: planted {PLANT}: {}", listed(&verdicts));
    if verdicts.iter().any(|(_, v)| matches!(v, Verdict::Blocked(_))) {
        panic!("BLOCKED: {ID}: planted {PLANT}: {}", listed(&verdicts));
    }
    let named = format!("frame {FRAMES_A_PART} of {}", 2 * FRAMES_A_PART);
    let failed_on_the_last_alone = match verdicts.as_slice() {
        [(_, Verdict::Same), (_, Verdict::Same), (_, Verdict::Differs(why))] => why.contains(&named),
        _ => false,
    };
    assert!(
        failed_on_the_last_alone,
        "{ID}: a planted proxy that sizes every picture by the first ({PLANT}) passes on the one-frame fixtures and fails on the last clip, whose size changes midway, naming {named}, the first 160 × 90 picture; it gave {}",
        listed(&verdicts)
    );
}
