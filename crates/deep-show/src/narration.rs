//! Issue #502: a film's script (canvas primitives: Narration and captions). A line with a
//! recording plays as a strip on the bus `narration`, its words read from the words bake's record
//! its asset lists in `attached`; the words time the captions, the word markers and the spans a
//! `ducking` entry keyed by the narration reads. The caption layer is what the script adds to the
//! picture: the caption showing at t, drawn over the frame in the frame's own units.

use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas::document::frame_rate_of;
use deep_canvas::schedule::{default_view, Scheduler, Session as DocSession};
use deep_canvas::time as clock;
use deep_canvas_media::captions::{self, Block, Caption, Limits, Timing};
use deep_canvas_media::mix::{Gain, Strip};
use deep_canvas_media::{direction, doc as media_doc, heard, marks, script, FLICKS};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::evidence;
use crate::hub::Hub;
use crate::mixdown::sample_at;

#[path = "heard.rs"]
pub(crate) mod heard_back;
#[path = "profiles.rs"]
mod profiles;

/// The job kind whose record holds a recording's words.
const WORDS: &str = "bake.words";

fn hex(d: impl AsRef<[u8]>) -> String {
    d.as_ref().iter().map(|b| format!("{b:02x}")).collect()
}

/// One line of a script, as compiled.
pub(crate) struct Line {
    pub id: String,
    pub text: String,
    pub t: i64,
    /// `caption`: text only, no sound.
    pub caption: bool,
    /// `vocalization`: held by its activity bake only, with no words (#509).
    pub vocal: bool,
    /// Its recording or its speech job's audio: the asset's SHA-256, and the take's `in` and `out`.
    pub take: Option<(String, i64, i64)>,
    /// Each word of its text as (start, end) in document time; empty for a `caption` line.
    pub words: Vec<(i64, i64)>,
    /// #509: its `say`, its marked names, its locale (else the document's) and the records its
    /// audio asset lists in `attached`.
    pub say: Option<String>,
    pub names: Vec<String>,
    pub locale: String,
    pub attached: Vec<String>,
    pub tags: Vec<String>,
    pub timed: Option<Value>,
}

struct Take {
    take: (String, i64, i64),
    words: Vec<(i64, i64)>,
    attached: Vec<String>,
    ignored: Option<Value>,
    marked: Option<Marked>,
}

struct Marked {
    words: Vec<(i64, i64)>,
    records: Vec<Value>,
    own_pcm: String,
}

impl Line {
    /// Its speech span: its first word's start to its last word's end, or a vocalization's take.
    pub fn span(&self) -> Option<(i64, i64)> {
        if self.vocal {
            return self
                .take
                .as_ref()
                .map(|(_, a, b)| (self.t, self.t + (b - a)));
        }
        Some((self.words.first()?.0, self.words.last()?.1))
    }
}

/// A document's script, compiled once per script and assets.
pub(crate) struct Script {
    pub lines: Vec<Line>,
    /// Each word marker, `<line>.word:<text>#k`, with its time.
    pub markers: Vec<(String, i64)>,
    /// #509: each line's and each word marker's `[start, end]`, which `script.spoken` holds.
    pub spoken: Vec<(String, (i64, i64))>,
    /// The first thing that keeps the script from compiling: a refused line, else a BLOCKED one.
    pub problem: Option<Value>,
    /// The narrator or the recording whose license doesn't allow sharing, if any.
    pub unshareable: Option<Value>,
    pub notices: Vec<Value>,
}

impl Script {
    /// Each speaking line's span: its first word's start to its last word's end.
    pub fn spans(&self) -> Vec<(i64, i64)> {
        self.lines
            .iter()
            .filter_map(|l| Some((l.words.first()?.0, l.words.last()?.1)))
            .collect()
    }
}

/// How an export draws and lays out its captions, while it runs.
#[derive(Clone)]
pub(crate) struct View {
    /// The export's frame, in flicks.
    pub frame: i64,
    /// False for `captions.mode: closed`.
    pub draw: bool,
    /// The export's `captions.profile`.
    pub profile: Option<String>,
    /// #157: the film's cuts, in flicks, which caption timing keeps clear of.
    pub cuts: Vec<i64>,
}

/// A document's captions as laid out: the profile that holds them, its limits and the captions.
pub(crate) struct Laid {
    pub profile: String,
    pub limits: Limits,
    pub captions: Vec<Caption>,
}

