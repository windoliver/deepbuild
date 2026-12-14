//! Issue #498: the decode worker and the encode tool (canvas primitives: Decode worker; Export:
//! encode job). The decode worker is the trusted ring's host for the codecs seam: every probe,
//! decode and proxy runs in it, a process of its own that enters a sandbox with no network and no
//! devices before it reads a byte, holds files to its caps, and refuses a file that points
//! anywhere else without opening it. It never encodes: an export's frames go to the encode tool,
//! another process, which runs the platform's encoder and names itself in the export's record.
//!
//! Probes keep every presentation time as a rational in the stream's own ticks, never rounded to
//! flicks, and name each color field they assumed (`color`).

#[cfg(target_os = "macos")]
mod apple;
mod audio;
#[cfg(any(test, not(any(target_os = "macos", target_arch = "wasm32"))))]
mod av1;
pub mod catalog;
mod chunks;
pub mod color;
mod export;
mod flac;
mod hdr;
pub mod hdr_video;
mod helper;
#[cfg(target_os = "linux")]
pub mod linux;
mod live;
pub mod maps;
mod meshes;
mod mkv;
pub mod mov;
pub mod mp4;
mod mux;
mod ogg;
mod pipe;
pub mod sound;
mod still;
mod stream;
#[cfg(target_os = "macos")]
pub mod surface;
pub mod table;
mod turn;
mod vp9;
mod wav;
use mux::{full_box, mp4_box, mux};

use std::borrow::Cow;
use std::collections::{BTreeSet, HashMap};
use std::fs::File;
use std::io::{BufWriter, Read, Seek, SeekFrom, Write};
use std::path::PathBuf;

use deep_canvas_cells::recording::Converted;
pub use helper::{Helper, HELPER_LIMIT};
pub use live::{serve_live, LIVE_MAGIC};
pub use meshes::{serve_meshes, MeshProbe};
pub use pipe::TerminalDecode;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

/// One second in flicks.
const FLICKS: i64 = 705_600_000;

/// The worker's caps (the Decode worker's `caps`); a file over any one is refused, naming it.
#[derive(Clone, Copy)]
pub struct Caps {
    pub max_bytes: u64,
    pub max_duration: u64,
    pub max_pixels: u64,
    pub max_decoded_bytes: u64,
}

impl Default for Caps {
    /// 4 GiB, three hours and an 8K frame.
    fn default() -> Self {
        Caps {
            max_bytes: 4 << 30,
            max_duration: 3 * 3600,
            max_pixels: 7680 * 4320,
            max_decoded_bytes: deep_hdr::DECODED_CAP,
        }
    }
}

impl Caps {
    pub fn json(&self) -> Value {
        json!({"max_bytes": self.max_bytes, "max_duration": self.max_duration, "max_pixels": self.max_pixels,
            "max_decoded_bytes": self.max_decoded_bytes})
    }

    fn from_json(v: &Value) -> Caps {
        let d = Caps::default();
        let n = |k: &str, or: u64| v.get(k).and_then(Value::as_u64).unwrap_or(or);
        Caps {
            max_bytes: n("max_bytes", d.max_bytes),
            max_duration: n("max_duration", d.max_duration),
            max_pixels: n("max_pixels", d.max_pixels),
            max_decoded_bytes: n("max_decoded_bytes", d.max_decoded_bytes),
        }
    }
}

/// The wrong programs a worker can be started as, only to prove a test fails on one.
#[derive(Clone, Default)]
pub struct Planted(BTreeSet<String>);

impl Planted {
    pub fn one(name: &str) -> Planted {
        Planted(BTreeSet::from([name.to_string()]))
    }
    fn is(&self, name: &str) -> bool {
        self.0.contains(name)
    }
    fn names(&self) -> impl Iterator<Item = &str> {
        self.0.iter().map(String::as_str)
    }
}

fn refused(code: &str, extra: Value) -> Value {
    let mut r = json!({"code": code});
    if let (Value::Object(r), Value::Object(e)) = (&mut r, extra) {
        r.extend(e);
    }
    json!({"refused": r})
}

fn sha256(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn reduce(n: i64, d: i64) -> [i64; 2] {
    fn gcd(a: i64, b: i64) -> i64 {
        if b == 0 {
            a.abs()
        } else {
            gcd(b, a % b)
        }
    }
    let g = gcd(n, d).max(1);
    [n / g, d / g]
}

/// What a file is, by its first bytes.
enum Format<'a> {
    Wav(wav::Wav),
    /// #154: a score's stem, decoded whole, with its loop points.
    Flac(flac::Flac),
    Png(u32, u32, bool),
    /// #1488: a JPEG, probed and decoded here, its EXIF orientation applied.
    Jpeg(still::Jpeg),
    /// #1488: a still in another format, read by the platform's decoder and converted at intake.
    Other(still::Other),
    Playlist(&'a str),
    Movie(mp4::Movie),
    /// #503: an audio file in another container (audio.rs).
    Audio(audio::Track),
}

fn format(data: &[u8]) -> Result<Format<'_>, Value> {
    if data.starts_with(b"RIFF") && data.get(8..12) == Some(b"WAVE") {
        return wav::parse(data)
            .map(Format::Wav)
            .ok_or_else(|| match wav::tag(data) {
                Some(t) if t != 1 && t != 3 => audio::unsupported(&wav::tag_name(t)),
                _ => refused(
                    "unreadable",
                    json!({"why": "a WAVE file without fmt and data"}),
                ),
            });
    }
    if data.starts_with(b"fLaC") {
        return flac::parse(data)
            .map(Format::Flac)
            .map_err(|why| refused("unreadable", json!({"why": why})));
    }
    if data.starts_with(b"\x89PNG\r\n\x1a\n") && data.len() >= 24 {
        let srgb = data.windows(4).take(4096).any(|w| w == b"sRGB");
        return Ok(Format::Png(
            mp4::be32(&data[16..]),
            mp4::be32(&data[20..]),
            srgb,
        ));
    }
    if data.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return still::jpeg(data).map(Format::Jpeg).ok_or_else(|| {
            refused(
                "unreadable",
                json!({"why": "a JPEG whose header doesn't read"}),
            )
        });
    }
    if still::is_other(data) {
        return still::other(data).map(Format::Other);
    }
    if let Ok(text) = std::str::from_utf8(data) {
        if text.trim_start().starts_with("#EXTM3U") {
            return Ok(Format::Playlist(text));
        }
    }
    if data.starts_with(&[0x1a, 0x45, 0xdf, 0xa3]) {
        if let Some(movie) = mkv::movie(data) {
            return movie.map(Format::Movie);
        }
    }
    if let Some(read) = audio::read(data) {
        return read.map(Format::Audio);
    }
    let movie = mp4::parse(data).ok_or_else(|| {
        refused(
            "unreadable",
            json!({"why": "not a format the worker reads"}),
        )
    })?;
    backed(movie).map(Format::Movie)
}

fn backed(movie: mp4::Movie) -> Result<mp4::Movie, Value> {
    match movie.unbacked {
        Some(u) => Err(refused(
            "count_unbacked",
            json!({"box": String::from_utf8_lossy(&u.kind), "count": u.count, "limit": u.limit}),
        )),
        None => Ok(movie),
    }
}

/// The planted worker that follows what a file points at: one request to it.
fn follow(url: &str) {
    let Some(rest) = url.strip_prefix("http://") else {
        return;
    };
    let host = rest.split('/').next().unwrap_or_default();
    if let Ok(mut s) = std::net::TcpStream::connect(host) {
        let _ = s.set_read_timeout(Some(std::time::Duration::from_secs(2)));
        let _ = write!(
            s,
            "GET /{} HTTP/1.0\r\nHost: {host}\r\n\r\n",
            rest.split_once('/').map_or("", |r| r.1)
        );
        let _ = s.read_to_end(&mut Vec::new());
    }
}

