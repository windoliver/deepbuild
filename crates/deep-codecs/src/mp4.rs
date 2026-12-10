//! The ISO base media file format (MP4, QuickTime) as the decode worker reads it: each track's
//! sample table, its edit list, its sample entry with the codec's configuration and color box, and
//! the data references that would point outside the file. Presentation follows FFmpeg's reading of
//! an edit list, which FATE's reference outputs record: a sample is presented when its composition
//! time falls inside an edit, at that time less the edit's media time plus the edit's place on the
//! timeline, and kept in the stream's own ticks.

/// One box's type and body.
struct Atom<'a> {
    kind: [u8; 4],
    body: &'a [u8],
}

/// The boxes laid end to end in `data`; a box whose size runs past the end is cut at it.
fn atoms(data: &[u8]) -> Vec<Atom<'_>> {
    let mut out = Vec::new();
    let mut at = 0usize;
    while at + 8 <= data.len() {
        let size = be32(&data[at..]) as u64;
        let kind = [data[at + 4], data[at + 5], data[at + 6], data[at + 7]];
        let (head, size) = match size {
            1 if at + 16 <= data.len() => (16, be64(&data[at + 8..])),
            0 => (8, (data.len() - at) as u64),
            n => (8, n),
        };
        if size < head as u64 {
            break;
        }
        let end = (at as u64).saturating_add(size).min(data.len() as u64) as usize;
        out.push(Atom {
            kind,
            body: &data[at + head..end],
        });
        at = end;
    }
    out
}

fn child<'a>(data: &'a [u8], kind: &[u8; 4]) -> Option<&'a [u8]> {
    atoms(data)
        .into_iter()
        .find(|a| &a.kind == kind)
        .map(|a| a.body)
}

pub(crate) fn be16(b: &[u8]) -> u16 {
    u16::from_be_bytes([b[0], b[1]])
}

pub(crate) fn be32(b: &[u8]) -> u32 {
    u32::from_be_bytes([b[0], b[1], b[2], b[3]])
}

fn be64(b: &[u8]) -> u64 {
    u64::from_be_bytes([b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7]])
}

/// A reader that answers `None` past the end instead of panicking.
struct Bytes<'a>(&'a [u8], usize);

impl<'a> Bytes<'a> {
    fn take(&mut self, n: usize) -> Option<&'a [u8]> {
        let s = self.0.get(self.1..self.1 + n)?;
        self.1 += n;
        Some(s)
    }
    fn u8(&mut self) -> Option<u8> {
        Some(self.take(1)?[0])
    }
    fn u16(&mut self) -> Option<u16> {
        Some(be16(self.take(2)?))
    }
    fn u32(&mut self) -> Option<u32> {
        Some(be32(self.take(4)?))
    }
    fn u64(&mut self) -> Option<u64> {
        Some(be64(self.take(8)?))
    }
    fn left(&self) -> usize {
        self.0.len().saturating_sub(self.1)
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Kind {
    Video,
    Audio,
    /// #501: a `tmcd` track, whose one sample is the first frame's number.
    Timecode,
    Other,
}

/// One edit: `duration` in the movie's timescale, `media_time` in the track's (−1: empty).
#[derive(Clone, Copy, Debug)]
pub struct Edit {
    pub duration: u64,
    pub media_time: i64,
    pub rate: i32,
}

/// A `colr` box's code points: ISO/IEC 23091-2 values, and the range when it says.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Colr {
    /// #157: `nclx` or `nclc`.
    pub kind: [u8; 4],
    pub primaries: u16,
    pub transfer: u16,
    pub matrix: u16,
    pub full_range: Option<bool>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Light {
    pub mastering: Option<[u8; 24]>,
    pub content: Option<[u8; 4]>,
}

/// The first sample entry of a track.
#[derive(Clone, Debug, Default)]
pub struct Entry {
    pub fourcc: [u8; 4],
    pub width: u16,
    pub height: u16,
    pub channels: u16,
    /// #157: a sound entry's bits per sample, which integer PCM (`sowt`, `twos`) is read by.
    pub bits: u16,
    pub sample_rate: u32,
    /// The codec's configuration box (`avcC`, `hvcC` or `esds`) and its body.
    pub config: Option<([u8; 4], Vec<u8>)>,
    pub colr: Option<Colr>,
    pub light: Light,
    /// #501: a `tmcd` entry's drop-frame flag and its frames per second, rounded up.
    pub tmcd: Option<(bool, u8)>,
}

/// #501: a movie's timecode: the first frame's number at `rate` frames a second.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Timecode {
    pub start_frame: u32,
    pub drop_frame: bool,
    pub rate: u8,
}

