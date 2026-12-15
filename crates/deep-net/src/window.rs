//! #551: net.rollback and net.budget for a match with a rollback window (canvas primitives: Check
//! input: net kinds). net.rollback plays the match once with every message on time and again
//! under 8 seeded schedules that hold each frame back by up to the window and one that holds
//! every frame exactly the window, and passes only when each copy reaches the on-time run's
//! full-state hash at every confirmed step, keeps the same occurrences, step hashes and
//! checkpoints, and records the same track, naming the first step that differs. net.budget
//! steps the piece's match with a full window rolled back and stepped again each frame, five
//! times, and fails when one frame's worst case can't fit the class's frame time, naming the
//! canvas module that costs most; it counts the snapshot bytes the rollback rings write a second
//! and reports, for each host, the largest window whose worst frame fits.

use std::collections::BTreeMap;

use serde_json::{json, Map, Value};

use crate::card::Card;
use crate::copy::{End, Stepper};
use crate::kind::Config;
use crate::play::{play, Ask, Faults, Held, Played};

/// The most a window may be (Net `net@1`).
pub const MOST: i64 = 16;

/// splitmix64 of a seed: each schedule's own.
fn mix(seed: u64, n: u64) -> u64 {
    let mut z = seed.wrapping_add(n.wrapping_mul(0x9e37_79b9_7f4a_7c15));
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    z ^ (z >> 31)
}

/// What one copy left that a held-back run must match: its full-state hash at each confirmed
/// step, what its modules made at each step, its record's track and how its match ended.
struct Left {
    hashes: BTreeMap<i64, u64>,
    parts: BTreeMap<i64, Vec<(String, String, u64)>>,
    made: BTreeMap<i64, Value>,
    track: Vec<Value>,
    end: Option<End>,
    ran: i64,
}

fn left<S: Stepper>(played: &mut Played<S>) -> Vec<Left> {
    played
        .copies
        .iter_mut()
        .map(|c| {
            let settled = c.settled();
            let parts = (0..settled).filter_map(|k| Some((k, c.parts_at(k)?.clone())));
            Left {
                parts: parts.collect(),
                hashes: c
                    .hashes()
                    .into_iter()
                    .filter(|(k, _)| *k < settled)
                    .collect(),
                made: c
                    .sim_mut()
                    .made()
                    .into_iter()
                    .filter(|(k, _)| *k < settled)
                    .collect(),
                track: c.record()["track"].as_array().cloned().unwrap_or_default(),
                end: c.end(),
                ran: c.ran(),
            }
        })
        .collect()
}

/// The first key at which two maps differ, over the keys both reach.
fn first_apart<V: PartialEq>(a: &BTreeMap<i64, V>, b: &BTreeMap<i64, V>) -> Option<i64> {
    let upto = a.keys().max().copied().min(b.keys().max().copied())?;
    a.keys()
        .chain(b.keys())
        .filter(|k| **k <= upto)
        .copied()
        .filter(|k| a.get(k) != b.get(k))
        .min()
}

fn field_apart(
    a: Option<&Vec<(String, String, u64)>>,
    b: Option<&Vec<(String, String, u64)>>,
) -> Option<(String, String)> {
    let (a, b) = (a?, b?);
    let theirs: BTreeMap<(&str, &str), u64> = b
        .iter()
        .map(|(m, f, h)| ((m.as_str(), f.as_str()), *h))
        .collect();
    let mine: BTreeMap<(&str, &str), u64> = a
        .iter()
        .map(|(m, f, h)| ((m.as_str(), f.as_str()), *h))
        .collect();
    let apart: Vec<(&str, &str)> = mine
        .keys()
        .chain(theirs.keys())
        .filter(|k| mine.get(*k) != theirs.get(*k))
        .copied()
        .collect();
    let first = (apart.iter().find(|(_, f)| f.contains(".pages."))).or_else(|| apart.first())?;
    Some((first.0.to_string(), first.1.to_string()))
}

/// #553: the kind of the first occurrence row one of two steps' `made` holds and the other
/// doesn't, list by list.
fn kind_apart(a: Option<&Value>, b: Option<&Value>) -> Option<Value> {
    let lists = |m: Option<&Value>| m.and_then(|m| m["occurrences"].as_object()).cloned();
    let (a, b) = (lists(a).unwrap_or_default(), lists(b).unwrap_or_default());
    let rows = |m: &Map<String, Value>, k: &str| m.get(k).and_then(Value::as_array).cloned();
    for name in a.keys().chain(b.keys()) {
        let (x, y) = (
            rows(&a, name).unwrap_or_default(),
            rows(&b, name).unwrap_or_default(),
        );
        let only =
            (x.iter().find(|r| !y.contains(r))).or_else(|| y.iter().find(|r| !x.contains(r)));
        if let Some(r) = only {
            return Some(r["kind"].clone());
        }
    }
    None
}

