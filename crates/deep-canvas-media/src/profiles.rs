use deep_canvas::registry::lists::RegistryDef;
use deep_canvas::registry::{Raised, Registrar, Report};
use serde_json::{json, Map, Value};

use crate::captions::{self, CutRules, Limits};
use crate::delivery::{self, Readings, Targets};
use crate::FLICKS;

pub const LOUDNESS: &str = "profile.loudness@1";
pub const CAPTION: &str = "profile.caption@1";
pub const MIX_LOUDNESS: &str = "mix.loudness";
pub const ROW_UNRESOLVED: &str = "mix.loudness_row";
pub const UNMIXED: &str = "mix.unmixed";
const SINCE: &str = "R6";
const MEASURES: &str = "integrated, true_peak, max_m, max_s and lra";
const CAPTION_TARGETS: [&str; 6] = [
    "max_chars",
    "max_lines",
    "max_cps",
    "min_dur",
    "max_dur",
    "gap_frames",
];

fn finite(v: &Value) -> Option<f64> {
    v.as_f64().filter(|n| n.is_finite())
}

fn fields_of<'v>(
    at: &str,
    v: &'v Value,
    allowed: &[&str],
) -> Result<&'v Map<String, Value>, String> {
    let fields = v
        .as_object()
        .ok_or_else(|| format!("`{at}` is no target: {v}"))?;
    match fields.keys().find(|k| !allowed.contains(&k.as_str())) {
        Some(k) => Err(format!(
            "`{at}` holds `{k}`, and its form holds only {}",
            allowed.join(", ")
        )),
        None => Ok(fields),
    }
}

fn number_at(at: &str, fields: &Map<String, Value>, key: &str) -> Result<f64, String> {
    fields
        .get(key)
        .and_then(finite)
        .ok_or_else(|| format!("`{at}` needs a number `{key}`"))
}

fn targets_of(row: &Value) -> Result<&Map<String, Value>, String> {
    row.get("targets")
        .and_then(Value::as_object)
        .ok_or_else(|| "a row's `targets` is {target → its form}".to_string())
}

pub fn loudness_targets(row: &Value) -> Result<Targets, String> {
    let mut out = Targets::default();
    for (measure, form) in targets_of(row)? {
        let at = format!("targets/{measure}");
        match measure.as_str() {
            "integrated" => {
                let fields = fields_of(&at, form, &["target", "tolerance"])?;
                let tolerance = number_at(&at, fields, "tolerance")?;
                if tolerance < 0.0 {
                    return Err(format!("`{at}`'s tolerance is under 0"));
                }
                out.integrated = Some((number_at(&at, fields, "target")?, tolerance));
            }
            "true_peak" => {
                let fields = fields_of(&at, form, &["max", "above"])?;
                out.true_peak = Some(number_at(&at, fields, "max")?);
                if let Some(above) = fields.get("above") {
                    let at = format!("{at}/above");
                    let rule = fields_of(&at, above, &["integrated", "max"])?;
                    out.above = Some((
                        number_at(&at, rule, "integrated")?,
                        number_at(&at, rule, "max")?,
                    ));
                }
            }
            "max_s" => {
                let fields = fields_of(&at, form, &["max", "up_to"])?;
                let up_to = match fields.get("up_to") {
                    None => None,
                    Some(_) => Some(number_at(&at, fields, "up_to")?),
                };
                if up_to.is_some_and(|s| s <= 0.0) {
                    return Err(format!("`{at}`'s up_to is no length of a program"));
                }
                out.max_s = Some((number_at(&at, fields, "max")?, up_to));
            }
            "max_m" => out.max_m = Some(number_at(&at, fields_of(&at, form, &["max"])?, "max")?),
            "lra" => out.lra = Some(number_at(&at, fields_of(&at, form, &["max"])?, "max")?),
            _ => {
                return Err(format!(
                    "`{at}` is on no measure of {LOUDNESS}: its measures are {MEASURES}, and a new measure is first-party"
                ))
            }
        }
    }
    Ok(out)
}

fn whole_at(at: &str, v: &Value, least: i64) -> Result<i64, String> {
    v.as_i64()
        .filter(|n| *n >= least)
        .ok_or_else(|| format!("`{at}` is a whole number of at least {least}, not {v}"))
}