pub(crate) fn graphemes(text: &str) -> usize {
    deep_text::unicode::graphemes(text).len()
}

fn shareable(license: Option<&Value>) -> bool {
    license
        .and_then(|l| l.get("shareable"))
        .and_then(Value::as_bool)
        == Some(true)
}

impl Hub<'_> {
    /// The document's script, compiled; `None` for a document without one.
    pub(crate) fn script_of(&mut self, doc: &Value) -> Option<Arc<Script>> {
        let s = doc
            .get("script")
            .filter(|s| s.get("lines").is_some_and(Value::is_object))?;
        let late = self.scenario.module_planted.as_deref() == Some("words_bake_200ms_late");
        // `script.spoken` is what a compile writes, never what it reads (#509).
        let mut read = s.clone();
        if let Some(o) = read.as_object_mut() {
            o.remove("spoken");
        }
        let key = hex(Sha256::digest(format!(
            "{read}\n{}\n{late}",
            doc.get("assets").unwrap_or(&Value::Null)
        )));
        if let Some(found) = self.media.scripts.get(&key) {
            return Some(found.clone());
        }
        let compiled = Arc::new(self.compile(doc, s, late));
        self.media.scripts.insert(key, compiled.clone());
        Some(compiled)
    }

    fn compile(&mut self, doc: &Value, s: &Value, late: bool) -> Script {
        let mut out = Script {
            lines: Vec::new(),
            markers: Vec::new(),
            spoken: Vec::new(),
            problem: None,
            unshareable: None,
            notices: Vec::new(),
        };
        if !shareable(s.pointer("/narrator/license")) {
            out.unshareable = Some(
                json!({"narrator": s.pointer("/narrator/name"), "license": s.pointer("/narrator/license")}),
            );
        }
        let (mut refused, mut blocked): (Option<Value>, Option<Value>) = (None, None);
        let mut note = |p: Value| {
            let slot = if p["outcome"] == "blocked" {
                &mut blocked
            } else {
                &mut refused
            };
            slot.get_or_insert(p);
        };
        let doc_locale = doc
            .get("locale")
            .and_then(Value::as_str)
            .unwrap_or("en")
            .to_string();
        let entries: Vec<(&String, &Value)> =
            s["lines"].as_object().into_iter().flatten().collect();
        // Each line read on its own: its words relative to its start, so `after` can place it.
        let mut lines: Vec<Line> = Vec::new();
        let mut after: Vec<(String, String, i64)> = Vec::new();
        let mut placed: BTreeMap<String, i64> = BTreeMap::new();
        for (id, l) in &entries {
            let id = id.as_str();
            let str_of = |k: &str| l.get(k).and_then(Value::as_str).map(str::to_string);
            let text = str_of("text").unwrap_or_default();
            let kind = l.get("kind").and_then(Value::as_str).unwrap_or("speech");
            let names: Vec<String> = l
                .get("names")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect();
            let mut line = Line {
                id: id.to_string(),
                text,
                t: 0,
                caption: kind == "caption",
                vocal: kind == "vocalization",
                take: None,
                words: Vec::new(),
                say: str_of("say"),
                names,
                locale: str_of("locale").unwrap_or_else(|| doc_locale.clone()),
                attached: Vec::new(),
                tags: Vec::new(),
                timed: None,
            };
            let refuse = |code: &str, why: String| json!({"outcome": "refused", "code": code, "line": id, "why": why});
            let asked = match direction::asked(l.get("direction")) {
                Ok(asked) => asked,
                Err(refused) => {
                    note(
                        json!({"outcome": "refused", "code": "narration.direction", "line": id, "field": refused.field,
                        "why": format!("line `{id}`'s direction: {}", refused.why)}),
                    );
                    None
                }
            };
            line.tags = direction::tags(asked.as_ref());
            match (l.get("after"), l.get("t")) {
                (Some(_), Some(_)) => note(refuse(
                    "narration.after",
                    format!("line `{id}` names both `t` and `after`; give one"),
                )),
                (Some(a), None) => match a.as_str() {
                    Some("none") => {
                        placed.insert(id.to_string(), 0);
                    }
                    Some(a) => {
                        let gap = match l.get("gap") {
                            None => Some(FLICKS * 3 / 10),
                            Some(Value::Number(n)) => {
                                n.as_f64().map(|g| (g * FLICKS as f64).round() as i64)
                            }
                            v => media_doc::time(doc, v),
                        };
                        match gap {
                            Some(g) => after.push((id.to_string(), a.to_string(), g)),
                            None => note(refuse(
                                "bad_time",
                                format!("line `{id}`'s gap isn't a time"),
                            )),
                        }
                    }
                    None => note(refuse(
                        "narration.after",
                        format!("line `{id}`'s after isn't a line ID"),
                    )),
                },
                (None, t) => match media_doc::time(doc, t) {
                    Some(t) => {
                        placed.insert(id.to_string(), t);
                    }
                    None => note(refuse("bad_time", format!("line `{id}`'s t isn't a time"))),
                },
            }
            if !line.caption && !line.vocal {
                if let Err(p) = heard_back::expected_of(&line) {
                    note(match p {
                        heard::SayProblem::NotText { text, say } => {
                            json!({"outcome": "refused", "code": "say_not_text", "line": id, "text": text, "say": say,
                            "why": format!("line `{id}`'s say has `{say}` where its text has `{text}`, which isn't a marked name, a homograph's reading or a polyphonic character's reading")})
                        }
                        heard::SayProblem::Polyphonic { ch, readings } => {
                            json!({"outcome": "refused", "code": "narration.polyphonic", "line": id, "character": ch, "readings": readings,
                            "why": format!("line `{id}` has the polyphonic character {ch} with no reading in say: write it as {ch}[reading], one of {}", readings.join(", "))})
                        }
                    });
                }
            }
            if !line.caption {
                match self.take_of(doc, id, l, (line.vocal, late), asked.as_ref()) {
                    Ok(Take {
                        take,
                        words,
                        attached,
                        ignored,
                        marked,
                    }) => {
                        line.attached = attached;
                        out.notices.extend(ignored);
                        if !line.vocal {
                            match word_times(&line, &words) {
                                Some(w) => {
                                    line.words = w;
                                    if let Some(marked) = &marked {
                                        time_by_marks(&mut line, marked);
                                    }
                                }
                                None => note(
                                    json!({"outcome": "refused", "code": "narration.words_differ", "line": id,
                                    "words": line.text.split_whitespace().count(), "record_words": words.len(),
                                    "why": format!("line `{id}` has {} words and its words record counts {} inside its take", line.text.split_whitespace().count(), words.len())}),
                                ),
                            }
                        }
                        if out.unshareable.is_none()
                            && l.get("recording").is_some()
                            && !shareable(asset_of(doc, l).and_then(|a| a.get("license")))
                        {
                            out.unshareable =
                                Some(json!({"line": id, "asset": l.pointer("/recording/asset")}));
                        }
                        line.take = Some(take);
                    }
                    Err(problem) => note(problem),
                }
            }
            lines.push(line);
        }
        // `after`: a line starts `gap` after that line's last word ends, in dependency order.
        let speaking: BTreeMap<&str, &Line> = lines
            .iter()
            .filter(|l| !l.caption)
            .map(|l| (l.id.as_str(), l))
            .collect();
        for (id, a, _) in &after {
            if !speaking.contains_key(a.as_str()) {
                note(
                    json!({"outcome": "refused", "code": "narration.after", "line": id, "after": a, "why": format!("line `{id}`'s after names `{a}`, which isn't a speaking line")}),
                );
            }
        }
        let mut pending = after;
        while !pending.is_empty() {
            let before = pending.len();
            pending.retain(|(id, a, gap)| {
                let (Some(t), Some(l)) = (placed.get(a), speaking.get(a.as_str())) else {
                    return true;
                };
                let Some(end) = l.span().map(|(_, e)| e) else {
                    return true;
                };
                placed.insert(id.clone(), t + end + gap);
                false
            });
            if pending.len() == before {
                break;
            }
        }
        for (id, a, _) in &pending {
            if speaking.get(a.as_str()).is_some_and(|l| l.span().is_some()) {
                note(
                    json!({"outcome": "refused", "code": "narration.after", "line": id, "after": a, "why": format!("line `{id}`'s after leads round a loop of lines")}),
                );
            }
        }
        for line in &mut lines {
            let t = placed.get(&line.id).copied().unwrap_or(0);
            line.t = t;
            for w in &mut line.words {
                *w = (w.0 + t, w.1 + t);
            }
        }
        lines.sort_by(|a, b| (a.t, &a.id).cmp(&(b.t, &b.id)));
        for line in &lines {
            if !line.words.is_empty() {
                let texts: Vec<&str> = line.text.split_whitespace().collect();
                let names = script::marker_names(&line.id, &texts);
                out.markers
                    .extend(names.iter().cloned().zip(line.words.iter().map(|w| w.0)));
                out.spoken
                    .extend(names.into_iter().zip(line.words.iter().copied()));
            }
            if let Some(span) = line.span() {
                out.spoken.push((line.id.clone(), span));
            }
        }
        // Two lines of one narrator never overlap.
        let mut spans: Vec<(i64, i64, &str)> = lines
            .iter()
            .filter_map(|l| l.span().map(|(a, b)| (a, b, l.id.as_str())))
            .collect();
        spans.sort();
        let mut latest: Option<(i64, &str)> = None;
        for (start, end, id) in spans {
            if let Some((e, first)) = latest.filter(|(e, _)| start < *e) {
                let overlap = ((e - start) as f64 / FLICKS as f64 * 1000.0).round() / 1000.0;
                note(
                    json!({"outcome": "refused", "code": "narration.overlap", "lines": [first, id], "overlap": overlap,
                    "fix": {"line": id, "after": first},
                    "why": format!("line `{id}` starts {overlap} s before line `{first}` ends: give `{id}` after: {first}")}),
                );
            }
            if latest.is_none_or(|(e, _)| end > e) {
                latest = Some((end, id));
            }
        }
        out.lines = lines;
        out.problem = refused.or(blocked);
        out
    }

    /// A speaking line's take, its words relative to its start, and its asset's attached records,
    /// or why it has none.
    fn take_of(
        &mut self,
        doc: &Value,
        id: &str,
        l: &Value,
        (vocal, late): (bool, bool),
        asked: Option<&Value>,
    ) -> Result<Take, Value> {
        let speech = l.get("speech");
        let Some(rec) = l.get("recording").or(speech) else {
            return Err(
                json!({"outcome": "blocked", "state": "BLOCKED", "code": "narration.speech_job", "line": id,
                "reason": format!("line `{id}` has no recording, so it needs its speech job, which hasn't run")}),
            );
        };
        let refused = |code: &str, why: String| json!({"outcome": "refused", "code": code, "line": id, "why": why});
        let asset = asset_of(doc, l).ok_or_else(|| {
            refused(
                "narration.no_asset",
                format!(
                    "line `{id}`'s audio names `{}`, which isn't an entry of assets",
                    rec["asset"]
                ),
            )
        })?;
        let sha = asset
            .get("sha256")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string();
        let (rate, channels, pcm) = self.pcm(&sha)?;
        let bytes: Vec<u8> = pcm.iter().flat_map(|x| x.to_le_bytes()).collect();
        let pcm_sha = hex(Sha256::digest(&bytes));
        let end =
            ((pcm.len() / channels.max(1)) as i128 * FLICKS as i128 / rate.max(1) as i128) as i64;
        let r#in = media_doc::time(doc, rec.get("in")).unwrap_or(0);
        let out = match rec.get("out") {
            None => end,
            v => media_doc::time(doc, v).unwrap_or(end),
        };
        let attached: Vec<String> = asset
            .get("attached")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .map(str::to_string)
            .collect();
        let records: Vec<(String, Value)> = attached
            .iter()
            .filter_map(|r| {
                Some((
                    r.clone(),
                    serde_json::from_slice(&evidence::read(&self.scenario.evidence, r)?).ok()?,
                ))
            })
            .collect();
        let (mut ignored, mut marked) = (None, None);
        if speech.is_some() {
            // The speech job's record must be of what the line says now.
            let said = l
                .get("say")
                .or(l.get("text"))
                .and_then(Value::as_str)
                .unwrap_or_default();
            let rate_of = |v: Option<&Value>| v.and_then(Value::as_f64).unwrap_or(1.0);
            let current = records.iter().map(|(_, r)| r).find(|r| {
                r["kind"] == "speech"
                    && r["say"] == said
                    && rate_of(r.get("rate")) == rate_of(l.get("rate"))
                    && l.get("voice").is_none_or(|v| r.get("voice") == Some(v))
                    && r.get("direction") == asked
            });
            let Some(spoken) = current else {
                return Err(
                    json!({"outcome": "blocked", "state": "BLOCKED", "code": "narration.speech_job", "line": id,
                    "reason": format!("line `{id}`'s speech audio has no speech record of what it says {}now: run its speech job", if asked.is_some() { "and asks " } else { "" })}),
                );
            };
            if spoken["direction_ignored"]
                .as_array()
                .is_some_and(|fields| !fields.is_empty())
            {
                ignored = Some(
                    json!({"code": "direction_ignored", "ids": [id], "path": format!("script/lines/{id}/direction"),
                    "actual": {"line": id, "engine": spoken["engine"], "ignored": spoken["direction_ignored"]},
                    "what": format!("line `{id}`'s engine {} dropped {} of its direction", spoken["engine"], spoken["direction_ignored"])}),
                );
            }
            if let Some(words) = spoken.get("marks").and_then(|m| marks::words(m, said)) {
                let ch = channels.max(1);
                let frames = (pcm.len() / ch) as i64;
                let first = sample_at(r#in, rate).clamp(0, frames) as usize;
                let last = (sample_at(out, rate).clamp(0, frames) as usize).max(first);
                let own: Vec<u8> = pcm[first * ch..last * ch]
                    .iter()
                    .flat_map(|x| x.to_le_bytes())
                    .collect();
                marked = Some(Marked {
                    words: script::counted(&words, 0, r#in, out),
                    records: records.iter().map(|(_, r)| r.clone()).collect(),
                    own_pcm: hex(Sha256::digest(&own)),
                });
            }
        }
        let take = (sha, r#in, out);
        if vocal {
            return Ok(Take {
                take,
                words: Vec::new(),
                attached,
                ignored,
                marked: None,
            });
        }
        let Some((record, r)) = records.iter().find(|(_, r)| r["kind"] == WORDS) else {
            if let Some((record, r)) = records
                .iter()
                .find(|(_, r)| !OTHER_RECORDS.iter().any(|k| r["kind"] == *k))
            {
                return Err(refused(
                    "record_of_another_kind",
                    format!(
                        "line `{id}`'s attached record {record} is of {}, not {WORDS}",
                        r["kind"]
                    ),
                ));
            }
            let _ = evidence::put(&self.scenario.evidence, &bytes);
            return Err(
                json!({"outcome": "blocked", "state": "BLOCKED", "code": "narration.words_unbaked", "line": id, "job": WORDS,
                "pcm_sha256": pcm_sha, "sample_rate": rate, "channels": channels,
                "reason": format!("line `{id}`'s audio has no words record attached: run {WORDS} on the PCM {pcm_sha}")}),
            );
        };
        if r["pcm_sha256"] != pcm_sha.as_str() {
            return Err(refused(
                "record_of_another_pcm",
                format!(
                    "line `{id}`'s words record {record} is of the PCM {}, not {pcm_sha}",
                    r["pcm_sha256"]
                ),
            ));
        }
        let words: Option<Vec<(i64, i64)>> = r["words"].as_array().and_then(|ws| {
            ws.iter()
                .map(|w| Some((w.get("start")?.as_i64()?, w.get("end")?.as_i64()?)))
                .collect()
        });
        let words = words.ok_or_else(|| {
            refused(
                "bad_record",
                format!("line `{id}`'s words record {record} lists no words"),
            )
        })?;
        // Planted: the words bake reads 200 ms late.
        let shift = if late { FLICKS / 5 } else { 0 };
        let counted = script::counted(&words, 0, r#in, out)
            .into_iter()
            .map(|(s, e)| (s + shift, e + shift))
            .collect();
        Ok(Take {
            take,
            words: counted,
            attached,
            ignored,
            marked,
        })
    }

    pub(crate) fn with_script(&mut self, doc: &Value, mut notices: Vec<Value>) -> Vec<Value> {
        let directed = doc
            .pointer("/script/lines")
            .and_then(Value::as_object)
            .is_some_and(|lines| lines.values().any(|l| l.get("direction").is_some()));
        if directed {
            notices.extend(self.script_of(doc).iter().flat_map(|s| s.notices.clone()));
        }
        notices
    }

    /// The script's lines with recordings as strips on bus `bus`.
    pub(crate) fn narration_strips(&mut self, s: &Script, bus: usize) -> Result<Vec<Strip>, Value> {
        let mut out = Vec::new();
        for l in &s.lines {
            let Some((sha, r#in, end)) = &l.take else {
                continue;
            };
            out.push(Strip {
                id: format!("script.{}", l.id),
                source: self.source(sha)?,
                start: l.t,
                r#in: *r#in,
                out: *end,
                rate: (1, 1),
                ramp: None,
                gain: Gain::Db(0.0),
                pan: 0.0,
                fade_in: None,
                fade_out: None,
                looped: false,
                span: (end - r#in).max(0),
                bus,
                disabled: Vec::new(),
                emitter: None,
                synth: None,
            });
        }
        Ok(out)
    }

    /// The document's captions, laid out on frames `frame` flicks long and held to `profile`,
    /// the script's block's, or the first shipped profile that names the document's locale.
    pub(crate) fn captions_of(
        &mut self,
        doc: &Value,
        frame: i64,
        profile: Option<&str>,
    ) -> Result<Option<Laid>, Value> {
        let Some(s) = self.script_of(doc) else {
            return Ok(None);
        };
        if let Some(problem) = &s.problem {
            return Err(problem.clone());
        }
        let block = doc
            .pointer("/script/captions")
            .cloned()
            .unwrap_or(Value::Null);
        let locale = doc.get("locale").and_then(Value::as_str).unwrap_or("en");
        let named = profile.or_else(|| block.get("profile").and_then(Value::as_str));
        let (profile, held) = match named {
            Some(name) => self.caption_row(doc, name).ok_or_else(|| json!({"outcome": "refused", "code": "unknown_caption_profile", "profile": name}))?,
            None => captions::profile_for(locale).map(|p| (p.name.to_string(), p.limits)).ok_or_else(|| {
                json!({"outcome": "blocked", "state": "BLOCKED", "code": "caption_profile_missing", "locale": locale,
                    "reason": format!("no shipped caption profile names the locale `{locale}`")})
            })?,
        };
        let seconds = |k: &str| {
            block
                .get(k)
                .and_then(Value::as_f64)
                .map(|s| (s * FLICKS as f64).round() as i64)
        };
        let whole = |k: &str| block.get(k).and_then(Value::as_u64);
        let limits = held.stricter(&Block {
            max_chars: whole("max_chars").map(|n| n as usize),
            max_lines: whole("max_lines").map(|n| n as usize),
            max_cps_milli: block
                .get("max_cps")
                .and_then(Value::as_f64)
                .map(|c| (c * 1000.0).round() as i64),
            min_dur: seconds("min_dur"),
            gap_frames: whole("gap_frames").map(|n| n as i64),
        });
        let lines: Vec<captions::Line> = s
            .lines
            .iter()
            .map(|l| captions::Line {
                id: &l.id,
                text: &l.text,
                timing: if l.caption || l.vocal {
                    Timing::At(l.t)
                } else {
                    Timing::Words(l.words.clone())
                },
            })
            .collect();
        // #157: an export's captions keep clear of the film's cuts.
        let cuts = self
            .media
            .captions
            .as_ref()
            .map(|v| v.cuts.clone())
            .unwrap_or_default();
        let mut captions = captions::layout(&lines, &limits, frame, &graphemes, &cuts).map_err(|m| {
            json!({"outcome": "refused", "code": "narration.words_differ", "line": m.line, "words": m.words, "record_words": m.times})
        })?;
        // #466's planted design times each caption from the end of its entrance.
        if self.scenario.module_planted.as_deref() == Some(crate::caption_design::AFTER_ENTRANCE)
            && self.caption_design(doc).is_some()
        {
            for c in &mut captions {
                let by = crate::caption_design::entrance_span(c.start, c.end);
                c.start += by;
                c.end += by;
            }
        }
        Ok(Some(Laid {
            profile,
            limits,
            captions,
        }))
    }

    /// Sets the caption the frame at `t` draws: the one showing then, in a live view or in the
    /// export that is running, or none.
    pub(crate) fn caption_at(&mut self, doc: &Value, t: i64) {
        self.renderer.caption = None;
        if doc.get("script").is_none() {
            return;
        }
        let view = self.media.captions.clone();
        if view.as_ref().is_some_and(|v| !v.draw) {
            return;
        }
        let frame = match &view {
            Some(v) => v.frame,
            None => {
                let (p, q) = doc
                    .get("transport")
                    .and_then(frame_rate_of)
                    .unwrap_or((60, 1));
                clock::frame_length(p, q).unwrap_or(FLICKS / 60)
            }
        };
        let profile = view.and_then(|v| v.profile);
        let Ok(Some(laid)) = self.captions_of(doc, frame, profile.as_deref()) else {
            return;
        };
        let Some(caption) = laid.captions.iter().find(|c| c.start <= t && t < c.end) else {
            return;
        };
        // #466: a caption whose words already show on screen points at them and draws nothing.
        let ignored = self.scenario.module_planted.as_deref()
            == Some(crate::caption_design::SHOWN_BY_IGNORED);
        if let Some(by) = doc
            .pointer("/script/captions/shown_by")
            .and_then(Value::as_str)
        {
            if !ignored && crate::caption_design::shown_by(doc, by, &caption.lines) {
                return;
            }
        }
        self.renderer.caption = self.caption_drawn(doc, caption, laid.limits.max_lines, t);
    }

    /// The caption design of `doc`'s look, when it gives one.
    pub(crate) fn caption_design(&self, doc: &Value) -> Option<crate::caption_design::Design> {
        let def = self.look_def_of(doc)?;
        crate::caption_design::design_of(&def).ok().flatten()
    }

    /// One caption as the layer draws it: its lines, centred, in the block's font role at its
    /// size, inside its box, over a rect of the box in its plate role when it names one.
    fn caption_drawn(
        &mut self,
        doc: &Value,
        caption: &Caption,
        max_lines: usize,
        t: i64,
    ) -> Option<Arc<crate::snapshot::Drawn>> {
        let (items, key) = self.caption_items(doc, caption, max_lines, t)?;
        if let Some(found) = self.media.captions_drawn.get(&key) {
            return Some(found.clone());
        }
        let size = doc.get("size")?;
        let mut layer = json!({"format": 1, "id": doc.get("id").cloned().unwrap_or(json!("captions")), "profile": "figure",
            "title": "Captions", "description": "The caption layer of a film: the caption showing now.", "size": size,
            "layers": {"captions": {"writer": "captions", "title": "Captions", "order": "a0"}}, "items": items});
        if let Some(look) = doc.get("look") {
            layer["look"] = look.clone();
        }
        let mut sched = Scheduler::new(&self.startup.sealed, self.options());
        let mut session: DocSession = self.new_session(&layer);
        session.load(&mut sched, &layer);
        session.frame(&mut sched, 0, &default_view(&layer));
        let painted = crate::frames::drawing_of(&sched, &session)?;
        let drawn = Arc::new(
            self.renderer
                .prepare_drawing(&painted, &self.scenario.evidence)
                .ok()?,
        );
        self.media.captions_drawn.insert(key, drawn.clone());
        Some(drawn)
    }

    /// One caption's items as the layer draws them at `t` (its plate and its text, `plate` and
    /// `text`), and the key its drawing is kept by: its lines, centred, in the block's font role
    /// at its size, inside its box, over a rect of the box in its plate role when it names one;
    /// or, when the look designs captions (#466), its plate and entrance as the design says.
    pub(crate) fn caption_items(
        &self,
        doc: &Value,
        caption: &Caption,
        max_lines: usize,
        t: i64,
    ) -> Option<(serde_json::Map<String, Value>, String)> {
        let block = doc
            .pointer("/script/captions")
            .cloned()
            .unwrap_or(Value::Null);
        let size = doc.get("size").and_then(Value::as_array)?;
        let (w, h) = (size.first()?.as_f64()?, size.get(1)?.as_f64()?);
        let text_size = block.get("size").and_then(Value::as_f64).unwrap_or(13.0);
        let safe = doc.get("safe").and_then(Value::as_f64).unwrap_or(24.0);
        let line_height = (1.3 * text_size).round();
        let rect: Vec<f64> = match block.get("box").and_then(Value::as_array) {
            Some(b) if b.len() == 4 => b.iter().filter_map(Value::as_f64).collect(),
            _ => {
                let tall = max_lines as f64 * line_height;
                vec![safe, h - safe - tall, w - 2.0 * safe, tall]
            }
        };
        if rect.len() != 4 {
            return None;
        }
        let text = caption.lines.join("\n");
        let design = self.caption_design(doc);
        let entrance = crate::caption_design::entrance_span(caption.start, caption.end);
        let into = design
            .as_ref()
            .map_or(0, |_| (t - caption.start).clamp(0, entrance));
        let plant = self.scenario.module_planted.as_deref()
            == Some(crate::caption_design::PLATE_IN_TEXT_ROLE);
        let key = hex(Sha256::digest(format!(
            "{text}\n{block}\n{rect:?}\n{w}x{h}\n{}\n{into}/{entrance}\n{plant}",
            doc.get("look").unwrap_or(&Value::Null)
        )));
        let font = block.get("font").and_then(Value::as_str).unwrap_or("body");
        if let Some(d) = &design {
            let role = block.get("plate").and_then(Value::as_str);
            let items = crate::caption_design::items(
                d,
                &caption.lines,
                (font, text_size, role),
                ([w, h], safe),
                (into, entrance),
                plant,
            );
            return Some((items, key));
        }
        let mut items = serde_json::Map::new();
        if let Some(role) = block.get("plate").and_then(Value::as_str) {
            items.insert("plate".into(), json!({"id": "plate", "kind": "rect@1", "layer": "captions", "name": "Caption plate", "order": "a1",
                "params": {"box": rect, "paint": {"fill": {"role": role}}}}));
        }
        items.insert("text".into(), json!({"id": "text", "kind": "text@1", "layer": "captions", "name": "Caption", "order": "a2",
            "params": {"text": text, "font": font, "size": text_size,
                "box": {"w": rect[2], "h": rect[3]}, "autosize": "none", "align": "center", "valign": "middle"},
            "at": {"pos": [rect[0], rect[1], 0]}}));
        Some((items, key))
    }

    /// The caption layer over a finished frame: the caption set for this frame, drawn once.
    pub(crate) fn caption_over(&mut self, rgba: &mut [u8], size: [u16; 2]) {
        if let Some(caption) = self.renderer.caption.take() {
            let top = self.renderer.raster(&caption, size, None);
            crate::snapshot::over(rgba, &top);
        }
    }
}

/// The `assets` entry a line's recording, or its speech job's audio, names.
pub(crate) fn asset_of<'d>(doc: &'d Value, line: &Value) -> Option<&'d Value> {
    let audio = line.get("recording").or(line.get("speech"))?;
    doc.get("assets")?.get(audio.get("asset")?.as_str()?)
}

fn time_by_marks(line: &mut Line, marked: &Marked) {
    let id = line.id.clone();
    let aligner = |reason: &str| json!({"line": id, "source": "aligner", "reason": reason});
    if !heard_back::passes_alone(line, &marked.records, &marked.own_pcm) {
        line.timed = Some(aligner("transcript"));
        return;
    }
    let Some(words) = word_times(line, &marked.words) else {
        line.timed = Some(aligner("differs"));
        return;
    };
    line.timed = Some(match marks::first_apart(&words, &line.words) {
        None => {
            line.words = words;
            json!({"line": id, "source": "tts_marks"})
        }
        Some((k, apart)) => {
            let texts: Vec<&str> = line.text.split_whitespace().collect();
            let mut row = aligner("differs");
            row["word"] = json!(script::marker_names(&id, &texts).get(k));
            row["ms"] = json!((apart as f64 / FLICKS as f64 * 1e6).round() / 1e3);
            row
        }
    });
}

/// The records an audio asset may list beside its words record (#509).
const OTHER_RECORDS: [&str; 4] = [
    "narration.transcript",
    "bake.activity",
    "speech",
    "face.track",
];

/// Each of a line's text words as (start, end), from the words record's words: one for one, or
/// through `say` when the record is of its words.
fn word_times(line: &Line, words: &[(i64, i64)]) -> Option<Vec<(i64, i64)>> {
    let texts = line.text.split_whitespace().count();
    if words.len() == texts {
        return Some(words.to_vec());
    }
    let say = line.say.as_deref()?;
    if words.len() != say.split_whitespace().count() {
        return None;
    }
    let e = heard::Expected::of(&line.text, Some(say), &line.names, &line.locale).ok()?;
    e.text_words_in_say(texts)
        .into_iter()
        .map(|m| m.and_then(|(a, b)| Some((words.get(a)?.0, words.get(b)?.1))))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_license_that_says_shareable_true_allows_sharing() {
        assert!(shareable(Some(
            &json!({"id": "CC0-1.0", "shareable": true})
        )));
        assert!(!shareable(Some(
            &json!({"id": "platform", "shareable": false})
        )));
        // An unknown license is never treated as shareable.
        assert!(!shareable(Some(&json!({"id": "unknown"}))));
        assert!(!shareable(None));
    }
}
