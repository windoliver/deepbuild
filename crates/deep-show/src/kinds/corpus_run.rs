use deep_logic::world::Entry;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

use super::ladder_listing::{held, Held};
use super::{ladder, Planted};
use crate::hub::{Hub, Include, Show, Via};
use crate::picks::LogicCall;

fn non_zero(value: &Value) -> bool {
    match value {
        Value::Array(list) => list.iter().any(non_zero),
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().is_some_and(|n| n != 0.0),
        _ => false,
    }
}

fn blocked(ask: &str) -> Value {
    json!({"verdict": "BLOCKED", "ask": ask})
}

fn unplayed(name: &str, golden: &Value, why: &str) -> Value {
    json!({"played": 0, "exit": 1,
        "bot": {"verdict": "FAIL", "goal": null, "step": null, "track": []},
        "seek": {"verdict": "FAIL", "seeks": []},
        "golden": {"verdict": "FAIL", "step": golden["step"], "deep_hash": {}, "frame": null},
        "determinism": {"same_machine": {"verdict": "FAIL", "failures": []},
            "cross_machine": blocked(ladder::CROSS_MACHINE_ASK), "web": blocked(ladder::WEB_ASK)},
        "failures": [format!("steps: {name}: {why}")]})
}

fn played_nothing(golden: &Value) -> Value {
    let pass = json!({"verdict": "PASS"});
    json!({"played": 0, "exit": 0,
        "bot": {"verdict": "PASS", "goal": null, "step": null, "track": []},
        "seek": {"verdict": "PASS", "seeks": []},
        "golden": {"verdict": "PASS", "step": golden["step"], "deep_hash": golden["deep_hash"], "frame": golden["frame"]},
        "determinism": {"same_machine": {"verdict": "PASS", "failures": []}, "cross_machine": pass, "web": pass},
        "failures": []})
}

fn first_step(failures: &Value) -> Option<i64> {
    let steps = failures.as_array().into_iter().flatten();
    steps.filter_map(|f| f["step"].as_i64()).min()
}

struct Seeks {
    seeks: Vec<Value>,
    failures: Vec<String>,
}

fn first_holding(logic: &Value, array: &str, steps: usize) -> Option<usize> {
    let rows = logic["steps"].as_array()?;
    let within = rows.iter().take(steps);
    within
        .into_iter()
        .position(|row| non_zero(&row["arrays"][array]))
}

fn checkpoint_every(form: &Value) -> i64 {
    let items = form["items"].as_object().into_iter().flatten();
    let every = items.filter_map(|(_, item)| item["params"]["checkpoint"]["every"].as_i64());
    every.fold(60, i64::max)
}

fn seeks_of(name: &str, logic: &Value) -> Seeks {
    let played = |item: &str, step: i64| {
        let listed = logic["checkpoints"][item].as_array();
        listed.and_then(|c| {
            c.iter()
                .find(|c| c["step"] == step)
                .map(|c| c["deep_hash"].clone())
        })
    };
    let mut out = Seeks {
        seeks: Vec::new(),
        failures: Vec::new(),
    };
    for seek in logic["seeks"].as_array().into_iter().flatten() {
        let to = seek["to"].as_i64().map_or(-1, |to| to + 1);
        let at = seek["checkpoint"]["step"].as_i64();
        let deep = &seek["checkpoint"]["deep_hash"];
        out.seeks
            .push(json!({"to": to, "from": seek["from"], "at": at, "deep_hash": deep}));
        let items = deep.as_object().filter(|d| !d.is_empty());
        let Some((items, at)) = items.zip(at) else {
            out.failures.push(format!(
                "seek: {name}: a seek to step {to} reaches no checkpoint"
            ));
            continue;
        };
        for (item, hash) in items {
            if played(item, at).as_ref() != Some(hash) {
                out.failures.push(format!(
                    "seek: {name}: a seek to step {to} leaves {item} with another full-state hash at step {at} than play does"
                ));
            }
        }
    }
    if out.seeks.len() != ladder::SEEKS.len() {
        out.failures.push(format!(
            "seek: {name}: its seeks to steps 150, 300 and 600 did not all run"
        ));
    }
    out
}

