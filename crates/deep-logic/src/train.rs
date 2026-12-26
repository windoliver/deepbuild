use std::cell::RefCell;
use std::collections::BTreeMap;
use std::rc::Rc;

use base64::Engine as _;
use deep_canvas::expr::{Expr, Nothing};
use deep_policy::{draw, run_seed, sha256_hex, shown, shown_names, train_seed, Learner, Row, Turn};
use serde_json::{json, Value};

use crate::driver::Worlds;
use crate::grid_bot::Iface;
use crate::module::STORED;
use crate::piece::{History, Piece};
use crate::play::{checkpoints, fired_at, gesture, piece_of, worlds_to, WORLD};
use crate::trained::{number, observed, place, Place};
use crate::world::{track_of, Entry, Record, World};
use crate::Planted;

#[derive(Clone, Copy, PartialEq)]
enum Plant {
    None,
    DrawsCheckSeeds,
    SeedsFromClock(u64),
    SkipsWorlds,
}

pub type Beside = fn(&Value, &mut Value) -> Result<Option<Box<dyn Worlds>>, Value>;

struct Trainer {
    piece: Rc<Piece>,
    document: Option<Value>,
    beside: Beside,
    sha: String,
    iface: Iface,
    controls: Value,
    names: Vec<String>,
    reads: Vec<Place>,
    reward: (Expr, Vec<Place>),
    done: Option<(Expr, Vec<Place>)>,
    step: i64,
    seed: u64,
    steps: u64,
    span: i64,
    sharpness: f64,
    plant: Plant,
    learner: Learner,
    seeds: Vec<u64>,
}

thread_local!(static OPEN: RefCell<Option<Trainer>> = const { RefCell::new(None) });

fn bad(what: &str) -> Value {
    json!({"ok": false, "code": "bad_input", "what": what})
}

fn compiled(
    text: &str,
    whose: &str,
    play: &Value,
    piece: &Piece,
) -> Result<(Expr, Vec<Place>), Value> {
    let e = Expr::compile(text, &Nothing, 256).map_err(|r| {
        json!({"ok": false, "code": "bad_input", "what": format!("the {whose} {text}: {}", r.why)})
    })?;
    shown(play, &e.vars, &format!("the {whose} {text}"))?;
    let places = e
        .vars
        .iter()
        .map(|n| place(play, piece, n))
        .collect::<Result<_, _>>()?;
    Ok((e, places))
}

fn open(call: &Value, beside: Beside) -> Result<Trainer, Value> {
    let text = call["piece"]
        .as_str()
        .ok_or_else(|| bad("piece: the piece's JSON text"))?;
    let given: Value =
        serde_json::from_str(text).map_err(|e| bad(&format!("piece: not JSON: {e}")))?;
    let mut document = given.clone();
    let mut stepped = None;
    if let Some(form) = given.get("document") {
        document = piece_of(form).ok_or_else(|| bad("piece: a document with no logic item"))?;
        let mut form = form.clone();
        if let Some(assets) = given.get("assets") {
            document["assets"] = assets.clone();
            form[STORED] = assets.clone();
        }
        stepped = beside(&form, &mut document)?.map(|_| form);
    }
    let play = call
        .get("play")
        .filter(|p| p.is_object())
        .ok_or_else(|| bad("play: the play interface the policy plays"))?;
    if play.get("legal").is_none() {
        return Err(bad(
            "play: a policy acts only through listed rows, and the interface declares no legal list",
        ));
    }
    let reward = call["reward"]
        .as_str()
        .ok_or_else(|| bad("reward: an expression"))?;
    let piece = crate::piece::check(&document, &Planted::default(), &mut History::new())
        .map_err(|r| r.0)?;
    let reward = compiled(reward, "reward", play, &piece)?;
    let done = call["done"]
        .as_str()
        .map(|d| compiled(d, "done", play, &piece))
        .transpose()?;
    let names = shown_names(play);
    let reads = names
        .iter()
        .map(|n| place(play, &piece, n))
        .collect::<Result<_, _>>()?;
    let iface = Iface::of(play, &piece, false)?;
    let u = |k: &str, d: u64| call.get(k).map_or(Some(d), Value::as_u64);
    let f = |k: &str, d: f64| call.get(k).map_or(Some(d), Value::as_f64);
    let plant = match call["plant"].as_str() {
        None => Plant::None,
        Some("train-draws-check-seeds") => Plant::DrawsCheckSeeds,
        Some("train-seeds-from-clock") => Plant::SeedsFromClock(
            web_time::SystemTime::now()
                .duration_since(web_time::UNIX_EPOCH)
                .map_or(0, |d| d.as_nanos() as u64),
        ),
        Some("copy-steps-logic-only") => Plant::SkipsWorlds,
        Some(other) => return Err(bad(&format!("plant: no plant {other}"))),
    };
    Ok(Trainer {
        step: piece.items.first().map_or(705_600_000 / 60, |i| i.step),
        piece: Rc::new(piece),
        document: stepped,
        beside,
        sha: sha256_hex(text.as_bytes()),
        iface,
        controls: document.get("controls").cloned().unwrap_or(json!({})),
        names,
        reads,
        reward,
        done,
        seed: call["seed"].as_u64().ok_or_else(|| bad("seed: a u64"))?,
        steps: call["steps"]
            .as_u64()
            .filter(|s| *s > 0)
            .ok_or_else(|| bad("steps: a count of steps"))?,
        span: u("span", 600)
            .filter(|s| *s > 0)
            .ok_or_else(|| bad("span"))? as i64,
        sharpness: f("sharpness", 2.0)
            .filter(|t| *t > 0.0)
            .ok_or_else(|| bad("sharpness"))?,
        plant,
        learner: Learner {
            q: BTreeMap::new(),
            alpha: f("alpha", 0.5).ok_or_else(|| bad("alpha"))?,
            gamma: f("gamma", 0.95).ok_or_else(|| bad("gamma"))?,
        },
        seeds: Vec::new(),
    })
}