fn seconds_at(at: &str, v: &Value) -> Result<i64, String> {
    finite(v)
        .filter(|s| *s >= 0.0)
        .map(|s| (s * FLICKS as f64).round() as i64)
        .ok_or_else(|| format!("`{at}` is a length in seconds, not {v}"))
}

pub fn caption_limits(row: &Value) -> Result<Limits, String> {
    let targets = targets_of(row)?;
    if let Some(name) = targets.keys().find(|k| {
        !CAPTION_TARGETS.contains(&k.as_str()) && !["half_width", "cuts"].contains(&k.as_str())
    }) {
        return Err(format!(
            "`targets/{name}` is no target of {CAPTION}: its targets are {}, half_width and cuts, and a new one is first-party",
            CAPTION_TARGETS.join(", ")
        ));
    }
    let need = |name: &str| {
        targets.get(name).ok_or_else(|| {
            format!(
                "`targets/{name}` is missing: a caption row holds {}",
                CAPTION_TARGETS.join(", ")
            )
        })
    };
    let max_cps = finite(need("max_cps")?)
        .filter(|c| *c > 0.0)
        .ok_or_else(|| "`targets/max_cps` is characters a second, above 0".to_string())?;
    let half_width = match targets.get("half_width") {
        None => false,
        Some(Value::Bool(true)) => true,
        Some(v) => {
            return Err(format!(
                "`targets/half_width` is true where a row carries it, not {v}"
            ))
        }
    };
    let cuts = match targets.get("cuts") {
        None => None,
        Some(v) => {
            let fields = fields_of("targets/cuts", v, &["within", "frames"])?;
            let part = |key: &str| {
                fields
                    .get(key)
                    .ok_or_else(|| format!("`targets/cuts` needs `{key}`"))
            };
            Some(CutRules {
                within: seconds_at("targets/cuts/within", part("within")?)?,
                frames: whole_at("targets/cuts/frames", part("frames")?, 0)?,
            })
        }
    };
    let limits = Limits {
        max_chars: whole_at("targets/max_chars", need("max_chars")?, 1)? as usize,
        max_lines: whole_at("targets/max_lines", need("max_lines")?, 1)? as usize,
        max_cps_milli: (max_cps * 1000.0).round() as i64,
        min_dur: seconds_at("targets/min_dur", need("min_dur")?)?,
        max_dur: seconds_at("targets/max_dur", need("max_dur")?)?,
        gap_frames: whole_at("targets/gap_frames", need("gap_frames")?, 0)?,
        half_width,
        cuts,
    };
    if limits.max_dur < limits.min_dur {
        return Err("`targets/max_dur` is under `targets/min_dur`".into());
    }
    if caption_locales(row).is_empty() {
        return Err("`locales` names no locale: a caption row names at least one".into());
    }
    Ok(limits)
}

pub fn caption_locales(row: &Value) -> Vec<String> {
    row.get("locales")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .filter(|l| !l.trim().is_empty())
        .map(str::to_string)
        .collect()
}

fn calendar_date(text: &str) -> bool {
    let parts: Vec<&str> = text.split('-').collect();
    let [year, month, day] = parts.as_slice() else {
        return false;
    };
    let digits =
        |part: &str, len: usize| part.len() == len && part.bytes().all(|b| b.is_ascii_digit());
    if !(digits(year, 4) && digits(month, 2) && digits(day, 2)) {
        return false;
    }
    let (y, m, d): (u32, u32, u32) = (
        year.parse().unwrap_or(0),
        month.parse().unwrap_or(0),
        day.parse().unwrap_or(0),
    );
    let leap = y % 4 == 0 && (y % 100 != 0 || y % 400 == 0);
    let days = match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => 0,
    };
    (1..=days).contains(&d)
}

fn sourced(row: &Value, named: Vec<String>) -> Result<(), String> {
    let sources: Vec<&Value> = row
        .get("sources")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .collect();
    for name in named {
        let text = |s: &Value, key: &str| s.get(key).and_then(Value::as_str).map(str::to_string);
        let Some(source) = sources
            .iter()
            .find(|s| text(s, "value").as_deref() == Some(name.as_str()))
        else {
            return Err(format!(
                "`targets/{name}` has no source: no entry of `sources` has the value `{name}`"
            ));
        };
        if text(source, "page").is_none_or(|p| p.trim().is_empty()) {
            return Err(format!("`targets/{name}`'s source names no page"));
        }
        if !text(source, "read").is_some_and(|d| calendar_date(&d)) {
            return Err(format!(
                "`targets/{name}`'s source has no date it was read, as YYYY-MM-DD"
            ));
        }
    }
    Ok(())
}

