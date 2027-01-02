//! Issue #500: sounds on moments in `media_mix` (the #500 spawn and cue acceptance READMEs). A
//! Spawn's voices are planned once from a baked occurrence list the document carries
//! (`occurrences`), a strip's `align` places it by its asset's onset, and a sound cue (`cues`)
//! moves a strip so its onset or peak lands on the first frame that shows its moment.

use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas::document::{elements_in, entries_in, frame_rate_of};
use deep_canvas::expr::{Expr, Nothing};
use deep_canvas_media::air::Air;
use deep_canvas_media::analysis::onsets::{self, Method, Onset};
use deep_canvas_media::emitter::{Cone, Distance, Doppler, Model};
use deep_canvas_media::mix::{Curve, Emit, Fade, Gain, Source, Spatial, Strip};
use deep_canvas_media::place_keys::{along, Path, Placing};
use deep_canvas_media::spawn::{self, Ends, Occ, Pick, Plan, Steal, Twists};
use deep_canvas_media::{doc, FLICKS};
use serde_json::{json, Map, Value};

use crate::hub::Hub;
use crate::mixdown::{bad, listener, path_of};

pub(crate) mod quantize;
#[cfg(test)]
mod tests;
pub(crate) mod twins;

use twins::{Gridded, Planning};

fn gcd(a: i128, b: i128) -> i128 {
    if b == 0 {
        a.abs().max(1)
    } else {
        gcd(b, a % b)
    }
}

fn reduced(p: i128, q: i128) -> (i64, i64) {
    let g = gcd(p, q);
    ((p / g) as i64, (q / g) as i64)
}

fn ceil_div(a: i128, b: i128) -> i128 {
    a.div_euclid(b) + i128::from(a.rem_euclid(b) != 0)
}

/// The attack starts of a source's onset bake (transient, its default threshold).
pub fn onsets_of(s: &Source) -> Vec<Onset> {
    onsets::onsets(
        s.samples.floats(),
        s.channels,
        s.rate,
        Method::Transient,
        Method::Transient.default_threshold(),
    )
}

