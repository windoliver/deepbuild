#![allow(dead_code)]

pub mod panel;

use std::io::{BufRead, BufReader, Lines, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const RATE: u32 = 48_000;

pub const COUNTER: &str = "0061736d0100000001050160017e0003030200000504010101010617047f004180080b7f004180100b7f0141000b7f0141000b072f05066d656d6f727902000872656164735f61740300097772697465735f6174030104696e69740000047374657000010a290202000b2400230241016a240223034180082802006a2403418010230236020041881023033602000b0028046e616d65020e020001000473656564010100016b07110202057374657073030770726573736573";

pub fn deep_show(subcommand: &str) -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_deep-show"));
    command.arg(subcommand);
    command
}

fn started(command: &mut Command) -> Child {
    command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts")
}

fn answers(command: &mut Command, lines: &[Value]) -> Vec<Value> {
    let mut child = started(command);
    let mut stdin = child.stdin.take().expect("stdin");
    for line in lines {
        writeln!(stdin, "{line}").expect("written");
    }
    drop(stdin);
    let out = child.wait_with_output().expect("deep-show exits");
    let text = String::from_utf8(out.stdout).expect("text");
    text.lines()
        .map(|l| serde_json::from_str(l).unwrap_or_else(|e| panic!("a JSON line ({e}): {l}")))
        .collect()
}

pub fn answer(command: &mut Command, scenario: &Value) -> Value {
    let mut answers = answers(command, std::slice::from_ref(scenario));
    assert_eq!(answers.len(), 1, "one JSON line");
    answers.remove(0)
}

pub fn run(scenario: &Value) -> Value {
    answer(&mut deep_show("run"), scenario)
}

pub fn replies(scenario: &Value) -> Vec<Value> {
    let answer = run(scenario);
    answer["replies"].as_array().expect("replies").clone()
}

pub fn alpha() -> Value {
    json!({"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}})
}

pub fn scenario(evidence: &Path, docs: &[&str], calls: Value) -> Value {
    let mut scenario = json!({"evidence": evidence, "sessions": alpha(), "panels": {}, "docs": {}, "calls": calls});
    for (panel, doc) in ["main", "side"].into_iter().zip(docs) {
        scenario["panels"][panel] = json!({"rect": [0, 0, 800, 600]});
        scenario["docs"][*doc] = json!({"panel": panel});
    }
    scenario
}

pub fn world(evidence: &Path, doc: &str) -> Value {
    let session = json!({"thread": "t", "name": "A", "process": {"pid": 0, "start": 0}});
    json!({"world": {"evidence": evidence, "record": {}, "sessions": {"s": session},
        "panels": {"main": {"rect": [0, 0, 800, 600]}}, "docs": {doc: {"panel": "main"}}}})
}

pub fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

pub fn packs(name: &str) -> Value {
    let dir = repo().join(format!("packs/{name}-1.0.0"));
    json!([{"id": format!("deepbuild/{name}"), "dir": dir}])
}

pub fn window(name: &str, mut scenario: Value) -> (image::RgbaImage, Value) {
    let dir = Store::new(name);
    let out = dir.0.join("screen.png");
    scenario["evidence"] = json!(dir.0.join("evidence"));
    let given = scenario.as_object_mut().expect("a scenario");
    given.entry("sessions").or_insert_with(alpha);
    given.entry("processes").or_insert_with(
        || json!([{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}]),
    );
    scenario["out"] = json!(out);
    let answer = answer(deep_show("screen").current_dir(repo()), &scenario);
    assert_eq!(answer["ok"], json!(true), "{answer}");
    let picture = image::open(&out).expect("the window's PNG").to_rgba8();
    (picture, answer)
}

pub fn canvas(lines: &[Value]) -> Vec<Value> {
    answers(&mut deep_show("canvas"), lines)
}

pub fn kinds(name: &str) -> Value {
    let dir = temp(name);
    let status = deep_show("kinds")
        .arg("--dump")
        .arg(&dir)
        .status()
        .expect("deep-show starts");
    assert!(status.success());
    let file = std::fs::read_dir(&dir)
        .expect("the dump folder")
        .next()
        .expect("one dump")
        .expect("an entry")
        .path();
    let dump = serde_json::from_slice(&std::fs::read(file).expect("the dump")).expect("JSON");
    let _ = std::fs::remove_dir_all(&dir);
    dump
}

pub fn temp(name: &str) -> PathBuf {
    std::env::temp_dir().join(format!("deep-show-{name}-{}", std::process::id()))
}

pub fn root(name: &str) -> PathBuf {
    let root = temp(name);
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("evidence")).expect("the root");
    root
}

pub fn lamp(size: [u32; 2]) -> Value {
    json!({"format": 1, "profile": "figure", "title": "Lamp", "description": "A lamp you tap.",
        "size": size, "camera": "cam",
        "requires": {"modules": {"scene3d": "^1", "motion": "^1", "input": "^1"}},
        "transport": {"span": "10s", "frame_rate": [60, 1]},
        "controls": {"lit": {"kind": "toggle", "class": "document", "label": "Tap the lamp",
            "role": "switch", "default": false, "targets": {"lamp": "lamp"}}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "cam", "order": "a0",
                "params": {"projection": "orthographic", "target": [0, 0, 0],
                    "orbit": {"azimuth": 0, "elevation": 0, "distance": 10}, "view_width": 8}},
            "lamp": {"id": "lamp", "kind": "mark.box@1", "name": "lamp", "order": "a1",
                "params": {"size": [2, 2, 2]}, "at": {"pos": [0, 0, 0]}}}})
}

