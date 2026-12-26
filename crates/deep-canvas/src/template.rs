//! Issue #381: a text template (canvas primitives: Text `text@1`, `template`). Each `{path}` slot
//! shows the evaluated value at that path at its own precision, and each number it shows traces to
//! its path's source. This build's slots read data constants (`{data/<name>}`); the check and the
//! text module read templates through this one parser.

use serde_json::{Map, Value};

/// A piece of a template: words as written, or a slot's path and the decimals it names.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Part<'a> {
    Words(&'a str),
    Slot(&'a str, Option<u8>),
}

fn slot_and_decimals(written: &str) -> Part<'_> {
    let named = written.rsplit_once(":.").and_then(|(path, n)| {
        let digits = !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit());
        Some((path, n.parse().ok().filter(|_| digits)?))
    });
    match named {
        Some((path, n)) => Part::Slot(path, Some(n)),
        None => Part::Slot(written, None),
    }
}

/// The template's parts, or the byte offset of a brace that opens no slot or closes none.
pub fn parts(template: &str) -> Result<Vec<Part<'_>>, usize> {
    let mut out = Vec::new();
    let mut rest = template;
    let mut at = 0;
    while let Some(open) = rest.find(['{', '}']) {
        if rest.as_bytes()[open] == b'}' {
            return Err(at + open);
        }
        let Some(close) = rest[open + 1..].find(['{', '}']) else {
            return Err(at + open);
        };
        if rest.as_bytes()[open + 1 + close] == b'{' {
            return Err(at + open);
        }
        if open > 0 {
            out.push(Part::Words(&rest[..open]));
        }
        out.push(slot_and_decimals(&rest[open + 1..open + 1 + close]));
        let next = open + close + 2;
        at += next;
        rest = &rest[next..];
    }
    if !rest.is_empty() {
        out.push(Part::Words(rest));
    }
    Ok(out)
}

/// A slot's value: what it shows, and the source its constant names (`None` for a bare value,
/// which the document holds as written).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Shown {
    pub text: String,
    pub source: Option<String>,
    pub number: bool,
}

/// A number at its own precision: the shortest form that reads back to the same f64.
fn number(n: f64) -> String {
    format!("{n}")
}

pub fn to_decimals(shown: Shown, decimals: Option<u8>) -> Shown {
    let (Some(d), true) = (decimals, shown.number) else {
        return shown;
    };
    let Ok(n) = shown.text.parse::<f64>() else {
        return shown;
    };
    Shown {
        text: fixed(n, d),
        ..shown
    }
}

pub fn fixed(n: f64, d: u8) -> String {
    let d = usize::from(d);
    if !n.is_finite() {
        return format!("{n:.d$}");
    }
    let exact = format!("{:.1100}", n.abs());
    let (whole, part) = exact.split_once('.').unwrap_or((&exact, ""));
    let mut digits: Vec<u8> = whole.bytes().chain(part.bytes().take(d)).collect();
    if part.as_bytes().get(d).is_some_and(|&b| b >= b'5') {
        let at = digits.iter().rposition(|&b| b != b'9');
        digits
            .iter_mut()
            .skip(at.map_or(0, |i| i + 1))
            .for_each(|b| *b = b'0');
        match at {
            Some(i) => digits[i] += 1,
            None => digits.insert(0, b'1'),
        }
    }
    let point = digits.len() - d;
    let mut text: String = digits.into_iter().map(char::from).collect();
    if d > 0 {
        text.insert(point, '.');
    }
    if n < 0.0 && text.bytes().any(|b| (b'1'..=b'9').contains(&b)) {
        text.insert(0, '-');
    }
    text
}

/// Each slot of `template` that shows a story's own number (a number whose constant's source is
/// `story`, Honest numbers): its path and what it shows. Empty for a template that doesn't parse.
pub fn story_numbers<'t>(doc: &Map<String, Value>, template: &'t str) -> Vec<(&'t str, String)> {
    parts(template)
        .unwrap_or_default()
        .into_iter()
        .filter_map(|part| match part {
            Part::Slot(slot, decimals) => value_of(doc, slot)
                .filter(|s| s.number && s.source.as_deref() == Some("story"))
                .map(|s| (slot, to_decimals(s, decimals).text)),
            Part::Words(_) => None,
        })
        .collect()
}