/// A file read and held to the caps: its bytes, its hash and what it is, or a refusal.
struct Opened {
    data: Vec<u8>,
    sha: String,
}

fn open(path: &str, caps: &Caps, planted: &Planted) -> Result<Opened, (Value, Option<String>)> {
    let len = std::fs::metadata(path)
        .map_err(|e| (refused("unreadable", json!({"why": e.to_string()})), None))?
        .len();
    if len > caps.max_bytes && !planted.is("skips_caps") {
        return Err((
            refused(
                "over_cap",
                json!({"cap": "max_bytes", "limit": caps.max_bytes}),
            ),
            None,
        ));
    }
    let data = std::fs::read(path)
        .map_err(|e| (refused("unreadable", json!({"why": e.to_string()})), None))?;
    let sha = sha256(&data);
    Ok(Opened { data, sha })
}

/// The first place a file points at, if any: a playlist's first entry or a movie's external data
/// reference. A file that points anywhere is refused without opening it.
fn points_at(f: &Format) -> Option<String> {
    match f {
        Format::Playlist(text) => Some(
            text.lines()
                .map(str::trim)
                .find(|l| !l.is_empty() && !l.starts_with('#'))
                .unwrap_or("(an entry the playlist names)")
                .to_string(),
        ),
        Format::Movie(m) => m.urls.first().cloned(),
        _ => None,
    }
}

/// A movie track's duration in whole and partial seconds, as (ticks, timescale).
fn seconds_over(ticks: i64, timescale: u32, cap: u64) -> bool {
    ticks as i128 > cap as i128 * timescale as i128
}

/// Each cap the file is over, as a refusal: duration, then pixels.
fn over_caps(f: &Format, caps: &Caps) -> Option<Value> {
    let (duration_over, pixels) = match f {
        Format::Wav(w) => (
            seconds_over(w.frames as i64, w.rate, caps.max_duration),
            0u64,
        ),
        Format::Flac(f) => (
            seconds_over(f.frames as i64, f.rate, caps.max_duration),
            0u64,
        ),
        Format::Png(w, h, _) => (false, *w as u64 * *h as u64),
        Format::Jpeg(j) => (false, j.stored[0] as u64 * j.stored[1] as u64),
        Format::Other(o) => (false, o.size[0] as u64 * o.size[1] as u64),
        Format::Movie(m) => (
            m.tracks
                .iter()
                .any(|t| seconds_over(t.span(m.timescale), t.timescale, caps.max_duration)),
            m.tracks
                .iter()
                .filter(|t| t.kind == mp4::Kind::Video)
                .map(|t| t.entry.width as u64 * t.entry.height as u64)
                .max()
                .unwrap_or(0),
        ),
        Format::Playlist(_) => (false, 0),
        Format::Audio(t) => (
            seconds_over(
                t.frames.unwrap_or(0) as i64,
                t.rate.max(1),
                caps.max_duration,
            ),
            0,
        ),
    };
    if duration_over {
        return Some(refused(
            "over_cap",
            json!({"cap": "max_duration", "limit": caps.max_duration}),
        ));
    }
    (pixels > caps.max_pixels).then(|| {
        refused(
            "over_cap",
            json!({"cap": "max_pixels", "limit": caps.max_pixels}),
        )
    })
}

/// #518: whether this machine's decode worker decodes `codec`, a video codec by its export name.
/// The build's own codecs always; AV1 and VP9 where the platform's decoder has them.
pub fn decodes(codec: &str) -> bool {
    match codec {
        "av1" | "vp9" => {
            #[cfg(target_os = "macos")]
            return apple::decodes_supplemental(if codec == "av1" { b"av01" } else { b"vp09" });
            #[cfg(not(target_os = "macos"))]
            return codec == "av1" && cfg!(not(target_arch = "wasm32"));
        }
        _ => true,
    }
}

fn codec(fourcc: &[u8; 4]) -> String {
    match fourcc {
        b"avc1" | b"avc3" => "h264".into(),
        b"hvc1" | b"hev1" => "hevc".into(),
        b"av01" => "av1".into(),
        b"vp09" => "vp9".into(),
        b"mp4v" => "mpeg4".into(),
        b"mp4a" => "aac".into(),
        other => String::from_utf8_lossy(other).trim().to_string(),
    }
}

/// A video track's color: its `colr` box, else its SPS, each field it leaves out assumed.
fn track_color(t: &mp4::Track, planted: &Planted) -> Value {
    let mut tags = (None, None, None);
    let mut range = None;
    if let Some(c) = t.entry.colr {
        let some = |v: u16| (v != 2).then_some(v);
        tags = (some(c.primaries), some(c.transfer), some(c.matrix));
        range = c.full_range;
    }
    if let Some((b"avcC", avcc)) = t.entry.config.as_ref().map(|(k, v)| (k, v)) {
        if let Some(s) = color::avc_sps(avcc).and_then(color::h264_signal) {
            if let Some((p, tr, m)) = s.description {
                let some = |v: u8| (v != 2).then_some(v as u16);
                tags = (tags.0.or(some(p)), tags.1.or(some(tr)), tags.2.or(some(m)));
            }
            range = range.or(s.full_range);
        }
    }
    color::describe(
        tags,
        range,
        t.entry.height as u32,
        planted.is("assumes_bt601"),
    )
}

/// A presentation time in ticks of `timescale` as the probe writes it: `[ticks, timescale]`, or
/// the planted probe's nearest flick.
fn time(ticks: i64, timescale: u32, planted: &Planted) -> Value {
    if planted.is("probe_rounds_to_flicks") {
        let f = (ticks as i128 * FLICKS as i128 * 2 + timescale as i128) / (2 * timescale as i128);
        return json!([f as i64, FLICKS]);
    }
    json!([ticks, timescale])
}

