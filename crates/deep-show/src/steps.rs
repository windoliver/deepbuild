use std::collections::{BTreeMap, BTreeSet};
use std::rc::Rc;
use std::sync::Mutex;
use std::time::Instant;

use deep_canvas::canon::sha256_hex;
use deep_canvas::schedule::Pool;
use deep_canvas_physics::caps::RAPIER3D;
use deep_canvas_physics::check::check;
use deep_canvas_physics::doc::{Read, World};
use deep_logic::world::step_blocks::{host_as, Host, ItemOrder};
use deep_logic::world::{arrays_json, track_of, Record, World as Logic};
use deep_physics_rapier::runner::{Live, Run};
use serde_json::{json, Map, Value};

use crate::hub::Hub;
use crate::workers::{Priority, Workers};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Planted {
    ReadRunAtOnce,
    MergeInFinishOrder,
}

pub(crate) fn planted(name: &str) -> Option<crate::hub::Planted> {
    Some(crate::hub::Planted::Steps(match name {
        "steps_with_read_run_at_once" => Planted::ReadRunAtOnce,
        "steps_merge_in_finish_order" => Planted::MergeInFinishOrder,
        _ => return None,
    }))
}

pub struct Steps {
    pub doc: String,
    pub steps: u64,
    pub bake: bool,
}

pub fn parse(c: &Map<String, Value>) -> Option<Steps> {
    Some(Steps {
        doc: c.get("doc")?.as_str()?.into(),
        steps: c.get("steps")?.as_u64()?,
        bake: crate::optional(c.get("bake"), Value::as_bool)?.unwrap_or(false),
    })
}

struct Body {
    id: String,
    live: Live,
    follows: Vec<(String, String)>,
    outputs: Vec<(String, Read, String)>,
    ring: deep_canvas_physics::ring::Ring,
}

fn feeds(to: &str, read: Read, path: &str) -> bool {
    match read {
        Read::Pose => path == format!("{to}/pos"),
        _ => path == to,
    }
}

fn ordered(entries: &[Body]) -> Vec<BTreeSet<usize>> {
    entries
        .iter()
        .map(|e| {
            (0..entries.len())
                .filter(|j| {
                    entries[*j]
                        .outputs
                        .iter()
                        .any(|(_, read, to)| e.follows.iter().any(|(_, p)| feeds(to, *read, p)))
                })
                .collect()
        })
        .collect()
}

fn waves(after: &[BTreeSet<usize>], ids: &[String]) -> Vec<Vec<usize>> {
    let mut done = BTreeSet::new();
    let mut out = Vec::new();
    while done.len() < after.len() {
        let mut wave: Vec<usize> = (0..after.len())
            .filter(|i| !done.contains(i) && after[*i].is_subset(&done))
            .collect();
        if wave.is_empty() {
            wave = (0..after.len()).filter(|i| !done.contains(i)).collect();
        }
        wave.sort_by(|a, b| ids[*a].cmp(&ids[*b]));
        done.extend(wave.iter().copied());
        out.push(wave);
    }
    out
}

fn pose_of(live: &Live, body: &str) -> Option<[f64; 3]> {
    live.positions(&[body.to_string()])[0]
}

fn digest(state: &[u8]) -> String {
    sha256_hex(state)
}

fn full(hashes: &[(&String, &String)]) -> String {
    let mut b = Vec::new();
    for (id, h) in hashes {
        b.extend(id.as_bytes());
        b.push(0);
        b.extend(h.as_bytes());
        b.push(0);
    }
    sha256_hex(&b)
}

