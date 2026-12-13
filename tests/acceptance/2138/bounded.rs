use std::io::Read;
use std::process::{Command, Stdio};
use std::sync::mpsc::RecvTimeoutError;
use std::time::{Duration, Instant};

use deep_canvas_marks::data::{self, BoundRows, Decimate};
use deep_canvas_marks::scene::{Mark, Palette};
use deep_fonts as _;
use serde_json::{json, Map, Value};

const DEADLINE: Duration = Duration::from_secs(60);
const MEMORY_CAP: u64 = 2 * 1024 * 1024 * 1024;

fn resident_bytes(pid: u32) -> Option<u64> {
    let out = Command::new("ps")
        .args(["-o", "rss=", "-p", &pid.to_string()])
        .output()
        .ok()?;
    String::from_utf8_lossy(&out.stdout)
        .trim()
        .parse::<u64>()
        .ok()
        .map(|kb| kb * 1024)
}

fn child_passes_within_deadline_and_memory_cap(child: &str) -> Result<Duration, String> {
    let exe = std::env::current_exe().expect("the test binary's own path");
    let mut run = Command::new(exe)
        .args(["--ignored", "--exact", child, "--nocapture", "--test-threads=1"])
        .env("RUST_BACKTRACE", "0")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .expect("the child test binary starts");
    let mut stderr = run.stderr.take().expect("the child's stderr");
    let (closed, closes) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let mut s = String::new();
        let _ = stderr.read_to_string(&mut s);
        let _ = closed.send(s);
    });
    let began = Instant::now();
    loop {
        match closes.recv_timeout(Duration::from_millis(20)) {
            Ok(said) => {
                let status = run.wait().expect("the child can be waited on");
                let lines: Vec<&str> = said.lines().collect();
                let tail = lines[lines.len().saturating_sub(12)..].join("\n");
                return if status.success() {
                    Ok(began.elapsed())
                } else {
                    Err(format!("the child ended {status} after {:?}:\n{tail}", began.elapsed()))
                };
            }
            Err(RecvTimeoutError::Disconnected) => panic!("the child's stderr reader ended without its text"),
            Err(RecvTimeoutError::Timeout) => {}
        }
        let resident = resident_bytes(run.id()).unwrap_or(0);
        let stop = if began.elapsed() > DEADLINE {
            Some(format!("still running after {DEADLINE:?}"))
        } else if resident > MEMORY_CAP {
            Some(format!("holding {resident} bytes, past the {MEMORY_CAP}-byte cap, after {:?}", began.elapsed()))
        } else {
            None
        };
        if let Some(why) = stop {
            let _ = run.kill();
            let _ = run.wait();
            return Err(format!("the child was stopped: {why}"));
        }
    }
}

fn f64_column(values: &[f64]) -> Value {
    let bytes: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
    json!({"dtype": "f64", "len": values.len(), "data": deep_canvas::base64::encode(&bytes)})
}

fn i64_column(values: &[i64]) -> Value {
    let bytes: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
    json!({"dtype": "i64", "len": values.len(), "data": deep_canvas::base64::encode(&bytes)})
}

fn board(items: Value) -> Value {
    json!({"format": 1, "profile": "board", "title": "Marks", "description": "d", "size": [640, 320],
           "layers": {"main": {"writer": "agent:t", "title": "Main", "order": "a0"}},
           "items": items})
}

fn text_set_of_four_billion_rows() -> Value {
    board(json!({"big": {"id": "big", "kind": "marks@1", "layer": "main", "name": "Big", "order": "a0",
        "params": {"mark": "text", "n": 4_000_000_000u64, "encode": {"text": "7"}}}}))
}

fn line_set(dash: [f64; 2], length: f64) -> (String, Value) {
    let item = json!({"id": "line", "kind": "marks@1", "layer": "main", "name": "Line", "order": "a0",
        "params": {"mark": "path", "n": 2,
            "columns": {"x": f64_column(&[10.0, 10.0 + length]), "y": f64_column(&[100.0, 100.0])},
            "encode": {"x": {"column": "x"}, "y": {"column": "y"}},
            "paint": {"stroke": {"role": "ink", "width": 2, "dash": dash}}}});
    ("line".to_string(), item)
}

fn ink_palette() -> Palette {
    [
        ("ground".to_string(), [255, 255, 255]),
        ("ink".to_string(), [0, 0, 0]),
    ]
    .into()
}