/// The first step at which two tracks differ, by the entries' times.
fn track_apart(a: &[Value], b: &[Value], len: i64) -> Option<i64> {
    let key = |e: &Value| json!([e["t"], e["player"], e["seq"], e["control"], e["value"]]);
    let n = a.len().min(b.len());
    let at = (0..n)
        .find(|i| key(&a[*i]) != key(&b[*i]))
        .or((a.len() != b.len()).then_some(n))?;
    let t = |e: Option<&Value>| e.and_then(|e| e["t"].as_i64()).unwrap_or(i64::MAX);
    Some(t(a.get(at)).min(t(b.get(at))) / len)
}

/// net.rollback with a window above 0. It gives the last held-back run and the report.
pub fn rollback<S: Stepper>(
    cfg: &Config,
    card: &Card,
    ask: &Ask,
    make: &mut dyn FnMut(u8) -> Result<S, Value>,
) -> Result<(Played<S>, Value), Value> {
    // Every confirmed step's full-state hash, not only every `hash_every`.
    let every = Config {
        hash_every: 1,
        ..cfg.clone()
    };
    let quiet = Ask {
        faults: crate::checks::on_time(ask),
        shows: Vec::new(),
        ..ask.clone()
    };
    // #277: a copy a seeded leave killed stops where it was killed, in either run.
    let gone = crate::checks::killed(ask);
    let mut on_time = play(&every, card, &quiet, make)?;
    let base = left(&mut on_time);
    // The schedule the ask gives, or the design's own: 8 seeded ones that hold each frame back by
    // up to the window, and one that holds every frame exactly the window.
    let given = ask.faults.held.is_some() || !ask.faults.deliver.is_empty();
    let schedules: Vec<(Value, Faults)> = if given {
        let named = match ask.faults.held {
            Some(Held::UpTo(n)) => json!({"up_to": n}),
            Some(Held::Exactly(n)) => json!({"exactly": n}),
            None => json!({}),
        };
        let mut named = named;
        if !ask.faults.deliver.is_empty() {
            let d: Vec<Value> = ask
                .faults
                .deliver
                .iter()
                .map(|d| json!({"player": d.player, "step": d.step, "to": d.to, "at": d.at}))
                .collect();
            named["deliver"] = json!(d);
        }
        vec![(named, ask.faults.clone())]
    } else {
        let seeded = (1..=8).map(|i| {
            let seed = mix(ask.faults.seed, i);
            let faults = Faults {
                seed,
                held: Some(Held::UpTo(cfg.window)),
                ..ask.faults.clone()
            };
            (json!({"seed": seed, "up_to": cfg.window}), faults)
        });
        let exact = Faults {
            held: Some(Held::Exactly(cfg.window)),
            ..ask.faults.clone()
        };
        seeded
            .chain([(json!({"exactly": cfg.window}), exact)])
            .collect()
    };
    let mut failures = Vec::new();
    let mut runs = Vec::new();
    let mut first_run = None;
    for (name, faults) in schedules {
        let mut held = play(
            &every,
            card,
            &Ask {
                faults,
                ..ask.clone()
            },
            make,
        )?;
        let got = left(&mut held);
        let mut fail = |copy: u8, step: Option<i64>, more: Option<Value>, what: String| {
            let mut f = json!({"schedule": name, "copy": copy, "step": step, "what": what});
            for (k, v) in more
                .as_ref()
                .and_then(Value::as_object)
                .into_iter()
                .flatten()
            {
                f[k] = v.clone();
            }
            failures.push(f);
        };
        for ((c, a), b) in held.copies.iter().zip(&got).zip(&base) {
            let me = c.me;
            if gone.contains(&me) {
                continue;
            }
            if let Some(f) = c.report().get("fault").filter(|f| !f.is_null()) {
                fail(
                    me,
                    f["step"].as_i64(),
                    None,
                    format!("copy {me}'s match ended faulted: net.fault {f}"),
                );
            }
            if let Some((at, to)) = c.rolled().iter().find(|(at, to)| at - to > cfg.window) {
                fail(
                    me,
                    Some(*to),
                    None,
                    format!(
                        "copy {me} rolled back from step {at} to {to}, past its window of {}",
                        cfg.window
                    ),
                );
            }
            if let Some(step) = first_apart(&a.hashes, &b.hashes) {
                let what = format!(
                    "copy {me}'s full-state hash at match step {step} isn't the on-time run's"
                );
                match field_apart(a.parts.get(&step), b.parts.get(&step)) {
                    Some((module, field)) => {
                        let page = field
                            .rsplit_once(".pages.")
                            .and_then(|(_, n)| n.parse::<u32>().ok());
                        let named = match page {
                            Some(n) => format!("{what}: its page map entry for page {n} differs"),
                            None => format!("{what}: {module} field {field} differs"),
                        };
                        let mut more = json!({"field": field});
                        if let Some(n) = page {
                            more["page"] = json!(n);
                        }
                        fail(me, Some(step), Some(more), named);
                    }
                    None => fail(me, Some(step), None, what),
                }
            }
            if let Some(step) = first_apart(&a.made, &b.made) {
                // #553: an occurrence the copy keeps or lacks there is named by its kind.
                match kind_apart(a.made.get(&step), b.made.get(&step)) {
                    Some(kind) => {
                        let named = kind.as_str().unwrap_or("unnamed");
                        let what = format!("copy {me} keeps another {named} occurrence at step {step} than the on-time run");
                        fail(me, Some(step), Some(json!({"kind": kind})), what);
                    }
                    None => fail(me, Some(step), None, format!("copy {me} keeps an occurrence, a step hash or a checkpoint at step {step} that the on-time run doesn't")),
                }
            }
            if let Some(step) = track_apart(&a.track, &b.track, cfg.step()) {
                fail(me, Some(step), None, format!("copy {me} records another merged track than the on-time run from match step {step}"));
            }
            if a.end != b.end || a.ran < b.ran {
                let ended = |e: Option<End>| e.map_or("running", End::name);
                fail(me, Some(a.ran), None, format!("copy {me} ran {} steps and ended {}, where the on-time run ran {} and ended {}", a.ran, ended(a.end), b.ran, ended(b.end)));
            }
        }
        let mut run = name;
        run["rollbacks"] = json!(held
            .copies
            .iter()
            .map(|c| c.rolled().len())
            .collect::<Vec<_>>());
        runs.push(run);
        if first_run.is_none() {
            first_run = Some(held);
        }
    }
    let first = failures.iter().filter_map(|f| f["step"].as_i64()).min();
    let verdict = if failures.is_empty() { "PASS" } else { "FAIL" };
    let report = json!({"kind": "net.rollback", "verdict": verdict, "failures": failures,
                        "first_step": first, "window": cfg.window, "schedules": runs});
    Ok((first_run.expect("a schedule"), report))
}

