//! Issue #2615: program status (OSC 7501) as the design's Program status gives it, revision 0.4
//! of the protocol. A report is `key=value` pairs joined by `:`; [`read`] keeps it or drops it
//! whole, [`Records`] keeps one record per `id`, and [`reading`] is the line a session's row
//! shows for one. A report is a reading only: nothing here sets a state.

use std::collections::BTreeMap;

/// The states a report may hold, which the query's answer lists; `clear` removes records.
pub const STATES: [&str; 5] = ["idle", "working", "done", "blocked", "error"];
/// What a blocked program waits on.
pub const KINDS: [&str; 3] = ["permission", "question", "auth"];
/// The query's answer, before the end the query was ended with.
pub const ANSWER: &str =
    "\x1b]7501;?:states=idle,working,done,blocked,error:kinds=permission,question,auth";
/// The longest sequence, from `ESC` through its end.
pub const SEQUENCE_BYTES: usize = 4096;
/// The most records a terminal keeps; past it the least recently updated goes.
pub const RECORDS: usize = 256;
/// A reading's length on the row, in characters.
pub const READING_CHARS: usize = 200;

/// One record: the last report kept for its `id`, its text decoded.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Report {
    /// The record's path, `""` for the root record.
    pub id: String,
    /// One of [`STATES`], or `clear`.
    pub state: String,
    pub kind: Option<String>,
    pub app: Option<String>,
    pub progress: Option<u8>,
    pub msg: Option<String>,
    pub title: Option<String>,
}

/// Why a report was dropped whole: one of the design's rules, by name.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Dropped {
    NoState,
    UnknownState,
    Id,
    Text,
    Size,
}

const fn word(c: u8) -> bool {
    c.is_ascii_alphanumeric() || matches!(c, b'_' | b'.' | b'+' | b'-')
}

fn id_ok(id: &str) -> bool {
    id.len() <= 128
        && id.split('/').count() <= 8
        && id
            .split('/')
            .all(|s| (1..=32).contains(&s.len()) && s.bytes().all(word))
}

/// Standard base64 with or without its padding; None when it doesn't decode.
fn unbase64(text: &str) -> Option<Vec<u8>> {
    let body = text.trim_end_matches('=');
    if text.len() - body.len() > 2 || body.len() % 4 == 1 {
        return None;
    }
    let mut out = Vec::with_capacity(body.len() * 3 / 4);
    let (mut bits, mut held) = (0u32, 0u32);
    for c in body.bytes() {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        };
        bits = (bits << 6) | u32::from(v);
        held += 6;
        if held >= 8 {
            held -= 8;
            out.push((bits >> held) as u8);
        }
    }
    Some(out)
}

/// A `msg` or `title`: decoded under its limits, UTF-8 with no control character.
fn text(value: &str, encoded: usize, decoded: usize) -> Result<String, Dropped> {
    if value.len() > encoded {
        return Err(Dropped::Size);
    }
    let bytes = unbase64(value).ok_or(Dropped::Text)?;
    if bytes.len() > decoded {
        return Err(Dropped::Size);
    }
    let t = String::from_utf8(bytes).map_err(|_| Dropped::Text)?;
    if t.chars().any(char::is_control) {
        return Err(Dropped::Text);
    }
    Ok(t)
}