fn probe(f: &Format, data: &[u8], sha: &str, planted: &Planted) -> Value {
    let (kind, streams, decoder) = match f {
        Format::Wav(w) => (
            "audio",
            vec![
                json!({"index": 0, "type": "audio", "codec": w.codec(), "time_base": [1, w.rate],
                "sample_rate": w.rate, "channels": w.channels, "duration": [w.frames, w.rate]}),
            ],
            json!({"name": "deep-codecs wav", "version": env!("CARGO_PKG_VERSION")}),
        ),
        Format::Flac(f) => (
            "audio",
            vec![
                json!({"index": 0, "type": "audio", "codec": "flac", "time_base": [1, f.rate],
                "sample_rate": f.rate, "channels": f.channels, "duration": [f.frames, f.rate],
                "loop": f.loop_region.map(|(s, e)| json!([s, e]))}),
            ],
            json!({"name": "deep-codecs flac", "version": env!("CARGO_PKG_VERSION")}),
        ),
        Format::Png(w, h, srgb) => {
            let mut c = json!({"primaries": "bt709", "transfer": "srgb", "matrix": "rgb", "range": "full",
                "assumed": ["primaries", "transfer"]});
            if *srgb {
                c["assumed"] = json!([]);
            }
            (
                "image",
                vec![
                    json!({"index": 0, "type": "image", "codec": "png", "time_base": [1, 1],
                    "size": still::png_size(data, [*w, *h], planted.is(still::PLANT)), "color": c}),
                ],
                json!({"name": "image png", "version": "0.25"}),
            )
        }
        Format::Jpeg(j) => still::probe_jpeg(j, planted.is(still::PLANT)),
        Format::Other(o) => still::probe_other(o, planted.is(still::PLANT)),
        Format::Movie(m) => {
            let edits = !planted.is("ignores_edit_lists");
            let mut streams = (m.tracks.iter().enumerate())
                .filter(|(_, t)| matches!(t.kind, mp4::Kind::Video | mp4::Kind::Audio))
                .map(|(i, t)| {
                    let mut s = json!({"index": i, "codec": codec(&t.entry.fourcc),
                        "time_base": [1, t.timescale], "duration": [t.span(m.timescale), t.timescale]});
                    if t.kind == mp4::Kind::Audio {
                        // #503: the codec as ffprobe names it, an AAC stream's rate and channels
                        // as its decoder gives them, and a codec the list doesn't hold refused.
                        let (c, config) = audio::mp4_codec(&t.entry.fourcc, t.entry.config.as_ref());
                        let mut shape = (t.entry.sample_rate, u32::from(t.entry.channels));
                        if let Ok(audio::Codec::Aac) = c {
                            let first = audio::mp4_packets(t, data, 8);
                            shape = audio::aac_shape(&config, &first).map_or(shape, |a| (a.0, a.1));
                        }
                        s["type"] = json!("audio");
                        s["codec"] = json!(c.as_ref().map_or_else(String::clone, audio::Codec::name));
                        s["sample_rate"] = json!(shape.0);
                        s["channels"] = json!(shape.1);
                        if let Err(name) = c {
                            s["refused"] = audio::unsupported(&name)["refused"].take();
                        }
                        return s;
                    }
                    let shown = t.presented(m.timescale, edits);
                    let steps: BTreeSet<i64> = shown.windows(2).map(|w| w[1].1 - w[0].1).collect();
                    let rate = match steps.len() {
                        0 => json!(null),
                        1 => json!(reduce(t.timescale as i64, *steps.first().unwrap_or(&1))),
                        _ => json!("variable"),
                    };
                    s["type"] = json!("video");
                    s["frame_rate"] = rate;
                    // #1488: the size it shows at, its track header's turn applied, and the turn.
                    let (w, h) = (t.entry.width as usize, t.entry.height as usize);
                    s["size"] = json!(turn::size(w, h, t.rotation));
                    if t.rotation != 0 {
                        s["rotation"] = json!(t.rotation);
                    }
                    s["color"] = track_color(t, planted);
                    s["depth"] = json!(color::depth(&t.entry.fourcc, t.entry.config.as_ref()));
                    // #157: ProRes 4444's alpha is full range, its colour limited.
                    if &t.entry.fourcc == b"ap4h" {
                        s["alpha"] = json!({"range": "full"});
                    }
                    s["pts"] = shown.iter().map(|(_, p)| time(*p, t.timescale, planted)).collect();
                    s
                })
                .collect::<Vec<_>>();
            // #501: the timecode track, its first frame read from its sample.
            let at = m.tracks.iter().position(|t| t.kind == mp4::Kind::Timecode);
            if let (Some(i), Some(t)) = (at, m.timecode(data)) {
                // #157: its track's time base, as every stream lists one.
                streams.push(
                    json!({"index": i, "type": "timecode", "start_frame": t.start_frame,
                    "drop_frame": t.drop_frame, "rate": t.rate, "time_base": [1, m.tracks[i].timescale]}),
                );
            }
            if m.tracks.iter().any(|t| t.kind == mp4::Kind::Video) {
                ("video", streams, platform_decoder())
            } else {
                ("audio", streams, our_audio())
            }
        }
        Format::Playlist(_) => ("video", vec![], platform_decoder()),
        Format::Audio(t) => ("audio", vec![audio::probe(t)], our_audio()),
    };
    json!({"asset": {"sha256": sha, "kind": kind, "probe": {"streams": streams}, "decoder": decoder}})
}

/// #503: our own audio decoders, which read every listed audio format.
fn our_audio() -> Value {
    json!({"name": "deep-codecs audio", "version": env!("CARGO_PKG_VERSION")})
}

fn platform_decoder() -> Value {
    #[cfg(target_os = "macos")]
    return json!({"name": "VideoToolbox and AudioToolbox", "version": apple::os_version()});
    #[cfg(not(any(target_os = "macos", target_arch = "wasm32")))]
    return av1::decoder();
    #[cfg(target_arch = "wasm32")]
    json!({"name": "none", "version": "0"})
}

/// One job's options, from its JSON.
struct Job<'a> {
    v: &'a Map<String, Value>,
}

impl Job<'_> {
    fn s(&self, k: &str) -> Option<&str> {
        self.v.get(k).and_then(Value::as_str)
    }
}

/// The video samples of `t` a decode needs for the first `want` presented frames: each frame's
/// sample and time, and the samples to feed, from a sync sample two before the first needed.
fn video_plan(
    t: &mp4::Track,
    timescale: u32,
    edits: bool,
    want: Option<usize>,
    pick: Option<&[usize]>,
) -> (Vec<(usize, i64)>, Vec<usize>) {
    let shown = t.presented(timescale, edits);
    let chosen: Vec<(usize, i64)> = match pick {
        // #499: the frames named by their index in presentation order.
        Some(pick) => pick.iter().filter_map(|k| shown.get(*k).copied()).collect(),
        None => shown.into_iter().take(want.unwrap_or(usize::MAX)).collect(),
    };
    let (Some(lo), Some(hi)) = (
        chosen.iter().map(|c| c.0).min(),
        chosen.iter().map(|c| c.0).max(),
    ) else {
        return (chosen, Vec::new());
    };
    let syncs: Vec<usize> = (0..=lo).filter(|i| t.samples[*i].key).collect();
    let start = match syncs.len() {
        0 => 0,
        1 => syncs[0],
        n => syncs[n - 2],
    };
    (chosen, (start..=hi).collect())
}

