//! The canvas conformance kit (issue #138; technical design: How we know version 0 works, the
//! Canvas modules bullet and the parity suite; canvas primitives: Patch, Migration, Carried
//! state, Net: rollback, What holds a document to its rules).
//!
//! `{"call": "kit"}` proves each canvas module alone, headless, against its own fixtures and the
//! core's: every part below runs its cases and judges each from what it saw, and a part's
//! verdict comes from its cases, never from its exit status. A part runs every case it declares
//! or fails the module (`short_run`); a case that never reached a kind, field or module it
//! declares is INVALID; a probe a backend can't make is BLOCKED there, and a case no backend
//! proved fails the module (`unproved`). Every comparison of two outputs runs its planted-mismatch
//! twin, and one whose twin passes is INVALID. Nothing here runs per frame, and nothing a
//! shipped frame does reads the kit.
//!
//! Parts: `fixtures`, `clean_rebuild`, `patch_fuzz`, `read_set`, `order`, `schedule`,
//! `repair_loop`, `carried_state`, `late_entry`, `time_order`, `contribution`, `catalog` and
//! `migration`, each in its own file. Goldens, decisions, the manifest and the comparator are in
//! `goldens`, `manifest` and `compare`.

mod carried;
pub mod catalog;
pub mod compare;
mod engine;
mod export;
mod fixtures;
mod fuzz;
pub mod goldens;
mod gpu;
pub mod history;
pub(crate) mod instance;
mod interface;
mod laws;
pub mod lease;
pub mod ledger;
pub mod manifest;
mod migration;
pub mod modules;
mod order;
mod readers;
mod repair;
mod restart;
#[cfg(feature = "test-seq")]
mod seq;
mod time_order;
pub mod trial;
pub mod waits;

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

use deep_canvas::grammar::Seeded;
use deep_canvas::registry::{CacheEntry, Registrar, Sealed};
use serde_json::{json, Map, Value};

use crate::hub::{Hub, Planted};
use crate::{optional, with};

/// The kit's parts, in the order it runs them.
pub const PARTS: [&str; 13] = [
    "fixtures",
    "clean_rebuild",
    "patch_fuzz",
    "read_set",
    "order",
    "schedule",
    "repair_loop",
    "carried_state",
    "late_entry",
    "time_order",
    "contribution",
    "catalog",
    "migration",
];

/// The parts an interface adds (#185): `bit`, a bit implementation against its reference, and
/// `behavior`, an interface's behavior part on its implementation.
pub const INTERFACE_PARTS: [&str; 2] = ["bit", "behavior"];

/// sandbox@1's own part (#238): its fixtures on this host's engine, against the reference's results.
pub const SANDBOX_PART: &str = "sandbox";

/// The parts a module that fills `control@1` adds (#308): each of that registry's kit rules run
/// on every control kind the module fills.
pub const CONTROL_PARTS: [&str; 5] = ["replay", "read_region", "keyboard", "input", "edges"];

/// The part a module that declares registries adds (#200): each kit rule isolated by a planted
/// wrong entry that breaks it alone.
pub const REGISTRY_PART: &str = "registries";

/// The part a module whose fixtures hold its kinds' items runs (#1801): every field of those
/// items that names another item or an asset is one its kind declares, so `refs_to` lists it.
pub const REFERENCES_PART: &str = "references";

fn every_part() -> impl Iterator<Item = &'static str> {
    PARTS
        .into_iter()
        .chain(INTERFACE_PARTS)
        .chain([
            REGISTRY_PART,
            REFERENCES_PART,
            SANDBOX_PART,
            laws::PART,
            restart::PART,
        ])
        .chain(CONTROL_PARTS)
}

/// The kit parts a canvas module's interface lists: every part, `bit` and `references`; an
/// interface with a behavior part lists it too.
pub fn interface_parts() -> Vec<String> {
    PARTS
        .iter()
        .chain(&INTERFACE_PARTS[..1])
        .chain(&[REFERENCES_PART])
        .map(|p| p.to_string())
        .collect()
}

/// The backends a case can run on: Vello CPU, wgpu's noop backend and the GPU.
pub const BACKENDS: [&str; 3] = ["vello_cpu", "noop", "gpu"];

