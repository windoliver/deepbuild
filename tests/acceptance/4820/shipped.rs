use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

use serde_json::{json, Value};

const AC3: &str = "AC3 #4820.dc346058";
const PLANTED: &str = "keeps_unread_depth";
const PLANTED_PASS: &str = "planted.keeps_unread_depth";
const PLANTED_TARGET: &str = "planted.depth";
const LIMIT: Duration = Duration::from_secs(600);

struct Folder(PathBuf);

impl Folder {
    fn new(name: &str) -> Folder {
        let dir = std::env::temp_dir().join(format!("deep-4820-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("the test's folder");
        Folder(dir)
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn kept_targets_on_noop(planted: Option<&str>) -> Value {
    let out = Folder::new(planted.unwrap_or("shipped"));
    let mut args = vec!["run", "--backend", "noop"];
    if let Some(p) = planted {
        args.extend(["--planted", p]);
    }
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .args(&args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu starts");
    let scenario = json!({"out": out.0, "calls": [{"call": "kept_targets"}]});
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("the scenario is written");
    let stdout = child.stdout.take().expect("stdout");
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let mut line = String::new();
        let read = BufReader::new(stdout).read_line(&mut line);
        let _ = tx.send(read.map(|_| line));
    });
    let answer = rx.recv_timeout(LIMIT);
    let _ = child.kill();
    let status = child.wait();
    let line = match answer {
        Ok(Ok(line)) if !line.trim().is_empty() => line,
        _ => panic!("{AC3}: deep-gpu {args:?} gave no answer to kept_targets ({status:?})"),
    };
    let answer: Value = serde_json::from_str(&line)
        .unwrap_or_else(|e| panic!("{AC3}: deep-gpu's answer isn't one JSON line ({e}): {line}"));
    let reply = answer["replies"][0].clone();
    assert!(
        reply.is_object() && reply.get("code").is_none(),
        "{AC3}: deep-gpu {args:?} answers the kept_targets call, refusing nothing: {answer}"
    );
    reply
}

fn frames(reply: &Value) -> Vec<Value> {
    let frames = reply["frames"].as_array().cloned().unwrap_or_default();
    assert!(
        !frames.is_empty(),
        "{AC3}: kept_targets walks at least one frame with every shipped pass on: {reply}"
    );
    frames
}

fn unread_lines(frames: &[Value]) -> Vec<String> {
    frames
        .iter()
        .flat_map(|f| {
            let frame = f["frame"].as_str().unwrap_or("?").to_string();
            f["unread"]
                .as_array()
                .unwrap_or_else(|| panic!("{AC3}: frame `{frame}` lists what it keeps unread: {f}"))
                .iter()
                .map(move |l| format!("{frame}: {}", l.as_str().unwrap_or_default()))
                .collect::<Vec<_>>()
        })
        .collect()
}

fn passes_keeping(frames: &[Value], target: &str) -> Vec<String> {
    frames
        .iter()
        .flat_map(|f| f["passes"].as_array().cloned().unwrap_or_default())
        .filter(|p| {
            p["keeps"]
                .as_array()
                .is_some_and(|k| k.iter().any(|k| k["target"] == json!(target)))
        })
        .filter_map(|p| p["name"].as_str().map(str::to_string))
        .collect()
}

fn pass_names(frames: &[Value]) -> Vec<String> {
    frames
        .iter()
        .flat_map(|f| f["passes"].as_array().cloned().unwrap_or_default())
        .filter_map(|p| p["name"].as_str().map(str::to_string))
        .collect()
}

#[test]
fn ac3_dc346058_with_every_shipped_pass_on_no_pass_of_a_frame_keeps_a_target_nothing_reads() {
    let reply = kept_targets_on_noop(None);
    let frames = frames(&reply);
    let names = pass_names(&frames);
    assert!(
        names.iter().any(|n| n == deep_scene3d_render::SHADOW_PASS),
        "{AC3}: the walked frames have every shipped pass on, the scene's shadow map `{}` among them: {names:?}",
        deep_scene3d_render::SHADOW_PASS
    );
    let depth_keepers = passes_keeping(&frames, "depth");
    assert!(
        !depth_keepers.is_empty(),
        "{AC3}: a frame's own depth is read by later passes, so a pass declares it kept: {reply}"
    );
    let unread = unread_lines(&frames);
    assert!(
        unread.is_empty(),
        "{AC3}: no pass keeps a target nothing later reads; the check named {unread:#?}"
    );
}

#[test]
fn ac3_dc346058_a_planted_pass_in_the_shipped_frame_keeping_a_depth_nothing_reads_is_named() {
    let reply = kept_targets_on_noop(Some(PLANTED));
    let frames = frames(&reply);
    let unread = unread_lines(&frames);
    assert!(
        unread
            .iter()
            .any(|l| l.contains(PLANTED_PASS) && l.contains(PLANTED_TARGET)),
        "{AC3}: with --planted {PLANTED}, the check names `{PLANTED_PASS}` and its kept `{PLANTED_TARGET}`; it named {unread:#?}"
    );
}
