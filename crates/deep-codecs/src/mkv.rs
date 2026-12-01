//! #503: Matroska and WebM as the decode worker reads them: the first audio track, its blocks'
//! frames in order, and the trims FFmpeg makes (matroskadec.c): Opus skips its OpusHead's
//! pre-skip, and a block's DiscardPadding drops that many nanoseconds from its end.

use serde_json::{json, Value};

use crate::audio::{unsupported, Codec, End, Pcm, Track};
use crate::{mp4, refused, vp9};

const SEGMENT: u32 = 0x1853_8067;
const INFO: u32 = 0x1549_a966;
const TRACKS: u32 = 0x1654_ae6b;
const TRACK_ENTRY: u32 = 0xae;
const AUDIO: u32 = 0xe1;
const VIDEO: u32 = 0xe0;
const CLUSTER: u32 = 0x1f43_b675;
const BLOCK_GROUP: u32 = 0xa0;
const SIMPLE_BLOCK: u32 = 0xa3;
const LEVEL_ONE: [u32; 10] = [
    0x1a45_dfa3,
    SEGMENT,
    0x114d_9b74,
    CLUSTER,
    INFO,
    TRACKS,
    0x1c53_bb6b,
    0x1254_c367,
    0x1941_a469,
    0x1043_a770,
];
const BLOCK: u32 = 0xa1;

/// An element's ID (its marker kept) and size at `at`, and where its body starts. An unknown
/// size reads as running to the end.
fn element(b: &[u8], at: usize) -> Option<(u32, u64, usize)> {
    let vint = |at: usize, keep: bool| -> Option<(u64, usize)> {
        let first = *b.get(at)?;
        let len = first.leading_zeros() as usize + 1;
        if len > 8 {
            return None;
        }
        let mut v = u64::from(first) & if keep { 0xff } else { 0xff >> len };
        for i in 1..len {
            v = v << 8 | u64::from(*b.get(at + i)?);
        }
        let unknown = !keep && v == (1u64 << (7 * len)) - 1;
        Some((if unknown { u64::MAX } else { v }, len))
    };
    let (id, n) = vint(at, true)?;
    let (size, m) = vint(at + n, false)?;
    Some((id as u32, size, at + n + m))
}

fn uint(b: &[u8]) -> u64 {
    b.iter().take(8).fold(0, |v, x| v << 8 | u64::from(*x))
}

fn float(b: &[u8]) -> f64 {
    match b.len() {
        4 => f64::from(f32::from_bits(uint(b) as u32)),
        8 => f64::from_bits(uint(b)),
        _ => 0.0,
    }
}

#[derive(Default)]
struct Entry {
    number: u64,
    kind: u64,
    codec: String,
    private: Vec<u8>,
    rate: f64,
    channels: u64,
    bits: u64,
    size: (u64, u64),
}

struct Ref {
    track: u64,
    at: usize,
    len: usize,
    time: i64,
    key: bool,
    laced: bool,
}

#[derive(Default)]
struct State {
    tracks: Vec<Entry>,
    duration: f64,
    scale: u64,
    /// Each block's track, frames and DiscardPadding in nanoseconds.
    blocks: Vec<(u64, Vec<Vec<u8>>, i64)>,
    discard: Option<i64>,
    copies: bool,
    refs: Vec<Ref>,
    cluster: i64,
    referenced: bool,
    past_end: Option<(u32, u64)>,
}

/// A signed integer element's value.
fn sint(b: &[u8]) -> i64 {
    let shift = 64 - 8 * b.len().clamp(1, 8) as u32;
    ((uint(b) << shift) as i64) >> shift
}

