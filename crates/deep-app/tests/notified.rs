use deep_app::{hub, open, record, views};
use deep_shell::ui::{px, size, App, AppContext as _, HeadlessAppContext, WindowOptions};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::sync::mpsc::{channel, Sender};

const NOW: u64 = 1_800_000_000_000;
const OLDER: &str = "01MCBW7YZCGYM6Y0BNSJM4QHVA";
const EARLIER: &str = "01MCBW7YZCGYM6Y0BNSJM4QHVB";
const ASK: &str = "01MCBW7YZCGYM6Y0BNSJM4QHVC";
const PUT_OFF: &str = "01MCBW7YZCGYM6Y0BNSJM4QHVD";

fn asked(id: &str, session: &str, log_pos: u64) -> Value {
    json!({"kind": "ask.created", "id": id, "session": session, "log_pos": log_pos, "ts": NOW - 60_000, "data": {
        "kind": "choice", "question": "Keep it?", "recommended": "yes", "default": "yes", "key": id,
        "deadline": NOW + 86_400_000,
        "options": [{"id": "yes", "label": "Keep it", "decision": "none"}, {"id": "no", "label": "Drop it", "decision": "none"}],
    }})
}

fn put_off(id: &str, log_pos: u64) -> Value {
    json!({"kind": "ask.later", "writer": "core", "subject": format!("ask:{id}"), "log_pos": log_pos, "ts": NOW - 60_000,
        "data": {"until": u64::from(u32::MAX) * 1_000}})
}

fn waiting() -> [Value; 5] {
    [
        asked(OLDER, "another", 1),
        asked(EARLIER, "S", 2),
        asked(ASK, "S", 3),
        asked(PUT_OFF, "S", 4),
        put_off(PUT_OFF, 5),
    ]
}

fn app() -> HeadlessAppContext {
    let home = std::path::Path::new(env!("CARGO_TARGET_TMPDIR"))
        .join(format!("notified-{}", std::process::id()));
    std::fs::create_dir_all(home.join(".deepbuild")).unwrap();
    std::fs::write(home.join(".deepbuild/setup-finished.json"), "{}").unwrap();
    std::env::set_var("HOME", &home);
    let text = deep_shell::ui::platform::current_platform(true).text_system();
    let mut cx = HeadlessAppContext::new(text);
    cx.update(|cx| {
        deep_app::init(cx);
    });
    cx
}

fn open_window(cx: &mut App) {
    cx.open_window(WindowOptions::default(), |window, cx| {
        let regions = cx.new(|cx| views::Regions::new(&views::Layout::app(false), window, cx));
        open::set_shell(&regions, window.window_handle(), cx);
        window.resize(size(px(1512.), px(982.)));
        regions
    })
    .unwrap();
}

fn shown(cx: &mut HeadlessAppContext) -> Option<String> {
    cx.update(|cx| open::current(cx).map(|address| address.to_string()))
}

