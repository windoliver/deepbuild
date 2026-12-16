mod clips;

use std::path::PathBuf;

use deep_codecs::{run, Caps, Planted};
use serde_json::{json, Value};

use clips::{ffmpeg, h264_film, Folder};

const ID: &str = "#2663.56a05dc8";
const SCALE: f64 = 0.3;
const GOP: u64 = 1;
const PLANT: &str = "proxy_sizes_by_first";
const FILM: (usize, usize) = (320, 240);
const SMALL: (usize, usize) = (160, 90);
const LARGE: (usize, usize) = (320, 240);

struct Clip {
    name: String,
    path: PathBuf,
    sizes: Vec<(usize, usize)>,
}

struct Picture {
    size: (usize, usize),
    planes: Vec<u8>,
}

enum Decoded {
    Refused(Value),
    Undecodable(Value),
    Pictures(Vec<Value>, Vec<Picture>),
}

struct MergeBase {
    header: String,
    frames: Vec<Vec<u8>>,
    sizes: Vec<((usize, usize), (usize, usize))>,
}

fn i420_bytes((w, h): (usize, usize)) -> usize {
    w * h + 2 * w.div_ceil(2) * h.div_ceil(2)
}

fn committed(name: &str) -> Clip {
    Clip {
        name: name.into(),
        path: PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("src").join(name),
        sizes: vec![(64, 64)],
    }
}

fn source((w, h): (usize, usize)) -> String {
    format!("testsrc2=size={w}x{h}:rate=30:duration=0.4")
}

fn vp9_size_changing_midway(folder: &Folder, name: &str, sizes: [(usize, usize); 2]) -> Clip {
    let parts: Vec<PathBuf> = sizes
        .iter()
        .enumerate()
        .map(|(k, size)| {
            let out = folder.join(&format!("{name}-{k}.webm"));
            ffmpeg(&[
                "-f", "lavfi", "-i", &source(*size), "-an", "-c:v", "libvpx-vp9", "-b:v", "300k",
                "-g", "12", "-auto-alt-ref", "0", "-lag-in-frames", "0",
                out.to_str().expect("a UTF-8 path"),
            ]);
            out
        })
        .collect();
    let list = folder.join(&format!("{name}.txt"));
    let listed: String = parts
        .iter()
        .map(|p| format!("file '{}'\n", p.display()))
        .collect();
    std::fs::write(&list, listed).expect("the concat list");
    let out = folder.join(name);
    ffmpeg(&[
        "-f", "concat", "-safe", "0", "-i", list.to_str().expect("a UTF-8 path"), "-c", "copy",
        out.to_str().expect("a UTF-8 path"),
    ]);
    Clip {
        name: name.into(),
        path: out,
        sizes: sizes.to_vec(),
    }
}

fn h264_size_changing_midway(folder: &Folder, name: &str, sizes: [(usize, usize); 2]) -> Clip {
    let mut joined = Vec::new();
    for (k, size) in sizes.iter().enumerate() {
        let out = folder.join(&format!("{name}-{k}.h264"));
        ffmpeg(&[
            "-f", "lavfi", "-i", &source(*size), "-an", "-c:v", "libx264", "-preset", "veryfast",
            "-bf", "0", "-pix_fmt", "yuv420p", "-f", "h264", out.to_str().expect("a UTF-8 path"),
        ]);
        joined.extend(std::fs::read(&out).expect("an H.264 part"));
    }
    let stream = folder.join(&format!("{name}.h264"));
    std::fs::write(&stream, joined).expect("the joined stream");
    let out = folder.join(name);
    ffmpeg(&[
        "-fflags", "+genpts", "-f", "h264", "-framerate", "30", "-i",
        stream.to_str().expect("a UTF-8 path"), "-c", "copy", out.to_str().expect("a UTF-8 path"),
    ]);
    Clip {
        name: name.into(),
        path: out,
        sizes: sizes.to_vec(),
    }
}

fn the_codecs_fixtures(folder: &Folder) -> Vec<Clip> {
    vec![
        committed("hevc12_fixture.mp4"),
        committed("vp9_10_fixture.mp4"),
        Clip {
            name: "b-frames.mp4".into(),
            path: h264_film(folder, "b-frames.mp4", FILM, 1.0, "300k"),
            sizes: vec![FILM],
        },
        vp9_size_changing_midway(folder, "grows-midway.webm", [SMALL, LARGE]),
        vp9_size_changing_midway(folder, "shrinks-midway.webm", [LARGE, SMALL]),
        h264_size_changing_midway(folder, "grows-midway.mp4", [SMALL, LARGE]),
        h264_size_changing_midway(folder, "shrinks-midway.mp4", [LARGE, SMALL]),
    ]
}