/// The document less every item of the kind a 2D draw refused as `module_missing`, such as a
/// scene's `mark.box@1`, what hangs from them, and every driver, channel, placement, constraint
/// and item that names one of them (#1977): the object-ID frame holds what the 2D renderer
/// draws. None when the refusal names no item of the document.
fn without_kind(doc: &Value, why: &Value) -> Option<Value> {
    let path = why["path"].as_str()?.strip_prefix("items/")?;
    let id = path.split('/').next()?;
    let kind = doc["items"].get(id)?["kind"].clone();
    let mut out = crate::shared::drawable(&{
        let mut out = doc.clone();
        out["items"]
            .as_object_mut()?
            .retain(|_, item| item["kind"] != kind);
        out
    });
    let kept = out["items"].as_object()?.clone();
    let gone: Vec<&String> = doc["items"]
        .as_object()?
        .keys()
        .filter(|k| !kept.contains_key(*k))
        .collect();
    for section in ["items", "drivers", "channels", "placements", "constraints"] {
        if let Some(entries) = out.get_mut(section).and_then(Value::as_object_mut) {
            entries.retain(|_, entry| !gone.iter().any(|g| names(entry, g)));
        }
    }
    Some(out)
}

/// Whether `v` holds the item ID `id`, alone or as the head of a path under `items/`.
fn names(v: &Value, id: &str) -> bool {
    match v {
        Value::String(s) => {
            s == id || s.strip_prefix("items/").and_then(|r| r.split('/').next()) == Some(id)
        }
        Value::Array(a) => a.iter().any(|x| names(x, id)),
        Value::Object(o) => o.values().any(|x| names(x, id)),
        _ => false,
    }
}