/// A report's body, what follows `ESC ] 7501 ;`, its sequence `bytes` long: kept, or dropped
/// whole. A pair with no `=` or a value outside its form is skipped, an unknown key ignored, and
/// an unknown `kind` or `app` or a `progress` out of range read as absent.
pub fn read(bytes: usize, body: &str) -> Result<Report, Dropped> {
    if bytes > SEQUENCE_BYTES {
        return Err(Dropped::Size);
    }
    let mut pairs = BTreeMap::new();
    for pair in body.split(':') {
        let Some((k, v)) = pair.split_once('=') else {
            continue;
        };
        let (k, v) = (k.trim(), v.trim());
        if k.len() > 16 {
            return Err(Dropped::Size);
        }
        let value_ok = v
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"_.,+/=-".contains(&c));
        if !k.is_empty() && k.bytes().all(|c| c.is_ascii_lowercase()) && value_ok {
            pairs.insert(k, v);
        }
    }
    let state = *pairs.get("state").ok_or(Dropped::NoState)?;
    if state != "clear" && !STATES.contains(&state) {
        return Err(Dropped::UnknownState);
    }
    let id = pairs.get("id").copied().unwrap_or("");
    if pairs.contains_key("id") && !id_ok(id) {
        return Err(Dropped::Id);
    }
    let app = pairs.get("app").copied();
    if app.is_some_and(|a| a.len() > 32) {
        return Err(Dropped::Size);
    }
    let msg = pairs.get("msg").map(|m| text(m, 2732, 2048)).transpose()?;
    let title = pairs.get("title").map(|t| text(t, 256, 192)).transpose()?;
    let active = matches!(state, "working" | "blocked");
    Ok(Report {
        id: id.to_string(),
        state: state.to_string(),
        kind: pairs
            .get("kind")
            .filter(|k| state == "blocked" && KINDS.contains(k))
            .map(|k| k.to_string()),
        app: app
            .filter(|a| !a.is_empty() && a.bytes().all(word))
            .map(str::to_string),
        progress: pairs
            .get("progress")
            .filter(|_| active)
            .and_then(|p| p.parse::<u8>().ok())
            .filter(|p| *p <= 100),
        msg,
        title,
    })
}

/// A terminal's records, one per `id`, each with when it was last replaced.
#[derive(Clone, Debug, Default)]
pub struct Records {
    kept: BTreeMap<String, (u64, Report)>,
    tick: u64,
}

impl Records {
    /// A kept report replaces its record whole; `clear` removes the record its `id` names and
    /// every record beneath it, and with no `id` all of them.
    pub fn apply(&mut self, report: Report) {
        if report.state == "clear" {
            let id = report.id;
            let beneath = format!("{id}/");
            self.kept
                .retain(|k, _| !(id.is_empty() || *k == id || k.starts_with(&beneath)));
            return;
        }
        self.tick += 1;
        self.kept.insert(report.id.clone(), (self.tick, report));
        while self.kept.len() > RECORDS {
            let oldest = self.kept.iter().min_by_key(|(_, (t, _))| *t).map(|(k, _)| k.clone());
            if let Some(k) = oldest {
                self.kept.remove(&k);
            }
        }
    }

    /// The program exited or the shell took its terminal back: `working` and `blocked` go.
    pub fn ended(&mut self) {
        self.kept
            .retain(|_, (_, r)| !matches!(r.state.as_str(), "working" | "blocked"));
    }

    /// The records, by `id`.
    pub fn all(&self) -> impl Iterator<Item = &Report> {
        self.kept.values().map(|(_, r)| r)
    }
}