/// One measured run: each frame's CPU time by canvas module, and each step's own.
pub struct Measured {
    /// Per frame: the live match step with its checkpoints, then the window restored and
    /// stepped again, each by module, in ns.
    frames: Vec<(BTreeMap<String, u64>, BTreeMap<String, u64>)>,
    /// #280: per frame, the part of the live step its checkpoints took, in ns.
    kept: Vec<u64>,
}

fn add(to: &mut BTreeMap<String, u64>, timed: Vec<(String, u64)>) {
    for (m, ns) in timed {
        *to.entry(m).or_default() += ns;
    }
}

/// Steps one stepper through the recorded track's `steps` match steps; after each, with a window
/// of `w`, it restores the checkpoint `w` steps back and steps them again, as a rollback of the
/// full window each frame would.
fn measure<S: Stepper>(
    s: &mut S,
    track: &[Value],
    steps: i64,
    len: i64,
    w: i64,
) -> Result<Measured, Value> {
    if w > 0 {
        s.hold(w as usize + 1);
    }
    let mut at = 0;
    let (mut frames, mut kept) = (Vec::new(), Vec::new());
    s.timed();
    for k in 0..steps {
        let mut live = BTreeMap::new();
        if w > 0 {
            s.keep(k);
        }
        let checkpoints = s.timed();
        kept.push(checkpoints.iter().map(|(_, ns)| ns).sum());
        add(&mut live, checkpoints);
        while let Some(e) = track
            .get(at)
            .filter(|e| e["t"].as_i64().is_some_and(|t| t < (k + 1) * len))
        {
            s.enter(e)?;
            at += 1;
        }
        s.run(k, (k + 1) * len)?;
        add(&mut live, s.timed());
        let mut again = BTreeMap::new();
        if w > 0 && k + 1 >= w {
            let from = k + 1 - w;
            // The entries from `from` on are dropped with the steps and join again as they run.
            s.back(from, from * len)?;
            let redo: Vec<&Value> = track
                .iter()
                .filter(|e| {
                    e["t"]
                        .as_i64()
                        .is_some_and(|t| t >= from * len && t < (k + 1) * len)
                })
                .collect();
            let mut i = 0;
            for j in from..=k {
                s.keep(j);
                while let Some(e) = redo
                    .get(i)
                    .filter(|e| e["t"].as_i64().is_some_and(|t| t < (j + 1) * len))
                {
                    s.enter(e)?;
                    i += 1;
                }
                s.run(j, (j + 1) * len)?;
            }
            add(&mut again, s.timed());
        }
        frames.push((live, again));
    }
    Ok(Measured { frames, kept })
}

