use std::sync::Arc;

use deep_canvas_media::doc::strip_asset;
use deep_canvas_media::mix::{Samples, Source};
use deep_canvas_media::{plan, FLICKS};
use deep_codecs::DECODE_WORKER;
use serde_json::{json, Map, Value};

use super::web::Files;
use super::{Guard, Job};
use crate::hub::{Hub, Planted};

const MIB: u64 = 1 << 20;
pub(super) const AUDIO_MAX_MIB: u64 = 256;

pub(super) const WORKLET: &str = include_str!("../../../deep-player/web/worklet.js");
pub(super) const MODULE: &[u8] = include_bytes!("../../../deep-player/web/sound.wasm");

pub(super) struct Sound {
    pub sha: String,
    pub bytes: Vec<u8>,
    pub about: Value,
}

impl Sound {
    fn count(&self, key: &str) -> u64 {
        self.about[key].as_u64().unwrap_or(0)
    }

    pub fn decoded(&self) -> u64 {
        self.count("decoded_bytes")
    }

    fn silent(&self) -> Source {
        let rate = self.count("sample_rate").max(1) as i64;
        let channels = self.count("channels").clamp(1, 2) as usize;
        let flicks = |frame: &Value| {
            (frame.as_i64().unwrap_or(0) as i128 * FLICKS as i128 / rate as i128) as i64
        };
        Source {
            rate,
            channels,
            samples: Samples::Silent(self.count("frames") as usize * channels),
            loop_region: self.about["loop"]
                .as_array()
                .map(|l| (flicks(&l[0]), flicks(&l[1]))),
        }
    }
}

pub(super) struct Carried {
    pub sounds: Vec<Sound>,
    pub plan: Vec<u8>,
    pub rate: i64,
    pub decoded: Vec<Vec<u8>>,
    pub dropped: Vec<String>,
}

pub(super) struct Heard {
    pub worklet: String,
    pub manifest: Value,
    pub dropped: Vec<String>,
    rows: Vec<(String, u64)>,
}

impl Carried {
    pub fn put(self, files: &mut Files, guard: Option<Guard>) -> Heard {
        let mut rows = Vec::new();
        for sound in self.sounds {
            rows.push((sound.sha.clone(), sound.decoded()));
            if !self.dropped.contains(&sound.sha) {
                let marks = Map::from_iter([("sound".to_string(), sound.about)]);
                files.put(sound.bytes, None, marks);
            }
        }
        for wav in self.decoded {
            files.put(wav, Some("wav"), Map::new());
        }
        let (_, plan) = files.put(self.plan, Some("json"), Map::new());
        let (_, module) = files.put(MODULE.to_vec(), Some("wasm"), Map::new());
        let (worklet, _) = files.put(planted_worklet(guard).into_bytes(), Some("js"), Map::new());
        let named: Vec<&String> = rows.iter().map(|(sha, _)| sha).collect();
        Heard {
            manifest: json!({"rate": self.rate, "worklet": worklet, "module": module, "plan": plan, "files": named}),
            worklet,
            dropped: self.dropped,
            rows,
        }
    }
}

impl Heard {
    pub fn receipt(&self, stored: &[Value]) -> Value {
        let rows: Vec<Value> = (self.rows.iter())
            .map(|(sha, decoded)| {
                let carrier = stored.iter().find(|f| {
                    f["inflated"]["sha256"].as_str().or(f["sha256"].as_str()) == Some(sha.as_str())
                });
                json!({"file": sha, "bytes": carrier.map_or(0, |f| f["bytes"].as_u64().unwrap_or(0)),
                    "decoded_bytes": decoded})
            })
            .collect();
        let sum = |key: &str| {
            rows.iter()
                .map(|r| r[key].as_u64().unwrap_or(0))
                .sum::<u64>()
        };
        json!({"bytes": sum("bytes"), "decoded_bytes": sum("decoded_bytes"), "files": rows})
    }
}

fn replaced(text: &str, changes: &[(&str, &str)]) -> String {
    changes.iter().fold(text.to_string(), |text, (from, to)| {
        text.replacen(from, to, 1)
    })
}

const HELD: &str = "        held = await this.#heldSound(files.get(file));\n";
const BROWSER_HELD: &str = "        const heard = await sound.ctx.decodeAudioData(files.get(file).slice().buffer);
        const channels = heard.numberOfChannels;
        held = new Uint8Array(32 + 4 * channels * heard.length);
        const head = new DataView(held.buffer);
        [heard.sampleRate, channels, 32, 1].forEach((word, at) => head.setUint32(4 * at, word, true));
        head.setFloat64(16, -1, true);
        for (let c = 0; c < channels; c++) heard.getChannelData(c).forEach((sample, i) => head.setFloat32(32 + 4 * (i * channels + c), sample, true));