impl Hub<'_> {
    pub(crate) fn steps_call(&self, s: &Steps) -> Value {
        let Some(doc) = self.sessions.get(&s.doc).and_then(|x| x.document()) else {
            return json!({"ok": false, "code": "no_revision"});
        };
        let doc = self.sourced(doc).into_owned();
        let threads = self.scenario.threads.unwrap_or(1);
        let pool = Workers::at(Priority::Frame);
        let planted = match self.scenario.planted {
            Some(crate::hub::Planted::Steps(p)) => Some(p),
            _ => None,
        };
        let worlds = doc
            .get("worlds")
            .and_then(Value::as_object)
            .is_some_and(|w| !w.is_empty());
        if worlds && matches!(self.logic_piece(&doc, &[]), Ok(Some(_))) {
            return json!({"ok": false, "code": "bad_input", "what": "steps: a document with both worlds and logic items"});
        }
        let mut reply = match worlds {
            true => match self.worlds_at_once(&doc, s, &pool, threads, planted) {
                Ok(r) => r,
                Err(e) => return e,
            },
            false => match self.logic_at_once(&doc, s.steps, threads) {
                Ok(r) => r,
                Err(e) => return e,
            },
        };
        reply["ok"] = json!(true);
        reply["steps"] = json!(s.steps);
        reply["threads"] = json!(threads);
        reply
    }

    fn worlds_at_once(
        &self,
        doc: &Value,
        s: &Steps,
        pool: &Workers,
        threads: usize,
        planted: Option<Planted>,
    ) -> Result<Value, Value> {
        let run = Run::new(None)
            .expect("the unplanted runner")
            .planting(self.physics_planted());
        let mut listed: Vec<(&String, &Value)> =
            doc["worlds"].as_object().into_iter().flatten().collect();
        listed.sort_by(|a, b| a.0.cmp(b.0));
        let mut entries = Vec::new();
        for (id, w) in &listed {
            let refuse = |what: Value| json!({"ok": false, "code": "physics_refused", "world": id, "what": what});
            let read: World = deep_physics_rapier::bound::expand(Some(doc), w)
                .and_then(|d| check(&d, &RAPIER3D, &deep_canvas_physics::roles::TABLE))
                .map_err(|e| refuse(json!(e.iter().map(|r| &r.what).collect::<Vec<_>>())))?;
            let live = run
                .live(&json!({"scene": doc, "world": id}))
                .map_err(refuse)?;
            let follows = read
                .bodies
                .iter()
                .filter_map(|(b, body)| Some((b.clone(), body.follow.clone()?)))
                .collect();
            let outputs = read
                .outputs
                .values()
                .filter(|o| matches!(o.read, Read::Pose | Read::Position))
                .filter_map(|o| Some((o.from.clone(), o.read, o.to.clone()?)))
                .collect();
            let ring =
                deep_canvas_physics::ring::Ring::new(read.checkpoint_every, read.checkpoint_budget);
            entries.push(Body {
                id: id.to_string(),
                live,
                follows,
                outputs,
                ring,
            });
        }
        let ids: Vec<String> = entries.iter().map(|e| e.id.clone()).collect();
        let after = ordered(&entries);
        let waves = match planted {
            Some(Planted::ReadRunAtOnce) => vec![(0..entries.len()).collect()],
            _ => waves(&after, &ids),
        };
        let plan: Vec<Value> = waves
            .iter()
            .flatten()
            .map(|i| {
                let a: Vec<&String> = after[*i].iter().map(|j| &ids[*j]).collect();
                json!({"step": ids[*i], "module": "physics", "after": a})
            })
            .collect();
        let mut hashes: Vec<Vec<String>> = entries
            .iter()
            .map(|e| vec![digest(&e.live.checkpoint().state)])
            .collect();
        let mut full_state = Vec::new();
        let state_of = |hashes: &[Vec<String>]| {
            let pairs: Vec<(&String, &String)> = ids
                .iter()
                .zip(hashes)
                .map(|(id, h)| (id, h.last().expect("a hash")))
                .collect();
            full(&pairs)
        };
        full_state.push(state_of(&hashes));
        let used = Mutex::new(BTreeSet::new());
        let mut wall = Vec::new();
        let slots: Vec<Mutex<Option<Body>>> =
            entries.into_iter().map(|e| Mutex::new(Some(e))).collect();
        for k in 1..=s.steps {
            let started = Instant::now();
            for wave in &waves {
                let finished = Mutex::new(Vec::new());
                let upstream = |i: usize| -> BTreeMap<String, [f64; 3]> {
                    let mut out = BTreeMap::new();
                    let me = slots[i].lock().expect("an entry's own slot");
                    let me = me.as_ref().expect("an entry");
                    for j in &after[i] {
                        let up = slots[*j].lock().expect("an entry's own slot");
                        let up = up.as_ref().expect("an entry");
                        for (from, read, to) in &up.outputs {
                            let Some(p) = pose_of(&up.live, from) else {
                                continue;
                            };
                            for (b, path) in &me.follows {
                                if feeds(to, *read, path) {
                                    out.insert(b.clone(), p);
                                }
                            }
                        }
                    }
                    out
                };
                let follows: Vec<BTreeMap<String, [f64; 3]>> =
                    wave.iter().map(|i| upstream(*i)).collect();
                pool.run(threads, wave.len(), &|n, thread| {
                    let i = wave[n];
                    let mut slot = slots[i].lock().expect("an entry's own slot");
                    let e = slot.as_mut().expect("an entry");
                    let stepped = e.live.step_following(&follows[n]).map(|_| ());
                    let state = e.live.checkpoint();
                    let h = digest(&state.state);
                    if e.ring.due(k) {
                        e.ring.offer(deep_canvas_physics::ring::Kept {
                            deep_hash: h.clone(),
                            step_hash: String::new(),
                            checkpoint: state,
                        });
                    }
                    used.lock().expect("the threads used").insert(thread);
                    finished
                        .lock()
                        .expect("the finish order")
                        .push((i, h, stepped));
                });
                let mut done = finished.into_inner().expect("the finish order");
                if planted != Some(Planted::MergeInFinishOrder) {
                    done.sort_by_key(|(i, _, _)| wave.iter().position(|w| w == i));
                }
                let order: Vec<usize> = wave.clone();
                for (at, (i, h, stepped)) in done.into_iter().enumerate() {
                    stepped.map_err(|e| json!({"ok": false, "code": "physics_refused", "world": ids[i], "what": e}))?;
                    hashes[order[at]].push(h);
                }
            }
            wall.push(started.elapsed().as_nanos().max(1) as u64);
            full_state.push(state_of(&hashes));
        }
        let entries: Vec<Body> = slots
            .into_iter()
            .map(|m| {
                m.into_inner()
                    .expect("an entry's own slot")
                    .expect("an entry")
            })
            .collect();
        let checkpoints: Map<String, Value> = entries
            .iter()
            .map(|e| {
                let kept: Vec<Value> = e
                    .ring
                    .kept
                    .iter()
                    .map(|c| json!({"step": c.checkpoint.step, "deep_hash": c.deep_hash}))
                    .collect();
                (e.id.clone(), json!(kept))
            })
            .collect();
        let mut out = json!({
            "threads_used": used.into_inner().expect("the threads used").len(),
            "plan": plan,
            "hashes": ids.iter().cloned().zip(hashes.into_iter().map(Value::from)).collect::<Map<_, _>>(),
            "full_state": full_state,
            "checkpoints": checkpoints,
            "arrays": vec![json!({}); s.steps as usize + 1],
            "traps": [],
            "wall_ns": wall,
        });
        if s.bake {
            out["bakes"] = bakes(doc, &ids, s.steps, pool, threads, self.physics_planted())?;
        }
        Ok(out)
    }

    fn logic_at_once(&self, doc: &Value, steps: u64, threads: usize) -> Result<Value, Value> {
        let track: Vec<Value> = doc["track"].as_array().cloned().unwrap_or_default();
        let piece = match self.logic_piece(doc, &track) {
            Ok(Some(p)) => Rc::new(p),
            Ok(None) => return Err(json!({"ok": false, "code": "no_logic"})),
            Err(i) => return Err(json!({"ok": false, "code": i.code, "issues": [i.to_json()]})),
        };
        host_as(Some(Host {
            threads,
            item_order: ItemOrder::Concurrent,
            ..Host::checks()
        }));
        let mut rec = Record::default();
        let mut world = Logic::new(
            piece.clone(),
            track_of(&[]),
            false,
            Default::default(),
            &mut rec,
            None,
        )
        .map_err(|e| {
            host_as(None);
            json!({"ok": false, "code": "run_failed", "what": e})
        })?;
        let ids: Vec<String> = piece.items.iter().map(|i| i.id.clone()).collect();
        let mut hashes: Vec<Vec<String>> = vec![Vec::new(); ids.len()];
        let mut full_state = Vec::new();
        let mut arrays = Vec::new();
        let mut wall = Vec::new();
        let mut take = |world: &mut Logic, hashes: &mut Vec<Vec<String>>| {
            let now = world.deep_digests();
            for (n, (_, h)) in now.iter().enumerate() {
                hashes[n].push(h.clone());
            }
            let pairs: Vec<(&String, &String)> = now.iter().map(|(i, h)| (i, h)).collect();
            full_state.push(full(&pairs));
            let shown: Map<String, Value> = piece
                .items
                .iter()
                .enumerate()
                .flat_map(|(i, item)| arrays_json(item, world.write_region(i)))
                .collect();
            arrays.push(Value::Object(shown));
        };
        take(&mut world, &mut hashes);
        let step = piece.items.iter().map(|i| i.step).min().unwrap_or(1);
        for k in 0..steps as i64 {
            let started = Instant::now();
            world.run_through(k * step, &mut rec);
            wall.push(started.elapsed().as_nanos().max(1) as u64);
            take(&mut world, &mut hashes);
        }
        host_as(None);
        let traps: Vec<Value> = rec
            .traps
            .iter()
            .map(|t| json!({"item": t["item"], "step": t["step"], "kind": t["kind"]}))
            .collect();
        let plan: Vec<Value> = ids
            .iter()
            .map(|id| json!({"step": id, "module": "logic", "after": []}))
            .collect();
        Ok(json!({
            "threads_used": threads.min(ids.len()).max(1),
            "plan": plan,
            "hashes": ids.iter().cloned().zip(hashes.into_iter().map(Value::from)).collect::<Map<_, _>>(),
            "full_state": full_state,
            "checkpoints": {},
            "arrays": arrays,
            "traps": traps,
            "wall_ns": wall,
        }))
    }
}