/// Decodes `f` into `out`: video frames as I420 planes or BGRA, audio as f32, images as their
/// own pixels.
fn decode(
    f: &Format,
    data: &[u8],
    job: &Job,
    planted: &Planted,
    (probe_v, caps): (&Value, &Caps),
) -> Result<Value, String> {
    let out = PathBuf::from(job.s("out").ok_or("a decode names its out folder")?);
    std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
    let bgra = job.s("format") == Some("bgra");
    let linear = job.s("format") == Some("rgba32f");
    let want = job
        .v
        .get("video_frames")
        .and_then(Value::as_u64)
        .map(|n| n as usize);
    // #499: `frames: [k]` decodes only those frames (in presentation order), each from the sync
    // sample before it, and names each frame's planes by their SHA-256.
    let pick: Option<Vec<usize>> = job.v.get("frames").and_then(Value::as_array).map(|a| {
        a.iter()
            .filter_map(|k| k.as_u64().map(|k| k as usize))
            .collect()
    });
    let write =
        |name: &str, bytes: &[u8]| std::fs::write(out.join(name), bytes).map_err(|e| e.to_string());
    let mut streams = Vec::new();
    match f {
        Format::Wav(w) => {
            let samples = w.f32(data);
            write("0.f32", &f32_bytes(&samples))?;
            streams.push(
                json!({"index": 0, "type": "audio", "sample_rate": w.rate, "channels": w.channels,
                "first": [0, w.rate], "samples": w.frames, "file": "0.f32"}),
            );
        }
        Format::Flac(fl) => {
            write("0.f32", &f32_bytes(&fl.samples))?;
            streams.push(
                json!({"index": 0, "type": "audio", "sample_rate": fl.rate, "channels": fl.channels,
                "first": [0, fl.rate], "samples": fl.frames, "file": "0.f32",
                "loop": fl.loop_region.map(|(s, e)| json!([s, e]))}),
            );
        }
        Format::Png(..) | Format::Jpeg(_) | Format::Other(_) => {
            let ignores = planted.is(still::PLANT);
            let img = match f {
                Format::Other(o) => {
                    let png = o.png(ignores)?;
                    still::rgba(&png, false)?
                }
                _ => still::rgba(data, ignores)?,
            };
            let (w, h) = img.dimensions();
            let mut px = img.into_raw();
            if bgra {
                px.as_chunks_mut::<4>()
                    .0
                    .iter_mut()
                    .for_each(|p| p.swap(0, 2));
            }
            let frames = if want == Some(0) {
                vec![]
            } else {
                write("0-0.raw", &px)?;
                vec![json!({"pts": [0, 1], "file": "0-0.raw"})]
            };
            streams.push(json!({"index": 0, "type": "image", "size": [w, h], "frames": frames}));
        }
        Format::Movie(m) => {
            let edits = !planted.is("ignores_edit_lists");
            for (i, t) in m.tracks.iter().enumerate() {
                match t.kind {
                    mp4::Kind::Video => {
                        let color = &probe_v["asset"]["probe"]["streams"]
                            .as_array()
                            .and_then(|s| s.iter().find(|s| s["index"] == i))
                            .map(|s| s["color"].clone())
                            .unwrap_or_default();
                        let (chosen, feed) =
                            video_plan(t, m.timescale, edits, want, pick.as_deref());
                        let mut frames = Vec::new();
                        let (w, h) = (t.entry.width as usize, t.entry.height as usize);
                        let (w, h) = turn::size(w, h, t.rotation);
                        let mut size = [w, h];
                        if !chosen.is_empty() {
                            let wide = planted.is("reads_16bit_planes_as_8bit");
                            let depth = color::depth(&t.entry.fourcc, t.entry.config.as_ref());
                            let keep = linear && depth > 8;
                            let mut pictures = Vec::new();
                            video_frames(t, data, &feed, wide, keep, &mut |p| {
                                pictures.push(p);
                                Ok(())
                            })?;
                            let over = caps.max_pixels;
                            if pictures.iter().any(|p| (p.width * p.height) as u64 > over) {
                                return Err(OVER_PIXELS.into());
                            }
                            for (k, (sample, pts)) in chosen.iter().enumerate() {
                                let p = pictures
                                    .iter()
                                    .find(|p| p.sample == *sample)
                                    .ok_or_else(|| format!("sample {sample} didn't decode"))?;
                                // #1488: the planes turned as the track header shows them.
                                let prores = &t.entry.fourcc == b"ap4h";
                                let turn = if prores { 0 } else { t.rotation };
                                let planes = match keep {
                                    true => turn::i420_16(&p.planes, p.width, p.height, turn),
                                    false => turn::i420(&p.planes, p.width, p.height, turn),
                                };
                                let (w, h) = turn::size(p.width, p.height, turn);
                                size = [w, h];
                                let ext = match (linear, bgra) {
                                    (true, _) => "rgba32f",
                                    (_, true) => "bgra",
                                    _ => "yuv",
                                };
                                let name = format!("{i}-{k}.{ext}");
                                let matrix = color["matrix"].as_str().unwrap_or("bt709");
                                let bytes: Cow<[u8]> = match bgra {
                                    _ if linear && prores => {
                                        return Err("rgba32f frames come from 4:2:0 video".into())
                                    }
                                    _ if linear => Cow::Owned(
                                        hdr_video::linear_bytes(
                                            &planes,
                                            [w, h],
                                            if keep { depth } else { 8 },
                                            color,
                                            planted.is("hdr_video_clamps"),
                                        )
                                        .ok_or("a picture holds fewer samples than its size")?,
                                    ),
                                    // #157: ProRes 4444's 12-bit planes, its alpha straight.
                                    true if prores => {
                                        Cow::Owned(color::yuva12_to_bgra(&planes, w, h, matrix))
                                    }
                                    true => Cow::Owned(color::i420_to_bgra(
                                        &planes,
                                        w,
                                        h,
                                        color["matrix"].as_str().unwrap_or("bt709"),
                                        color["range"].as_str().unwrap_or("limited"),
                                    )),
                                    false => Cow::Borrowed(&planes),
                                };
                                write(&name, &bytes)?;
                                let mut frame =
                                    json!({"pts": time(*pts, t.timescale, planted), "file": name});
                                if pick.is_some() {
                                    frame["planes"] = json!(sha256(&planes));
                                }
                                frames.push(frame);
                            }
                        }
                        streams.push(
                            json!({"index": i, "type": "video", "size": size, "frames": frames}),
                        );
                    }
                    mp4::Kind::Audio => {
                        // #503: a stream in a codec the list doesn't hold is refused, naming it.
                        if let (Err(name), _) =
                            audio::mp4_codec(&t.entry.fourcc, t.entry.config.as_ref())
                        {
                            let mut s = audio::unsupported(&name);
                            s["index"] = json!(i);
                            s["type"] = json!("audio");
                            streams.push(s);
                            continue;
                        }
                        let (samples, first, rate, channels) =
                            audio::mp4_track(t, m.timescale, data, planted)?;
                        let name = format!("{i}.f32");
                        write(&name, &f32_bytes(&samples))?;
                        streams.push(json!({"index": i, "type": "audio", "sample_rate": rate,
                            "channels": channels, "first": first,
                            "samples": samples.len() / channels.max(1) as usize, "file": name}));
                    }
                    mp4::Kind::Timecode | mp4::Kind::Other => {}
                }
            }
        }
        Format::Playlist(_) => {}
        Format::Audio(t) => {
            let (mut samples, rate, channels) = audio::decode_trimmed(t)?;
            if planted.is("opus_other_arithmetic") && matches!(t.codec, Ok(audio::Codec::Opus)) {
                (samples.iter_mut()).for_each(|s| *s = (*s * 32768.0).round() / 32768.0);
            }
            write("0.f32", &f32_bytes(&samples))?;
            streams.push(
                json!({"index": 0, "type": "audio", "sample_rate": rate, "channels": channels,
                "first": [0, rate], "samples": samples.len() / channels.max(1) as usize, "file": "0.f32"}),
            );
        }
    }
    Ok(json!({"streams": streams}))
}

fn f32_bytes(samples: &[f32]) -> Vec<u8> {
    samples.iter().flat_map(|s| s.to_le_bytes()).collect()
}

#[cfg(target_os = "macos")]
fn video_frames(
    t: &mp4::Track,
    data: &[u8],
    feed: &[usize],
    wide_read_as_bytes: bool,
    keep_wide: bool,
    each: &mut dyn FnMut(apple::Picture) -> Result<(), String>,
) -> Result<(), String> {
    // #157: ProRes has no configuration box.
    let config = t.entry.config.as_ref();
    if config.is_none() && &t.entry.fourcc != b"ap4h" {
        return Err("a video track without its codec configuration".into());
    }
    let samples = fed(t, data, feed);
    let full = track_color(t, &Planted::default())["range"] == "full";
    apple::decode_video(
        t.entry.fourcc,
        config,
        (t.entry.width, t.entry.height),
        &samples,
        full,
        (
            color::depth(&t.entry.fourcc, config),
            wide_read_as_bytes,
            keep_wide,
        ),
        each,
    )
}

#[cfg(not(any(target_os = "macos", target_arch = "wasm32")))]
fn video_frames(
    t: &mp4::Track,
    data: &[u8],
    feed: &[usize],
    _: bool,
    _: bool,
    each: &mut dyn FnMut(Picture) -> Result<(), String>,
) -> Result<(), String> {
    match &t.entry.fourcc {
        b"av01" => av1::decode(&fed(t, data, feed), each),
        #[cfg(target_os = "linux")]
        b"avc1" | b"avc3" => linux::h264(t, &fed(t, data, feed), each),
        _ => Err(format!("no decoder for {}", codec(&t.entry.fourcc))),
    }
}