fn job(value: Value, planted: &Planted) -> Value {
    run(value.as_object().expect("a job"), &Caps::default(), planted).0
}

fn decoded(folder: &Folder, clip: &Clip) -> Result<Decoded, String> {
    let out = folder.join(&format!("{}-decoded", clip.name));
    let reply = job(
        json!({"op": "decode", "path": clip.path, "out": out}),
        &Planted::default(),
    );
    if reply["refused"]["code"] == "unsupported_codec" {
        return Ok(Decoded::Refused(reply));
    }
    if reply["refused"]["code"] == "undecodable" && clip.sizes.len() > 1 {
        return Ok(Decoded::Undecodable(reply));
    }
    let frames = reply["decoded"]["streams"]
        .as_array()
        .and_then(|s| s.iter().find(|s| s["type"] == "video"))
        .and_then(|s| s["frames"].as_array())
        .filter(|f| !f.is_empty())
        .ok_or_else(|| format!("{} decodes to no video frame here: {reply}", clip.name))?;
    let mut pictures = Vec::new();
    for (k, frame) in frames.iter().enumerate() {
        let planes = std::fs::read(out.join(frame["file"].as_str().unwrap_or_default()))
            .map_err(|e| format!("{}: frame {k}'s decoded file can't be read: {e}", clip.name))?;
        let size = *clip
            .sizes
            .iter()
            .find(|s| i420_bytes(**s) == planes.len())
            .ok_or_else(|| {
                format!(
                    "{}: frame {k} decodes to {} bytes, the I420 of none of its sizes {:?}",
                    clip.name,
                    planes.len(),
                    clip.sizes
                )
            })?;
        pictures.push(Picture { size, planes });
    }
    let pts = frames.iter().map(|f| f["pts"].clone()).collect();
    Ok(Decoded::Pictures(pts, pictures))
}

fn changes_size(clip: &Clip, pictures: &[Picture]) -> bool {
    clip.sizes.len() > 1
        && clip
            .sizes
            .iter()
            .all(|s| pictures.iter().any(|p| p.size == *s))
}

fn sizes_of(pictures: &[Picture]) -> Vec<(usize, usize)> {
    let mut runs: Vec<(usize, usize)> = Vec::new();
    for p in pictures {
        if runs.last() != Some(&p.size) {
            runs.push(p.size);
        }
    }
    runs
}

fn refusal_problems(folder: &Folder, clip: &Clip, refused: &Value) -> Vec<String> {
    let out = folder.join(&format!("{}.proxy", clip.name));
    let reply = job(
        json!({"op": "proxy", "path": clip.path, "out": out, "scale": SCALE, "gop": GOP}),
        &Planted::default(),
    );
    match (reply == *refused, out.exists()) {
        (true, false) => Vec::new(),
        _ => vec![format!(
            "{}: this machine's decode refuses it as {refused}, as the merge base's proxy does, but the proxy answers {reply}{}",
            clip.name,
            if out.exists() { " and writes a file" } else { "" }
        )],
    }
}

fn merge_base_proxy(pts: Vec<Value>, pictures: &[Picture]) -> MergeBase {
    let mut size = [0usize; 2];
    let mut frames = Vec::new();
    let mut sizes = Vec::new();
    for p in pictures {
        let (pw, ph) = p.size;
        let (w, h) = (
            ((pw as f64 * SCALE) as usize).max(2) & !1,
            ((ph as f64 * SCALE) as usize).max(2) & !1,
        );
        size = [w, h];
        let planes = [(pw, ph, w, h), (pw.div_ceil(2), ph.div_ceil(2), w / 2, h / 2)];
        let mut frame = Vec::new();
        let mut at = 0;
        for (sw, sh, dw, dh) in [planes[0], planes[1], planes[1]] {
            for y in 0..dh {
                for x in 0..dw {
                    frame.push(p.planes[at + (y * sh / dh) * sw + x * sw / dw]);
                }
            }
            at += sw * sh;
        }
        frames.push(frame);
        sizes.push(((w, h), p.size));
    }
    let header =
        json!({"proxy": 1, "gop": GOP, "scale": SCALE, "size": size, "pts": pts}).to_string();
    MergeBase {
        header,
        frames,
        sizes,
    }
}

