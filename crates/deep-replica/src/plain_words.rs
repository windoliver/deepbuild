//! Issue #1348: the `plain words` lane. Draws its fixture runs in the app's shell, headless on the virtual clock: the
//! page (the sidebar's rows, Needs you and the line), one click on each row and what that click opens, the card one
//! click on the open ask opens, and every notification the notifier posts as the run's events arrive, the run's end
//! notice among them. Every string a person sees there is read from the drawn window's text snapshot or the
//! notification as posted, and judged against `contracts/plain-words.json`: a listed word or a stack trace on the
//! card, the page, a notification, the end notice or a line bare `deep` prints (#3496) fails it, one line per string,
//! naming the string and the plain word, the trace, or what to say instead of a detail view's word (#3499). A
//! session's page and `deep status` keep the real names. A second run draws the hub's rows in every state and flag;
//! one no row reaches fails by name (#3497). `DEEP_PLAIN_WORDS_DUMP=<file>` gets each string by surface, and more.
//!
//! `deep-plain-words`: exit 0 when nothing fails, 1 when a string does, 2 when the run can't be drawn.

fn main() {
    #[cfg(target_os = "macos")]
    std::process::exit(lane::run());
    #[cfg(not(target_os = "macos"))]
    {
        eprintln!("BLOCKED plain words: the replica draws on macOS only");
        std::process::exit(2);
    }
}

use deep_fonts as _;

#[cfg(target_os = "macos")]
mod lane {
    use std::collections::BTreeMap;
    use std::path::{Path, PathBuf};

    use deep_app::{
        events::{inbox, Fixture},
        notify::Notifier,
        plain,
        record::View,
        states,
        views::{self, AppState, Layout},
    };
    use deep_replica::{
        shell::open_shell,
        snapshot::{from_observed, Node, Snapshot},
    };
    use deep_shell::ui::{test::TestWindowExt as _, *};
    use serde_json::{json, Value};

    /// The surfaces that use only plain words.
    const PLAIN: [&str; 5] = ["card", "page", "notification", "end_notice", "deep"];
    const FLAGS: [&str; 5] = [
        "interrupted",
        "retrying",
        "repeating",
        "watch-only",
        "unpushed",
    ];

    struct Shown {
        surface: &'static str,
        text: String,
        row: Option<String>,
    }

    struct Drawn {
        id: String,
        node: String,
        top: i64,
        bottom: i64,
        left: i64,
        word: String,
        flag: Option<String>,
    }

    type Run = (Vec<(Drawn, Value)>, Vec<Shown>);

    pub fn run() -> i32 {
        match lane() {
            Ok(failed) => i32::from(failed > 0),
            Err(why) => {
                eprintln!("BLOCKED plain words: {why}");
                2
            }
        }
    }

