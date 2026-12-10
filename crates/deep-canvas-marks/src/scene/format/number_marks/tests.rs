use serde_json::json;

use super::*;
use crate::scene::Format;

struct Seeded(u64);

impl Seeded {
    fn next(&mut self) -> u64 {
        self.0 = self
            .0
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        self.0 >> 33
    }

    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }

    fn pick<'a, T>(&mut self, from: &'a [T]) -> &'a T {
        &from[self.below(from.len() as u64) as usize]
    }
}

fn shown(locale: &str, format: serde_json::Value, n: f64) -> String {
    let mut f = Format::read(Some(&format), None, "f").unwrap();
    f.marks = Marks::of(locale);
    f.show(Some(n))
}

fn fixed(locale: &str, n: f64) -> String {
    shown(locale, json!({"precision": 1, "group": "locale"}), n)
}

#[test]
fn a_view_keeps_its_region_greek_and_mexican_marks_differ() {
    assert_eq!(fixed("el", 1234.5), "1.234,5");
    assert_eq!(fixed("es-MX", 1234.5), "1,234.5");
    assert_eq!(lookup("es-MX").shown, "es_MX");
    assert_eq!(lookup("es-AR").shown, "es_AR");
}

#[test]
fn spanish_and_polish_group_only_past_their_minimum_grouping_digits() {
    assert_eq!(fixed("es", 1234.5), "1234,5");
    assert_eq!(fixed("pl", 1234.5), "1234,5");
    assert_eq!(fixed("es", 12345.6), "12.345,6");
    assert_eq!(fixed("pl", 12345.6), "12\u{a0}345,6");
}

#[test]
fn hindi_and_indian_english_group_by_three_then_two() {
    assert_eq!(fixed("hi", 1234567.8), "12,34,567.8");
    assert_eq!(fixed("en-IN", 1234567.8), "12,34,567.8");
}

#[test]
fn a_percent_follows_its_locale_s_pattern() {
    let percent = |l| shown(l, json!({"notation": "percent"}), 0.25);
    assert_eq!(percent("en"), "25%");
    assert_eq!(percent("de"), "25\u{a0}%");
    assert_eq!(percent("tr"), "%25");
}

#[test]
fn the_space_group_marks_are_the_release_s_by_code_point() {
    for l in ["nb", "sv", "fi", "cs", "ru"] {
        assert_eq!(fixed(l, 12345.6), "12\u{a0}345,6", "{l}");
    }
    assert_eq!(fixed("fr", 12345.6), "12\u{202f}345,6");
}

#[test]
fn a_tag_with_no_data_takes_the_root_marks_and_says_so_once() {
    assert_eq!(fixed("qaa", 1234.5), "1,234.5");
    let doc =
        json!({"bound_values": {"b": {"target": "items/t/params/text", "source": "reading:r"}}});
    let read = view_readings(&doc, "qaa").unwrap();
    assert_eq!(read.len(), 1);
    assert_eq!(read[0].code, LOCALE_FALLBACK);
    assert_eq!(read[0].actual, json!({"asked": "qaa", "shown": "root"}));
    assert!(view_readings(&doc, "en").unwrap().is_empty());
    assert!(view_readings(&json!({"items": {}}), "qaa").is_none());
}

#[test]
fn a_locale_with_its_own_digits_is_written_in_latin_digits_and_says_so() {
    assert_eq!(fixed("ar-EG", 1234.5), "1,234.5");
    let read = readings("", "locale", "ar-EG");
    assert_eq!(read.len(), 1);
    assert_eq!(read[0].code, DIGITS_LATIN);
    assert_eq!(read[0].actual["locale"], "ar-EG");
    assert!(readings("", "locale", "ar").is_empty());
}

#[test]
fn the_table_parses_whole_in_byte_order_with_a_root_row() {
    let lines = TABLE
        .lines()
        .filter(|l| !l.starts_with('#') && !l.is_empty());
    assert_eq!(rows().len(), lines.count());
    assert!(rows().windows(2).all(|w| w[0].locale < w[1].locale));
    assert!(rows().iter().any(|r| r.locale == ROOT));
    assert!(TABLE.starts_with("# CLDR 48.2 (commit 11299982335beb974c1c63c45265184e759c0f41)"));
}

