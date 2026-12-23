#[cfg(feature = "logic")]
use deep_canvas::document::Issue;
use deep_canvas::grammar::{Rational, FLICKS_PER_SECOND};
use deep_canvas::schedule::{canonical, sha256_hex};
use deep_canvas_motion::remap::{self, Piece, Remap, Seg};
use deep_canvas_physics::bake::read::Poses;
use deep_canvas_physics::doc::World;
use deep_canvas_physics::Planted;
use deep_canvas_physics::{plot, skin, written};
use deep_physics_rapier::channels::output_channels;
use serde_json::{json, Map, Value};

pub struct Slowed {
    remap: Remap,
    pub runs: Vec<u64>,
    walkers: Vec<String>,
    h: i64,
    steps: i64,
    scale: Vec<f64>,
    planted: Planted,
}

fn remaps(form: &Value) -> impl Iterator<Item = Remap> + '_ {
    let remaps = form.get("time_remaps").and_then(Value::as_object);
    remaps.into_iter().flatten().filter_map(move |(id, r)| {
        let rate = r.pointer("/map/logic/rate")?.as_str()?;
        Some(Remap {
            id: id.clone(),
            target: r.get("target")?.as_str()?.to_string(),
            segs: remap::logic(form.get("arrays")?.get(rate)?, false),
            pending: None,
            clamp: true,
        })
    })
}

pub fn any(form: &Value) -> bool {
    let remaps = form.get("time_remaps").and_then(Value::as_object);
    let mut logic = remaps.into_iter().flatten();
    logic.any(|(_, r)| r.pointer("/map/logic").is_some())
}

fn rates(form: &Value) -> Vec<String> {
    let worlds = form.get("worlds").and_then(Value::as_object);
    let remaps = form.get("time_remaps").and_then(Value::as_object);
    let slowing = remaps.into_iter().flatten().filter(|(_, r)| {
        let target = r.get("target").and_then(Value::as_str).unwrap_or("");
        worlds.is_some_and(|w| w.contains_key(target))
    });
    let rates = slowing.filter_map(|(_, r)| r.pointer("/map/logic/rate")?.as_str());
    rates.map(str::to_string).collect()
}

#[cfg(feature = "logic")]
pub fn bake_rates(
    form: &mut Value,
    track: &[Value],
    piece: impl FnOnce(&Value) -> Result<Option<deep_logic::piece::Piece>, Box<Issue>>,
    planted: deep_logic::Planted,
) -> Result<(), Box<Issue>> {
    let rates = rates(form);
    if rates.is_empty() {
        return Ok(());
    }
    let mut alone = form.clone();
    let piece = piece(&alone)?;
    crate::logic::inline_logic(&mut alone, piece, track, false, planted)?;
    for rate in rates {
        form["arrays"][&rate] = alone["arrays"][&rate].clone();
    }
    Ok(())
}

fn runs(remap: &Remap, h: i64, steps: i64) -> Vec<u64> {
    let mut runs = Vec::new();
    for j in 1..=steps.max(0) {
        let c = remap.child(j * h);
        while (runs.len() as i64 + 1).saturating_mul(h) <= c {
            runs.push(j as u64);
        }
    }
    runs
}

impl Slowed {
    pub fn of(
        form: &Value,
        id: &str,
        w: &World,
        h: i64,
        steps: i64,
        planted: Planted,
    ) -> Option<Self> {
        let slowing = remaps(form).find(|r| r.target == id);
        let mut remap = slowing.filter(|_| !planted.is("world_ignores_rate"))?;
        let mut scale = Vec::new();
        if planted.is("world_steps_scaled_length") {
            scale = (0..steps).map(|s| remap.rate(s * h)).collect();
            let piece = Piece::Line((1, 1));
            remap.segs = vec![Seg {
                t: 0,
                c: 0,
                piece,
                active: None,
            }];
        }
        let apart = !planted.is("character_steps_with_world");
        let walkers = w
            .bodies
            .iter()
            .filter(|(_, b)| apart && b.character.as_ref().is_some_and(|c| c.document_rate));
        Some(Slowed {
            walkers: walkers.map(|(id, _)| id.clone()).collect(),
            runs: runs(&remap, h, steps),
            remap,
            h,
            steps,
            scale,
            planted,
        })
    }