fn walk(b: &[u8], base: usize, s: &mut State, depth: u32, open: bool) -> usize {
    let mut at = 0;
    while let Some((id, size, body)) = element(b, at) {
        if open && LEVEL_ONE.contains(&id) {
            return at;
        }
        let left = b.len().saturating_sub(body) as u64;
        if size != u64::MAX && size > left {
            s.past_end.get_or_insert((id, size));
        }
        let mut end = body
            .saturating_add(usize::try_from(size).unwrap_or(usize::MAX))
            .min(b.len());
        let v = b.get(body..end).unwrap_or_default();
        let master = depth < 6;
        match id {
            CLUSTER if master && size == u64::MAX => {
                end = body + walk(v, base + body, s, depth + 1, true);
            }
            SEGMENT | INFO | TRACKS | CLUSTER | AUDIO | VIDEO if master => {
                walk(v, base + body, s, depth + 1, false);
            }
            TRACK_ENTRY if master => {
                s.tracks.push(Entry::default());
                walk(v, base + body, s, depth + 1, false);
            }
            BLOCK_GROUP if master => {
                let (from, refs) = (s.blocks.len(), s.refs.len());
                s.referenced = false;
                walk(v, base + body, s, depth + 1, false);
                if let (Some(pad), Some(block)) = (s.discard.take(), s.blocks.get_mut(from)) {
                    block.2 = pad;
                }
                if let Some(r) = s.refs.get_mut(refs) {
                    r.key = !s.referenced;
                }
            }
            SIMPLE_BLOCK | BLOCK => {
                if s.copies {
                    s.blocks.extend(block(v));
                } else {
                    s.refs
                        .extend(place(v, base + body, s.cluster, id == SIMPLE_BLOCK));
                }
            }
            0xe7 => s.cluster = uint(v) as i64,
            0xfb => s.referenced = true,
            0x75a2 => s.discard = Some(sint(v)),
            0x2a_d7b1 => s.scale = uint(v),
            0x4489 => s.duration = float(v),
            _ => {
                if let Some(e) = s.tracks.last_mut() {
                    match id {
                        0xd7 => e.number = uint(v),
                        0x83 => e.kind = uint(v),
                        0x86 => e.codec = String::from_utf8_lossy(v).into(),
                        0x63a2 => e.private = v.to_vec(),
                        0xb5 => e.rate = float(v),
                        0x9f => e.channels = uint(v),
                        0x6264 => e.bits = uint(v),
                        0xb0 => e.size.0 = uint(v),
                        0xba => e.size.1 = uint(v),
                        _ => {}
                    }
                }
            }
        }
        if end <= at {
            break;
        }
        at = end;
    }
    at.min(b.len())
}

fn place(b: &[u8], at: usize, cluster: i64, simple: bool) -> Option<Ref> {
    let len = b.first()?.leading_zeros() as usize + 1;
    let track = uint(b.get(..len)?) & ((1u64 << (7 * len)) - 1);
    let offset = i16::from_be_bytes([*b.get(len)?, *b.get(len + 1)?]);
    let flags = *b.get(len + 2)?;
    Some(Ref {
        track,
        at: at + len + 3,
        len: b.len().checked_sub(len + 3)?,
        time: cluster.saturating_add(i64::from(offset)),
        key: simple && flags & 0x80 != 0,
        laced: flags & 6 != 0,
    })
}

/// A block's track number and its frames, unlaced.
fn block(b: &[u8]) -> Option<(u64, Vec<Vec<u8>>, i64)> {
    let len = b.first()?.leading_zeros() as usize + 1;
    let track = uint(b.get(..len)?) & ((1u64 << (7 * len)) - 1);
    let flags = *b.get(len + 2)?;
    let mut at = len + 3;
    let data = |at: usize| b.get(at..).unwrap_or_default();
    if flags & 6 == 0 {
        return Some((track, vec![data(at).to_vec()], 0));
    }
    let count = usize::from(*b.get(at)?) + 1;
    at += 1;
    let mut sizes = Vec::with_capacity(count);
    match flags & 6 {
        2 => {
            for _ in 1..count {
                let mut n = 0usize;
                while let Some(x) = b.get(at) {
                    at += 1;
                    n += usize::from(*x);
                    if *x < 255 {
                        break;
                    }
                }
                sizes.push(n);
            }
        }
        6 => {
            let mut last = 0i64;
            for k in 1..count {
                let l = b.get(at)?.leading_zeros() as usize + 1;
                let raw = uint(b.get(at..at + l)?) & ((1u64 << (7 * l)) - 1);
                at += l;
                last = if k == 1 {
                    raw as i64
                } else {
                    last + raw as i64 - ((1i64 << (7 * l - 1)) - 1)
                };
                sizes.push(usize::try_from(last).ok()?);
            }
        }
        _ => sizes = vec![data(at).len() / count; count - 1],
    }
    let used: usize = sizes.iter().sum();
    sizes.push(data(at).len().checked_sub(used)?);
    let mut frames = Vec::with_capacity(count);
    for n in sizes {
        frames.push(b.get(at..at + n)?.to_vec());
        at += n;
    }
    Some((track, frames, 0))
}

