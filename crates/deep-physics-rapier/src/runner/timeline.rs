//! #522: a seek over a stored bake, and physics.determinism (Check input: `physics.determinism`;
//! tests/acceptance/522/README.md: `seek`, `determinism`). A seek restores the ring's checkpoint at
//! or before its step and steps on, never re-baking; physics.determinism runs the bake twice from
//! step 0 and once from each checkpoint before each sampled step, then probes each declared input
//! from the straight state and each restored one, so equal hashes at the sampled times alone
//! never pass.

use super::*;

/// The steps a continuation probe runs after its entry.
const PROBE_STEPS: u64 = 120;

/// The checkpoint a stored bake keeps at or before step `k`, or none (the world as built).
pub(super) fn nearest(bake: &Value, k: u64) -> Option<Checkpoint> {
    bake["checkpoints"]
        .as_array()?
        .iter()
        .rev()
        .find(|c| c["step"].as_u64().is_some_and(|s| s <= k))
        .and_then(checkpoint_of)
}

/// Where two runs first differ over steps `from..=to`: the step, and the first kind of
/// difference there (its step hash, a checkpoint's canonical or deep hash, its occurrences).
fn first_difference(
    a: &Trace,
    a0: u64,
    b: &Trace,
    b0: u64,
    from: u64,
    to: u64,
) -> Option<(u64, &'static str)> {
    let hash = |t: &Trace, t0: u64, k: u64| t.step_hashes.get((k - t0) as usize).cloned();
    let kept = |t: &Trace, k: u64| {
        t.ring
            .kept
            .iter()
            .find(|c| c.checkpoint.step == k)
            .map(|c| (c.step_hash.clone(), c.deep_hash.clone()))
    };
    let rows = |t: &Trace, k: u64| {
        t.occurrences
            .iter()
            .filter(|r| u64::from(r.step) == k)
            .cloned()
            .collect::<Vec<_>>()
    };
    for k in from..=to {
        if hash(a, a0, k) != hash(b, b0, k) {
            return Some((k, "step_hash"));
        }
        if let (Some(x), Some(y)) = (kept(a, k), kept(b, k)) {
            if x.0 != y.0 {
                return Some((k, "canonical_hash"));
            }
            if x.1 != y.1 {
                return Some((k, "deep_hash"));
            }
        }
        // A run that starts at a checkpoint never stepped its first step, so wrote none of its rows.
        if k > a0.max(b0) && rows(a, k) != rows(b, k) {
            return Some((k, "occurrences"));
        }
    }
    None
}

impl Run {
    /// The call's `track` (absent: none), resolved against `w`, or the reply refusing an entry;
    /// #2371's planted runner keeps both of two `set`s of one target and path on one step.
    pub(super) fn track(&self, w: &World, call: &Value) -> Result<Track, Value> {
        let t = call.get("track").unwrap_or(&Value::Null);
        if t.is_null() {
            return Ok(Track::default());
        }
        let read = track::read(w, t, self.set_applies_both);
        read.map(Track::of).map_err(|r| refused(&[*r]))
    }

    /// `world` built, then restored from `cp` as this runner restores (a planted restore leaves
    /// part of it out); as built when there's no checkpoint.
    pub(super) fn restored(
        &self,
        world: &Value,
        cp: Option<&Checkpoint>,
    ) -> Result<(World, Rapier), Value> {
        let (w, mut b) = self.build(world)?;
        if let Some(cp) = cp {
            let built = b.checkpoint();
            b.restore(cp)
                .map_err(|r| json!({"ok": false, "code": r.code, "path": r.path, "actual": r.actual, "what": r.what}))?;
            b.plant(self.restore, &built);
        }
        Ok((w, b))
    }

    /// Steps `b` on `steps` steps with `track` in `scene` (#524: a scene's world), from where it
    /// stands, into a fresh trace with the bodies and soft bodies `read` names.
    fn ran(
        &self,
        b: &mut Rapier,
        w: &World,
        steps: u64,
        (track, scene): (&Track, Option<&Scene>),
        read: Option<(Map<String, Value>, Map<String, Value>)>,
    ) -> Result<Trace, Value> {
        let plan = Plan {
            steps,
            scene,
            every: 1,
            guard: false,
            ftz_at: None,
            shift: None,
            track,
        };
        let (bodies, particles) = read.unwrap_or_default();
        let mut t = Trace {
            bodies,
            particles,
            ..Trace::default()
        };
        match self.run(b, w, &plan, &mut t) {
            Ok(()) => Ok(t),
            Err(Stop::Refused(v)) => Err(v),
            Err(Stop::Register(step, what)) => {
                Err(json!({"ok": false, "code": "physics.fp_control", "step": step, "what": what}))
            }
        }
    }