pub fn backend(c: &Map<String, Value>) -> Option<String> {
    let b = c.get("backend")?.as_str()?;
    BACKENDS.contains(&b).then(|| b.to_string())
}

/// The issue's sizes.
pub const SEQUENCES: u32 = 10_000;
pub const PARAM_SETS: u32 = 1_000;
pub const SHUFFLED_ORDERS: usize = 8;
pub const SEEDED_TIMES: usize = 100;
/// The net module's default rollback window, in steps (Net: rollback).
pub const ROLLBACK_WINDOW: i64 = 8;
const FRAME: i64 = 705_600_000 / 60;

/// One `kit` call.
#[derive(Clone, Debug)]
pub struct KitCall {
    pub modules: Option<Vec<String>>,
    pub parts: Option<Vec<String>>,
    pub backends: Vec<String>,
    pub seed: u64,
    pub sequences: u32,
    pub param_sets: u32,
    pub patch_seed: Option<u64>,
    pub replay: Option<PathBuf>,
    pub corpus: PathBuf,
    pub ledger: Option<PathBuf>,
    /// #501: the registries whose own kit runs instead of the modules' (`export.target@1`).
    pub registries: Option<Vec<String>>,
    /// #458: planted-fault twins, by fixture name, each `{path, value}`: the run judges only these
    /// fixtures, each with its twin's value set at the path in its document.
    pub twins: Map<String, Value>,
    pub fixtures: Option<Vec<String>>,
    pub store: Option<PathBuf>,
    pub kept: Option<Value>,
    #[cfg(feature = "test-seq")]
    pub seq: Option<Map<String, Value>>,
}

#[cfg(not(feature = "test-seq"))]
pub const CALLS: &[&str] = &["kit"];
#[cfg(feature = "test-seq")]
pub const CALLS: &[&str] = &[
    "kit",
    "seq_job",
    "seq_read",
    "seq_check",
    "seq_export",
    "seq_show",
];

pub fn call(c: &Map<String, Value>) -> Option<crate::hub::Call> {
    KitCall::parse(c).map(Box::new).map(crate::hub::Call::Kit)
}

impl KitCall {
    /// Reads a `kit` call; `None` for an unknown part, backend or field.
    pub fn parse(c: &Map<String, Value>) -> Option<KitCall> {
        #[cfg(feature = "test-seq")]
        if c.get("call").and_then(Value::as_str) != Some("kit") {
            let bare = Map::from_iter([("call".to_string(), json!("kit"))]);
            return Some(KitCall {
                seq: Some(c.clone()),
                ..KitCall::parse(&bare)?
            });
        }
        let known = [
            "call",
            "modules",
            "parts",
            "backends",
            "seed",
            "sequences",
            "param_sets",
            "patch_seed",
            "replay",
            "corpus",
            "ledger",
            "registries",
            "twins",
            "fixtures",
            "store",
            "kept",
        ];
        if c.keys().any(|k| !known.contains(&k.as_str())) {
            return None;
        }
        let list = |k: &str| optional(c.get(k), |v| crate::strings(Some(v)));
        let parts = list("parts")?;
        if parts
            .iter()
            .flatten()
            .any(|x| !every_part().any(|p| p == x))
        {
            return None;
        }
        let backends = list("backends")?.unwrap_or_else(|| vec!["vello_cpu".into(), "noop".into()]);
        if backends.is_empty() || backends.iter().any(|b| !BACKENDS.contains(&b.as_str())) {
            return None;
        }
        let n = |k: &str, default: u64| c.get(k).map_or(Some(default), Value::as_u64);
        let path = |k: &str| optional(c.get(k), |v| Some(PathBuf::from(v.as_str()?)));
        Some(KitCall {
            modules: list("modules")?,
            parts,
            backends,
            seed: n("seed", 138)?,
            sequences: u32::try_from(n("sequences", u64::from(SEQUENCES))?).ok()?,
            param_sets: u32::try_from(n("param_sets", u64::from(PARAM_SETS))?).ok()?,
            patch_seed: optional(c.get("patch_seed"), Value::as_u64)?,
            replay: path("replay")?,
            // The committed migration corpus, unless the call names another folder.
            corpus: path("corpus")?
                .unwrap_or_else(|| concat!(env!("CARGO_MANIFEST_DIR"), "/kit-corpus").into()),
            ledger: path("ledger")?,
            registries: list("registries")?,
            twins: match c.get("twins") {
                None => Map::new(),
                Some(t) => t.as_object()?.clone(),
            },
            fixtures: list("fixtures")?,
            store: path("store")?,
            kept: c.get("kept").cloned(),
            #[cfg(feature = "test-seq")]
            seq: None,
        })
    }