#[cfg(target_arch = "wasm32")]
fn video_frames(
    t: &mp4::Track,
    _: &[u8],
    _: &[usize],
    _: bool,
    _: bool,
    _: &mut dyn FnMut(Picture) -> Result<(), String>,
) -> Result<(), String> {
    Err(format!("no decoder for {}", codec(&t.entry.fourcc)))
}

#[cfg(not(target_arch = "wasm32"))]
fn fed<'a>(t: &mp4::Track, data: &'a [u8], feed: &[usize]) -> Vec<(usize, &'a [u8])> {
    feed.iter()
        .map(|i| {
            let s = &t.samples[*i];
            let range = s.offset as usize..(s.offset as usize).saturating_add(s.size as usize);
            (*i, data.get(range).unwrap_or_default())
        })
        .collect()
}

#[cfg(any(test, not(target_os = "macos")))]
struct Picture {
    sample: usize,
    width: usize,
    height: usize,
    planes: Vec<u8>,
}

/// A proxy: every frame decoded, scaled by `scale`, kept as raw I420 frames after a one-line
/// header. Every frame of it is whole, so it seeks as a GOP of 1 does; nothing is encoded.
fn proxy(f: &Format, data: &[u8], job: &Job, planted: &Planted) -> Result<Value, String> {
    let Format::Movie(m) = f else {
        return Err("a proxy is of a video".into());
    };
    let t = m
        .tracks
        .iter()
        .find(|t| t.kind == mp4::Kind::Video)
        .ok_or("no video track")?;
    let scale = job
        .v
        .get("scale")
        .and_then(Value::as_f64)
        .unwrap_or(1.0)
        .clamp(0.01, 1.0);
    let gop = job.v.get("gop").and_then(Value::as_u64).unwrap_or(1);
    let path = job.s("out").ok_or("a proxy names its out file")?;
    let (chosen, feed) = video_plan(t, m.timescale, true, None, None);
    let pts: Vec<_> = chosen.iter().map(|c| [c.1, t.timescale as i64]).collect();
    let head = |size: [usize; 2]| {
        let head = json!({"proxy": 1, "gop": gop, "scale": scale, "size": size, "pts": pts});
        format!("{head}\n")
    };
    let part = format!("{path}.part");
    let written = (|| {
        let mut out = ProxyOut::create(&part, planted.is("proxy_sizes_by_first"))?;
        let last_use: HashMap<usize, usize> =
            chosen.iter().enumerate().map(|(k, c)| (c.0, k)).collect();
        let mut held = HashMap::new();
        let mut next = 0;
        video_frames(t, data, &feed, false, false, &mut |p| {
            if last_use.contains_key(&p.sample) {
                held.entry(p.sample).or_insert(p);
            }
            while let Some(p) = chosen.get(next).and_then(|c| held.get(&c.0)) {
                out.put(&p.planes, (p.width, p.height), scale, &head)?;
                if last_use[&chosen[next].0] == next {
                    held.remove(&chosen[next].0);
                }
                next += 1;
            }
            Ok(())
        })?;
        for p in chosen[next..].iter().filter_map(|c| held.get(&c.0)) {
            out.put(&p.planes, (p.width, p.height), scale, &head)?;
        }
        out.finish(&part, path, &head)
    })();
    if written.is_err() {
        let _ = std::fs::remove_file(&part);
    }
    Ok(json!({"proxy": {"path": path, "sha256": written?, "gop": gop, "scale": scale}}))
}

struct ProxyOut {
    file: BufWriter<File>,
    sha: Sha256,
    head: String,
    size: [usize; 2],
    frame: Vec<u8>,
    sized_by_first: bool,
}

impl ProxyOut {
    fn create(part: &str, sized_by_first: bool) -> Result<ProxyOut, String> {
        Ok(ProxyOut {
            file: BufWriter::new(File::create(part).map_err(|e| e.to_string())?),
            sha: Sha256::new(),
            head: String::new(),
            size: [0, 0],
            frame: Vec::new(),
            sized_by_first,
        })
    }

    fn put(
        &mut self,
        planes: &[u8],
        (pw, ph): (usize, usize),
        scale: f64,
        head: &dyn Fn([usize; 2]) -> String,
    ) -> Result<(), String> {
        let (w, h) = match self.sized_by_first && !self.head.is_empty() {
            true => (self.size[0], self.size[1]),
            false => (
                ((pw as f64 * scale) as usize).max(2) & !1,
                ((ph as f64 * scale) as usize).max(2) & !1,
            ),
        };
        self.size = [w, h];
        let sides = [
            (pw, ph, w, h),
            (pw.div_ceil(2), ph.div_ceil(2), w / 2, h / 2),
        ];
        self.frame.clear();
        let mut at = 0;
        for (sw, sh, dw, dh) in [sides[0], sides[1], sides[1]] {
            for y in 0..dh {
                let row = at + (y * sh / dh) * sw;
                (self.frame).extend((0..dw).map(|x| planes[row + x * sw / dw]));
            }
            at += sw * sh;
        }
        if self.head.is_empty() {
            self.head = head(self.size);
            self.sha.update(self.head.as_bytes());
            (self.file.write_all(self.head.as_bytes())).map_err(|e| e.to_string())?;
        }
        self.sha.update(&self.frame);
        self.file.write_all(&self.frame).map_err(|e| e.to_string())
    }

    fn write(&mut self, bytes: &[u8]) -> Result<(), String> {
        self.sha.update(bytes);
        self.file.write_all(bytes).map_err(|e| e.to_string())
    }

    fn finish(
        mut self,
        part: &str,
        path: &str,
        head: &dyn Fn([usize; 2]) -> String,
    ) -> Result<String, String> {
        let io = |e: std::io::Error| e.to_string();
        self.file.flush().map_err(io)?;
        let last = head(self.size);
        if last != self.head {
            let mut body = File::open(part).map_err(io)?;
            body.seek(SeekFrom::Start(self.head.len() as u64))
                .map_err(io)?;
            let mut again = ProxyOut::create(path, false)?;
            again.write(last.as_bytes())?;
            let mut chunk = vec![0; 1 << 20];
            loop {
                match body.read(&mut chunk).map_err(io)? {
                    0 => break,
                    n => again.write(&chunk[..n])?,
                }
            }
            again.file.flush().map_err(io)?;
            std::fs::remove_file(part).map_err(io)?;
            self.sha = again.sha;
        } else {
            std::fs::rename(part, path).map_err(io)?;
        }
        Ok(self
            .sha
            .finalize()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect())
    }
}