fn hex(k: u64) -> String {
    format!("{k:016x}")
}

fn unhex(v: &Value) -> Option<u64> {
    v.as_str().and_then(|h| u64::from_str_radix(h, 16).ok())
}

fn row_of(v: &Value) -> Option<Row> {
    let a = v.as_array()?;
    let n = |i: usize| a.get(i)?.as_i64().and_then(|x| i32::try_from(x).ok());
    Some([n(0)?, n(1)?, n(2)?])
}

fn rows_of(v: &Value) -> Option<Vec<Row>> {
    v.as_array()?.iter().map(row_of).collect()
}

fn table(learner: &Learner) -> Value {
    let states: Vec<Value> = learner
        .q
        .iter()
        .map(|(k, rows)| {
            let rows: Vec<Value> = rows
                .iter()
                .map(|(r, q)| json!([r[0], r[1], r[2], q]))
                .collect();
            json!([hex(*k), rows])
        })
        .collect();
    json!(states)
}

fn untable(v: &Value) -> Option<BTreeMap<u64, BTreeMap<Row, f64>>> {
    v.as_array()?
        .iter()
        .map(|s| {
            let rows = s[1]
                .as_array()?
                .iter()
                .map(|r| Some((row_of(r)?, r.get(3)?.as_f64()?)))
                .collect::<Option<_>>()?;
            Some((unhex(&s[0])?, rows))
        })
        .collect()
}

impl Trainer {
    fn seed_of(&self, episode: u64) -> u64 {
        match self.plant {
            Plant::None | Plant::SkipsWorlds => train_seed(self.seed, episode),
            Plant::DrawsCheckSeeds => run_seed(self.seed, episode as u32),
            Plant::SeedsFromClock(clock) => train_seed(self.seed ^ clock, episode),
        }
    }

    fn values(world: &World, at: &[Place]) -> Vec<f64> {
        at.iter().map(|p| number(world, p)).collect()
    }

    fn worlds(&self) -> Result<Option<Box<dyn Worlds>>, Value> {
        match &self.document {
            Some(d) => (self.beside)(d, &mut json!({})),
            None => Ok(None),
        }
    }

    fn episode(
        &self,
        frozen: &Learner,
        episode: u64,
        epsilon: f64,
        cap: i64,
        traced: bool,
    ) -> Result<Value, Value> {
        let seed = self.seed_of(episode);
        let mut worlds = self.worlds()?;
        let mut rec = match (traced, worlds.is_some()) {
            (true, _) => Record::default(),
            (false, true) => Record {
                deferred: true,
                ..Record::default()
            },
            (false, false) => Record::none(),
        };
        let mut world = World::new(
            self.piece.clone(),
            track_of(&[]),
            false,
            Planted::default(),
            &mut rec,
            None,
        )?;
        let mut turns = Vec::new();
        let mut pending: Option<(u64, Row)> = None;
        let (mut acc, mut gained, mut k) = (0.0, 0.0, 0);
        let mut fired = Vec::new();
        let mut hashes = BTreeMap::new();
        while k < cap {
            if let Some(w) = worlds.as_mut() {
                if self.plant != Plant::SkipsWorlds {
                    worlds_to(
                        &mut **w,
                        &mut world,
                        k * self.step,
                        &std::mem::take(&mut fired),
                    )?;
                }
                if traced {
                    hashes.insert(k, w.hash());
                }
            }
            world.run_through(k * self.step, &mut rec);
            if worlds.is_some() {
                fired = fired_at(&rec, &self.piece.items, k);
                if !traced {
                    rec.steps.clear();
                    rec.wholes.clear();
                    rec.ranges.clear();
                }
            }
            let r = self
                .reward
                .0
                .eval_num(&Self::values(&world, &self.reward.1));
            gained += r;
            acc += r;
            let listed = self.iface.listed(&world);
            let over = match &self.done {
                Some((e, at)) => e.eval_num(&Self::values(&world, at)) != 0.0,
                None => listed.is_empty(),
            };
            let at = observed(&world, &self.reads);
            k += 1;
            let acts = !over && k < cap && !listed.is_empty();
            if over || acts || k == cap {
                if let Some((from, row)) = pending.take() {
                    let next = (!over).then(|| json!([hex(at), listed]));
                    turns.push(json!([hex(from), row, acc, next]));
                }
                acc = 0.0;
            }
            if over {
                break;
            }
            if acts {
                if let Some(row) = frozen.explore(at, &listed, epsilon, draw(seed, k - 1, 1)) {
                    self.press(&mut world, row, k)?;
                    pending = Some((at, row));
                }
            }
        }
        let mut ran =
            json!({"episode": episode, "seed": seed, "steps": k, "gained": gained, "turns": turns});
        if traced {
            let ids: Vec<String> = self.piece.items.iter().map(|i| i.id.clone()).collect();
            let entries: Vec<Value> = world
                .entries()
                .iter()
                .filter(|e| e.writer != WORLD)
                .map(Entry::to_json)
                .collect();
            ran["entries"] = json!(entries);
            ran["checkpoints"] =
                json!(checkpoints(&rec, &ids, worlds.is_some().then_some(&hashes)));
        }
        Ok(ran)
    }