    fn lane() -> Result<usize, String> {
        let fixtures = deep_replica::repo_root().join("crates/deep-replica/fixtures");
        let read = |name: &str| {
            std::fs::read_to_string(fixtures.join(name)).map_err(|why| format!("{name}: {why}"))
        };
        let fixture = Fixture::parse(&format!(
            "{}{}",
            read("plain-words.events.jsonl")?,
            read("plain-words-states.events.jsonl")?
        ))
        .map_err(|why| format!("the fixture run doesn't load: {why}"))?;
        let every = every_state(&read("plain-words-every-state.events.jsonl")?)?;
        let taste = read("plain-words-taste.events.jsonl")?;
        let events = fixture.events();
        let now = events
            .iter()
            .chain(every.iter())
            .filter_map(|e| e["event"]["ts"].as_u64().or(e["ts"].as_u64()))
            .max()
            .unwrap_or(0)
            + 60_000;
        let mut shown = notifications(&events);
        let root = home("runs")?;
        let lines = every
            .iter()
            .map(Value::to_string)
            .collect::<Vec<_>>()
            .join("\n");
        let runs = seeded(&root, &fixtures.join("plain-words.rows.jsonl"), None)
            .map_err(|why| format!("deep can't print the fixture run: {why}"))
            .and_then(|_| {
                std::fs::write(root.join("every-state.jsonl"), lines)
                    .map_err(|why| why.to_string())
                    .and_then(|_| seeded(&root, &root.join("every-state.jsonl"), Some(now)))
                    .and_then(|text| Fixture::parse(&text))
                    .map_err(|why| format!("the hub can't write the second run's rows: {why}"))
            })
            .and_then(|recorded| {
                let lines =
                    printed(&root).map_err(|why| format!("deep can't print the runs: {why}"))?;
                Ok((recorded, lines))
            });
        let _ = std::fs::remove_dir_all(root.parent().unwrap_or(&root));
        let (recorded, lines) = runs?;
        shown.extend(lines);

        let mut cx = deep_replica::headless_context();
        let mut drawn = Vec::new();
        let mut problems = Vec::new();
        for (fixture, card) in [(&fixture, true), (&recorded, false)] {
            let (rows, more) = drawn_run(&mut cx, fixture, now, card)?;
            shown.extend(more);
            let own = rows
                .iter()
                .filter(|row| card && row.0.node.starts_with("session:"));
            problems.extend(own.map(|row| row.1.clone()));
            drawn.extend(rows.into_iter().map(|row| row.0));
        }
        shown.extend(notifications(&recorded.events()));
        shown.extend(batched_taste_card(&mut cx, &taste, now)?);

        let mut failed = judge(&shown);
        let mut reached: BTreeMap<&str, Vec<&str>> = states::TABLE
            .iter()
            .map(|(word, ..)| (*word, Vec::new()))
            .collect();
        let mut flagged: BTreeMap<&str, Vec<&str>> =
            FLAGS.iter().map(|flag| (*flag, Vec::new())).collect();
        let reads = |row: &Drawn| {
            shown.iter().any(|item| {
                item.surface == "page"
                    && item.row.as_deref() == Some(row.id.as_str())
                    && item.text.contains(states::shown(&row.word))
            })
        };
        for row in &drawn {
            if let Some(rows) = reached
                .get_mut(row.word.as_str())
                .filter(|rows| reads(row) && !rows.contains(&row.id.as_str()))
            {
                rows.push(&row.id);
            }
            if let Some(rows) = row
                .flag
                .as_deref()
                .and_then(|flag| flagged.get_mut(flag))
                .filter(|rows| !rows.contains(&row.id.as_str()))
            {
                rows.push(&row.id);
            }
        }
        for (word, _) in reached.iter().filter(|(_, rows)| rows.is_empty()) {
            println!("FAIL plain words: no row on the page reads \"{word}\": the run reaches no row in that state of the app's table");
            failed += 1;
        }
        for (flag, _) in flagged.iter().filter(|(_, rows)| rows.is_empty()) {
            println!("FAIL plain words: no row on the page shows the flag \"{flag}\": the run reaches no row with it");
            failed += 1;
        }
        if let Ok(file) = std::env::var("DEEP_PLAIN_WORDS_DUMP") {
            let dump = json!({
                "shown": shown.iter().map(|item| {
                    let mut entry = json!({"surface": item.surface, "text": item.text});
                    if let Some(row) = &item.row { entry["row"] = json!(row); }
                    entry
                }).collect::<Vec<_>>(),
                "rows": problems,
                "states": reached,
                "flags": flagged,
            });
            std::fs::write(&file, serde_json::to_string_pretty(&dump).expect("JSON"))
                .map_err(|why| format!("the dump can't be written to {file}: {why}"))?;
        }
        let plain_count = shown
            .iter()
            .filter(|item| PLAIN.contains(&item.surface))
            .count();
        println!(
            "plain words: {} strings read, {plain_count} on plain surfaces, {failed} failing",
            shown.len()
        );
        Ok(failed)
    }

    fn every_state(text: &str) -> Result<Vec<Value>, String> {
        let mut lines = Vec::new();
        for line in text.lines().filter(|line| !line.trim().is_empty()) {
            let line: Value = serde_json::from_str(line).map_err(|why| why.to_string())?;
            let event = &line["event"];
            let invalid = event["kind"] == "verdict.made" && event["data"]["outcome"] == "INVALID";
            if (invalid && plain::planted("run-without-invalid"))
                || (event["kind"] == "commits.unpushed" && plain::planted("run-without-unpushed"))
            {
                continue;
            }
            lines.push(line);
        }
        Ok(lines)
    }

    fn home(name: &str) -> Result<PathBuf, String> {
        let home =
            std::env::temp_dir().join(format!("deep-plain-words-{}-{name}", std::process::id()));
        let root = home.join(".deepbuild");
        let _ = std::fs::remove_dir_all(&home);
        std::fs::create_dir_all(&root).map_err(|why| format!("{}: {why}", root.display()))?;
        std::fs::write(root.join("setup-finished.json"), "{}")
            .map_err(|why| format!("{}: {why}", root.display()))?;
        Ok(root)
    }

