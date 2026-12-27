#![cfg(target_os = "macos")]
use std::{
    io::{BufRead, BufReader, Write},
    path::{Path, PathBuf},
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
const HEADER: &str = "01MCBW7ZYMG3TCX2E2GEC5NJ2G";
const TOTALS_RECORD: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/fixtures/plain-words.events.jsonl"
);
const TOTALS: &str = "ask/01PWASK0000000000000000042";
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
        App::notified(name, record, size, "allowed")
    }

    fn after(name: &str, before: &str, events: &[Value], size: [u32; 2]) -> App {
        let record = std::env::temp_dir().join(format!("deep-{name}-{}.jsonl", std::process::id()));
        let mut lines = std::fs::read_to_string(before).unwrap();
        lines.extend(events.iter().map(|event| format!("{event}\n")));
        std::fs::write(&record, lines).unwrap();
        let app = App::open(name, record.to_str().unwrap(), size);
        let _ = std::fs::remove_file(&record);
        app
    }

    fn notified(name: &str, record: &str, size: [u32; 2], notifications: &str) -> App {
        let mut app = App::started(name);
        app.launch(json!({"from": "fixture", "fixture": record, "size": size, "theme": "light", "notifications": notifications}));
        app
    }

    fn started(name: &str) -> App {
        let folder = std::env::temp_dir().join(format!("deep-box-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        let home = folder.join("home");
        std::fs::create_dir_all(&home).unwrap();
        let mut child = Command::new(env!("CARGO_BIN_EXE_deep-drive"))
            .arg("--out")
            .arg(folder.join("out"))
            .env("HOME", &home)
            .env("DEEP_HUB_LAUNCHER", "/usr/bin/false")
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
        app
    }

    fn launch(&mut self, launch: Value) {
        self.call(json!({"call": "launch", "launch": launch}));
        self.wait(800);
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

    fn until(&mut self, is_so: impl Fn(&mut App) -> bool) {
        let by = std::time::Instant::now() + std::time::Duration::from_secs(30);
        while !is_so(self) && std::time::Instant::now() < by {
            self.wait(200);
        }
    }

    fn reads(&mut self, words: &str) -> bool {
        let runs = self.see()["snapshot"]["runs"].clone();
        let mut runs = runs.as_array().unwrap().iter();
        runs.any(|run| {
            run["text"]
                .as_str()
                .is_some_and(|text| text.contains(words))
        })
    }

    fn press_where(&mut self, id: &str) {
        let drawn = self.node(id).expect(id)["bounds"].clone();
        let middle =
            |axis: usize| drawn[axis].as_i64().unwrap() + drawn[axis + 2].as_i64().unwrap() / 2;
        let point = [middle(0), middle(1)];
        self.call(json!({"call": "act", "act": {"kind": "click", "point": point}}));
    }

    fn visit(&mut self, address: &str) {
        self.call(json!({"call": "open", "open": {"address": address}}));
        self.wait(500);
    }

    fn act(&mut self, id: &str, act: Value) {
        self.call(json!({"call": "act", "locator": {"id": id}, "act": act}));
        self.wait(500);
    }

    fn press(&mut self, keys: &str) {
        self.call(json!({"call": "act", "act": {"kind": "press", "keys": keys}}));
        self.wait(500);
    }

    fn address(&mut self) -> String {
        self.see()["address"]
            .as_str()
            .unwrap_or_default()
            .to_owned()
    }

    fn write(&mut self, words: &str) {
        self.act("box-draft", json!({"kind": "set", "value": words}));
        self.wait(1000);
    }

    fn written(&mut self) -> String {
        let value = self.node("box-draft").unwrap()["value"].clone();
        value.as_str().unwrap().to_owned()
    }

    fn pick_sounds(&mut self) {
        self.press("cmd-,");
        let sounds = json!({"role": "list_box_option", "name": "Sounds"});
        self.call(json!({"call": "act", "locator": sounds, "act": {"kind": "click"}}));
        self.wait(1500);
        let written = self.written();
        assert!(written.contains("sounds"), "{written}");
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

    fn whole_lines(&mut self) -> String {
        let lane = self.node("lane").unwrap();
        let side = |of: &Value, n: usize| of["bounds"][n].as_f64().unwrap();
        let (left, right) = (side(&lane, 0), side(&lane, 0) + side(&lane, 2));
        let see = self.see();
        let runs = see["snapshot"]["runs"].as_array().unwrap().iter();
        runs.filter(|run| run["cut"] == false)
            .filter(|run| side(run, 0) >= left && side(run, 0) + side(run, 2) <= right)
            .map(|run| run["text"].as_str().unwrap().trim())
            .collect::<Vec<_>>()
            .join(" ")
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
    let within = |run: &Value, start: usize| {
        let (from, size) = (
            heading[start].as_f64().unwrap(),
            heading[start + 2].as_f64().unwrap(),
        );
        (from..from + size).contains(&run["bounds"][start].as_f64().unwrap())
    };
    let drawn: Vec<Value> = app.see()["snapshot"]["runs"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|run| within(run, 0) && within(run, 1))
        .map(|run| run["text"].clone())
        .collect();
    assert_eq!(drawn, [json!("Needs you")]);
}

fn with_a_setup_that_stops(name: &str, once: &str, launch: Value) -> (App, PathBuf) {
    use std::os::unix::fs::PermissionsExt;
    let mut app = App::started(name);
    let [root, runtime] = ["home/.deepbuild", "runtime"].map(|name| app.folder.join(name));
    let deep = runtime.join("bin/deep");
    for folder in [&root, &runtime.join("bin")] {
        std::fs::create_dir_all(folder).unwrap();
    }
    let why = r#"{"reason": "settings.json is not JSON", "fix": "Put it right."}"#;
    let setup = format!("#!/bin/sh\ncd ~/.deepbuild\necho again >> runs\nrm -f setup-finished.json\necho '{why}' > setup-stopped.json\n{once}\nexit 1\n");
    std::fs::write(&deep, setup).unwrap();
    std::fs::set_permissions(&deep, PermissionsExt::from_mode(0o755)).unwrap();
    let mut played = json!({"from": "fixture", "fixture": RECORD, "size": [1512, 982], "clock": "real", "hub": "stopped", "runtime": runtime});
    for (key, value) in launch.as_object().unwrap() {
        played[key] = value.clone();
    }
    app.launch(played);
    (app, root)
}

fn setups(root: &Path) -> usize {
    let runs = std::fs::read_to_string(root.join("runs")).unwrap_or_default();
    runs.lines().count()
}

#[test]
fn a_restart_whose_setup_stops_says_why_and_sets_up_again_when_pressed_again() {
    let (mut app, root) = with_a_setup_that_stops("stops", "", json!({}));
    std::fs::write(root.join("setup-finished.json"), "{}").unwrap();
    for run in 1..=2 {
        app.act("hub-down-fix", json!({"kind": "click"}));
        app.until(|app| app.node("hub-down-fix").is_some());
        assert_eq!(setups(&root), run, "times setup ran");
        let note = app.node("hub-down-note").expect("a note")["name"].to_string();
        assert!(note.contains("settings.json is not JSON"), "{note}");
    }
}

#[test]
fn one_setup_runs_at_a_time_whichever_button_started_it() {
    let once_told = "for _ in $(seq 300); do [ -e go ] && break; sleep 0.1; done; rm -f go";
    let (mut app, root) = with_a_setup_that_stops("one", once_told, json!({"setup": "unfinished"}));
    let let_it_stop = || std::fs::write(root.join("go"), "").unwrap();
    app.act("set-up", json!({"kind": "click"}));
    app.until(|app| app.reads("Setup didn't finish"));
    let restart_offered = app.node("hub-down-fix").is_some();
    let_it_stop();
    app.until(|app| app.node("hub-down-fix").is_some());
    app.act("hub-down-fix", json!({"kind": "click"}));
    app.until(|_| setups(&root) == 2);
    app.act("set-up", json!({"kind": "click"}));
    app.wait(1000);
    let ran = setups(&root);
    let_it_stop();
    app.until(|app| app.node("hub-down-fix").is_some());
    assert_eq!((restart_offered, ran), (false, 2));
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

#[test]
fn a_questions_notification_opens_that_question() {
    let mut app = App::open("notified", TOTALS_RECORD, [1512, 982]);
    app.wait(3000);
    app.visit("page/rules");
    app.call(json!({"call": "notification", "notification": {"click": 0}}));
    app.wait(500);
    assert_eq!(app.address(), TOTALS);
}

#[test]
fn a_question_put_off_waits_under_needs_you_and_home_no_longer_opens_on_it() {
    let mut app = App::open("put-off", TOTALS_RECORD, [1512, 982]);
    assert_eq!(app.address(), TOTALS);
    app.press("cmd-l");
    app.wait(1000);
    app.visit("page/home");
    assert_ne!(app.address(), TOTALS);
    app.visit("page/needs-you");
    assert_eq!(app.address(), TOTALS);
}

#[test]
fn a_setting_picked_while_a_question_is_open_is_sent_to_deepbuild_and_answers_nothing() {
    let mut app = App::open("setting", RECORD, [1512, 982]);
    app.visit(&format!("ask/{PUSH}"));
    app.pick_sounds();
    app.act("box-send", json!({"kind": "click"}));
    app.wait(1000);
    assert_eq!(app.sent("ask.answer"), Vec::<Value>::new());
    assert_eq!(app.sent("box.say").len(), 1);
}

#[test]
fn words_you_were_writing_come_back_once_a_setting_drafted_over_them_is_cleared_or_sent() {
    let mut app = App::open("over", RECORD, [1512, 982]);
    let words = "index the titles too";
    app.visit(&session(SEARCH));
    app.write(words);
    app.pick_sounds();
    app.act("box-draft", json!({"kind": "click"}));
    app.press("cmd-a");
    app.press("backspace");
    assert_eq!(app.written(), words, "after it is cleared");
    app.pick_sounds();
    app.act("box-send", json!({"kind": "click"}));
    app.wait(1000);
    assert_eq!(app.sent("box.say").len(), 1);
    app.visit(&session(SEARCH));
    assert_eq!(app.written(), words, "after it is sent");
}

#[test]
fn needs_you_opens_the_next_question_and_not_the_one_you_just_answered() {
    let said = |v: u64, kind: &str, data: Value, log_pos: u64| {
        json!({"session_id": "01MCBH59BR567E65G5ZMQVD50Y", "event": {
            "v": v, "id": format!("01MCBW80000000000000000{log_pos}"), "kind": kind, "subject": format!("ask:{PUSH}"),
            "writer": "core", "actor": "you", "scope": "you", "project": "shop", "data": data,
            "ts": 1_799_999_999_000_u64, "log_pos": log_pos}})
    };
    let yes = json!({"answer": "approve", "plan_hash": null, "decision": "allow"});
    let held = json!({"until": 1_800_000_009_000_u64, "steps": ["git push origin cart-fix"]});
    let events = [
        said(1, "ask.answered", yes, 900),
        said(1, "approval.held", held, 901),
    ];
    let mut app = App::after("next", RECORD, &events, [1512, 982]);
    app.visit("page/rules");
    let listed = app.node(&format!("ask:{PUSH}")).is_some();
    assert!(listed, "the question just answered left the list");
    app.visit("page/needs-you");
    assert_eq!(app.address(), format!("ask/{HEADER}"));
}

#[test]
fn needs_you_picked_before_the_hub_answers_opens_the_question_that_is_first_by_then() {
    let mut app = App::started("early");
    app.launch(json!({"from": "fixture", "fixture": RECORD, "size": [1512, 982], "hub": "slow"}));
    app.press("cmd-k");
    let needs_you = json!({"role": "list_box_option", "name": "Needs you"});
    app.call(json!({"call": "act", "locator": needs_you, "act": {"kind": "click"}}));
    let answered = json!({"v": 1, "id": "01MCBW800000000000000000900", "kind": "ask.answered", "subject": format!("ask:{PUSH}"),
        "writer": "core", "actor": "you", "scope": "you", "project": "shop", "data": {"answer": "decline", "plan_hash": null, "decision": "deny"}});
    app.call(json!({"call": "feed", "feed": {"session": CART, "event": answered}}));
    app.call(json!({"call": "hub", "hub": {"state": "answering"}}));
    app.wait(1000);
    assert_eq!(app.address(), format!("ask/{HEADER}"));
}

#[test]
fn needs_you_in_the_command_list_opens_a_question_while_its_list_has_its_own_window() {
    let mut app = App::open("popped", TOTALS_RECORD, [1512, 982]);
    app.visit("page/rules");
    app.press_where("needs-you-pop-out");
    app.press("cmd-k");
    let needs_you = json!({"role": "list_box_option", "name": "Needs you"});
    app.call(json!({"call": "act", "locator": needs_you, "act": {"kind": "click"}}));
    app.wait(500);
    assert_eq!(app.address(), TOTALS);
}

#[test]
fn the_command_list_keeps_the_picked_row_in_sight() {
    let mut app = App::open("palette", RECORD, [1512, 982]);
    app.press("cmd-k");
    for _ in 0..20 {
        app.call(json!({"call": "act", "act": {"kind": "press", "keys": "down"}}));
    }
    app.wait(500);
    let list = app.node("command-list").unwrap();
    let span = |node: &Value| {
        let top = node["bounds"][1].as_f64().unwrap();
        (top, top + node["bounds"][3].as_f64().unwrap())
    };
    let (top, bottom) = span(&list);
    let (from, to) = span(&list["children"][20]);
    assert!(
        top - 1.0 <= from && to <= bottom + 1.0,
        "the 21st row spans {from} to {to}, the list {top} to {bottom}"
    );
}

#[test]
fn the_line_that_says_notifications_are_off_opens_their_settings() {
    let mut app = App::notified("denied", RECORD, [1512, 982], "denied");
    app.wait(1000);
    app.act("sidebar-notice", json!({"kind": "click"}));
    let opened = app.see()["opened"].to_string();
    assert!(opened.contains("otifications"), "{opened}");
}

#[test]
fn what_became_of_an_answered_question_reads_whole_and_in_line_with_its_page_in_a_narrow_window() {
    let answered = json!({"session_id": "01PWCART000000000000000002", "event": {
        "v": 1, "id": "01PW0000000000000034960005", "kind": "ask.answered", "writer": "core",
        "actor": "you", "scope": "you", "subject": "ask:01PWASK0000000000000000042",
        "data": {"answer": "stop", "option": "stop", "plan_hash": null, "decision": "none", "via": "inbox"},
        "ts": 1_799_991_085_000_u64, "log_pos": 23}});
    let mut app = App::after("answered", TOTALS_RECORD, &[answered], [800, 700]);
    app.visit(TOTALS);
    let notice = app.node("open-notice").unwrap()["name"].clone();
    let notice = notice.as_str().unwrap();
    assert!(notice.ends_with("Nothing is left to answer."), "{notice}");
    let cut: Vec<Value> = app.see()["snapshot"]["runs"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|run| run["cut"] == true)
        .map(|run| run["text"].clone())
        .filter(|text| text.as_str().is_some_and(|text| notice.contains(text)))
        .collect();
    assert_eq!(cut, [] as [Value; 0]);
    let mut across = |id| {
        let bounds = app.node(id).unwrap()["bounds"].clone();
        [bounds[0].clone(), bounds[2].clone()]
    };
    assert_eq!(across("open-notice"), across("lane"));
}

#[test]
fn the_long_lines_of_an_agents_page_read_whole_in_a_narrow_window() {
    let cart = "01PWCART000000000000000002";
    let failure = "TypeError: Cannot read properties of undefined (reading 'total') while adding up the cart of a shopper who came back to it the next day";
    let event = |at: u64, kind: &str, data: Value| {
        json!({"session_id": cart, "event": {
            "v": 1, "id": format!("01PW000000000000003496{at:04}"), "kind": kind, "writer": "core",
            "actor": "you", "scope": "you", "ts": 1_799_991_085_000_u64, "log_pos": at, "data": data}})
    };
    let flagged = event(
        23,
        "row.set",
        json!({"id": format!("session:{cart}"), "listed": true, "order": "1", "session": cart,
            "title": "Cart totals", "entry": "running", "word": "working", "why": "at work",
            "flag": {"code": "watch-only",
                "text": "this project's checks aren't approved, so when it says done, nothing holds or passes",
                "fix": "Open the project once in Claude Code or Codex and say you trust it."}}),
    );
    let failed = event(
        24,
        "run.finished",
        json!({"run": "run-43", "outcome": "failed", "tests_run": 1, "passed": 0, "runs": 1, "evidence": [],
            "check": "cart totals test", "assertion": "the cart's total", "expected": null, "actual": failure,
            "step": null, "points_to": null, "findings": [], "environment": "local"}),
    );
    let mut app = App::after("long-lines", TOTALS_RECORD, &[flagged, failed], [800, 700]);
    app.visit(&session(cart));
    let flag = app.node("session-flag").unwrap()["name"].clone();
    let page = app.whole_lines();
    let lines = [flag.as_str().unwrap(), failure];
    let missing: Vec<&str> = lines
        .into_iter()
        .filter(|line| !page.contains(line))
        .collect();
    assert_eq!(missing, [] as [&str; 0], "{page}");
}

#[test]
fn sessions_of_no_project_are_headed_on_their_page_as_they_are_in_the_list() {
    let mut app = App::open("unnamed", TOTALS_RECORD, [900, 700]);
    app.visit("project/none");
    let listed = app.node("heading:none").unwrap()["name"].clone();
    assert_eq!(listed, "No project");
    assert_eq!(app.node("home-title").unwrap()["name"], listed);
}