fn loudness_form(row: &Value) -> Result<(), String> {
    loudness_targets(row).map(|_| ())
}

fn loudness_sourced(row: &Value) -> Result<(), String> {
    let Ok(targets) = targets_of(row) else {
        return Ok(());
    };
    let mut named = Vec::new();
    for (measure, form) in targets {
        named.push(measure.clone());
        for rule in ["above", "up_to"] {
            if form.get(rule).is_some() {
                named.push(format!("{measure}.{rule}"));
            }
        }
    }
    sourced(row, named)
}

fn caption_form(row: &Value) -> Result<(), String> {
    caption_limits(row).map(|_| ())
}

fn caption_sourced(row: &Value) -> Result<(), String> {
    match targets_of(row) {
        Ok(targets) => sourced(row, targets.keys().cloned().collect()),
        Err(_) => Ok(()),
    }
}

fn source(value: &str, (words, page, read): &delivery::Source) -> Value {
    json!({"value": value, "page": format!("{page}: {words}"), "read": read})
}

fn loudness_row(p: &delivery::Profile) -> Value {
    let mut targets = Map::new();
    let mut sources = Vec::new();
    let mut given = p.sources.iter();
    if let Some((target, tolerance)) = p.integrated {
        targets.insert(
            "integrated".into(),
            json!({"target": target, "tolerance": tolerance}),
        );
        sources.extend(given.next().map(|s| source("integrated", s)));
    }
    if let Some(max) = p.true_peak {
        let mut form = json!({"max": max});
        sources.extend(given.next().map(|s| source("true_peak", s)));
        if let Some(l) = &p.louder {
            form["above"] = json!({"integrated": l.integrated, "max": l.true_peak});
            sources.push(source("true_peak.above", &l.source));
        }
        targets.insert("true_peak".into(), form);
    }
    if let Some(s) = &p.short_form {
        targets.insert("max_s".into(), json!({"max": s.max_s, "up_to": s.seconds}));
        sources.push(source("max_s", &s.source));
        sources.push(source("max_s.up_to", &s.source));
    }
    json!({"name": p.name, "targets": targets, "sources": sources})
}

fn caption_row(p: &captions::Profile) -> Value {
    let l = &p.limits;
    let seconds = |flicks: i64| flicks as f64 / FLICKS as f64;
    let mut targets = json!({
        "max_chars": l.max_chars, "max_lines": l.max_lines, "max_cps": l.max_cps_milli as f64 / 1000.0,
        "min_dur": seconds(l.min_dur), "max_dur": seconds(l.max_dur), "gap_frames": l.gap_frames,
    });
    if l.half_width {
        targets["half_width"] = json!(true);
    }
    if let Some(c) = l.cuts {
        targets["cuts"] = json!({"within": seconds(c.within), "frames": c.frames});
    }
    let sources: Vec<Value> = p
        .covers
        .iter()
        .zip(p.sources)
        .flat_map(|(covered, given)| covered.split(' ').map(move |value| source(value, given)))
        .collect();
    json!({"name": p.name, "targets": targets, "locales": p.locales, "sources": sources})
}

fn broadcast() -> Value {
    json!({
        "name": "planted.broadcast",
        "targets": {"integrated": {"target": -24.0, "tolerance": 2.0}, "true_peak": {"max": -2.0}},
        "sources": [
            {"value": "integrated", "page": "a delivery specification, its loudness section", "read": "2026-11-29"},
            {"value": "true_peak", "page": "a delivery specification, its peak section", "read": "2026-11-29"},
        ],
    })
}