pub fn put(store: &Path, bytes: &[u8]) -> String {
    let sha = format!("{:x}", Sha256::digest(bytes));
    let dir = store.join(&sha[..2]);
    std::fs::create_dir_all(&dir).expect("the store's folder");
    std::fs::write(dir.join(&sha[2..]), bytes).expect("the file is kept");
    sha
}

pub fn stamp_pack(store: &Path) -> Value {
    let dir = store.join("stamp-1.0.0");
    std::fs::create_dir_all(&dir).expect("the pack's folder");
    let asset = json!({"type": "asset", "default": format!("sha256:{}", "0".repeat(64)), "about": "a file"});
    let words = json!({"type": "text", "default": "", "about": "words"});
    let recipe = json!({"id": "stamp.mark", "version": "1.0", "title": "Mark", "license": "Apache-2.0",
        "author": "deep-show's tests", "description": "One square.",
        "inputs": {"label": asset, "raw": asset, "picture": asset, "title": words, "digest": words},
        "steps": {"block": {"op": "mark", "kind": "rect@1", "at": {"pos": [0, 0, 0]},
            "params": {"box": [0, 0, 20, 20], "paint": {"fill": {"role": "accent"}}}}},
        "outputs": {"parts": ["block"]}});
    let pack = json!({"name": "stamp", "version": "1.0.0", "license": "Apache-2.0", "description": "A test's pack.",
        "requires": {"core": ">=0.0.0", "modules": {"marks2d": ">=0.0.0"}},
        "recipes": {"stamp.mark@1": "mark.json"}});
    for (name, text) in [("pack.json", pack), ("mark.json", recipe)] {
        std::fs::write(dir.join(name), text.to_string()).expect("written");
    }
    json!({"id": "acme/stamp", "dir": dir})
}

pub fn kept(store: &Path, sha: &str) -> Vec<u8> {
    std::fs::read(store.join(&sha[..2]).join(&sha[2..]))
        .unwrap_or_else(|e| panic!("the store holds {sha}: {e}"))
}

pub fn scene(store: &Path, presented: &Value) -> Value {
    let sha = (presented["layers"].as_array().into_iter().flatten())
        .find_map(|l| l["scene"].as_str())
        .unwrap_or_else(|| panic!("a 3D layer names its scene: {presented}"));
    serde_json::from_slice(&kept(store, sha)).expect("a JSON scene")
}