    fn press(&self, world: &mut World, row: Row, at: i64) -> Result<(), Value> {
        let action = &self.iface.actions[row[0] as usize];
        for value in gesture(&self.controls, action, row, crate::play::Plants::default()) {
            let seq = world.track.get(&action.control).map_or(0, Vec::len) as u32;
            world.append(Entry {
                t: at * self.step,
                seq,
                control: action.control.clone(),
                value,
                writer: "bot".into(),
                player: 1,
                as_of: None,
                arrived: 0,
            })?;
        }
        Ok(())
    }

    fn episodes(&self, call: &Value) -> Result<Value, Value> {
        let frozen = Learner {
            q: untable(&call["q"]).ok_or_else(|| bad("q: the learner's table"))?,
            ..self.learner.clone()
        };
        let epsilon = call["epsilon"].as_f64().ok_or_else(|| bad("epsilon"))?;
        let cap = call.get("cap").and_then(Value::as_i64).unwrap_or(self.span);
        let traced: Vec<u64> = call["traced"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_u64)
            .collect();
        let ran = call["episodes"]
            .as_array()
            .ok_or_else(|| bad("episodes: their numbers"))?
            .iter()
            .map(|e| {
                let e = e.as_u64().ok_or_else(|| bad("episodes: their numbers"))?;
                self.episode(&frozen, e, epsilon, cap.min(self.span), traced.contains(&e))
            })
            .collect::<Result<Vec<_>, _>>()?;
        Ok(json!({"ok": true, "ran": ran}))
    }

    fn learn(&mut self, call: &Value) -> Result<Value, Value> {
        for ran in call["ran"].as_array().ok_or_else(|| bad("ran"))? {
            let turns = ran["turns"]
                .as_array()
                .ok_or_else(|| bad("ran: turns"))?
                .iter()
                .map(|t| {
                    let next = match &t[3] {
                        Value::Null => None,
                        n => Some((unhex(&n[0])?, rows_of(&n[1])?)),
                    };
                    Some(Turn {
                        key: unhex(&t[0])?,
                        row: row_of(&t[1])?,
                        reward: t[2].as_f64()?,
                        next,
                    })
                })
                .collect::<Option<Vec<_>>>()
                .ok_or_else(|| bad("ran: turns of [key, row, reward, next]"))?;
            self.learner.learn(&turns);
            self.seeds
                .push(ran["seed"].as_u64().ok_or_else(|| bad("ran: seed"))?);
        }
        Ok(json!({"ok": true, "q": table(&self.learner)}))
    }

    fn policy(&self) -> Value {
        let policy = self.learner.policy(
            self.names.clone(),
            1,
            self.sharpness,
            json!({"piece": self.sha, "seed": self.seed, "steps": self.steps, "reward": self.reward.0.text,
                   "domain": String::from_utf8_lossy(deep_policy::TRAIN_DOMAIN), "seeds": self.seeds}),
        );
        let bytes = policy.bytes();
        json!({"ok": true, "policy": base64::engine::general_purpose::STANDARD.encode(&bytes), "states": policy.states.len()})
    }
}

fn answered(call: &Value, beside: Beside) -> Result<Value, Value> {
    if call["call"] == "open" {
        let trainer = open(call, beside)?;
        let reads = trainer.names.clone();
        OPEN.with(|o| *o.borrow_mut() = Some(trainer));
        return Ok(json!({"ok": true, "reads": reads}));
    }
    OPEN.with(|o| {
        let mut held = o.borrow_mut();
        let t = held.as_mut().ok_or_else(|| bad("call: open first"))?;
        match call["call"].as_str() {
            Some("episodes") => t.episodes(call),
            Some("learn") => t.learn(call),
            Some("policy") => Ok(t.policy()),
            _ => Err(bad("call: open, episodes, learn or policy")),
        }
    })
}

pub fn answer(text: &str, beside: Beside) -> String {
    match serde_json::from_str::<Value>(text) {
        Ok(call) => answered(&call, beside).unwrap_or_else(|e| e).to_string(),
        Err(_) => bad("a call is one JSON object").to_string(),
    }
}