fn total(m: &BTreeMap<String, u64>) -> u64 {
    m.values().sum()
}

/// The largest window, 0 to 16, whose every frame fits `frame_ns`, estimated from a run measured
/// with a window of `w`: each frame's live step with its checkpoints, and its restore's time a
/// step of window, or in lockstep about the step's own time; 0 when only lockstep fits. The
/// planted report (`net_budget_window_without_checkpoints`) takes each frame's match step cost
/// without its checkpoints for both.
pub fn largest(m: &Measured, w: i64, frame_ns: f64, from_step: bool) -> i64 {
    let fits = |n: i64| {
        m.frames.iter().zip(&m.kept).all(|((l, a), kept)| {
            let (live, per) = if from_step {
                let step = total(l).saturating_sub(*kept) as f64;
                (step, step)
            } else if w > 0 {
                (total(l) as f64, total(a) as f64 / w as f64)
            } else {
                (total(l) as f64, total(l) as f64)
            };
            live + per * n as f64 <= frame_ns
        })
    };
    (0..=MOST).rev().find(|n| fits(*n)).unwrap_or(0)
}

/// #280: the host's web part of net.budget: given `{track, steps, len, window, frame_ms,
/// from_step}`, the part the web player measured in headless Chrome, as [`part`] gives it.
pub type Web<'a> = &'a mut dyn FnMut(&Value) -> Result<Value, Value>;