/// The first audio track of a Matroska or WebM file.
pub fn read(data: &[u8]) -> Option<Track> {
    let mut s = State {
        scale: 1_000_000,
        copies: true,
        ..State::default()
    };
    walk(data, 0, &mut s, 0, false);
    let e = s.tracks.iter().find(|e| e.kind == 2)?;
    let rate = e.rate as u32;
    let codec = match e.codec.as_str() {
        "A_OPUS" => Codec::Opus,
        "A_VORBIS" => Codec::Vorbis,
        "A_FLAC" => Codec::Flac,
        "A_ALAC" => Codec::Alac,
        "A_MPEG/L3" => Codec::Mp3,
        c if c.starts_with("A_AAC") => Codec::Aac,
        "A_PCM/INT/LIT" => Codec::Pcm(Pcm {
            unsigned: e.bits == 8,
            ..Pcm::int(e.bits as u16, false)
        }),
        "A_PCM/INT/BIG" => Codec::Pcm(Pcm::int(e.bits as u16, true)),
        "A_PCM/FLOAT/IEEE" => Codec::Pcm(Pcm {
            float: true,
            ..Pcm::int(e.bits as u16, false)
        }),
        other => {
            let name = match other {
                "A_MPEG/L2" => "mp2",
                "A_MPEG/L1" => "mp1",
                "A_AC3" => "ac3",
                "A_EAC3" => "eac3",
                "A_DTS" => "dts",
                "A_TRUEHD" => "truehd",
                "A_TTA1" => "tta",
                "A_WAVPACK4" => "wavpack",
                c => {
                    return Some(Track::unsupported(
                        &c.trim_start_matches("A_").to_lowercase(),
                    ))
                }
            };
            return Some(Track::unsupported(name));
        }
    };
    let config = match codec {
        // FLAC's private data is its stream marker and metadata blocks: STREAMINFO's body.
        Codec::Flac => e.private.get(8..42)?.to_vec(),
        _ => e.private.clone(),
    };
    let (rate, channels) = match codec {
        Codec::Opus => (48_000, u32::from(*config.get(9)?)),
        _ => (rate, e.channels.max(1) as u32),
    };
    let mut t = Track::new(codec, rate, channels, config);
    let mut padding = 0i64;
    for (_, frames, pad) in s.blocks.into_iter().filter(|b| b.0 == e.number) {
        t.packets.extend(frames);
        padding = pad;
    }
    if codec == Codec::Opus {
        t.skip = t
            .config
            .get(10..12)
            .map_or(0, |p| u64::from(u16::from_le_bytes([p[0], p[1]])));
    }
    // The last block's DiscardPadding, in samples at the codec's rate, rounded as FFmpeg rounds.
    if padding > 0 {
        t.end = End::Drop(
            ((i128::from(padding) * i128::from(rate) + 500_000_000) / 1_000_000_000) as u64,
        );
    }
    if s.duration > 0.0 {
        let seconds = s.duration * s.scale as f64 / 1e9;
        t.frames = Some((seconds * f64::from(rate)).round() as u64);
    }
    Some(t)
}

