use std::collections::HashMap;
use std::fs::File;
use std::io::{BufRead, BufWriter, ErrorKind, Read, Seek, SeekFrom, Write};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::{mp4, video_frames, video_plan, Format, Job, Planted};

pub(crate) fn proxy(
    f: &Format,
    data: &[u8],
    job: &Job,
    planted: &Planted,
) -> Result<Value, String> {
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

pub fn proxy_head(raw: &mut impl BufRead) -> Option<Value> {
    let mut line = Vec::new();
    raw.read_until(b'\n', &mut line).ok()?;
    serde_json::from_slice(&line).ok()
}

pub(crate) fn raw_frames(
    mut raw: impl BufRead,
) -> Result<impl Iterator<Item = Result<Vec<u8>, String>>, String> {
    let head = proxy_head(&mut raw).ok_or("a raw proxy without its head")?;
    let side = |k: usize| head["size"][k].as_u64().unwrap_or(0) as usize;
    let bytes = (side(0) * side(1) * 3 / 2).max(1);
    Ok(std::iter::from_fn(move || {
        let mut frame = vec![0; bytes];
        match raw.read_exact(&mut frame) {
            Ok(()) => Some(Ok(frame)),
            Err(e) if e.kind() == ErrorKind::UnexpectedEof => None,
            Err(e) => Some(Err(e.to_string())),
        }
    }))
}

#[cfg(test)]
mod tests {
    use std::cell::Cell;
    use std::io::{BufReader, Cursor, Read};

    use super::raw_frames;

    const FRAME: usize = 160 * 120 * 3 / 2;

    struct Counted<'a>(Cursor<Vec<u8>>, &'a Cell<usize>);

    impl Read for Counted<'_> {
        fn read(&mut self, into: &mut [u8]) -> std::io::Result<usize> {
            let n = self.0.read(into)?;
            self.1.set(self.1.get() + n);
            Ok(n)
        }
    }

    #[test]
    fn a_raw_proxys_next_frame_is_read_only_after_the_last_is_handed_on() {
        let frames: Vec<Vec<u8>> = (0..8).map(|k| vec![k as u8; FRAME]).collect();
        let mut raw = b"{\"proxy\":1,\"size\":[160,120]}\n".to_vec();
        raw.extend(frames.concat());
        let read = Cell::new(0);
        let counted = Counted(Cursor::new(raw), &read);
        let mut handed = Vec::new();
        for frame in raw_frames(BufReader::new(counted)).expect("a head") {
            handed.push(frame.expect("a frame"));
            let ahead = read.get() - handed.len() * FRAME;
            assert!(
                ahead < FRAME,
                "{ahead} bytes were read past frame {}, {} frames of {FRAME}",
                handed.len() - 1,
                ahead / FRAME
            );
        }
        assert_eq!(handed, frames);
    }
}
