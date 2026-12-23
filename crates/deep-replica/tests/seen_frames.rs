#![cfg(target_os = "macos")]
use std::io::{BufRead, BufReader, Cursor, Write};
use std::process::{Command, Stdio};

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use image::RgbaImage;
use serde_json::{json, Value};

const STEP: i64 = 11_760_000;

struct Piece {
    document: Value,
    rules: &'static [u8],
}

fn stored(text: &str) -> Value {
    let mut document: Value = serde_json::from_str(text).unwrap();
    document["layers"] = json!({"main": {"order": "a0", "writer": "you", "title": "Main"}});
    for item in document["items"].as_object_mut().unwrap().values_mut() {
        item["layer"] = json!("main");
    }
    document
}

fn maze() -> Piece {
    let text = include_str!("../../deep-show/gallery/marks2d_02_maze.json");
    Piece {
        document: stored(text),
        rules: include_bytes!("../../deep-show/gallery/marks2d_02_maze.wasm"),
    }
}

fn ferry() -> Piece {
    let text = include_str!("../../deep-show/gallery/physics_01_ferry.json");
    Piece {
        document: stored(text),
        rules: include_bytes!("../../deep-show/gallery/physics_01_ferry.wasm"),
    }
}

fn played(piece: Piece, run: Value) -> Value {
    let test = std::thread::current().name().unwrap().to_owned();
    let out = std::env::temp_dir().join(format!("deep-drive-{}-{test}", std::process::id()));
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-drive"))
        .arg("--out")
        .arg(&out)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-drive starts");
    let mut stdin = child.stdin.take().unwrap();
    let mut stdout = BufReader::new(child.stdout.take().unwrap());
    let mut read = || {
        let mut line = String::new();
        stdout.read_line(&mut line).unwrap();
        serde_json::from_str::<Value>(&line).unwrap()
    };
    assert_eq!(read()["ready"], true);
    let program = piece.document["assets"]["game_program"]["sha256"].clone();
    let mut call = json!({"call": "play", "document": piece.document, "seed": 7, "values": [],
        "frames": [], "assets": {program.as_str().unwrap(): B64.encode(piece.rules)}});
    let given = call.as_object_mut().unwrap();
    given.extend(run.as_object().unwrap().clone());
    writeln!(stdin, "{call}").unwrap();
    let reply = read();
    let _ = child.kill();
    let _ = child.wait();
    let _ = std::fs::remove_dir_all(&out);
    reply
}

fn seen(reply: &Value) -> &[Value] {
    let seen = reply["seen"].as_array();
    seen.unwrap_or_else(|| panic!("{reply}"))
}

fn picture(seen: &Value) -> RgbaImage {
    let png = B64.decode(seen["png"].as_str().unwrap()).unwrap();
    image::load(Cursor::new(png), image::ImageFormat::Png)
        .unwrap()
        .to_rgba8()
}

fn pressed(control: &str, step: i64) -> Value {
    json!([{"t": step * STEP, "seq": 0, "control": control, "value": 1, "writer": "you"}])
}

fn assert_the_walker_moves_along_the_corridor(piece: Piece) -> Value {
    let run = json!({"span": {"steps": 20}, "track": pressed("right", 5), "sees": [2, 12]});
    let reply = played(piece, run);
    let steps: Vec<Value> = seen(&reply).iter().map(|s| s["step"].clone()).collect();
    assert_eq!(steps, [2, 12]);
    let pictures: Vec<RgbaImage> = seen(&reply).iter().map(picture).collect();
    assert_eq!(pictures[0].dimensions(), (320, 180));
    let [first_cell, second_cell] = [(40, 42), (88, 42)];
    let at = |i: usize, (x, y): (u32, u32)| pictures[i].get_pixel(x, y).0;
    assert_eq!(at(0, first_cell), at(1, second_cell), "the walker moved");
    assert_eq!(at(0, second_cell), at(1, first_cell), "along the corridor");
    assert_ne!(at(0, first_cell), at(0, second_cell), "in its own color");
    reply
}