fn name(id: u32) -> String {
    match id {
        0x1a45_dfa3 => "EBML".into(),
        SEGMENT => "Segment".into(),
        INFO => "Info".into(),
        TRACKS => "Tracks".into(),
        TRACK_ENTRY => "TrackEntry".into(),
        VIDEO => "Video".into(),
        AUDIO => "Audio".into(),
        CLUSTER => "Cluster".into(),
        BLOCK_GROUP => "BlockGroup".into(),
        SIMPLE_BLOCK => "SimpleBlock".into(),
        BLOCK => "Block".into(),
        0x63a2 => "CodecPrivate".into(),
        other => format!("0x{other:x}"),
    }
}

fn video_codec(id: &str) -> String {
    match id {
        "V_MPEG4/ISO/AVC" => "h264".into(),
        "V_MPEGH/ISO/HEVC" => "hevc".into(),
        other => other.trim_start_matches("V_").to_lowercase(),
    }
}

pub fn movie(data: &[u8]) -> Option<Result<mp4::Movie, Value>> {
    let mut s = State {
        scale: 1_000_000,
        ..State::default()
    };
    walk(data, 0, &mut s, 0, false);
    let sound_only =
        |s: &State| !s.tracks.iter().any(|e| e.kind == 1) && s.tracks.iter().any(|e| e.kind == 2);
    if let Some((id, size)) = s.past_end.filter(|_| !sound_only(&s)) {
        return Some(Err(refused(
            "size_past_end",
            json!({"element": name(id), "size": size}),
        )));
    }
    let e = s.tracks.iter().find(|e| e.kind == 1)?;
    if e.codec != "V_VP9" {
        return Some(Err(unsupported(&video_codec(&e.codec))));
    }
    Some(vp9_movie(e, &s, data))
}

fn vp9_movie(e: &Entry, s: &State, data: &[u8]) -> Result<mp4::Movie, Value> {
    let unreadable = |why: &str| refused("unreadable", json!({"why": why}));
    let side = |v: u64| u16::try_from(v).ok().filter(|v| *v > 0);
    let (Some(width), Some(height)) = (side(e.size.0), side(e.size.1)) else {
        return Err(unreadable(
            "a video track whose PixelWidth or PixelHeight is 0 or over 65,535",
        ));
    };
    let [per, timescale] = crate::reduce(s.scale.clamp(1, 1_000_000_000) as i64, 1_000_000_000);
    let refs: Vec<&Ref> = s.refs.iter().filter(|r| r.track == e.number).collect();
    if refs.iter().any(|r| r.laced) {
        return Err(unreadable("a video track with laced blocks"));
    }
    let samples: Vec<mp4::Sample> = refs
        .iter()
        .map(|r| mp4::Sample {
            offset: r.at as u64,
            size: u32::try_from(r.len).unwrap_or(u32::MAX),
            dts: r.time.saturating_mul(per),
            cts: r.time.saturating_mul(per),
            key: r.key,
        })
        .collect();
    let header = (refs.iter().find(|r| r.key))
        .and_then(|r| data.get(r.at..r.at + r.len))
        .and_then(vp9::key_header);
    let pixels = u64::from(width) * u64::from(height);
    let colr = header.map(|h| {
        let (primaries, transfer, matrix) = h.code_points();
        mp4::Colr {
            kind: *b"nclx",
            primaries,
            transfer,
            matrix,
            full_range: Some(h.full_range),
        }
    });
    let last = samples.iter().map(|x| x.cts).max().unwrap_or(0);
    let duration = match s.duration {
        d if d > 0.0 && d < 1e18 => (d.round() as i64).saturating_mul(per),
        _ => last,
    };
    Ok(mp4::Movie {
        timescale: timescale as u32,
        tracks: vec![mp4::Track {
            kind: mp4::Kind::Video,
            rotation: 0,
            timescale: timescale as u32,
            duration: duration.max(0) as u64,
            edits: Vec::new(),
            entry: mp4::Entry {
                fourcc: *b"vp09",
                width,
                height,
                config: header.map(|h| (*b"vpcC", h.vpcc(pixels))),
                colr,
                ..mp4::Entry::default()
            },
            samples,
        }],
        urls: Vec::new(),
        unbacked: None,
    })
}