/// The encode job: I420 frames (one file each) through the platform's H.264 encoder into an MP4.
fn encode(job: &Job) -> Result<Value, String> {
    let paths =
        (job.v.get("frames").and_then(Value::as_array)).ok_or("an encode names its frames")?;
    let frames = (paths.iter())
        .map(|p| std::fs::read(p.as_str().unwrap_or_default()).map_err(|e| e.to_string()));
    let pts: Vec<i64> = (job
        .v
        .get("pts")
        .and_then(Value::as_array)
        .ok_or("an encode names its times")?)
    .iter()
    .filter_map(Value::as_i64)
    .collect();
    let timescale = job
        .v
        .get("timescale")
        .and_then(Value::as_u64)
        .ok_or("an encode names its timescale")? as u32;
    let size = job
        .v
        .get("size")
        .and_then(Value::as_array)
        .ok_or("an encode names its size")?;
    let (w, h) = (
        size[0].as_u64().unwrap_or(0) as usize,
        size[1].as_u64().unwrap_or(0) as usize,
    );
    let out = job.s("out").ok_or("an encode names its out file")?;
    #[cfg(target_os = "macos")]
    {
        // #499: a proxy's encode names its GOP.
        let gop = job.v.get("gop").and_then(Value::as_u64).map(|g| g as u32);
        let (coded, avcc, hardware) =
            apple::encode_h264(frames, w, h, &pts, timescale as i32, gop)?;
        let bytes = mux(&coded, (b"avc1", b"avcC", &avcc), w, h, &pts, timescale);
        std::fs::write(out, &bytes).map_err(|e| e.to_string())?;
        Ok(
            json!({"encoder": {"name": "VideoToolbox H.264", "version": apple::os_version(), "hardware": hardware},
            "sha256": sha256(&bytes)}),
        )
    }
    #[cfg(target_arch = "wasm32")]
    {
        let _ = (frames, pts, timescale, w, h, out);
        Err("no encoder on this platform".into())
    }
    #[cfg(not(any(target_os = "macos", target_arch = "wasm32")))]
    {
        let gop = job.v.get("gop").and_then(Value::as_u64).map(|g| g as u32);
        let step = pts.windows(2).next().map_or(1, |w| (w[1] - w[0]).max(1)) as u64;
        let (coded, av1c) = av1::encode(frames, (w, h), (step, timescale as u64), gop)?;
        let bytes = mux(&coded, (b"av01", b"av1C", &av1c), w, h, &pts, timescale);
        std::fs::write(out, &bytes).map_err(|e| e.to_string())?;
        Ok(json!({"encoder": av1::encoder(), "sha256": sha256(&bytes)}))
    }
}

pub struct Coded {
    pub bytes: Vec<u8>,
    pub key: bool,
}

/// Runs one job in this process: a probe, decode or proxy of `path`, or an encode. Returns the
/// reply and the hash of the file the job read or wrote.
pub fn run(job: &Map<String, Value>, caps: &Caps, planted: &Planted) -> (Value, Option<String>) {
    let mut converted = None;
    let (mut reply, sha) = run_holding(job, caps, planted, &mut converted);
    if let (Some(c), Some(r)) = (converted, reply.as_object_mut()) {
        r.insert("decoded".into(), json!(c));
    }
    (reply, sha)
}

fn run_holding(
    job: &Map<String, Value>,
    caps: &Caps,
    planted: &Planted,
    converted: &mut Option<Converted>,
) -> (Value, Option<String>) {
    let job = Job { v: job };
    let op = job.s("op").unwrap_or_default();
    if op == "encode" {
        return match encode(&job) {
            Ok(v) => {
                let sha = v["sha256"].as_str().map(str::to_string);
                (v, sha)
            }
            Err(e) => (json!({"error": e}), None),
        };
    }
    // #501: an export's parts, their join and its PNG frames (export.rs).
    if op.starts_with("export.") {
        let v = export::run(op, &job, planted).unwrap_or_else(|e| e);
        let sha = v["sha256"].as_str().map(str::to_string);
        return (v, sha);
    }
    let Some(path) = job.s("path") else {
        return catalog::job(&job, planted);
    };
    let opened = match open(path, caps, planted) {
        Ok(o) => o,
        Err((r, sha)) => return (r, sha),
    };
    let sha = Some(opened.sha.clone());
    // #423: a material's map made ready for the GPU, its texels written to `out` (maps.rs).
    if op == "transcode" && job.s("role") == Some("environment") {
        return (hdr::environment(&opened.data, job.v, caps, planted), sha);
    }
    if op == "transcode" {
        return (map_job(&opened.data, &job, planted), sha);
    }
    if op == "decode" && job.v.get("held") == Some(&Value::Bool(true)) {
        return (sound::job(&opened.data, caps), sha);
    }
    if op == "table" {
        let key = job.s("key").unwrap_or_default();
        let probed = table::probe(&opened.data, key);
        return (
            probed.map(|p| json!({"probe": p})).unwrap_or_else(|r| r),
            sha,
        );
    }
    // #1967: a terminal recording, converted here by the cells module's pinned emulator into a
    // keyframe every second and row patches in flicks. A probe answers the asset; a decode the
    // conversion too.
    if let Some(rec) = deep_canvas_cells::recording::Recording::parse(&opened.data) {
        let rec = match planted.is("cells_patch_times_whole_seconds") {
            true => rec.whole_seconds(),
            false => rec,
        };
        let c = deep_canvas_cells::recording::convert(&rec);
        let asset = json!({"sha256": opened.sha, "kind": "terminal",
            "probe": c.probe(), "decoder": c.decoder()});
        let reply = match op {
            "probe" | "decode" => json!({"asset": asset}),
            _ => json!({"error": format!("no job {op} for a terminal recording")}),
        };
        *converted = (op == "decode").then_some(c);
        return (reply, sha);
    }
    if deep_hdr::sniff(&opened.data).is_some() && matches!(op, "probe" | "decode") {
        return (
            hdr::job(op, &opened.data, &opened.sha, job.v, caps, planted),
            sha,
        );
    }
    let mut f = match format(&opened.data) {
        Ok(f) => f,
        Err(r) => return (r, sha),
    };
    if let (true, Format::Movie(m)) = (planted.is("webm_times_from_frame_rate"), &mut f) {
        if m.tracks.iter().any(|t| &t.entry.fourcc == b"vp09") {
            mkv::times_from_frame_rate(m);
        }
    }
    if let Some(url) = points_at(&f) {
        if planted.is("follows_urls") {
            follow(&url);
        }
        return (refused("external_reference", json!({"url": url})), sha);
    }
    if !planted.is("skips_caps") {
        if let Some(r) = over_caps(&f, caps) {
            return (r, sha);
        }
    }
    // #503: a movie whose only sound is in a codec the list doesn't hold is refused, naming it.
    if let Format::Movie(m) = &f {
        let sound = m.tracks.iter().find(|t| t.kind == mp4::Kind::Audio);
        if let (false, Some(t)) = (m.tracks.iter().any(|t| t.kind == mp4::Kind::Video), sound) {
            if let (Err(name), _) = audio::mp4_codec(&t.entry.fourcc, t.entry.config.as_ref()) {
                return (audio::unsupported(&name), sha);
            }
        }
    }
    let probed = probe(&f, &opened.data, &opened.sha, planted);
    if let (true, Format::Movie(m)) = (matches!(op, "decode" | "proxy"), &f) {
        let vp9 = m.tracks.iter().any(|t| &t.entry.fourcc == b"vp09");
        if vp9 && (planted.is("platform_lacks_vp9") || !decodes("vp9")) {
            return (audio::unsupported("vp9"), sha);
        }
    }
    // #1488: a decode or conversion that fails on the file's own bytes is refused, naming why.
    let error = |e: String| json!({"error": e});
    let reply = match op {
        "probe" => Ok(probed),
        "convert" | "decode" if job.s("out").is_none() => Err(error(format!("a {op} names out"))),
        "convert" => still::convert(&f, &opened, &job, planted, probed).map_err(|e| bad(e, caps)),
        "decode" => decode(&f, &opened.data, &job, planted, (&probed, caps))
            .map(|d| json!({"decoded": d}))
            .map_err(|e| bad(e, caps)),
        "proxy" => proxy(&f, &opened.data, &job, planted).map_err(error),
        _ => Err(error(format!("no job {op}"))),
    };
    (reply.unwrap_or_else(|e| e), sha)
}

/// A decode that found a picture past the pixel cap the header didn't show.
const OVER_PIXELS: &str = "a decoded picture is over the pixel cap";

