mod clips;

use std::io::{BufRead, BufReader};

use deep_codecs::{run, Caps, Planted};
use serde_json::{json, Value};

use clips::{h264_film, Folder};

const ID: &str = "#2663.aca05ba1";
const MIB: u64 = 1 << 20;
const LIMIT: u64 = 256 * MIB;
const SCALE: f64 = 0.25;
const FRAMES: usize = 1800;
const SCALED: (usize, usize) = (480, 270);

fn peak_resident_bytes() -> u64 {
    let mut usage: libc::rusage = unsafe { std::mem::zeroed() };
    unsafe { libc::getrusage(libc::RUSAGE_SELF, &mut usage) };
    let unit = if cfg!(target_os = "macos") { 1 } else { 1024 };
    usage.ru_maxrss as u64 * unit
}

fn header_and_length(path: &std::path::Path) -> (Value, u64) {
    let file = std::fs::File::open(path).expect("the proxy's out file");
    let length = file.metadata().expect("its size").len();
    let mut line = String::new();
    BufReader::new(file)
        .read_line(&mut line)
        .expect("the proxy's header line");
    let header = serde_json::from_str(line.trim_end()).expect("a JSON header line");
    (header, length - line.len() as u64)
}

#[test]
fn ac1_a_proxy_of_a_60_s_1080p30_clip_peaks_under_256_mb_of_resident_memory() {
    let folder = Folder::new("proxy-peak");
    let clip = h264_film(&folder, "sixty-seconds-1080p30.mp4", (1920, 1080), 60.0, "1000k");
    let out = folder.join("proxy.i420");
    let job = json!({"op": "proxy", "path": clip, "out": out, "scale": SCALE, "gop": 1});
    let (reply, _) = run(
        job.as_object().expect("a job"),
        &Caps::default(),
        &Planted::default(),
    );
    let peak = peak_resident_bytes();
    eprintln!(
        "{ID}: the process that ran the proxy of a 60 s 1080p30 clip at scale {SCALE} peaked at {} MiB ({peak} B) of resident memory",
        peak / MIB
    );
    assert!(
        reply.get("proxy").is_some(),
        "{ID}: the proxy job answers a proxy, not {reply}"
    );
    let (header, body) = header_and_length(&out);
    let (w, h) = SCALED;
    let frame = w * h + 2 * (w / 2) * (h / 2);
    assert_eq!(
        (header["size"].clone(), header["pts"].as_array().map(Vec::len), body),
        (json!([w, h]), Some(FRAMES), (FRAMES * frame) as u64),
        "{ID}: the proxy holds {FRAMES} frames of {w}×{h}"
    );
    assert!(
        peak < LIMIT,
        "{ID}: the proxy of a 60 s 1080p30 clip peaks at {} MiB ({peak} B) of resident memory, not under 256 MiB",
        peak / MIB
    );
}
