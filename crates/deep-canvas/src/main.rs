//! `deep-canvas <subcommand>`: JSON lines in, one JSON line out per input line, in order, exit
//! 0; a line that can't be read answers `{"ok":false,"code":"bad_input"}`. Subcommands:
//! `parse <time|unit|path|handle|id>`, `check`, `apply`, `canonical`, `merge`, `color`,
//! `session`, `render`.

use std::io::{self, BufRead, Write};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Instant;

use serde_json::{json, Map, Value};

use deep_canvas::canon::revision_hash;
use deep_canvas::color::{
    linear_to_oklab, linear_to_srgb, oklab_to_linear, oklab_to_oklch, oklch_to_oklab,
    srgb_to_linear, LinearRgb, Oklab, Oklch, Srgb,
};
use deep_canvas::document::arena::{merged_line, read_through, timing, Planted};
use deep_canvas::document::{
    apply, canonical, check, check_with, merge_as_timed, merge_timed, DocShape, Merged,
};
use deep_canvas::grammar::{Handle, Id, Path, Time, TimeContext, UnitContext, UnitLiteral};
use deep_canvas::kinds::registry;
use deep_canvas::schedule::Pool;
use deep_canvas::{render, session};

#[derive(Debug)]
struct Threads(usize);

impl Pool for Threads {
    fn performance_cores(&self) -> usize {
        self.0
    }

    fn run(&self, threads: usize, count: usize, job: &(dyn Fn(usize, usize) + Sync)) {
        let next = AtomicUsize::new(0);
        let work = |thread: usize| loop {
            let k = next.fetch_add(1, Ordering::Relaxed);
            if k >= count {
                break;
            }
            job(k, thread);
        };
        std::thread::scope(|scope| {
            for thread in 1..threads.min(count) {
                let work = &work;
                scope.spawn(move || work(thread));
            }
            work(0);
        });
    }
}

fn bad_input() -> Value {
    json!({"ok": false, "code": "bad_input"})
}

fn refused(code: &str) -> Value {
    json!({"ok": false, "code": code})
}

fn accepted(printed: String, value: Value) -> Value {
    json!({"ok": true, "printed": printed, "value": value})
}

/// The `fps` field as `(p, q)`, `[60, 1]` when absent; `None` when present but not a rate.
fn fps_of(input: &Map<String, Value>) -> Option<(u32, u32)> {
    match input.get("fps") {
        None | Some(Value::Null) => Some((60, 1)),
        Some(Value::Array(pair)) if pair.len() == 2 => {
            let p = pair[0].as_u64().and_then(|n| u32::try_from(n).ok())?;
            let q = pair[1].as_u64().and_then(|n| u32::try_from(n).ok())?;
            Some((p, q))
        }
        _ => None,
    }
}

