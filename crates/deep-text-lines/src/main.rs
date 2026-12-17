use deep_fonts as _;
use std::io::{self, BufRead, Write};
use std::time::Instant;

use serde_json::{json, Map, Value};

use deep_text::cache::{self, Planted};
use deep_text::fonts::SHIPPED_FALLBACK;
use deep_text::{face_of, unicode, Align, Columns, Dir, Flow, Role, Shaper, Spec, FACES};

fn bad_input() -> Value {
    json!({"ok": false, "code": "bad_input"})
}

fn refused(code: &str) -> Value {
    json!({"ok": false, "code": code})
}

fn number(input: &Map<String, Value>, key: &str, default: f32) -> Option<f32> {
    match input.get(key) {
        None | Some(Value::Null) => Some(default),
        Some(value) => value.as_f64().map(|n| n as f32).filter(|n| n.is_finite()),
    }
}

fn read_spec(input: &Map<String, Value>) -> Result<(Spec<'_>, Option<f32>, Option<&str>), Value> {
    let Some(text) = input.get("text").and_then(Value::as_str) else {
        return Err(bad_input());
    };
    let bound = match input.get("number") {
        None | Some(Value::Null) => false,
        Some(Value::Bool(bound)) => *bound,
        Some(_) => return Err(bad_input()),
    };
    let role = match input.get("font") {
        None | Some(Value::Null) => Role::Body,
        Some(Value::String(name)) => match Role::parse(name) {
            Some(role) => role,
            None => return Err(refused("bad_font")),
        },
        Some(_) => return Err(bad_input()),
    };
    let (Some(size), Some(weight)) = (number(input, "size", 13.), number(input, "weight", 400.))
    else {
        return Err(bad_input());
    };
    if size <= 0. || !(1. ..=1000.).contains(&weight.round()) {
        return Err(bad_input());
    }
    let tabular = match input.get("numerals").and_then(Value::as_str) {
        None => bound,
        Some("tabular") => true,
        Some("proportional") => false,
        Some(_) => return Err(bad_input()),
    };
    let (width, height) = match input.get("box") {
        None | Some(Value::Null) => (None, None),
        Some(Value::Object(limits)) => {
            let (Some(w), Some(h)) = (number(limits, "w", f32::NAN), number(limits, "h", f32::NAN))
            else {
                return Err(bad_input());
            };
            if w < 0. || h < 0. {
                return Err(bad_input());
            }
            (
                Some(w).filter(|w| !w.is_nan()),
                Some(h).filter(|h| !h.is_nan()),
            )
        }
        Some(_) => return Err(bad_input()),
    };
    let max_lines = match input.get("max_lines") {
        None | Some(Value::Null) => None,
        Some(value) => match value.as_u64().and_then(|n| u16::try_from(n).ok()) {
            Some(n) => Some(n),
            None => return Err(bad_input()),
        },
    };
    let mask = match input.get("overflow") {
        None | Some(Value::Null) => false,
        Some(Value::String(overflow)) if overflow == "ellipsis" => false,
        Some(Value::String(overflow)) if overflow == "mask" => true,
        Some(_) => return Err(bad_input()),
    };
    let widest = match input.get("widest") {
        None | Some(Value::Null) => None,
        Some(Value::String(widest)) => Some(widest.as_str()),
        Some(_) => return Err(bad_input()),
    };
    let line_height = match input.get("line_height") {
        None | Some(Value::Null) => None,
        Some(v) => match v
            .as_f64()
            .map(|h| h as f32)
            .filter(|h| h.is_finite() && *h > 0.)
        {
            Some(h) => Some(h),
            None => return Err(bad_input()),
        },
    };
    let flow = match input.get("flow").map(Value::as_str) {
        None | Some(Some("horizontal")) => Flow::Horizontal,
        Some(Some(f @ ("vertical_rl" | "vertical_lr"))) => Flow::Vertical(Columns {
            height,
            ..Columns::new(f == "vertical_rl")
        }),
        Some(_) => return Err(bad_input()),
    };
    let spec = Spec {
        text,
        family: role.family(),
        fallback: &[],
        lang: None,
        size,
        weight: weight.round() as u16,
        line_height,
        width,
        max_lines,
        align: Align::Start,
        bound,
        tabular,
        mask,
        spans: &[],
        gap: 0.,
        indent: 0.,
        flow,
        zoom: 1.,
        scope: 0,
    };
    Ok((spec, height, widest))
}

