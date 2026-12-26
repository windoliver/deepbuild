//! Between-step services (canvas primitives: Logic: between-step services; #213): questions a
//! logic item asks a first-party canvas module between its steps, such as the physics module's
//! `physics.cast@1`. Step k writes its requests at `services_at`; right after it, before any
//! checkpoint or step k + 1, the module hands each service its requests in order and writes the
//! answers into the item's result region, so the program reads them one step after it asked and
//! seeking equals playing. A count past `max_per_step` traps `services`, and each answered request
//! charges its `fuel_per_request` to step k + 1. The logic module only reads the registry
//! `logic.service@1`: the host binds each entry's native answer, so this crate names no module.

use std::fmt;
use std::rc::Rc;
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::Arc;

use deep_canvas::columns::baked::Arrays;
use deep_sandbox_wasmtime::{Import, Runner};

use serde_json::{json, Map, Value};

use crate::piece::{align8, clash, h64, refusal, Item, PAGE};

/// A service's answers to `requests` (each `request` bytes) for the step at `t` flicks: each
/// request's result, `result` bytes, in order; Err names why it couldn't answer.
pub type Answer = Rc<dyn Fn(i64, &[u8]) -> Result<Vec<u8>, String>>;

pub type Seeing = Rc<dyn Fn(i64, &[u8], &Arrays) -> Result<Vec<u8>, String>>;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Kind {
    pub fuel: i64,
    pub most: u32,
}

pub trait Frozen: Send + Sync {
    fn freeze(&self, t: i64);
    fn query(&self, asker: usize, request: &[u8]) -> Vec<u8>;
    fn hashes(&self) -> Value;
}

/// A between-step service as the host binds it: its entry in `logic.service@1` and its answer.
#[derive(Clone)]
pub struct Service {
    pub name: String,
    pub request: u32,
    pub result: u32,
    pub max_per_step: u32,
    pub fuel_per_request: i64,
    pub answer: Answer,
    pub frozen: Option<Arc<dyn Frozen>>,
    pub seeing: Option<Seeing>,
    pub kinds: &'static [Kind],
}

impl fmt::Debug for Service {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "Service({})", self.name)
    }
}

/// A service an item asks, with its own cap, and where its part of the services region starts.
/// The part: a u32 count, 4 zero bytes and `max` requests, then, 8-aligned, a u32 count, 4 zero
/// bytes and `max` results.
#[derive(Clone, Debug)]
pub struct Asked {
    pub service: Service,
    pub max: u32,
    pub at: u32,
}

impl Asked {
    /// The request count's offset in the services region; the requests follow 8 bytes on.
    pub fn requests(&self) -> u32 {
        self.at
    }
    /// The result count's offset in the services region; the results follow 8 bytes on.
    pub fn results(&self) -> u32 {
        align8(self.at + 8 + self.max * self.service.request)
    }
    fn end(&self) -> u32 {
        align8(self.results() + 8 + self.max * self.service.result)
    }
}

#[derive(Clone, Debug)]
pub struct Synced {
    pub service: Service,
    pub max: u32,
    pub calls: Arc<AtomicU32>,
    pub ns: Arc<AtomicU64>,
}

impl Synced {
    pub(crate) fn import(&self, asker: usize) -> Import {
        let Some(frozen) = self.service.frozen.clone() else {
            unreachable!("an in-step service is frozen")
        };
        let (max, calls, ns) = (self.max, self.calls.clone(), self.ns.clone());
        Import {
            module: self.service.name.clone(),
            fuel: self.service.fuel_per_request,
            request: self.service.request,
            result: self.service.result,
            answer: Arc::new(move |asked: &[u8]| {
                if calls.fetch_add(1, Ordering::Relaxed) >= max {
                    return None;
                }
                let started = web_time::Instant::now();
                let out = frozen.query(asker, asked);
                ns.fetch_add(
                    (started.elapsed().as_nanos() as u64).max(1),
                    Ordering::Relaxed,
                );
                Some(out)
            }),
        }
    }

    pub(crate) fn before(&self, t: i64) {
        self.calls.store(0, Ordering::Relaxed);
        self.ns.store(0, Ordering::Relaxed);
        if let Some(f) = &self.service.frozen {
            f.freeze(t);
        }
    }
}