    /// `seek`: the bake kept under this world's, track's, span's and frame rate's key, restored
    /// from its ring's checkpoint at or before `to`, stepped to `to` and `play` more steps on its
    /// track; `no_bake` with none. It never re-bakes and stores nothing. #2035: with `frame`, a
    /// frame of the bake's rate, in place of `to`, it restores the checkpoint at or before the step
    /// the frame starts from, steps on to the next one, and answers each output's sample at that
    /// frame under `outputs`, laid out as the bake's series holds it.
    pub(super) fn seek(&self, call: &Value) -> Option<Value> {
        let (world, scene) = match self.subject(call)? {
            Ok(x) => x,
            Err(e) => return Some(e),
        };
        let world = &world;
        let (steps, dir) = (call.get("steps")?.as_u64()?, call.get("store")?.as_str()?);
        let frame = match call.get("frame") {
            Some(j) => Some(j.as_u64()?),
            None => None,
        };
        let to = match frame {
            Some(_) => 0,
            None => call.get("to")?.as_u64()?,
        };
        let play = call.get("play").map_or(Some(0), Value::as_u64)?;
        let reply = (|| {
            let (rate, flicks) = rate(call)?;
            let (w, _) = self.build(world)?;
            let track = self.track(&w, call)?;
            let reads = scene.as_ref().filter(|s| !s.reads_nothing());
            let key = self.key(
                world,
                &reads.map_or_else(|| json!([]), |s| s.key_reads(steps)),
                &track.json(),
                &rate,
                steps,
                Some(&self.build.target),
            );
            let Some(bake) = stored(dir, &key) else {
                return Ok(
                    json!({"ok": false, "code": "no_bake", "key": key, "what": "the store holds no bake under this key; a seek reads a bake and never re-bakes"}),
                );
            };
            // #2035: the step a frame starts from, and the one after it that a frame between reads.
            let step = occurrence::step_flicks(&w) as u64;
            let t = frame.map(|j| j.saturating_mul(flicks as u64));
            let (at, to) = t.map_or((to, to), |t| (t / step, t.div_ceil(step)));
            let before = deep_canvas_physics::reading::steps_a_change_read_spans(&w);
            let restored = nearest(&bake, at.saturating_sub(before));
            let (w, mut b) = self.restored(world, restored.as_ref())?;
            let from = b.read().step;
            let read =
                series(call, &b, &w).ok_or_else(|| json!({"ok": false, "code": "bad_input"}))?;
            let t = self.ran(
                &mut b,
                &w,
                to + play - from,
                (&track, scene.as_ref()),
                Some(read),
            )?;
            let mut reply = json!({"ok": true, "key": key, "from": from, "step_hashes": t.step_hashes, "bodies": t.bodies, "particles": t.particles});
            super::breaking::reply(&mut reply, &t);
            t.crash.reply(&mut reply, call);
            if !t.ragdolls.is_empty() {
                reply["ragdolls"] = Value::Object(t.ragdolls.clone());
            }
            if let Some(j) = frame {
                reply["outputs"] = self.drawn(t, &bake, &w, (&rate, flicks), (from, to, j));
            }
            Ok(reply)
        })();
        Some(reply.unwrap_or_else(|e: Value| e))
    }

    /// #2035: each output's sample at frame `j` of `rate`, as the bake's series holds it, from a
    /// run `t` that restored state `from` and stepped to `to`: its readings set at their steps,
    /// the first standing in for the states before `from`, which frame `j` never reads; and its
    /// cuts with the bake's own through `from`, whose steps it never took. The planted seek keeps
    /// no cut.
    fn drawn(
        &self,
        mut t: Trace,
        bake: &Value,
        w: &World,
        rate: (&str, i64),
        (from, to, j): (u64, u64, u64),
    ) -> Value {
        fn ahead<T: Clone>(v: &mut Vec<T>, n: usize) {
            if let Some(first) = v.first().cloned() {
                v.splice(0..0, std::iter::repeat_n(first, n));
            }
        }
        let n = from as usize;
        t.positions.values_mut().for_each(|v| ahead(v, n));
        t.readings.values_mut().for_each(|v| ahead(&mut v.1, n));
        t.wheels.values_mut().for_each(|v| ahead(v, n));
        t.values.values_mut().for_each(|v| ahead(v, n));
        for (id, s) in deep_canvas_physics::cut::read(&bake["outputs"], from) {
            t.cuts.entry(id).or_default().extend(s);
        }
        if self.twin == Twin::RestoreForgetsPlace {
            t.cuts.clear();
        }
        let drawn = json!({"outputs": vehicle::outputs(self, &t, rate, w, to)});
        let at = |id: &String| {
            let v = deep_canvas_physics::reading::frames(&drawn, id).get(j as usize)?;
            Some((id.clone(), v.clone()))
        };
        Value::Object(w.outputs.keys().filter_map(at).collect())
    }