    fn runs(&self, part: &str) -> bool {
        self.parts
            .as_ref()
            .is_none_or(|p| p.iter().any(|x| x == part))
    }
}

/// A verdict, ranked: FAIL above INVALID above BLOCKED above PASS.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Verdict {
    Pass,
    Inconclusive,
    Blocked,
    Invalid,
    Fail,
}

impl Verdict {
    pub fn name(self) -> &'static str {
        match self {
            Verdict::Pass => "PASS",
            Verdict::Inconclusive => "INCONCLUSIVE",
            Verdict::Blocked => "BLOCKED",
            Verdict::Invalid => "INVALID",
            Verdict::Fail => "FAIL",
        }
    }
}

/// One case a part ran: its verdict and what it recorded.
#[derive(Clone, Debug)]
pub struct Case {
    pub verdict: Verdict,
    pub fields: Map<String, Value>,
}

impl Case {
    pub fn new(name: impl Into<String>, verdict: Verdict) -> Case {
        let mut fields = Map::new();
        fields.insert("case".into(), json!(name.into()));
        Case { verdict, fields }
    }

    /// Records a field.
    pub fn with(mut self, key: &str, value: Value) -> Case {
        self.fields.insert(key.into(), value);
        self
    }

    pub fn set(&mut self, key: &str, value: Value) {
        self.fields.insert(key.into(), value);
    }

    /// Fails (or makes INVALID, or BLOCKED) with a failure, keeping the worst verdict.
    pub fn fail(&mut self, verdict: Verdict, failure: Value) {
        if verdict >= self.verdict || !self.fields.contains_key("failure") {
            self.fields.insert("failure".into(), failure);
        }
        self.verdict = self.verdict.max(verdict);
    }

    fn fail_in(&mut self, listed: &mut Vec<Value>, verdict: Verdict, failure: Value) {
        self.fail(verdict, failure.clone());
        listed.push(failure);
    }

    fn twin(&mut self, failed: bool, module: &str, part: &str, listed: &mut Vec<Value>) {
        let verdict = if failed { "FAIL" } else { "PASS" };
        self.set("twin", json!({"verdict": verdict}));
        if !failed {
            let fl = failure("twin_passed", module, part, json!({"case": self.name()}));
            self.fail_in(listed, Verdict::Invalid, fl);
        }
    }

    pub fn name(&self) -> &str {
        self.fields
            .get("case")
            .and_then(Value::as_str)
            .unwrap_or("")
    }

    fn to_json(&self) -> Value {
        let mut out = self.fields.clone();
        out.insert("verdict".into(), json!(self.verdict.name()));
        Value::Object(out)
    }
}

/// What a part returns: its declared count, its cases, the failures its cases didn't carry and
/// whatever else it records.
#[derive(Debug)]
pub struct PartRun {
    pub declared: u64,
    pub cases: Vec<Case>,
    pub failures: Vec<Value>,
    pub extra: Map<String, Value>,
}

impl PartRun {
    pub fn new(declared: u64) -> PartRun {
        PartRun {
            declared,
            cases: Vec::new(),
            failures: Vec::new(),
            extra: Map::new(),
        }
    }

    fn of(cases: Vec<Case>, failures: Vec<Value>) -> PartRun {
        let declared = cases.len() as u64;
        PartRun {
            cases,
            failures,
            ..PartRun::new(declared)
        }
    }
}

/// A failure, as the report lists it: its code, its module and part, and its fields.
pub fn failure(code: &str, module: &str, part: &str, fields: Value) -> Value {
    let named = json!({"code": code, "module": module, "part": part});
    with(named, fields)
}