fn parse_line(grammar: &str, input: &Map<String, Value>) -> Value {
    let Some(text) = input.get("text").and_then(Value::as_str) else {
        return bad_input();
    };
    match grammar {
        "id" => match Id::parse(text) {
            Ok(id) => {
                let segments: Vec<&str> = id.segments().collect();
                accepted(id.print(), json!({"segments": segments}))
            }
            Err(r) => refused(r.code),
        },
        "time" => {
            let Some(frame_rate) = fps_of(input) else {
                return bad_input();
            };
            let ctx = TimeContext {
                frame_rate,
                ..TimeContext::default()
            };
            // A literal that parses but can't resolve with only a frame rate is refused too;
            // every refusal of the time grammar carries `bad_time`.
            match Time::parse(text).and_then(|t| t.resolve(&ctx).map(|f| (t, f))) {
                Ok((time, flicks)) => accepted(time.print(), json!({"flicks": flicks.to_string()})),
                Err(_) => refused("bad_time"),
            }
        }
        "unit" => {
            let unit = match input.get("unit") {
                None | Some(Value::Null) => "u",
                Some(Value::String(u)) => u.as_str(),
                _ => return bad_input(),
            };
            let side = |i: usize| input.get("frame")?.get(i)?.as_u64().map(|v| v as u32);
            let ctx = UnitContext {
                frame: (side(0).unwrap_or(0), side(1).unwrap_or(0)),
                ..UnitContext::default()
            };
            match UnitLiteral::parse(text).and_then(|l| l.convert(unit, &ctx).map(|v| (l, v))) {
                Ok((literal, value)) => accepted(
                    literal.print(),
                    json!({"num": value.num().to_string(), "den": value.den().to_string()}),
                ),
                Err(_) => refused("bad_unit"),
            }
        }
        "path" => match Path::parse(text) {
            Ok(path) => {
                let fields = path.fields();
                accepted(
                    path.print(),
                    json!({
                        "section": path.section().as_str(),
                        "id": path.id().as_str(),
                        "sub": path.sub(),
                        "fields": fields,
                    }),
                )
            }
            Err(r) => refused(r.code),
        },
        "handle" => match Handle::parse(text) {
            Ok(handle) => {
                let mut value = Map::new();
                value.insert("scheme".into(), json!(handle.scheme().as_str()));
                value.insert("id".into(), json!(handle.id().as_str()));
                if let Some(fragment) = handle.fragment() {
                    value.insert("fragment".into(), json!(fragment));
                }
                accepted(handle.print(), Value::Object(value))
            }
            Err(r) => refused(r.code),
        },
        _ => bad_input(),
    }
}

fn color_line(input: &Map<String, Value>) -> Value {
    let (Some(from), Some(to)) = (
        input.get("from").and_then(Value::as_str),
        input.get("to").and_then(Value::as_str),
    ) else {
        return bad_input();
    };
    let Some(value) = input.get("value").and_then(Value::as_array) else {
        return bad_input();
    };
    if value.len() != 3 {
        return bad_input();
    }
    let v: Vec<f64> = value.iter().filter_map(Value::as_f64).collect();
    if v.len() != 3 || v.iter().any(|x| !x.is_finite()) {
        return bad_input();
    }
    // Every space goes through OKLab.
    let lab = match from {
        "srgb" => linear_to_oklab(srgb_to_linear(Srgb {
            r: v[0],
            g: v[1],
            b: v[2],
        })),
        "linear" => linear_to_oklab(LinearRgb {
            r: v[0],
            g: v[1],
            b: v[2],
        }),
        "oklab" => Oklab {
            l: v[0],
            a: v[1],
            b: v[2],
        },
        "oklch" => oklch_to_oklab(Oklch {
            l: v[0],
            c: v[1],
            h: v[2],
        }),
        _ => return bad_input(),
    };
    let out = match to {
        "srgb" => {
            let c = linear_to_srgb(oklab_to_linear(lab));
            [c.r, c.g, c.b]
        }
        "linear" => {
            let c = oklab_to_linear(lab);
            [c.r, c.g, c.b]
        }
        "oklab" => [lab.l, lab.a, lab.b],
        "oklch" => {
            let c = oklab_to_oklch(lab);
            [c.l, c.c, c.h]
        }
        _ => return bad_input(),
    };
    if out.iter().any(|x| !x.is_finite()) {
        return bad_input();
    }
    json!({"value": out})
}

/// Two finite numbers.
fn pair(value: Option<&Value>) -> Option<[f64; 2]> {
    let list = value?.as_array()?;
    match (list.first()?.as_f64(), list.get(1)?.as_f64()) {
        (Some(a), Some(b)) if list.len() == 2 && a.is_finite() && b.is_finite() => Some([a, b]),
        _ => None,
    }
}

/// `{"doc", "viewport": [w, h], "inputs": [...]}` → the session's states, track and hash.
fn session_line(input: &Map<String, Value>) -> Value {
    let (Some(doc), Some(viewport), Some(inputs)) = (
        input.get("doc"),
        pair(input.get("viewport")),
        input.get("inputs").and_then(Value::as_array),
    ) else {
        return bad_input();
    };
    if viewport[0] <= 0.0 || viewport[1] <= 0.0 {
        return bad_input();
    }
    let reduced_motion = input
        .get("reduced_motion")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    match session::run(doc, viewport, inputs, reduced_motion) {
        Ok(out) => out,
        Err(refused) => refused.to_json(),
    }
}

