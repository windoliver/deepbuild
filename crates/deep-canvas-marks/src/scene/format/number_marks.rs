use std::cell::Cell;
use std::sync::OnceLock;

use serde_json::{json, Value};

use super::Marks;
use deep_canvas::document::Issue;

pub const TABLE: &str = include_str!("../../../cldr-1129998233/number-marks.tsv");

pub const ROOT: &str = "root";
pub const LOCALE_FALLBACK: &str = "format.locale_fallback";
pub const DIGITS_LATIN: &str = "format.digits_latin";

pub const IGNORES_MINIMUM_GROUPING: &str = "marks_ignore_minimum_grouping";
pub const GROUPS_BY_THREES: &str = "marks_group_by_threes";
pub const PLANTED: [&str; 2] = [IGNORES_MINIMUM_GROUPING, GROUPS_BY_THREES];

thread_local! {
    static PLANTED_NOW: Cell<Option<&'static str>> = const { Cell::new(None) };
}

pub fn with_planted<T>(planted: Option<&str>, run: impl FnOnce() -> T) -> T {
    let named = PLANTED.into_iter().find(|p| Some(*p) == planted);
    let before = PLANTED_NOW.replace(named);
    let out = run();
    PLANTED_NOW.set(before);
    out
}

fn planted(marks: Marks) -> Marks {
    match PLANTED_NOW.get() {
        Some(IGNORES_MINIMUM_GROUPING) => Marks {
            minimum_grouping: 1,
            ..marks
        },
        Some(GROUPS_BY_THREES) if marks.primary > 0 => Marks {
            primary: 3,
            secondary: 3,
            ..marks
        },
        _ => marks,
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Row {
    pub locale: &'static str,
    pub marks: Marks,
    pub digits: &'static str,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Found {
    pub marks: Marks,
    pub shown: &'static str,
    pub fell_to_root: bool,
    pub own_digits: Option<&'static str>,
}

pub fn row(line: &'static str) -> Option<Row> {
    let fields: Vec<&'static str> = line.split('\t').collect();
    let [locale, decimal, group, primary, secondary, minimum, before, after, digits] = fields[..]
    else {
        return None;
    };
    let one = |s: &str| {
        let mut chars = s.chars();
        chars.next().filter(|_| chars.next().is_none())
    };
    let size = |s: &str| s.parse::<usize>().ok().filter(|n| *n <= 9);
    (!locale.is_empty() && !digits.is_empty()).then_some(())?;
    Some(Row {
        locale,
        marks: Marks {
            decimal: one(decimal)?,
            group: one(group)?,
            primary: size(primary)?,
            secondary: size(secondary)?,
            minimum_grouping: size(minimum).filter(|n| *n >= 1)?,
            percent_before: before,
            percent_after: after,
        },
        digits,
    })
}

pub fn rows() -> &'static [Row] {
    // fixed: the rows of number-marks.tsv, parsed on first use
    static ROWS: OnceLock<Vec<Row>> = OnceLock::new();
    ROWS.get_or_init(|| {
        TABLE
            .lines()
            .filter(|l| !l.starts_with('#') && !l.is_empty())
            .map(|l| row(l).unwrap_or_else(|| panic!("number-marks.tsv: a malformed row: {l:?}")))
            .collect()
    })
}

pub fn canonical(tag: &str) -> String {
    tag.split(['-', '_'])
        .enumerate()
        .map(|(i, s)| {
            let alpha = s.bytes().all(|b| b.is_ascii_alphabetic());
            let digits = s.bytes().all(|b| b.is_ascii_digit());
            match s.len() {
                _ if i == 0 => s.to_ascii_lowercase(),
                4 if alpha => {
                    let lower = s.to_ascii_lowercase();
                    lower[..1].to_ascii_uppercase() + &lower[1..]
                }
                2 if alpha => s.to_ascii_uppercase(),
                3 if digits => s.to_string(),
                5.. => s.to_ascii_uppercase(),
                _ => s.to_ascii_lowercase(),
            }
        })
        .collect::<Vec<_>>()
        .join("_")
}

fn find(locale: &str) -> Option<&'static Row> {
    let rows = rows();
    rows.binary_search_by(|r| r.locale.cmp(locale))
        .ok()
        .map(|i| &rows[i])
}

pub fn lookup(tag: &str) -> Found {
    let mut id = canonical(tag);
    loop {
        if let Some(r) = find(&id).filter(|r| r.locale != ROOT) {
            return Found {
                marks: planted(r.marks),
                shown: r.locale,
                fell_to_root: false,
                own_digits: (r.digits != "latn").then_some(r.digits),
            };
        }
        match id.rfind('_') {
            Some(cut) => id.truncate(cut),
            None => break,
        }
    }
    let root = find(ROOT).expect("number-marks.tsv holds the root row");
    Found {
        marks: planted(root.marks),
        shown: ROOT,
        fell_to_root: true,
        own_digits: None,
    }
}

pub fn view_readings(doc: &Value, asked: &str) -> Option<Vec<Issue>> {
    let bound = doc
        .get("bound_values")
        .and_then(Value::as_object)
        .is_some_and(|b| !b.is_empty());
    let items = doc.get("items").and_then(Value::as_object);
    let counted = items
        .into_iter()
        .flatten()
        .any(|(_, i)| crate::scene::counter_of(i).is_some());
    (bound || counted).then(|| readings("", "locale", asked))
}

pub fn readings(id: &str, path: &str, asked: &str) -> Vec<Issue> {
    let found = lookup(asked);
    let notice = |code, actual, what: &str| Issue {
        severity: "notice",
        ..Issue::error(code, id, path.to_string(), actual, what)
    };
    let mut out = Vec::new();
    if found.fell_to_root {
        out.push(notice(
            LOCALE_FALLBACK,
            json!({"asked": asked, "shown": ROOT}),
            "the pinned CLDR release has no number data for the view's locale; its numbers take the root marks",
        ));
    }
    if let Some(digits) = found.own_digits {
        out.push(notice(
            DIGITS_LATIN,
            json!({"locale": asked, "digits": digits}),
            "the locale writes its own digits; its numbers are written with 0 to 9 and its marks for Latin digits",
        ));
    }
    out
}

#[cfg(test)]
mod tests;
