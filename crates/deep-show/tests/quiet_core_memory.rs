#![cfg(target_os = "macos")]

use std::io::{BufRead, BufReader, Lines, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const SESSION: &str = "sess-alpha";
const BALL: &str = "01JC0121000000000000000001";
const PRINT: &str = "01JC0121000000000000000002";
const SIZE: [u64; 2] = [1920, 1440];
const TARGETS_PER_PIXEL: u64 = 80;
const ONE_IMAGE_PER_PIXEL: u64 = 4;

struct Core {
    evidence: PathBuf,
    child: Child,
    stdin: ChildStdin,
    lines: Lines<BufReader<ChildStdout>>,
}

impl Core {
    fn open() -> Core {
        let folder = format!("deep-show-quiet-{}", std::process::id());
        let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
            .arg("canvas")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .expect("deep-show starts");
        let stdin = child.stdin.take().expect("stdin");
        let lines = BufReader::new(child.stdout.take().expect("stdout")).lines();
        let evidence = std::env::temp_dir().join(folder);
        let mut core = Core {
            evidence,
            child,
            stdin,
            lines,
        };
        let world = json!({"world": {
            "evidence": core.evidence,
            "sessions": {SESSION: {"thread": SESSION, "name": "Alpha", "process": {"pid": 0, "start": 0}}},
            "record": {},
            "panels": {"main": {"rect": [0, 0, 800, 600]}},
            "docs": {BALL: {"panel": "main"}, PRINT: {"panel": "main"}},
        }});
        assert_eq!(core.line(world)["ok"], json!(true), "the world is taken");
        core
    }

    fn line(&mut self, line: Value) -> Value {
        writeln!(self.stdin, "{line}").expect("written");
        let answer = self.lines.next().expect("an answer").expect("a line");
        serde_json::from_str(&answer).expect("JSON")
    }

    fn pictures(&mut self, call: Value) -> Vec<Value> {
        let reply = self.line(json!({"call": call}))["reply"].take();
        let snapshots = reply["snapshots"].as_array();
        let snapshots = snapshots.unwrap_or_else(|| panic!("a picture is drawn: {reply}"));
        snapshots.iter().map(|s| s["sha256"].clone()).collect()
    }

    fn shown(&mut self, doc: &str, document: &Value) -> Vec<Value> {
        self.pictures(
            json!({"call": "deep_show", "session": SESSION, "doc": doc, "document": document,
            "t": "0s", "size": SIZE, "include": ["pixels"]}),
        )
    }

    fn framed(&mut self, doc: &str) -> Value {
        let call = json!({"call": "frames", "doc": doc, "count": 1, "pixels": true});
        let reply = self.line(json!({"call": call}))["reply"].take();
        let hash = &reply["frames"][0]["pixel_hash"];
        assert!(hash.is_string(), "a frame is drawn: {reply}");
        hash.clone()
    }

    fn exported_with_a_matte(&mut self) -> Value {
        let out = self.evidence.join("ball.exr");
        let call = json!({"call": "export", "doc": BALL, "out": out, "size": SIZE,
            "range": {"still": {"t": "0s"}}, "video": {"codec": "exr"},
            "mattes": [{"name": "ball", "items": ["ball"]}]});
        let reply = self.line(json!({"call": call}))["reply"].take();
        assert_eq!(reply["outcome"], json!("exported"), "{reply}");
        json!(Sha256::digest(std::fs::read(out).expect("the file")).to_vec())
    }

    fn ball_drawn_back(&mut self) -> Vec<Value> {
        self.pictures(
            json!({"call": "render_back", "session": SESSION, "doc": BALL, "t": 0,
            "rev": 1, "size": SIZE}),
        )
    }

    fn gpu_bytes(&mut self) -> u64 {
        let reading = self.line(json!({"call": {"call": "footprint"}}));
        let device = reading["reply"]["reading"]["device"].as_u64();
        device.unwrap_or_else(|| panic!("the GPU says what it holds: {reading}"))
    }

    fn at_rest_under(&mut self, bytes: u64) -> u64 {
        let limit = Instant::now() + Duration::from_secs(30);
        let mut held = self.gpu_bytes();
        while held >= bytes && Instant::now() < limit {
            held = self.gpu_bytes();
        }
        assert!(held < bytes, "{held} bytes held at rest, not under {bytes}");
        held
    }
}

impl Drop for Core {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        let _ = std::fs::remove_dir_all(&self.evidence);
    }
}

fn ball() -> Value {
    json!({
        "format": 1, "profile": "scene", "title": "A ball", "description": "A ball on its own.",
        "size": SIZE, "camera": "cam", "requires": {"modules": {"scene3d": "^1"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                    "params": {"projection": "perspective", "position": [0, 0, 4],
                               "target": [0, 0, 0], "fov": 40}},
            "ball": {"id": "ball", "kind": "mark.sphere@1", "name": "Ball", "order": "a1",
                     "params": {"size": [2, 2, 2], "paint": {"fill": {"role": "ink"}}}},
        },
    })
}

fn print(evidence: &Path) -> Value {
    let pack = include_str!("../../../packs/print-1.0.0/pack.json");
    let pack: Value = serde_json::from_str(pack).expect("the print pack");
    let look = pack["looks"]["print.relief_cut"].to_string();
    let sha: String = (Sha256::digest(&look).iter())
        .map(|b| format!("{b:02x}"))
        .collect();
    let folder = evidence.join(&sha[..2]);
    std::fs::create_dir_all(&folder).expect("the store's folder");
    std::fs::write(folder.join(&sha[2..]), look).expect("the look is kept");
    let license = json!({"id": "Apache-2.0", "terms": "Apache License, version 2.0.",
        "shareable": true, "credit": "Made by deep-show's tests."});
    json!({
        "format": 1, "profile": "figure", "title": "A print",
        "description": "Two blocks printed on paper.", "size": SIZE,
        "look": {"asset": "relief@1", "theme": "light"},
        "assets": {"relief": {"sha256": sha, "license": license}},
        "items": {
            "sky": {"id": "sky", "kind": "rect@1", "name": "Sky", "order": "a0",
                    "params": {"box": [200, 200, 1200, 800], "paint": {"fill": {"role": "accent"}}}},
            "hill": {"id": "hill", "kind": "rect@1", "name": "Hill", "order": "a1",
                     "params": {"box": [700, 700, 1000, 500], "paint": {"fill": {"role": "ink"}}}},
        },
    })
}

#[test]
fn a_core_with_nothing_to_draw_gives_its_images_memory_back_and_draws_the_same_pictures_again() {
    let mut core = Core::open();
    let pixels = SIZE[0] * SIZE[1];
    core.shown(BALL, &ball());
    core.ball_drawn_back();
    let rested = core.at_rest_under(pixels * TARGETS_PER_PIXEL);

    let print = print(&core.evidence);
    let printed = core.shown(PRINT, &print);
    assert_eq!(
        printed.len(),
        2,
        "the GPU prints it beside the CPU's picture"
    );
    let framed = core.framed(PRINT);
    let ball = core.ball_drawn_back();
    let matted = core.exported_with_a_matte();
    core.at_rest_under(rested + pixels * ONE_IMAGE_PER_PIXEL);

    assert_eq!(core.shown(PRINT, &print), printed);
    assert_eq!(core.framed(PRINT), framed);
    assert_eq!(core.ball_drawn_back(), ball);
    assert_eq!(core.exported_with_a_matte(), matted);
}
