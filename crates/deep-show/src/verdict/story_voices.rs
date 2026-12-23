use std::collections::BTreeMap;

use deep_canvas_media::heard::Expected;
use deep_logic::story::{Graph, Voiced};
use serde_json::{json, Value};

use crate::evidence;
use crate::hub::{Claim, Hub, Requirement};
use crate::narration::heard_back::{compared, transcript_of, Judged, Scope};

const KIND: &str = "story.voices";

struct Told<'a> {
    form: &'a Value,
    item: &'a str,
    story: &'a Value,
    step: f64,
    graph: usize,
}

impl Hub<'_> {
    pub(crate) fn story_voices_runs(&mut self, c: &Claim) -> BTreeMap<String, Value> {
        (c.requirements.iter())
            .filter(|r| r.check["kind"] == KIND)
            .map(|r| (r.id.clone(), self.story_voices_row(c, r)))
            .collect()
    }

    fn story_voices_row(&mut self, c: &Claim, r: &Requirement) -> Value {
        let started = std::time::Instant::now();
        let item = r.check["item"].as_str().unwrap_or_default();
        let mut judged = Judged::default();
        for doc in &c.deliverables {
            let Some(revision) = self.query_revision(doc, None) else {
                continue;
            };
            let first = [
                judged.issues.len(),
                judged.blocked.len(),
                judged.measure.len(),
            ];
            self.voices_of(&revision.drawn, item, &mut judged);
            for (rows, first) in [&mut judged.issues, &mut judged.blocked, &mut judged.measure]
                .into_iter()
                .zip(first)
            {
                rows[first..].iter_mut().for_each(|v| v["doc"] = json!(doc));
            }
        }
        if judged.blocked.is_empty() && judged.measure.is_empty() {
            judged.blocked.push(json!({"code": KIND, "item": item,
                "why": format!("no deliverable's `{item}` tells a story with a voiced node, so nothing was heard")}));
        }
        let result = match (judged.issues.is_empty(), judged.blocked.is_empty()) {
            (false, _) => "FAIL",
            (true, false) => "BLOCKED",
            (true, true) => "PASS",
        };
        let mut row = json!({"id": r.id, "kind": KIND, "machines": "any", "determinism": "exact",
            "result": result, "issues": judged.issues, "results": judged.measure,
            "timing": {"check_ms": started.elapsed().as_secs_f64() * 1000.0}});
        if !judged.blocked.is_empty() {
            row["blocked"] = Value::Array(judged.blocked);
        }
        row
    }

    fn voices_of(&mut self, form: &Value, item: &str, judged: &mut Judged) {
        let params = &form["items"][item]["params"];
        let step = 1.0 / params["step_rate"].as_f64().unwrap_or(60.0);
        let story = &params["story"];
        for (graph, named) in story["graphs"].as_array().into_iter().flatten().enumerate() {
            let read = (named["asset"].as_u64())
                .and_then(|i| params["assets"][i as usize].as_str())
                .and_then(|sha| evidence::read(&self.scenario.evidence, sha))
                .ok_or("the evidence store holds no such asset".to_string())
                .and_then(Graph::read);
            let read = match read {
                Ok(read) => read,
                Err(why) => {
                    judged
                        .blocked
                        .push(json!({"code": KIND, "graph": graph, "why": why}));
                    continue;
                }
            };
            let told = Told {
                form,
                item,
                story,
                step,
                graph,
            };
            for node in read.voiced() {
                match self.voice_of(&told, &node, &mut judged.issues) {
                    Ok(heard) => judged.measure.push(heard),
                    Err(mut why) => {
                        why["code"] = json!(KIND);
                        why["graph"] = json!(graph);
                        why["node"] = json!(node.node);
                        judged.blocked.push(why);
                    }
                }
            }
        }
    }

    fn voice_of(
        &mut self,
        told: &Told<'_>,
        node: &Voiced,
        issues: &mut Vec<Value>,
    ) -> Result<Value, Value> {
        let missing = |what: &str, why: Value| json!({"missing": what, "why": why});
        let mut fail = |fault: Value, what: String, fix: &str| {
            let mut actual = json!({"graph": told.graph, "node": node.node});
            for (k, v) in fault.as_object().into_iter().flatten() {
                actual[k] = v.clone();
            }
            issues.push(
                json!({"code": KIND, "check": KIND, "severity": "error", "ids": [told.item],
                "actual": actual, "what": format!("node {}'s take {what}", node.node), "fix": fix}),
            );
        };
        let named = told.story["takes"][node.take].as_str().unwrap_or_default();
        let asset = &told.form["assets"][named];
        let sha = asset["sha256"].as_str().ok_or_else(|| {
            let why = format!("take {} names no entry of the document's assets", node.take);
            missing("take", json!(why))
        })?;
        let (rate, channels, pcm) = self.pcm(sha).map_err(|why| missing("take", why))?;
        let lasts = (pcm.len() / channels.max(1)) as f64 / rate.max(1) as f64;
        if (lasts - node.length).abs() > told.step + 1e-9 {
            fail(
                json!({"length": node.length, "lasts": lasts}),
                format!("lasts {lasts} s, and its length is {} s", node.length),
                "give the node its take's length, or make the take again",
            );
        }
        let records: Vec<Value> = (asset["attached"].as_array().into_iter().flatten())
            .filter_map(|r| {
                let held = evidence::read(&self.scenario.evidence, r.as_str()?)?;
                serde_json::from_slice(&held).ok()
            })
            .collect();
        let speech = (records.iter())
            .find(|r| r["kind"] == "speech" && r["audio_sha256"] == sha)
            .ok_or_else(|| {
                missing(
                    "speech",
                    json!("no attached speech record is of this audio"),
                )
            })?;
        let voice = usize::try_from(node.voice).map_or(&Value::Null, |v| &told.story["voices"][v]);
        if ["engine", "voice"].iter().any(|k| voice[k] != speech[k]) {
            fail(
                json!({"voice": voice["voice"], "made": speech["voice"]}),
                format!(
                    "is {} by {}, and its speaker's voice is {} by {}",
                    speech["voice"], speech["engine"], voice["voice"], voice["engine"]
                ),
                "make the take again in the speaker's voice",
            );
        }
        let locale = told.form["locale"].as_str().unwrap_or("en");
        let table = told.story["copy"].as_str().unwrap_or_default();
        let line = &told.form["data"]["copy"][locale][table][node.line.to_string()];
        if speech["say"] != *line {
            fail(
                json!({"line": line, "say": speech["say"]}),
                format!("says {}, and its line is {line}", speech["say"]),
                "make the take again from the line",
            );
        }
        let own = Scope {
            name: "line",
            pcm,
            rate,
            channels: channels.max(1),
        };
        let pcm_sha = own.sha();
        let transcript = transcript_of(&records, &pcm_sha).ok_or_else(|| {
            let job = Value::Object(self.unheard(&own, &pcm_sha, locale));
            missing("transcript", job)
        })?;
        let expected =
            Expected::of(line.as_str().unwrap_or_default(), None, &[], locale).map_err(|_| {
                let why =
                    "its line has a character of several readings, and a story line gives none";
                missing("transcript", json!(why))
            })?;
        let heard = compared(&expected, transcript, &[], 0);
        if !heard.matched {
            fail(
                json!({"expected": expected.said(), "heard": transcript["text"]}),
                format!(
                    "is heard as {}, not `{}`",
                    transcript["text"],
                    expected.said()
                ),
                "make the take again, or fix the line",
            );
        }
        Ok(
            json!({"graph": told.graph, "node": node.node, "take": named, "voice": speech["voice"],
            "length": node.length, "lasts": lasts, "heard": transcript["text"], "match": heard.matched}),
        )
    }
}