fn registry(
    name: &str,
    form: fn(&Value) -> Result<(), String>,
    cited: fn(&Value) -> Result<(), String>,
) -> RegistryDef {
    let schema = json!({"type": "object", "required": ["name", "targets"], "properties": {"name": {"type": "string"}, "targets": {"type": "object"}}});
    let mut def = RegistryDef::new(name, schema, &["module", "first_party_pack", "pack"], SINCE)
        .rule("targets", "every target is one of the registry's, in its form", form)
        .rule(
            "sourced",
            "every target, and every rule beside one, has a source that names it, with a page and the date it was read",
            cited,
        );
    def.resolve = "check";
    def.binds = "author";
    def
}

pub fn loudness_registry() -> RegistryDef {
    let mut unsourced = broadcast();
    unsourced["sources"] = json!([unsourced["sources"][0]]);
    let mut measure = broadcast();
    measure["targets"]["dialogue"] = json!({"max": -20.0});
    if let Some(sources) = measure["sources"].as_array_mut() {
        sources.push(json!({"value": "dialogue", "page": "a delivery specification, its dialogue section", "read": "2026-11-29"}));
    }
    registry(LOUDNESS, loudness_form, loudness_sourced)
        .planted("planted.measure", measure)
        .planted("planted.unsourced", unsourced)
}

pub fn caption_registry() -> RegistryDef {
    let shipped = caption_row(&captions::PROFILES[0]);
    let mut unsourced = shipped.clone();
    if let Some(sources) = unsourced["sources"].as_array_mut() {
        sources.retain(|s| s["value"] != "max_cps");
    }
    let mut measure = shipped;
    measure["targets"]["max_words"] = json!(9);
    if let Some(sources) = measure["sources"].as_array_mut() {
        sources.push(json!({"value": "max_words", "page": "a style guide, its reading section", "read": "2026-11-29"}));
    }
    registry(CAPTION, caption_form, caption_sourced)
        .planted("planted.measure", measure)
        .planted("planted.unsourced", unsourced)
}

fn reading(input: &Value) -> Option<Readings> {
    let read = input.get("loudness")?.as_object()?;
    let level = |key: &str| {
        read.get(key)
            .and_then(Value::as_f64)
            .unwrap_or(f64::NEG_INFINITY)
    };
    Some(Readings {
        integrated: level("integrated"),
        true_peak: level("true_peak"),
        max_m: level("max_m"),
        max_s: level("max_s"),
        lra: read.get("lra").and_then(Value::as_f64).unwrap_or(0.0),
        seconds: read.get("seconds").and_then(Value::as_f64).unwrap_or(0.0),
        max_s_at: read.get("max_s_at").and_then(Value::as_f64),
    })
}

pub fn mix_loudness(_doc: &Value, input: &Value) -> Report {
    let mut out = Report::default();
    let entry = input["entry"].as_str().unwrap_or_default();
    let resolved = &input["resolved"];
    let row = if resolved.is_null() {
        delivery::profile(entry).map(delivery::Profile::targets)
    } else {
        (resolved["registry"] == LOUDNESS)
            .then(|| loudness_targets(&resolved["value"]).ok())
            .flatten()
    };
    let Some(targets) = row else {
        out.raised.push((
            String::new(),
            Raised {
                actual: None,
                code: ROW_UNRESOLVED,
                severity: "error",
                path: "entry".into(),
                what: format!("`{entry}` is no row of {LOUDNESS} the deliverable resolves: name a shipped row, or `<pack>.<name>` of a pack it pins"),
                fix_ops: None,
            },
            json!({"entry": entry}),
        ));
        return out;
    };
    let Some(read) = reading(input) else {
        out.blocked
            .push(json!({"code": UNMIXED, "entry": entry, "why": input["unmixed"]}));
        return out;
    };
    for miss in targets.outside(&read) {
        let level = |x: f64| if x.is_finite() { json!(x) } else { Value::Null };
        out.raised.push((
            String::new(),
            Raised {
                actual: None,
                code: MIX_LOUDNESS,
                severity: "error",
                path: "entry".into(),
                what: format!(
                    "{}: the mix reads {:.2}, and `{entry}` holds it to {:.2} within {:.2}",
                    miss.measure, miss.reading, miss.target, miss.tolerance
                ),
                fix_ops: None,
            },
            json!({"entry": entry, "measure": miss.measure, "reading": level(miss.reading), "target": miss.target, "tolerance": miss.tolerance}),
        ));
    }
    out.results
        .push(json!({"entry": entry, "readings": input["loudness"]}));
    out
}

