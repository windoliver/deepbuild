//! Issue #1348: one set of plain words for everyone. The card, the page, notifications and the run's end notice use
//! only the plain words of `contracts/plain-words.json`, the one list in the repo; a session's page and whatever a row
//! opens keep the real names. A problem on those surfaces reads as what happened and what happens next, never its
//! code, path or stack trace, which stay one click away. The `plain words` lane judges what they draw with
//! [`listed`] and [`trace`].

use std::sync::OnceLock;

use serde_json::Value;

use crate::states::{State, Table, SEND_BACKS};

/// The word list: each internal word with its plain word, longest first, so "pull request" is named before "PR".
pub fn words() -> &'static [(String, String)] {
    // fixed: the plain-words list, read on first use
    static WORDS: OnceLock<Vec<(String, String)>> = OnceLock::new();
    WORDS.get_or_init(|| entries("words"))
}

pub fn detail_only() -> &'static [(String, String)] {
    // fixed: the plain-words list's detail-only words, read on first use
    static WORDS: OnceLock<Vec<(String, String)>> = OnceLock::new();
    WORDS.get_or_init(|| entries("detail_only"))
}

fn entries(key: &str) -> Vec<(String, String)> {
    let list: Value = serde_json::from_str(include_str!("../../../contracts/plain-words.json"))
        .expect("contracts/plain-words.json is JSON");
    let mut words: Vec<(String, String)> = list[key]
        .as_object()
        .unwrap_or_else(|| panic!("contracts/plain-words.json holds a {key} object"))
        .iter()
        .map(|(word, plain)| (word.clone(), plain.as_str().unwrap_or_default().to_owned()))
        .collect();
    words.sort_by_key(|(word, _)| std::cmp::Reverse(word.len()));
    words
}

/// The listed words `text` holds, each with its plain word: as a whole word, in any case, or with a plural ending.
pub fn listed(text: &str) -> Vec<(&'static str, &'static str)> {
    found(words(), text)
}

pub fn detailed(text: &str) -> Vec<(&'static str, &'static str)> {
    found(detail_only(), text)
}

fn found(list: &'static [(String, String)], text: &str) -> Vec<(&'static str, &'static str)> {
    list.iter()
        .filter(|(word, _)| holds(text, word))
        .map(|(word, plain)| (word.as_str(), plain.as_str()))
        .collect()
}

fn holds(text: &str, word: &str) -> bool {
    let (text, word) = (text.to_lowercase(), word.to_lowercase());
    let joins = |c: Option<char>| c.is_some_and(|c| c.is_ascii_alphanumeric());
    text.match_indices(&word).any(|(at, _)| {
        let before = text[..at].chars().next_back();
        let rest = &text[at + word.len()..];
        let rest = rest
            .strip_prefix("es")
            .filter(|after| !joins(after.chars().next()))
            .or_else(|| {
                rest.strip_prefix('s')
                    .filter(|after| !joins(after.chars().next()))
            })
            .unwrap_or(rest);
        !joins(before) && !joins(rest.chars().next())
    })
}

/// The lines of `text` that are a stack trace's: an error's heading, a frame with its file and line, or a
/// traceback's banner, in JavaScript, Python, Rust, Go and the JVM's forms.
pub fn trace(text: &str) -> Vec<&str> {
    text.lines().filter(|line| traced(line.trim())).collect()
}

fn traced(line: &str) -> bool {
    let frame = line.strip_prefix("at ").is_some_and(has_place);
    let heading = line.split_once(':').is_some_and(|(name, _)| {
        !name.contains(' ') && (name.ends_with("Error") || name.ends_with("Exception"))
    });
    let python = line.starts_with("Traceback (most recent call last)")
        || (line.starts_with("File \"") && line.contains("\", line "));
    let rust =
        line.starts_with("thread '") && line.contains("panicked at") || line == "stack backtrace:";
    let go = line.starts_with("goroutine ") && line.ends_with(':');
    frame || heading || python || rust || go
}

/// Whether `text` names a place in a file: `name.ext:line`, with a column or without.
fn has_place(text: &str) -> bool {
    text.split(|c: char| c.is_whitespace() || c == '(' || c == ')')
        .any(|part| {
            let mut pieces = part.rsplitn(3, ':');
            let (last, mid) = (pieces.next(), pieces.next());
            let number = |piece: Option<&str>| {
                piece.is_some_and(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()))
            };
            match (number(last), number(mid), pieces.next()) {
                (true, true, Some(file)) => file.contains('.'),
                (true, false, _) => mid.is_some_and(|file| file.contains('.')),
                _ => false,
            }
        })
}