/// How far into a strip a source sample sounds: (sample's flick − in) at the strip's rate.
fn into_strip(sample: i64, source: &Source, r#in: i64, rate: (i64, i64)) -> i64 {
    let src = sample as i128 * FLICKS as i128 / source.rate.max(1) as i128;
    ceil_div((src - r#in as i128) * rate.1 as i128, rate.0.max(1) as i128) as i64
}

/// Where a strip with `align: {onset: strongest | first, to}` starts, so its onset lands at `to`.
pub fn aligned_start(
    d: &Value,
    sid: &str,
    s: &Value,
    strip: &Strip,
) -> Result<Option<i64>, String> {
    let Some(a) = s.get("align") else {
        return Ok(None);
    };
    let to = doc::time(d, a.get("to")).ok_or(format!("strip {sid}: align.to"))?;
    let found = onsets_of(&strip.source);
    let peak = |o: &Onset| {
        let c = strip.source.channels.max(1);
        (0..c)
            .map(|k| {
                strip
                    .source
                    .samples
                    .floats()
                    .get(o.peak as usize * c + k)
                    .map_or(0.0, |x| x.abs())
            })
            .fold(0.0, f32::max)
    };
    let onset = match a
        .get("onset")
        .and_then(Value::as_str)
        .unwrap_or("strongest")
    {
        "first" => found.first(),
        "strongest" => found
            .iter()
            .reduce(|best, o| if peak(o) > peak(best) { o } else { best }),
        o => return Err(format!("strip {sid}: align.onset {o}")),
    };
    let onset = onset.ok_or(format!("strip {sid}: align finds no onset in its asset"))?;
    Ok(Some(
        to - into_strip(onset.sample, &strip.source, strip.r#in, strip.rate),
    ))
}

/// The document's sound cues, each moving its strip in `strips`, and what each resolved to.
pub fn cues(d: &Value, strips: &mut [Strip]) -> Map<String, Value> {
    let mut out = Map::new();
    let empty = Map::new();
    for (id, c) in d.get("cues").and_then(Value::as_object).unwrap_or(&empty) {
        let reply = match cue(d, c, strips) {
            Ok(lands) => json!({"state": "resolved", "lands": lands}),
            Err(why) => json!({"state": "BLOCKED", "reason": format!("cue `{id}`: {why}")}),
        };
        out.insert(id.clone(), reply);
    }
    out
}

fn cue(d: &Value, c: &Value, strips: &mut [Strip]) -> Result<i64, String> {
    let target = c
        .get("cue")
        .and_then(Value::as_str)
        .ok_or("it names no strip to cue")?;
    let strip = strips
        .iter_mut()
        .find(|s| s.id == target)
        .ok_or(format!("`{target}` is not a strip"))?;
    match c.get("move").and_then(Value::as_str).unwrap_or("sound") {
        "sound" => {}
        m => {
            return Err(format!(
                "move: {m} on strip `{target}`; a strip cue moves its sound"
            ))
        }
    }
    let moment = match c.get("moment") {
        None => return Err("it has no moment to land on".into()),
        v => doc::time(d, v).ok_or("its moment is not a time")?,
    };
    let offset = match c.get("offset") {
        None => 0,
        v => doc::time(d, v).ok_or("its offset is not a time")?,
    };
    let at = (moment + offset) as i128;
    let lands = match c.get("land").and_then(Value::as_str).unwrap_or("frame") {
        "frame" => {
            let (p, q) = (d.get("transport").and_then(frame_rate_of))
                .filter(|(p, q)| *p > 0 && *q > 0)
                .ok_or("land: frame needs the transport's frame_rate")?;
            let frame = FLICKS as i128 * q as i128;
            // The first frame that shows the moment: ⌈t ÷ Δ⌉ · Δ, in integer arithmetic.
            (ceil_div(at * p as i128, frame) * frame / p as i128) as i64
        }
        "sample" => {
            let rate = d
                .pointer("/transport/sample_rate")
                .and_then(Value::as_i64)
                .unwrap_or(48_000)
                .max(1) as i128;
            (ceil_div(at * rate, FLICKS as i128) * FLICKS as i128 / rate) as i64
        }
        l => return Err(format!("land: {l}")),
    };
    let anchor = c.get("anchor").and_then(Value::as_str).unwrap_or("");
    let found = onsets_of(&strip.source);
    let in_sample =
        (strip.r#in as i128 * strip.source.rate as i128).div_euclid(FLICKS as i128) as i64;
    let onset = found.iter().find(|o| o.sample >= in_sample).ok_or(format!(
        "the onset bake of strip `{target}`'s asset finds no attack for its {anchor} anchor"
    ))?;
    let sample = match anchor {
        "onset" => onset.sample,
        "peak" => onset.peak,
        a => {
            return Err(format!(
            "anchor `{a}` doesn't resolve on strip `{target}`: a strip cue reads its onset or peak"
        ))
        }
    };
    strip.start = lands - into_strip(sample, &strip.source, strip.r#in, strip.rate);
    Ok(lands)
}

/// A spawn's strip template: its source, in, out and rate.
struct Template {
    source: Arc<Source>,
    r#in: i64,
    out: i64,
    rate: (i64, i64),
    /// #204: a synth template: its `src.synth`, its span (the gate) and its preset's tail.
    synth: Option<(Value, i64, i64)>,
}

/// A time remap's map (parent flick → child flick), as keys.
struct Remap {
    keys: Vec<(i64, i64, bool)>,
}

impl Remap {
    /// The constant rate (child per parent) as a reduced fraction, if the map has one.
    fn constant(&self) -> Option<(i64, i64)> {
        if self.keys.len() < 2 {
            return Some((1, 1));
        }
        let slope = |w: &[(i64, i64, bool)]| {
            (
                w[1].1 as i128 - w[0].1 as i128,
                w[1].0 as i128 - w[0].0 as i128,
            )
        };
        let (p, q) = slope(&self.keys[..2]);
        let same = self.keys.windows(2).all(|w| {
            let (a, b) = slope(w);
            w[0].2 && a * q == p * b
        });
        (same && p > 0 && q > 0).then(|| reduced(p, q))
    }

    /// The first parent flick at which the child reaches `c`.
    fn parent(&self, c: i64) -> i64 {
        let k = &self.keys;
        match k.len() {
            0 => c,
            1 => c - k[0].1 + k[0].0,
            n => {
                let i = (0..n - 1).find(|&i| c <= k[i + 1].1).unwrap_or(n - 2);
                let (t0, v0, t1, v1) = (
                    k[i].0 as i128,
                    k[i].1 as i128,
                    k[i + 1].0 as i128,
                    k[i + 1].1 as i128,
                );
                if v1 == v0 {
                    return t0 as i64;
                }
                (t0 + ceil_div((c as i128 - v0) * (t1 - t0), v1 - v0)) as i64
            }
        }
    }
}

pub(crate) const REPLAY_VOICES_AT_SHOWN_FLICK: &str = "replay_voices_at_shown_flick";

struct Replayed {
    from: i64,
    child_from: i64,
    child_to: i64,
    rate: (i64, i64),
}

fn replays_of(preset: &Value, rows: &[Value]) -> Vec<Replayed> {
    const SECOND: i64 = deep_canvas::grammar::FLICKS_PER_SECOND;
    let flicks =
        |field: &str, default: i64| preset.get(field).and_then(Value::as_i64).unwrap_or(default);
    let (before, after) = (flicks("before", 2 * SECOND), flicks("after", SECOND / 2));
    let rate = (preset.get("rate").and_then(Value::as_str))
        .and_then(|r| r.split_once('/'))
        .and_then(|(p, q)| Some((p.parse().ok()?, q.parse().ok()?)))
        .unwrap_or((1, 4));
    let kinds = preset.pointer("/on/kinds").and_then(Value::as_array);
    let matched = |r: &&Value| kinds.is_none_or(|k| k.contains(&r["kind"]));
    let mut out: Vec<Replayed> = Vec::new();
    for at in rows.iter().filter(matched).filter_map(|r| r["t"].as_i64()) {
        let running = out
            .last()
            .is_some_and(|r| at < r.from + (r.child_to - r.child_from) * r.rate.1 / r.rate.0);
        if !running {
            out.push(Replayed {
                from: at,
                child_from: at - before,
                child_to: at + after,
                rate,
            });
        }
    }
    out
}

fn shown_at(replays: &[Replayed], t: i64) -> i64 {
    let showing = replays
        .iter()
        .find(|r| r.child_from <= t && t <= r.child_to);
    showing.map_or(t, |r| r.from + (t - r.child_from) * r.rate.1 / r.rate.0)
}

/// #204's planted spawns: a synth voice started at the next block, and a stolen voice's filters kept.
pub(crate) const LATE_VOICE: &str = "spawn_synth_starts_next_block";
pub(crate) const STEAL_KEEPS_FILTERS: &str = "steal_keeps_filter_state";
/// #155's planted round robin: a take picked by hash alone, never checked against the level's
/// previous take.
pub(crate) const ROUND_ROBIN_HASH_ONLY: &str = "round_robin_by_hash_alone";
pub(crate) const STARTS_AT_OCCURRENCE: &str = "spawn_starts_at_occurrence";
pub(crate) const GRID_SUMS_ROUNDED_LINES: &str = "quantize_adds_rounded_lengths";
pub(crate) const NEVER_ENDS: &str = "ends_never_ends";
pub(crate) const FADES_FROM_OCCURRENCE: &str = "ends_fade_from_occurrence";
pub(crate) const ENTERS_AT_START: &str = "enter_same_position_at_zero";
pub(crate) const STARTS_EVERY_VOICE: &str = "ends_starts_both";

/// One planned voice: its spawn, occurrence and index among the spawn's voices, the spawn-local
/// index of the voice that stole it, its strip and its line in the reply.
struct Planned {
    spawn: String,
    occurrence: usize,
    local: usize,
    stolen_by: Option<usize>,
    strip: Strip,
    report: Value,
}

struct Reading<'d> {
    sid: &'d String,
    rows: &'d [Value],
    index: Vec<usize>,
    occs: Vec<Occ>,
    plan: Plan,
    templates: Vec<Template>,
    played: Vec<Option<(Value, Value)>>,
    gain: Option<Num>,
    pan: Option<Num>,
    missing: f64,
    at: &'d str,
    distance: Option<Distance>,
    air: Option<Air>,
    doppler: Option<Doppler>,
    follow: bool,
    remap_rate: Option<Option<(i64, i64)>>,
    lines: Option<quantize::Lines>,
    lines_computed: u64,
    waits: Vec<i64>,
}

impl Reading<'_> {
    fn rate_of(&self, t: &Template) -> (i64, i64) {
        match self.remap_rate {
            Some(Some((p, q))) if self.follow => {
                reduced(t.rate.0 as i128 * p as i128, t.rate.1 as i128 * q as i128)
            }
            _ => t.rate,
        }
    }

    fn length(&self, template: usize) -> i64 {
        let t = &self.templates[template];
        let (p, q) = self.rate_of(t);
        ceil_div((t.out - t.r#in).max(0) as i128 * q as i128, p as i128) as i64
    }
}

/// A live play's decoded assets, by SHA-256, as [`Hub::voices`] reads them (#525).
pub(crate) type Sources<'s> = &'s mut dyn FnMut(&str) -> Result<Arc<Source>, Value>;

impl Hub<'_> {
    /// Every spawn's voices as strips, and the reply's `voices`: in start order, ties by spawn
    /// ID, then occurrence index.
    pub(crate) fn spawned(
        &mut self,
        d: &Value,
        master: usize,
    ) -> Result<(Vec<Strip>, Vec<Value>, Planning), Value> {
        let planted = self.scenario.module_planted.clone();
        Hub::planned(d, master, planted.as_deref(), &mut |sha| self.source(sha))
    }

    /// [`Hub::spawned`] with the module's wrong program `planted` and the assets from `source`,
    /// which a live play holds decoded (#525).
    pub(crate) fn voices(
        d: &Value,
        master: usize,
        planted: Option<&str>,
        source: Sources,
    ) -> Result<(Vec<Strip>, Vec<Value>), Value> {
        Hub::planned(d, master, planted, source).map(|(strips, voices, _)| (strips, voices))
    }

    fn planned(
        d: &Value,
        master: usize,
        planted: Option<&str>,
        source: Sources,
    ) -> Result<(Vec<Strip>, Vec<Value>, Planning), Value> {
        let empty = Map::new();
        let obj = |k: &str| d.get(k).and_then(Value::as_object).unwrap_or(&empty);
        let plants = crate::mixdown::synth::Plants::of(planted);
        let planted = |p: &str| planted == Some(p);
        let ms = FLICKS / 1000;
        let three_d = d.get("scene").is_some_and(Value::is_object);
        let camera_only = planted(crate::mixdown::LISTENER_STAYS_CAMERA);
        let ear = Arc::new(listener(d, camera_only).map_err(bad)?);
        // Each item's place by the body it shows.
        let bodies: BTreeMap<i64, Path> = entries_in(d.pointer("/scene/items"))
            .filter_map(|(_, it)| Some((it.get("body")?.as_i64()?, path_of(it.get("position"))?)))
            .collect();
        let heard = |r: &Value, at: &str, panned: bool| -> Option<Path> {
            if !three_d || panned {
                return None;
            }
            let body = |k: &str| {
                r.get(k)
                    .and_then(Value::as_i64)
                    .and_then(|b| bodies.get(&b).cloned())
            };
            match at {
                "point" if planted("spawn_pans_from_item_origin") => {
                    body("a").or_else(|| body("b"))
                }
                "point" => path_of(r.get("point")),
                "a" => body("a"),
                "b" => body("b"),
                _ => None,
            }
        };
        let bus_of = |id: &str| {
            if id == "master" {
                return Some(master);
            }
            obj("buses").keys().position(|b| b == id)
        };
        let zones = crate::mixdown::zones(d, &bus_of).map_err(bad)?;
        let mut all: Vec<Planned> = Vec::new();
        let mut spawns: Vec<(&String, &Value)> = obj("spawns").iter().collect();
        spawns.sort_by(|a, b| a.0.cmp(b.0));
        let ids: Vec<&String> = spawns.iter().map(|s| s.0).collect();
        let mut readings: Vec<Reading> = Vec::new();
        for (sid, sp) in spawns {
            let on = sp
                .get("on")
                .ok_or_else(|| bad(format!("spawn {sid}: on")))?;
            let list = on
                .get("list")
                .and_then(Value::as_str)
                .ok_or_else(|| bad(format!("spawn {sid}: on.list")))?;
            // gain and pan: a number, or an expression over the occurrence's fields (#544).
            let num = |k: &str| match sp.get(k) {
                None => Ok(None),
                Some(Value::String(text)) => Expr::compile(text, &Nothing, 64)
                    .map(|e| Some(Num::Expr(e)))
                    .map_err(|r| bad(format!("spawn {sid}: {k} `{text}`: {}", r.why))),
                Some(v) => v
                    .as_f64()
                    .map(|n| Some(Num::Fixed(n)))
                    .ok_or_else(|| bad(format!("spawn {sid}: {k} is a number or an expression"))),
            };
            let (gain, pan, pitch) = (num("gain")?, num("pan")?, num("pitch")?);
            // #155: the level an occurrence picks, and its voice's length in flicks: a time, or an
            // expression over the occurrence's fields (such as `end - t`, a stroke's length).
            let variant = num("variant")?;
            let voice_span = match sp.get("span") {
                None => None,
                Some(v @ Value::String(text)) => match doc::time(d, Some(v)) {
                    Some(f) => Some(Num::Fixed(f as f64)),
                    None => Some(Num::Expr(Expr::compile(text, &Nothing, 64).map_err(
                        |r| bad(format!("spawn {sid}: span `{text}`: {}", r.why)),
                    )?)),
                },
                Some(v) => Some(Num::Fixed(v.as_f64().ok_or_else(|| {
                    bad(format!("spawn {sid}: span is a time or an expression"))
                })?)),
            };
            // A field a row lacks reads as NaN; the planted twin reads an undeclared one as 0.
            let missing = if planted("undeclared_field_reads_zero") {
                0.0
            } else {
                f64::NAN
            };
            if !matches!(pitch, None | Some(Num::Fixed(0.0))) {
                return Err(bad(format!("spawn {sid}: pitch isn't read here")));
            }
            let kinds_of = |k: &str| -> Option<Vec<String>> {
                let list = on.get(k).filter(|v| v.is_array())?;
                Some(crate::strings_in(Some(list)))
            };
            if !planted("undeclared_field_reads_zero") {
                if let Some(mut u) = undeclared(d, sid, sp) {
                    u["code"] = json!("occurrence.undeclared");
                    return Err(u);
                }
            }
            let Some(rows) = obj("occurrences").get(list).and_then(Value::as_array) else {
                return Err(json!({"code": "unbaked_list", "spawn": sid, "list": list,
                    "why": format!("spawn {sid} reads `{list}`, which isn't a baked occurrence list in the document")}));
            };
            if on.get("where").is_some() {
                return Err(bad(format!("spawn {sid}: on.where isn't read here")));
            }
            let (kinds, tags) = (kinds_of("kinds"), kinds_of("tags"));
            let keep = |r: &Value| {
                let kind = r.get("kind").and_then(Value::as_str).unwrap_or("");
                let has = |t: &String| {
                    r.get("tags")
                        .and_then(Value::as_array)
                        .is_some_and(|a| a.iter().any(|x| x.as_str() == Some(t)))
                };
                kinds.as_ref().is_none_or(|k| k.iter().any(|x| x == kind))
                    && tags.as_ref().is_none_or(|t| t.iter().all(has))
                    && ["a", "b"]
                        .iter()
                        .all(|k| on.get(*k).is_none_or(|v| r.get(*k) == Some(v)))
            };
            // Templates, their weights and (#155) the level each is a take of, 1 by default, and
            // the job and output a generator's take plays (resolved before the plan).
            let entries: Vec<(&Value, f64, usize)> = match sp.get("play") {
                Some(Value::Array(a)) => a
                    .iter()
                    .map(|e| {
                        Some((
                            e.get("template")?,
                            e.get("weight").map_or(Some(1.0), Value::as_f64)?,
                            e.get("level")
                                .map_or(Some(1), Value::as_u64)
                                .filter(|l| *l >= 1)? as usize,
                        ))
                    })
                    .collect::<Option<_>>()
                    .ok_or_else(|| bad(format!("spawn {sid}: play")))?,
                Some(t) => vec![(t, 1.0, 1)],
                None => return Err(bad(format!("spawn {sid}: play"))),
            };
            let played: Vec<Option<(Value, Value)>> = match sp.get("play") {
                Some(Value::Array(a)) => a
                    .iter()
                    .map(|e| Some((e.get("job")?.clone(), e.get("output")?.clone())))
                    .collect(),
                _ => vec![None],
            };
            let made_of = |e: &Value| e.get("material").and_then(Value::as_str).map(String::from);
            let by_entry: Vec<Option<String>> = match sp.get("play") {
                Some(Value::Array(a)) => a.iter().map(made_of).collect(),
                _ => vec![None],
            };
            let mut bound_materials: Vec<String> = by_entry.iter().flatten().cloned().collect();
            bound_materials.dedup();
            let material_at = |m: &String| bound_materials.iter().position(|b| b == m);
            let tagged = |r: &Value| {
                let tags = r.get("tags").and_then(Value::as_array);
                let named = |m: &String| tags.is_some_and(|t| t.iter().any(|x| x == m.as_str()));
                let found = bound_materials.iter().position(named);
                (!bound_materials.is_empty()).then(|| found.unwrap_or(usize::MAX))
            };
            let mut templates = Vec::new();
            for (t, ..) in &entries {
                let time = |k: &str| {
                    doc::time(d, t.get(k))
                        .ok_or_else(|| bad(format!("spawn {sid}: a template's {k}")))
                };
                // #204: a synth template plays its preset for its span (1 s unless it names one), then its tail.
                if let Some(sy) = t.pointer("/src/synth") {
                    let gate = if t.get("span").is_some() {
                        time("span")?
                    } else {
                        FLICKS
                    };
                    let name = sy.get("preset").and_then(Value::as_str).unwrap_or_default();
                    let preset = crate::mixdown::synth::preset_of(d, name)?;
                    let tail = (deep_canvas_media::synth::check::tail(&preset, plants.half_tail)
                        * FLICKS as f64)
                        .ceil() as i64;
                    let source = Arc::new(Source {
                        rate: 48_000,
                        channels: 1,
                        samples: Vec::new().into(),
                        loop_region: None,
                    });
                    templates.push(Template {
                        source,
                        r#in: 0,
                        out: gate + tail,
                        rate: (1, 1),
                        synth: Some((sy.clone(), gate, tail)),
                    });
                    continue;
                }
                let sha = doc::strip_asset(t)
                    .ok_or_else(|| bad(format!("spawn {sid}: a template's src.asset")))?;
                let source = source(sha)?;
                let r#in = time("in")?;
                let out = if t.get("out").is_some() {
                    time("out")?
                } else {
                    source.duration()
                };
                let rate = doc::rate(t.get("rate"))
                    .ok_or_else(|| bad(format!("spawn {sid}: a template's rate")))?;
                templates.push(Template {
                    source,
                    r#in,
                    out,
                    rate,
                    synth: None,
                });
            }
            let pick = match sp.get("pick").and_then(Value::as_str).unwrap_or("weighted") {
                "weighted" => Pick::Weighted,
                "no_repeat" => Pick::NoRepeat,
                "by_variant" => Pick::ByVariant,
                p => return Err(bad(format!("spawn {sid}: pick {p}"))),
            };
            let round_robin = match sp.get("round_robin").and_then(Value::as_str) {
                None | Some("hash") => !planted(ROUND_ROBIN_HASH_ONLY),
                Some("none") => false,
                Some(r) => return Err(bad(format!("spawn {sid}: round_robin {r}"))),
            };
            // Each level's takes, in list order.
            let mut levels: Vec<Vec<usize>> = Vec::new();
            for (k, (.., level)) in entries.iter().enumerate() {
                if levels.len() < *level {
                    levels.resize(*level, Vec::new());
                }
                levels[level - 1].push(k);
            }
            if let Some(l) = levels.iter().position(Vec::is_empty) {
                return Err(bad(format!("spawn {sid}: level {} has no take", l + 1)));
            }
            let steal = match sp.get("steal").and_then(Value::as_str).unwrap_or("oldest") {
                "oldest" => Steal::Oldest,
                "furthest" => Steal::Furthest,
                "quietest" => Steal::Quietest,
                "none" => Steal::None,
                s => return Err(bad(format!("spawn {sid}: steal {s}"))),
            };
            let max_voices = sp
                .get("max_voices")
                .map_or(Some(8), Value::as_u64)
                .filter(|n| (1..=64).contains(n));
            let max_voices = max_voices
                .ok_or_else(|| bad(format!("spawn {sid}: max_voices (1 to 64)")))?
                as usize;
            let cooldown = match sp.get("cooldown") {
                None => 30 * ms,
                v => doc::time(d, v).ok_or_else(|| bad(format!("spawn {sid}: cooldown")))?,
            };
            let seed = match sp.get("seed") {
                None => String::new(),
                Some(Value::String(s)) => s.clone(),
                Some(v) => v.to_string(),
            };
            let at = sp.get("at").and_then(Value::as_str).unwrap_or("point");
            if !["point", "a", "b", "none"].contains(&at) {
                return Err(bad(format!("spawn {sid}: at {at}")));
            }
            let distance = match sp.get("distance") {
                None | Some(Value::Null) => None,
                Some(Value::String(s)) if s == "none" => None,
                Some(o @ Value::Object(_)) => {
                    let f = |k: &str, dflt: f64| o.get(k).and_then(Value::as_f64).unwrap_or(dflt);
                    let model = match o.get("model").and_then(Value::as_str) {
                        None | Some("inverse") => Model::Inverse,
                        Some("linear") => Model::Linear,
                        Some("exponential") => Model::Exponential,
                        Some(m) => return Err(bad(format!("spawn {sid}: distance model {m}"))),
                    };
                    Some(Distance {
                        model,
                        reference: f("ref", 1.0),
                        max: f("max", 10_000.0),
                        rolloff: f("rolloff", 1.0),
                    })
                }
                Some(_) => return Err(bad(format!("spawn {sid}: distance"))),
            };
            let follow = sp
                .get("follow_remap")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            let air =
                quantize::air(&format!("spawn {sid}"), sp.get("air"), &bus_of).map_err(bad)?;
            let doppler =
                crate::mixdown::doppler(&format!("spawn {sid}"), sp.get("doppler")).map_err(bad)?;
            if air.is_some() && distance.is_none() {
                return Err(bad(format!(
                    "spawn {sid}: air follows the voice's distance, so the spawn sets distance"
                )));
            }
            let lines =
                quantize::lines(d, sid, sp, planted(GRID_SUMS_ROUNDED_LINES)).map_err(bad)?;
            let ends = match sp.get("ends") {
                None | Some(Value::Null) => None,
                Some(_) if lines.is_none() => {
                    return Err(bad(format!(
                        "spawn {sid}: ends fades voices out from a grid line, so the spawn sets quantize"
                    )))
                }
                Some(e) => {
                    let named = e.get("spawns").and_then(Value::as_array);
                    let spawns = named
                        .into_iter()
                        .flatten()
                        .map(|n| ids.iter().position(|id| Some(id.as_str()) == n.as_str()))
                        .collect::<Option<Vec<usize>>>()
                        .filter(|s| !s.is_empty())
                        .ok_or_else(|| bad(format!("spawn {sid}: ends.spawns names spawns")))?;
                    let beats = match e.get("beats") {
                        Some(Value::Number(n)) if n.as_f64() == Some(0.0) => Some((0, 1)),
                        b => doc::rate(b),
                    };
                    let beats = beats.ok_or_else(|| {
                        bad(format!("spawn {sid}: ends.beats is a rational, 0 or more"))
                    })?;
                    Some((spawns, beats))
                }
            };
            let same_position = match sp.get("enter").and_then(Value::as_str) {
                None | Some("start") if sp.get("enter").is_none_or(Value::is_string) => false,
                Some("same_position") if ends.is_some() => true,
                _ => {
                    return Err(bad(format!(
                        "spawn {sid}: enter is start or same_position, beside ends"
                    )))
                }
            };
            // The remap over the list's world, if one.
            let world = list.strip_suffix(".occurrences").unwrap_or(list);
            let over_world = obj("remaps")
                .values()
                .find(|r| r.get("target").and_then(Value::as_str) == Some(world));
            let replay = over_world.and_then(|r| r.pointer("/map/replay"));
            let shown_in_replay = replay
                .filter(|_| planted(REPLAY_VOICES_AT_SHOWN_FLICK))
                .map(|preset| replays_of(preset, rows));
            let remap = over_world
                .filter(|_| replay.is_none())
                .map(|r| -> Result<Remap, Value> {
                    let keys = r
                        .pointer("/map/keys")
                        .and_then(Value::as_array)
                        .and_then(|k| {
                            k.iter()
                                .map(|k| {
                                    let linear =
                                        k.get("interp").and_then(Value::as_str) != Some("hold");
                                    Some((k.get("t")?.as_i64()?, k.get("value")?.as_i64()?, linear))
                                })
                                .collect::<Option<Vec<_>>>()
                        })
                        .ok_or_else(|| bad(format!("remap over {world}: map.keys")))?;
                    let mut keys = keys;
                    keys.sort_by_key(|k| k.0);
                    Ok(Remap { keys })
                })
                .transpose()?;
            let rate_of_remap = remap.as_ref().map(Remap::constant);
            let mut index = Vec::new();
            let mut occs = Vec::new();
            let mut waits = Vec::new();
            let mut lines_computed = 0;
            for (k, r) in rows.iter().enumerate().filter(|(_, r)| keep(r)) {
                let t = r
                    .get("t")
                    .and_then(Value::as_i64)
                    .ok_or_else(|| bad(format!("{list}[{k}]: t")))?;
                let start = match (&remap, &shown_in_replay) {
                    (Some(m), _) if !planted("spawn_starts_at_child_flick") => m.parent(t),
                    (_, Some(replays)) => shown_at(replays, t),
                    _ => t,
                };
                let wait = start;
                let start = match &lines {
                    Some(l) if !planted(STARTS_AT_OCCURRENCE) => {
                        lines_computed += 1;
                        match l.first_at_or_after(start) {
                            Some(line) => line,
                            None => continue,
                        }
                    }
                    _ => start,
                };
                let fade = match (&lines, &ends) {
                    (Some(l), Some((_, beats))) => l.beats_from(start, *beats),
                    _ => 0,
                };
                let distance = heard(r, at, pan.is_some()).map_or(0.0, |path| {
                    let (p, e) = (along(&path, start), ear.at(start).0);
                    let v = [p[0] - e[0], p[1] - e[1], p[2] - e[2]];
                    deep_canvas::ops::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
                });
                let id = |k: &str| r.get(k).map_or_else(String::new, Value::to_string);
                index.push(k);
                waits.push(wait);
                let gain = gain
                    .as_ref()
                    .map_or(1.0, |g| 10f64.powf(g.at(r, missing) / 20.0));
                let level = variant.as_ref().map_or(1, |v| {
                    let l = v.at(r, missing).round();
                    if l.is_finite() {
                        l.max(1.0) as usize
                    } else {
                        1
                    }
                });
                let span = voice_span
                    .as_ref()
                    .map(|s| s.at(r, missing))
                    .filter(|s| s.is_finite())
                    .map(|s| s.round() as i64);
                occs.push(Occ {
                    t,
                    start,
                    pair: (id("a"), id("b")),
                    gain,
                    distance,
                    level,
                    material: tagged(r),
                    span,
                    row: k,
                    fade,
                });
            }
            let mut in_flick_order: Vec<((usize, i64), Occ)> =
                index.into_iter().zip(waits).zip(occs).collect();
            in_flick_order.sort_by_key(|(_, o)| o.t);
            let (placed, occs): (Vec<(usize, i64)>, Vec<Occ>) = in_flick_order.into_iter().unzip();
            let (index, waits): (Vec<usize>, Vec<i64>) = placed.into_iter().unzip();
            let plan = Plan {
                id: sid.clone(),
                seed,
                weights: entries.iter().map(|e| e.1).collect(),
                pick,
                cooldown: if planted("spawn_ignores_cooldown") {
                    0
                } else {
                    cooldown
                },
                max_voices,
                steal,
                levels,
                round_robin,
                materials: (by_entry.iter())
                    .map(|m| m.as_ref().and_then(material_at))
                    .collect(),
                ends: ends.map(|(spawns, _)| Ends {
                    spawns,
                    same_position,
                }),
            };
            readings.push(Reading {
                sid,
                rows,
                index,
                occs,
                plan,
                templates,
                played,
                gain,
                pan,
                missing,
                at,
                distance,
                air,
                doppler,
                follow,
                remap_rate: rate_of_remap,
                lines,
                lines_computed,
                waits,
            });
        }
        let twists = Twists {
            never_ends: planted(NEVER_ENDS),
            fades_from_occurrence: planted(FADES_FROM_OCCURRENCE),
            enters_at_start: planted(ENTERS_AT_START),
            starts_every_voice_on_a_line: planted(STARTS_EVERY_VOICE),
        };
        let folded: Vec<(&Plan, &[Occ])> =
            readings.iter().map(|r| (&r.plan, &r.occs[..])).collect();
        let planned = spawn::plan_all(&folded, |s, k| readings[s].length(k), twists);
        let bus = master;
        let mut planning = Planning::default();
        for (r, voices) in readings.iter().zip(&planned) {
            let (sid, rows, index, templates) = (r.sid, r.rows, &r.index, &r.templates);
            let (gain, pan, missing, distance) = (&r.gain, &r.pan, r.missing, r.distance);
            let (pick, played, rate_of_remap) = (r.plan.pick, &r.played, r.remap_rate);
            let rate_of = |t: &Template| r.rate_of(t);
            for (n, v) in voices.iter().enumerate() {
                let t = &templates[v.template];
                let row = &rows[index[v.occurrence]];
                let placing = heard(row, r.at, pan.is_some()).map(|path| {
                    Arc::new(Placing {
                        path,
                        yaw: None,
                        ear: ear.clone(),
                    })
                });
                if let Some(placing) = &placing {
                    let places = &mut planning.places;
                    places.insert(format!("{sid}.{n}"), placing.clone());
                }
                let emitter = placing.map(|placing| Emit {
                    id: format!("{sid}.{n}"),
                    distance: distance.unwrap_or(Distance {
                        rolloff: 0.0,
                        ..Distance::default()
                    }),
                    cone: Cone::default(),
                    place: placing.place(),
                    air: r.air,
                });
                if emitter.is_some() && (r.doppler.is_some() || !zones.is_empty()) {
                    let sp = Spatial {
                        doppler: r.doppler,
                        zones: zones.clone(),
                    };
                    planning.spatial.insert(format!("{sid}.{n}"), sp);
                }
                let rate = rate_of(t);
                // The planted spawn starts each voice at the first block after its occurrence.
                let sample = FLICKS
                    / d.pointer("/transport/sample_rate")
                        .and_then(Value::as_i64)
                        .unwrap_or(48_000)
                        .max(1);
                let start = if planted(LATE_VOICE) && t.synth.is_some() {
                    let block = deep_canvas_media::mix::BLOCK * sample;
                    (v.start + block - 1).div_euclid(block) * block
                } else {
                    // #466: a voice starts on the exact sample, the first at or after its
                    // occurrence's flick (Spawn), never between two.
                    (v.start + sample - 1).div_euclid(sample) * sample
                };
                let on_sample = |f: i64| (f + sample - 1).div_euclid(sample) * sample;
                let span = match (v.fade, v.stop) {
                    (Some((from, length)), Some(stop)) if stop >= from + length => {
                        on_sample(from) + length - start
                    }
                    (_, Some(stop)) => stop - v.start,
                    (_, None) => v.length,
                };
                let entered = (v.enter as i128 * rate.0 as i128).div_euclid(rate.1 as i128) as i64;
                let synth = match &t.synth {
                    Some((sy, gate, _)) => {
                        let gate = (*gate).min(span);
                        let spec = crate::mixdown::synth::spec_of(
                            d,
                            sid,
                            sy,
                            gate,
                            index[v.occurrence] as u32,
                            Some(row),
                            plants,
                        )?;
                        Some(Arc::new(spec))
                    }
                    None => None,
                };
                let strip = Strip {
                    id: format!("{sid}.{n}"),
                    source: t.source.clone(),
                    start,
                    r#in: t.r#in + entered,
                    out: t.out,
                    rate,
                    ramp: None,
                    gain: Gain::Db(gain.as_ref().map_or(0.0, |g| g.at(row, missing))),
                    pan: pan.as_ref().map_or(0.0, |p| p.at(row, missing)),
                    fade_in: None,
                    fade_out: v.fade.filter(|f| f.1 > 0).map(|(_, length)| Fade {
                        length,
                        curve: Curve::EqualPower,
                    }),
                    looped: false,
                    span,
                    bus,
                    // Audio under a remap is muted unless its rate is constant.
                    disabled: if matches!(rate_of_remap, Some(None)) {
                        vec![(i64::MIN, i64::MAX)]
                    } else {
                        Vec::new()
                    },
                    emitter,
                    synth,
                };
                let report = json!({"spawn": sid, "occurrence": index[v.occurrence],
                    "pair": [row.get("a").cloned().unwrap_or(Value::Null), row.get("b").cloned().unwrap_or(Value::Null)],
                    "template": v.template, "start": v.start, "end": v.stop.unwrap_or(v.start + v.length), "rate": [rate.0, rate.1]});
                let mut report = report;
                if let Some(Some((job, output))) = played.get(v.template) {
                    report["job"] = job.clone();
                    report["output"] = output.clone();
                }
                if pick == Pick::ByVariant {
                    report["level"] = json!(v.level);
                    report["take"] = json!(v.take + 1);
                }
                if let Some((from, length)) = v.fade {
                    report["fade"] = json!({"from": from, "length": length});
                    planning.fades.push((strip.id.clone(), from, from + length));
                }
                if let Some((by, _)) = v.ended_by {
                    report["ended_by"] = json!(readings[by].sid);
                }
                if r.plan.ends.is_some() {
                    report["enter"] = json!(v.enter);
                }
                all.push(Planned {
                    spawn: sid.clone(),
                    occurrence: index[v.occurrence],
                    local: n,
                    stolen_by: v.stolen_by,
                    strip,
                    report,
                });
            }
        }
        all.sort_by(|a, b| {
            (a.strip.start, &a.spawn, a.occurrence).cmp(&(b.strip.start, &b.spawn, b.occurrence))
        });
        let global: BTreeMap<(&str, usize), usize> = all
            .iter()
            .enumerate()
            .map(|(g, v)| ((v.spawn.as_str(), v.local), g))
            .collect();
        let stolen: Vec<Option<usize>> = all
            .iter()
            .map(|v| v.stolen_by.map(|k| global[&(v.spawn.as_str(), k)]))
            .collect();
        // The planted steal: a synth voice takes on the filters of the voice it stole from.
        if planted(STEAL_KEEPS_FILTERS) {
            for (victim, by) in stolen.iter().enumerate() {
                if let Some(Some(sp)) = by.map(|g| all[g].strip.synth.as_mut()) {
                    Arc::make_mut(sp).inherits = Some(victim);
                }
            }
        }
        let mut strips = Vec::new();
        let mut reports = Vec::new();
        for (mut v, stolen_by) in all.into_iter().zip(stolen) {
            v.report["stolen_by"] = json!(stolen_by);
            strips.push(v.strip);
            reports.push(v.report);
        }
        for (r, voices) in readings.into_iter().zip(&planned) {
            planning.grids.push(Gridded {
                spawn: r.sid.clone(),
                waits: voices.iter().map(|v| r.waits[v.occurrence]).collect(),
                lines: r.lines,
                computed: r.lines_computed,
            });
        }
        Ok((strips, reports, planning))
    }
}

/// What a spawn on a logic item's occurrences reads that the item doesn't declare in `emits` (a
/// kind its filter names, or a field its gain or pan expression reads): `{spawn, reader, list,
/// name, close, why}`, from the document alone, before any step runs (#544).
pub(crate) fn undeclared(d: &Value, sid: &str, sp: &Value) -> Option<Value> {
    let on = sp.get("on")?;
    let list = on.get("list")?.as_str()?;
    let item = d.get("items")?.get(list.strip_suffix(".occurrences")?)?;
    if item.get("kind").and_then(Value::as_str) != Some("logic@1") {
        return None;
    }
    let emits = item
        .pointer("/params/emits")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    let kinds: Option<Vec<String>> = on.get("kinds").and_then(Value::as_array).map(|a| {
        a.iter()
            .filter_map(|k| k.as_str().map(str::to_string))
            .collect()
    });
    let exprs: Vec<Expr> = ["gain", "pan"]
        .iter()
        .filter_map(|k| Expr::compile(sp.get(*k)?.as_str()?, &Nothing, 64).ok())
        .collect();
    let fields: Vec<&str> = exprs
        .iter()
        .flat_map(|e| e.vars.iter().map(String::as_str))
        .collect();
    let (name, close) = deep_canvas::document::undeclared(&emits, kinds.as_deref(), &fields)?;
    let logic = list.trim_end_matches(".occurrences");
    Some(
        json!({"spawn": sid, "reader": format!("spawns/{sid}"), "list": list, "name": name, "close": close,
        "why": format!("spawn {sid} reads `{name}`, which {logic} doesn't declare in emits")}),
    )
}

/// Each spawn's [`undeclared`] read, as the check's error on it.
pub(crate) fn undeclared_issues(d: &Value) -> Vec<deep_canvas::document::Issue> {
    let spawns = entries_in(d.get("spawns"));
    spawns
        .filter_map(|(sid, sp)| {
            let u = undeclared(d, sid, sp)?;
            let close = elements_in(u.get("close"))
                .map(|n| json!({"name": n}))
                .collect();
            let why = u["why"].as_str().unwrap_or_default().to_string();
            Some(deep_canvas::document::Issue {
                close,
                ..deep_canvas::document::Issue::envelope(
                    "occurrence.undeclared",
                    format!("spawns/{sid}"),
                    u,
                    &why,
                )
            })
        })
        .collect()
}

/// A spawn's gain or pan: a number, or an expression over its occurrence's fields.
enum Num {
    Fixed(f64),
    Expr(Expr),
}

impl Num {
    /// Its value for an occurrence row, a field the row lacks reading as `missing`.
    fn at(&self, row: &Value, missing: f64) -> f64 {
        match self {
            Num::Fixed(n) => *n,
            Num::Expr(e) => {
                let vars: Vec<f64> = e
                    .vars
                    .iter()
                    .map(|v| row.get(v).and_then(Value::as_f64).unwrap_or(missing))
                    .collect();
                e.eval_num(&vars)
            }
        }
    }
}
