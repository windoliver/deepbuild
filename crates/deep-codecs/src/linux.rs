use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

mod encoder;
pub(crate) use encoder::Part;
pub use encoder::{download, Download};

use crate::{mp4, Picture};

const AAC_TOOL: &str = "ffmpeg-aac";
const H264_DECODER: &str = "ffmpeg-decode";
const AAC_BITS: u32 = 256_000;
const AAC_PRIMING: u32 = 1024;

pub(crate) type Aac = (Vec<Vec<u8>>, Vec<u8>, u32);

pub fn beside_core(name: &str) -> Option<PathBuf> {
    let path = std::env::current_exe().ok()?.parent()?.join(name);
    path.is_file().then_some(path)
}

pub fn aac_tool() -> Option<PathBuf> {
    beside_core(AAC_TOOL)
}

fn piped(program: &Path, args: &[&str], input: Vec<u8>) -> Result<Vec<u8>, String> {
    let named = program.display();
    let mut child = Command::new(program)
        .args(["-hide_banner", "-loglevel", "error"])
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("{named} didn't start: {e}"))?;
    let mut stdin = child.stdin.take().ok_or("no stdin")?;
    let fed = std::thread::spawn(move || stdin.write_all(&input));
    let done = child.wait_with_output().map_err(|e| e.to_string())?;
    let fed = fed
        .join()
        .map_err(|_| format!("feeding {named} panicked"))?;
    match (done.status.success(), fed) {
        (true, Ok(())) => Ok(done.stdout),
        _ => Err(format!(
            "{named} failed ({}): {}",
            done.status,
            String::from_utf8_lossy(&done.stderr).trim()
        )),
    }
}

pub(crate) fn aac(f32le: &[u8], rate: u32, channels: u16) -> Result<Aac, String> {
    let tool = aac_tool().ok_or_else(|| format!("no {AAC_TOOL} beside the canvas core"))?;
    let (rate_arg, channels_arg) = (rate.to_string(), channels.to_string());
    let bits = format!("{}k", AAC_BITS / 1000);
    let args = [
        "-f",
        "f32le",
        "-ar",
        &rate_arg,
        "-ac",
        &channels_arg,
        "-i",
        "pipe:0",
        "-c:a",
        "aac",
        "-b:a",
        &bits,
        "-f",
        "adts",
        "pipe:1",
    ];
    let stream = piped(&tool, &args, f32le.to_vec())?;
    let (packets, config) = adts(&stream)?;
    Ok((packets, es_descriptor(config), AAC_PRIMING))
}

fn adts(stream: &[u8]) -> Result<(Vec<Vec<u8>>, [u8; 2]), String> {
    let (mut packets, mut config, mut at) = (Vec::new(), None, 0);
    while at < stream.len() {
        let h = stream.get(at..at + 7).ok_or("an ADTS header cut short")?;
        if h[0] != 0xff || h[1] & 0xf6 != 0xf0 || h[6] & 3 != 0 {
            return Err(format!("no single-block ADTS frame at byte {at}"));
        }
        let head = if h[1] & 1 == 0 { 9 } else { 7 };
        let length = usize::from(h[3] & 3) << 11 | usize::from(h[4]) << 3 | usize::from(h[5] >> 5);
        let (object, index) = ((h[2] >> 6) + 1, (h[2] >> 2) & 0xf);
        let channels = (h[2] & 1) << 2 | h[3] >> 6;
        config.get_or_insert([object << 3 | index >> 1, (index & 1) << 7 | channels << 3]);
        let frame = stream
            .get(at + head..at + length)
            .ok_or("an ADTS frame cut short")?;
        packets.push(frame.to_vec());
        at += length;
    }
    Ok((packets, config.ok_or("the AAC tool wrote no frame")?))
}

fn es_descriptor(config: [u8; 2]) -> Vec<u8> {
    let tagged = |tag: u8, body: Vec<u8>| [vec![tag, body.len() as u8], body].concat();
    let bits = AAC_BITS.to_be_bytes();
    let decoder = [&[0x40, 0x15, 0, 0x18, 0][..], &bits, &bits].concat();
    let decoder = tagged(4, [decoder, tagged(5, config.to_vec())].concat());
    tagged(3, [vec![0, 0, 0], decoder, tagged(6, vec![2])].concat())
}