/// A session's problem as its page row tells it, in plain words: what happened, then what happens next. Only a
/// session whose newest run failed has one; what failed, its output and its trace are on the session's page.
pub fn problem(table: &Table, session: &str) -> Option<(String, String)> {
    let failure = table.failure(session)?;
    let happened = crate::copy::text(if trace(failure).is_empty() {
        "plain.check_unexpected"
    } else {
        "plain.check_error"
    });
    let next = match table.state(session) {
        State::SentBack { round } => {
            crate::copy::fill("plain.agent_fixing", &[&round, &SEND_BACKS])
        }
        State::NeedsYou => crate::copy::text("plain.waits_for_answer").to_owned(),
        State::Blocked => crate::copy::text("plain.waits_unblocked").to_owned(),
        _ if stopped(table, session) => crate::copy::text("plain.stopped_there").to_owned(),
        _ => crate::copy::text("plain.agent_looks_next").to_owned(),
    };
    Some((happened.to_owned(), next))
}

fn stopped(table: &Table, session: &str) -> bool {
    table
        .row_of(&format!("session:{session}"))
        .is_some_and(|row| row["waits_on"] == "you" || row["word"] == "quiet")
}

/// Whether the test build was asked to plant `name` (`DEEP_HUB_PLANT`); never in a build without `env-plants`. The
/// environment is read once, not on every frame that asks (#1457).
pub fn planted(name: &str) -> bool {
    #[cfg(feature = "env-plants")]
    {
        // fixed: DEEP_HUB_PLANT, read on first use
        static PLANT: std::sync::OnceLock<Option<String>> = std::sync::OnceLock::new();
        PLANT
            .get_or_init(|| std::env::var("DEEP_HUB_PLANT").ok())
            .as_deref()
            == Some(name)
    }
    #[cfg(not(feature = "env-plants"))]
    {
        let _ = name;
        false
    }
}

/// `card-line-pr`'s planted card line, and `session-page-line-pr`'s on a session's page.
pub const PLANTED_PR_LINE: &str = "PR #12 is ready for review"; // copy-exception: planted
pub const PLANTED_ATTEMPT_LINE: &str = "attempt 2 started"; // copy-exception: planted
pub const PLANTED_MILESTONE_LINE: &str = "Milestone: Version 1"; // copy-exception: planted
pub const PLANTED_TITLE_LINE: &str = "Version 1"; // copy-exception: planted
pub const PLANTED_ATTEMPTS: &str = "starts another attempt"; // copy-exception: planted

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_listed_word_is_found_whole_in_any_case_and_plural_and_named_with_its_plain_word() {
        assert_eq!(listed("PR #12 is ready"), [("PR", "change to look at")]);
        assert_eq!(listed("two Issues left"), [("issue", "task")]);
        assert_eq!(listed("three branches"), [("branch", "draft")]);
        assert!(listed("a print preview of the repository").contains(&("repository", "project")));
        assert_eq!(listed("a print preview, approved"), []);
        assert_eq!(listed("Cart totals · needs you"), []);
    }

    #[test]
    fn a_failed_check_says_an_agent_looks_next_only_while_one_is_at_work() {
        let next = |row: serde_json::Value| {
            let mut table = Table::default();
            for (at, event) in [
                serde_json::json!({"kind": "session.start", "writer": "hook", "session": "s1", "data": {}}),
                serde_json::json!({"kind": "run.finished", "writer": "core", "session": "s1", "data": {"run": "run:1", "outcome": "failed", "check": "unit"}}),
                serde_json::json!({"kind": "row.set", "writer": "core", "data": row}),
            ]
            .iter_mut()
            .enumerate()
            {
                event["log_pos"] = (at + 1).into();
                event["ts"] = 1.into();
                table.apply(event);
            }
            problem(&table, "s1").expect("the failed check").1
        };
        let row = |word: &str| serde_json::json!({"id": "session:s1", "listed": true, "order": "a", "session": "s1", "word": word});
        assert_eq!(next(row("working")), "The agent looks at it next.");
        assert_ne!(next(row("quiet")), next(row("working")));
    }

    #[test]
    fn a_trace_is_found_by_its_lines_and_a_plain_line_is_not_one() {
        let js = "TypeError: Cannot read properties of undefined (reading 'total')\n    at sumCart (/srv/shop/src/cart.ts:41:17)\n    at /srv/x.js:3:1";
        assert_eq!(trace(js).len(), 3);
        assert_eq!(
            trace("thread 'main' panicked at src/main.rs:4:5:\nboom").len(),
            1
        );
        assert_eq!(
            trace("Traceback (most recent call last):\n  File \"a.py\", line 3, in f").len(),
            2
        );
        assert_eq!(
            trace("A check stopped with an error. It waits for your answer, at 14:20."),
            Vec::<&str>::new()
        );
        assert_eq!(
            trace("Error: a sentence with spaces before the colon"),
            ["Error: a sentence with spaces before the colon"]
        );
        assert_eq!(
            trace("Default: Stop · applies at 14:20"),
            Vec::<&str>::new()
        );
    }
}