fn fit_line(shaper: &mut Shaper, input: &Map<String, Value>) -> Value {
    let (spec, height, widest) = match read_spec(input) {
        Ok((spec, height, widest)) => (
            Spec {
                fallback: SHIPPED_FALLBACK,
                ..spec
            },
            height,
            widest,
        ),
        Err(refusal) => return refusal,
    };
    let vertical = matches!(spec.flow, Flow::Vertical(_));
    let across = if vertical { spec.width } else { height };
    let fits_height =
        |lines: usize| across.is_none_or(|h| lines as f32 * spec.line_height() <= h + 0.01);
    let own = shaper.fit(&spec, None);
    let mut fits = own.fits && fits_height(own.lines);
    if let Some(widest) = widest {
        let widest = shaper.fit(&spec, Some(widest));
        fits = fits && widest.fits && fits_height(widest.lines);
    }
    let shaped = shaper.shape(&spec);
    json!({
        "ok": true,
        "fits": fits,
        "width": shaped.width,
        "height": if vertical { shaped.height } else { shaped.lines as f32 * spec.line_height() },
        "lines": shaped.lines,
        "shown": shaped.shown,
        "numerals": own.numerals,
        "overflow": own.overflow,
    })
}

fn shaped_reply(shaper: &mut Shaper, input: &Map<String, Value>) -> Value {
    let (spec, _, _) = match read_spec(input) {
        Ok(read) => read,
        Err(refusal) => return refusal,
    };
    let Some(with_run) = (match input.get("run") {
        None | Some(Value::Null) => Some(false),
        Some(run) => run.as_bool(),
    }) else {
        return bad_input();
    };
    cache::take_log();
    let began = Instant::now();
    let shaped = shaper.shape(&spec);
    let ms = began.elapsed().as_secs_f64() * 1e3;
    let log: Vec<Value> = cache::take_log()
        .iter()
        .map(|s| json!({"text": s.key.text(), "glyphs": s.glyphs}))
        .collect();
    let (layout, shape) = cache::stats();
    let held = |s: cache::Stats| json!({"entries": s.entries, "bytes": s.bytes, "bound": s.bound, "hits": s.hits});
    let mut reply = json!({
        "ok": true,
        "glyphs": shaped.glyphs.len(),
        "width": shaped.width,
        "shown": shaped.shown,
        "shaped": log,
        "ms": ms,
        "cache": {"entries": layout.entries, "bytes": layout.bytes, "bound": layout.bound},
        "caches": {"shape": held(shape), "layout": held(layout)},
    });
    if with_run {
        let glyphs: Vec<Value> = shaped
            .glyphs
            .iter()
            .map(|g| {
                let face =
                    face_of(&g.font).map_or(String::new(), |f| format!("{FONTS}/{}", f.file));
                json!([face, g.size, g.id, g.x, g.y])
            })
            .collect();
        reply["run"] = json!({"lines": shaped.lines, "width": shaped.width,
            "height": shaped.height, "shown": shaped.shown, "glyphs": glyphs});
    }
    reply
}

const FONTS: &str = "crates/deep-text/fonts";

fn fonts_line() -> Value {
    let fonts: Vec<Value> = [Role::Body, Role::Mono, Role::Math, Role::Serif, Role::Hand]
        .iter()
        .map(|role| {
            let face = FACES
                .iter()
                .find(|face| face.family == role.family() && face.weight == 400)
                .expect("every role has a regular face");
            json!({"role": role.name(), "family": role.family(), "file": format!("{FONTS}/{}", face.file)})
        })
        .collect();
    let faces: Vec<Value> = FACES
        .iter()
        .map(|face| {
            json!({"file": format!("{FONTS}/{}", face.file), "family": face.family,
                   "license": face.license, "license_file": format!("{FONTS}/{}", face.license_file)})
        })
        .collect();
    json!({"ok": true, "fonts": fonts, "faces": faces})
}