fn unlisted_memory_kinds(shapes: &Registrar, module: &str) -> Vec<Value> {
    let prefix = format!("{module}.");
    let held = deep_canvas::gauge::all()
        .into_iter()
        .filter(|g| g.name.starts_with(&prefix));
    let held = held.filter(|g| g.read().1 > 0);
    let unlisted = held.filter(|g| shapes.cache_entry(g.name).is_none_or(CacheEntry::on_disk));
    let fields = |g: &deep_canvas::gauge::Gauge| json!({"kind": g.name, "bytes": g.read().1});
    unlisted
        .map(|g| failure("manifest_entry_missing", module, "fixtures", fields(g)))
        .collect()
}

fn read_json(path: &Path) -> Option<Value> {
    serde_json::from_slice(&std::fs::read(path).ok()?).ok()
}

fn stepping_ops(sealed: &Sealed) -> BTreeSet<String> {
    let steps = sealed.ops.iter().filter(|o| o.op.step.is_some());
    steps.map(|o| o.key.clone()).collect()
}

/// A seed for one draw, from the kit's seed, a name and an index: replayable, and another seed,
/// name or index gives another.
pub fn derive(seed: u64, name: &str, k: u64) -> u64 {
    let mut h = deep_canvas::schedule::Hasher::v1("kit-seed");
    h.int(seed as i64).text(name).int(k as i64);
    let key = h.finish();
    u64::from_le_bytes(key.0[..8].try_into().expect("8 bytes")) >> 11
}

/// A small seeded generator (SplitMix64): one draw sequence per seed.
#[derive(Clone, Debug)]
pub struct Rng(Seeded);

impl Rng {
    pub fn new(seed: u64) -> Rng {
        Rng(Seeded::new(seed ^ 0x9e37_79b9_7f4a_7c15))
    }

    pub fn next(&mut self) -> u64 {
        self.0.next_u64()
    }

    /// A draw in `0..n`.
    pub fn below(&mut self, n: usize) -> usize {
        if n == 0 {
            0
        } else {
            (self.next() % n as u64) as usize
        }
    }

    pub fn chance(&mut self, percent: u64) -> bool {
        self.next() % 100 < percent
    }

    /// A draw in `[lo, hi]`.
    pub fn range(&mut self, lo: f64, hi: f64) -> f64 {
        lo + (hi - lo) * self.0.unit()
    }

    pub fn pick<'a, T>(&mut self, list: &'a [T]) -> Option<&'a T> {
        if list.is_empty() {
            None
        } else {
            Some(&list[self.below(list.len())])
        }
    }
}

/// One module the kit proves: a sealed canvas module, or `core` for the core's own fixtures.
pub struct Subject {
    pub name: String,
    pub version: String,
    pub digest: String,
}

impl<'a> Hub<'a> {
    /// The canvas modules the kit proves, in name order: `core`, then each module the build
    /// holds.
    fn subjects(&self) -> Vec<Subject> {
        let sealed = &self.startup.sealed;
        let mut out = vec![Subject {
            name: "core".into(),
            version: deep_canvas::registry::CORE_VERSION.into(),
            digest: sealed.set_digest.clone(),
        }];
        for m in &sealed.modules {
            out.push(Subject {
                name: m.name.clone(),
                version: m.version.to_string(),
                digest: m.digest.clone(),
            });
        }
        out
    }

