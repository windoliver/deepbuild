use serde_json::{json, Value};
use std::fs::File;
use std::io::{BufRead, BufReader, Write};
use std::os::fd::{FromRawFd, RawFd};
use std::os::unix::process::CommandExt;
use std::process::{Command, Stdio};
use std::time::Instant;

mod video;

struct Pipe {
    tx: File,
    rx: BufReader<File>,
    next: u64,
    events: Vec<Value>,
}

impl Pipe {
    fn send(&mut self, session: Option<&str>, method: &str, params: Value) -> Value {
        self.next += 1;
        let id = self.next;
        let mut msg = json!({ "id": id, "method": method, "params": params });
        if let Some(s) = session {
            msg["sessionId"] = json!(s);
        }
        let mut bytes = serde_json::to_vec(&msg).unwrap();
        bytes.push(0);
        self.tx.write_all(&bytes).unwrap();
        loop {
            let m = self.read();
            if m["id"].as_u64() == Some(id) {
                if let Some(e) = m.get("error") {
                    panic!("{method}: {e}");
                }
                return m["result"].clone();
            }
            self.events.push(m);
        }
    }

    fn read(&mut self) -> Value {
        let mut buf = Vec::new();
        let n = self.rx.read_until(0, &mut buf).unwrap();
        assert!(n > 0, "the browser closed its pipe");
        buf.pop();
        serde_json::from_slice(&buf).unwrap()
    }

    fn until(&mut self, method: &str) {
        if let Some(i) = self.events.iter().position(|e| e["method"] == method) {
            self.events.drain(..=i);
            return;
        }
        loop {
            if self.read()["method"] == method {
                return;
            }
        }
    }
}

fn pipe() -> (RawFd, RawFd) {
    let mut fds = [0; 2];
    assert_eq!(unsafe { libc::pipe(fds.as_mut_ptr()) }, 0);
    (fds[0], fds[1])
}

fn peak_rss() -> u64 {
    let mut u: libc::rusage = unsafe { std::mem::zeroed() };
    unsafe { libc::getrusage(libc::RUSAGE_SELF, &mut u) };
    if cfg!(target_os = "macos") {
        u.ru_maxrss as u64
    } else {
        u.ru_maxrss as u64 * 1024
    }
}

fn main() {
    let start = Instant::now();
    let args: Vec<String> = std::env::args().collect();
    let chrome = &args[1];
    let url = &args[2];
    let shot = &args[3];
    let profile = std::env::temp_dir().join(format!("spike-4373-{}", std::process::id()));

    let (to_chrome_r, to_chrome_w) = pipe();
    let (from_chrome_r, from_chrome_w) = pipe();
    let mut cmd = Command::new(chrome);
    cmd.args([
        "--headless",
        "--remote-debugging-pipe",
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--no-startup-window",
        "--mute-audio",
        "--hide-scrollbars",
        &format!("--user-data-dir={}", profile.display()),
    ])
    .stdin(Stdio::null())
    .stdout(Stdio::null())
    .stderr(Stdio::null());
    unsafe {
        cmd.pre_exec(move || {
            if libc::dup2(to_chrome_r, 3) < 0 || libc::dup2(from_chrome_w, 4) < 0 {
                return Err(std::io::Error::last_os_error());
            }
            Ok(())
        });
    }
    let mut child = cmd.spawn().expect("the browser starts");
    unsafe {
        libc::close(to_chrome_r);
        libc::close(from_chrome_w);
    }
    let mut p = Pipe {
        tx: unsafe { File::from_raw_fd(to_chrome_w) },
        rx: BufReader::new(unsafe { File::from_raw_fd(from_chrome_r) }),
        next: 0,
        events: Vec::new(),
    };

    let mut marks = serde_json::Map::new();
    let mut mark = |name: &str| {
        marks.insert(name.into(), json!(start.elapsed().as_secs_f64() * 1000.0));
    };
    let version = p.send(None, "Browser.getVersion", json!({}));
    mark("launched");
    let ctx = p.send(None, "Target.createBrowserContext", json!({ "disposeOnDetach": true }))["browserContextId"].clone();
    let target = p.send(None, "Target.createTarget", json!({ "url": "about:blank", "browserContextId": ctx }))["targetId"].clone();
    let session = p.send(None, "Target.attachToTarget", json!({ "targetId": target, "flatten": true }))["sessionId"]
        .as_str()
        .unwrap()
        .to_string();
    let s = Some(session.as_str());
    p.send(s, "Page.enable", json!({}));
    p.send(s, "Runtime.enable", json!({}));
    p.send(s, "Network.enable", json!({}));
    p.send(
        s,
        "Emulation.setDeviceMetricsOverride",
        json!({ "width": 1280, "height": 720, "deviceScaleFactor": 1, "mobile": false }),
    );
    mark("page");
    p.send(s, "Page.navigate", json!({ "url": url }));
    p.until("Page.loadEventFired");
    mark("loaded");
    let png = p.send(s, "Page.captureScreenshot", json!({ "format": "png", "optimizeForSpeed": true }));
    let data = png["data"].as_str().unwrap();
    std::fs::write(shot, decode_b64(data)).unwrap();
    mark("shot");
    let mut call_ms: Option<f64> = None;
    let calls: u32 = std::env::var("SPIKE_CALLS").map_or(0, |c| c.parse().unwrap());
    let c0 = Instant::now();
    for _ in 0..calls {
        p.send(s, "Runtime.evaluate", json!({ "expression": "document.title", "returnByValue": true }));
    }
    if calls > 0 {
        mark("callsDone");
        let per = c0.elapsed().as_secs_f64() * 1000.0 / calls as f64;
        call_ms = Some(per);
    }
    let video = args.get(4).map(|path| record(&mut p, s, path, args.get(5).map_or(5000, |d| d.parse().unwrap())));
    let listening = Command::new("/usr/sbin/lsof")
        .args(["-nP", "-a", "-iTCP", "-sTCP:LISTEN", "-p", &child.id().to_string()])
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).lines().skip(1).count())
        .unwrap_or(usize::MAX);
    let _ = p.send(None, "Browser.close", json!({}));
    let _ = child.wait();
    mark("closed");
    let _ = std::fs::remove_dir_all(&profile);
    println!(
        "{}",
        json!({ "driver": "rust-cdp-pipe", "browser": version["product"], "marks": marks, "peakRssBytes": peak_rss(), "browserTcpListeners": listening, "video": video, "callMs": call_ms })
    );
}