impl Hub<'_> {
    fn object_id_frame(&mut self, doc: &str, track: &[Value], t: i64) -> Result<String, Value> {
        let mut form = self.forms.get(doc).cloned().ok_or(Value::Null)?;
        self.inline_occurrences(&mut form, track)
            .map_err(|issue| issue.to_json())?;
        let record = self.record();
        let prepare = |hub: &mut Self, form: &Value| {
            let map = form.as_object().ok_or(Value::Null)?;
            let prepared = hub
                .renderer
                .prepare(map, t, &hub.look, &record, &hub.scenario.evidence);
            prepared.map_err(|unfit| json!({"code": unfit.code, "path": unfit.path}))
        };
        let drawn = match prepare(self, &form) {
            Err(why) if why["code"] == "module_missing" => {
                let mut left = crate::shared::drawable(&form);
                loop {
                    match prepare(self, &left) {
                        Err(why) if why["code"] == "module_missing" => {
                            left = without_kind(&left, &why).ok_or(why)?;
                        }
                        drawn => break drawn?,
                    }
                }
            }
            drawn => drawn?,
        };
        let units = drawn.frame.size;
        let size = crate::snapshot::px(units);
        let [w, h] = [usize::from(size[0]), usize::from(size[1])];
        let scale = [w as f64 / units[0].max(1e-9), h as f64 / units[1].max(1e-9)];
        let boxes = drawn.boxes();
        let mut owners = vec![usize::MAX; w * h];
        for (k, (_, b)) in boxes.iter().enumerate() {
            let px = |v: f64, s: f64, n: usize| ((v * s).round().max(0.0) as usize).min(n);
            let (x0, x1) = (px(b[0], scale[0], w), px(b[0] + b[2], scale[0], w));
            let (y0, y1) = (px(b[1], scale[1], h), px(b[1] + b[3], scale[1], h));
            for y in y0..y1 {
                owners[y * w + x0..y * w + x1].fill(k);
            }
        }
        let mut hash = Sha256::new();
        hash.update((w as u32).to_le_bytes());
        hash.update((h as u32).to_le_bytes());
        for owner in owners {
            hash.update(
                boxes
                    .get(owner)
                    .map_or("", |(id, _)| id.as_str())
                    .as_bytes(),
            );
            hash.update([0]);
        }
        Ok(hash.finalize().iter().map(|b| format!("{b:02x}")).collect())
    }

    fn lane_replay(&self, form: &Value, track: &[Value], tree: Option<&str>) -> Value {
        let Some(tree) = tree else {
            return blocked(ladder::CROSS_MACHINE_ASK);
        };
        let Ok(Some(piece)) = self.logic_piece(form, track) else {
            return blocked(ladder::CROSS_MACHINE_ASK);
        };
        let entries: Vec<Entry> = track.iter().filter_map(Entry::parse).collect();
        let keys: Map<String, Value> = (0..piece.items.len())
            .map(|i| {
                (
                    piece.items[i].id.clone(),
                    json!(deep_logic::bake_key(&piece, i, &entries)),
                )
            })
            .collect();
        let Some(record) = deep_logic::lane::record(tree, &keys) else {
            return blocked(ladder::CROSS_MACHINE_ASK);
        };
        let read = deep_logic::lane::cross(Some(&record), tree);
        match read["verdict"].as_str() {
            Some("PASS") => json!({"verdict": "PASS"}),
            Some("FAIL") => json!({"verdict": "FAIL", "failures": read["failures"]}),
            _ => blocked(ladder::CROSS_MACHINE_ASK),
        }
    }

    fn example_run(&mut self, held: &Held<'_>, tree: Option<&str>, web: &Value) -> Value {
        let name = held.name;
        let Some(declared) = held.example.ladder.as_ref() else {
            return unplayed(
                name,
                &Value::Null,
                "it declares no span, golden, goal or bot",
            );
        };
        let golden = &declared.golden;
        let kept = held
            .programs
            .iter()
            .map(Vec::as_slice)
            .chain(held.packed.iter().copied());
        for bytes in kept {
            if crate::evidence::put(&self.scenario.evidence, bytes).is_err() {
                return unplayed(
                    name,
                    golden,
                    "its stored program could not be kept for its run",
                );
            }
        }
        let Some(doc) = self.scenario.docs.keys().next().cloned() else {
            return unplayed(name, golden, "the scenario holds no document to play it in");
        };
        let mut removes = Vec::new();
        let shown = loop {
            let shown = self.show_call(&Show {
                via: Via::Mcp(self.scenario.sessions.keys().next().cloned()),
                doc: doc.clone(),
                document: held.document.clone(),
                removes: removes.clone(),
                t: 0,
                size: None,
                include: vec![Include::Issues],
                check: false,
                dry_run: false,
                claim: None,
            });
            let left_out: Vec<String> = shown["issues"]
                .as_array()
                .into_iter()
                .flatten()
                .filter(|issue| issue["code"] == "unintended_removal")
                .flat_map(|issue| issue["ids"].as_array().into_iter().flatten())
                .filter_map(|id| id.as_str().map(str::to_string))
                .filter(|id| !removes.contains(id))
                .collect();
            if left_out.is_empty() {
                break shown;
            }
            removes.extend(left_out);
        };
        let form = self.forms.get(&doc).cloned();
        let Some(form) = form.filter(|_| shown["outcome"] == "presented") else {
            return unplayed(
                name,
                golden,
                &format!("its document is not presented: {}", shown["issues"]),
            );
        };
        let Some(piece) = deep_logic::play::piece_of(&form) else {
            return unplayed(name, golden, "its document holds no logic item");
        };
        let steps = held.example.steps as i64;
        let when = declared.goal["when"].as_str().unwrap_or_default();
        let call = json!({"seed": form["seed"].as_u64().unwrap_or(0), "span": {"steps": steps},
            "bot": declared.bot, "values": [when]});
        let evidence = self.scenario.evidence.clone();
        let stored = |sha: &str| crate::evidence::read(&evidence, sha);
        let play = deep_logic::play::play(
            &piece,
            &stored,
            &call,
            Default::default(),
            &mut |_: i64, _: &deep_logic::world::World| None,
        );
        let play = match play {
            Ok(play) => play,
            Err(refusal) => {
                return unplayed(
                    name,
                    golden,
                    &format!("its bot's play is refused: {refusal}"),
                );
            }
        };
        let track: Vec<Value> = play["entries"].as_array().cloned().unwrap_or_default();
        let played = play["steps"].as_u64().unwrap_or(0);
        let mut failures = Vec::new();
        if played < held.example.steps {
            failures.push(format!(
                "steps: {name}: its run played {played} of {} steps",
                held.example.steps
            ));
        }
        let logic = self.logic_call(&LogicCall {
            doc: doc.clone(),
            steps: steps.max(ladder::SEEKS[2]) + checkpoint_every(&form),
            check: Some("logic.determinism"),
            seeks: ladder::SEEKS.iter().map(|step| step - 1).collect(),
            regions: false,
            at_times: None,
            track: Some(track.clone()),
            saves_dir: None,
            open: None,
            web: None,
            prompts: Map::new(),
            timings: false,
            corpus: None,
            host: None,
        });
        let reached = first_holding(&logic, when, held.example.steps as usize);
        let bot_passes = reached.is_some() && play["trap"].is_null();
        if !bot_passes {
            let what = match play["trap"].is_null() {
                true => format!("its bot never leaves {when} non-zero in {played} steps"),
                false => format!("its logic trapped: {}", play["trap"]),
            };
            failures.push(format!("bot: {name}: {what}"));
        }
        let seeks = seeks_of(name, &logic);
        let step_at = golden["step"].as_i64().unwrap_or(-1);
        let listed = logic["checkpoints"].as_object();
        let deep: Map<String, Value> = listed
            .into_iter()
            .flatten()
            .filter_map(|(item, held)| {
                let at = held.as_array()?.iter().find(|c| c["step"] == step_at)?;
                Some((item.clone(), at["deep_hash"].clone()))
            })
            .collect();
        let step_length = logic["steps"][1]["t"].as_i64().unwrap_or(0);
        let frame = self.object_id_frame(&doc, &track, step_at * step_length);
        let deep_matches = !deep.is_empty() && golden["deep_hash"].as_object() == Some(&deep);
        let (frame, undrawn) = match frame {
            Ok(hash) => (Some(hash), Value::Null),
            Err(why) => (None, why),
        };
        let frame_matches = frame.is_some() && frame.as_deref() == golden["frame"].as_str();
        if !deep_matches {
            failures.push(format!(
                "golden: {name}: its deep hash at step {step_at} is {}, not its golden's {}",
                Value::Object(deep.clone()),
                golden["deep_hash"]
            ));
        }
        if !frame_matches {
            let drawn = match &frame {
                Some(hash) => format!("hashes to {hash}"),
                None => format!("was not drawn ({undrawn})"),
            };
            failures.push(format!("golden: {name}: its object-ID frame at step {step_at} {drawn}, not its golden's {}", golden["frame"]));
        }
        let same = &logic["check"];
        if same["verdict"] != "PASS" {
            let step = first_step(&same["failures"])
                .map_or_else(|| "no step".to_string(), |k| format!("step {k}"));
            failures.push(format!(
                "logic.determinism: {name}: two runs on one machine first differ at {step}"
            ));
        }
        let cross = self.lane_replay(&form, &track, tree);
        if cross["verdict"] != "PASS" {
            failures.push(format!(
                "cross_machine: {name}: {}",
                cross["ask"]
                    .as_str()
                    .unwrap_or("its replay on the other architecture differs")
            ));
        }
        let web_run = match (web.get("step_hashes"), self.logic_piece(&form, &track)) {
            (Some(_), Ok(Some(piece))) => {
                let mut rows = logic["steps"].as_array().cloned().unwrap_or_default();
                rows.truncate(held.example.steps as usize);
                let read = crate::picks::against_web(&rows, Some(web), &piece);
                json!({"verdict": read["verdict"], "failures": read["failures"]})
            }
            _ => blocked(ladder::WEB_ASK),
        };
        if web_run["verdict"] != "PASS" {
            let what = match first_step(&web_run["failures"]) {
                Some(k) => format!(
                    "its step hashes in the web player first differ from the app's at step {k}"
                ),
                None => web_run["ask"]
                    .as_str()
                    .unwrap_or("its web run was not read")
                    .to_string(),
            };
            failures.push(format!("web: {name}: {what}"));
        }
        failures.extend(seeks.failures.iter().cloned());
        let verdict = |passes: bool| if passes { "PASS" } else { "FAIL" };
        let failed = !bot_passes
            || !seeks.failures.is_empty()
            || !deep_matches
            || !frame_matches
            || same["verdict"] == "FAIL"
            || cross["verdict"] == "FAIL"
            || web_run["verdict"] == "FAIL";
        json!({"played": played, "exit": i32::from(failed),
            "bot": {"verdict": verdict(bot_passes), "goal": declared.goal["name"], "step": reached, "track": track},
            "seek": {"verdict": verdict(seeks.failures.is_empty()), "seeks": seeks.seeks},
            "golden": {"verdict": verdict(deep_matches && frame_matches), "step": step_at, "deep_hash": deep, "frame": frame},
            "determinism": {"same_machine": {"verdict": same["verdict"], "failures": same["failures"]},
                "cross_machine": cross, "web": web_run},
            "failures": failures})
    }

    pub(crate) fn corpus_run(&mut self, tree: Option<&str>, web: &Value) -> Value {
        let set = self.startup.sealed.set_digest.clone();
        let Some(corpus) = self.corpus() else {
            return json!({"module_set": set, "runs": []});
        };
        let (examples, _) = held(&corpus);
        let nothing = self.kinds_planted() == Some(Planted::CorpusPlaysNothing);
        let mut runs = Vec::new();
        for example in &examples {
            let golden = example
                .example
                .ladder
                .as_ref()
                .map_or(Value::Null, |l| l.golden.clone());
            let mut run = match nothing {
                true => played_nothing(&golden),
                false => self.example_run(example, tree, &web[example.name]),
            };
            run["example"] = json!(example.example.hash);
            run["name"] = json!(example.name);
            run["module_set"] = json!(set);
            runs.push(run);
        }
        json!({"module_set": set, "runs": runs})
    }
}