";
const COARSE_HELD: &str = "        held = await this.#heldSound(files.get(file));
        const coarse = new DataView(held.buffer);
        if (coarse.getUint32(12, true) & 1) for (let at = 32; at < held.length; at += 4) coarse.setFloat32(at, Math.round(coarse.getFloat32(at, true) * 32768) / 32768, true);
";
const FRAME_MIX: [(&str, &str); 5] = [
    (
        "    for (const file of bundle.sound.files) {\n",
        "    const mixer = sound.decoder;
    const given = (bytes) => { const at = mixer.deep_sound_alloc(bytes.length); new Uint8Array(mixer.memory.buffer, at, bytes.length).set(bytes); return [at, bytes.length]; };
    for (const file of bundle.sound.files) {
",
    ),
    (
        "      sound.node.port.postMessage({ source: file, held: held.buffer }, [held.buffer]);\n",
        "      mixer.deep_sound_source(...given(new TextEncoder().encode(file)), ...given(held));\n",
    ),
    (
        "    sound.node.port.postMessage({ plan });
    const refused = await sound.plan;
",
        "    const refused = (mixer.deep_sound_plan(...given(plan)) & 0x80000000n) ? 'the plan' : null;\n",
    ),
    (
        "      this.#heard = { t: this.#t, at: at / sound.rate };\n",
        "      this.#heard = { t: this.#t, at: at / sound.rate };
      this.mixed = Math.round(this.#t * sound.rate);
",
    ),
    (
        "    this.#t = Math.min(t, this.#duration);\n",
        "    this.#t = Math.min(t, this.#duration);
    if (heard) {
      const mixer = this.#sound.decoder;
      const output = heard.t + this.#sound.ctx.currentTime - heard.at - (performance.now() - now) / 1000;
      const to = Math.round((output + 1 / 60 + 0.004) * this.#sound.rate);
      if (to > this.mixed) {
        mixer.deep_sound_seek(this.mixed);
        const rendered = mixer.deep_sound_render(to - this.mixed);
        const fed = new Float32Array(mixer.memory.buffer, rendered, 2 * (to - this.mixed)).slice();
        this.#sound.node.port.postMessage({ feed: fed }, [fed.buffer]);
        this.mixed = to;
      }
    }
",
    ),
];
const FED_WORKLET: [(&str, &str); 2] = [
    (
        "    else if (m.pause) this.#playing = false;\n",
        "    else if (m.pause) [this.#playing, this.fed] = [false, null];
    else if (m.feed) {
      const fed = new Float32Array((this.fed?.length ?? 0) + m.feed.length);
      fed.set(this.fed ?? []);
      fed.set(m.feed, this.fed?.length ?? 0);
      this.fed = fed;
    }
",
    ),
    (
        "    if (!this.#planned) {
      this.#underruns += 1;
      return true;
    }
    const sound = this.#sound;
    sound.deep_sound_seek(this.#pos + currentFrame + skip - this.#at);
    const rendered = sound.deep_sound_render(frames);
    const mixed = new Float32Array(sound.memory.buffer, rendered, 2 * frames);
",
        "    if (!this.fed || this.fed.length < 2 * frames) {
      this.#underruns += 1;
      return true;
    }
    const mixed = this.fed;
    this.fed = this.fed.subarray(2 * frames);
",
    ),
];

pub(super) fn planted_element(element: String, guard: Option<Guard>) -> String {
    match guard {
        Some(Guard::WebDecodesWithBrowser) => replaced(&element, &[(HELD, BROWSER_HELD)]),
        Some(Guard::WebOpusOtherArithmetic) => replaced(&element, &[(HELD, COARSE_HELD)]),
        Some(Guard::WebDecodesOnFirstPlay) => replaced(
            &element,
            &[
                (
                    "    await this.#decodeSounds(files);\n",
                    "    this.late = () => this.#decodeSounds(files);\n",
                ),
                (
                    "    this.#hear();\n    this.#run();\n",
                    "    this.#hear();\n    this.late?.();\n    this.late = null;\n    this.#run();\n",
                ),
            ],
        ),
        Some(Guard::WebMixesInFrameLoop) => replaced(&element, &FRAME_MIX),
        _ => element,
    }
}

fn planted_worklet(guard: Option<Guard>) -> String {
    match guard {
        Some(Guard::WebMixesInFrameLoop) => replaced(WORKLET, &FED_WORKLET),
        _ => WORKLET.to_string(),
    }
}

fn mib(bytes: u64) -> String {
    match bytes % MIB {
        0 => format!("{} MiB", bytes / MIB),
        _ => format!("{:.1} MiB", bytes as f64 / MIB as f64),
    }
}

pub(super) fn audio_max(job: &Job) -> Result<u64, Value> {
    match job.web.get("audio_max") {
        None => Ok(AUDIO_MAX_MIB),
        Some(n) => (n.as_u64())
            .filter(|n| (1..=AUDIO_MAX_MIB).contains(n))
            .ok_or_else(|| json!({"outcome": "refused", "code": "web.audio_max", "path": "web/audio_max",
                "why": format!("web.audio_max is a whole number of MiB from 1 to {AUDIO_MAX_MIB}; it is {n}")})),
    }
}

#[derive(Clone, Copy)]
enum By<'d> {
    Strip(&'d str),
    Spawn(&'d str),
}

impl By<'_> {
    fn id(&self) -> &str {
        match self {
            By::Strip(id) | By::Spawn(id) => id,
        }
    }

    fn path(&self) -> String {
        match self {
            By::Strip(id) => format!("strips/{id}/src"),
            By::Spawn(id) => format!("spawns/{id}/play"),
        }
    }
}

impl std::fmt::Display for By<'_> {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            By::Strip(id) => write!(f, "the strip {id}"),
            By::Spawn(id) => write!(f, "the spawn {id}"),
        }
    }
}

