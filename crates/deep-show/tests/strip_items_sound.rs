use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const FLICKS: i64 = 705_600_000;
const RATE: usize = 48_000;

fn hex(d: impl AsRef<[u8]>) -> String {
    d.as_ref().iter().map(|b| format!("{b:02x}")).collect()
}

fn put(evidence: &Path, bytes: &[u8]) -> String {
    let sha = hex(Sha256::digest(bytes));
    let dir = evidence.join(&sha[..2]);
    std::fs::create_dir_all(&dir).expect("the evidence folder");
    std::fs::write(dir.join(&sha[2..]), bytes).expect("the file");
    sha
}

fn half_second_tone() -> Vec<u8> {
    let pcm: Vec<u8> = (0..RATE / 2)
        .map(|i| 0.5 * (2.0 * std::f32::consts::PI * 440.0 * i as f32 / RATE as f32).sin())
        .flat_map(|x| x.to_le_bytes())
        .collect();
    let mut wav = Vec::new();
    wav.extend_from_slice(b"RIFF");
    wav.extend_from_slice(&(36 + pcm.len() as u32).to_le_bytes());
    wav.extend_from_slice(b"WAVEfmt ");
    wav.extend_from_slice(&16u32.to_le_bytes());
    wav.extend_from_slice(&3u16.to_le_bytes());
    wav.extend_from_slice(&1u16.to_le_bytes());
    wav.extend_from_slice(&(RATE as u32).to_le_bytes());
    wav.extend_from_slice(&(RATE as u32 * 4).to_le_bytes());
    wav.extend_from_slice(&4u16.to_le_bytes());
    wav.extend_from_slice(&32u16.to_le_bytes());
    wav.extend_from_slice(b"data");
    wav.extend_from_slice(&(pcm.len() as u32).to_le_bytes());
    wav.extend_from_slice(&pcm);
    wav
}

fn bell(asset: &str) -> Value {
    json!({"format": 1, "profile": "figure", "title": "A bell", "description": "A strip item that rings on each press.",
        "size": [320, 180], "camera": "cam", "requires": {"modules": {"input": "^1", "media": "^1"}},
        "transport": {"frame_rate": [60, 1], "span": "2s", "sample_rate": RATE},
        "controls": {"ring": {"kind": "press", "class": "document", "label": "Ring", "role": "button", "keys": {"Space": 1}}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0", "params": {"projection": "orthographic", "target": [160, 90, 0], "view_width": 320}},
            "chime": {"id": "chime", "kind": "media.strip@1", "name": "Chime", "order": "a1",
                "params": {"track": 0, "src": {"asset": asset}, "start": 0, "in": 0, "out": FLICKS / 2, "start_on": {"control": "ring"}}},
        },
        "assets": {"tone": {"sha256": asset, "license": {"id": "CC0-1.0", "shareable": true, "credit": "A tone for deep-show's tests."}}}})
}

fn peak(wav: &[u8]) -> f32 {
    let data = wav
        .windows(4)
        .position(|w| w == b"data")
        .expect("a data chunk");
    wav[data + 8..]
        .as_chunks::<4>()
        .0
        .iter()
        .map(|b| f32::from_le_bytes(*b).abs())
        .fold(0.0, f32::max)
}

fn root() -> PathBuf {
    let root = std::env::temp_dir().join(format!("deep-show-strip-items-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("evidence")).expect("the root");
    root
}

#[test]
fn a_strip_item_started_on_a_press_is_silent_before_it_and_sounds_from_it() {
    let root = root();
    let evidence = root.join("evidence");
    let asset = put(&evidence, &half_second_tone());
    let press =
        json!({"t": FLICKS, "seq": 0, "control": "ring", "value": 1, "writer": "you", "player": 1});
    let scenario = json!({
        "evidence": evidence, "sessions": {}, "processes": [{"pid": 1, "ppid": 0, "start": 0}],
        "panels": {}, "docs": {},
        "calls": [{"call": "media_mix", "doc": bell(&asset), "track": [press],
            "segments": [{"from": 0, "to": FLICKS, "write": true}, {"from": FLICKS, "to": FLICKS + FLICKS / 2, "write": true}]}],
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show exits");
    let answer: Value = serde_json::from_slice(&out.stdout).expect("one JSON line");
    let segments = answer["replies"][0]["mix"]["segments"].clone();
    let heard: Vec<f32> = (0..2)
        .map(|k| {
            let sha = segments[k]["wav"]
                .as_str()
                .unwrap_or_else(|| panic!("segment {k} is written: {answer}"));
            peak(&std::fs::read(evidence.join(&sha[..2]).join(&sha[2..])).expect("the segment"))
        })
        .collect();
    let _ = std::fs::remove_dir_all(&root);
    assert!(
        heard[0] < 1e-6,
        "the second before the press is silent, its peak {}",
        heard[0]
    );
    assert!(
        heard[1] > 0.1,
        "the strip item rings from the press, its peak {}",
        heard[1]
    );
}
