use std::collections::BTreeMap;

use deep_canvas::canon::sha256_hex;
use deep_canvas::document::{apply_ops, writer_layer, Writing};
use deep_canvas::kinds::{lookup, Lookup};
use deep_canvas_loop::review::{self as lr, OBSERVE};
use deep_canvas_loop::review_kit as kit;
use serde_json::{json, Map, Value};

use super::Shot;
use crate::hub::Hub;
use crate::pixels::Drawn;

pub(crate) const KEEPS_NOT_READ: &str = "keeps_not_read";
pub(crate) const READS_UNQUALIFIED: &str = "reads_unqualified";
pub(crate) const PASSES_WHEN_EVERY_CATEGORY_READ: &str = "passes_when_every_category_read";
pub(crate) const PLANTED: [&str; 3] = [
    KEEPS_NOT_READ,
    READS_UNQUALIFIED,
    PASSES_WHEN_EVERY_CATEGORY_READ,
];
pub(crate) const PROTOCOL: &str = "all_items";

#[derive(Debug)]
pub(crate) enum ReviewCall {
    Kit(Vec<Value>),
    Run,
}

pub(crate) fn parse_call(name: &str, c: &Map<String, Value>) -> Option<ReviewCall> {
    match name {
        "review_kit" => Some(ReviewCall::Kit(match c.get("add") {
            None => Vec::new(),
            Some(add) => add.as_array()?.clone(),
        })),
        "kit_run" => Some(ReviewCall::Run),
        _ => None,
    }
}

pub(crate) fn model(given: Option<&Value>) -> Option<Option<Value>> {
    crate::optional(given, |m| {
        m.get("name")?.as_str()?;
        m.get("replies")?.as_array()?;
        Some(m.clone())
    })
}

pub(crate) fn views(grounded: bool) -> Vec<&'static str> {
    if grounded {
        vec!["snapshot", "id_view"]
    } else {
        vec!["snapshot"]
    }
}

pub(crate) fn key_of(model: &Value, views: &[&str], kit: &str) -> Value {
    let prompt = model["prompt"].as_str().unwrap_or_default();
    let mut key = json!({"model": model["name"], "version": model["version"], "prompt": sha256_hex(prompt.as_bytes()),
        "views": views, "protocol": PROTOCOL, "kit": kit});
    key["sha256"] = json!(sha256_hex(key.to_string().as_bytes()));
    key
}

pub(crate) fn kit_hash(frames: &[Value], pairs: &[Value]) -> String {
    kit::hash(&json!({"seed": kit::SEED, "frames": frames, "pairs": pairs}))
}

pub(crate) struct Shown {
    pub id: String,
    pub document: Value,
    pub plant: Option<(String, String)>,
    pub shot: Shot,
}

pub(crate) struct Checked {
    pub sha256: String,
    pub frames: Vec<Shown>,
    pub pairs: Vec<Value>,
    pub refused: Vec<Value>,
}

fn solids(doc: &Value) -> Vec<String> {
    doc["items"]
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(_, it)| it["kind"].as_str().is_some_and(|k| k.starts_with("mark.")))
        .map(|(id, _)| id.clone())
        .collect()
}

fn as_kit_frame(doc: &Value, id: &str) -> Value {
    let mut doc = doc.clone();
    doc["id"] = json!(id);
    doc["layers"] = json!({"kit": {"writer": "kit", "title": "Kit", "order": "a0"}});
    for item in doc["items"].as_object_mut().into_iter().flatten() {
        item.1["layer"] = json!("kit");
    }
    doc
}

fn bounds(region: &[bool], w: usize) -> Option<[usize; 4]> {
    let mut b: Option<[usize; 4]> = None;
    for (i, _) in region.iter().enumerate().filter(|(_, on)| **on) {
        let (x, y) = (i % w, i / w);
        b = Some(match b {
            None => [x, y, x, y],
            Some([x0, y0, x1, y1]) => [x0.min(x), y0.min(y), x1.max(x), y1.max(y)],
        });
    }
    b.map(|[x0, y0, x1, y1]| [x0, y0, x1 - x0 + 1, y1 - y0 + 1])
}

fn differs_inside(a: &Shot, b: &Shot, [x, y, w, h]: [usize; 4]) -> bool {
    let width = a.flat.size[0] as usize;
    (y..y + h)
        .flat_map(|yy| (x..x + w).map(move |xx| (yy * width + xx) * 4))
        .any(|i| a.rgba.get(i..i + 3) != b.rgba.get(i..i + 3))
}