fn connect_to_a_hub_that_gives_its_history_when_told(name: &str) -> Sender<()> {
    let folder = std::env::temp_dir().join(format!("dn-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&folder);
    std::fs::create_dir_all(folder.join("app")).unwrap();
    std::fs::write(folder.join("app/hub.token"), "app-token\n").unwrap();
    let listener = std::os::unix::net::UnixListener::bind(folder.join("hub.sock")).unwrap();
    record::install(record::RecordReader::unopened_folded(
        &folder.join("hub.sock"),
    ));
    let (tell, told) = channel::<()>();
    std::thread::spawn(move || {
        let (stream, _) = listener.accept().unwrap();
        let mut writer = stream.try_clone().unwrap();
        let hello = json!({"v": 1, "hello": "deep-hub", "start": "s1", "contract": hub::CONTRACT, "features": hub::NEEDS});
        writeln!(writer, "{hello}").unwrap();
        let waiting = [(OLDER, "another"), (ASK, "S")];
        for line in BufReader::new(stream).lines() {
            let said: Value = serde_json::from_str(&line.unwrap()).unwrap();
            let result = match said["method"].as_str() {
                None => {
                    let _ = std::fs::remove_dir_all(&folder);
                    writeln!(writer, "{}", json!({"v": 1, "role": "app"})).unwrap();
                    continue;
                }
                Some("inbox.read") => json!({"log_pos": 2, "next": null,
                    "asks": waiting.map(|(id, session)| json!({"ask": format!("ask:{id}"), "session": session,
                        "kind": "choice", "question": "Keep it?", "status": "shown", "outcome": "unanswered"})),
                    "rows": waiting.map(|(id, session)| json!({"id": format!("ask:{id}"), "session": session, "listed": true,
                        "address": format!("ask/{id}"), "title": "Keep it?", "entry": "needs_you", "word": "needs you",
                        "since": NOW - 60_000}))}),
                Some("events.read") => {
                    let _ = told.recv();
                    json!({"start": "s1", "log_pos": 2, "events": [asked(OLDER, "another", 1), asked(ASK, "S", 2)]})
                }
                Some(_) => json!({}),
            };
            let reply = json!({"v": 1, "id": said["id"], "result": result});
            writeln!(writer, "{reply}").unwrap();
        }
    });
    tell
}

fn wait_until(read: impl Fn() -> bool) {
    let until = std::time::Instant::now() + std::time::Duration::from_secs(20);
    while !read() {
        assert!(std::time::Instant::now() < until, "the hub gave no read");
        let _ = record::poll(std::time::Duration::from_millis(20));
    }
}

fn opened_by(name: &str, what_starts_the_app: impl FnOnce(&mut App)) -> Option<String> {
    opened_by_both(name, what_starts_the_app, |_| {})
}

fn opened_by_both(
    name: &str,
    what_starts_the_app: impl FnOnce(&mut App),
    before_its_history_is_read: impl FnOnce(&mut App),
) -> Option<String> {
    let mut cx = app();
    let tell = connect_to_a_hub_that_gives_its_history_when_told(name);
    cx.update(|cx| {
        open_window(cx);
        open::set_opens(true, cx);
        what_starts_the_app(cx);
        open::tick(NOW, cx);
    });
    wait_until(|| !record::folded());
    cx.update(|cx| {
        open::tick(NOW, cx);
        before_its_history_is_read(cx);
        open::tick(NOW, cx);
    });
    tell.send(()).unwrap();
    wait_until(record::folded);
    cx.update(|cx| open::tick(NOW, cx));
    shown(&mut cx)
}

#[test]
fn a_click_on_a_questions_notification_opens_the_closed_window_on_that_question() {
    let mut cx = app();
    record::install_local(waiting());
    cx.update(|cx| open::notification("S", &open_window, cx));
    assert_eq!(shown(&mut cx), Some(format!("ask/{ASK}")));
}

#[test]
fn the_menu_bars_count_opens_the_closed_window_on_a_question_you_put_off() {
    let mut cx = app();
    record::install_local([asked(PUT_OFF, "S", 1), put_off(PUT_OFF, 2)]);
    cx.update(|cx| open::through(open::Door::Count, &open_window, cx));
    assert_eq!(shown(&mut cx), Some(format!("ask/{PUT_OFF}")));
}

#[test]
fn a_link_opens_the_closed_window_on_its_page() {
    let mut cx = app();
    record::install_local(waiting());
    cx.update(|cx| open::clicked_link(&format!("deepbuild://ask/{ASK}"), &open_window, cx));
    assert_eq!(shown(&mut cx), Some(format!("ask/{ASK}")));
}

#[test]
fn a_click_that_starts_the_app_opens_that_question_once_the_record_is_read() {
    let opened = opened_by("click", |cx| open::notification("S", &|_| {}, cx));
    assert_eq!(opened, Some(format!("ask/{ASK}")));
}

#[test]
fn a_link_that_starts_the_app_opens_its_page_once_the_record_is_read() {
    let opened = opened_by("link", |cx| {
        let _ = open::link(&format!("deepbuild://ask/{ASK}"), cx);
    });
    assert_eq!(opened, Some(format!("ask/{ASK}")));
}

#[test]
fn a_question_you_open_while_the_history_is_read_wins_over_the_first_one() {
    let clicked = opened_by_both("clicks", |_| {}, |cx| open::notification("S", &|_| {}, cx));
    let picked = opened_by_both(
        "picks",
        |_| {},
        |cx| {
            let _ = open::arrive(&format!("ask/{ASK}"), cx);
        },
    );
    assert_eq!(
        [clicked, picked],
        [ASK, ASK].map(|ask| Some(format!("ask/{ask}")))
    );
}

#[test]
fn needs_you_opens_the_first_question_however_early_you_ask_for_it() {
    let needs_you = |cx: &mut App| {
        let _ = open::link("deepbuild://page/needs-you", cx);
    };
    let opened = [
        opened_by("needs-you-first", needs_you),
        opened_by_both("needs-you-next", |_| {}, needs_you),
    ];
    assert_eq!(opened, [OLDER, OLDER].map(|ask| Some(format!("ask/{ask}"))));
}

#[test]
fn a_link_to_a_page_opens_it_with_nothing_read_yet() {
    let mut cx = app();
    record::install(record::RecordReader::unopened_folded(&hub::address()));
    cx.update(|cx| {
        open_window(cx);
        let _ = open::link("deepbuild://page/rules", cx);
    });
    assert_eq!(shown(&mut cx).as_deref(), Some("page/rules"));
}