/// `{"doc", "panel": [w, h], "ground": [r, g, b], "out": path}` → the frame written to `out`
/// as raw RGBA8.
fn render_line(input: &Map<String, Value>) -> Value {
    let (Some(doc), Some(panel), Some(ground), Some(out)) = (
        input.get("doc"),
        pair(input.get("panel")),
        input.get("ground").and_then(Value::as_array),
        input.get("out").and_then(Value::as_str),
    ) else {
        return bad_input();
    };
    let byte = |v: &Value| v.as_u64().filter(|n| *n <= 255).map(|n| n as u8);
    let (Some(r), Some(g), Some(b)) = (
        ground.first().and_then(byte),
        ground.get(1).and_then(byte),
        ground.get(2).and_then(byte),
    ) else {
        return bad_input();
    };
    if ground.len() != 3
        || panel
            .iter()
            .any(|n| *n < 1.0 || *n > render::MAX_SIDE as f64 || n.fract() != 0.0)
    {
        return bad_input();
    }
    let image = match render::render(doc, [panel[0] as u32, panel[1] as u32], [r, g, b]) {
        Ok(image) => image,
        Err(refused) => return refused.to_json(),
    };
    if std::fs::write(out, &image.rgba).is_err() {
        return json!({"ok": false, "code": "bad_input", "what": "the frame could not be written to out"});
    }
    json!({"ok": true, "width": image.width, "height": image.height})
}

fn answer(command: &[String], planted: Option<Planted>, line: &str) -> Value {
    let started = Instant::now();
    let Ok(Value::Object(mut input)) = serde_json::from_str::<Value>(line) else {
        return bad_input();
    };
    let through: &[&str] = match command {
        [name] if name == "apply" || name == "canonical" => &["doc"],
        [name] if name == "merge" => &["base", "a", "b"],
        _ => &[],
    };
    for field in through {
        if let Some(doc) = read_through(line, field, &registry(), planted) {
            input.insert((*field).into(), doc);
        }
    }
    match command {
        [parse, grammar] if parse == "parse" => parse_line(grammar, &input),
        [name] if name == "check" => match (input.get("doc"), input.get("as_build")) {
            (Some(doc), None) => check(doc).to_json(),
            // As an earlier build read it: each kind named at the minor named.
            (Some(doc), Some(pins)) => {
                let pins: Option<Vec<String>> = pins
                    .as_array()
                    .and_then(|p| p.iter().map(|v| v.as_str().map(str::to_string)).collect());
                match pins.and_then(|p| registry().pinned(&p)) {
                    Some(reg) => check_with(doc, &reg).to_json(),
                    None => bad_input(),
                }
            }
            (None, _) => bad_input(),
        },
        [name] if name == "apply" => {
            let (Some(doc), Some(writer), Some(patches)) = (
                input.get("doc"),
                input.get("writer").and_then(Value::as_str),
                input.get("patches").and_then(Value::as_array),
            ) else {
                return bad_input();
            };
            apply(doc, writer, patches).to_json()
        }
        [name] if name == "canonical" => match input.get("doc").map(canonical) {
            Some(Ok(c)) => json!({"bytes": c.bytes, "sha256": c.sha256}),
            Some(Err(e)) => {
                json!({"ok": false, "code": "out_of_range", "path": e.path, "what": e.what})
            }
            None => bad_input(),
        },
        [name] if name == "merge" => {
            let (Some(base), Some(a), Some(b)) =
                (input.get("base"), input.get("a"), input.get("b"))
            else {
                return bad_input();
            };
            let (merged, checking) = match input.get("writers") {
                None => merge_timed(base, a, b, &registry(), &|| started.elapsed()),
                Some(writers) => {
                    let (Some(wa), Some(wb)) = (
                        writers.get("a").and_then(Value::as_str),
                        writers.get("b").and_then(Value::as_str),
                    ) else {
                        return bad_input();
                    };
                    merge_as_timed(base, (a, wa), (b, wb), &registry(), &|| started.elapsed())
                }
            };
            let mut answer = match merged {
                Merged::Clean(doc) => {
                    match revision_hash(&doc, &DocShape::new(&doc, &registry())) {
                        Ok(hash) => json!({"outcome": "merged", "doc": doc, "hash": hash}),
                        Err(e) => {
                            json!({"ok": false, "code": "out_of_range", "path": e.path, "what": e.what})
                        }
                    }
                }
                Merged::Conflict(entries) => json!({
                    "outcome": "conflict",
                    "conflicts": entries
                        .iter()
                        .map(|(map, id)| json!({"id": id, "map": map}))
                        .collect::<Vec<_>>(),
                }),
                Merged::Invalid(issues) => json!({
                    "outcome": "invalid",
                    "issues": issues.iter().map(|i| i.to_json()).collect::<Vec<_>>(),
                }),
            };
            let include = input.get("include").and_then(Value::as_array);
            if include.is_some_and(|i| i.iter().any(|v| v == "timing")) {
                answer["timing"] = timing(started.elapsed(), checking);
            }
            answer
        }
        [name] if name == "color" => color_line(&input),
        [name] if name == "session" => session_line(&input),
        [name] if name == "render" => render_line(&input),
        _ => bad_input(),
    }
}