/// One host's part of net.budget: a warm-up run, then five of the match's stepping on `track`,
/// each frame the live match step with its checkpoints and, with a window, the full window
/// restored and stepped again; the five-run rule over each run's worst frame, and the largest
/// window that fits. The app runs it here and the web player in headless Chrome.
pub fn part<S: Stepper>(
    track: &[Value],
    steps: i64,
    len: i64,
    w: i64,
    frame_ms: f64,
    from_step: bool,
    make: &mut dyn FnMut() -> Result<S, Value>,
) -> Result<Value, Value> {
    let ms = |ns: u64| ns as f64 / 1e6;
    measure(&mut make()?, track, steps, len, w)?;
    let mut runs = Vec::new();
    let mut worst: Option<(f64, i64, BTreeMap<String, u64>)> = None;
    let mut busiest: Option<(i64, f64)> = None;
    let mut reported = MOST;
    for _ in 0..5 {
        let m = measure(&mut make()?, track, steps, len, w)?;
        // The window every one of the five runs fits.
        reported = reported.min(largest(&m, w, frame_ms * 1e6, from_step));
        let frame = |(l, a): &(BTreeMap<String, u64>, BTreeMap<String, u64>)| total(l) + total(a);
        let Some((k, f)) = m.frames.iter().enumerate().max_by_key(|(_, f)| frame(f)) else {
            return Ok(json!({"verdict": "INCONCLUSIVE", "failures": [],
                "blocked": [{"what": "no match step was timed"}], "frame_ms": frame_ms}));
        };
        let (step_ms, window_ms) = (ms(total(&f.0)), ms(total(&f.1)));
        // #553: the rollback checkpoints that frame's live match step took, 0 in lockstep.
        let checkpoint_ms = ms(m.kept.get(k).copied().unwrap_or(0));
        runs.push(json!({"step": k, "step_ms": step_ms, "window_ms": window_ms, "checkpoint_ms": checkpoint_ms}));
        let sum = step_ms + window_ms;
        if worst.as_ref().is_none_or(|(x, _, _)| sum > *x) {
            let mut both = f.0.clone();
            for (name, ns) in &f.1 {
                *both.entry(name.clone()).or_default() += ns;
            }
            worst = Some((sum, k as i64, both));
        }
        if let Some((k, l)) = m
            .frames
            .iter()
            .enumerate()
            .max_by_key(|(_, (l, _))| total(l))
        {
            if busiest.is_none_or(|(_, b)| ms(total(&l.0)) > b) {
                busiest = Some((k as i64, ms(total(&l.0))));
            }
        }
    }
    let (worst_ms, worst_step, modules) = worst.expect("five runs");
    // The five-run rule: within on all five passes, over on all five by more than the margin (the
    // larger of 5% and the five runs' spread) fails, and anything else is INCONCLUSIVE.
    let sums: Vec<f64> = runs
        .iter()
        .map(|r| r["step_ms"].as_f64().unwrap_or(0.0) + r["window_ms"].as_f64().unwrap_or(0.0))
        .collect();
    let (lo, hi) = sums
        .iter()
        .fold((f64::MAX, 0f64), |(a, b), x| (a.min(*x), b.max(*x)));
    let margin = (0.05 * frame_ms).max(hi - lo);
    let verdict = if sums.iter().all(|x| *x <= frame_ms) {
        "PASS"
    } else if sums.iter().all(|x| *x > frame_ms + margin) {
        "FAIL"
    } else {
        "INCONCLUSIVE"
    };
    let costliest = modules
        .iter()
        .max_by_key(|(_, ns)| **ns)
        .map(|(m, _)| m.clone());
    let named = costliest.as_deref().unwrap_or("none");
    let what = match w {
        0 => format!("match step {worst_step} took {worst_ms:.3} ms, past the class's {frame_ms} ms frame time; {named} costs most"),
        _ => format!("the frame at match step {worst_step} took {worst_ms:.3} ms with its window of {w} restored and stepped again, past the class's {frame_ms} ms frame time; {named} costs most"),
    };
    let failure = (verdict == "FAIL")
        .then(|| json!({"step": worst_step, "ms": worst_ms, "module": costliest, "what": what}));
    let by_module: Map<String, Value> = modules
        .iter()
        .map(|(m, ns)| (m.clone(), json!(ms(*ns))))
        .collect();
    Ok(json!({"verdict": verdict, "failure": failure, "runs": runs,
        "worst": {"step": worst_step, "ms": worst_ms, "modules": by_module, "module": costliest},
        "busiest": busiest.map(|(step, ms)| json!({"step": step, "ms": ms})),
        "largest": reported}))
}

