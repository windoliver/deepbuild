use std::collections::HashMap;
use std::fs::File;
use std::io::{BufRead, BufWriter, ErrorKind, Read, Seek, SeekFrom, Write};
use std::path::Path;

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

pub fn proxy_frames(
    mut raw: impl BufRead,
    dir: &Path,
) -> Result<(Value, Vec<String>), &'static str> {
    let mut line = Vec::new();
    raw.read_until(b'\n', &mut line).map_err(|_| "bad_proxy")?;
    let head: Value = serde_json::from_slice(&line).map_err(|_| "bad_proxy")?;
    let side = |k: usize| head["size"][k].as_u64().unwrap_or(0) as usize;
    let frame = side(0) * side(1) * 3 / 2;
    std::fs::create_dir_all(dir).map_err(|_| "proxy_unwritable")?;
    let mut picture = vec![0; frame.max(1)];
    let mut paths = Vec::new();
    loop {
        match raw.read_exact(&mut picture) {
            Ok(()) => {}
            Err(e) if e.kind() == ErrorKind::UnexpectedEof => break,
            Err(_) => return Err("bad_proxy"),
        }
        let path = dir.join(format!("{}.yuv", paths.len()));
        std::fs::write(&path, &picture).map_err(|_| "proxy_unwritable")?;
        paths.push(path.to_string_lossy().into_owned());
    }
    Ok((head, paths))
}

#[cfg(test)]
mod tests {
    use std::io::{BufReader, Cursor, Read};
    use std::path::{Path, PathBuf};

    use super::proxy_frames;

    const FRAME: usize = 160 * 120 * 3 / 2;

    struct Watched {
        raw: Cursor<Vec<u8>>,
        dir: PathBuf,
        most_unwritten: usize,
    }

    fn bytes_written(dir: &Path) -> usize {
        std::fs::read_dir(dir).map_or(0, |files| {
            files
                .flatten()
                .map(|f| f.metadata().map_or(0, |m| m.len() as usize))
                .sum()
        })
    }

    impl Read for Watched {
        fn read(&mut self, into: &mut [u8]) -> std::io::Result<usize> {
            let n = self.raw.read(into)?;
            let unwritten = self.raw.position() as usize - bytes_written(&self.dir);
            self.most_unwritten = self.most_unwritten.max(unwritten);
            Ok(n)
        }
    }

    #[test]
    fn a_proxys_frames_are_each_written_before_the_next_is_read() {
        let dir = std::env::temp_dir().join(format!("deep-proxy-frames-{}", std::process::id()));
        let frames: Vec<Vec<u8>> = (0..8).map(|k| vec![k as u8; FRAME]).collect();
        let mut raw = b"{\"proxy\":1,\"size\":[160,120]}\n".to_vec();
        raw.extend(frames.concat());
        let mut watched = Watched {
            raw: Cursor::new(raw),
            dir: dir.clone(),
            most_unwritten: 0,
        };
        let (head, paths) = proxy_frames(BufReader::new(&mut watched), &dir).expect("the frames");
        let read: Vec<Vec<u8>> = paths
            .iter()
            .map(|p| std::fs::read(p).expect("a frame"))
            .collect();
        std::fs::remove_dir_all(&dir).expect("the folder goes");
        assert_eq!(head["size"], serde_json::json!([160, 120]));
        assert_eq!(read, frames);
        assert!(
            watched.most_unwritten < 2 * FRAME,
            "{} bytes were held at once, {} frames of {FRAME}",
            watched.most_unwritten,
            watched.most_unwritten / FRAME
        );
    }
}