fn differences(clip: &Clip, written: &[u8], base: &MergeBase) -> Vec<String> {
    let name = &clip.name;
    let Some(line) = written.iter().position(|b| *b == b'\n') else {
        return vec![format!("{name}: the proxy holds no header line")];
    };
    let mut problems = Vec::new();
    let header = String::from_utf8_lossy(&written[..line]);
    if header != base.header {
        problems.push(format!(
            "{name}: its header is {header}, the merge base's {}",
            base.header
        ));
    }
    let body = &written[line + 1..];
    let mut at = 0;
    let mut differing = Vec::new();
    for (k, frame) in base.frames.iter().enumerate() {
        if body.get(at..at + frame.len()) != Some(frame.as_slice()) {
            differing.push(k);
        }
        at += frame.len();
    }
    let n = base.frames.len();
    if let (Some(first), Some(last)) = (differing.first(), differing.last()) {
        let ((w, h), (pw, ph)) = base.sizes[*first];
        let ((lw, lh), (lpw, lph)) = base.sizes[*last];
        problems.push(format!(
            "{name}: frame {first} of {n} isn't the merge base's {w}×{h} from its {pw}×{ph} picture, nor are {} frames after it to frame {last}, the merge base's {lw}×{lh} from its {lpw}×{lph} picture",
            differing.len() - 1
        ));
    }
    if body.len() != at {
        problems.push(format!(
            "{name}: the proxy holds {} bytes of frames, the merge base's {at}",
            body.len()
        ));
    }
    problems
}

fn proxy_problems(folder: &Folder, clip: &Clip, base: &MergeBase, planted: &Planted) -> Vec<String> {
    let out = folder.join(&format!("{}.proxy", clip.name));
    let reply = job(
        json!({"op": "proxy", "path": clip.path, "out": out, "scale": SCALE, "gop": GOP}),
        planted,
    );
    match (reply.get("proxy"), std::fs::read(&out)) {
        (Some(_), Ok(written)) => differences(clip, &written, base),
        _ => vec![format!("{}: the proxy job answers {reply}", clip.name)],
    }
}

#[test]
fn ac2_the_proxys_bytes_equal_the_merge_bases_for_every_clip_in_the_codecs_fixtures() {
    let folder = Folder::new("proxy-bytes");
    let mut blocked = Vec::new();
    let mut problems = Vec::new();
    let mut changing = Vec::new();
    for clip in the_codecs_fixtures(&folder) {
        match decoded(&folder, &clip) {
            Err(why) => blocked.push(why),
            Ok(Decoded::Refused(refused)) => {
                eprintln!("{ID}: {}: refused here as {refused}", clip.name);
                problems.extend(refusal_problems(&folder, &clip, &refused));
            }
            Ok(Decoded::Undecodable(reply)) => {
                eprintln!(
                    "{ID}: {}: this machine's decode can't read it past its size change, so its merge-base bytes aren't rebuilt here: {reply}",
                    clip.name
                );
            }
            Ok(Decoded::Pictures(pts, pictures)) => {
                eprintln!(
                    "{ID}: {}: {} frames, decoded at {:?}",
                    clip.name,
                    pictures.len(),
                    sizes_of(&pictures)
                );
                if changes_size(&clip, &pictures) {
                    changing.push(clip.name.clone());
                }
                let base = merge_base_proxy(pts, &pictures);
                problems.extend(proxy_problems(&folder, &clip, &base, &Planted::default()));
            }
        }
    }
    if changing.is_empty() {
        blocked.push("no clip whose size changes midway decodes here at both its sizes".into());
    }
    assert!(
        blocked.is_empty(),
        "BLOCKED: {ID}: the merge base's proxy bytes can't be read for every clip: {}",
        blocked.join("; ")
    );
    assert!(problems.is_empty(), "{ID}: {}", problems.join("; "));
}

#[test]
fn ac2_a_planted_proxy_that_sizes_every_picture_by_the_first_fails_on_the_clip_whose_size_changes_midway_naming_the_frame(
) {
    let folder = Folder::new("proxy-sized-by-first");
    let mut tried = Vec::new();
    for clip in the_codecs_fixtures(&folder) {
        if clip.sizes.len() < 2 {
            continue;
        }
        let Ok(Decoded::Pictures(pts, pictures)) = decoded(&folder, &clip) else {
            continue;
        };
        if !changes_size(&clip, &pictures) {
            continue;
        }
        let (w, h) = clip.sizes[1];
        let base = merge_base_proxy(pts, &pictures);
        let problems = proxy_problems(&folder, &clip, &base, &Planted::one(PLANT));
        eprintln!("{ID}: planted {PLANT} on {}: {}", clip.name, problems.join("; "));
        let later = format!("from its {w}×{h} picture");
        assert!(
            problems.iter().any(|p| p.contains(": frame ") && p.contains(&later)),
            "{ID}: the planted proxy {PLANT} passes on {}: no frame from its {w}×{h} pictures differs from the merge base's",
            clip.name
        );
        tried.push(clip.name);
    }
    assert!(
        !tried.is_empty(),
        "BLOCKED: {ID}: no clip whose size changes midway decodes here at both its sizes"
    );
}