pub(crate) fn synced(
    declared: &[(String, u32)],
    bound: &[Service],
) -> (Vec<Synced>, Vec<(String, u32)>, Vec<Value>) {
    let (mut out, mut rest, mut refused) = (Vec::new(), Vec::new(), Vec::new());
    for (name, max) in declared {
        match bound.iter().find(|s| &s.name == name && s.frozen.is_some()) {
            None => rest.push((name.clone(), *max)),
            Some(s) if *max > s.max_per_step => refused.push(refusal(
                "services",
                format!(
                    "{name}: max_per_step {max} is past the service's {}",
                    s.max_per_step
                ),
                json!({"service": name}),
            )),
            Some(s) => out.push(Synced {
                service: s.clone(),
                max: *max,
                calls: Arc::default(),
                ns: Arc::default(),
            }),
        }
    }
    (out, rest, refused)
}

pub(crate) fn over_in_step(item: &Item) -> Option<(String, u32)> {
    item.synced.iter().find_map(|s| {
        let n = s.calls.load(Ordering::Relaxed);
        (n > s.max).then(|| (s.service.name.clone(), n))
    })
}

pub(crate) fn query_ns(item: &Item) -> u64 {
    item.synced
        .iter()
        .map(|s| s.ns.load(Ordering::Relaxed))
        .sum()
}

pub(crate) fn world_hashes(item: &Item) -> Option<Value> {
    let frozen = item.synced.iter().find_map(|s| s.service.frozen.as_ref())?;
    Some(frozen.hashes())
}

/// The bytes of an item's services region.
pub(crate) fn size(item: &Item) -> u32 {
    item.services.last().map_or(0, Asked::end)
}

/// The `services` an item declares: `{name@major → {max_per_step}}`, in declaration order.
pub(crate) fn declared(v: Option<&Value>) -> Result<Vec<(String, u32)>, String> {
    let Some(v) = v else { return Ok(Vec::new()) };
    let map = v
        .as_object()
        .ok_or("services maps each service's name@major to {max_per_step}")?;
    map.iter()
        .map(|(name, s)| {
            let max = s
                .get("max_per_step")
                .and_then(Value::as_u64)
                .filter(|n| (1..=1024).contains(n))
                .ok_or_else(|| format!("{name}: max_per_step is 1 to 1,024"))?;
            Ok((name.clone(), max as u32))
        })
        .collect()
}

/// Each declared service bound to the build's own, its part placed from `services_at`: refusals
/// naming a service the build doesn't bind or a cap past the service's, and a region the program
/// doesn't export or that passes the end of memory or overlaps another.
pub(crate) fn asked(
    declared: &[(String, u32)],
    bound: &[Service],
    services_at: Option<u32>,
    memory: u64,
    regions: &mut Vec<(&str, u32, u32)>,
) -> Result<Vec<Asked>, Vec<Value>> {
    let mut out = Vec::new();
    let mut refused = Vec::new();
    let mut at = 0;
    for (name, max) in declared {
        let no = |what: String| refusal("services", what, json!({"service": name}));
        match bound.iter().find(|s| &s.name == name) {
            None => refused.push(no(format!("{name}: no service in logic.service@1 answers it in this build; only first-party canvas modules fill that registry"))),
            Some(s) if *max > s.max_per_step => refused.push(no(format!(
                "{name}: max_per_step {max} is past the service's {}",
                s.max_per_step
            ))),
            Some(s) => {
                let a = Asked {
                    service: s.clone(),
                    max: *max,
                    at,
                };
                at = a.end();
                out.push(a);
            }
        }
    }
    if out.is_empty() || !refused.is_empty() {
        return if refused.is_empty() {
            Ok(out)
        } else {
            Err(refused)
        };
    }
    let Some(start) = services_at else {
        return Err(vec![refusal(
            "region",
            "an item that asks services exports services_at, an immutable i32 global holding an address".into(),
            json!({"field": "services"}),
        )]);
    };
    let end = u64::from(start) + u64::from(at);
    if let Some(why) = clash(u64::from(start), end, memory, regions, &[]) {
        return Err(vec![refusal(
            "region",
            format!("the services region, {at} bytes at {start}, {why}"),
            json!({"region": "services"}),
        )]);
    }
    regions.push(("the services region", start, at));
    Ok(out)
}

fn u32_at(memory: &[u8], at: usize) -> u32 {
    u32::from_le_bytes(memory[at..at + 4].try_into().expect("4 bytes"))
}