    /// `{"call": "kit"}`: every part over every module asked for.
    pub fn kit(&mut self, call: &KitCall) -> Value {
        if let Some(registries) = &call.registries {
            return self.registry_kit(registries);
        }
        #[cfg(feature = "test-seq")]
        if let Some(seq) = &call.seq {
            return seq::answer(self, seq);
        }
        if let Some(kept) = &call.kept {
            let store = restart::store_of(self, call);
            return restart::side(self, kept, &store);
        }
        let gpu = call.backends.iter().any(|b| b == "gpu");
        let planted = self.scenario.module_planted.clone();
        waits::plant(planted.as_deref());
        let lease = gpu.then(|| lease::kit(planted.as_deref()));
        let mut manifest = manifest::Manifest::of(self);
        if !call.twins.is_empty() {
            manifest.fixtures.retain_mut(|f| {
                let twin = call.twins.get(&f.name);
                if let Some(doc) = twin.and_then(|t| fixtures::twinned(&f.document, t)) {
                    f.document = doc;
                }
                twin.is_some()
            });
        }
        let held = |n: &Vec<String>| manifest.fixtures.iter().any(|f| n.contains(&f.name));
        if let Some(named) = call.fixtures.as_ref().filter(|n| held(n)) {
            manifest.fixtures.retain(|f| named.contains(&f.name));
        }
        let mut modules = Vec::new();
        let mut corpus_files: Vec<String> = Vec::new();
        let mut criteria: BTreeMap<String, &'static str> = BTreeMap::new();
        let mut overall = Verdict::Pass;
        let mut ledger = Map::new();
        for subject in self.subjects() {
            if call
                .modules
                .as_ref()
                .is_some_and(|m| !m.contains(&subject.name))
            {
                continue;
            }
            let mut ctx = Ctx {
                call,
                module: &subject.name,
                manifest: &manifest,
                corpus: Vec::new(),
                interface: None,
                criteria: BTreeMap::new(),
            };
            let mut parts = Vec::new();
            let mut module_failures: Vec<Value> = Vec::new();
            let mut verdict = Verdict::Pass;
            for part in every_part() {
                if !call.runs(part) {
                    continue;
                }
                let Some(run) = self.run_part(part, &mut ctx) else {
                    continue;
                };
                let (value, part_verdict, failures) = judge_part(&subject.name, part, run);
                verdict = verdict.max(part_verdict);
                module_failures.extend(failures);
                parts.push((part, value, part_verdict));
            }
            let sealed = &self.startup.sealed.modules;
            if let Some(m) = sealed.iter().find(|m| m.name == subject.name) {
                module_failures.extend(unlisted_memory_kinds(&m.shapes, &subject.name));
            }
            if !module_failures.is_empty() {
                verdict = Verdict::Fail;
            }
            // A module none of whose parts ran passes nothing.
            if parts.is_empty() {
                verdict = Verdict::Invalid;
            }
            corpus_files.extend(ctx.corpus.iter().cloned());
            for (k, v) in &ctx.criteria {
                let e = criteria.entry(k.clone()).or_insert(v);
                if *v == "open" {
                    *e = "open";
                }
            }
            overall = overall.max(verdict);
            let mut m = json!({
                "module": subject.name, "version": subject.version, "digest": subject.digest,
                "verdict": verdict.name(),
                "parts": parts.iter().map(|(_, v, _)| v.clone()).collect::<Vec<_>>(),
                "failures": module_failures,
            });
            if let Some(iface) = &ctx.interface {
                m["interface"] = iface.clone();
            }
            ledger.insert(
                subject.name.clone(),
                json!({
                    "version": subject.version, "digest": subject.digest, "verdict": verdict.name(),
                    "parts": parts.iter().map(|(p, _, v)| (p.to_string(), json!(v.name()))).collect::<Map<_, _>>(),
                }),
            );
            modules.push(m);
        }
        // A call that matched no module ran nothing: it passes nothing and writes no ledger.
        if modules.is_empty() {
            overall = Verdict::Invalid;
        }
        // Nor does a run over some parts only: its PASS would seal a module the others never ran on.
        let whole = !modules.is_empty() && call.parts.is_none() && call.twins.is_empty();
        if let Some(path) = call.ledger.as_ref().filter(|_| whole) {
            if let Some(dir) = path.parent() {
                let _ = std::fs::create_dir_all(dir);
            }
            let text = serde_json::to_string_pretty(&Value::Object(ledger)).unwrap_or_default();
            let text = format!("{text}\n");
            // Written only when it changed: a newer ledger makes cargo rebuild the binary that
            // embeds it (build.rs), even with the same bytes.
            if std::fs::read_to_string(path).ok().as_deref() != Some(text.as_str()) {
                let _ = std::fs::write(path, text);
            }
        }
        // The lease is let go once the reply that names it is made.
        json!({
            "verdict": overall.name(),
            "seed": call.seed,
            "backends": call.backends,
            "lease": lease.as_ref().map_or(json!({"gpu": false}), lease::GpuLease::reply),
            "modules": modules,
            "corpus": corpus_files,
            "criteria": criteria,
        })
    }