#[test]
fn a_seen_frame_draws_the_walker_where_the_cameras_picture_has_it_at_that_step() {
    let reply = assert_the_walker_moves_along_the_corridor(maze());
    let machine = &seen(&reply)[0]["machine"];
    for told in ["gpu", "gpu_cores", "os", "wgpu", "naga", "backend", "build"] {
        assert!(!machine[told].is_null(), "{told}: {machine}");
    }
}

#[test]
fn a_run_past_the_pieces_own_span_is_seen_as_it_stands_and_not_as_the_piece_ended() {
    let mut piece = maze();
    piece.document["transport"]["span"] = json!("6f");
    assert_the_walker_moves_along_the_corridor(piece);
}

#[test]
fn a_seen_frame_of_a_3d_piece_draws_its_worlds_at_that_step_on_the_gpu() {
    let run = json!({"span": {"steps": 160}, "track": pressed("drop", 5), "sees": [2, 150]});
    let reply = played(ferry(), run);
    assert_eq!(seen(&reply)[0]["machine"]["backend"], "wgpu-metal");
    let pictures: Vec<RgbaImage> = seen(&reply).iter().map(picture).collect();
    let red = |i: usize, (x, y): (u32, u32)| {
        let [r, g, b, _] = pictures[i].get_pixel(x, y).0.map(i32::from);
        r > g + 40 && r > b + 40
    };
    let [near_bank, far_bank, crane_hook] = [(53, 138), (267, 138), (160, 26)];
    assert!(red(0, near_bank) && !red(0, far_bank), "the ferry sets out");
    assert!(red(1, far_bank) && !red(1, near_bank), "and has crossed");
    assert!(red(0, crane_hook) && !red(1, crane_hook), "the crate fell");
}

#[test]
fn a_larger_pieces_seen_frame_is_its_whole_view_at_512_px_on_the_long_side() {
    let mut piece = maze();
    piece.document["size"] = json!([1280, 720]);
    let reply = played(piece, json!({"span": {"steps": 3}, "sees": [2]}));
    let drawn = picture(&seen(&reply)[0]);
    assert_eq!(drawn.dimensions(), (512, 288));
    let at = |x: u32, y: u32| drawn.get_pixel(x * 512 / 320, y * 512 / 320).0;
    let [walker, corridor, last_cell, wall] = [at(40, 42), at(88, 42), at(280, 130), at(230, 100)];
    assert_ne!(walker, corridor, "the walker stands on the first cell");
    assert_eq!(last_cell, corridor, "the far end of the corridor is drawn");
    assert_ne!(last_cell, wall, "beside the wall");
}

fn refusal(piece: Piece, run: Value) -> String {
    let reply = played(piece, run);
    assert_eq!(reply["error"]["code"], "refused", "{reply}");
    reply["error"]["message"].as_str().unwrap().to_owned()
}

#[test]
fn a_piece_with_no_camera_and_a_play_from_a_save_are_refused_before_a_step() {
    let bot = json!({"model": {"provider": "stand-in@1", "sees": "frame"}});
    let run = |from: Value| json!({"span": {"steps": 0}, "bot": bot, "from": from});
    let mut piece = maze();
    let items = piece.document["items"].as_object_mut().unwrap();
    items.remove("cam");
    let why = refusal(piece, run(Value::Null));
    assert!(why.contains("no camera"), "{why}");
    let why = refusal(maze(), run(json!({"save": "0".repeat(64)})));
    assert!(why.contains("starts from a save"), "{why}");
}

#[test]
fn a_frame_the_canvas_refuses_to_draw_is_refused_with_its_reason_and_never_shown_blank() {
    let mut piece = maze();
    piece.document["items"]["walker"]["layer"] = json!("unlisted");
    let why = refusal(piece, json!({"span": {"steps": 3}, "sees": [2]}));
    assert!(why.contains("items/walker/layer"), "{why}");
}
