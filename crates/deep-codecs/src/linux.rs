use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdout, Command, Stdio};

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

fn annex_b(t: &mp4::Track, samples: &[(usize, impl AsRef<[u8]>)]) -> Result<Vec<u8>, String> {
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
        let sample = sample.as_ref();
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
    Ok(stream)
}

pub(crate) struct Pictures {
    child: Child,
    out: BufReader<ChildStdout>,
    pub(crate) size: (usize, usize),
    pub(crate) range: &'static str,
    bytes: usize,
}

impl Pictures {
    pub(crate) fn open(
        t: &mp4::Track,
        samples: &[(usize, impl AsRef<[u8]>)],
    ) -> Result<Self, String> {
        let decoder = beside_core(H264_DECODER)
            .ok_or_else(|| format!("no {H264_DECODER} beside the canvas core"))?;
        let stream = annex_b(t, samples)?;
        let mut child = Command::new(&decoder)
            .args([
                "-hide_banner",
                "-loglevel",
                "error",
                "-f",
                "h264",
                "-i",
                "pipe:0",
            ])
            .args(["-fps_mode", "passthrough", "-f", "yuv4mpegpipe", "pipe:1"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("{H264_DECODER} didn't start: {e}"))?;
        let mut input = child.stdin.take().ok_or("no stdin")?;
        std::thread::spawn(move || input.write_all(&stream));
        let out = BufReader::new(child.stdout.take().ok_or("no stdout")?);
        let mut pictures = Pictures {
            child,
            out,
            size: (0, 0),
            range: "limited",
            bytes: 0,
        };
        let head = pictures.line()?;
        let mut words = head.split(' ');
        if words.next() != Some("YUV4MPEG2") {
            return Err(pictures.failed(format!("not a YUV4MPEG2 stream: {head}")));
        }
        let mut chroma = "420jpeg";
        for word in words {
            let (key, value) = word.split_at(word.len().min(1));
            let number = |v: &str| v.parse().map_err(|_| format!("a size {v}"));
            match (key, value) {
                ("W", v) => pictures.size.0 = number(v)?,
                ("H", v) => pictures.size.1 = number(v)?,
                ("C", v) => chroma = v,
                ("X", "COLORRANGE=FULL") => pictures.range = "full",
                _ => {}
            }
        }
        if !matches!(chroma, "420" | "420jpeg" | "420mpeg2" | "420paldv") {
            return Err(format!(
                "the decoder gave C{chroma} pictures, not 8-bit 4:2:0"
            ));
        }
        let (w, h) = pictures.size;
        pictures.bytes = w * h + 2 * w.div_ceil(2) * h.div_ceil(2);
        Ok(pictures)
    }

    fn line(&mut self) -> Result<String, String> {
        let mut line = String::new();
        match self.out.read_line(&mut line) {
            Ok(0) => Err(self.failed("the decoder wrote nothing more".into())),
            Ok(_) => Ok(line.trim_end().to_string()),
            Err(e) => Err(e.to_string()),
        }
    }

    fn failed(&mut self, why: String) -> String {
        let _ = self.child.kill();
        let mut said = String::new();
        if let Some(mut err) = self.child.stderr.take() {
            let _ = err.read_to_string(&mut said);
        }
        match said.trim() {
            "" => why,
            said => format!("{why}: {H264_DECODER} said {said}"),
        }
    }

    pub(crate) fn next(&mut self) -> Result<Vec<u8>, String> {
        let marker = self.line()?;
        if !marker.starts_with("FRAME") {
            return Err(format!("a YUV4MPEG2 frame header reads {marker}"));
        }
        let mut planes = vec![0; self.bytes];
        (self.out.read_exact(&mut planes))
            .map_err(|e| self.failed(format!("a YUV4MPEG2 frame cut short: {e}")))?;
        Ok(planes)
    }
}

impl Drop for Pictures {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

pub(crate) fn h264(
    t: &mp4::Track,
    samples: &[(usize, &[u8])],
    each: &mut dyn FnMut(Picture) -> Result<(), String>,
) -> Result<(), String> {
    let mut pictures = Pictures::open(t, samples)?;
    let (width, height) = pictures.size;
    let mut shown: Vec<usize> = samples.iter().map(|(i, _)| *i).collect();
    shown.sort_by_key(|i| t.samples[*i].cts);
    shown.into_iter().try_for_each(|sample| {
        let planes = pictures.next()?;
        each(Picture {
            sample,
            width,
            height,
            planes,
        })
    })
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