#[test]
fn property_grouping_keeps_every_digit_and_cuts_at_the_locale_s_sizes() {
    let mut rng = Seeded(2057);
    for _ in 0..5000 {
        let marks = Marks {
            primary: rng.below(5) as usize,
            secondary: 1 + rng.below(4) as usize,
            minimum_grouping: 1 + rng.below(3) as usize,
            ..rng.pick(rows()).marks
        };
        let n = 1 + rng.below(19) as usize;
        let int: String = (0..n)
            .map(|i| char::from(b'0' + (rng.below(9) as u8 + u8::from(i > 0)) % 10))
            .collect();
        let out = marks.grouped(&int);
        let parts: Vec<&str> = out.split(marks.group).collect();
        assert_eq!(parts.concat(), int, "{marks:?} {int}");
        if marks.primary == 0 || n < marks.primary + marks.minimum_grouping {
            assert_eq!(parts.len(), 1, "{marks:?} {int} → {out}");
            continue;
        }
        let (last, inner) = parts.split_last().unwrap();
        assert_eq!(last.len(), marks.primary, "{marks:?} {int} → {out}");
        assert!(
            inner[1..].iter().all(|p| p.len() == marks.secondary),
            "{marks:?} {int} → {out}"
        );
        assert!(
            (1..=marks.secondary).contains(&inner[0].len()),
            "{marks:?} {int} → {out}"
        );
    }
}

#[test]
fn property_english_grouping_is_the_thousands_grouping_it_always_was() {
    let mut rng = Seeded(538);
    let en = Format::default();
    for _ in 0..2000 {
        let v = (rng.next() % 10_000_000_000) as f64
            / [1.0, 10.0, 100.0, 1000.0][rng.below(4) as usize];
        let digits = format!("{v}");
        let (int, frac) = digits.split_once('.').unwrap_or((&digits, ""));
        let mut threes = String::new();
        for (i, c) in int.chars().enumerate() {
            if i > 0 && (int.len() - i) % 3 == 0 {
                threes.push(',');
            }
            threes.push(c);
        }
        let want = if frac.is_empty() {
            threes
        } else {
            format!("{threes}.{frac}")
        };
        assert_eq!(en.show(Some(v)), want);
    }
}

#[test]
fn property_a_row_written_from_its_fields_reads_back_and_a_wrong_one_is_refused() {
    let mut rng = Seeded(48);
    for _ in 0..2000 {
        let r = *rng.pick(rows());
        let m = r.marks;
        let fields = [
            r.locale.to_string(),
            m.decimal.to_string(),
            m.group.to_string(),
            m.primary.to_string(),
            m.secondary.to_string(),
            m.minimum_grouping.to_string(),
            m.percent_before.to_string(),
            m.percent_after.to_string(),
            r.digits.to_string(),
        ];
        let line: &'static str = Box::leak(fields.join("\t").into_boxed_str());
        assert_eq!(row(line), Some(r));
        let drop = rng.below(fields.len() as u64) as usize;
        let short: Vec<&str> = (0..fields.len())
            .filter(|i| *i != drop)
            .map(|i| fields[i].as_str())
            .collect();
        assert_eq!(row(Box::leak(short.join("\t").into_boxed_str())), None);
        let mut bad = fields.clone();
        bad[*rng.pick(&[1usize, 2, 3, 5])] = rng.pick(&["", "xx", "-1", "10"]).to_string();
        assert_eq!(
            row(Box::leak(bad.join("\t").into_boxed_str())),
            None,
            "{bad:?}"
        );
    }
}

#[test]
fn property_a_tag_finds_its_longest_listed_ancestor_else_the_root() {
    let mut rng = Seeded(4647);
    let extra = ["x", "u", "nu", "latn", "ZZ", "419", "Hant", "qaa", "POSIX"];
    for _ in 0..3000 {
        let base = rng.pick(rows()).locale.to_string();
        let mut tag = base.replace('_', if rng.below(2) == 0 { "-" } else { "_" });
        for _ in 0..rng.below(3) {
            tag = format!("{tag}-{}", rng.pick(&extra));
        }
        if rng.below(2) == 0 {
            tag = tag.to_ascii_lowercase();
        }
        let found = lookup(&tag);
        let id = canonical(&tag);
        assert_eq!(canonical(&id), id);
        assert!(
            id == found.shown || id.starts_with(&format!("{}_", found.shown)) || found.fell_to_root,
            "{tag} → {}",
            found.shown
        );
        let longer = id
            .match_indices('_')
            .map(|(i, _)| &id[..i])
            .chain([id.as_str()])
            .filter(|p| p.len() > found.shown.len())
            .any(|p| find(p).is_some_and(|r| r.locale != ROOT));
        assert!(
            !longer,
            "{tag}: a longer listed ancestor than {}",
            found.shown
        );
        assert_eq!(found.fell_to_root, found.shown == ROOT);
    }
}