/// net.budget: five runs of the match's stepping, each frame the live match step with its
/// checkpoints and, with a window, the full window restored and stepped again with a checkpoint at
/// each re-run step; the five-run rule over each run's worst frame.
pub fn budget<S: Stepper>(
    cfg: &Config,
    card: &Card,
    ask: &Ask,
    make: &mut dyn FnMut(u8) -> Result<S, Value>,
    frame_ms: f64,
    on: &[String],
    web: Option<Web<'_>>,
) -> Result<(Played<S>, Value), Value> {
    let quiet = Ask {
        faults: Faults::default(),
        shows: Vec::new(),
        ..ask.clone()
    };
    let played = play(cfg, card, &quiet, make)?;
    let Some(first) = played.copies.first() else {
        return Err(json!({"what": "the match has no copy"}));
    };
    if let Some(f) = first
        .report()
        .get("fault")
        .filter(|f| !f.is_null())
        .cloned()
    {
        let me = first.me;
        let r = json!({"kind": "net.budget", "verdict": "FAIL", "failures": [{"copy": me, "step": f["step"], "fault": f,
            "what": format!("copy {me}'s match ended faulted: net.fault {f}")}], "runs": [], "frame_ms": frame_ms});
        return Ok((played, r));
    }
    let track = first.record()["track"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    let (len, steps, w) = (cfg.step(), first.ran(), cfg.window);
    // The snapshot bytes the rings write a second, from a straight run that keeps them.
    let mut bytes = Map::new();
    if w > 0 {
        let mut plain = make(1)?;
        plain.hold(w as usize + 1);
        let mut at = 0;
        for k in 0..steps {
            plain.keep(k);
            while let Some(e) = track
                .get(at)
                .filter(|e| e["t"].as_i64().is_some_and(|t| t < (k + 1) * len))
            {
                plain.enter(e)?;
                at += 1;
            }
            plain.run(k, (k + 1) * len)?;
        }
        // The checkpoint after the last step takes that step's pages: one a match step.
        plain.keep(steps);
        let seconds = steps as f64 / cfg.step_rate as f64;
        for (m, b) in plain.written() {
            bytes.insert(m, json!((b as f64 / seconds).round()));
        }
    }
    let from_step = ask.planted == crate::Planted::ReportsFromStep;
    let mut parts = Map::new();
    // The app's part, unless the check measures the web's alone.
    if on.iter().any(|h| h == "app") || web.is_none() {
        let app = part(&track, steps, len, w, frame_ms, from_step, &mut || make(1))?;
        if app.get("runs").is_none() {
            let mut r = app;
            r["kind"] = json!("net.budget");
            return Ok((played, r));
        }
        parts.insert("app".into(), app);
    }
    // #280: the web part, where the host plays it in the web player: the same stretch of the
    // same track, measured there.
    let mut unrun = None;
    if let (Some(web), true) = (web, on.iter().any(|h| h == "web")) {
        let ask = json!({"track": track, "steps": steps, "len": len, "window": w,
                         "frame_ms": frame_ms, "from_step": from_step});
        match web(&ask) {
            Ok(part) => {
                parts.insert("web".into(), part);
            }
            Err(why) => unrun = Some(why),
        }
    }
    let mut failures = Vec::new();
    let mut windows = Map::new();
    let mut blocked = Vec::new();
    let mut inconclusive = Vec::new();
    for host in on {
        let Some(p) = parts.get(host) else {
            let what = match &unrun {
                Some(why) => format!("net.budget's {host} part didn't run: {why}"),
                None => format!("net.budget's {host} part hasn't run"),
            };
            blocked.push(json!({"host": host, "ask": "Run net.budget's web part in the web player in headless Chrome on the reference Mac.",
                "what": what}));
            continue;
        };
        if p.get("runs").is_none() {
            inconclusive.push(json!({"host": host, "what": p["blocked"]}));
            continue;
        }
        let reported = p["largest"].as_i64().unwrap_or(0);
        windows.insert(host.clone(), json!(reported));
        let named = p["worst"]["module"].as_str().unwrap_or("none").to_string();
        match p["verdict"].as_str() {
            Some("FAIL") => {
                let mut f = p["failure"].clone();
                f["host"] = json!(host);
                f["what"] = json!(format!("on {host}: {}", f["what"].as_str().unwrap_or("")));
                failures.push(f);
            }
            Some("INCONCLUSIVE") => inconclusive.push(json!({"host": host,
                "what": "the five runs neither all fit nor all miss the frame time"})),
            _ => {}
        }
        // A piece declares at most the window each host it plays on reports (#280).
        if w > reported {
            let fit = match reported {
                0 => "only lockstep fits there".to_string(),
                n => format!("its largest window that fits is {n}"),
            };
            failures.push(json!({"host": host, "declared": w, "reported": reported, "module": p["worst"]["module"],
                "what": format!("net item {} declares window {w}, past {host}'s reported window of {reported}: {fit} within the class's {frame_ms} ms frame CPU; {named} costs most", cfg.item)}));
        }
    }
    let lockstep: Vec<&String> = windows
        .iter()
        .filter(|(_, n)| n.as_i64() == Some(0))
        .map(|(h, _)| h)
        .collect();
    let verdict = if !failures.is_empty() {
        "FAIL"
    } else if !blocked.is_empty() {
        "BLOCKED"
    } else if !inconclusive.is_empty() {
        "INCONCLUSIVE"
    } else {
        "PASS"
    };
    // The report's runs and worst frame are the first host's in `on` that ran: the app's, or the
    // web's alone.
    let none = json!({});
    let first = on
        .iter()
        .chain(["app".to_string()].iter())
        .find_map(|h| parts.get(h).filter(|p| p.get("runs").is_some()))
        .unwrap_or(&none);
    let mut out = json!({"kind": "net.budget", "verdict": verdict, "failures": failures, "blocked": blocked, "inconclusive": inconclusive,
        "frame_ms": frame_ms, "window": w, "runs": first["runs"], "worst": first["worst"], "busiest": first["busiest"],
        "windows": windows, "lockstep": lockstep, "parts": parts, "snapshot_bytes_per_s": bytes});
    if w == 0 {
        // Lockstep keeps no rollback ring.
        out["rollback_snapshot_bytes"] = json!(0);
    }
    Ok((played, out))
}
