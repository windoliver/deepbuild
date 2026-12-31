//! Issue #499: the media module's mix as `deep-show run` calls (the #499 mix acceptance README):
//! `media_mix` renders a media document's sound as the export does, one transport playing and
//! seeking through its segments; `handed` reads what a panel's live transport handed the device
//! gate. Both render through the same player (deep-canvas-media's `Player`), so the live mix is
//! the export's. Assets are decoded in the decode worker, as every asset is.

use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas::camera::leading_three;
use deep_canvas::document::elements_in;
use deep_canvas_media::delay::{DelaySpec, PitchSpec};
use deep_canvas_media::dynamics::{CompressorSpec, LimiterSpec, Makeup};
use deep_canvas_media::emitter::{Cone, Distance, Doppler, Model, Zone};
use deep_canvas_media::mix::{
    amp, Bus, BusSend, Curve, Emit, Gain, Mix, Place, Planted as MixPlanted, Player, Proc,
    ProcKind, Source, Spatial, Strip,
};
use deep_canvas_media::shape::{CrushSpec, ModulateSpec, ShaperSpec};
use deep_canvas_media::synth::preset::Curve as SynthCurve;
use deep_canvas_media::{doc, eq, reverb, FLICKS};
use deep_codecs::DECODE_WORKER;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

/// A decoded audio asset: its rate, channels, samples and loop points in samples.
pub(crate) type Decoded = (i64, usize, Vec<f32>, Option<(i64, i64)>);

use crate::evidence;
use crate::export::hex;
use crate::hub::{Hub, Planted, Scenario};
use crate::refused;
use crate::spawn;

#[path = "cut.rs"]
pub(crate) mod cut;
#[path = "score_plan.rs"]
pub(crate) mod score_plan;
#[path = "synth.rs"]
pub(crate) mod synth;

/// An open span's end: far past any play, with room for sums of flicks.
const OPEN: i64 = i64::MAX / 8;

pub enum MixCall {
    Mix {
        doc: Value,
        segments: Vec<(i64, i64, bool)>,
        /// #544: the input track the document's logic items read.
        track: Vec<Value>,
        /// #507: a document whose session is replayed, its played form in place of `doc`.
        session: Option<String>,
    },
    Handed {
        panel: String,
        from: i64,
        to: i64,
    },
    /// #500: one analysis bake of one asset.
    Bake(Value),
    /// #935: one entry of a document's `sounds` held to audio.gen.
    Gen {
        doc: Value,
        sound: String,
    },
    /// #154: a score's render plan, `{doc, item}`.
    Score(Value),
    /// #155: a document's foley jobs, `{doc}`.
    Foley(Value),
    /// #509: a line's words and a transcript compared after normalizer@1.
    Heard(Map<String, Value>),
    /// #501: a media document played live on the default output for `seconds` of real time.
    Soak {
        media: Value,
        seconds: u64,
        /// #525: scripted presses during a live play, each `(at, control, value)`: host flicks
        /// after the play starts.
        presses: Vec<(i64, String, Value)>,
    },
}

/// One of this issue's mix calls, or `None` for a line that lacks a field it needs.
pub fn parse_call(name: &str, c: &Map<String, Value>) -> Option<MixCall> {
    let t = |k: &str| c.get(k)?.as_i64();
    Some(match name {
        "media_mix" => MixCall::Mix {
            session: c.get("session").and_then(Value::as_str).map(str::to_string),
            doc: match c.get("session") {
                Some(_) => Value::Null,
                None => c.get("doc").filter(|d| d.is_object())?.clone(),
            },
            segments: c
                .get("segments")?
                .as_array()?
                .iter()
                .map(|s| {
                    let write = s.get("write").map_or(Some(false), Value::as_bool)?;
                    Some((s.get("from")?.as_i64()?, s.get("to")?.as_i64()?, write))
                })
                .collect::<Option<_>>()?,
            track: crate::listed(c.get("track"), |t| Some(t.clone()))?,
        },
        "media_bake" => MixCall::Bake(c.get("bake").filter(|b| b.is_object())?.clone()),
        "media_gen" => MixCall::Gen {
            doc: c.get("doc").filter(|d| d.is_object())?.clone(),
            sound: c.get("sound")?.as_str()?.to_string(),
        },
        "score_plan" => MixCall::Score(Value::Object(c.clone())),
        "foley_plan" => MixCall::Foley(Value::Object(c.clone())),
        "media_heard" => MixCall::Heard(c.clone()),
        "handed" => MixCall::Handed {
            panel: c.get("panel")?.as_str()?.to_string(),
            from: t("from")?,
            to: t("to")?,
        },
        "soak" => MixCall::Soak {
            media: c.get("media").filter(|d| d.is_object())?.clone(),
            seconds: c.get("seconds")?.as_u64().filter(|s| *s > 0)?,
            presses: crate::listed(c.get("presses"), |x| {
                Some((
                    x.get("at")?.as_i64()?,
                    x.get("control")?.as_str()?.to_string(),
                    x.get("value").cloned().unwrap_or(json!(true)),
                ))
            })?,
        },
        _ => return None,
    })
}

/// The first sample at or after `t` at `rate`.
pub fn sample_at(t: i64, rate: i64) -> i64 {
    (t as i128 * rate as i128).div_euclid(FLICKS as i128) as i64
        + i64::from((t as i128 * rate as i128).rem_euclid(FLICKS as i128) != 0)
}

pub(crate) fn pcm_bytes(pcm: &[f32]) -> Vec<u8> {
    pcm.iter().flat_map(|x| x.to_le_bytes()).collect()
}

/// Interleaved stereo f32 as an IEEE float WAV at `rate`.
pub fn float_wav(samples: &[f32], channels: u16, rate: i64) -> Vec<u8> {
    let data = (samples.len() * 4) as u32;
    let mut b = Vec::with_capacity(44 + data as usize);
    b.extend_from_slice(b"RIFF");
    b.extend_from_slice(&(36 + data).to_le_bytes());
    b.extend_from_slice(b"WAVEfmt ");
    b.extend_from_slice(&16u32.to_le_bytes());
    b.extend_from_slice(&3u16.to_le_bytes());
    b.extend_from_slice(&channels.to_le_bytes());
    b.extend_from_slice(&(rate as u32).to_le_bytes());
    b.extend_from_slice(&(rate as u32 * 4 * channels as u32).to_le_bytes());
    b.extend_from_slice(&(4 * channels).to_le_bytes());
    b.extend_from_slice(&32u16.to_le_bytes());
    b.extend_from_slice(b"data");
    b.extend_from_slice(&data.to_le_bytes());
    for s in samples {
        b.extend_from_slice(&s.to_le_bytes());
    }
    b
}