/// #1488: a decode that failed on the file's own bytes: refused at the pixel cap when it decoded
/// past it, else refused as undecodable, naming why.
fn bad(why: String, caps: &Caps) -> Value {
    match why == OVER_PIXELS {
        true => refused(
            "over_cap",
            json!({"cap": "max_pixels", "limit": caps.max_pixels}),
        ),
        false => refused("undecodable", json!({"why": why})),
    }
}

/// A `transcode` job: `role` (base_color, color, emission, normal, occlusion or data) and `bc` (the
/// adapter samples BC) choose the format, `alpha_cutoff` is the mask's that samples a base color
/// (#3257); the texels go to `out` (a file path).
fn map_job(data: &[u8], job: &Job, planted: &Planted) -> Value {
    let Some(role) = job.s("role").and_then(maps::Role::read) else {
        return json!({"error": "a transcode names its role"});
    };
    let Some(out) = job.s("out") else {
        return json!({"error": "a transcode names its out file"});
    };
    let bc = job.v.get("bc").and_then(Value::as_bool).unwrap_or(true);
    let source = if maps::is_ktx2(data) {
        "ktx2"
    } else if data.starts_with(&[0xFF, 0xD8, 0xFF]) {
        "jpeg"
    } else {
        "png"
    };
    let blocks = if bc {
        maps::Blocks::Bc
    } else {
        maps::Blocks::None
    };
    let cutoff = job.v.get("alpha_cutoff").and_then(Value::as_f64);
    let gamma = planted.is("applies_image_gamma");
    match maps::ready(data, role, cutoff.map(|c| c as f32), blocks, gamma) {
        Ok(r) => match std::fs::write(out, &r.data) {
            Ok(()) => {
                let mut v = r.json();
                v["source"] = json!(source);
                v["transcoder"] = json!(maps::TRANSCODER);
                let (sha, role) = (sha256(data), job.s("role"));
                let cut = cutoff.map_or("none".into(), |c| c.to_string());
                v["key"] = json!(format!(
                    "{sha}:{}:{cut}:{bc}:{}",
                    role.unwrap_or_default(),
                    maps::TRANSCODER
                ));
                v
            }
            Err(e) => json!({"error": e.to_string()}),
        },
        Err(e) => refused("unreadable_image", json!({"why": e})),
    }
}

/// The roles a helper process runs as.
pub const DECODE_WORKER: &str = "decode_worker";
pub const ENCODE_TOOL: &str = "encode_tool";
pub const REPLY_CUT: &str = "reply_cut";
pub const NEVER_REPLIES: &str = "never_replies";

/// A helper process's whole life: `args` are what follows its role on its command line
/// (`--caps <json>`, `--planted <name>`). A decode worker enters its sandbox first, unless it is
/// the planted one that follows URLs; it answers jobs one JSON line at a time and refuses an
/// encode. The encode tool runs only encodes.
pub fn serve(role: &str, args: &[String]) -> i32 {
    served(role, args, None)
}