fn built_line_set(dash: [f64; 2], length: f64) -> Result<Vec<Mark>, (String, String)> {
    let (id, item) = line_set(dash, length);
    let items = Map::from_iter([(id.clone(), item.clone())]);
    data::mark_set(&id, &item, &items, &ink_palette(), [0.0, 0.0], &BoundRows::new())
        .map(|d| d.marks)
        .map_err(|r| (r.code.to_string(), r.path))
}

fn dashes_drawn(marks: &[Mark]) -> usize {
    marks
        .iter()
        .map(|m| match m {
            Mark::Path { d, .. } => d.matches('M').count(),
            _ => 0,
        })
        .sum()
}

#[test]
#[ignore = "run by criterion 1's test in a child process under a deadline and a memory cap"]
fn child_numbers_check_of_a_four_billion_row_text_set() {
    let doc = text_set_of_four_billion_rows();
    let doc = doc.as_object().unwrap();
    let (shown, _) = deep_canvas_marks::check::numbers(doc);
    let rows_of_set = shown.iter().filter(|n| n["item"] == "big").count();
    assert_eq!(rows_of_set, 0, "the numbers check lists {rows_of_set} rows of the set past the row limit");
    let def = deep_canvas_marks::look::shipped("clean").expect("the clean look ships");
    let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    let look = deep_canvas_marks::look::resolve(&def, &bundled).expect("the clean look resolves");
    let issues = deep_canvas_marks::check::check(doc, &look, None);
    assert!(
        issues.iter().any(|i| i.code == "out_of_range" && (i.ids.iter().any(|x| x == "big") || i.path.starts_with("items/big"))),
        "the marks check names the set out_of_range: {:?}",
        issues.iter().map(|i| (i.code, i.path.clone(), i.ids.clone())).collect::<Vec<_>>()
    );
}

#[test]
fn ac1_the_numbers_check_returns_at_once_with_no_row_of_a_text_set_of_four_billion_rows() {
    let ran = child_passes_within_deadline_and_memory_cap("child_numbers_check_of_a_four_billion_row_text_set");
    assert!(ran.is_ok(), "criterion 1: {}", ran.unwrap_err());
}

#[test]
#[ignore = "run by criterion 2's test in a child process under a deadline and a memory cap"]
fn child_decimates_a_series_with_a_box_1e13_wide() {
    let series = json!({"id": "s", "kind": "series@1", "params": {
        "t": i64_column(&[0, 10, 20]), "v": f64_column(&[1.0, 3.0, 2.0]), "box": [0, 0, 1e13, 60]}});
    match data::decimated("s", &series, Decimate::M4) {
        Ok(d) => panic!("the series decimated into {} columns", d.columns.len()),
        Err(r) => {
            assert_eq!(r.code, "bad_doc", "refused at {}", r.path);
            assert_eq!(r.path, "items/s/params/box");
        }
    }
}

#[test]
fn ac2_a_series_whose_box_is_1e13_wide_is_refused_bad_doc_naming_the_box() {
    let ran = child_passes_within_deadline_and_memory_cap("child_decimates_a_series_with_a_box_1e13_wide");
    assert!(ran.is_ok(), "criterion 2: {}", ran.unwrap_err());
}

#[test]
#[ignore = "run by criterion 3's test in a child process under a deadline and a memory cap"]
fn child_builds_a_500_u_line_set_dashed_one_millionth_on_and_off() {
    let marks = built_line_set([6.0, 4.0], 480.0).expect("a 480 u set dashed 6 on 4 off builds");
    assert_eq!(dashes_drawn(&marks), 48, "a 480 u set dashed 6 on 4 off draws 48 dashes");
    match built_line_set([1e-6, 1e-6], 500.0) {
        Ok(marks) => panic!("the set built {} marks", marks.len()),
        Err((code, path)) => {
            assert_eq!(code, "out_of_range", "refused at {path}");
            assert_eq!(path, "items/line/params/paint/stroke/dash");
        }
    }
}

#[test]
fn ac3_a_500_u_line_set_with_dash_1e_minus_6_is_refused_out_of_range_and_6_on_4_off_over_480_u_draws_48_dashes() {
    let ran = child_passes_within_deadline_and_memory_cap("child_builds_a_500_u_line_set_dashed_one_millionth_on_and_off");
    assert!(ran.is_ok(), "criterion 3: {}", ran.unwrap_err());
}