/// The mix's planted wrong programs, from the scenario's; `live` plants the live mixer's too.
pub fn planted_of(scenario: &Scenario, live: bool) -> MixPlanted {
    let p = scenario.planted;
    let module = |name: &str| scenario.module_planted.as_deref() == Some(name);
    MixPlanted {
        restores_without_tail: p == Some(Planted::ReverbRestoresWithoutTail),
        ring_drops_oldest: p == Some(Planted::RingDropsOldest),
        holds_gain_per_block: live && p == Some(Planted::MixerHoldsGainPerBlock),
        inverse_only: p == Some(Planted::EmitterAlwaysInverse),
        cone_reversed: p == Some(Planted::ConeSignReversed),
        // #1818's live in the media module's list, planted for the whole run.
        limiter_sample_peaks: module("limiter_holds_sample_peaks"),
        hard_knee: module("compressor_hard_knee"),
        no_latency_compensation: module("mix_without_latency_compensation")
            || module("limiter_lookahead_uncompensated"),
        pitch_ignores_semitones: module("pitch_ignores_semitones"),
        sends_tap_post: module("send_always_post"),
        delay_empties_at_seek: module("delay_empties_line_at_seek"),
        synth_around_master: module("synth_bypasses_master"),
        synth_grid_at_seek: module("synth_grid_from_seek"),
        synth_ring_drops_oldest: module("synth_ring_drops_oldest"),
        // #204's export plant is set by the export alone.
        synth_block_64: false,
        air_cutoff_linear_in_hertz: module("air_cutoff_linear_in_hz"),
        air_dulls_behind: module("air_dulls_voice_behind"),
        air_restarts_at_seek: module("air_filter_restarts_at_seek"),
        doppler_frame: None,
        warp_restarts_at_seek: module("doppler_read_restarts_at_seek"),
        zones_at_listener: module("zone_tests_listener_position"),
        spatial_each_sample: module("doppler_and_zones_each_sample"),
    }
}

/// #204: an export's mix plants: the mix's, and the export that renders its synths on 64-sample blocks.
pub fn export_planted(scenario: &Scenario) -> MixPlanted {
    MixPlanted {
        synth_block_64: scenario.module_planted.as_deref() == Some("export_synth_block_64"),
        ..planted_of(scenario, false)
    }
}

/// A time field: flicks, or a time literal.
fn time(d: &Value, v: Option<&Value>) -> Result<i64, String> {
    doc::time(d, v).ok_or_else(|| format!("not a time: {}", v.cloned().unwrap_or_default()))
}

/// Keys of a channel: `[(t, value)]` and whether each is linear to the next.
fn keys(v: &Value) -> Option<Vec<(i64, &Value, bool)>> {
    let mut out: Vec<(i64, &Value, bool)> = v
        .get("keys")?
        .as_array()?
        .iter()
        .map(|k| {
            let linear = k.get("interp").and_then(Value::as_str) != Some("hold");
            Some((k.get("t")?.as_i64()?, k.get("value")?, linear))
        })
        .collect::<Option<_>>()?;
    out.sort_by_key(|k| k.0);
    Some(out)
}

fn db(v: &Value) -> Option<f64> {
    match v {
        Value::String(s) if s == "-inf" => Some(f64::NEG_INFINITY),
        v => v.as_f64(),
    }
}

/// A channel's value at t: keys linear or held, held before the first and after the last.
fn at_keys(k: &[(i64, f64, bool)], t: i64) -> f64 {
    let i = k.partition_point(|x| x.0 <= t);
    match (i.checked_sub(1).map(|j| k[j]), k.get(i)) {
        (None, Some(b)) => b.1,
        (Some(a), Some(b)) if a.2 => {
            a.1 + (b.1 - a.1) * (t - a.0) as f64 / (b.0 - a.0).max(1) as f64
        }
        (Some(a), _) => a.1,
        (None, None) => 0.0,
    }
}

/// The decode worker's job that decodes an asset's sound, every channel, into `out`.
pub(crate) fn decode_job(path: &std::path::Path, out: &std::path::Path) -> Value {
    json!({"op": "decode", "path": path, "out": out, "video_frames": 0})
}

/// A decode reply's sound, read from `out`, which is removed: its rate, channel count, interleaved
/// f32 frames and loop points; the worker's refusal of the file or its sound, naming the asset.
pub(crate) fn decoded_from(
    reply: &Value,
    out: &std::path::Path,
    sha: &str,
) -> Result<Decoded, Value> {
    let stream = reply["decoded"]["streams"]
        .as_array()
        .and_then(|s| s.iter().find(|s| s["type"] == "audio"))
        .cloned();
    let result = (|| {
        // #503: the worker's refusal of the file or of its sound, naming it (its codec).
        if let Some(r) = reply
            .get("refused")
            .or_else(|| stream.as_ref()?.get("refused"))
        {
            let mut r = r.clone();
            r["asset"] = json!(sha);
            return Err(r);
        }
        let s = stream.ok_or_else(|| json!({"code": "not_audio", "asset": sha}))?;
        let bytes = std::fs::read(out.join(s["file"].as_str().unwrap_or_default()))
            .map_err(|_| refused("unreadable"))?;
        let samples = bytes
            .as_chunks::<4>()
            .0
            .iter()
            .map(|b| f32::from_le_bytes(*b))
            .collect();
        let looped = s["loop"]
            .as_array()
            .and_then(|l| Some((l.first()?.as_i64()?, l.get(1)?.as_i64()?)));
        Ok((
            s["sample_rate"].as_i64().unwrap_or(48_000).max(1),
            s["channels"].as_u64().unwrap_or(1).max(1) as usize,
            samples,
            looped,
        ))
    })();
    let _ = std::fs::remove_dir_all(out);
    result
}

pub(crate) fn bad(what: String) -> Value {
    json!({"code": "bad_media", "what": what})
}