fn record(p: &mut Pipe, s: Option<&str>, path: &str, ms: u64) -> Value {
    const FPS: u64 = 15;
    let (tx, rx) = std::sync::mpsc::sync_channel::<(f64, Vec<u8>)>(2);
    let file = std::io::BufWriter::new(File::create(path).unwrap());
    let encoder = std::thread::spawn(move || {
        let mut enc = video::Encoder::new(1280, 720, FPS, 10);
        let mut mux = video::Webm::new(file, 1280, 720, &enc.av1c()).unwrap();
        let (mut sent, mut frames, mut first) = (0u64, 0u64, None::<f64>);
        let mut last: Option<(Vec<u8>, usize, usize)> = None;
        let mut encode_s = 0.0;
        let put = |enc: &mut video::Encoder, mux: &mut video::Webm<_>, rgb: &(Vec<u8>, usize, usize), sent: &mut u64| {
            let t = Instant::now();
            enc.send_rgb(&rgb.0, rgb.1, rgb.2);
            for (n, key, data) in enc.packets() {
                mux.frame(n * 1000 / FPS, key, &data).unwrap();
            }
            *sent += 1;
            t.elapsed().as_secs_f64()
        };
        for (at, jpeg) in rx {
            let t0 = *first.get_or_insert(at);
            let mut d = zune_jpeg::JpegDecoder::new(std::io::Cursor::new(jpeg));
            let rgb = d.decode().unwrap();
            let info = d.info().unwrap();
            frames += 1;
            let due = ((at - t0) * FPS as f64) as u64;
            while sent < due {
                if let Some(l) = last.as_ref() {
                    encode_s += put(&mut enc, &mut mux, l, &mut sent);
                } else {
                    break;
                }
            }
            last = Some((rgb, info.width as usize, info.height as usize));
        }
        if let Some(l) = last.as_ref() {
            encode_s += put(&mut enc, &mut mux, l, &mut sent);
        }
        enc.flush();
        for (n, key, data) in enc.packets() {
            mux.frame(n * 1000 / FPS, key, &data).unwrap();
        }
        (frames, sent, encode_s)
    });
    p.send(s, "Page.startScreencast", json!({ "format": "jpeg", "quality": 90, "maxWidth": 1280, "maxHeight": 720 }));
    let started = Instant::now();
    p.events.clear();
    while started.elapsed().as_millis() < ms as u128 {
        let m = p.read();
        if m["method"] == "Page.screencastFrame" {
            let id = m["params"]["sessionId"].clone();
            let at = m["params"]["metadata"]["timestamp"].as_f64().unwrap();
            let jpeg = decode_b64(m["params"]["data"].as_str().unwrap());
            p.next += 1;
            let mut ack = serde_json::to_vec(&json!({ "id": p.next, "method": "Page.screencastFrameAck", "params": { "sessionId": id }, "sessionId": s })).unwrap();
            ack.push(0);
            p.tx.write_all(&ack).unwrap();
            tx.send((at, jpeg)).unwrap();
        }
    }
    p.send(s, "Page.stopScreencast", json!({}));
    let stopped = Instant::now();
    drop(tx);
    let (frames, encoded, encode_s) = encoder.join().unwrap();
    json!({ "screencastFrames": frames, "encodedFrames": encoded, "encodeMsPerFrame": encode_s * 1000.0 / encoded.max(1) as f64, "tailMs": stopped.elapsed().as_secs_f64() * 1000.0, "bytes": std::fs::metadata(path).unwrap().len() })
}

fn decode_b64(s: &str) -> Vec<u8> {
    let val = |c: u8| -> u32 {
        match c {
            b'A'..=b'Z' => (c - b'A') as u32,
            b'a'..=b'z' => (c - b'a' + 26) as u32,
            b'0'..=b'9' => (c - b'0' + 52) as u32,
            b'+' => 62,
            _ => 63,
        }
    };
    let bytes: Vec<u8> = s.bytes().filter(|&c| c != b'=').collect();
    let mut out = Vec::with_capacity(bytes.len() * 3 / 4);
    for chunk in bytes.chunks(4) {
        let mut n = 0u32;
        for (i, &c) in chunk.iter().enumerate() {
            n |= val(c) << (18 - 6 * i);
        }
        out.push((n >> 16) as u8);
        if chunk.len() > 2 {
            out.push((n >> 8) as u8);
        }
        if chunk.len() > 3 {
            out.push(n as u8);
        }
    }
    out
}
