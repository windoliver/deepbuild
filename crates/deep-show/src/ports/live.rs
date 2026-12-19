use super::*;
use deep_logic::pictures;

pub(super) struct Live {
    pub rev: u64,
    pub end: Option<i64>,
    pub world: World,
    steps: i64,
    frames: Vec<Value>,
    slots: BTreeMap<i64, Value>,
    asks: Vec<Value>,
}

impl Live {
    pub fn new(world: World, rev: u64, end: Option<i64>) -> Self {
        pictures::asked(&world);
        Self {
            world,
            rev,
            end,
            steps: 0,
            frames: Vec::new(),
            slots: BTreeMap::new(),
            asks: Vec::new(),
        }
    }

    pub fn advance(&mut self, to: i64) {
        if to <= self.steps {
            return;
        }
        let mut rec = Record::default();
        self.world.run(to, &mut rec, &mut |_, _| {});
        let piece = &self.world.piece;
        let steps = pictures::drawn(piece, rec.steps_json(piece, None), &self.world.entries());
        for s in steps
            .as_array()
            .into_iter()
            .flatten()
            .filter(|s| s["frame"].is_string())
        {
            self.frames
                .push(json!({"step": s["step"], "frame": s["frame"]}));
            if self
                .slots
                .last_key_value()
                .is_none_or(|(_, v)| v != &s["images"])
            {
                self.slots
                    .insert(s["step"].as_i64().unwrap_or_default(), s["images"].clone());
            }
        }
        if let Some(Value::Array(asks)) = pictures::asked(&self.world) {
            self.asks.extend(asks.into_iter().map(|a| {
                json!({
                    "request": a["request"], "template": a["template"], "prompt": a["prompt"],
                    "asked_at": a["step"], "step": null, "state": null, "sha256": null
                })
            }));
        }
        self.steps = to;
    }

    fn record(&mut self, answer: &Value, step: i64) -> Result<(), Value> {
        let bad = || json!({"code": "bad_live_answer"});
        let row = self
            .asks
            .iter_mut()
            .find(|a| {
                a["request"] == answer["value"]["request"]
                    && a["template"] == answer["template"]
                    && a["step"].is_null()
            })
            .ok_or_else(bad)?;
        let template = row["template"].as_str().ok_or_else(bad)?;
        let e = Entry::parse(&json!({
            "t": 0, "writer": "plugin", "reading": format!("reading:{template}"),
            "value": answer["value"], "as_of": answer["as_of"]
        }))
        .ok_or_else(bad)?;
        let stamped = self.world.append(e)?;
        row["step"] = json!(stamped.t / step);
        row["state"] = answer["value"]["state"].clone();
        row["sha256"] = answer["value"]["sha256"].clone();
        Ok(())
    }
}

impl Play {
    fn images(&self) -> Option<&Value> {
        let live = self.live.as_ref()?;
        live.slots
            .range(..self.next_step)
            .next_back()
            .map(|(_, v)| v)
    }
}

impl Hub<'_> {
    pub(crate) fn live_slots(&self, doc: &str, rev: u64) -> Option<&Value> {
        let play = self.ports.plays.get(self.scenario.docs.get(doc)?)?;
        (play.doc == doc && play.live.as_ref()?.rev == rev)
            .then(|| play.images())
            .flatten()
    }

    pub(super) fn live_call(
        &mut self,
        panel: &str,
        session: i64,
        tick: Option<(i64, &[Value])>,
    ) -> Result<Value, Value> {
        let gone = || json!({"code": "not_playing"});
        let play = self
            .ports
            .plays
            .get(panel)
            .filter(|p| p.play_host == session)
            .ok_or_else(gone)?;
        let live = play.live.as_ref().ok_or_else(gone)?;
        if self.current(&play.doc).is_none_or(|r| r.rev != live.rev) {
            return Err(gone());
        }
        if let Some((from, answers)) = tick {
            let play = self.ports.plays.get_mut(panel).ok_or_else(gone)?;
            let live = play.live.as_mut().ok_or_else(gone)?;
            live.advance(from);
            for answer in answers {
                live.record(answer, play.step)?;
            }
            self.advance_piece(panel);
            let play = self.ports.plays.get(panel).ok_or_else(gone)?;
            let live = play.live.as_ref().ok_or_else(gone)?;
            let first = live
                .asks
                .partition_point(|a| a["asked_at"].as_i64() < Some(from));
            return Ok(
                json!({"doc": play.doc, "steps": live.steps, "asks": &live.asks[first..],
                "images": play.images(), "done": live.end == Some(live.steps)}),
            );
        }
        self.live_run(play, live)
    }

    fn live_run(&self, play: &Play, live: &Live) -> Result<Value, Value> {
        let gone = || json!({"code": "not_playing"});
        let form = self.forms.get(&play.doc).ok_or_else(gone)?;
        let mut piece = deep_play::logic::piece_json(form).ok_or_else(gone)?;
        deep_play::fires::expand(form, &mut piece).map_err(|i| i.to_json())?;
        let mut assets = self.assets_of(&piece, None);
        for item in piece["items"]
            .as_object()
            .into_iter()
            .flatten()
            .map(|(_, i)| i)
        {
            for (_, t) in item["params"]["live"].as_object().into_iter().flatten() {
                if let Some(sha) = t["fallback"].as_str() {
                    let bytes = crate::evidence::read(&self.scenario.evidence, sha)
                        .ok_or_else(|| json!({"code": "missing_asset", "hash": sha}))?;
                    assets[sha] = json!(deep_canvas::base64::encode(&bytes));
                }
            }
        }
        piece["assets"] = assets;
        Ok(
            json!({"piece": piece, "steps": live.steps, "track": live.world.track_entries(), "frames": live.frames, "asks": live.asks}),
        )
    }
}