    fn seeded(root: &Path, rows: &Path, now: Option<u64>) -> Result<String, String> {
        let mut seed = std::process::Command::new("node");
        seed.current_dir(deep_replica::repo_root())
            .arg("crates/deep-replica/src/plain_words_seed.mjs")
            .arg(root.join("ledger.db"))
            .arg(rows);
        if let Some(now) = now {
            seed.arg(now.to_string()).arg(json!([{"key": "trailer", "kind": "Render the trailer", "tool": "ffmpeg", "started": now.saturating_sub(300_000)}]).to_string());
        }
        let seeded = seed.output().map_err(|why| format!("node: {why}"))?;
        if !seeded.status.success() {
            return Err(format!(
                "its rows don't reach a record: {}",
                String::from_utf8_lossy(&seeded.stderr).trim()
            ));
        }
        Ok(String::from_utf8_lossy(&seeded.stdout).into_owned())
    }

    fn printed(root: &Path) -> Result<Vec<Shown>, String> {
        let home = root.parent().unwrap_or(root);
        let mut shown = Vec::new();
        for (surface, args) in [("deep", &[][..]), ("deep status", &["status"][..])] {
            let ran = std::process::Command::new("node")
                .current_dir(home)
                .env("HOME", home)
                .arg(deep_replica::repo_root().join("packages/cli/dist/main.js"))
                .args(args)
                .output()
                .map_err(|why| format!("node: {why}"))?;
            if !matches!(ran.status.code(), Some(0 | 3)) || ran.stdout.is_empty() {
                return Err(format!(
                    "{surface} exited {:?}: {}",
                    ran.status.code(),
                    String::from_utf8_lossy(&ran.stderr).trim()
                ));
            }
            shown.extend(
                String::from_utf8_lossy(&ran.stdout)
                    .lines()
                    .filter(|line| !line.trim().is_empty())
                    .map(|line| Shown {
                        surface,
                        text: line.to_owned(),
                        row: None,
                    }),
            );
        }
        Ok(shown)
    }

    fn drawn_run(
        cx: &mut HeadlessAppContext,
        fixture: &Fixture,
        now: u64,
        card: bool,
    ) -> Result<Run, String> {
        let events = fixture.events();
        deep_app::record::install_local(events.clone());
        views::set_state(AppState {
            inbox: inbox(fixture, fixture.last_log_pos()),
            now,
            sessions: fixture.sessions(),
            held: None,
        });
        let mut view = View::default();
        for event in &events {
            view.apply(event.clone());
        }
        let table = view.table().into_owned();
        let (_, sessions) = deep_app::list::read(&view, now);
        let layout = shell_layout();
        let mut shown = Vec::new();

        if card {
            shown.extend(opened_card(cx, &table, &layout)?);
        }

        let (handle, _) = cx.update(|cx| open_shell(&layout, cx, |_, _| {}));
        let page = draw(cx, handle);
        let rows = rows(&page, |node| {
            if let Some(session) = node.strip_prefix("session:") {
                let s = sessions.iter().find(|s| s.id == session)?;
                return Some((
                    session.to_owned(),
                    s.word.clone(),
                    s.flag.as_ref().map(|flag| flag.code.clone()),
                ));
            }
            let word = table
                .row_of(node)
                .and_then(|row| row["word"].as_str())
                .map(str::to_owned);
            let quiet = node
                .strip_prefix("quiet:")
                .is_some_and(|project| !project.contains(':'))
                .then(|| "quiet".to_owned());
            node.starts_with("job:")
                .then_some(word)
                .flatten()
                .or(quiet)
                .map(|word| (node.to_owned(), word, None))
        });
        for node in page.flatten() {
            let Some(text) = node.name.clone().filter(|text| !text.trim().is_empty()) else {
                continue;
            };
            let row = rows.iter().find(|row| {
                node.bounds[1] >= row.top
                    && node.bounds[1] < row.bottom
                    && node.bounds[0] >= row.left
                    && node.bounds[0] < sidebar_px()
            });
            shown.push(Shown {
                surface: "page",
                text,
                row: row.map(|row| row.id.clone()),
            });
        }
        for row in rows.iter().filter(|row| row.node.starts_with("session:")) {
            let title = sessions
                .iter()
                .find(|s| s.id == row.id)
                .map_or_else(|| table.title(&row.id), |s| s.title.clone());
            let title = format!("{title} · ");
            let fresh = cx.update(|cx| open_shell(&layout, cx, |_, _| {})).0;
            let before = draw(cx, fresh);
            let detail = clicked(cx, fresh, &before, &title)
                .ok_or_else(|| format!("no row on the page starts {title:?}"))?;
            for text in detail {
                shown.push(Shown {
                    surface: "session_page",
                    text: text.clone(),
                    row: None,
                });
                shown.push(Shown {
                    surface: "detail",
                    text,
                    row: Some(row.id.clone()),
                });
            }
        }
        let rows = rows
            .into_iter()
            .map(|row| {
                let problem = plain::problem(&table, &row.id)
                    .map(|(happened, next)| json!({"happened": happened, "next": next}));
                let entry = json!({"id": row.id, "problem": problem});
                (row, entry)
            })
            .collect();
        Ok((rows, shown))
    }