    pub fn entries(&self, kept: &[Value]) -> Vec<Value> {
        let mut out: Vec<Value> = Vec::new();
        for k in kept {
            let mut k = k.clone();
            if !k["target"].as_str().is_some_and(|t| self.walks(t)) {
                let child = self.remap.child(k["step"].as_i64().unwrap_or(0) * self.h);
                k["step"] = json!((child + self.h - 1) / self.h);
                let again = out.last().is_some_and(|l| l["step"] == k["step"]);
                if again && self.planted.is("world_keeps_one_entry_a_step") {
                    continue;
                }
            }
            out.push(k);
        }
        out
    }

    fn walks(&self, body: &str) -> bool {
        self.walkers.iter().any(|w| w == body)
    }

    pub fn clocked(&self, call: &mut Value, kept: &[Value]) {
        let entries = self.entries(kept);
        let (document, world): (Vec<Value>, Vec<Value>) = entries
            .into_iter()
            .partition(|k| k["target"].as_str().is_some_and(|t| self.walks(t)));
        call["steps"] = json!(self.runs.len());
        let rate = Rational::new(FLICKS_PER_SECOND.into(), self.h.into());
        let document_rate = call
            .get("frame_rate")
            .cloned()
            .unwrap_or_else(|| json!([60, 1]));
        call["frame_rate"] = json!(rate.map(|r| [r.num() as i64, r.den() as i64]));
        call["track"] = crate::derive::track_of(&world);
        call["clock"] = json!({"runs": self.runs, "steps": self.steps, "scale": self.scale,
                               "track": crate::derive::track_of(&document), "walkers": self.walkers,
                               "frame_rate": document_rate});
    }

    pub fn time(&self, body: &str, t: i64) -> i64 {
        match self.walks(body) {
            true => t,
            false => self.remap.child(t),
        }
    }

    pub fn step_times(&self) -> Vec<i64> {
        let reaches = |k: usize| self.reaches(k as i64 * self.h);
        (0..=self.runs.len()).map(reaches).collect()
    }

    fn reaches(&self, child: i64) -> i64 {
        let end = i64::MAX / 4;
        self.remap.reaches(child, 0, end).unwrap_or(end)
    }

    pub fn document_reply(&self, reply: &Value) -> Value {
        let mut out = reply.clone();
        for id in &self.walkers {
            out["bodies"][id] = reply["document"]["bodies"][id].clone();
        }
        for (id, cuts) in reply["document"]["cuts"].as_object().into_iter().flatten() {
            out["outputs"]["cuts"][id] = cuts.clone();
        }
        for part in ["outputs/series", "outputs/written", "values"] {
            let own = reply["document"].pointer(&format!("/{part}"));
            for (id, rows) in own.and_then(Value::as_object).into_iter().flatten() {
                let all = part.split('/').fold(&mut out, |v, key| &mut v[key]);
                all[id] = rows.clone();
            }
        }
        out
    }

    fn part(&self, w: &World, document: bool) -> World {
        let mut w = w.clone();
        w.outputs
            .retain(|_, o| o.all_from(&self.walkers) == document);
        w
    }

    pub fn arrays(
        &self,
        (id, w): (&str, &World),
        form: &Value,
        (reply, poses): (&Value, &Poses),
    ) -> Map<String, Value> {
        let mut out = written::arrays(id, &self.part(w, false), form, reply, poses);
        out.extend(skin::arrays(id, w, &reply["particles"]));
        self.clock_arrays(&mut out);
        let mut walked = self.document_reply(reply);
        walked["outputs"]["frame_rate"] = reply["document"]["outputs"]["frame_rate"].clone();
        let none = Poses::default();
        out.extend(written::arrays(
            id,
            &self.part(w, true),
            form,
            &walked,
            &none,
        ));
        out
    }