/// Text as a card draws it (#1583, the same set as crates/deep-app/src/question.rs `visible`):
/// each control, direction or invisible formatting character as its escape.
fn drawn(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '\u{0}'..='\u{1f}' | '\u{7f}'..='\u{9f}' => {
                out.push_str(&format!("\\x{:02x}", c as u32))
            }
            '\u{61c}'
            | '\u{200b}'
            | '\u{200e}'
            | '\u{200f}'
            | '\u{2028}'..='\u{202e}'
            | '\u{2060}'..='\u{2064}'
            | '\u{2066}'..='\u{206f}'
            | '\u{feff}'
            | '\u{fff9}'..='\u{fffb}'
            | '\u{e0000}'..='\u{e007f}' => out.push_str(&format!("\\u{{{:x}}}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

/// The line a session's row shows for a kept report: its state, its kind and its message, cut to
/// [`READING_CHARS`].
pub fn reading(report: &Report) -> String {
    let mut line = format!("its terminal's program reports {}", report.state);
    if let Some(kind) = &report.kind {
        line.push_str(&format!(" ({kind})"));
    }
    if let Some(msg) = &report.msg {
        line.push_str(&format!(": {}", drawn(msg)));
    }
    line.chars().take(READING_CHARS).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kept(body: &str) -> Report {
        read(body.len() + 9, body).expect("kept")
    }

    #[test]
    fn reads_pairs_and_decodes_text() {
        let r = kept("state=blocked:kind=permission:app=claude-code:msg=QXBwcm92ZSBkZXBsb3k/:pad");
        assert_eq!(r.state, "blocked");
        assert_eq!(r.kind.as_deref(), Some("permission"));
        assert_eq!(r.app.as_deref(), Some("claude-code"));
        assert_eq!(r.msg.as_deref(), Some("Approve deploy?"));
        assert_eq!(
            reading(&r),
            "its terminal's program reports blocked (permission): Approve deploy?"
        );
        assert_eq!(kept(" state = done ").state, "done");
        assert_eq!(kept("state=working:kind=auth:progress=101").kind, None);
        assert_eq!(kept("state=working:progress=40").progress, Some(40));
        assert_eq!(kept("state=idle:msg=aGk").msg.as_deref(), Some("hi"));
    }

    #[test]
    fn drops_whole_what_the_design_drops() {
        let drop = |body: &str| read(body.len() + 9, body).err();
        assert_eq!(drop("app=x"), Some(Dropped::NoState));
        assert_eq!(drop("state=paused"), Some(Dropped::UnknownState));
        assert_eq!(drop("state=done:id=a/b/c/d/e/f/g/h/i"), Some(Dropped::Id));
        assert_eq!(drop("state=done:id=a//b"), Some(Dropped::Id));
        assert_eq!(drop("state=done:msg=bGluZSBvbmUKbGluZSB0d28="), Some(Dropped::Text));
        assert_eq!(drop("state=done:msg=%%%"), None);
        assert_eq!(drop("state=done:msg=QQ=Q"), Some(Dropped::Text));
        assert_eq!(drop("state=done:abcdefghijklmnopq=1"), Some(Dropped::Size));
        assert_eq!(read(4097, "state=done").err(), Some(Dropped::Size));
        assert!(read(4096, "state=done").is_ok());
        assert!(kept("state=done:id=a/b/c/d/e/f/g/h").id.len() == 15);
    }

    #[test]
    fn records_clear_beneath_and_end_with_the_program() {
        let mut rs = Records::default();
        for body in [
            "state=idle",
            "state=working:id=a",
            "state=blocked:id=a/b",
            "state=done:id=ab",
        ] {
            rs.apply(kept(body));
        }
        rs.apply(kept("state=clear:id=a"));
        let ids: Vec<_> = rs.all().map(|r| r.id.as_str()).collect();
        assert_eq!(ids, ["", "ab"]);
        rs.apply(kept("state=working:id=w"));
        rs.ended();
        let ids: Vec<_> = rs.all().map(|r| r.id.as_str()).collect();
        assert_eq!(ids, ["", "ab"]);
        rs.apply(kept("state=clear"));
        assert_eq!(rs.all().count(), 0);
        for i in 0..=RECORDS {
            rs.apply(kept(&format!("state=done:id=r{i}")));
        }
        assert_eq!(rs.all().count(), RECORDS);
        assert!(!rs.all().any(|r| r.id == "r0"));
    }

    #[test]
    fn a_reading_draws_hidden_characters_and_is_cut() {
        let r = Report {
            msg: Some(format!("a\u{202e}b{}", "x".repeat(300))),
            ..kept("state=done")
        };
        let line = reading(&r);
        assert!(line.contains("a\\u{202e}b"));
        assert_eq!(line.chars().count(), READING_CHARS);
    }
}