fn played<'d>(
    strips: &'d Map<String, Value>,
    spawns: &'d Map<String, Value>,
) -> Vec<(By<'d>, Option<&'d str>)> {
    let mut played: Vec<_> = (strips.iter())
        .map(|(id, strip)| (By::Strip(id), strip_asset(strip)))
        .collect();
    for (id, spawn) in spawns {
        let templates: Vec<&Value> = match &spawn["play"] {
            Value::Array(takes) => takes.iter().map(|take| &take["template"]).collect(),
            template => vec![template],
        };
        let templates = templates.into_iter();
        played.extend(templates.map(|t| (By::Spawn(id), strip_asset(t))));
    }
    played.dedup_by(|a, b| a.0.id() == b.0.id() && a.1 == b.1);
    played
}

impl Hub<'_> {
    fn sound_of(&mut self, by: By<'_>, sha: &str) -> Result<Result<Sound, Value>, Value> {
        let root = self.scenario.evidence.clone();
        let bytes = crate::evidence::read(&root, sha).ok_or_else(|| {
            let path = by.path();
            json!({"outcome": "refused", "code": "asset_missing", "path": path, "sha256": sha,
                "why": format!("the document names {sha} at {path}, which the store doesn't hold")})
        })?;
        let item = by.id();
        let refuse =
            |code: &str, why: String| json!({"item": item, "code": code, "file": sha, "why": why});
        if self.planted(Planted::Export(Guard::WebSkipsWorkerDecode)) {
            return Ok(Ok(Sound {
                sha: sha.to_string(),
                about: json!({"decoded_bytes": 0}),
                bytes,
            }));
        }
        let path = root.join(&sha[..2]).join(&sha[2..]);
        let (reply, _) = self.media_job(
            DECODE_WORKER,
            json!({"op": "decode", "path": path, "held": true}),
        );
        if let Some(about) = reply.get("sound") {
            return Ok(Ok(Sound {
                sha: sha.to_string(),
                about: about.clone(),
                bytes,
            }));
        }
        let r = &reply["refused"];
        let codec = r["codec"].as_str().unwrap_or("none");
        Ok(Err(match r["code"].as_str() {
            Some("sound_format") if codec == "none" => refuse(
                "web.strip",
                format!("{by} plays media the bundle can't carry decoded"),
            ),
            Some("sound_format") if self.planted(Planted::Export(Guard::WebPassesMp3)) => {
                return Ok(Ok(Sound {
                    sha: sha.to_string(),
                    about: json!({"codec": codec, "decoded_bytes": 0}),
                    bytes,
                }))
            }
            Some("sound_format") => {
                let mut refusal = refuse(
                    "web.audio_format",
                    format!("{by} plays the file {sha} in {codec}; the web player decodes only FLAC and Opus beside WAV and AIFF PCM, so transcode it to FLAC"),
                );
                refusal["codec"] = json!(codec);
                refusal["fix"] = json!("transcode to FLAC");
                refusal
            }
            Some(code) => refuse(
                "web.audio_undecoded",
                format!(
                    "{by} plays the file {sha}, which the decode worker doesn't decode whole: {}",
                    r["why"].as_str().unwrap_or(code)
                ),
            ),
            None => {
                return Err(
                    json!({"outcome": "failed", "code": "web.sound_unread", "file": sha,
                "why": reply["error"].as_str().unwrap_or("the decode worker gave no answer")}),
                )
            }
        }))
    }

    pub(super) fn web_sound(
        &mut self,
        job: &Job,
        doc: &Value,
        refused: &mut Vec<Value>,
    ) -> Result<Option<Carried>, Value> {
        let folded = deep_canvas_media::doc::with_strip_items(doc);
        let none = Map::new();
        let held = |key: &str| folded.get(key).and_then(Value::as_object).unwrap_or(&none);
        let (strips, spawns) = (held("strips"), held("spawns"));
        let placed = folded.get("scene").is_some_and(Value::is_object) && !spawns.is_empty();
        if strips.is_empty() && !placed {
            return Ok(None);
        }
        let cap = audio_max(job)? * MIB;
        let mut sounds: Vec<Sound> = Vec::new();
        for (by, asset) in played(strips, spawns) {
            let Some(sha) = asset.filter(|s| s.len() == 64) else {
                refused.push(json!({"item": by.id(), "code": "web.strip",
                    "why": format!("{by} plays media the bundle can't carry decoded")}));
                continue;
            };
            if sounds.iter().any(|s| s.sha == sha) {
                continue;
            }
            match self.sound_of(by, sha)? {
                Ok(sound) => sounds.push(sound),
                Err(refusal) => refused.push(refusal),
            }
        }
        let compressed = self.planted(Planted::Export(Guard::WebCountsCompressedBytes));
        let weigh = |s: &Sound| {
            if compressed {
                s.bytes.len() as u64
            } else {
                s.decoded()
            }
        };
        let total: u64 = sounds.iter().map(weigh).sum();
        if total > cap {
            let mut largest: Vec<&Sound> = sounds.iter().collect();
            largest.sort_by(|a, b| weigh(b).cmp(&weigh(a)).then(a.sha.cmp(&b.sha)));
            largest.truncate(3);
            let names: Vec<String> = (largest.iter())
                .map(|s| format!("{} ({})", s.sha, mib(weigh(s))))
                .collect();
            refused.push(json!({"item": "audio_max", "code": "web.audio_max", "decoded_bytes": total, "audio_max": cap,
                "largest": largest.iter().map(|s| json!({"file": s.sha, "decoded_bytes": weigh(s)})).collect::<Vec<_>>(),
                "why": format!("the piece's decoded sound is {}, past audio_max {}; its largest files are {}",
                    mib(total), mib(cap), names.join(", "))}));
        }
        if !refused.is_empty() {
            return Ok(None);
        }
        let aligned = strips.values().any(|s| s.get("align").is_some());
        let mut before = Vec::new();
        for s in sounds.iter().filter(|_| !aligned) {
            before.push((
                s.sha.clone(),
                self.gate
                    .sources
                    .insert(s.sha.clone(), Arc::new(s.silent())),
            ));
        }
        let planned = self.web_mix(job, doc);
        for (sha, was) in before {
            match was {
                Some(source) => self.gate.sources.insert(sha, source),
                None => self.gate.sources.remove(&sha),
            };
        }
        match planned? {
            Ok((plan, rate)) => {
                let (mut decoded, mut dropped) = (Vec::new(), Vec::new());
                if self.planted(Planted::Export(Guard::WebShipsOpusDecoded)) {
                    for sound in sounds.iter().filter(|s| s.about["codec"] == "opus") {
                        let (rate, channels, samples) = self.pcm(&sound.sha)?;
                        decoded.push(crate::mixdown::float_wav(&samples, channels as u16, rate));
                        dropped.push(sound.sha.clone());
                    }
                }
                Ok(Some(Carried {
                    sounds,
                    plan,
                    rate,
                    decoded,
                    dropped,
                }))
            }
            Err(strip) => {
                refused.push(json!({"item": strip, "code": "web.strip",
                    "why": format!("the strip {strip} plays media the bundle can't carry decoded")}));
                Ok(None)
            }
        }
    }

    fn web_mix(&mut self, job: &Job, doc: &Value) -> Result<Result<(Vec<u8>, i64), String>, Value> {
        let mut form = doc.clone();
        crate::stepped::expand(&mut form, &self.scenario.packs)?;
        if !job.track.is_empty() {
            form["track"] = json!(job.track);
        }
        self.inline_occurrences(&mut form, &job.track)
            .map_err(|i| json!({"outcome": "refused", "code": i.code, "issues": [i.to_json()]}))?;
        let (mix, extra, planning) = self.mix_with(&form)?;
        let voices: Vec<Value> = (extra.get("voices").and_then(Value::as_array))
            .into_iter()
            .flatten()
            .zip(&planning.voiced)
            .map(|(v, strip)| {
                json!({"strip": strip, "spawn": v["spawn"], "occurrence": v["occurrence"]})
            })
            .collect();
        let sources = &self.gate.sources;
        let named = plan::write(&mix, &|source| {
            (sources.iter())
                .find(|(_, held)| Arc::ptr_eq(held, source))
                .map(|(sha, _)| sha.clone())
        });
        Ok(named.map(|mut plan| {
            plan["voices"] = json!(voices);
            (plan.to_string().into_bytes(), mix.rate)
        }))
    }
}