#[derive(Clone, Copy, Debug)]
pub struct Sample {
    pub offset: u64,
    pub size: u32,
    pub dts: i64,
    pub cts: i64,
    pub key: bool,
}

pub struct Track {
    pub kind: Kind,
    /// #1488: the quarter turns clockwise its track header's matrix shows it at: 0, 90, 180 or 270.
    pub rotation: u16,
    pub timescale: u32,
    pub duration: u64,
    pub edits: Vec<Edit>,
    pub entry: Entry,
    /// In decode order.
    pub samples: Vec<Sample>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Unbacked {
    pub kind: [u8; 4],
    pub count: u64,
    pub limit: u64,
}

pub struct Movie {
    pub timescale: u32,
    pub tracks: Vec<Track>,
    /// Every data reference that names a place outside the file.
    pub urls: Vec<String>,
    pub unbacked: Option<Unbacked>,
}

/// The movie in `data`, or `None` when it has no `moov`.
pub fn parse(data: &[u8]) -> Option<Movie> {
    parse_in(data, data.len() as u64)
}

fn parse_in(data: &[u8], file: u64) -> Option<Movie> {
    let moov = atoms(data).into_iter().find(|a| &a.kind == b"moov")?.body;
    let mut timescale = 0;
    if let Some(mvhd) = child(moov, b"mvhd") {
        let mut b = Bytes(mvhd, 0);
        let v = b.u8()?;
        b.take(3 + if v == 1 { 16 } else { 8 })?;
        timescale = b.u32()?;
    }
    let mut movie = Movie {
        timescale,
        tracks: Vec::new(),
        urls: Vec::new(),
        unbacked: None,
    };
    for trak in atoms(moov).into_iter().filter(|a| &a.kind == b"trak") {
        if let Some(t) = track(trak.body, file, &mut movie) {
            movie.tracks.push(t);
        }
    }
    Some(movie)
}

/// #157: a file's top-level boxes and its movie, read without its samples: each box's header in
/// turn, seeking over the rest, and only the first `moov` read whole.
pub struct Head {
    /// Each top-level box: its type, where it starts and its size, a box past the end cut at it.
    pub boxes: Vec<([u8; 4], u64, u64)>,
    pub movie: Option<Movie>,
}

impl Head {
    pub fn read(r: &mut (impl std::io::Read + std::io::Seek)) -> std::io::Result<Head> {
        use std::io::SeekFrom;
        let len = r.seek(SeekFrom::End(0))?;
        let mut head = Head {
            boxes: Vec::new(),
            movie: None,
        };
        let mut at = 0u64;
        while at + 8 <= len {
            let mut b = [0u8; 16];
            r.seek(SeekFrom::Start(at))?;
            r.read_exact(&mut b[..8])?;
            let kind = [b[4], b[5], b[6], b[7]];
            let (header, size) = match be32(&b) {
                1 if at + 16 <= len => {
                    r.read_exact(&mut b[8..])?;
                    (16, be64(&b[8..]))
                }
                0 => (8, len - at),
                n => (8, n as u64),
            };
            if size < header {
                break;
            }
            let size = size.min(len - at);
            head.boxes.push((kind, at, size));
            if &kind == b"moov" && head.movie.is_none() {
                let mut moov = vec![0u8; size as usize];
                r.seek(SeekFrom::Start(at))?;
                r.read_exact(&mut moov)?;
                head.movie = parse_in(&moov, len);
            }
            at += size;
        }
        Ok(head)
    }
}

fn track(trak: &[u8], file: u64, movie: &mut Movie) -> Option<Track> {
    let mdia = child(trak, b"mdia")?;
    let mut b = Bytes(child(mdia, b"mdhd")?, 0);
    let v = b.u8()?;
    b.take(3 + if v == 1 { 16 } else { 8 })?;
    let timescale = b.u32()?;
    let duration = if v == 1 { b.u64()? } else { b.u32()? as u64 };
    let hdlr = child(mdia, b"hdlr")?;
    let kind = match hdlr.get(8..12) {
        Some(b"vide") => Kind::Video,
        Some(b"soun") => Kind::Audio,
        Some(b"tmcd") => Kind::Timecode,
        _ => Kind::Other,
    };
    let edits = child(trak, b"edts")
        .and_then(|e| child(e, b"elst"))
        .map(elst)
        .unwrap_or_default();
    let minf = child(mdia, b"minf")?;
    if let Some(dref) = child(minf, b"dinf").and_then(|d| child(d, b"dref")) {
        movie.urls.extend(external(dref));
    }
    let stbl = child(minf, b"stbl")?;
    let mut entry = child(stbl, b"stsd")
        .and_then(|b| stsd(b, kind == Kind::Audio))
        .unwrap_or_default();
    // #501: a rate over 16 bits is left out of an MP4 sample entry; the track's timescale is it.
    if kind == Kind::Audio && entry.sample_rate == 0 {
        entry.sample_rate = timescale;
    }
    let samples = table(stbl, file, &mut movie.unbacked).unwrap_or_default();
    Some(Track {
        kind,
        rotation: child(trak, b"tkhd").and_then(rotation).unwrap_or(0),
        timescale,
        duration,
        edits,
        entry,
        samples,
    })
}

/// #1488: the turn a track header's matrix `[a b u; c d v; x y w]` shows its frames at, clockwise,
/// to the nearest quarter: `(0, 1, −1, 0)` in `a b c d` is a quarter turn, as a phone writes a
/// portrait clip. A matrix that isn't a turn (a mirror, a shear) shows as stored.
fn rotation(tkhd: &[u8]) -> Option<u16> {
    let mut b = Bytes(tkhd, 0);
    let v = b.u8()?;
    b.take(3 + if v == 1 { 32 } else { 20 } + 16)?;
    let (a, bb) = (b.u32()? as i32, b.u32()? as i32);
    b.take(4)?;
    let (c, d) = (b.u32()? as i32, b.u32()? as i32);
    Some(match (a.signum(), bb.signum(), c.signum(), d.signum()) {
        (0, 1, -1, 0) => 90,
        (-1, 0, 0, -1) => 180,
        (0, -1, 1, 0) => 270,
        _ => 0,
    })
}

/// An edit list's entries, as many as the box holds whatever its count says (as FFmpeg reads
/// `invalid_elst_entry_count.mov`).
fn elst(body: &[u8]) -> Vec<Edit> {
    let mut b = Bytes(body, 0);
    let Some((v, count)) = (|| Some((b.u8()?, (b.take(3)?, b.u32()?).1)))() else {
        return Vec::new();
    };
    let width = if v == 1 { 20 } else { 12 };
    let count = (count as usize).min(b.left() / width);
    (0..count)
        .filter_map(|_| {
            let (duration, media_time) = if v == 1 {
                (b.u64()?, b.u64()? as i64)
            } else {
                (b.u32()? as u64, b.u32()? as i32 as i64)
            };
            let rate = b.u32()? as i32;
            Some(Edit {
                duration,
                media_time,
                rate,
            })
        })
        .collect()
}

/// The `url ` entries of a `dref` that aren't self-contained, by the place each names.
fn external(dref: &[u8]) -> Vec<String> {
    let body = dref.get(8..).unwrap_or_default();
    atoms(body)
        .into_iter()
        .filter(|a| &a.kind == b"url " || &a.kind == b"urn ")
        .filter(|a| a.body.len() >= 4 && a.body[3] & 1 == 0)
        .map(|a| {
            let text = &a.body[4..];
            let end = text.iter().position(|c| *c == 0).unwrap_or(text.len());
            String::from_utf8_lossy(&text[..end]).into_owned()
        })
        .collect()
}

fn stsd(body: &[u8], audio: bool) -> Option<Entry> {
    let e = atoms(body.get(8..)?).into_iter().next()?;
    let mut entry = Entry {
        fourcc: e.kind,
        ..Entry::default()
    };
    let rest = match &e.kind {
        b"avc1" | b"avc3" | b"hvc1" | b"hev1" | b"av01" | b"vp09" | b"mp4v" | b"jpeg" | b"apcn"
        | b"ap4h" => {
            let mut b = Bytes(e.body, 24);
            entry.width = b.u16()?;
            entry.height = b.u16()?;
            e.body.get(78..)?
        }
        b"tmcd" => {
            let mut b = Bytes(e.body, 12);
            let drop = b.u32()? & 1 == 1;
            b.take(8)?;
            entry.tmcd = Some((drop, b.u8()?));
            return Some(entry);
        }
        // #503: every sound track's entry, whatever its codec, so the probe can name it.
        _ if audio => {
            let mut b = Bytes(e.body, 8);
            let version = b.u16()?;
            b.take(6)?;
            entry.channels = b.u16()?;
            entry.bits = b.u16()?;
            b.take(4)?;
            entry.sample_rate = b.u32()? >> 16;
            match version {
                1 => e.body.get(44..)?,
                2 => {
                    let mut v2 = Bytes(e.body, 32);
                    entry.sample_rate = f64::from_bits(v2.u64()?) as u32;
                    entry.channels = v2.u32()? as u16;
                    e.body.get(64..)?
                }
                _ => e.body.get(28..)?,
            }
        }
        _ => return Some(entry),
    };
    for a in atoms(rest) {
        match &a.kind {
            // #503: ALAC's cookie, Opus's dOps and FLAC's dfLa too.
            b"avcC" | b"hvcC" | b"av1C" | b"vpcC" | b"esds" | b"alac" | b"dOps" | b"dfLa" => {
                entry.config = Some((a.kind, a.body.to_vec()))
            }
            b"wave" => {
                if let Some(c) = [b"esds", b"alac"]
                    .into_iter()
                    .find_map(|k| child(a.body, k).map(|b| (*k, b)))
                {
                    entry.config = Some((c.0, c.1.to_vec()));
                }
            }
            b"colr" if a.body.len() >= 10 => {
                let kind = &a.body[..4];
                if kind == b"nclx" || kind == b"nclc" {
                    entry.colr = Some(Colr {
                        kind: [kind[0], kind[1], kind[2], kind[3]],
                        primaries: be16(&a.body[4..]),
                        transfer: be16(&a.body[6..]),
                        matrix: be16(&a.body[8..]),
                        full_range: (kind == b"nclx")
                            .then(|| a.body.get(10).map(|f| f & 0x80 != 0))
                            .flatten(),
                    });
                }
            }
            b"mdcv" => entry.light.mastering = a.body.get(..24).and_then(|b| b.try_into().ok()),
            b"clli" => entry.light.content = a.body.get(..4).and_then(|b| b.try_into().ok()),
            _ => {}
        }
    }
    Some(entry)
}

/// The sample table, in decode order: offsets, sizes, decode and composition times, sync samples.
fn table(stbl: &[u8], file: u64, unbacked: &mut Option<Unbacked>) -> Option<Vec<Sample>> {
    let full = |k: &[u8; 4]| child(stbl, k).map(|b| Bytes(b, 4));
    let mut backed = |kind: &[u8; 4], count: u64, each: u64, room: u64| {
        let limit = room / each;
        if count > limit {
            unbacked.get_or_insert(Unbacked {
                kind: *kind,
                count,
                limit,
            });
        }
        (count <= limit).then_some(count as usize)
    };
    let mut stsz = full(b"stsz")?;
    let fixed = stsz.u32()?;
    let count = stsz.u32()? as u64;
    let count = match fixed {
        0 => backed(b"stsz", count, 4, stsz.left() as u64)?,
        size => backed(b"stsz", count, size as u64, file)?,
    };
    let sizes: Vec<u32> = (0..count)
        .map(|_| if fixed == 0 { stsz.u32() } else { Some(fixed) })
        .collect::<Option<_>>()?;
    let mut offsets = Vec::new();
    if let Some(mut b) = full(b"stco") {
        let n = b.u32()? as u64;
        for _ in 0..backed(b"stco", n, 4, b.left() as u64)? {
            offsets.push(b.u32()? as u64);
        }
    } else if let Some(mut b) = full(b"co64") {
        let n = b.u32()? as u64;
        for _ in 0..backed(b"co64", n, 8, b.left() as u64)? {
            offsets.push(b.u64()?);
        }
    }
    let mut stsc = full(b"stsc")?;
    let n = stsc.u32()? as u64;
    let n = backed(b"stsc", n, 12, stsc.left() as u64)?;
    let runs: Vec<(u32, u32)> = (0..n)
        .map(|_| {
            let first = stsc.u32()?;
            let per = stsc.u32()?;
            stsc.u32()?;
            Some((first, per))
        })
        .collect::<Option<_>>()?;
    let mut samples = Vec::with_capacity(count);
    let mut s = 0usize;
    for (chunk, offset) in offsets.iter().enumerate() {
        let chunk = chunk as u32 + 1;
        let per = runs
            .iter()
            .rev()
            .find(|(first, _)| *first <= chunk)
            .map_or(0, |r| r.1);
        let mut at = *offset;
        for _ in 0..per {
            let Some(size) = sizes.get(s) else { break };
            samples.push(Sample {
                offset: at,
                size: *size,
                dts: 0,
                cts: 0,
                key: true,
            });
            at = at.saturating_add(*size as u64);
            s += 1;
        }
    }
    let mut stts = full(b"stts")?;
    let n = stts.u32()? as u64;
    let n = backed(b"stts", n, 8, stts.left() as u64)?;
    let (mut t, mut i, mut stated) = (0i64, 0usize, 0u64);
    for _ in 0..n {
        let run = stts.u32()?;
        let delta = stts.u32()? as i64;
        stated += run as u64;
        backed(b"stts", stated, 1, file);
        for _ in 0..run {
            let Some(s) = samples.get_mut(i) else { break };
            s.dts = t;
            t += delta;
            i += 1;
        }
    }
    let mut offsets_c = vec![0i64; samples.len()];
    if let Some(mut b) = child(stbl, b"ctts").map(|b| Bytes(b, 4)) {
        let n = b.u32()? as u64;
        let n = backed(b"ctts", n, 8, b.left() as u64)?;
        let (mut i, mut stated) = (0usize, 0u64);
        for _ in 0..n {
            let run = b.u32()?;
            // Read signed, as FFmpeg does for version 0 too.
            let off = b.u32()? as i32 as i64;
            stated += run as u64;
            backed(b"ctts", stated, 1, file);
            for _ in 0..run {
                let Some(o) = offsets_c.get_mut(i) else { break };
                *o = off;
                i += 1;
            }
        }
    }
    for (s, off) in samples.iter_mut().zip(offsets_c) {
        s.cts = s.dts + off;
    }
    if let Some(mut b) = full(b"stss") {
        let n = b.u32()? as u64;
        let n = backed(b"stss", n, 4, b.left() as u64)?;
        samples.iter_mut().for_each(|s| s.key = false);
        for _ in 0..n {
            let number = b.u32()? as usize;
            if let Some(s) = number.checked_sub(1).and_then(|k| samples.get_mut(k)) {
                s.key = true;
            }
        }
    }
    Some(samples)
}

impl Movie {
    /// #501: the timecode track's entry and its sample, read from the file's bytes.
    pub fn timecode(&self, data: &[u8]) -> Option<Timecode> {
        let t = self.tracks.iter().find(|t| t.kind == Kind::Timecode)?;
        let (drop_frame, rate) = t.entry.tmcd?;
        let at = t.samples.first()?.offset as usize;
        Some(Timecode {
            start_frame: be32(data.get(at..at.checked_add(4)?)?),
            drop_frame,
            rate,
        })
    }
}

impl Track {
    /// Each presented sample's index and its presentation time in the track's ticks, in
    /// presentation order. Without an edit list a sample is presented at its composition time;
    /// with one, at its composition time less its edit's media time plus where the edit starts.
    pub fn presented(&self, movie_timescale: u32, edits: bool) -> Vec<(usize, i64)> {
        let mut out: Vec<(usize, i64)> = Vec::new();
        if !edits || self.edits.is_empty() {
            out = (self.samples.iter().enumerate())
                .map(|(i, s)| (i, s.cts))
                .collect();
        } else {
            let mut at = 0i64;
            for e in &self.edits {
                let span = scale(e.duration, movie_timescale, self.timescale);
                if e.media_time < 0 {
                    at = at.saturating_add(span);
                    continue;
                }
                let end = if e.duration == 0 {
                    i64::MAX
                } else {
                    e.media_time.saturating_add(span)
                };
                for (i, s) in self.samples.iter().enumerate() {
                    if s.cts >= e.media_time && s.cts < end {
                        out.push((i, (s.cts - e.media_time).saturating_add(at)));
                    }
                }
                at = at.saturating_add(span);
            }
        }
        out.sort_by_key(|(i, t)| (*t, *i));
        out
    }