    /// physics.determinism over `world` and its track for `steps` steps, sampled at `at_times`.
    pub(super) fn determinism(&self, call: &Value) -> Option<Value> {
        let (world, scene) = match self.subject(call)? {
            Ok(x) => x,
            Err(e) => return Some(e),
        };
        let (world, on) = (&world, scene.as_ref());
        let steps = call.get("steps")?.as_u64()?;
        let at_times: Vec<f64> = call
            .get("at_times")?
            .as_array()?
            .iter()
            .map(Value::as_f64)
            .collect::<Option<_>>()?;
        let compare = call
            .get("compare")
            .and_then(Value::as_str)
            .unwrap_or("same_machine");
        let reply = |verdict: &str, failures: Vec<Value>| json!({"ok": true, "kind": "physics.determinism", "verdict": verdict, "failures": failures});
        let ran = (|| {
            let (w, mut b) = self.build(world)?;
            let track = self.track(&w, call)?;
            let straight = self.ran(&mut b, &w, steps, (&track, on), None)?;
            let (_, mut b2) = self.build(world)?;
            let twice = self.ran(&mut b2, &w, steps, (&track, on), None)?;
            let mut failures = Vec::new();
            let fail = |run: &str,
                        from: Option<u64>,
                        at: Option<u64>,
                        input: Option<&str>,
                        (step, field): (u64, &str)| {
                json!({"run": run, "from": from, "at": at, "input": input, "step": step, "field": field})
            };
            if let Some(d) = first_difference(&straight, 0, &twice, 0, 0, steps) {
                failures.push(fail("twice", None, None, None, d));
            }
            let sampled = at_times
                .iter()
                .map(|t| (t * w.step_rate).floor() as u64)
                .filter(|s| *s <= steps);
            for s in sampled {
                // The straight state at s, stepped from the world as built, never restored.
                let (_, mut at_s) = self.build(world)?;
                self.ran(&mut at_s, &w, s, (&track, on), None)?;
                let mine = at_s.checkpoint();
                let probes: Vec<(String, Trace)> = w
                    .inputs
                    .keys()
                    .map(|id| {
                        self.probe(world, &w, &mine, (&track, on), id, s)
                            .map(|t| (id.clone(), t))
                    })
                    .collect::<Result<_, _>>()?;
                for c in straight.ring.kept.iter().filter(|c| c.checkpoint.step < s) {
                    let from = c.checkpoint.step;
                    let (_, mut b) = self.restored(world, Some(&c.checkpoint))?;
                    let run = self.ran(&mut b, &w, s - from, (&track, on), None)?;
                    if let Some(d) = first_difference(&straight, 0, &run, from, from, s) {
                        failures.push(fail("checkpoint", Some(from), Some(s), None, d));
                    }
                    let theirs = b.checkpoint();
                    for (id, want) in &probes {
                        let got = self.probe(world, &w, &theirs, (&track, on), id, s)?;
                        if let Some(d) = first_difference(want, s, &got, s, s + 1, s + PROBE_STEPS)
                        {
                            failures.push(fail("probe", Some(from), Some(s), Some(id), d));
                        }
                    }
                }
            }
            failures.extend(self.thread_failures(call));
            Ok(failures)
        })();
        Some(match ran {
            Ok(f) if !f.is_empty() => reply("FAIL", f),
            Ok(f) if compare == "same_machine" => reply("PASS", f),
            Ok(_) => {
                json!({"ok": true, "kind": "physics.determinism", "verdict": "BLOCKED", "failures": [],
                            "what": format!("compare {compare} needs runs on other machines, which this check doesn't make")})
            }
            Err(e) => e,
        })
    }

    /// A continuation probe: the state `cp` at step `s` loaded whole, an entry of input `id`
    /// stamped `s` with its defaults on its first target, then 120 steps on the track.
    fn probe(
        &self,
        world: &Value,
        w: &World,
        cp: &Checkpoint,
        (track, scene): (&Track, Option<&Scene>),
        id: &str,
        s: u64,
    ) -> Result<Trace, Value> {
        let (_, mut b) = self.build(world)?;
        b.restore(cp)
            .map_err(|r| json!({"ok": false, "code": r.code, "what": r.what}))?;
        let input = &w.inputs[id];
        let mut entries = track.entries.clone();
        entries.push(Entry {
            step: s,
            kind: input.kind.clone(),
            target: input.targets.first().cloned().unwrap_or_default(),
            input: id.into(),
            data: input.defaults.clone(),
        });
        self.ran(&mut b, w, PROBE_STEPS, (&Track::of(entries), scene), None)
    }
}