fn mix_loudness_issues(doc: &Value, input: &Value) -> Vec<(String, Raised)> {
    mix_loudness(doc, input)
        .raised
        .into_iter()
        .map(|(id, raised, _)| (id, raised))
        .collect()
}

fn line_of(row: &str) -> &'static str {
    match row {
        "r128" => "Broadcast loudness: -23 LUFS integrated within 0.2 LU, true peak at most -1 dBTP, and short-term at most -18 LUFS for a piece up to 120 s",
        "streaming" => "Streaming loudness: -14 LUFS integrated within 1 LU, true peak at most -1 dBTP, or -2 dBTP for a master louder than -14 LUFS",
        "podcast" => "Spoken-word loudness: -16 LUFS integrated within 1 LU and true peak at most -1 dBTP",
        "none" => "No loudness target: the mix's readings are kept and bind no limit",
        "netflix-en-adult" => "English subtitles: 42 characters a line on at most 2 lines, 20 a second, shown 5/6 s to 7 s, 2 frames apart, timed to cuts",
        "netflix-zh-hans" => "Simplified Chinese subtitles: 16 characters a line on at most 2 lines, 9 a second, shown 5/6 s to 7 s, 2 frames apart, timed to cuts",
        "netflix-ja" => "Japanese subtitles: 13 characters a line, half-width ones as half, on at most 2 lines, 4 a second, shown 0.5 s to 7 s, timed to cuts",
        "netflix-ko" => "Korean subtitles: 16 characters a line, half-width ones as half, on at most 2 lines, 12 a second, shown 5/6 s to 7 s, timed to cuts",
        _ => "",
    }
}