    pub fn sampled(
        &self,
        (id, w): (&str, &World),
        form: &Value,
        reply: &Value,
    ) -> Map<String, Value> {
        let mut out = plot::sampled(id, &self.part(w, false), form, reply);
        self.restamp_series(&mut out);
        let walked = self.document_reply(reply);
        out.extend(plot::sampled(id, &self.part(w, true), form, &walked));
        out
    }

    pub fn by_document(&self, reply: &Value) -> Value {
        self.since(reply, 0)
    }

    pub fn taken(&self, k: i64) -> usize {
        self.runs.partition_point(|m| *m <= k.max(0) as u64)
    }

    fn walked_to(&self, k: i64) -> u64 {
        self.taken(k).checked_sub(1).map_or(0, |c| self.runs[c])
    }

    pub fn resumed(&self, call: &mut Value, k: i64) {
        let c = self.taken(k);
        call["steps"] = json!(self.runs.len() - c);
        call["clock"]["runs"] = json!(self.runs[c..]);
        call["clock"]["scale"] = json!(self.scale.get(c..).unwrap_or_default());
        call["clock"]["from"] = json!(self.walked_to(k));
    }

    pub fn since(&self, reply: &Value, k: i64) -> Value {
        let (c, from) = (self.taken(k), self.walked_to(k) as usize);
        let mut out = self.document_reply(reply);
        for (id, rows) in out["bodies"].as_object_mut().into_iter().flatten() {
            let each: Vec<Value> = match self.walks(id) {
                true => (rows.as_array().into_iter().flatten())
                    .skip(k.max(0) as usize - from)
                    .cloned()
                    .collect(),
                false => (k.max(0)..=self.steps)
                    .map(|j| rows[self.taken(j) - c].clone())
                    .collect(),
            };
            *rows = json!(each);
        }
        out
    }

    pub fn stamped(&self, rows: &[Value]) -> Vec<Value> {
        let times = self.step_times();
        let stamp = |r: &Value| {
            let mut r = r.clone();
            let step = r["step"].as_u64().unwrap_or(0) as usize;
            r["t"] = json!(times.get(step));
            r
        };
        rows.iter().map(stamp).collect()
    }

    pub fn channels(
        &self,
        (id, w): (&str, &World),
        (reply, poses): (&Value, &Poses),
        frames: &[i64],
        whole: bool,
    ) -> Result<Map<String, Value>, Value> {
        let slowed = self.part(w, false);
        let child: Vec<i64> = frames.iter().map(|t| self.remap.child(*t)).collect();
        let (mut out, planted) = (Map::new(), self.planted);
        output_channels(id, &slowed, reply, poses, &child, whole, planted, &mut out)?;
        for (_, key) in out.values_mut().flat_map(keys_of) {
            let Some(t) = key["t"].as_i64() else { continue };
            key["t"] = json!(self.reaches(t));
        }
        let walked = self.document_reply(reply);
        let none = Poses::default();
        output_channels(
            id,
            &self.part(w, true),
            &walked,
            &none,
            frames,
            whole,
            planted,
            &mut out,
        )?;
        for (oid, o) in &slowed.outputs {
            if let Some(c) = out.get_mut(&format!("physics-{id}-{oid}-value")) {
                self.sample(c, &child, o.hold);
            }
        }
        Ok(out)
    }

    fn sample(&self, channel: &mut Value, child: &[i64], hold: bool) {
        let after = std::mem::take(&mut channel["keys"]);
        let value = |k: i64| after.get(format!("f{k}")).map(|key| &key["value"]);
        let mut keys = Map::new();
        for (f, c) in child.iter().enumerate() {
            let (k, rem) = (c / self.h, c % self.h);
            let Some(a) = value(k) else { continue };
            let b = value(k + 1).filter(|_| rem != 0 && !hold).unwrap_or(a);
            let v = mixed(a, b, rem as f64 / self.h as f64);
            keys.insert(
                format!("f{f}"),
                json!({"t": format!("{f}f"), "value": v, "interp": "linear"}),
            );
        }
        channel["keys"] = Value::Object(keys);
    }