    /// Where the first non-empty edit begins in media time, and where it starts on the timeline,
    /// both in the track's ticks: what an audio decoder trims its first samples by.
    pub fn first_edit(&self, movie_timescale: u32) -> (i64, i64) {
        let mut at = 0i64;
        for e in &self.edits {
            if e.media_time < 0 {
                at = at.saturating_add(scale(e.duration, movie_timescale, self.timescale));
                continue;
            }
            return (e.media_time, at);
        }
        (self.samples.first().map_or(0, |s| s.cts), 0)
    }

    /// The presented span in the track's ticks.
    pub fn span(&self, movie_timescale: u32) -> i64 {
        let edited: i64 = self
            .edits
            .iter()
            .map(|e| scale(e.duration, movie_timescale, self.timescale))
            .fold(0i64, i64::saturating_add);
        if self.edits.is_empty() || edited == 0 {
            self.duration as i64
        } else {
            edited
        }
    }
}

/// `v` ticks of `from` in ticks of `to`, rounded down.
fn scale(v: u64, from: u32, to: u32) -> i64 {
    if from == 0 {
        return 0;
    }
    (v as u128 * to as u128 / from as u128).min(i64::MAX as u128) as i64
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{full_box, mp4_box};

    fn be(words: &[u32]) -> Vec<u8> {
        words.iter().flat_map(|w| w.to_be_bytes()).collect()
    }

    /// The samples of a movie of one track whose sample table holds `stbl`'s boxes.
    fn samples(stbl: &[Vec<u8>]) -> Vec<Sample> {
        let mdhd = full_box(b"mdhd", 0, &[0; 16]);
        let hdlr = full_box(b"hdlr", 0, b"\0\0\0\0vide");
        let minf = mp4_box(b"minf", &mp4_box(b"stbl", &stbl.concat()));
        let trak = mp4_box(b"trak", &mp4_box(b"mdia", &[mdhd, hdlr, minf].concat()));
        let mut movie = parse(&mp4_box(b"moov", &trak)).expect("a movie");
        movie.tracks.remove(0).samples
    }

    /// Two 4-byte samples in one chunk.
    fn two_samples() -> Vec<Vec<u8>> {
        vec![
            full_box(b"stsz", 0, &be(&[0, 2, 4, 4])),
            full_box(b"stco", 0, &be(&[1, 100])),
            full_box(b"stsc", 0, &be(&[1, 1, 2, 1])),
        ]
    }

    /// A time table's body: `head`, then 64 runs of `u32::MAX` samples each.
    fn long_runs(head: &[u32], value: u32) -> Vec<u8> {
        be(&[head, &[u32::MAX, value].repeat(64)].concat())
    }

    fn track(edits: Vec<Edit>) -> Track {
        Track {
            kind: Kind::Video,
            rotation: 0,
            timescale: 1,
            duration: 0,
            edits,
            entry: Entry::default(),
            samples: vec![Sample {
                offset: 0,
                size: 0,
                dts: 0,
                cts: 1,
                key: true,
            }],
        }
    }

    #[test]
    fn a_64_bit_box_size_past_the_end_is_cut_at_it() {
        let mut data = mp4_box(b"free", &[]);
        data.extend_from_slice(&be(&[1]));
        data.extend_from_slice(b"moov");
        data.extend_from_slice(&u64::MAX.to_be_bytes());
        assert!(parse(&data).is_some_and(|m| m.tracks.is_empty()));
    }

    #[test]
    fn a_vp9_entry_keeps_its_size_and_vpcc() {
        let m = parse(include_bytes!("vp9_10_fixture.mp4")).unwrap();
        let e = &m.tracks[0].entry;
        let kind = e.config.as_ref().map(|(k, _)| k);
        let depth = crate::color::depth(&e.fourcc, e.config.as_ref());
        assert_eq!(
            ((e.width, e.height), kind, depth),
            ((64, 64), Some(b"vpcC"), 10)
        );
    }

    #[test]
    fn decode_time_runs_past_the_last_sample_end_there() {
        let mut stbl = two_samples();
        stbl.push(full_box(b"stts", 0, &long_runs(&[65, 1, 10], 5)));
        let got = crate::tests::finished(move || samples(&stbl)).expect("the probe returns");
        assert_eq!(got.iter().map(|s| s.dts).collect::<Vec<_>>(), [0, 10]);
    }

    #[test]
    fn composition_offset_runs_past_the_last_sample_end_there() {
        let mut stbl = two_samples();
        stbl.push(full_box(b"stts", 0, &be(&[1, 2, 10])));
        stbl.push(full_box(b"ctts", 0, &long_runs(&[65, 1, 3], 7)));
        let got = crate::tests::finished(move || samples(&stbl)).expect("the probe returns");
        assert_eq!(got.iter().map(|s| s.cts).collect::<Vec<_>>(), [3, 17]);
    }

    fn unbacked(stbl: &[Vec<u8>]) -> Option<Unbacked> {
        let mdhd = full_box(b"mdhd", 0, &[0; 16]);
        let hdlr = full_box(b"hdlr", 0, b"\0\0\0\0vide");
        let minf = mp4_box(b"minf", &mp4_box(b"stbl", &stbl.concat()));
        let trak = mp4_box(b"trak", &mp4_box(b"mdia", &[mdhd, hdlr, minf].concat()));
        parse(&mp4_box(b"moov", &trak)).expect("a movie").unbacked
    }

    #[test]
    fn a_count_its_box_cannot_back_is_refused_naming_the_box() {
        let cases = [
            (0, b"stsz", &[0u32, 3, 4, 4][..], 3, 2),
            (1, b"stco", &[2, 100][..], 2, 1),
            (1, b"co64", &[2, 0, 100][..], 2, 1),
            (2, b"stsc", &[2, 1, 2, 1][..], 2, 1),
            (3, b"stts", &[2, 2, 10][..], 2, 1),
            (4, b"ctts", &[2, 2, 3][..], 2, 1),
            (4, b"stss", &[3, 1, 2][..], 3, 2),
        ];
        for (at, kind, body, count, limit) in cases {
            let mut stbl = two_samples();
            stbl.push(full_box(b"stts", 0, &be(&[1, 2, 10])));
            stbl.splice(at..(at + 1).min(stbl.len()), [full_box(kind, 0, &be(body))]);
            let named = Unbacked {
                kind: *kind,
                count,
                limit,
            };
            assert_eq!(unbacked(&stbl), Some(named));
        }
    }

    #[test]
    fn composition_runs_of_more_samples_than_the_file_has_bytes_are_refused() {
        let mut stbl = two_samples();
        stbl.push(full_box(b"stts", 0, &be(&[1, 2, 10])));
        stbl.push(full_box(b"ctts", 0, &be(&[1, u32::MAX, 3])));
        let found = unbacked(&stbl).expect("a refusal");
        assert_eq!((&found.kind, found.count), (b"ctts", u32::MAX as u64));
        assert!(found.limit < 1024);
    }

    #[test]
    fn a_sync_sample_numbered_zero_marks_no_sample() {
        let mut stbl = two_samples();
        stbl.push(full_box(b"stts", 0, &be(&[1, 2, 10])));
        stbl.push(full_box(b"stss", 0, &be(&[2, 0, 2])));
        let keys: Vec<bool> = samples(&stbl).iter().map(|s| s.key).collect();
        assert_eq!(keys, [false, true]);
    }

    #[test]
    fn a_chunk_at_the_last_offset_keeps_its_samples() {
        let mut chunk = be(&[1]);
        chunk.extend_from_slice(&(u64::MAX - 1).to_be_bytes());
        let mut stbl = two_samples();
        stbl[1] = full_box(b"co64", 0, &chunk);
        stbl.push(full_box(b"stts", 0, &be(&[1, 2, 10])));
        let offsets: Vec<u64> = samples(&stbl).iter().map(|s| s.offset).collect();
        assert_eq!(offsets, [u64::MAX - 1, u64::MAX]);
    }

    #[test]
    fn an_edit_that_starts_at_the_last_tick_presents_nothing_before_it() {
        let t = track(vec![Edit {
            duration: 1,
            media_time: i64::MAX,
            rate: 1,
        }]);
        assert_eq!(t.presented(1, true), []);
    }

    #[test]
    fn an_edit_placed_at_the_last_tick_presents_its_sample_there() {
        let edit = |duration, media_time| Edit {
            duration,
            media_time,
            rate: 1,
        };
        let t = track(vec![edit(i64::MAX as u64, -1), edit(0, 0)]);
        assert_eq!(t.presented(1, true), [(0, i64::MAX)]);
    }
}