    fn opened_card(
        cx: &mut HeadlessAppContext,
        table: &states::Table,
        layout: &Layout,
    ) -> Result<Vec<Shown>, String> {
        let (handle, _) = cx.update(|cx| open_shell(layout, cx, |_, _| {}));
        let page = draw(cx, handle);
        let ask = table.open_asks(None).first().map(|ask| {
            ask["data"]["question"]
                .as_str()
                .unwrap_or_default()
                .to_owned()
        });
        let card = ask
            .and_then(|question| clicked(cx, handle, &page, &question))
            .ok_or("the fixture run's page shows no ask whose card a click opens")?;
        Ok(card
            .into_iter()
            .map(|text| Shown {
                surface: "card",
                text,
                row: None,
            })
            .collect())
    }

    fn batched_taste_card(
        cx: &mut HeadlessAppContext,
        text: &str,
        now: u64,
    ) -> Result<Vec<Shown>, String> {
        let fixture =
            Fixture::parse(text).map_err(|why| format!("the taste run doesn't load: {why}"))?;
        let events = fixture.events();
        deep_app::record::install_local(events.clone());
        views::set_state(AppState {
            inbox: inbox(&fixture, fixture.last_log_pos()),
            now,
            sessions: fixture.sessions(),
            held: None,
        });
        let mut view = View::default();
        for event in &events {
            view.apply(event.clone());
        }
        let table = view.table().into_owned();
        opened_card(cx, &table, &shell_layout())
    }

    fn shell_layout() -> Layout {
        Layout {
            sidebar: views::SIDEBAR.into(),
            center: vec![views::NEEDS_YOU.into(), views::SESSION.into()],
            active: 0,
            line: views::LINE.into(),
            needs_you: views::NEEDS_YOU.into(),
        }
    }

    /// The sidebar's right edge in device pixels: a node that starts left of it is the sidebar's.
    fn sidebar_px() -> i64 {
        (f32::from(deep_app::chrome::sizes().sidebar) * deep_replica::SCALE) as i64
    }
    /// The line's top edge in device pixels: the last row ends there.
    fn line_top() -> i64 {
        ((deep_replica::WINDOW.1 - f32::from(deep_app::chrome::sizes().band)) * deep_replica::SCALE)
            as i64
    }

    /// One line per failing string on a plain surface: a listed word with its plain word, or the trace it shows.
    fn judge(shown: &[Shown]) -> usize {
        let mut failed = 0;
        for item in shown.iter().filter(|item| PLAIN.contains(&item.surface)) {
            for (word, plain) in plain::listed(&item.text) {
                println!("FAIL plain words: the {} shows \"{}\": \"{word}\" is \"{plain}\" in plain words", item.surface, item.text);
                failed += 1;
            }
            for (word, instead) in plain::detailed(&item.text) {
                println!("FAIL plain words: the {} shows \"{}\": \"{word}\" stays on detail views; a plain surface says {instead}", item.surface, item.text);
                failed += 1;
            }
            for line in plain::trace(&item.text) {
                println!("FAIL plain words: the {} shows a stack trace: \"{}\" belongs one click away, on the page it opens", item.surface, line.trim());
                failed += 1;
            }
        }
        failed
    }