    /// One part over one module, or `None` when the module has nothing it tests.
    fn run_part(&mut self, part: &str, ctx: &mut Ctx<'_>) -> Option<PartRun> {
        match part {
            "fixtures" => fixtures::run(self, ctx),
            "clean_rebuild" => history::clean_rebuild(self, ctx),
            "patch_fuzz" => fuzz::patch_fuzz(self, ctx),
            "read_set" => order::read_set(self, ctx),
            "order" => order::order(self, ctx),
            "schedule" => order::schedule(self, ctx),
            "repair_loop" => repair::run(self, ctx),
            "carried_state" => carried::carried_state(self, ctx),
            "late_entry" => carried::late_entry(self, ctx),
            "time_order" => time_order::run(self, ctx),
            "contribution" => order::contribution(self, ctx),
            "catalog" => catalog::run(self, ctx),
            "migration" => migration::run(self, ctx),
            "bit" => interface::bit(self, ctx),
            "behavior" if ctx.module == "physics" => crate::physics::kit::behavior(),
            "behavior" => interface::behavior(self, ctx),
            REGISTRY_PART => self.registries_part(ctx.module),
            REFERENCES_PART => fixtures::references(self, ctx),
            SANDBOX_PART => sandbox_part(ctx.module),
            laws::PART => laws::run(self, ctx),
            restart::PART => restart::run(self, ctx),
            _ if CONTROL_PARTS.contains(&part) => self.control_part(part, ctx.module),
            _ => None,
        }
    }

    /// A `control@1` part (#308): the registry's kit rule named `part` on each control kind
    /// `module` fills, a case per kind, failing with the kind's name and why.
    fn control_part(&self, part: &str, module: &str) -> Option<PartRun> {
        let reg = self.startup.sealed.registry("control@1")?;
        let rule = reg.def.kit.iter().find(|k| k.rule == part)?;
        let mine: Vec<_> = reg.entries.iter().filter(|e| e.module == module).collect();
        if mine.is_empty() {
            return None;
        }
        let mut run = PartRun::new(mine.len() as u64);
        for e in mine {
            let mut case = Case::new(format!("{part}:{}", e.name), Verdict::Pass);
            if let Err(why) = (rule.test)(&e.value) {
                case.fail(
                    Verdict::Fail,
                    failure("kit_rule", module, part, json!({"registry": reg.def.name, "entry": e.name, "rule": part, "what": why})),
                );
            }
            run.cases.push(case);
        }
        Some(run)
    }

    /// The registries part (#200): for each registry the module declares, each kit rule must
    /// have a planted wrong entry that breaks that rule alone and fails with its message; a rule
    /// no planted entry isolates fails, naming the registry and the rule.
    fn registries_part(&self, module: &str) -> Option<PartRun> {
        let regs: Vec<_> = self
            .startup
            .sealed
            .registries
            .iter()
            .filter(|r| r.owner == module)
            .collect();
        if regs.is_empty() {
            return None;
        }
        let mut run = PartRun::new(regs.iter().map(|r| r.def.kit.len() as u64).sum());
        for r in regs {
            let open = deep_canvas::registry::lists::unisolated(&r.def);
            for k in &r.def.kit {
                let name = format!("{} {}", r.def.name, k.rule);
                let case = if open.contains(&k.rule) {
                    Case::new(name, Verdict::Fail).with(
                        "failure",
                        failure(
                            "rule_not_isolated",
                            module,
                            REGISTRY_PART,
                            json!({"registry": r.def.name, "rule": k.rule,
                                   "what": format!("no planted entry of `{}` breaks `{}` alone", r.def.name, k.rule)}),
                        ),
                    )
                } else {
                    Case::new(name, Verdict::Pass)
                };
                run.cases.push(case);
            }
        }
        Some(run)
    }

    /// Whether the scenario plants this wrong program.
    pub fn planted(&self, p: Planted) -> bool {
        self.scenario.planted == Some(p)
    }
}