fn planted<'a>(input: &'a Map<String, Value>, name: &str) -> Option<Option<&'a str>> {
    match input.get("planted") {
        None | Some(Value::Null) => Some(None),
        Some(Value::String(p)) if p == name => Some(Some(p)),
        Some(_) => None,
    }
}

fn breaks_line(input: &Map<String, Value>) -> Value {
    let (Some(text), Some(plant)) = (
        input.get("text").and_then(Value::as_str),
        planted(input, "space_breaker"),
    ) else {
        return bad_input();
    };
    let breaks = if plant.is_some() {
        let chars: Vec<char> = text.chars().collect();
        (1..=chars.len())
            .filter(|&k| k == chars.len() || (chars[k - 1] == ' ' && chars[k] != ' '))
            .collect()
    } else {
        unicode::breaks(text)
    };
    json!({"ok": true, "breaks": breaks})
}

fn graphemes_line(input: &Map<String, Value>) -> Value {
    match input.get("text").and_then(Value::as_str) {
        Some(text) => json!({"ok": true, "breaks": unicode::graphemes(text)}),
        None => bad_input(),
    }
}

fn arabic(c: char) -> bool {
    matches!(u32::from(c), 0x0600..=0x06ff | 0x0750..=0x077f | 0x0870..=0x08ff | 0xfb50..=0xfdff
        | 0xfe70..=0xfeff | 0x10ec0..=0x10eff | 0x1ee00..=0x1eeff)
}

fn bidi_line(shaper: &mut Shaper, input: &Map<String, Value>) -> Value {
    let dir = match input.get("dir").and_then(Value::as_str) {
        Some("auto") => Dir::Auto,
        Some("ltr") => Dir::Ltr,
        Some("rtl") => Dir::Rtl,
        _ => return bad_input(),
    };
    let (Some(text), Some(plant)) = (
        input.get("text").and_then(Value::as_str),
        planted(input, "logical_arabic"),
    ) else {
        return bad_input();
    };
    let mut bidi = shaper.bidi(text, dir);
    if plant.is_some() {
        let chars: Vec<char> = text.chars().collect();
        let odd_arabic = |i: usize| arabic(chars[i]) && bidi.levels[i].is_some_and(|l| l % 2 == 1);
        let mut start = 0;
        while start < bidi.order.len() {
            let mut end = start;
            while end < bidi.order.len() && odd_arabic(bidi.order[end]) {
                end += 1;
            }
            bidi.order[start..end].sort_unstable();
            start = end.max(start + 1);
        }
    }
    json!({"ok": true, "paragraph": bidi.paragraph, "levels": bidi.levels, "order": bidi.order})
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let command = args.get(1).cloned().unwrap_or_default();
    let stdout = io::stdout();
    let mut out = stdout.lock();
    match args.get(2..).unwrap_or_default() {
        [] => {}
        [flag, name] if flag == "--planted" => match name.as_str() {
            "no_cache" => cache::plant(Planted::NoCache),
            "reshaping_fit" => cache::plant(Planted::ReshapingFit),
            "evicts_oldest" => cache::plant(Planted::EvictsOldest),
            "keyed_on_width" => cache::plant(Planted::WidthKeyed),
            "key_without_font" => cache::plant(Planted::Fontless),
            "whole_text" => cache::plant(Planted::WholeText),
            "cuts_wrapped_label" => cache::plant(Planted::CutsWrappedLabel),
            _ => {
                writeln!(out, "{}", bad_input()).expect("stdout");
                std::process::exit(2);
            }
        },
        _ => {
            writeln!(out, "{}", bad_input()).expect("stdout");
            std::process::exit(2);
        }
    }
    cache::record();
    let mut shaper = Shaper::new();
    let stdin = io::stdin();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        let answer = match serde_json::from_str::<Value>(&line) {
            Ok(Value::Object(input)) => match command.as_str() {
                "fit" => fit_line(&mut shaper, &input),
                "shape" => shaped_reply(&mut shaper, &input),
                "fonts" => fonts_line(),
                "breaks" => breaks_line(&input),
                "graphemes" => graphemes_line(&input),
                "bidi" => bidi_line(&mut shaper, &input),
                _ => refused("bad_command"),
            },
            _ => bad_input(),
        };
        writeln!(out, "{answer}").expect("stdout");
    }
}