pub fn register(r: &mut Registrar) {
    r.registry(loudness_registry());
    r.registry(caption_registry());
    for p in &delivery::PROFILES {
        r.entry(LOUDNESS, p.name, loudness_row(p), SINCE);
        r.entry_described(line_of(p.name));
    }
    for p in &captions::PROFILES {
        r.entry(CAPTION, p.name, caption_row(p), SINCE);
        r.entry_described(line_of(p.name));
    }
    r.check(
        MIX_LOUDNESS,
        "any",
        &[MIX_LOUDNESS, ROW_UNRESOLVED],
        mix_loudness_issues,
    )
    .check_report(mix_loudness);
    r.code(
        MIX_LOUDNESS,
        "A deliverable's mix, as it is mixed, reads outside the loudness row its requirement names.",
        "Mix the film to the row's targets, or name the row the film is mixed to.",
        false,
    );
    r.code(
        ROW_UNRESOLVED,
        "A requirement names a loudness row the deliverable resolves through no pack it pins.",
        "Name a shipped row, or pin the pack that fills the row and name it <pack>.<name>.",
        false,
    );
    let loud = json!({"integrated": -20.0, "true_peak": -6.0, "max_m": -18.0, "max_s": -19.0, "lra": 1.0, "seconds": 4.0});
    r.fixture("mix-loud", crate::fixtures::reverb_board(), None)
        .planted()
        .sidecar(json!({"codes": [MIX_LOUDNESS], "checks": [{"kind": MIX_LOUDNESS, "entry": "r128", "loudness": loud}]}));
    r.fixture("mix-rowless", crate::fixtures::reverb_board(), None)
        .planted()
        .sidecar(json!({"codes": [ROW_UNRESOLVED], "checks": [{"kind": MIX_LOUDNESS, "entry": "nowhere"}]}));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kit(def: &RegistryDef, row: &Value) -> Vec<&'static str> {
        def.run_kit("row", row)
            .rules
            .iter()
            .filter(|r| !r.pass)
            .map(|r| r.rule)
            .collect()
    }

    #[test]
    fn every_shipped_row_passes_its_registrys_kit_and_reads_back_as_the_table_holds_it() {
        let loudness = loudness_registry();
        for p in &delivery::PROFILES {
            let row = loudness_row(p);
            assert_eq!(kit(&loudness, &row), Vec::<&str>::new(), "{}", p.name);
            assert_eq!(loudness_targets(&row), Ok(p.targets()), "{}", p.name);
        }
        let caption = caption_registry();
        for p in &captions::PROFILES {
            let row = caption_row(p);
            assert_eq!(kit(&caption, &row), Vec::<&str>::new(), "{}", p.name);
            assert_eq!(caption_limits(&row), Ok(p.limits), "{}", p.name);
            assert_eq!(caption_locales(&row), p.locales, "{}", p.name);
        }
    }

    #[test]
    fn each_planted_row_breaks_the_one_rule_it_is_named_for() {
        for def in [loudness_registry(), caption_registry()] {
            for planted in &def.planted {
                let rule = match planted.name.as_str() {
                    "planted.measure" => "targets",
                    _ => "sourced",
                };
                assert_eq!(
                    kit(&def, &planted.value),
                    [rule],
                    "{} {}",
                    def.name,
                    planted.name
                );
            }
        }
    }

    #[test]
    fn a_target_with_no_source_is_refused_naming_it_and_one_with_no_date_too() {
        let def = loudness_registry();
        let mut row = broadcast();
        row["sources"] = json!([row["sources"][0]]);
        let why = def.run_kit("row", &row).rules[1].why.clone();
        assert!(why.contains("targets/true_peak"), "{why}");
        let mut undated = broadcast();
        undated["sources"][1]["read"] = json!("2026-02-30");
        let why = def.run_kit("row", &undated).rules[1].why.clone();
        assert!(
            why.contains("targets/true_peak") && why.contains("date"),
            "{why}"
        );
    }

    #[test]
    fn a_film_mixed_to_the_row_holds_and_one_4_lu_louder_fails_naming_integrated() {
        let held = json!({"registry": LOUDNESS, "value": broadcast()});
        let at = |integrated: f64| {
            json!({"kind": MIX_LOUDNESS, "entry": "pack.broadcast", "resolved": held,
                "loudness": {"integrated": integrated, "true_peak": -6.0, "max_m": -20.0, "max_s": -21.0, "lra": 1.0, "seconds": 10.0}})
        };
        assert!(mix_loudness(&Value::Null, &at(-24.0)).raised.is_empty());
        assert!(mix_loudness(&Value::Null, &at(-22.0)).raised.is_empty());
        let loud = mix_loudness(&Value::Null, &at(-20.0));
        let named: Vec<&Value> = loud
            .raised
            .iter()
            .map(|(_, _, actual)| &actual["measure"])
            .collect();
        assert_eq!(named, [&json!("integrated")]);
        assert_eq!(loud.raised[0].2["target"], json!(-24.0));
        assert_eq!(loud.raised[0].2["tolerance"], json!(2.0));
    }

    #[test]
    fn a_shipped_row_is_read_by_its_name_where_no_row_was_resolved() {
        let at = |integrated: f64| {
            json!({"kind": MIX_LOUDNESS, "entry": "r128",
                "loudness": {"integrated": integrated, "true_peak": -6.0, "max_m": -20.0, "max_s": -21.0, "lra": 1.0, "seconds": 10.0}})
        };
        assert!(mix_loudness(&Value::Null, &at(-23.0)).raised.is_empty());
        let loud = mix_loudness(&Value::Null, &at(-20.0));
        assert_eq!(loud.raised.len(), 1);
        assert_eq!(loud.raised[0].1.code, MIX_LOUDNESS);
    }

    #[test]
    fn a_requirement_with_no_row_or_no_mix_never_reads_as_held() {
        let rowless = mix_loudness(
            &Value::Null,
            &json!({"kind": MIX_LOUDNESS, "entry": "nowhere.row"}),
        );
        assert_eq!(rowless.raised[0].1.code, ROW_UNRESOLVED);
        let held = json!({"registry": LOUDNESS, "value": broadcast()});
        let unmixed = mix_loudness(
            &Value::Null,
            &json!({"kind": MIX_LOUDNESS, "entry": "pack.broadcast", "resolved": held, "unmixed": "no sound"}),
        );
        assert!(unmixed.raised.is_empty());
        assert_eq!(unmixed.blocked[0]["code"], UNMIXED);
    }

    #[test]
    fn a_pack_row_on_a_measure_the_bake_does_not_give_is_refused_naming_it() {
        let mut row = broadcast();
        row["targets"]["dialogue"] = json!({"max": -20.0});
        let why = loudness_targets(&row).unwrap_err();
        assert!(
            why.contains("targets/dialogue") && why.contains("first-party"),
            "{why}"
        );
    }
}