fn served(role: &str, args: &[String], meshes: Option<MeshProbe>) -> i32 {
    let mut caps = Caps::default();
    let mut planted = Planted::default();
    for pair in args.chunks(2) {
        match (pair[0].as_str(), pair.get(1)) {
            ("--caps", Some(v)) => {
                caps = Caps::from_json(&serde_json::from_str(v).unwrap_or_default())
            }
            ("--planted", Some(v)) => planted = Planted::one(v),
            _ => {}
        }
    }
    if role == DECODE_WORKER && !planted.is("follows_urls") {
        #[cfg(target_os = "macos")]
        if let Err(e) = apple::sandbox() {
            eprintln!("decode worker: {e}");
            return 1;
        }
    }
    // #157: messages framed by `pipe`; a piped export and the decode worker's `stream` answer
    // more than once.
    let mut pipe = pipe::Pipe {
        r: std::io::stdin().lock(),
        w: std::io::BufWriter::with_capacity(1 << 20, std::io::stdout().lock()),
    };
    let mut bytes = Vec::new();
    while let Some(head) = pipe.next(&mut bytes) {
        if planted.is(REPLY_CUT) {
            let _ = write!(pipe.w, "{{\"reply\":{{\"cu");
            let _ = pipe.w.flush();
            return 0;
        }
        if planted.is(NEVER_REPLIES) {
            loop {
                std::thread::park();
            }
        }
        let Value::Object(job) = head else {
            let _ = writeln!(pipe.w, "{}", json!({"error": "unreadable job"}));
            let _ = pipe.w.flush();
            continue;
        };
        let op = job.get("op").and_then(Value::as_str).unwrap_or_default();
        // #501: an export's jobs are the encode tool's too.
        let encodes = op == "encode" || op.starts_with("export.");
        let allowed = match role {
            ENCODE_TOOL => encodes,
            _ => !encodes || planted.is("encodes_in_decode_worker"),
        };
        let piped = job.get("frames").is_some_and(Value::is_u64);
        if allowed && piped && matches!(op, "export.part" | "export.png") {
            export::stream(op, &Job { v: &job }, &planted, &mut pipe);
            continue;
        }
        if allowed && op == "stream" {
            stream::run(&Job { v: &job }, &caps, &planted, &mut pipe);
            continue;
        }
        if let (true, "mesh.probe", Some(probe)) = (allowed, op, meshes) {
            let check = meshes::image_check(caps);
            let reply =
                std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| probe(&job, &check)))
                    .unwrap_or_else(|_| {
                        refused(
                            "undecodable",
                            json!({"why": "the mesh probe failed on the file"}),
                        )
                    });
            pipe.reply_decoded(&reply, None, None);
            continue;
        }
        let mut converted = None;
        let (reply, sha) = if allowed {
            // #503: a decoder that panics on a file answers an error for that job alone.
            std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                run_holding(&job, &caps, &planted, &mut converted)
            }))
            .unwrap_or_else(|_| {
                let why = json!({"why": "the decoder failed on the file"});
                (refused("undecodable", why), None)
            })
        } else {
            (json!({"error": format!("a {role} never runs {op}")}), None)
        };
        pipe.reply_decoded(&reply, converted, sha.as_deref());
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    /// What `f` returns, or `None` when it has not returned after ten seconds.
    pub(crate) fn finished<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> Option<T> {
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || tx.send(f()));
        rx.recv_timeout(std::time::Duration::from_secs(10)).ok()
    }

    /// A track whose one sample ends past the last byte a file can have.
    fn track_past_the_end() -> mp4::Track {
        mp4::Track {
            kind: mp4::Kind::Audio,
            rotation: 0,
            timescale: 1,
            duration: 0,
            edits: Vec::new(),
            entry: mp4::Entry {
                config: Some((*b"none", Vec::new())),
                ..Default::default()
            },
            samples: vec![mp4::Sample {
                offset: u64::MAX - 1,
                size: 4,
                dts: 0,
                cts: 0,
                key: true,
            }],
        }
    }

    /// #157: QuickTime's uncompressed sound sizes each sample as one byte, its chunk holding the
    /// frames back to back; `sowt` is little-endian and `twos` big-endian.
    #[test]
    fn integer_pcm_reads_whole_frames_from_a_chunk_of_one_byte_samples() {
        let values: [i16; 6] = [1, -1, 16_384, -16_384, 32_767, -32_768];
        let want: Vec<f32> = values.iter().map(|&v| f32::from(v) / 32_768.0).collect();
        for (fourcc, big) in [(*b"sowt", false), (*b"twos", true)] {
            let data: Vec<u8> = values
                .iter()
                .flat_map(|v| {
                    if big {
                        v.to_be_bytes()
                    } else {
                        v.to_le_bytes()
                    }
                })
                .collect();
            let track = mp4::Track {
                kind: mp4::Kind::Audio,
                rotation: 0,
                timescale: 48_000,
                duration: 3,
                edits: Vec::new(),
                entry: mp4::Entry {
                    fourcc,
                    channels: 2,
                    bits: 16,
                    sample_rate: 48_000,
                    ..Default::default()
                },
                samples: (0..3)
                    .map(|k| mp4::Sample {
                        offset: k,
                        size: 1,
                        dts: k as i64,
                        cts: k as i64,
                        key: true,
                    })
                    .collect(),
            };
            let (got, _, rate, channels) =
                audio::mp4_track(&track, 48_000, &data, &Planted::default()).unwrap();
            assert_eq!(
                (got, rate, channels),
                (want.clone(), 48_000, 2),
                "{}",
                String::from_utf8_lossy(&fourcc)
            );
        }
    }

    #[test]
    fn an_audio_track_whose_edits_span_past_i64_is_trimmed_with_no_overflow() {
        let data: Vec<u8> = [1i16, -1, 2, -2]
            .iter()
            .flat_map(|v| v.to_le_bytes())
            .collect();
        let edit = |media_time| mp4::Edit {
            duration: i64::MAX as u64,
            media_time,
            rate: 1 << 16,
        };
        for edits in [vec![edit(0), edit(0)], vec![edit(-1), edit(0)]] {
            let track = mp4::Track {
                kind: mp4::Kind::Audio,
                rotation: 0,
                timescale: 48_000,
                duration: 2,
                edits,
                entry: mp4::Entry {
                    fourcc: *b"sowt",
                    channels: 2,
                    bits: 16,
                    sample_rate: 48_000,
                    ..Default::default()
                },
                samples: (0..2)
                    .map(|k| mp4::Sample {
                        offset: k,
                        size: 1,
                        dts: k as i64,
                        cts: k as i64,
                        key: true,
                    })
                    .collect(),
            };
            let (got, _, _, _) =
                audio::mp4_track(&track, 1_000, &data, &Planted::default()).unwrap();
            assert_eq!(got.len(), 4);
        }
    }

    #[test]
    fn a_stream_of_a_movie_whose_file_cannot_back_a_count_is_refused_naming_the_box() {
        let be =
            |words: &[u32]| -> Vec<u8> { words.iter().flat_map(|w| w.to_be_bytes()).collect() };
        let stbl = [
            full_box(b"stsz", 0, &be(&[1, 1000])),
            full_box(b"stco", 0, &be(&[1, 0])),
            full_box(b"stsc", 0, &be(&[1, 1, 4, 1])),
            full_box(b"stts", 0, &be(&[1, 4, 1])),
        ];
        let mdhd = full_box(b"mdhd", 0, &[0; 16]);
        let hdlr = full_box(b"hdlr", 0, b"\0\0\0\0vide");
        let minf = mp4_box(b"minf", &mp4_box(b"stbl", &stbl.concat()));
        let trak = mp4_box(b"trak", &mp4_box(b"mdia", &[mdhd, hdlr, minf].concat()));
        let movie = mp4_box(b"moov", &trak);
        let path =
            std::env::temp_dir().join(format!("deep-codecs-count-{}.mp4", std::process::id()));
        std::fs::write(&path, &movie).unwrap();
        let job = json!({"op": "stream", "path": path.to_str().unwrap(), "planes": "luma"});
        let replies = pipe::tests::streamed(&job, "");
        std::fs::remove_file(&path).unwrap();
        let refusal =
            json!({"code": "count_unbacked", "box": "stsz", "count": 1000, "limit": movie.len()});
        assert_eq!(replies[0].0, json!({"refused": refusal}));
    }

    #[test]
    fn an_audio_sample_past_the_end_of_the_file_reads_as_empty() {
        let got = audio::mp4_track(&track_past_the_end(), 1, &[], &Planted::default());
        assert!(got.is_err_and(|e| e.starts_with("no decoder for")));
    }

    #[cfg(not(target_os = "macos"))]
    #[test]
    fn an_encode_job_writes_av1_that_decodes_back_at_its_exact_times() {
        let dir = std::env::temp_dir().join(format!("deep-codecs-av1-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (w, h) = (64, 48);
        let pts = [0i64, 1001, 2002, 4004, 5005];
        let frames: Vec<String> = (av1::tests::moving(w, h, pts.len()).iter().enumerate())
            .map(|(k, f)| {
                let p = dir.join(format!("{k}.yuv"));
                std::fs::write(&p, f).unwrap();
                p.to_string_lossy().into_owned()
            })
            .collect();
        let movie = dir.join("out.mp4");
        let job = |v: Value| {
            run(
                v.as_object().unwrap(),
                &Caps::default(),
                &Planted::default(),
            )
            .0
        };
        let coded = job(
            json!({"op": "encode", "frames": frames, "pts": pts, "timescale": 30000,
            "size": [w, h], "out": movie.to_str().unwrap()}),
        );
        assert_eq!(coded["encoder"]["name"], "rav1e AV1", "{coded}");
        let decoded = job(json!({"op": "decode", "path": movie.to_str().unwrap(),
            "out": dir.join("frames").to_str().unwrap()}));
        let video = &decoded["decoded"]["streams"][0];
        let times: Vec<Value> = pts.iter().map(|p| json!([p, 30000])).collect();
        let got = video["frames"]
            .as_array()
            .map(|f| f.iter().map(|f| f["pts"].clone()).collect());
        assert_eq!(got, Some(times), "{decoded}");
        assert_eq!(video["size"], json!([w, h]));
        let first = std::fs::read(
            dir.join("frames")
                .join(video["frames"][0]["file"].as_str().unwrap()),
        )
        .unwrap();
        assert_eq!(first.len(), w * h * 3 / 2);
        assert_eq!(platform_decoder()["name"], "rav1d");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn a_video_sample_past_the_end_of_the_file_reads_as_empty() {
        let got = video_frames(&track_past_the_end(), &[], &[0], false, false, &mut |_| {
            Ok(())
        });
        assert!(got.is_err_and(|e| e.starts_with("no decoder for")));
    }

    /// #157: read from its boxes alone, a delivery's `moov` ends before its `mdat` begins; the
    /// legacy encode op's file puts it after.
    #[cfg(target_os = "macos")]
    #[test]
    fn a_delivery_has_its_moov_before_its_mdat() {
        let moov_first = |bytes: Vec<u8>| {
            let head = mp4::Head::read(&mut std::io::Cursor::new(bytes)).unwrap();
            let at = |k: &[u8; 4]| *head.boxes.iter().find(|b| &b.0 == k).unwrap();
            assert!(head.movie.is_some_and(|m| m.tracks[0].samples.len() == 3));
            let (moov, mdat) = (at(b"moov"), at(b"mdat"));
            moov.1 + moov.2 <= mdat.1
        };
        let sample = [0u8, 0, 0, 1, 0x65];
        let video = mov::Video {
            fourcc: *b"avc1",
            config: Some(&[1, 2, 3]),
            size: [64, 64],
            timescale: 24000,
            ticks: 1000,
            samples: vec![&sample[..]; 3],
            keys: None,
            held: None,
        };
        assert!(moov_first(mov::write(mov::Brand::Mp4, &video, None, None)));
        let coded: Vec<Coded> = (0..3)
            .map(|_| Coded {
                bytes: sample.to_vec(),
                key: true,
            })
            .collect();
        let legacy = mux(
            &coded,
            (b"avc1", b"avcC", &[1, 2, 3]),
            64,
            64,
            &[0, 1000, 2000],
            24000,
        );
        assert!(!moov_first(legacy));
    }
}