pub const SOURCE_FIELDS: [&str; 3] = ["name", "year", "edition"];

fn shown_as(value: &Value) -> Option<(String, bool)> {
    match value {
        Value::Number(n) => Some((number(n.as_f64()?), true)),
        Value::String(s) => Some((s.clone(), false)),
        _ => None,
    }
}

/// The value at `path` in `doc`: a data constant `data/<name>`, a number or a string, bare or as
/// `{value, source}` (Document envelope). `None` when the path names nothing this build shows.
pub fn value(doc: &Value, path: &str) -> Option<Shown> {
    value_of(doc.as_object()?, path)
}

/// [`value`] in a document's members as they are (#2660: a caller holding them builds no
/// document to read one).
fn value_of(doc: &Map<String, Value>, path: &str) -> Option<Shown> {
    // #504: a figure's readout also reads what moves its parts: an assembly's value (0 when
    // unwritten) and a control's (its value at t where the caller wrote one, else its default),
    // so every number on the card comes from the model that moves the parts.
    let moved = |section: &str, field: &str| -> Option<Option<f64>> {
        let id = path.strip_prefix(section)?.strip_suffix("/value")?;
        let entry = doc.get(section.trim_end_matches('/'))?.get(id)?;
        let first = entry.get("range").and_then(|r| r.get(0));
        Some(
            entry
                .get(field)
                .or_else(|| entry.get("default"))
                .or(first)
                .and_then(Value::as_f64),
        )
    };
    if let Some(v) = moved("assemblies/", "value") {
        return Some(Shown {
            text: number(v.unwrap_or(0.0)),
            source: None,
            number: true,
        });
    }
    if let Some(v) = moved("controls/", "value") {
        return Some(Shown {
            text: number(v?),
            source: None,
            number: true,
        });
    }
    if let Some(credit) = path.strip_prefix("assets/") {
        let (table, field) = credit.split_once("/source/")?;
        let shown = doc.get("assets")?.get(table)?.get("source")?.get(field)?;
        let (text, number) = shown_as(shown)?;
        return SOURCE_FIELDS.contains(&field).then_some(Shown {
            text,
            source: Some(table.to_string()),
            number,
        });
    }
    let name = path.strip_prefix("data/")?;
    let constant = doc.get("data")?.get(name)?;
    let (value, source) = match constant {
        Value::Object(fields) => (
            fields.get("value")?,
            Some(fields.get("source")?.as_str()?.to_string()),
        ),
        bare => (bare, None),
    };
    let (text, number) = shown_as(value)?;
    Some(Shown {
        text,
        source,
        number,
    })
}

/// The value at `path` as `item`'s template reads it: in an overlay that discloses an
/// exaggeration, a bare `factor` or `shown_at` is that exaggeration's (#1183); in a readout a
/// world's output writes, `value` is what it writes at the frame and `value/<i>` its part i
/// (#2248); else [`value`].
pub fn value_in(doc: &Value, item: &str, path: &str) -> Option<Shown> {
    let written = || {
        let part = path.strip_prefix("value")?;
        let v = doc.get("items")?.get(item)?.get("params")?.get("value")?;
        match part.strip_prefix('/') {
            Some(i) => v.get(i.parse::<usize>().ok()?)?.as_f64(),
            None => v.as_f64().filter(|_| part.is_empty()),
        }
    };
    match crate::lengths::slot(doc, item, path).or_else(written) {
        Some(v) => Some(Shown {
            text: number(v),
            source: None,
            number: true,
        }),
        None => value(doc, path),
    }
}

/// #2248: whether `path` is a slot of a readout a world's output writes: `value` or `value/<i>`
/// in an item some world's output names as its `to`, whose value the frame gives at t (Physics
/// output).
pub fn reads_output(doc: &Value, item: &str, path: &str) -> bool {
    let part = path.strip_prefix("value").unwrap_or("-");
    let slot = part.is_empty()
        || part
            .strip_prefix('/')
            .is_some_and(|i| i.parse::<usize>().is_ok());
    let worlds = doc.get("worlds").and_then(Value::as_object);
    slot && worlds.into_iter().flatten().any(|(_, w)| {
        let outputs = w.get("outputs").and_then(Value::as_object);
        outputs
            .into_iter()
            .flatten()
            .any(|(_, o)| o.get("to").and_then(Value::as_str) == Some(item))
    })
}

