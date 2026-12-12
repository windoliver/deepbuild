use std::collections::BTreeMap;
use std::rc::Rc;

use deep_logic::pictures;
use deep_logic::piece::Piece;
use deep_logic::world::{track_of, Entry, Record, World};
use serde_json::{json, Map, Value};

use crate::hub::Hub;
use crate::shared::FLICKS;

struct Baked {
    piece: Rc<Piece>,
    world: World,
    rec: Record,
    steps: i64,
}

fn templates(form: &Value) -> Map<String, Value> {
    (form["items"].as_object().into_iter().flatten())
        .filter(|(_, i)| i["kind"] == "logic@1")
        .filter_map(|(_, i)| i.pointer("/params/live")?.as_object())
        .flat_map(|live| live.clone())
        .collect()
}

fn slots_of(baked: &Baked) -> BTreeMap<String, String> {
    let mut out = json!({});
    pictures::sought(&baked.world, (baked.steps - 1).max(0), &mut out);
    (out["images"].as_object().into_iter().flatten())
        .filter_map(|(id, v)| Some((id.clone(), v["sha256"].as_str()?.to_string())))
        .collect()
}

impl Hub<'_> {
    fn live_track(&self, panel: &str) -> Option<(String, Vec<Value>, i64)> {
        let play = self.ports.plays.get(panel)?;
        let mut track = self.track_json(&play.doc);
        track.extend(play.readings.iter().cloned());
        Some((play.doc.clone(), track, play.next_step))
    }

    fn live_baked(&self, doc: &str, track: &[Value], steps: i64) -> Option<Baked> {
        let form = self.forms.get(doc)?;
        let piece = Rc::new(self.logic_piece(form, track).ok()??);
        piece.pictures.as_ref()?;
        let entries: Vec<Entry> = (track.iter())
            .filter(|e| e.get("present").is_none())
            .filter_map(Entry::parse)
            .collect();
        let opened = &mut Record::default();
        let mut world = World::new(
            piece.clone(),
            track_of(&entries),
            false,
            Default::default(),
            opened,
            None,
        )
        .ok()?;
        let mut rec = Record::default();
        world.run(steps, &mut rec, &mut |_, _| {});
        Some(Baked {
            piece,
            world,
            rec,
            steps,
        })
    }

    pub(crate) fn live_slots(&self, doc: &str) -> BTreeMap<String, String> {
        let Some((panel, _)) = self.ports.plays.iter().find(|(_, p)| p.doc == doc) else {
            return BTreeMap::new();
        };
        self.live_track(panel)
            .and_then(|(doc, track, steps)| self.live_baked(&doc, &track, steps))
            .map(|b| slots_of(&b))
            .unwrap_or_default()
    }

    pub(crate) fn live_asks(&mut self, panel: &str, from: i64) -> Value {
        self.advance_piece(panel);
        let Some((doc, track, steps)) = self.live_track(panel) else {
            return json!({"code": "not_playing"});
        };
        let Some(baked) = self.live_baked(&doc, &track, steps) else {
            return json!({"code": "no_live_piece", "doc": doc});
        };
        let asks: Vec<Value> = (pictures::asked(&baked.world).into_iter())
            .flat_map(|a| a.as_array().cloned().unwrap_or_default())
            .filter(|a| a["step"].as_i64().is_some_and(|k| k >= from))
            .collect();
        let live = self.forms.get(&doc).map(templates).unwrap_or_default();
        json!({"doc": doc, "step": steps, "asks": asks, "images": slots_of(&baked), "live": live})
    }

    pub(crate) fn live_answer(&mut self, panel: &str, template: &str, value: &Value) -> Value {
        self.advance_piece(panel);
        let Some(play) = self.ports.plays.get_mut(panel) else {
            return json!({"code": "not_playing"});
        };
        if pictures::asset_value(value).is_none() {
            return json!({"code": "bad_input", "path": "value"});
        }
        let (k, t) = (play.next_step, play.next_step * play.step);
        let reading = format!("reading:{template}");
        let seq = (play.readings.iter())
            .filter(|e| e["t"] == json!(t) && e["reading"] == json!(reading))
            .count();
        play.readings.push(json!({"t": t, "seq": seq, "reading": reading, "value": value,
            "as_of": t * 1_000_000 / FLICKS, "writer": "you", "player": 1}));
        json!({"recorded": {"request": value["request"], "step": k}})
    }

    pub(crate) fn live_run(&mut self, panel: &str) -> Value {
        self.advance_piece(panel);
        let Some((doc, track, steps)) = self.live_track(panel) else {
            return json!({"code": "not_playing"});
        };
        let (Some(form), Some(baked)) = (
            self.forms.get(&doc),
            self.live_baked(&doc, &track, steps),
        ) else {
            return json!({"code": "no_live_piece", "doc": doc});
        };
        let mut piece = deep_play::logic::piece_json(form).unwrap_or_default();
        if let Err(issue) = deep_play::fires::expand(form, &mut piece) {
            return json!({"code": issue.code, "doc": doc});
        }
        let live = templates(form);
        let mut assets = self.assets_of(&piece);
        for sha in live.values().filter_map(|t| t["fallback"].as_str()) {
            if let Some(b) = crate::evidence::read(&self.scenario.evidence, sha) {
                assets[sha] = json!(deep_canvas::base64::encode(&b));
            }
        }
        piece["assets"] = assets;
        let entries = baked.world.entries();
        let steps_json = baked.rec.steps_json(&baked.piece, None);
        let drawn = pictures::drawn(&baked.piece, steps_json, &entries);
        let frames: Vec<Value> = (drawn.as_array().into_iter().flatten())
            .filter(|s| s["frame"].is_string())
            .map(|s| json!({"step": s["step"], "frame": s["frame"]}))
            .collect();
        let track: Vec<Value> = entries.iter().map(Entry::to_json).collect();
        json!({"doc": doc, "piece": piece, "steps": steps, "track": track, "frames": frames, "live": live})
    }
}
