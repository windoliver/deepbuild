#![cfg(target_os = "macos")]
use std::{
    io::{BufRead, BufReader, Write},
    path::PathBuf,
    process::{Child, ChildStdin, ChildStdout, Command, Stdio},
};

use serde_json::{json, Value};

const RECORD: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/fixtures/quiet-busy.events.jsonl"
);
const CART: &str = "01MCBH59BR567E65G5ZMQVD50Y";
const SEARCH: &str = "01MCBH57D812FQ88XJ33AV9KCE";
const PUSH: &str = "01MCBW7YZCGYM6Y0BNSJM4QHVB";
const FLICKS_A_MS: u64 = 705_600;

struct App {
    child: Child,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
    folder: PathBuf,
    t: u64,
}

impl App {
    fn open(name: &str, record: &str, size: [u32; 2]) -> App {
        let folder = std::env::temp_dir().join(format!("deep-box-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        let home = folder.join("home");
        std::fs::create_dir_all(&home).unwrap();
        let mut child = Command::new(env!("CARGO_BIN_EXE_deep-drive"))
            .arg("--out")
            .arg(folder.join("out"))
            .env("HOME", &home)
            .env_remove("DEEP_HUB_ROOT")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .expect("deep-drive starts");
        let stdin = child.stdin.take().unwrap();
        let stdout = BufReader::new(child.stdout.take().unwrap());
        let mut app = App {
            child,
            stdin,
            stdout,
            folder,
            t: 0,
        };
        assert_eq!(app.read()["ready"], true);
        app.call(json!({"call": "launch", "launch":
            {"from": "fixture", "fixture": record, "size": size, "theme": "light"}}));
        app.wait(800);
        app
    }

    fn read(&mut self) -> Value {
        let mut line = String::new();
        self.stdout.read_line(&mut line).expect("a reply line");
        serde_json::from_str(&line).expect("a JSON reply")
    }

    fn call(&mut self, call: Value) -> Value {
        writeln!(self.stdin, "{call}").unwrap();
        let reply = self.read();
        assert_eq!(reply["ok"], true, "{call:.300}: {reply:.900}");
        self.t = reply["t"].as_u64().unwrap_or(self.t);
        reply
    }

    fn wait(&mut self, ms: u64) {
        let until = self.t + ms * FLICKS_A_MS;
        self.call(json!({"call": "wait_for", "wait_for": {"t": until}, "timeout": ms + 1000}));
    }

    fn visit(&mut self, address: &str) {
        self.call(json!({"call": "open", "open": {"address": address}}));
        self.wait(500);
    }

    fn act(&mut self, id: &str, act: Value) {
        self.call(json!({"call": "act", "locator": {"id": id}, "act": act}));
        self.wait(500);
    }

    fn write(&mut self, words: &str) {
        self.act("box-draft", json!({"kind": "set", "value": words}));
        self.wait(1000);
    }

    fn see(&mut self) -> Value {
        self.call(json!({"call": "see"}))
    }

    fn node(&mut self, id: &str) -> Option<Value> {
        fn find(node: &Value, id: &str) -> Option<Value> {
            if node["id"] == id {
                return Some(node.clone());
            }
            node["children"]
                .as_array()?
                .iter()
                .find_map(|n| find(n, id))
        }
        find(&self.see()["snapshot"]["tree"], id)
    }

    fn sent(&mut self, method: &str) -> Vec<Value> {
        let see = self.see();
        let calls = see["hub"].as_array().cloned().unwrap_or_default();
        calls
            .iter()
            .filter(|call| call["method"] == method)
            .map(|call| call["params"].clone())
            .collect()
    }
}

impl Drop for App {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        let _ = std::fs::remove_dir_all(&self.folder);
    }
}

fn session(id: &str) -> String {
    format!("session/{id}")
}

#[test]
fn write_to_it_sends_the_words_to_the_agent_that_was_right_clicked() {
    let mut app = App::open("write", RECORD, [1512, 982]);
    app.visit(&session(CART));
    app.act(
        &format!("session:{SEARCH}"),
        json!({"kind": "context_click"}),
    );
    app.act("context:Write to it", json!({"kind": "click"}));
    app.call(json!({"call": "act", "act": {"kind": "type", "text": "run the tests first"}}));
    app.wait(500);
    app.call(json!({"call": "act", "act": {"kind": "press", "keys": "enter"}}));
    app.wait(500);
    let to: Vec<Value> = app
        .sent("session.note")
        .iter()
        .map(|note| note["session"].clone())
        .collect();
    assert_eq!(to, [json!(SEARCH)]);
}

#[test]
fn later_on_an_agent_puts_off_the_question_it_waits_on() {
    let mut app = App::open("later", RECORD, [1512, 982]);
    app.act(&format!("session:{CART}"), json!({"kind": "context_click"}));
    app.act("context:Later", json!({"kind": "click"}));
    let put_off: Vec<Value> = app
        .sent("ask.later")
        .iter()
        .map(|later| later["ask"].clone())
        .collect();
    assert_eq!(put_off, [json!(format!("ask:{PUSH}"))]);
}

#[test]
fn words_written_for_one_agent_wait_with_it_while_another_is_open() {
    let mut app = App::open("drafts", RECORD, [1512, 982]);
    let held = |app: &mut App| app.node("box-draft").unwrap()["value"].clone();
    app.visit(&session(CART));
    app.write("use the new totals table");
    app.visit(&session(SEARCH));
    assert_eq!(held(&mut app), "", "on the other agent's page");
    app.write("index the titles too");
    app.visit(&session(CART));
    assert_eq!(held(&mut app), "use the new totals table");
    app.visit(&session(SEARCH));
    assert_eq!(held(&mut app), "index the titles too");
}

#[test]
fn a_request_that_ends_in_a_question_mark_starts_work_and_a_question_does_not() {
    let mut app = App::open("request", RECORD, [1512, 982]);
    app.visit("page/decided");
    let mut verb = |words: &str| {
        app.write(words);
        app.node("box-send").unwrap()["name"].clone()
    };
    let plain = verb("Add dark mode to the settings page");
    assert_ne!(plain, "Ask DeepBuild");
    for words in [
        "Can you add dark mode to the settings page?",
        "Could we show the cart total on every page?",
        "Please add dark mode to the settings page?",
    ] {
        assert_eq!(verb(words), plain, "{words}");
    }
    assert_eq!(verb("Which agent changed the cart?"), "Ask DeepBuild");
}

#[test]
fn an_empty_rules_page_says_so_in_one_sentence() {
    let mut app = App::open("rules", RECORD, [1512, 982]);
    app.visit("page/rules");
    let said = app.node("rules-count").expect("a line about the rules")["name"].clone();
    let said = said.as_str().unwrap();
    assert!(said.starts_with("No rules yet"), "{said}");
}

#[test]
fn the_terminal_tab_of_an_agent_that_runs_elsewhere_names_its_folder() {
    let mut app = App::open("terminal", RECORD, [1512, 982]);
    app.visit(&session(SEARCH));
    app.act("session-terminal", json!({"kind": "click"}));
    assert_eq!(
        app.node("terminal-words").unwrap()["name"],
        "No terminal here: this session runs in ~/src/shop-search."
    );
}

#[test]
fn with_the_hub_stopped_no_count_stands_beside_needs_you() {
    let mut app = App::open("stopped", RECORD, [1512, 982]);
    app.call(json!({"call": "hub", "hub": {"state": "stopped"}}));
    app.wait(4000);
    let heading = app.node("heading:needs-you").unwrap()["bounds"].clone();
    let [left, top, width, height] = [0, 1, 2, 3].map(|side| heading[side].as_f64().unwrap());
    let beside: Vec<Value> = app.see()["snapshot"]["runs"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|run| {
            let [x, y] = [0, 1].map(|side| run["bounds"][side].as_f64().unwrap());
            (left..left + width).contains(&x) && (top..top + height).contains(&y)
        })
        .map(|run| run["text"].clone())
        .collect();
    assert!(beside.contains(&json!("Needs you")), "{beside:?}");
    let hub = |text: &Value| text.as_str().unwrap_or_default().starts_with("The hub");
    assert!(!beside.iter().any(hub), "{beside:?}");
}

#[test]
fn a_brief_longer_than_the_window_scrolls_and_keeps_its_buttons_in_it() {
    let brief = "The cart adds each line's tax before its discount, so a basket with a coupon is a few cents too high. \
        This change takes the discount off first and rounds once, at the end. "
        .repeat(40);
    let record = std::fs::read_to_string(RECORD)
        .unwrap()
        .replace("Push the cart fix to origin?", brief.trim());
    let file = std::env::temp_dir().join(format!("deep-box-brief-{}.jsonl", std::process::id()));
    std::fs::write(&file, record).unwrap();
    let mut app = App::open("brief", file.to_str().unwrap(), [1000, 700]);
    let _ = std::fs::remove_file(&file);
    app.visit(&format!("ask/{PUSH}"));
    app.wait(1500);
    let window = app.see()["snapshot"]["tree"]["bounds"][3].as_f64().unwrap();
    for option in ["approve", "decline"] {
        let bounds = app.node(&format!("card-option:{option}")).unwrap()["bounds"].clone();
        let bottom = bounds[1].as_f64().unwrap() + bounds[3].as_f64().unwrap();
        assert!(
            bottom <= window,
            "{option} ends at {bottom} of a window {window} high"
        );
    }
}