impl Hub<'_> {
    fn twin(&self, frame: &Value, patch: &Value) -> Result<Value, Value> {
        let mut doc = frame.clone();
        let layer = writer_layer(&doc, "kit").map_err(|i| i.to_json())?;
        let kinds = self.startup.sealed.kinds();
        let knows = |kind: &str| {
            deep_canvas_marks::scene::KINDS.contains(&kind)
                || !matches!(lookup(&kinds, kind), Lookup::UnknownKind)
        };
        let writing = Writing {
            layer: &layer,
            writer: "kit",
            you: false,
            base: None,
            knows: &knows,
            packs: None,
        };
        let id = doc["id"].as_str().unwrap_or_default().to_string();
        let mut envelope =
            json!({"patch": "01JKREV1EWK1T00000000000AD", "doc": id, "base": 0, "reason": "plant"});
        envelope["ops"] = patch["ops"].clone();
        for k in ["patch", "doc", "base", "reason"] {
            if let Some(v) = patch.get(k) {
                envelope[k] = v.clone();
            }
        }
        apply_ops(&mut doc, &envelope, "patch", &id, &writing).map_err(|i| i.to_json())?;
        Ok(doc)
    }

    fn kit_shot(&mut self, doc: &Value, keep: &[String]) -> Result<Shot, Value> {
        match self.frames_of(doc, &[0], 1) {
            Drawn::Frames(f, _) if !f.is_empty() => self.shot(doc, &f[0], keep, "", true),
            Drawn::Frames(..) => Err(json!({"code": "not_drawn"})),
            Drawn::Blocked(b) | Drawn::Elsewhere(b) | Drawn::Refused(b) => Err(b),
        }
    }

    fn fixture_named(&self, name: &str) -> Option<Value> {
        self.startup
            .sealed
            .modules
            .iter()
            .flat_map(|m| &m.shapes.fixtures)
            .find(|f| f.name == name)
            .map(|f| f.document.clone())
    }

    pub(crate) fn kit_checked(&mut self, add: &[Value]) -> Result<Checked, Value> {
        let built = kit::kit();
        let mut docs: Vec<Value> = built["frames"].as_array().cloned().unwrap_or_default();
        let mut candidates: Vec<Value> = built["pairs"].as_array().cloned().unwrap_or_default();
        let mut refused = Vec::new();
        for c in add {
            let Some(doc) = c["fixture"].as_str().and_then(|f| self.fixture_named(f)) else {
                refused.push(
                    json!({"pair": c["id"], "code": "kit.no_fixture", "fixture": c["fixture"]}),
                );
                continue;
            };
            let id = format!("01JKREV1EWK1T0000000000A{:02}", docs.len());
            let mut pair = c.clone();
            pair["frame"] = json!(docs.len());
            pair.as_object_mut().map(|p| p.remove("fixture"));
            docs.push(as_kit_frame(&doc, &id));
            candidates.push(pair);
        }
        let mut clean: Vec<Option<Shot>> = (0..docs.len()).map(|_| None).collect();
        let (mut frames, mut pairs, mut kept_docs) = (Vec::new(), Vec::new(), Vec::new());
        let mut shown_at: BTreeMap<usize, usize> = BTreeMap::new();
        for pair in candidates {
            let k = pair["frame"].as_u64().unwrap_or(u64::MAX) as usize;
            let item = pair["item"].as_str().unwrap_or_default().to_string();
            let named = pair["id"].clone();
            let Some(frame) = docs.get(k).cloned() else {
                refused.push(json!({"pair": named, "code": "kit.no_frame"}));
                continue;
            };
            let strays = kit::strays(&pair, &frame);
            if !strays.is_empty() {
                refused.push(
                    json!({"pair": named, "code": "kit.patch_outside_item", "items": strays}),
                );
                continue;
            }
            let doc = match self.twin(&frame, &pair["patch"]) {
                Ok(doc) => doc,
                Err(issue) => {
                    refused
                        .push(json!({"pair": named, "code": "kit.patch_refused", "issue": issue}));
                    continue;
                }
            };
            if clean[k].is_none() {
                clean[k] = Some(self.kit_shot(&frame, &solids(&frame))?);
            }
            let before = clean[k].as_ref().expect("drawn just now");
            let shot = self.kit_shot(&doc, &solids(&frame))?;
            if shot.snapshot["sha256"] == before.snapshot["sha256"] {
                refused.push(json!({"pair": named, "code": "kit.equal_frames", "sha256": shot.snapshot["sha256"]}));
                continue;
            }
            let w = shot.flat.size[0] as usize;
            let region = bounds(&kit::region(&shot.flat, &item), w)
                .or_else(|| bounds(&kit::region(&before.flat, &item), w));
            let Some(region) = region.filter(|r| differs_inside(before, &shot, *r)) else {
                refused.push(json!({"pair": named, "code": "kit.same_in_region", "item": item}));
                continue;
            };
            let clean_id = format!("clean.{k}");
            if !shown_at.contains_key(&k) {
                shown_at.insert(k, frames.len());
                frames.push(Shown {
                    id: clean_id.clone(),
                    document: frame.clone(),
                    plant: None,
                    shot: before.clone(),
                });
            }
            let planted_id = format!("planted.{}", named.as_str().unwrap_or_default());
            let category = pair["category"].as_str().unwrap_or_default().to_string();
            pairs.push(
                json!({"id": named, "category": category, "item": item, "patch": pair["patch"],
                "region": region, "clean": clean_id, "planted": planted_id}),
            );
            kept_docs.push(pair);
            frames.push(Shown {
                id: planted_id,
                document: doc,
                plant: Some((category, item)),
                shot,
            });
        }
        let used: Vec<Value> = docs
            .iter()
            .enumerate()
            .filter(|(k, _)| *k < kit::FRAMES || shown_at.contains_key(k))
            .map(|(_, d)| d.clone())
            .collect();
        Ok(Checked {
            sha256: kit_hash(&used, &kept_docs),
            frames,
            pairs,
            refused,
        })
    }

    fn kit_listing(&mut self, add: &[Value]) -> Value {
        let checked = match self.kit_checked(add) {
            Ok(c) => c,
            Err(blocked) => return json!({"code": blocked["code"], "blocked": [blocked]}),
        };
        let frames: Vec<Value> = checked
            .frames
            .iter()
            .map(|f| {
                let numbers: Vec<Value> = f
                    .shot
                    .items
                    .iter()
                    .map(|n| json!({"n": n.n, "id": n.id}))
                    .collect();
                json!({"id": f.id, "sha256": f.shot.snapshot["sha256"], "w": f.shot.snapshot["w"],
                    "h": f.shot.snapshot["h"], "id_view": f.shot.view.as_ref().map(|v| v["sha256"].clone()),
                    "document": f.document, "numbers": numbers})
            })
            .collect();
        json!({"kit": {"sha256": checked.sha256, "frames": frames, "pairs": checked.pairs}, "refused": checked.refused})
    }

    fn kit_run(&mut self) -> Result<Value, Value> {
        let Some(model) = self.scenario.review_model.clone() else {
            return Err(json!({"code": "no_model", "ask": "name the model the kit run asks"}));
        };
        let checked = self.kit_checked(&[])?;
        let key = key_of(&model, &views(true), &checked.sha256);
        let n = checked.frames.len();
        let mut seen = [vec![kit::Seen::new(); n], vec![kit::Seen::new(); n]];
        let mut replies = Vec::new();
        for (round, shown) in seen.iter_mut().enumerate() {
            for f in kit::order(n, kit::SEED + round as u64) {
                let frame = &checked.frames[f];
                let Some(reply) = model["kit_replies"][&frame.id].get(round).cloned() else {
                    return Err(
                        json!({"code": "model_unanswered", "frame": frame.id, "order": round + 1}),
                    );
                };
                let bytes = serde_json::to_vec(&reply).unwrap_or_default();
                let sha = crate::evidence::put(&self.scenario.evidence, &bytes)
                    .map_err(|_| json!({"code": "not_written"}))?;
                replies.push(json!({"frame": frame.id, "order": round + 1, "sha256": sha}));
                let observations = reply["observations"]
                    .as_array()
                    .cloned()
                    .unwrap_or_default();
                let (kept, _) = lr::sift(&observations, &frame.shot.items, &[]);
                shown[f] = kept.into_iter().map(|(c, _, id)| (c, id)).collect();
            }
        }
        let plants: Vec<Option<(String, String)>> =
            checked.frames.iter().map(|f| f.plant.clone()).collect();
        let mut table = kit::table(&plants, &seen[0], &seen[1]);
        let mut not_read = Vec::new();
        for (c, row) in table.as_object_mut().into_iter().flatten() {
            let read = row["read"] == true;
            row["status"] = json!(if read { "read" } else { "not_read" });
            row.as_object_mut().map(|r| r.remove("read"));
            if !read {
                not_read.push(c.clone());
            }
        }
        let record = json!({"key": key, "table": table, "not_read": not_read, "replies": replies});
        let dir = self.scenario.evidence.join("review-runs");
        let path = dir.join(format!(
            "{}.json",
            key["sha256"].as_str().unwrap_or_default()
        ));
        std::fs::create_dir_all(&dir)
            .and_then(|_| std::fs::write(&path, record.to_string()))
            .map_err(|_| json!({"code": "not_written"}))?;
        Ok(record)
    }

    pub(crate) fn kit_run_of(&self, key: &str) -> Option<Value> {
        let path = self
            .scenario
            .evidence
            .join("review-runs")
            .join(format!("{key}.json"));
        let record: Value = serde_json::from_slice(&std::fs::read(path).ok()?).ok()?;
        (record["key"]["sha256"] == key).then_some(record)
    }

    pub(crate) fn review_call(&mut self, call: &ReviewCall) -> Value {
        match call {
            ReviewCall::Kit(add) => self.kit_listing(add),
            ReviewCall::Run => match self.kit_run() {
                Ok(run) => json!({"run": run}),
                Err(blocked) => json!({"code": blocked["code"], "blocked": [blocked]}),
            },
        }
    }
}

pub(crate) fn not_read_of(run: &Value) -> Vec<String> {
    run["not_read"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|c| {
            c.as_str()
                .filter(|c| OBSERVE.contains(c))
                .map(str::to_string)
        })
        .collect()
}