pub fn ratio_of(path: &str) -> Option<&str> {
    path.strip_prefix("items/")?.strip_suffix("#map_ratio")
}

/// Whether `path` reads a mark set's read-only anchor, `items/<set>#period/by` or
/// `items/<set>#head/<column>`, whose value the frame's rows give at t (Mark set and columns).
pub fn reads_anchor(doc: &Value, path: &str) -> bool {
    if let Some(map) = ratio_of(path) {
        let items = doc.get("items").and_then(Value::as_object);
        return items.is_some_and(|items| {
            items.get(map).and_then(|i| i.get("kind")) == Some(&Value::from("projection@1"))
                && crate::page::scale_at(items, map).is_some()
        });
    }
    let anchor = path
        .strip_prefix("items/")
        .and_then(|p| p.split_once('#'))
        .and_then(|(set, rest)| Some((set, rest.split_once('/')?)));
    let Some((set, (name, field))) = anchor else {
        return false;
    };
    let params = doc.get("items").and_then(|i| i.get(set)?.get("params"));
    let transform = |kind: &str| {
        params
            .and_then(|p| p.get("transforms")?.as_array())
            .is_some_and(|t| t.iter().any(|t| t.get(kind).is_some()))
    };
    match name {
        "period" => field == "by" && transform("periods"),
        "head" => transform("reveal"),
        _ => false,
    }
}

/// The fields of a figure's card (Overlay: `card {fig, title, hint, readout, legend, caption}`)
/// that show text, in the order the card stacks them.
pub const CARD_LINES: [&str; 5] = ["fig", "title", "hint", "readout", "caption"];

/// A figure's card as lines: each text field the document's `card` writes, by name, with its
/// template, in [`CARD_LINES`] order (#504). Empty without a card.
pub fn card_lines(doc: &Value) -> Vec<(&'static str, &str)> {
    let Some(card) = doc.get("card") else {
        return Vec::new();
    };
    CARD_LINES
        .into_iter()
        .filter_map(|f| Some((f, card.get(f)?.as_str()?)))
        .collect()
}

/// The template with each slot replaced by what it shows; `Err` holds the first slot that
/// resolves to nothing, or `None` when a brace is unbalanced.
pub fn expand(doc: &Value, template: &str) -> Result<String, Option<String>> {
    expand_in(doc, "", template)
}