fn text_of(answer: &Value) -> String {
    serde_json::to_string(answer).unwrap_or_else(|_| bad_input().to_string())
}

fn known(command: &[String]) -> bool {
    match command {
        [parse, grammar] if parse == "parse" => {
            ["time", "unit", "path", "handle", "id"].contains(&grammar.as_str())
        }
        [name] => [
            "check",
            "apply",
            "canonical",
            "merge",
            "color",
            "session",
            "render",
        ]
        .contains(&name.as_str()),
        _ => false,
    }
}

fn main() {
    let mut command: Vec<String> = std::env::args().skip(1).collect();
    let mut planted = None;
    if command.len() == 3
        && command[1] == "--planted"
        && ["apply", "canonical", "merge"].contains(&command[0].as_str())
    {
        planted = Planted::named(&command[2]);
        if planted.is_some() {
            command.truncate(1);
        }
    }
    if !known(&command) {
        eprintln!(
            "deep-canvas: usage: deep-canvas parse <time|unit|path|handle|id> | check | apply | canonical | merge | color | session | render, and apply, canonical or merge --planted <unknown_field_dropped|unknown_fields_reordered>"
        );
        std::process::exit(2);
    }
    let stdin = io::stdin();
    let mut reader = stdin.lock();
    let stdout = io::stdout();
    let mut out = stdout.lock();
    let mut buf = Vec::new();
    let kinds = registry();
    let threads: Arc<dyn Pool> = Arc::new(Threads(
        std::thread::available_parallelism().map_or(1, |n| n.get()),
    ));
    let merges = command.len() == 1 && command[0] == "merge";
    let origin = Instant::now();
    let clock = || origin.elapsed();
    loop {
        buf.clear();
        match reader.read_until(b'\n', &mut buf) {
            Ok(0) | Err(_) => break,
            Ok(_) => {}
        }
        // One answer per line, whatever the line holds: an empty one or one that isn't UTF-8 is
        // `bad_input`, so answers stay in step with inputs.
        let text = match std::str::from_utf8(&buf).map(|t| t.trim_end_matches(['\n', '\r'])) {
            Ok(line) => merges
                .then(|| merged_line(line, &kinds, Some(Arc::clone(&threads)), planted, &clock))
                .flatten()
                .unwrap_or_else(|| text_of(&answer(&command, planted, line))),
            Err(_) => text_of(&bad_input()),
        };
        if writeln!(out, "{text}").is_err() {
            break;
        }
    }
    let _ = out.flush();
}