/// The first service whose request count, or a kind's, passes its cap, and the count.
pub(crate) fn over(item: &Item, memory: &[u8]) -> Option<(String, u32)> {
    item.services.iter().find_map(|a| {
        let at = (item.services_at + a.requests()) as usize;
        let n = u32_at(memory, at);
        if n > a.max {
            return Some((a.service.name.clone(), n));
        }
        let mut counts = vec![0u32; a.service.kinds.len()];
        for i in 0..n as usize {
            let kind = u32_at(memory, at + 8 + i * a.service.request as usize);
            if let Some(c) = counts.get_mut(kind as usize) {
                *c += 1;
            }
        }
        let kinds = a.service.kinds.iter().zip(counts);
        kinds
            .filter(|(k, c)| *c > k.most)
            .map(|(_, c)| (a.service.name.clone(), c))
            .next()
    })
}

/// The fuel the answers after the last step charge the next: each answered request's
/// `fuel_per_request`, read from the result counts memory holds, so a seek charges as play does.
pub(crate) fn debt(item: &Item, memory: &[u8]) -> i64 {
    item.services
        .iter()
        .map(|a| {
            let n = u32_at(memory, (item.services_at + a.results()) as usize);
            if a.service.kinds.is_empty() {
                return i64::from(n) * a.service.fuel_per_request;
            }
            let from = (item.services_at + a.requests()) as usize + 8;
            (0..n as usize)
                .map(|i| {
                    let kind = u32_at(memory, from + i * a.service.request as usize);
                    let k = a.service.kinds.get(kind as usize);
                    k.map_or(a.service.fuel_per_request, |k| k.fuel)
                })
                .sum::<i64>()
        })
        .sum()
}

/// The result regions as memory holds them before a step, hashed: what logic.determinism compares.
pub(crate) fn results_hash(item: &Item, memory: &[u8]) -> u64 {
    let mut b = Vec::new();
    for a in &item.services {
        let at = (item.services_at + a.results()) as usize;
        let n = u32_at(memory, at).min(a.max) as usize;
        b.extend_from_slice(&memory[at..at + 8 + n * a.service.result as usize]);
    }
    h64(&b)
}

pub(crate) fn sees(item: &Item) -> bool {
    item.services.iter().any(|a| a.service.seeing.is_some())
}

/// Each service's answers to the requests step `k` wrote, against the state that step read (its
/// time, `k` steps of the item's length), written into its result region: the pages written and
/// the requests answered, or the service that couldn't answer and why.
pub(crate) fn serve(
    item: &Item,
    k: i64,
    runner: &mut Runner,
    seen: &Arrays,
) -> Result<(Vec<u64>, u32), (String, String)> {
    let mut pages = Vec::new();
    let mut answered = 0;
    for a in &item.services {
        let base = item.services_at as usize;
        let memory = runner.memory("memory").expect("a memory");
        let n = u32_at(memory, base + a.requests() as usize).min(a.max);
        let out = base + a.results() as usize;
        if n == 0 && u32_at(memory, out) == 0 {
            continue;
        }
        let from = base + a.requests() as usize + 8;
        let asked = memory[from..from + n as usize * a.service.request as usize].to_vec();
        let results = match &a.service.seeing {
            Some(seeing) => seeing(k * item.step, &asked, seen),
            None => (a.service.answer)(k * item.step, &asked),
        }
        .map_err(|e| (a.service.name.clone(), e))?;
        if results.len() != n as usize * a.service.result as usize {
            let what = format!(
                "it answered {} bytes for {n} requests of {} result bytes each",
                results.len(),
                a.service.result
            );
            return Err((a.service.name.clone(), what));
        }
        let answer = (runner.span_mut("memory", out..out + 8 + results.len())).expect("a memory");
        answer[..4].copy_from_slice(&n.to_le_bytes());
        answer[8..].copy_from_slice(&results);
        let last = out + 8 + results.len() - 1;
        pages.extend(out as u64 / PAGE..=last as u64 / PAGE);
        answered += n;
    }
    Ok((pages, answered))
}

/// Each service an item asks, as `deep_query` and the bake list it: its name, cap and where its
/// requests and results start in memory.
pub(crate) fn listed(item: &Item) -> Value {
    let mut out = Map::new();
    for s in &item.synced {
        out.insert(
            s.service.name.clone(),
            json!({"max_per_step": s.max, "sync": true, "request": s.service.request,
                   "result": s.service.result, "fuel_per_request": s.service.fuel_per_request}),
        );
    }
    for a in &item.services {
        out.insert(
            a.service.name.clone(),
            json!({"max_per_step": a.max, "requests_at": item.services_at + a.requests(),
                   "results_at": item.services_at + a.results(), "request": a.service.request,
                   "result": a.service.result, "fuel_per_request": a.service.fuel_per_request}),
        );
    }
    Value::Object(out)
}