pub fn frame_hash(answer: &Value, i: usize) -> &str {
    let reply = &answer["replies"][i];
    reply["snapshots"][0]["sha256"]
        .as_str()
        .unwrap_or_else(|| panic!("reply {i} draws a frame: {reply}"))
}

pub fn picture(store: &Path, sha: &str) -> image::DynamicImage {
    image::load_from_memory(&kept(store, sha)).expect("a PNG")
}

pub fn around(picture: &image::RgbaImage, inked: impl Fn(&image::Rgba<u8>) -> bool) -> [f64; 4] {
    let [mut x0, mut y0, mut x1, mut y1] = [u32::MAX, u32::MAX, 0, 0];
    for (x, y, _) in picture.enumerate_pixels().filter(|(.., p)| inked(p)) {
        (x0, y0) = (x0.min(x), y0.min(y));
        (x1, y1) = (x1.max(x + 1), y1.max(y + 1));
    }
    assert!(x0 < x1, "the picture shows no card");
    [x0, y0, x1, y1].map(f64::from)
}

pub fn lies_at(drawn: [f64; 4], place: [f64; 4]) -> bool {
    drawn.iter().zip(place).all(|(a, b)| (a - b).abs() <= 1.0)
}

pub fn ink(store: &Path, answer: &Value, i: usize) -> usize {
    let reply = &answer["replies"][i];
    assert_eq!(
        reply["outcome"], "presented",
        "reply {i} is presented: {reply}"
    );
    picture(store, frame_hash(answer, i))
        .to_rgb8()
        .pixels()
        .filter(|p| p.0.iter().all(|c| *c < 80))
        .count()
}

pub struct Store(pub PathBuf);

impl Store {
    pub fn new(name: &str) -> Store {
        let root = temp(name);
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).expect("the store");
        Store(root)
    }

    pub fn keep(&self, look: &Value) -> String {
        put(&self.0, look.to_string().as_bytes())
    }
}

impl Drop for Store {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

pub struct Side {
    child: Child,
    stdin: ChildStdin,
    lines: Lines<BufReader<ChildStdout>>,
}

impl Side {
    pub fn open(world: Value) -> Side {
        let mut child = started(&mut deep_show("canvas"));
        let stdin = child.stdin.take().expect("stdin");
        let lines = BufReader::new(child.stdout.take().expect("stdout")).lines();
        let mut side = Side {
            child,
            stdin,
            lines,
        };
        side.takes(world);
        side
    }

    pub fn takes(&mut self, world: Value) {
        let answer = self.line(json!({"world": world}));
        assert_eq!(answer["ok"], json!(true), "the world is taken");
    }

    pub fn line(&mut self, line: Value) -> Value {
        writeln!(self.stdin, "{line}").expect("written");
        serde_json::from_str(&self.lines.next().expect("an answer").expect("a line")).expect("JSON")
    }

    pub fn timed(&mut self, line: Value) -> (Value, f64) {
        let at = Instant::now();
        let answer = self.line(line);
        (answer, at.elapsed().as_secs_f64())
    }
}

impl Drop for Side {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

pub struct Served {
    pub serve: Option<Child>,
    pub to_serve: Option<ChildStdin>,
    replies: Receiver<String>,
}

impl Served {
    pub fn with_terminal_panel() -> Served {
        let mut serve = started(&mut deep_show("serve"));
        let to_serve = serve.stdin.take();
        let (lines, replies) = mpsc::channel();
        let out = serve.stdout.take().expect("stdout");
        std::thread::spawn(move || {
            for line in BufReader::new(out).lines().map_while(Result::ok) {
                let _ = lines.send(line);
            }
        });
        let mut served = Served {
            serve: Some(serve),
            to_serve,
            replies,
        };
        served
            .call(json!({"panels": {"term": {"rect": [0, 0, 960, 576]}}}), 20)
            .expect("setup");
        served
            .call(
                json!({"call": "install", "manifest": {"panels": {"term": {"raw_input": true,
                "tree": [{"id": "s", "component": "cells", "terminal": "T1"}]}}}}),
                20,
            )
            .expect("install");
        served
    }

