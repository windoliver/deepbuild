use serde_json::Value;

use super::{refuse, Refused};

pub mod number_marks;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Notation {
    #[default]
    Fixed,
    Compact,
    Percent,
    Duration,
    Clock,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Format {
    pub unit: Option<String>,
    pub precision: Option<u32>,
    pub notation: Notation,
    pub sign_always: bool,
    pub ungrouped: bool,
    pub hide_missing: bool,
    pub unit_raised: bool,
    pub ellipsis: bool,
    pub marks: Marks,
}

fn raised(unit: &str) -> String {
    const PLAIN: &str = "0123456789+-=()abcdefghijklmnoprstuvwxyzABDEGHIJKLMNOPRTUVW";
    const RAISED: &str = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻᴬᴮᴰᴱᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾᴿᵀᵁⱽᵂ";
    unit.chars()
        .map(|c| match PLAIN.chars().position(|p| p == c) {
            Some(i) => RAISED.chars().nth(i).unwrap_or(c),
            None => c,
        })
        .collect()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Marks {
    pub group: char,
    pub decimal: char,
    pub primary: usize,
    pub secondary: usize,
    pub minimum_grouping: usize,
    pub percent_before: &'static str,
    pub percent_after: &'static str,
}

impl Default for Marks {
    fn default() -> Self {
        Marks::of("en")
    }
}

impl Marks {
    pub fn of(locale: &str) -> Marks {
        number_marks::lookup(locale).marks
    }

    fn grouped(&self, int: &str) -> String {
        let digits: Vec<char> = int.chars().collect();
        let n = digits.len();
        if self.primary == 0 || n < self.primary + self.minimum_grouping {
            return int.to_string();
        }
        let mut cuts = Vec::new();
        let mut at = self.primary;
        while at < n {
            cuts.push(n - at);
            at += self.secondary.max(1);
        }
        let mut out = String::new();
        for (i, c) in digits.into_iter().enumerate() {
            if cuts.contains(&i) {
                out.push(self.group);
            }
            out.push(c);
        }
        out
    }
}

impl Format {
    pub(crate) fn read(
        value: Option<&Value>,
        missing: Option<&Value>,
        path: &str,
    ) -> Result<Format, Refused> {
        let mut f = Format {
            hide_missing: match missing.and_then(Value::as_str) {
                None | Some("dash") => false,
                Some("hide") => true,
                Some(_) => return refuse("bad_format", format!("{path}/missing")),
            },
            ..Format::default()
        };
        let Some(value) = value else { return Ok(f) };
        let Value::Object(map) = value else {
            return refuse("bad_format", format!("{path}/format"));
        };
        f.unit = map.get("unit").and_then(Value::as_str).map(str::to_string);
        f.precision = match map.get("precision") {
            None => None,
            Some(p) => match p.as_u64().filter(|p| *p <= 12) {
                Some(p) => Some(p as u32),
                None => return refuse("bad_format", format!("{path}/format/precision")),
            },
        };
        f.notation = match map.get("notation").and_then(Value::as_str) {
            None | Some("fixed") => Notation::Fixed,
            Some("compact") => Notation::Compact,
            Some("percent") => Notation::Percent,
            Some("duration") => Notation::Duration,
            Some("clock") => Notation::Clock,
            Some(_) => return refuse("format_notation", format!("{path}/format/notation")),
        };
        if f.notation == Notation::Duration
            && f.unit.as_deref().is_some_and(|u| u != "s" && u != "ms")
        {
            return refuse("bad_format", format!("{path}/format/unit"));
        }
        f.sign_always = match map.get("sign").and_then(Value::as_str) {
            None | Some("auto") => false,
            Some("always") => true,
            Some(_) => return refuse("bad_format", format!("{path}/format/sign")),
        };
        f.ungrouped = match map.get("group").and_then(Value::as_str) {
            None | Some("locale") => false,
            Some("none") => true,
            Some(_) => return refuse("bad_format", format!("{path}/format/group")),
        };
        f.unit_raised = match map.get("unit_at").and_then(Value::as_str) {
            None | Some("after") => false,
            Some("super") => true,
            Some(_) => return refuse("bad_format", format!("{path}/format/unit_at")),
        };
        f.ellipsis = match map.get("ellipsis") {
            None => false,
            Some(Value::Bool(b)) => *b,
            Some(_) => return refuse("bad_format", format!("{path}/format/ellipsis")),
        };
        Ok(f)
    }

    pub fn show(&self, reading: Option<f64>) -> String {
        let Some(n) = reading else {
            return if self.hide_missing {
                String::new()
            } else {
                "—".into()
            };
        };
        let mut prefix = "";
        let (body, suffix) = match self.notation {
            Notation::Fixed => (self.digits(n.abs(), self.precision), String::new()),
            Notation::Percent => {
                prefix = self.marks.percent_before;
                (
                    self.digits(n.abs() * 100.0, self.precision),
                    self.marks.percent_after.into(),
                )
            }
            Notation::Compact => self.compact(n.abs()),
            Notation::Duration => (self.duration(n.abs()), String::new()),
            Notation::Clock => {
                let s = n.abs().floor() as u64;
                (
                    format!("{:02}:{:02}:{:02}", s / 3600, s / 60 % 60, s % 60),
                    String::new(),
                )
            }
        };
        let sign = if n < 0.0 && body.chars().any(|c| c.is_ascii_digit() && c != '0') {
            "−"
        } else if self.sign_always && n >= 0.0 {
            "+"
        } else {
            ""
        };
        let unit = match (&self.unit, self.notation) {
            (_, Notation::Percent | Notation::Duration | Notation::Clock) => String::new(),
            (Some(u), _) if self.unit_raised => raised(u),
            (Some(u), _) if u == "%" || u == "°" => u.clone(),
            (Some(u), _) => format!(" {u}"),
            (None, _) => String::new(),
        };
        let more = if self.ellipsis { "…" } else { "" };
        format!("{sign}{prefix}{body}{suffix}{unit}{more}")
    }

    fn digits(&self, v: f64, precision: Option<u32>) -> String {
        let body = match precision {
            Some(p) => format!("{:.*}", p as usize, v),
            None if v.fract() == 0.0 && v < 1e15 => format!("{}", v as i64),
            None => format!("{v}"),
        };
        let (int, frac) = match body.split_once('.') {
            Some((i, f)) => (i.to_string(), Some(f.to_string())),
            None => (body, None),
        };
        let grouped = if self.ungrouped {
            int
        } else {
            self.marks.grouped(&int)
        };
        match frac {
            Some(frac) => format!("{grouped}{}{frac}", self.marks.decimal),
            None => grouped,
        }
    }

    fn compact(&self, v: f64) -> (String, String) {
        const STEPS: [(f64, &str); 5] =
            [(1.0, ""), (1e3, "K"), (1e6, "M"), (1e9, "B"), (1e12, "T")];
        let precision = self.precision.unwrap_or(1);
        let scale = deep_canvas::ops::powi(10.0, precision as i32);
        let round = |x: f64| (x * scale).round() / scale;
        let mut pick = STEPS.iter().rposition(|(step, _)| v >= *step).unwrap_or(0);
        while pick > 0 && pick + 1 < STEPS.len() && round(v / STEPS[pick].0) >= 1000.0 {
            pick += 1;
        }
        if pick == 0 {
            return (self.digits(v, self.precision), String::new());
        }
        let (step, letter) = STEPS[pick];
        (self.digits(round(v / step), Some(precision)), letter.into())
    }

    fn duration(&self, v: f64) -> String {
        let seconds = if self.unit.as_deref() == Some("ms") {
            v / 1000.0
        } else {
            v
        };
        if seconds < 1.0 {
            return format!(
                "{} ms",
                self.digits(seconds * 1000.0, Some(self.precision.unwrap_or(0)))
            );
        }
        if seconds < 60.0 {
            let p = self.precision.unwrap_or(1);
            let mut text = self.digits(seconds, Some(p));
            let zero = format!("{}0", self.marks.decimal);
            if self.precision.is_none() && text.ends_with(&zero) {
                text.truncate(text.len() - zero.len());
            }
            return format!("{text} s");
        }
        let whole = seconds.round() as i64;
        if whole < 3600 {
            format!("{} min {:02} s", whole / 60, whole % 60)
        } else {
            let minutes = (seconds / 60.0).round() as i64;
            format!("{} h {:02} min", minutes / 60, minutes % 60)
        }
    }
}
