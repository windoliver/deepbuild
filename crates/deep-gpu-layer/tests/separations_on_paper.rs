#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const INK: [u8; 3] = [0x28, 0xaa, 0xe6];
const SHEET: [u32; 4] = [80, 50, 160, 100];
const OFFSET: u32 = 3;

fn doc() -> Value {
    json!({
        "format": 1, "id": "separations-on-paper", "profile": "figure",
        "title": "One ink on paper",
        "description": "A sheet of one ink, printed as a separation over a look's paper.",
        "size": [320, 200], "seed": 7, "transport": {"span": "1s"},
        "requires": {"modules": {"effects": "^1"}}, "budget": {"class": "figure"},
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a1"}},
        "items": {
            "sheet": {"id": "sheet", "kind": "rect@1", "layer": "main", "name": "sheet", "order": "b0",
                "params": {"box": SHEET, "paint": {"fill": {"role": "cyan"}}}},
        },
    })
}

fn look_on_paper() -> Value {
    let mut look = deep_canvas_marks::look::shipped("clean").expect("the clean look");
    look["palette"]["cyan_ink"] = json!("#28aae6");
    look["roles"]["cyan"] = json!("cyan_ink");
    look["palette"]["cream_stock"] = json!("#f4ecd8");
    look["roles"]["stock"] = json!("cream_stock");
    look["ground"] = json!({"kind": "paper", "params": {"role": "stock", "seed": "document", "anchor": "frame"}});
    look["separations"] = json!([{
        "role": "cyan", "halftone": "solid", "offset": [OFFSET, 0], "order": 0,
        "overprint": "multiply", "anchor": "plate",
    }]);
    look
}

fn folder() -> PathBuf {
    let dir =
        std::env::temp_dir().join(format!("deep-separations-on-paper-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    dir
}

fn first_frame(dir: &Path, look: &Value) -> deep_pixels::RgbaImage {
    let call = json!({"call": "film2d", "doc": doc(), "look": look, "fps": 4, "frames": 1, "capture": [0]});
    let line = json!({"out": dir, "calls": [call]}).to_string();
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    writeln!(child.stdin.take().expect("stdin"), "{line}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let text = String::from_utf8_lossy(&out.stdout);
    let answer: Value = serde_json::from_str(text.lines().last().expect("an answer"))
        .unwrap_or_else(|e| panic!("the answer is JSON ({e}): {text}"));
    assert_eq!(
        answer["ok"], true,
        "deep-gpu accepted the scenario: {answer}"
    );
    let reply = &answer["replies"][0];
    let name = reply["frames"][0]["final"]
        .as_str()
        .unwrap_or_else(|| panic!("a captured frame: {reply}"));
    deep_pixels::open(dir.join(format!("{name}.png")))
        .expect("the frame's PNG")
        .to_rgba8()
}

fn within_one(got: [u8; 3], want: [u8; 3]) -> bool {
    (0..3).all(|c| got[c].abs_diff(want[c]) <= 1)
}

fn rgb(frame: &deep_pixels::RgbaImage, x: u32, y: u32) -> [u8; 3] {
    let p = frame.get_pixel(x, y).0;
    [p[0], p[1], p[2]]
}

#[test]
fn an_ink_separated_over_paper_prints_once_and_its_offset_uncovers_the_paper() {
    let dir = folder();
    let frame = first_frame(&dir, &look_on_paper());
    let _ = std::fs::remove_dir_all(&dir);
    let [x, y, w, h] = SHEET;
    let paper = rgb(&frame, 8, 8);
    let once = [0, 1, 2].map(|c| ((u32::from(paper[c]) * u32::from(INK[c]) + 127) / 255) as u8);
    let middle = rgb(&frame, x + w / 2, y + h / 2);
    assert!(
        within_one(middle, once),
        "the sheet's middle is its ink over the paper once, {once:?}: {middle:?}"
    );
    let uncovered = rgb(&frame, x + OFFSET / 2, y + h / 2);
    assert!(
        within_one(uncovered, paper),
        "the {OFFSET} px the offset uncovers show the paper {paper:?}: {uncovered:?}"
    );
    let added = rgb(&frame, x + w + OFFSET / 2, y + h / 2);
    assert!(
        within_one(added, once),
        "the {OFFSET} px the offset adds show the ink over the paper, {once:?}: {added:?}"
    );
}