    /// The fixture run's notifications as the notifier posts them while its events arrive, each event at its time:
    /// each one's title and its body, as Notification Center shows them. The run's end notice is the one posted for
    /// the run's ask.
    fn notifications(events: &[Value]) -> Vec<Shown> {
        let mut notifier = Notifier::new(deep_replica::NOTIFY_AFTER);
        let mut view = View::default();
        notifier.start(&view, Vec::new());
        let mut posted = Vec::new();
        for event in events {
            let at = event["ts"].as_u64().unwrap_or(0);
            view.apply(event.clone());
            notifier.saw(event, at);
            posted.extend(notifier.due(&view, at, None, false));
        }
        let last = events
            .iter()
            .filter_map(|e| e["ts"].as_u64())
            .max()
            .unwrap_or(0);
        posted.extend(notifier.due(&view, last + 2_000, None, false));
        let runs: Vec<String> = view
            .table()
            .ended_runs()
            .into_iter()
            .map(|(ask, _)| ask)
            .collect();
        let mut shown = Vec::new();
        for notification in posted {
            let surface = if notification.ask.is_none() && runs.contains(&notification.session) {
                "end_notice"
            } else {
                "notification"
            };
            let body = notification
                .text
                .split_once('\n')
                .map_or("", |(_, body)| body)
                .to_owned();
            for text in [notification.title, body] {
                shown.push(Shown {
                    surface,
                    text,
                    row: None,
                });
            }
        }
        shown
    }

    /// The window drawn, as its text snapshot.
    fn draw(cx: &mut HeadlessAppContext, handle: AnyWindowHandle) -> Snapshot {
        cx.update_window(handle, |_, window, cx| {
            deep_app::canvas::clear_items();
            window.render_frame(cx);
            window.render_frame(cx);
            from_observed(window)
        })
        .expect("the window draws")
    }

    /// Each row on the page whose node `known` names: a session's, a running job's or a project's quiet sessions'.
    /// A row starts at its node (#1459, #3495) and runs to the next row's, the last to the line.
    fn rows(
        page: &Snapshot,
        known: impl Fn(&str) -> Option<(String, String, Option<String>)>,
    ) -> Vec<Drawn> {
        let mut rows: Vec<Drawn> = page
            .flatten()
            .iter()
            .filter(|node| node.bounds[0] < sidebar_px())
            .filter_map(|node| {
                let id = node.id.as_deref()?;
                let (row, word, flag) = known(id)?;
                Some(Drawn {
                    id: row,
                    node: id.to_owned(),
                    top: node.bounds[1],
                    bottom: line_top(),
                    left: node.bounds[0],
                    word,
                    flag,
                })
            })
            .collect();
        rows.sort_by_key(|row| row.top);
        rows.dedup_by(|b, a| a.node == b.node);
        for index in 1..rows.len() {
            rows[index - 1].bottom = rows[index].top;
        }
        rows
    }

    /// One click on the first node whose name holds `name`, then what the window shows that it didn't before.
    fn clicked(
        cx: &mut HeadlessAppContext,
        handle: AnyWindowHandle,
        before: &Snapshot,
        name: &str,
    ) -> Option<Vec<String>> {
        let target: &Node = before
            .flatten()
            .into_iter()
            .find(|node| node.name.as_deref().is_some_and(|text| text.contains(name)))?;
        let [x, y, width, height] = target.bounds;
        let scale = before.scale as f32;
        let position = point(
            px((x + width / 2) as f32 / scale),
            px((y + height / 2) as f32 / scale),
        );
        let modifiers = Modifiers::default();
        for event in [
            MouseMoveEvent {
                position,
                pressed_button: None,
                modifiers,
            }
            .into(),
            MouseDownEvent {
                button: MouseButton::Left,
                position,
                modifiers,
                click_count: 1,
                first_mouse: false,
            }
            .into(),
            MouseUpEvent {
                button: MouseButton::Left,
                position,
                modifiers,
                click_count: 1,
            }
            .into(),
        ] {
            cx.update_window(handle, |_, window, cx| {
                window.dispatch_event(event, cx);
            })
            .expect("the window takes the click");
        }
        cx.run_until_parked();
        let after = draw(cx, handle);
        let mut was: Vec<String> = before
            .flatten()
            .iter()
            .filter_map(|node| node.name.clone())
            .collect();
        let mut new = Vec::new();
        for text in after.flatten().iter().filter_map(|node| node.name.clone()) {
            match was.iter().position(|known| *known == text) {
                Some(at) => {
                    was.swap_remove(at);
                }
                None if !text.trim().is_empty() => new.push(text),
                None => {}
            }
        }
        Some(new)
    }
}