/// sandbox@1's kit part (#238), on the sandbox module alone: each of the interface's fixtures on
/// this build's engine, a case each, with the fixture's result against the reference's.
fn sandbox_part(module: &str) -> Option<PartRun> {
    if module != "sandbox" {
        return None;
    }
    let kit = deep_sandbox_wasmtime::service::Sandbox::default().kit();
    let cases = kit["cases"].as_array().cloned().unwrap_or_default();
    let mut run = PartRun::new(cases.len() as u64);
    for c in cases {
        let Value::Object(mut fields) = c else {
            continue;
        };
        let verdict = match fields.remove("verdict").as_ref().and_then(Value::as_str) {
            Some("PASS") => Verdict::Pass,
            _ => Verdict::Fail,
        };
        run.cases.push(Case { verdict, fields });
    }
    run.failures = kit["failures"].as_array().cloned().unwrap_or_default();
    Some(run)
}

/// What every part reads of the run: the call, the module, the manifest, and what the parts
/// leave for the report.
pub struct Ctx<'c> {
    pub call: &'c KitCall,
    pub module: &'c str,
    pub manifest: &'c manifest::Manifest,
    /// Crash-corpus files written.
    pub corpus: Vec<String>,
    /// `{"truth", "missing"}`, from the fixtures part.
    pub interface: Option<Value>,
    /// Criterion ID → `proved | open`, from the fixtures' sidecars.
    pub criteria: BTreeMap<String, &'static str>,
}

impl<'c> Ctx<'c> {
    fn documents(&self, sealed: &Sealed) -> Vec<&'c manifest::Entry> {
        let mut out = self.manifest.of_module(self.module);
        out.retain(|f| catalog::accepted(sealed, f));
        out
    }
}

/// A part's report entry, its verdict and the module failures it raises: `short_run` when it ran
/// fewer cases than it declares or declares none, `failed_case` when one of its cases failed, and
/// `unproved` for a case BLOCKED on every backend it ran on.
fn judge_part(module: &str, part: &str, run: PartRun) -> (Value, Verdict, Vec<Value>) {
    let ran = run.cases.len() as u64;
    // A case BLOCKED on a backend that can't make its probe, and proved on another, is proved.
    let proved_elsewhere = |c: &Case| {
        c.verdict == Verdict::Blocked
            && c.fields.contains_key("backend")
            && run.cases.iter().any(|o| {
                o.name() == c.name()
                    && o.fields.get("backend") != c.fields.get("backend")
                    && o.fields.contains_key("backend")
                    && matches!(o.verdict, Verdict::Pass | Verdict::Inconclusive)
            })
    };
    let mut verdict = run
        .cases
        .iter()
        .filter(|c| !proved_elsewhere(c))
        .map(|c| c.verdict)
        .max()
        .unwrap_or(Verdict::Pass);
    let mut module_failures = Vec::new();
    if ran < run.declared || run.declared == 0 {
        module_failures.push(failure(
            "short_run",
            module,
            part,
            json!({"declared": run.declared, "ran": ran}),
        ));
        verdict = Verdict::Fail;
    }
    if let Some(c) = run.cases.iter().find(|c| c.verdict == Verdict::Fail) {
        module_failures.push(failure(
            "failed_case",
            module,
            part,
            json!({"case": c.name()}),
        ));
    }
    // A case no backend proved: BLOCKED on every backend it ran on.
    let mut by_case: BTreeMap<&str, (bool, Option<&str>)> = BTreeMap::new();
    for c in &run.cases {
        if !c.fields.contains_key("backend") {
            continue;
        }
        let e = by_case.entry(c.name()).or_insert((false, None));
        if c.verdict == Verdict::Blocked {
            if e.1.is_none() {
                e.1 = c.fields.get("probe").and_then(Value::as_str);
            }
        } else {
            e.0 = true;
        }
    }
    for (case, (proved, probe)) in by_case {
        if !proved {
            module_failures.push(failure(
                "unproved",
                module,
                part,
                json!({"case": case, "probe": probe.unwrap_or("pixels")}),
            ));
            verdict = Verdict::Fail;
        }
    }
    if !run.failures.is_empty() {
        verdict = verdict.max(Verdict::Fail);
    }
    let mut out = json!({
        "part": part,
        "verdict": verdict.name(),
        "declared": run.declared,
        "ran": ran,
        "exit": 0,
        "cases": run.cases.iter().map(Case::to_json).collect::<Vec<_>>(),
        "failures": run.failures,
    });
    for (k, v) in run.extra {
        out[k] = v;
    }
    (out, verdict, module_failures)
}