/// [`expand`] for `item`'s own template, whose slots read through [`value_in`].
pub fn expand_in(doc: &Value, item: &str, template: &str) -> Result<String, Option<String>> {
    let mut out = String::new();
    for part in parts(template).map_err(|_| None)? {
        match part {
            Part::Words(w) => out.push_str(w),
            Part::Slot(path, decimals) => out.push_str(
                &to_decimals(
                    value_in(doc, item, path).ok_or(Some(path.to_string()))?,
                    decimals,
                )
                .text,
            ),
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn slots_and_words_split_and_braces_must_pair() {
        assert_eq!(
            parts("Subtract {data/k} from both sides"),
            Ok(vec![
                Part::Words("Subtract "),
                Part::Slot("data/k", None),
                Part::Words(" from both sides")
            ])
        );
        assert_eq!(parts("{data/a}{data/b}").map(|p| p.len()), Ok(2));
        assert_eq!(parts("a } b"), Err(2));
        assert_eq!(parts("a {b"), Err(2));
        assert_eq!(parts("a {b {c}}"), Err(2));
    }

    #[test]
    fn constants_show_at_their_own_precision_with_their_source() {
        let doc = json!({"data": {"k": {"value": 3, "source": "story"}, "x": 2.5, "w": "two"}});
        assert_eq!(
            expand(&doc, "Subtract {data/k} from both sides"),
            Ok("Subtract 3 from both sides".into())
        );
        assert_eq!(
            value(&doc, "data/k").unwrap().source.as_deref(),
            Some("story")
        );
        assert_eq!(
            expand(&doc, "{data/x} and {data/w}"),
            Ok("2.5 and two".into())
        );
        assert_eq!(
            expand(&doc, "{data/missing}"),
            Err(Some("data/missing".into()))
        );
        assert_eq!(
            expand(&doc, "{items/a/params/x}"),
            Err(Some("items/a/params/x".into()))
        );
    }

    /// #2248: in a readout a world's output names, `{value}` shows what the frame wrote there
    /// and `{value/i}` its part i; in any other item, or before a frame writes it, neither is a
    /// value, and only the named readout's slot is one the frame gives.
    #[test]
    fn a_readouts_value_slot_shows_what_its_output_writes_at_the_frame() {
        let mut doc = json!({
            "worlds": {"rig": {"outputs": {"fall": {"from": "ball", "read": "velocity", "to": "vy"}}}},
            "items": {"vy": {"params": {"template": "{value/1} m/s"}}, "other": {"params": {}}},
        });
        assert!(reads_output(&doc, "vy", "value/1") && reads_output(&doc, "vy", "value"));
        assert!(
            !reads_output(&doc, "other", "value/1"),
            "no output names it"
        );
        assert!(!reads_output(&doc, "vy", "value/y") && !reads_output(&doc, "vy", "values"));
        assert_eq!(
            expand_in(&doc, "vy", "{value/1} m/s"),
            Err(Some("value/1".into()))
        );
        doc["items"]["vy"]["params"]["value"] = json!([0.0, -4.905, 0.0]);
        assert_eq!(
            expand_in(&doc, "vy", "{value/1} m/s"),
            Ok("-4.905 m/s".into())
        );
        assert_eq!(
            expand_in(&doc, "vy", "{value/3}"),
            Err(Some("value/3".into()))
        );
        assert_eq!(
            expand_in(&doc, "other", "{value/1}"),
            Err(Some("value/1".into()))
        );
        doc["items"]["vy"]["params"]["value"] = json!(45.5);
        assert_eq!(expand_in(&doc, "vy", "{value}°"), Ok("45.5°".into()));
    }

    #[test]
    fn a_slot_that_names_its_decimals_shows_its_number_rounded_to_them() {
        let doc = json!({
            "worlds": {"rig": {"outputs": {"spin": {"from": "wheel", "read": "angular_velocity", "to": "w"}}}},
            "items": {"w": {"params": {"value": [0.0, -0.04, 114.59436798095703]}}},
            "data": {"k": {"value": 2.25, "source": "story"}, "name": "two"},
        });
        assert_eq!(
            expand_in(&doc, "w", "ω_z = {value/2:.1} °/s"),
            Ok("ω_z = 114.6 °/s".into())
        );
        assert_eq!(
            expand_in(&doc, "w", "{value/2:.0} {value/1:.1} {value/0:.2}"),
            Ok("115 0.0 0.00".into())
        );
        let halves = json!({"data": {"a": 2.5, "b": 0.125, "c": -2.5}});
        assert_eq!(
            expand(&halves, "{data/a:.0} {data/b:.2} {data/c:.0}"),
            Ok("3 0.13 -3".into())
        );
        assert_eq!(expand(&doc, "{data/k:.3}"), Ok("2.250".into()));
        assert_eq!(expand(&doc, "{data/name:.1}"), Ok("two".into()));
        assert_eq!(
            expand_in(&doc, "w", "{value/2}"),
            Ok("114.59436798095703".into())
        );
        assert_eq!(parts("{value:.x}"), Ok(vec![Part::Slot("value:.x", None)]));
        assert_eq!(
            parts("{value:.12}"),
            Ok(vec![Part::Slot("value", Some(12))])
        );
        assert_eq!(
            expand_in(&doc, "w", "{value/2:.x}"),
            Err(Some("value/2:.x".into()))
        );
    }

    #[test]
    fn a_slot_naming_many_decimals_shows_the_number_as_written_to_them() {
        let doc = json!({"data": {"a": -76.41625926578779, "h": 1e60}});
        let a = format!("{:.46}", -76.41625926578779);
        assert_eq!(expand(&doc, "{data/a:.46}"), Ok(a));
        assert_eq!(expand(&doc, "{data/h:.255}"), Ok(format!("{:.255}", 1e60)));
    }

    #[test]
    fn a_tie_too_long_for_a_float_rounds_away_from_zero() {
        let doc =
            json!({"data": {"a": 450_359_962_737_050.25, "b": -0.000_000_596_046_447_753_906_3}});
        assert_eq!(expand(&doc, "{data/a:.1}"), Ok("450359962737050.3".into()));
        assert_eq!(
            expand(&doc, "{data/b:.22}"),
            Ok("-0.0000005960464477539063".into())
        );
    }
}