    pub fn call(&mut self, c: Value, secs: u64) -> Option<Value> {
        writeln!(self.to_serve.as_mut()?, "{c}").ok()?;
        let line = self.replies.recv_timeout(Duration::from_secs(secs)).ok()?;
        serde_json::from_str(&line).ok()
    }

    pub fn open(&mut self, script: &str) -> Value {
        self.call(
            json!({"call": "terminal_open", "terminal": "T1", "panel": "term", "cols": 80, "rows": 24,
            "program": {"argv": ["/bin/sh", "-c", script]}}),
            20,
        )
        .expect("terminal_open")
    }
}

impl Drop for Served {
    fn drop(&mut self) {
        if let Some(serve) = self.serve.as_mut() {
            let _ = serve.kill();
            let _ = serve.wait();
        }
    }
}

pub fn exported_frames(
    run: &mut Command,
    root: &Path,
    doc: &str,
    document: Value,
    mut export: Value,
) -> Vec<PathBuf> {
    let out = root.join("frames");
    export["call"] = json!("export");
    export["doc"] = json!(doc);
    export["out"] = json!(out);
    if export["video"].is_null() {
        export["video"] = json!({"codec": "png_seq"});
    }
    let scenario = json!({
        "evidence": root.join("evidence"),
        "sessions": alpha(),
        "processes": [{"pid": 1, "ppid": 0, "start": 0}, {"pid": 4100, "ppid": 1, "start": 1000}],
        "panels": {"main": {"rect": [0, 0, 320, 180]}},
        "docs": {doc: {"panel": "main"}},
        "calls": [
            {"call": "deep_show", "session": "sess-alpha", "doc": doc, "document": document, "include": ["issues"]},
            export,
        ],
    });
    let answer = answer(run, &scenario);
    let replies = &answer["replies"];
    assert_eq!(replies[0]["outcome"], "presented", "{}", replies[0]);
    assert_eq!(replies[1]["outcome"], "exported", "{}", replies[1]);
    let mut frames = walk(&out);
    frames.retain(|p| p.extension().is_some_and(|e| e == "png"));
    assert!(!frames.is_empty(), "the export wrote a PNG: {}", replies[1]);
    frames
}

pub fn walk(dir: &Path) -> Vec<PathBuf> {
    let mut found = Vec::new();
    for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let p = e.path();
        if p.is_dir() {
            found.extend(walk(&p));
        } else {
            found.push(p);
        }
    }
    found.sort();
    found
}

pub fn unhex(s: &str) -> Vec<u8> {
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&s[i..i + 2], 16).expect("hex"))
        .collect()
}

pub fn words(values: &[u32]) -> Vec<u8> {
    let mut bytes: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
    bytes.resize(bytes.len().next_multiple_of(8), 0);
    bytes
}

pub fn tone(level: f32) -> (Vec<u8>, Vec<u8>) {
    let pcm: Vec<u8> = (0..RATE / 2)
        .map(|i| level * (2.0 * std::f32::consts::PI * 440.0 * i as f32 / RATE as f32).sin())
        .flat_map(|x| x.to_le_bytes())
        .collect();
    let mut wav = Vec::new();
    wav.extend_from_slice(b"RIFF");
    wav.extend_from_slice(&(36 + pcm.len() as u32).to_le_bytes());
    wav.extend_from_slice(b"WAVEfmt ");
    wav.extend_from_slice(&16u32.to_le_bytes());
    wav.extend_from_slice(&3u16.to_le_bytes());
    wav.extend_from_slice(&1u16.to_le_bytes());
    wav.extend_from_slice(&RATE.to_le_bytes());
    wav.extend_from_slice(&(RATE * 4).to_le_bytes());
    wav.extend_from_slice(&4u16.to_le_bytes());
    wav.extend_from_slice(&32u16.to_le_bytes());
    wav.extend_from_slice(b"data");
    wav.extend_from_slice(&(pcm.len() as u32).to_le_bytes());
    wav.extend_from_slice(&pcm);
    (wav, pcm)
}