pub fn times_from_frame_rate(m: &mut mp4::Movie) {
    for t in &mut m.tracks {
        let n = t.samples.len() as i64;
        let (Some(first), Some(last)) = (t.samples.first(), t.samples.last()) else {
            continue;
        };
        let (first, span) = (first.cts, last.cts - first.cts);
        for (k, x) in t.samples.iter_mut().enumerate() {
            let at = first + span * k as i64 / (n - 1).max(1);
            (x.dts, x.cts) = (at, at);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn el(id: &[u8], body: &[u8]) -> Vec<u8> {
        let mut out = id.to_vec();
        out.push(0x01);
        out.extend((body.len() as u64).to_be_bytes()[1..].iter());
        out.extend(body);
        out
    }

    fn open(id: &[u8], body: &[u8]) -> Vec<u8> {
        let mut out = id.to_vec();
        out.push(0xff);
        out.extend(body);
        out
    }

    #[test]
    fn every_unknown_size_cluster_keeps_its_frames_and_times() {
        let video = el(&[0xe0], &[el(&[0xb0], &[64]), el(&[0xba], &[48])].concat());
        let entry = [
            el(&[0xd7], &[1]),
            el(&[0x83], &[1]),
            el(&[0x86], b"V_VP9"),
            video,
        ]
        .concat();
        let mut segment = el(&[0x16, 0x54, 0xae, 0x6b], &el(&[0xae], &entry));
        for k in 0..20u8 {
            let block = el(&[0xa3], &[0x81, 0, 0, 0x80, k]);
            segment.extend(open(
                &[0x1f, 0x43, 0xb6, 0x75],
                &[el(&[0xe7], &[k * 10]), block].concat(),
            ));
        }
        let file = [
            el(&[0x1a, 0x45, 0xdf, 0xa3], &[]),
            open(&[0x18, 0x53, 0x80, 0x67], &segment),
        ]
        .concat();
        let movie = movie(&file).unwrap().unwrap();
        let times: Vec<i64> = movie.tracks[0].samples.iter().map(|s| s.cts).collect();
        assert_eq!(times, (0..20).map(|k| k * 10).collect::<Vec<i64>>());
    }

    fn cut_file(kinds: &[u8]) -> Vec<u8> {
        let entries: Vec<u8> = kinds
            .iter()
            .enumerate()
            .flat_map(|(n, k)| {
                let codec: &[u8] = if *k == 1 { b"V_VP9" } else { b"A_OPUS" };
                el(
                    &[0xae],
                    &[
                        el(&[0xd7], &[n as u8 + 1]),
                        el(&[0x83], &[*k]),
                        el(&[0x86], codec),
                    ]
                    .concat(),
                )
            })
            .collect();
        let cluster = el(
            &[0x1f, 0x43, 0xb6, 0x75],
            &[el(&[0xe7], &[0]), el(&[0xa3], &[0x81, 0, 0, 0x80, 1, 2, 3])].concat(),
        );
        let segment = [el(&[0x16, 0x54, 0xae, 0x6b], &entries), cluster].concat();
        let mut file = [
            el(&[0x1a, 0x45, 0xdf, 0xa3], &[]),
            el(&[0x18, 0x53, 0x80, 0x67], &segment),
        ]
        .concat();
        file.truncate(file.len() - 2);
        file
    }

    #[test]
    fn a_cut_file_with_video_is_refused_and_a_cut_sound_only_file_is_left_to_the_sound_reader() {
        for kinds in [&[1u8][..], &[1, 2], &[2, 1]] {
            let refusal = movie(&cut_file(kinds)).and_then(Result::err);
            let code = refusal.map(|r| r["refused"]["code"].clone());
            assert_eq!(code, Some(json!("size_past_end")), "{kinds:?}");
            assert!(crate::format(&cut_file(kinds)).is_err(), "{kinds:?}");
        }
        assert!(movie(&cut_file(&[2])).is_none());
    }
}