fn bakes(
    doc: &Value,
    ids: &[String],
    steps: u64,
    pool: &Workers,
    threads: usize,
    planted: deep_canvas_physics::Planted,
) -> Result<Value, Value> {
    let store = std::env::temp_dir().join(format!("deep-steps-bakes-{}", std::process::id()));
    let calls: Vec<Value> = ids
        .iter()
        .map(|id| {
            let dir = store.join(id);
            let _ = std::fs::remove_dir_all(&dir);
            json!({"call": "bake", "scene": doc, "world": id, "steps": steps, "store": dir})
        })
        .collect();
    let replies = deep_play::worlds::bakes(Some((pool as &dyn Pool, threads)), &calls, planted);
    let mut out = Map::new();
    let mut refused = None;
    for (id, (r, _)) in ids.iter().zip(replies) {
        let kept = r["key"]
            .as_str()
            .and_then(|key| std::fs::read(store.join(id).join(format!("{key}.json"))).ok());
        match (r["ok"] == json!(true), kept) {
            (true, Some(bytes)) => {
                out.insert(id.clone(), json!({"sha256": sha256_hex(&bytes)}));
            }
            _ => {
                refused.get_or_insert_with(
                    || json!({"ok": false, "code": "physics_refused", "world": id, "what": r}),
                );
            }
        }
    }
    let _ = std::fs::remove_dir_all(&store);
    refused.map_or(Ok(Value::Object(out)), Err)
}