impl Hub<'_> {
    /// An asset from the evidence store, decoded in the decode worker, for the mix: interleaved
    /// f32 frames of its first two channels' worth.
    pub(crate) fn source(&mut self, sha: &str) -> Result<Arc<Source>, Value> {
        if let Some(s) = self.gate.sources.get(sha) {
            return Ok(s.clone());
        }
        let (rate, channels, samples, looped) = self.decoded(sha)?;
        // #154: a score stem's loop points, in samples in the file, as source flicks.
        let at = |s: i64| (s as i128 * FLICKS as i128 / rate as i128) as i64;
        let s = Arc::new(Source {
            rate,
            channels: channels.clamp(1, 2),
            samples: samples.into(),
            loop_region: looped.map(|(a, b)| (at(a), at(b))),
        });
        self.gate.sources.insert(sha.to_string(), s.clone());
        Ok(s)
    }

    /// An asset from the evidence store, decoded in the decode worker: its rate, its channel
    /// count and its interleaved f32 frames, every channel kept.
    pub(crate) fn pcm(&mut self, sha: &str) -> Result<(i64, usize, Vec<f32>), Value> {
        self.decoded(sha).map(|(r, c, s, _)| (r, c, s))
    }

    /// [`Hub::pcm`] with the asset's loop points in samples, which a score stem carries (#154).
    fn decoded(&mut self, sha: &str) -> Result<Decoded, Value> {
        if sha.len() < 3 || evidence::read(&self.scenario.evidence, sha).is_none() {
            return Err(json!({"code": "unknown_asset", "asset": sha}));
        }
        let path = evidence::file_of(&self.scenario.evidence, sha);
        let out = std::env::temp_dir().join(format!(
            "deep-mix-{}-{}",
            std::process::id(),
            &sha[..sha.len().min(16)]
        ));
        let (reply, _) = self.media_job(DECODE_WORKER, decode_job(&path, &out));
        decoded_from(&reply, &out, sha)
    }

    /// A media document's mix: its strips, buses, processors and emitters.
    pub(crate) fn mix_of(&mut self, d: &Value) -> Result<Mix, Value> {
        let folded = doc::with_strip_items(d);
        let d = folded.as_ref();
        // #204: a synth's params read logic's baked outputs, so the live path bakes logic as
        // media_mix and export do.
        if synth::holds_synth(d) && d.get("arrays").is_none() {
            let mut form = d.clone();
            self.inline_occurrences(&mut form, &[])
                .map_err(|i| json!({"code": i.code, "issues": [i.to_json()]}))?;
            return self.mix_with(&form).map(|(m, ..)| m);
        }
        self.mix_with(d).map(|(m, ..)| m)
    }

    /// A media document's mix, and what #500 adds to the reply: its spawns' `voices` and its
    /// sound `cues`.
    fn mix_with(
        &mut self,
        d: &Value,
    ) -> Result<(Mix, Map<String, Value>, spawn::twins::Planning), Value> {
        let folded = doc::with_strip_items(d);
        let d = folded.as_ref();
        // #155: generator sources play the assets their jobs made, or the mix is BLOCKED.
        let resolved;
        let d = if Hub::has_generator(d) {
            resolved = self.resolve_generators(d)?;
            &resolved
        } else {
            d
        };
        let rate = d
            .pointer("/transport/sample_rate")
            .and_then(Value::as_i64)
            .unwrap_or(48_000);
        if rate <= 0 || FLICKS % rate != 0 {
            return Err(json!({"code": "bad_rate", "sample_rate": rate}));
        }
        let span = match d.pointer("/transport/span") {
            // An open span has no end: the mix plays on as with no span (Transport).
            None => None,
            Some(Value::String(s)) if s == "open" => None,
            v => Some(time(d, v).map_err(bad)?),
        };
        let empty = Map::new();
        let obj = |k: &str| d.get(k).and_then(Value::as_object).unwrap_or(&empty);
        // #502: a script's lines with recordings play on the bus `narration`.
        let script = self.script_of(d);
        if let Some(problem) = script.as_ref().and_then(|s| s.problem.clone()) {
            return Err(problem);
        }
        // Buses, the master last unless the document names it.
        let mut ids: Vec<String> = obj("buses").keys().cloned().collect();
        if script
            .as_ref()
            .is_some_and(|s| s.lines.iter().any(|l| l.take.is_some()))
            && !ids.iter().any(|i| i == "narration")
        {
            ids.push("narration".into());
        }
        if !ids.iter().any(|i| i == "master") {
            ids.push("master".into());
        }
        let index = |id: &str| ids.iter().position(|b| b == id);
        let procs = obj("processors");
        let mut buses = Vec::new();
        for id in &ids {
            let b = obj("buses").get(id).cloned().unwrap_or(json!({}));
            let out = match b.get("out").and_then(Value::as_str) {
                _ if id == "master" => None,
                None | Some("master") => index("master"),
                Some(o) => Some(
                    index(o)
                        .ok_or_else(|| bad(format!("bus {id} feeds {o}, which isn't a bus")))?,
                ),
            };
            let mut processors = Vec::new();
            for p in elements_in(b.get("processors")) {
                let pid = p
                    .as_str()
                    .ok_or_else(|| bad(format!("bus {id}: a processor ID")))?;
                let pv = procs
                    .get(pid)
                    .ok_or_else(|| bad(format!("bus {id}: no processor {pid}")))?;
                processors.push(processor(pid, pv, &index).map_err(bad)?);
            }
            // #1818: sends, each tapped pre or post (post by default).
            let mut sends = Vec::new();
            for (j, sv) in elements_in(b.get("sends")).enumerate() {
                let to = sv
                    .get("to")
                    .and_then(Value::as_str)
                    .ok_or_else(|| bad(format!("bus {id}: send {j}'s to")))?;
                let pre = match sv.get("tap").and_then(Value::as_str) {
                    None | Some("post") => false,
                    Some("pre") => true,
                    Some(t) => {
                        return Err(bad(format!(
                            "bus {id}: send {j}'s tap {t} isn't pre or post"
                        )))
                    }
                };
                sends.push(BusSend {
                    id: format!("{id}/sends/{j}"),
                    to: index(to)
                        .ok_or_else(|| bad(format!("bus {id} sends to {to}, which isn't a bus")))?,
                    gain_db: sv.get("gain").and_then(Value::as_f64).unwrap_or(0.0),
                    pre,
                });
            }
            buses.push(Bus {
                id: id.clone(),
                gain_db: b.get("gain").and_then(Value::as_f64).unwrap_or(0.0),
                pan: b.get("pan").and_then(Value::as_f64).unwrap_or(0.0),
                mute: b.get("mute").and_then(Value::as_bool).unwrap_or(false),
                processors,
                out,
                sends,
                duck: None,
            });
        }
        // #507: the timeline's holds and jumps, which the strips and the ducking follow.
        let path = crate::present::path_of(d);
        // #502: each ducking entry's law on its target bus, keyed by the narration's speech
        // spans or by spans the document carries.
        let mut ducked: BTreeMap<usize, &String> = BTreeMap::new();
        for (did, e) in obj("ducking") {
            let target = e.get("target").and_then(Value::as_str).unwrap_or_default();
            let Some(b) = index(target) else {
                return Err(
                    json!({"code": "ducking.no_bus", "ducking": did, "target": target,
                    "what": format!("ducking `{did}` targets `{target}`, which isn't a bus")}),
                );
            };
            if let Some(first) = ducked.insert(b, did) {
                return Err(
                    json!({"code": "ducking.target_twice", "ducking": [first, did], "target": target,
                    "what": format!("ducking `{first}` and `{did}` both target the bus `{target}`")}),
                );
            }
            let spans: Vec<(i64, i64)> = match e.get("key") {
                Some(Value::String(k)) if k == "narration" => {
                    script.as_ref().map(|s| s.spans()).unwrap_or_default()
                }
                key => key
                    .and_then(|k| k.get("spans"))
                    .and_then(Value::as_array)
                    .and_then(|a| {
                        a.iter()
                            .map(|s| {
                                Some((time(d, s.get("start")).ok()?, time(d, s.get("end")).ok()?))
                            })
                            .collect()
                    })
                    .ok_or_else(|| {
                        bad(format!(
                            "ducking {did}: key is `narration` or {{spans: [{{start, end}}]}}"
                        ))
                    })?,
            };
            let seconds = |k: &str, default: f64| {
                (e.get(k).and_then(Value::as_f64).unwrap_or(default) * FLICKS as f64).round() as i64
            };
            buses[b].duck = Some(deep_canvas_media::duck::Duck::new(
                &crate::present::clock_spans(&path, &spans),
                e.get("depth").and_then(Value::as_f64).unwrap_or(-12.0),
                seconds("attack", 0.2),
                seconds("hold", 0.3),
                seconds("release", 0.8),
                seconds("merge_gap", 0.8),
            ));
        }
        // Emitters, by the strip they play.
        let mut emits: BTreeMap<String, Emit> = BTreeMap::new();
        let camera_only = self.scenario.module_planted.as_deref() == Some(LISTENER_STAYS_CAMERA);
        let zoned = zones(d, &index).map_err(bad)?;
        let mut spatial = BTreeMap::new();
        for (eid, e) in obj("emitters") {
            let strip = e
                .pointer("/src/strip")
                .and_then(Value::as_str)
                .ok_or_else(|| bad(format!("emitter {eid}: src.strip")))?;
            let doppler = doppler(&format!("emitter {eid}"), e.get("doppler")).map_err(bad)?;
            if doppler.is_some() || !zoned.is_empty() {
                let zones = zoned.clone();
                spatial.insert(strip.to_string(), Spatial { doppler, zones });
            }
            emits.insert(
                strip.to_string(),
                emitter(d, eid, e, &index, camera_only).map_err(bad)?,
            );
        }
        let (mut strips, mut runs) = (Vec::new(), Vec::new());
        let plants = synth::Plants::of(self.scenario.module_planted.as_deref());
        for (sid, s) in obj("strips") {
            // #204: a synth plays in place of an asset.
            let sy = s.pointer("/src/synth");
            let source = match (sy, doc::strip_asset(s)) {
                (Some(_), _) => Arc::new(Source {
                    rate,
                    channels: 1,
                    samples: Vec::new().into(),
                    loop_region: None,
                }),
                (None, Some(sha)) => self.source(sha)?,
                (None, None) => return Err(bad(format!("strip {sid}: src.asset"))),
            };
            let start = time(d, s.get("start")).map_err(bad)?;
            let r#in = time(d, s.get("in")).map_err(bad)?;
            let out = match s.get("out") {
                None => source.duration(),
                v => time(d, v).map_err(bad)?,
            };
            // #155: a ramp runs from rate 1 at the strip's start.
            let ramp = doc::ramp(d, s.get("rate"))
                .transpose()
                .map_err(|w| bad(format!("strip {sid}: {w}")))?;
            let rate_v = match ramp {
                Some(_) => (1, 1),
                None => {
                    doc::rate(s.get("rate")).ok_or_else(|| bad(format!("strip {sid}: rate")))?
                }
            };
            let looped = s.get("loop").and_then(Value::as_bool).unwrap_or(false);
            // With no transport span a looping strip plays on for as long as the play lasts.
            let end = span.unwrap_or(if looped {
                OPEN
            } else {
                start + (out - r#in).max(0)
            });
            let span_v = match (s.get("span"), sy) {
                (None, Some(_)) => span
                    .map(|e| e - start)
                    .ok_or_else(|| bad(format!("strip {sid}: a synth strip has a span")))?,
                (None, None) => match ramp {
                    Some(r) if !looped => r.span(rate_v, out - r#in),
                    _ => Strip::auto_span(start, r#in, out, rate_v, looped, end),
                },
                (v, _) => time(d, v).map_err(bad)?,
            };
            let gain = match s.get("gain") {
                None => Gain::Db(0.0),
                Some(g @ Value::Object(_)) => Gain::Keys(
                    keys(g)
                        .ok_or_else(|| bad(format!("strip {sid}: gain keys")))?
                        .into_iter()
                        .map(|(t, v, l)| Some((t, db(v)?, l)))
                        .collect::<Option<_>>()
                        .ok_or_else(|| bad(format!("strip {sid}: a gain key's dB")))?,
                ),
                Some(v) => Gain::Db(db(v).ok_or_else(|| bad(format!("strip {sid}: gain")))?),
            };
            let disabled = match s.get("enabled") {
                None | Some(Value::Bool(true)) => Vec::new(),
                Some(Value::Bool(false)) => vec![(i64::MIN, i64::MAX)],
                Some(k) => {
                    let k = keys(k).ok_or_else(|| bad(format!("strip {sid}: enabled keys")))?;
                    let mut spans = Vec::new();
                    let mut off: Option<i64> = None;
                    for (i, (t, v, _)) in k.iter().enumerate() {
                        let on = v
                            .as_bool()
                            .ok_or_else(|| bad(format!("strip {sid}: enabled")))?;
                        let at = if i == 0 { i64::MIN } else { *t };
                        match (on, off) {
                            (false, None) => off = Some(at),
                            (true, Some(a)) => {
                                spans.push((a, at));
                                off = None;
                            }
                            _ => {}
                        }
                    }
                    if let Some(a) = off {
                        spans.push((a, i64::MAX));
                    }
                    spans
                }
            };
            let fade = |k: &str| -> Option<deep_canvas_media::mix::Fade> {
                let f = s.get(k)?;
                Some(deep_canvas_media::mix::Fade {
                    length: f.get("length")?.as_i64()?,
                    curve: match f.get("curve").and_then(Value::as_str) {
                        Some("linear") => Curve::Linear,
                        Some("exp") => Curve::Exp,
                        _ => Curve::EqualPower,
                    },
                })
            };
            let bus = match s.get("bus").and_then(Value::as_str) {
                None => index("master").unwrap_or(0),
                Some(b) => index(b).ok_or_else(|| bad(format!("strip {sid}: no bus {b}")))?,
            };
            let mut strip = Strip {
                id: sid.clone(),
                source,
                start,
                r#in,
                out,
                rate: rate_v,
                ramp,
                gain,
                pan: s.get("pan").and_then(Value::as_f64).unwrap_or(0.0),
                fade_in: fade("fade_in"),
                fade_out: fade("fade_out"),
                looped,
                span: span_v,
                bus,
                disabled,
                emitter: emits.remove(sid),
                synth: None,
            };
            if let Some(sy) = sy {
                let spec = synth::spec_of(d, sid, sy, strip.span, 0, None, plants)?;
                strip.span += spec.tail;
                strip.synth = Some(Arc::new(spec));
            }
            if let Some(at) = spawn::aligned_start(d, sid, s, &strip).map_err(bad)? {
                strip.start = at;
            }
            // #525: a strip with `start_on` plays once for each entry of the track it matches.
            match s.get("start_on") {
                Some(on) => runs.extend(crate::stepped::runs(d, &strip, on)),
                None => strips.push(strip),
            }
        }
        if let Some(s) = &script {
            strips.extend(
                self.narration_strips(s, index("narration").or(index("master")).unwrap_or(0))?,
            );
        }
        strips.extend(runs);
        let mut extra = Map::new();
        let mut heard = Vec::new();
        let mut planning = spawn::twins::Planning::default();
        if d.get("cues").is_some() {
            extra.insert("cues".into(), Value::Object(spawn::cues(d, &mut strips)));
        }
        if d.get("spawns").is_some() {
            let (mut voices, report, mut planned) =
                self.spawned(d, index("master").unwrap_or(0))?;
            spatial.extend(std::mem::take(&mut planned.spatial));
            planning = planned;
            // #204: a voice's `inherits` names a voice by its place among the spawns'.
            let offset = strips.len();
            for v in &mut voices {
                if let Some(sp) = v.synth.as_mut().filter(|sp| sp.inherits.is_some()) {
                    let sp = Arc::make_mut(sp);
                    sp.inherits = sp.inherits.map(|i| i + offset);
                }
            }
            heard.extend(voices.iter().map(|v| v.id.clone()));
            strips.extend(voices);
            extra.insert("voices".into(), Value::Array(report));
        }
        let strips =
            crate::present::clocked(strips, &path, &crate::present::playing(d), FLICKS / rate);
        if let Some(s) = strips.iter().find(|s| {
            s.synth.is_some()
                && spatial
                    .get(&s.id)
                    .is_some_and(|p: &Spatial| p.doppler.is_some())
        }) {
            return Err(bad(format!(
                "strip {}: doppler on a synth voice isn't built",
                s.id
            )));
        }
        let mut mix =
            Mix::new(rate, strips, buses).map_err(|b| json!({"code": "bus_cycle", "bus": b}))?;
        mix.spatial = spatial;
        planning.voiced = heard;
        Ok((mix, extra, planning))
    }

    pub fn mix_call(&mut self, call: &MixCall) -> Value {
        match call {
            MixCall::Mix {
                doc,
                segments,
                track,
                session,
            } => {
                // #507: a session replays its played form, track and present mode inline.
                let mut doc = match session {
                    Some(id) => match self.played_form(id) {
                        Some(form) => form,
                        None => return refused("no_revision"),
                    },
                    None => doc.clone(),
                };
                // #525: its recipes' strips, and the track its worlds' inputs and runs read.
                if let Err(e) = crate::stepped::expand(&mut doc, &self.scenario.packs) {
                    return e;
                }
                if !track.is_empty() {
                    doc["track"] = json!(track);
                }
                if let Err(i) = self.inline_occurrences(&mut doc, track) {
                    return json!({"code": i.code, "issues": [i.to_json()]});
                }
                let (mix, mut extra, mut planning) = match self.mix_with(&doc) {
                    Ok((m, extra, planning)) => (Arc::new(m), extra, planning),
                    Err(e) => return e,
                };
                let rate = mix.rate;
                let scenario = self.scenario;
                let frame = (scenario.module_planted.as_deref()
                    == Some("doppler_from_frame_delta"))
                .then(|| {
                    doc.get("transport")
                        .and_then(deep_canvas::document::frame_rate_of)
                })
                .flatten()
                .map(|(n, q)| FLICKS * i64::from(q) / i64::from(n.max(1)));
                let planted = move || MixPlanted {
                    doppler_frame: frame,
                    ..planted_of(scenario, false)
                };
                let mut player = Player::new(mix, planted());
                // #204: a synth's report times its voices' render on the host's clock.
                let epoch = std::time::Instant::now();
                player.clock = Some(Arc::new(move || epoch.elapsed().as_nanos() as u64));
                let twin = |name: &str| self.scenario.module_planted.as_deref() == Some(name);
                let (live_clock, only_new_voice, each_block) = (
                    twin(spawn::twins::OFFSETS_FROM_LIVE_CLOCK),
                    twin(spawn::twins::SEEK_RESTORES_ONLY_NEW_VOICE),
                    twin(spawn::twins::REQUANTIZES_EACH_BLOCK),
                );
                let mut at = 0i64;
                let mut out = Vec::new();
                for (from, to, write) in segments {
                    let (first, last) = (sample_at(*from, rate), sample_at(*to, rate));
                    let sought_at = std::time::Instant::now();
                    let seek = if first != at {
                        if live_clock || only_new_voice {
                            let mut moved = doc.clone();
                            if live_clock {
                                spawn::twins::rows_on_a_clock_started_at(*from, &mut moved);
                            }
                            let mut again = match self.mix_with(&moved) {
                                Ok((m, ..)) => m,
                                Err(e) => return e,
                            };
                            if live_clock || planning.silence_ending_at(*from, &mut again.strips) {
                                player = Player::new(Arc::new(again), planted());
                            }
                        }
                        let s = player.seek(first);
                        let m: Map<String, Value> = s
                            .into_iter()
                            .map(|(id, s)| (id, json!({"restored": s.restored, "rendered_from": s.rendered_from})))
                            .collect();
                        Value::Object(m)
                    } else {
                        Value::Null
                    };
                    let seek_ms =
                        (!seek.is_null()).then(|| sought_at.elapsed().as_secs_f64() * 1000.0);
                    player.take_taps();
                    // #501: the planted mixer whose Linux build is one 16-bit step off.
                    let step = if cfg!(target_os = "linux")
                        && self.scenario.planted == Some(Planted::MixerLinuxOneStep)
                    {
                        1.0 / 32_768.0
                    } else {
                        0.0
                    };
                    let (sha, pcm) = read(&mut player, (last - first).max(0), *write, step);
                    if each_block {
                        let block = deep_canvas_media::mix::BLOCK;
                        planning.requantize_for(((last - first).max(0) + block - 1) / block);
                    }
                    let mut seg = json!({"from": from, "to": to, "first": first, "frames": (last - first).max(0),
                        "channels": 2, "sha256": sha, "seek": seek, "seek_ms": seek_ms,
                        "taps": player.take_taps().into_iter().map(|(k, v)| (k, json!(v))).collect::<Map<String, Value>>()});
                    if let Some(pcm) = pcm {
                        match evidence::put(&self.scenario.evidence, &float_wav(&pcm, 2, rate)) {
                            Ok(w) => seg["wav"] = json!(w),
                            Err(_) => return refused("store_failed"),
                        }
                    }
                    out.push(seg);
                    at = last;
                }
                let ring = |r: &deep_canvas_media::mix::Report| {
                    json!({"budget": r.budget, "bytes": r.bytes, "peak_bytes": r.peak, "spacing": r.spacing,
                    "checkpoints": r.checkpoints.iter().map(|(t, b)| json!({"t": t, "bytes": b})).collect::<Vec<_>>()})
                };
                let processors: Map<String, Value> = player
                    .reports()
                    .into_iter()
                    .map(|r| {
                        (r.id.clone(), json!({"kind": r.kind, "tail": r.tail, "latency": r.latency, "ring": ring(&r)}))
                    })
                    .collect();
                let synths: Map<String, Value> = player
                    .synth_reports()
                    .into_iter()
                    .map(|s| {
                        (
                            s.id.clone(),
                            json!({"preset": s.preset, "voices": s.voices, "tail": s.tail,
                        "render_ms": s.spent as f64 / 1e6, "ring": ring(&s.ring)}),
                        )
                    })
                    .collect();
                if doc.get("spawns").is_some() {
                    extra.insert("spawns".into(), planning.report());
                }
                let spans: Vec<(i64, i64)> =
                    segments.iter().map(|(from, to, _)| (*from, *to)).collect();
                spatial_readings(&player, &planning.voiced, &spans, &mut extra);
                let mut reply = json!({"sample_rate": rate, "channels": 2, "segments": out, "processors": processors, "synths": synths});
                reply
                    .as_object_mut()
                    .into_iter()
                    .for_each(|r| r.extend(extra.clone()));
                json!({"mix": reply})
            }
            MixCall::Bake(b) => self.bake_call(b),
            MixCall::Gen { doc, sound } => self.gen_call(doc, sound),
            MixCall::Score(c) => self.score_plan(c),
            MixCall::Foley(c) => self.foley_plan(c),
            MixCall::Heard(c) => crate::narration::heard_back::heard_call(c),
            MixCall::Handed { panel, from, to } => {
                if let Some(reply) = self.audio_handed(panel, *from, *to) {
                    return reply;
                }
                let now = self.now;
                let Some(live) = self.gate.live_of(panel, now) else {
                    return refused("not_playing");
                };
                let rate = live.rate;
                let (first, last) = (sample_at(*from, rate), sample_at(*to, rate));
                if first < 0 || last > live.handed_frames() {
                    return json!({"code": "not_handed", "handed_to": live.handed_frames()});
                }
                let pcm = live.handed[2 * first as usize..2 * last as usize].to_vec();
                let sha = evidence::sha256_hex(&pcm_bytes(&pcm));
                let Ok(w) = evidence::put(&self.scenario.evidence, &float_wav(&pcm, 2, rate))
                else {
                    return refused("store_failed");
                };
                json!({"handed": {"sample_rate": rate, "channels": 2, "first": first, "frames": last - first,
                    "sha256": sha, "wav": w}})
            }
            MixCall::Soak {
                media,
                seconds,
                presses,
            } => {
                // #525: a document with worlds plays them live, stepped ahead of the mixer's blocks.
                let live = match crate::stepped::opened(media, &self.scenario.packs) {
                    Ok(d) => d,
                    Err(e) => return e,
                };
                let mix = match self.mix_of(&live) {
                    Ok(m) => Arc::new(m),
                    Err(e) => return e,
                };
                let master = mix.buses.iter().position(|b| b.id == "master").unwrap_or(0);
                let worlds = match self.live_worlds(&live, master) {
                    Ok(w) => w,
                    Err(e) => return e,
                };
                let player = Player::new(mix, planted_of(self.scenario, true));
                let planted =
                    |p: crate::stepped::Planted| self.scenario.planted == Some(Planted::Ahead(p));
                let late = planted(crate::stepped::Planted::LateStepMovesVoice);
                let at_frame = planted(crate::stepped::Planted::EntryStampedAtFrame);
                match worlds {
                    Some(w) => crate::device::soak_live(
                        player,
                        w,
                        *seconds,
                        presses.clone(),
                        (late, at_frame),
                    ),
                    None => crate::device::soak(player, *seconds),
                }
            }
        }
    }
}

pub(crate) fn pcm_of(player: &mut Player, frames: usize) -> Vec<f32> {
    let mut pcm = vec![0f32; 2 * frames];
    for chunk in pcm.chunks_mut(2 * 4096) {
        player.read(chunk);
    }
    pcm
}

/// Reads `frames` from `player`, each sample `step` higher: the SHA-256 of the interleaved f32le
/// samples, and the samples themselves when `keep`.
fn read(player: &mut Player, frames: i64, keep: bool, step: f32) -> (String, Option<Vec<f32>>) {
    let mut h = Sha256::new();
    let mut kept = keep.then(Vec::new);
    let mut buf = vec![0f32; 2 * 4096];
    let mut left = frames as usize;
    while left > 0 {
        let n = left.min(4096);
        player.read(&mut buf[..2 * n]);
        for x in &mut buf[..2 * n] {
            *x += step;
        }
        for x in &buf[..2 * n] {
            h.update(x.to_le_bytes());
        }
        if let Some(k) = &mut kept {
            k.extend_from_slice(&buf[..2 * n]);
        }
        left -= n;
    }
    (hex(h.finalize()), kept)
}

fn processor(id: &str, p: &Value, bus: &dyn Fn(&str) -> Option<usize>) -> Result<Proc, String> {
    let n = |k: &str| p.get(k).and_then(Value::as_f64);
    let kind = match p.get("kind").and_then(Value::as_str) {
        Some("eq") => ProcKind::Eq(
            p.get("bands")
                .and_then(Value::as_array)
                .ok_or(format!("processor {id}: bands"))?
                .iter()
                .map(|b| {
                    Some(eq::Band {
                        kind: eq::Type::read(b.get("type")?.as_str()?)?,
                        freq: b.get("freq").and_then(Value::as_f64).unwrap_or(350.0),
                        q: b.get("q").and_then(Value::as_f64).unwrap_or(1.0),
                        gain: b.get("gain").and_then(Value::as_f64).unwrap_or(0.0),
                    })
                })
                .collect::<Option<_>>()
                .ok_or(format!("processor {id}: a band"))?,
        ),
        Some("reverb") => {
            let ir = p.get("ir").ok_or(format!("processor {id}: ir"))?;
            let n = |k: &str, d: f64| ir.get(k).and_then(Value::as_f64).unwrap_or(d);
            ProcKind::Reverb(reverb::Spec {
                decay: n("decay", 2.0),
                size: n("size", 0.5),
                damping: n("damping", 0.5),
                mix: p.get("mix").and_then(Value::as_f64).unwrap_or(0.3),
            })
        }
        // #1818: the compressor, limiter, delay and pitch, at the Processor row's defaults.
        Some("compressor") => {
            let d = CompressorSpec::default();
            let makeup = match p.get("makeup") {
                None => d.makeup,
                Some(Value::String(a)) if a == "auto" => Makeup::Auto,
                Some(v) => Makeup::Db(
                    v.as_f64()
                        .ok_or(format!("processor {id}: makeup is dB or auto"))?,
                ),
            };
            let key = match p.get("key").and_then(Value::as_str) {
                None => None,
                Some(k) => Some(bus(k).ok_or(format!("processor {id}: key {k} isn't a bus"))?),
            };
            ProcKind::Compressor(
                CompressorSpec {
                    threshold: n("threshold").unwrap_or(d.threshold),
                    knee: n("knee").unwrap_or(d.knee).max(0.0),
                    ratio: n("ratio").unwrap_or(d.ratio).max(1.0),
                    attack: n("attack").unwrap_or(d.attack).max(0.0),
                    release: n("release").unwrap_or(d.release).max(0.0),
                    makeup,
                },
                key,
            )
        }
        Some("limiter") => {
            let d = LimiterSpec::default();
            let oversample = match p.get("oversample").and_then(Value::as_u64) {
                None => d.oversample,
                Some(o @ (4 | 8)) => o as u32,
                Some(o) => return Err(format!("processor {id}: oversample {o} isn't 4 or 8")),
            };
            ProcKind::Limiter(LimiterSpec {
                ceiling: n("ceiling").unwrap_or(d.ceiling),
                lookahead: n("lookahead").unwrap_or(d.lookahead).max(0.0),
                release: n("release").unwrap_or(d.release).max(0.0),
                oversample,
            })
        }
        Some("delay") => {
            let time = n("time").ok_or(format!("processor {id}: time"))?;
            let feedback = n("feedback").unwrap_or(0.0);
            if !(0.0..=2.0).contains(&time) || !(0.0..1.0).contains(&feedback) {
                return Err(format!(
                    "processor {id}: time is 0 to 2 s and feedback in [0, 1)"
                ));
            }
            ProcKind::Delay(DelaySpec {
                time,
                feedback,
                mix: n("mix").unwrap_or(1.0).clamp(0.0, 1.0),
            })
        }
        Some("pitch") => ProcKind::Pitch(PitchSpec {
            semitones: n("semitones").unwrap_or(0.0),
            window: n("window").unwrap_or(0.1),
        }),
        // #155: shaper, crush and modulate, at their row's defaults.
        Some("shaper") => {
            let curve = match p.get("curve").and_then(Value::as_str).unwrap_or("tanh") {
                "tanh" => SynthCurve::Tanh,
                "soft_clip" => SynthCurve::SoftClip,
                "fold" => SynthCurve::Fold,
                c => {
                    return Err(format!(
                        "processor {id}: curve {c} isn't tanh, soft_clip or fold"
                    ))
                }
            };
            let oversample = match p.get("oversample").and_then(Value::as_u64) {
                None => 4,
                Some(o @ (2 | 4)) => o as u32,
                Some(o) => return Err(format!("processor {id}: oversample {o} isn't 2 or 4")),
            };
            ProcKind::Shaper(ShaperSpec {
                curve,
                drive: n("drive").unwrap_or(6.0),
                mix: n("mix").unwrap_or(1.0).clamp(0.0, 1.0),
                oversample,
            })
        }
        Some("crush") => {
            let bits = match p.get("bits") {
                None => 8,
                Some(b) => b.as_u64().filter(|b| (1..=16).contains(b)).ok_or(format!(
                    "processor {id}: bits is a whole number from 1 to 16"
                ))? as u8,
            };
            let hold_hz = n("hold_hz").unwrap_or(0.0);
            if hold_hz < 0.0 {
                return Err(format!("processor {id}: hold_hz is 0 (off) or more"));
            }
            ProcKind::Crush(CrushSpec {
                bits,
                hold_hz,
                mix: n("mix").unwrap_or(1.0).clamp(0.0, 1.0),
            })
        }
        Some("modulate") => {
            let (wow_hz, flutter_hz, depth) = (
                n("wow_hz").unwrap_or(0.5),
                n("flutter_hz").unwrap_or(8.0),
                n("depth").unwrap_or(10.0),
            );
            if wow_hz < 0.0 || flutter_hz < 0.0 || depth < 0.0 {
                return Err(format!(
                    "processor {id}: wow_hz, flutter_hz and depth are 0 or more"
                ));
            }
            ProcKind::Modulate(ModulateSpec {
                wow_hz,
                flutter_hz,
                depth,
                seed: match p.get("seed") {
                    None => id.to_string(),
                    Some(Value::String(s)) => s.clone(),
                    Some(v) => v.to_string(),
                },
            })
        }
        k => return Err(format!("processor {id}: kind {k:?} isn't built")),
    };
    Ok(Proc {
        id: id.to_string(),
        kind,
        every: p
            .get("checkpoint_every")
            .and_then(Value::as_f64)
            .map_or(1, |s| (s.round() as i64).max(1)),
        budget: p
            .get("byte_budget")
            .and_then(Value::as_u64)
            .map(|b| b as usize),
    })
}

pub(crate) type Path = [Vec<(i64, f64, bool)>; 3];

pub(crate) fn path_of(position: Option<&Value>) -> Option<Path> {
    let position = position?;
    let axis = |k: usize| -> Option<Vec<(i64, f64, bool)>> {
        match leading_three(position) {
            Some(fixed) => Some(vec![(0, fixed[k], false)]),
            None => keys(position)?
                .into_iter()
                .map(|(t, v, linear)| Some((t, leading_three(v)?[k], linear)))
                .collect::<Option<Vec<_>>>()
                .filter(|keys| !keys.is_empty()),
        }
    };
    Some([axis(0)?, axis(1)?, axis(2)?])
}

pub(crate) fn along(path: &Path, t: i64) -> [f64; 3] {
    [0, 1, 2].map(|k| at_keys(&path[k], t))
}

fn spatial_readings(
    player: &Player,
    voiced: &[String],
    spans: &[(i64, i64)],
    extra: &mut Map<String, Value>,
) {
    let mix = &player.mix;
    let blocks = |i: usize| -> Value {
        player
            .readings(i, spans)
            .into_iter()
            .map(|r| {
                let sends: Map<String, Value> = r
                    .sends
                    .iter()
                    .filter(|(_, g)| *g > 0.0)
                    .map(|(b, g)| {
                        (
                            mix.buses[*b].id.clone(),
                            json!(20.0 * deep_canvas::ops::log10(*g)),
                        )
                    })
                    .collect();
                json!({"t": r.t, "pitch": r.pitch, "gain": r.gain, "pan": r.pan, "sends": sends})
            })
            .collect()
    };
    let at = |id: &str| mix.strips.iter().position(|s| s.id == id);
    let mut emitters = Map::new();
    for (i, s) in mix.strips.iter().enumerate() {
        if let Some(e) = s.emitter.as_ref().filter(|_| !voiced.contains(&s.id)) {
            emitters
                .entry(e.id.clone())
                .or_insert_with(|| json!({"blocks": blocks(i)}));
        }
    }
    if !emitters.is_empty() {
        extra.insert("emitters".into(), Value::Object(emitters));
    }
    if let Some(Value::Array(voices)) = extra.get_mut("voices") {
        for (v, id) in voices.iter_mut().zip(voiced) {
            if let Some(i) = at(id).filter(|i| mix.strips[*i].emitter.is_some()) {
                v["blocks"] = blocks(i);
            }
        }
    }
}

pub(crate) const LISTENER_STAYS_CAMERA: &str = "listener_stays_camera";

pub(crate) type Ear = Arc<dyn Fn(i64) -> ([f64; 3], [f64; 3]) + Send + Sync>;

fn yaw_of(it: &Value) -> Option<Vec<(i64, f64, bool)>> {
    match it.get("yaw") {
        None => Some(vec![(0, 0.0, false)]),
        Some(Value::Number(n)) => Some(vec![(0, n.as_f64()?, false)]),
        Some(k) => keys(k)?
            .into_iter()
            .map(|(t, v, l)| Some((t, v.as_f64()?, l)))
            .collect(),
    }
}

fn right_of(fwd: [f64; 3]) -> [f64; 3] {
    let r = [-fwd[2], 0.0, fwd[0]];
    let rl = deep_canvas::ops::sqrt(r[0] * r[0] + r[2] * r[2]);
    if rl > 0.0 {
        [r[0] / rl, 0.0, r[2] / rl]
    } else {
        [1.0, 0.0, 0.0]
    }
}

pub(crate) fn listener(d: &Value, _: bool) -> Result<Ear, String> {
    let camera_only = true;
    let cam = d
        .pointer("/scene/camera/position")
        .and_then(leading_three)
        .unwrap_or([0.0; 3]);
    let fwd = d
        .pointer("/scene/camera/forward")
        .and_then(leading_three)
        .unwrap_or([0.0, 0.0, -1.0]);
    let right = right_of(fwd);
    let on = match d.pointer("/scene/listener") {
        Some(l) if !camera_only && l.as_str() != Some("camera") => l,
        _ => return Ok(Arc::new(move |_| (cam, right))),
    };
    let item = on
        .get("item")
        .and_then(Value::as_str)
        .ok_or("listener: camera or {item, offset}")?;
    let it = d
        .pointer(&format!("/scene/items/{item}"))
        .ok_or(format!("listener: no scene item {item}"))?;
    let path = path_of(it.get("position")).ok_or(format!("listener: item {item} position"))?;
    let yaw = yaw_of(it).ok_or(format!("listener: item {item} yaw"))?;
    let offset = on
        .get("offset")
        .map_or(Some(0.0), Value::as_f64)
        .ok_or("listener: offset")?;
    Ok(Arc::new(move |t| {
        let p = along(&path, t);
        let a = deep_canvas::ops::rad(at_keys(&yaw, t));
        let fwd = [deep_canvas::ops::sin(a), 0.0, deep_canvas::ops::cos(a)];
        ([p[0], p[1] + offset, p[2]], right_of(fwd))
    }))
}

pub(crate) fn doppler(what: &str, v: Option<&Value>) -> Result<Option<Doppler>, String> {
    match v {
        None => Ok(None),
        Some(Value::String(s)) if s == "none" => Ok(None),
        Some(o @ Value::Object(_)) => {
            let f = |k: &str, dflt: f64| {
                o.get(k)
                    .map_or(Some(dflt), Value::as_f64)
                    .ok_or(format!("{what}: doppler.{k}"))
            };
            let c = f("c", 343.0)?;
            if c.partial_cmp(&0.0) != Some(std::cmp::Ordering::Greater) {
                return Err(format!("{what}: doppler.c is a speed above 0"));
            }
            Ok(Some(Doppler {
                c,
                scale: f("scale", 1.0)?,
            }))
        }
        Some(_) => Err(format!("{what}: doppler is {{c, scale}} or none")),
    }
}

pub(crate) fn zones(d: &Value, bus: &dyn Fn(&str) -> Option<usize>) -> Result<Arc<[Zone]>, String> {
    let Some(list) = d.pointer("/scene/zones") else {
        return Ok(Arc::new([]));
    };
    let list = list.as_array().ok_or("scene.zones: a list")?;
    if list.len() > 16 {
        return Err(format!("scene.zones: {} zones, at most 16", list.len()));
    }
    list.iter()
        .enumerate()
        .map(|(i, z)| {
            let corner = |k: &str| {
                z.pointer(&format!("/box/{k}"))
                    .and_then(leading_three)
                    .ok_or(format!("zone {i}: box.{k}"))
            };
            let name = z
                .pointer("/send/bus")
                .and_then(Value::as_str)
                .ok_or(format!("zone {i}: send.bus"))?;
            Ok(Zone {
                min: corner("min")?,
                max: corner("max")?,
                bus: bus(name).ok_or(format!("zone {i}: no bus {name}"))?,
                gain: amp(z
                    .pointer("/send/dB")
                    .and_then(Value::as_f64)
                    .ok_or(format!("zone {i}: send.dB"))?),
                fade: z
                    .get("fade")
                    .map_or(Some(1.0), Value::as_f64)
                    .ok_or(format!("zone {i}: fade"))?,
            })
        })
        .collect::<Result<Vec<_>, String>>()
        .map(Arc::from)
}

/// An emitter: its item's place in the document's scene at t, heard by the listener.
fn emitter(
    d: &Value,
    id: &str,
    e: &Value,
    bus: &dyn Fn(&str) -> Option<usize>,
    camera_only: bool,
) -> Result<Emit, String> {
    let air = spawn::quantize::air(&format!("emitter {id}"), e.get("air"), bus)?;
    let item = e
        .get("item")
        .and_then(Value::as_str)
        .ok_or(format!("emitter {id}: item"))?;
    let it = d
        .pointer(&format!("/scene/items/{item}"))
        .ok_or(format!("emitter {id}: no scene item {item}"))?;
    let path = path_of(it.get("position")).ok_or(format!("emitter {id}: position"))?;
    let yaw = yaw_of(it).ok_or(format!("emitter {id}: yaw keys"))?;
    let ear = listener(d, camera_only)?;
    let dist = e.get("distance");
    let f = |o: Option<&Value>, k: &str, dflt: f64| {
        o.and_then(|o| o.get(k))
            .and_then(Value::as_f64)
            .unwrap_or(dflt)
    };
    let model = match dist.and_then(|o| o.get("model")).and_then(Value::as_str) {
        None | Some("inverse") => Model::Inverse,
        Some("linear") => Model::Linear,
        Some("exponential") => Model::Exponential,
        Some(m) => return Err(format!("emitter {id}: model {m}")),
    };
    let cone = e.get("cone");
    Ok(Emit {
        id: id.to_string(),
        distance: Distance {
            model,
            reference: f(dist, "ref", 1.0),
            max: f(dist, "max", 10_000.0),
            rolloff: f(dist, "rolloff", 1.0),
        },
        cone: Cone {
            inner: f(cone, "inner", 360.0),
            outer: f(cone, "outer", 360.0),
            outer_gain: f(cone, "outer_gain", 0.0),
        },
        place: Arc::new(move |t| {
            let a = deep_canvas::ops::rad(at_keys(&yaw, t));
            let (listener, right) = ear(t);
            Place {
                source: along(&path, t),
                forward: [deep_canvas::ops::sin(a), 0.0, deep_canvas::ops::cos(a)],
                listener,
                right,
            }
        }),
        air,
    })
}