    fn clock_arrays(&self, arrays: &mut Map<String, Value>) {
        let span = |s: &Seg| match s.piece {
            Piece::Held { from, rate } => Some(json!([s.t, from, rate])),
            _ => None,
        };
        let clock: Vec<Value> = self.remap.segs.iter().filter_map(span).collect();
        for a in arrays.values_mut() {
            a["clock"] = json!(clock);
        }
    }

    pub fn restamp_readings(&self, readings: &mut Map<String, Value>) {
        let reached = |k: &Value| {
            let k = k.as_u64().unwrap_or(0) as usize;
            json!(k.checked_sub(1).map_or(0, |k| self.runs[k]))
        };
        for (name, a) in readings {
            if name.split('.').nth(1).is_some_and(|body| self.walks(body)) {
                continue;
            }
            for s in a["steps"].as_array_mut().into_iter().flatten() {
                s["step"] = reached(&s["step"]);
            }
            if let Some(first) = a.pointer_mut("/ragdoll/first") {
                *first = reached(first);
            }
        }
    }

    fn restamp_series(&self, series: &mut Map<String, Value>) {
        for t in series
            .values_mut()
            .flat_map(|s| s["t"].as_array_mut())
            .flatten()
        {
            *t = json!(self.reaches(t.as_i64().unwrap_or(0)));
        }
    }
}

pub fn copy_rates(from: &Value, to: &mut Value) {
    for rate in rates(to) {
        to["arrays"][&rate] = from["arrays"][&rate].clone();
    }
}

fn keys_of(channel: &mut Value) -> impl Iterator<Item = (&String, &mut Value)> {
    channel["keys"].as_object_mut().into_iter().flatten()
}

fn mixed(a: &Value, b: &Value, alpha: f64) -> Value {
    match (a, b) {
        (Value::Array(a), Value::Array(b)) => {
            a.iter().zip(b).map(|(a, b)| mixed(a, b, alpha)).collect()
        }
        _ => match (a.as_f64(), b.as_f64()) {
            (Some(x), Some(y)) if x != y => json!(x + alpha * (y - x)),
            _ => a.clone(),
        },
    }
}

pub fn held(h: i64, reply: &Value) -> Value {
    let rows = reply["document"]["bodies"].as_object();
    let walked: Vec<&Vec<Value>> = (rows.into_iter().flatten())
        .filter_map(|(_, r)| r.as_array())
        .collect();
    let count = walked.iter().map(|r| r.len()).min().unwrap_or(0);
    let hash = |j: usize| {
        let rows: Vec<&Value> = walked.iter().map(|r| &r[j]).collect();
        sha256_hex(&canonical(&json!(rows)))[..16].to_string()
    };
    json!({"step": h, "hashes": reply["step_hashes"], "walked": (0..count).map(hash).collect::<Vec<_>>()})
}

pub fn state_at(held: &Value, child: i64, t: i64) -> Option<String> {
    let h = held["step"].as_i64()?.max(1);
    let world = held["hashes"].get((child / h) as usize)?.as_str()?;
    let walked = held["walked"].get((t / h) as usize).and_then(Value::as_str);
    Some(walked.map_or(world.to_string(), |w| format!("{world}-{w}")))
}

pub fn carried(form: &Value, t: i64) -> Vec<(String, String)> {
    let row = |r: Remap| {
        let child = r.child(t);
        let Some(held) = form.pointer(&format!("/world_steps/{}", r.target)) else {
            return Some((r.id, (t - child).to_string()));
        };
        let into = child % held["step"].as_i64()?.max(1);
        Some((r.target, format!("{}-{into}", state_at(held, child, t)?)))
    };
    remaps(form).filter_map(row).collect()
}