pub(crate) fn h264(t: &mp4::Track, samples: &[(usize, Vec<u8>)]) -> Result<Vec<Picture>, String> {
    let decoder = beside_core(H264_DECODER)
        .ok_or_else(|| format!("no {H264_DECODER} beside the canvas core"))?;
    let avcc = match &t.entry.config {
        Some(([b'a', b'v', b'c', b'C'], body)) => body,
        _ => return Err("a video track without its codec configuration".into()),
    };
    let (length, sets) = parameter_sets(avcc).ok_or("an avcC that can't be read")?;
    let mut stream = Vec::new();
    for set in sets {
        stream.extend([0, 0, 0, 1].iter().chain(set));
    }
    for (i, sample) in samples {
        let mut at = 0;
        while at < sample.len() {
            let size = (sample
                .get(at..at + length)
                .ok_or(format!("sample {i} cut short"))?)
            .iter()
            .fold(0usize, |n, b| n << 8 | usize::from(*b));
            let nal = sample.get(at + length..at + length + size);
            stream.extend(
                [0, 0, 0, 1]
                    .iter()
                    .chain(nal.ok_or(format!("sample {i} cut short"))?),
            );
            at += length + size;
        }
    }
    let args = [
        "-f",
        "h264",
        "-i",
        "pipe:0",
        "-fps_mode",
        "passthrough",
        "-f",
        "yuv4mpegpipe",
        "pipe:1",
    ];
    let pictures = y4m(&piped(&decoder, &args, stream)?)?;
    let mut shown: Vec<usize> = samples.iter().map(|(i, _)| *i).collect();
    shown.sort_by_key(|i| t.samples[*i].cts);
    if pictures.len() != shown.len() {
        let (n, of) = (pictures.len(), shown.len());
        return Err(format!(
            "the H.264 decoder gave {n} pictures of {of} samples"
        ));
    }
    let pictured = shown.into_iter().zip(pictures);
    Ok((pictured.map(|(sample, (width, height, planes))| Picture {
        sample,
        width,
        height,
        planes,
    }))
    .collect())
}

fn parameter_sets(avcc: &[u8]) -> Option<(usize, Vec<&[u8]>)> {
    let length = usize::from(*avcc.get(4)? & 3) + 1;
    let (mut sets, mut at) = (Vec::new(), 5);
    for mask in [0x1f, 0xff] {
        let count = *avcc.get(at)? & mask;
        at += 1;
        for _ in 0..count {
            let n = usize::from(crate::mp4::be16(avcc.get(at..at + 2)?));
            sets.push(avcc.get(at + 2..at + 2 + n)?);
            at += 2 + n;
        }
    }
    Some((length, sets))
}

type Planes = (usize, usize, Vec<u8>);

fn y4m(bytes: &[u8]) -> Result<Vec<Planes>, String> {
    let line = |at: usize| {
        let n = bytes.get(at..)?.iter().position(|b| *b == b'\n')?;
        Some((
            String::from_utf8_lossy(&bytes[at..at + n]).into_owned(),
            at + n + 1,
        ))
    };
    let (head, mut at) = line(0).ok_or("the decoder wrote no YUV4MPEG2 header")?;
    let mut words = head.split(' ');
    if words.next() != Some("YUV4MPEG2") {
        return Err(format!("not a YUV4MPEG2 stream: {head}"));
    }
    let (mut w, mut h, mut chroma) = (0usize, 0usize, "420jpeg".to_string());
    for word in words {
        let (key, value) = word.split_at(word.len().min(1));
        match key {
            "W" => w = value.parse().map_err(|_| format!("a width {value}"))?,
            "H" => h = value.parse().map_err(|_| format!("a height {value}"))?,
            "C" => chroma = value.to_string(),
            _ => {}
        }
    }
    if !matches!(chroma.as_str(), "420" | "420jpeg" | "420mpeg2" | "420paldv") {
        return Err(format!(
            "the decoder gave C{chroma} pictures, not 8-bit 4:2:0"
        ));
    }
    let size = w * h + 2 * w.div_ceil(2) * h.div_ceil(2);
    let mut pictures = Vec::new();
    while at < bytes.len() {
        let (marker, from) = line(at).ok_or("a YUV4MPEG2 frame header cut short")?;
        let planes = (marker
            .starts_with("FRAME")
            .then(|| bytes.get(from..from + size)))
        .flatten()
        .ok_or("a YUV4MPEG2 frame cut short")?;
        pictures.push((w, h, planes.to_vec()));
        at = from + size;
    }
    Ok(pictures)
}
