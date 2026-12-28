//! A library's fixtures and the calls that read them (canvas primitives: Logic: linked libraries,
//! Pack; #190): a library links only once its fixtures pass on this core, each run once per
//! library hash and module version as a piece of its own with logic.determinism's comparisons; a
//! pack version's check runs each library's subset check and fixtures; `query` answers deep_query's
//! row for a logic item; and a claim that a library is right counts its fixtures only when an
//! installed pack ships them.

use std::rc::Rc;

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use deep_canvas_sandbox::check::{self, Limits};
use serde_json::{json, Map, Value};

use crate::bad;
use crate::links::{self, Lib, Pack};
use crate::piece::Piece;
use crate::Logic;

/// The bytes a piece carries as asset `sha`, or the build's first-party packs do (#416).
pub(crate) fn stored(piece_v: &Value, sha: &str) -> Option<Vec<u8>> {
    let held = piece_v.get("assets").and_then(|a| a.get(sha));
    B64.decode(held.or(crate::first_party::assets().get(sha))?.as_str()?)
        .ok()
}

/// Two array elements equal by value: numbers by their f64, so an expected `1` matches an f64
/// write's `1.0`, and vectors element by element.
fn same(a: Option<&Value>, b: Option<&Value>) -> bool {
    match (a, b) {
        (Some(Value::Number(x)), Some(Value::Number(y))) => x.as_f64() == y.as_f64(),
        (Some(Value::Array(x)), Some(Value::Array(y))) => {
            x.len() == y.len() && x.iter().zip(y).all(|(x, y)| same(Some(x), Some(y)))
        }
        (a, b) => a == b,
    }
}

pub(crate) fn expected(expect: &Value) -> Vec<(i64, &Map<String, Value>)> {
    let mut steps: Vec<_> = deep_canvas::document::entries_in(expect.get("arrays"))
        .filter_map(|(k, v)| Some((k.parse().ok()?, v.as_object()?)))
        .collect();
    steps.sort_by_key(|s| s.0);
    steps
}

pub(crate) fn items_of(fixture: &Value, item: Value) -> Map<String, Value> {
    let beside = fixture.get("items").and_then(Value::as_object);
    let mut items = beside.cloned().unwrap_or_default();
    items.insert("fixture".into(), item);
    items
}

pub(crate) fn deep_hashes(bake: &Value) -> Map<String, Value> {
    let kept = bake["checkpoints"]["fixture"].as_array();
    (kept.into_iter().flatten())
        .map(|c| (c["step"].to_string(), c["deep_hash"].clone()))
        .collect()
}

/// One fixture's first difference from what it expects, as a refusal names it.
pub(crate) fn differs(
    (role, label): (&str, &str),
    fixture: &str,
    expect: &Value,
    bake: &Value,
) -> Option<Value> {
    let steps = expected(expect);
    let ran = bake["steps"].as_array().cloned().unwrap_or_default();
    for (step, arrays) in steps {
        let at = ran.iter().find(|s| s["step"] == json!(step));
        for (name, want) in arrays {
            let got = at.map_or(&Value::Null, |s| &s["arrays"][format!("fixture.{name}")]);
            let (w, g) = (
                want.as_array().cloned().unwrap_or_default(),
                got.as_array().cloned().unwrap_or_default(),
            );
            if let Some(index) = (0..w.len().max(g.len())).find(|i| !same(w.get(*i), g.get(*i))) {
                let mut r = json!({"rule": "fixture", "what": format!("{label}'s fixture {fixture} expects {name}[{index}] {} at step {step}; the run gives {}", w.get(index).unwrap_or(&Value::Null), g.get(index).unwrap_or(&Value::Null)),
                    "fixture": fixture, "step": step, "array": name, "index": index, "expected": w.get(index), "actual": g.get(index)});
                r[role] = json!(label);
                return Some(r);
            }
        }
    }
    let hashes = &bake["checkpoints"]["fixture"];
    for (step, want) in deep_canvas::document::entries_in(expect.get("deep_hashes")) {
        let got = hashes
            .as_array()
            .into_iter()
            .flatten()
            .find(|c| c["step"].as_i64().map(|k| k.to_string()).as_deref() == Some(step.as_str()))
            .map(|c| &c["deep_hash"]);
        if got != Some(want) {
            let mut r = json!({"rule": "fixture", "what": format!("{label}'s fixture {fixture} expects full-state hash {want} at step {step}"),
                "fixture": fixture, "step": step.parse::<i64>().ok(), "field": "deep_hash"});
            r[role] = json!(label);
            return Some(r);
        }
    }
    None
}

impl Logic {
    /// Runs every fixture of each library the piece's items link that hasn't run on this core yet,
    /// and records them in the items' receipts; the first library whose fixtures fail, or that
    /// ships none, refuses its item.
    pub(crate) fn fixtures(&mut self, piece_v: &Value, piece: &mut Piece) -> Result<(), Value> {
        for item in &mut piece.items {
            for l in 0..item.libraries.len() {
                let lib = &item.libraries[l];
                // An interface's fixture runs on the library under test (#416).
                if self.under_test.as_deref() == Some(lib.hash.as_str()) {
                    continue;
                }
                let refused = |refusals| json!({"ok": false, "code": "link_refused", "item": item.id, "refusals": refusals});
                // Its interfaces' fixtures first: they run on it as the library under test, so its
                // own fixtures' runs find them done.
                let interfaces = self.verify_interfaces(piece_v, lib).map_err(refused)?;
                let records = self.verify(piece_v, lib).map_err(refused)?;
                item.fixtures.insert(lib.hash.clone(), records);
                item.interfaces.insert(lib.hash.clone(), interfaces);
            }
        }
        Ok(())
    }

    /// A library's fixture records, run here once per hash and fixture set: `ran` is true only
    /// at the run.
    fn verify(&mut self, piece_v: &Value, lib: &Lib) -> Result<Value, Vec<Value>> {
        // A fixture's item links what `lib` links: the library and what its needs reach, each by
        // hash with the exports its pack lists. Those key it, not which packs carry them (#190:
        // once per library hash).
        let packs = links::packs(piece_v).ok_or_else(|| vec![bad("packs")])?;
        let linked = links::resolve(
            &[(lib.label.clone(), lib.hash.clone())],
            &packs,
            &|sha| stored(piece_v, sha),
            &self.planted,
        )?;
        let key = json!([
            lib.fixtures,
            linked
                .iter()
                .map(|l| json!([l.label, l.hash, l.exports]))
                .collect::<Vec<_>>()
        ])
        .to_string();
        if let Some(done) = self.settled(&key) {
            return done;
        }
        // A fixture item links its own library: its run doesn't wait on itself.
        if self.verifying.contains(&key) {
            return Ok(json!([]));
        }
        if lib.fixtures.is_empty() {
            return Err(vec![
                json!({"rule": "fixture", "what": format!("{} ships no fixture: a library links only once its fixtures pass", lib.label), "library": lib.label}),
            ]);
        }
        self.verifying.insert(key.clone());
        let out = self.run_fixtures(piece_v, lib);
        self.verifying.remove(&key);
        match out {
            Ok(records) => {
                self.verified.insert(key, Ok(records.clone()));
                Ok(records)
            }
            // A refusal that turns on what the piece carries (a missing fixture, a fixture item
            // the check refuses) isn't the fixtures' verdict, so it isn't kept.
            Err((refusals, verdict)) => {
                if verdict {
                    self.verified.insert(key, Err(refusals.clone()));
                }
                Err(refusals)
            }
        }
    }

    pub(crate) fn settled(&self, key: &str) -> Option<Result<Value, Vec<Value>>> {
        let mut done = self.verified.get(key)?.clone();
        for f in done.iter_mut().filter_map(Value::as_array_mut).flatten() {
            f["ran"] = json!(false);
        }
        Some(done)
    }

    /// Runs `lib`'s fixtures, or refuses: with `true` when a fixture's own run failed, `false`
    /// when the piece didn't let it run.
    fn run_fixtures(&mut self, piece_v: &Value, lib: &Lib) -> Result<Value, (Vec<Value>, bool)> {
        // The piece's assets, and the first-party packs' it doesn't carry (#416, #981).
        let mut assets = crate::first_party::assets().clone();
        assets.extend(
            piece_v
                .get("assets")
                .and_then(Value::as_object)
                .cloned()
                .unwrap_or_default(),
        );
        let assets = Value::Object(assets);
        let mut records = Vec::new();
        for id in &lib.fixtures {
            let missing = || {
                vec![
                    json!({"rule": "fixture", "what": format!("{}'s fixture {id} isn't a fixture the piece carries", lib.label), "library": lib.label, "fixture": id}),
                ]
            };
            let fixture: Value = assets
                .get(id)
                .and_then(Value::as_str)
                .and_then(|b| B64.decode(b).ok())
                .filter(|b| deep_canvas_sandbox::rewrite::hash(b) == *id)
                .and_then(|b| serde_json::from_slice(&b).ok())
                .ok_or_else(|| (missing(), false))?;
            // The fixture's other items beside its own, such as a lane graph's floor paths (#981).
            let item = fixture.get("item").cloned().unwrap_or(Value::Null);
            let items = items_of(&fixture, item);
            let piece = json!({"seed": 0, "packs": piece_v.get("packs").cloned().unwrap_or(json!([])),
                "items": items, "assets": assets});
            let started = web_time::Instant::now();
            let line = json!({"call": "bake", "piece": piece, "track": fixture.get("track").cloned().unwrap_or(json!([])),
                "steps": fixture.get("steps").cloned().unwrap_or(json!(1))});
            let (bake, det) = self.fixture_runs(line).map_err(|r| {
                let refusals = r["refusals"]
                    .as_array()
                    .cloned()
                    .unwrap_or_else(|| vec![r.clone()]);
                (refusals, false)
            })?;
            let det = det.map_err(|r| (vec![r], false))?;
            let ns = started.elapsed().as_nanos() as u64;
            if let Some(r) = differs(
                ("library", &lib.label),
                id,
                fixture.get("expect").unwrap_or(&Value::Null),
                &bake,
            ) {
                return Err((vec![r], true));
            }
            if det["verdict"] != json!("PASS") {
                return Err((
                    vec![
                        json!({"rule": "fixture", "what": format!("{}'s fixture {id} fails logic.determinism", lib.label), "library": lib.label, "fixture": id, "failures": det["failures"]}),
                    ],
                    true,
                ));
            }
            let deep = deep_hashes(&bake);
            records.push(json!({"fixture": id, "verdict": "PASS", "ran": true, "ns": ns, "deep_hashes": deep}));
        }
        Ok(Value::Array(records))
    }

    /// A fixture's bake and its logic.determinism run, sampled at time 0, both of the one check
    /// of its piece (#3612): the check's or the bake's refusal, else the bake and the run's reply.
    pub(crate) fn fixture_runs(
        &mut self,
        mut line: Value,
    ) -> Result<(Value, Result<Value, Value>), Value> {
        let piece = Rc::new(self.check(&line)?);
        let bake = self.bake(piece.clone(), &line)?;
        line["at_times"] = json!([0.0]);
        let det = match self.planted.fixture_checks_piece_twice {
            true => self
                .check(&line)
                .and_then(|p| self.determinism(Rc::new(p), &line)),
            false => self.determinism(piece, &line),
        };
        Ok((bake, det))
    }

    pub(crate) fn fixture(&mut self, line: &Value) -> Result<Value, Value> {
        let fixture = line
            .get("fixture")
            .filter(|f| f.is_object())
            .ok_or_else(|| bad("fixture"))?;
        let name = fixture
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let mut piece = json!({"seed": 0, "items": {"fixture": fixture.get("item").cloned().unwrap_or(Value::Null)},
            "assets": line.get("assets").cloned().unwrap_or_else(|| json!({}))});
        if let Some(c) = fixture.get("controls") {
            piece["controls"] = c.clone();
        }
        let bake = json!({"call": "bake", "piece": piece, "track": fixture.get("track").cloned().unwrap_or_else(|| json!([])),
            "steps": fixture.get("steps").cloned().unwrap_or_else(|| json!(1))});
        let (bake, det) = self.fixture_runs(bake)?;
        let det = det?;
        let failures: Vec<Value> = differs(
            ("example", "the example"),
            name,
            fixture.get("expect").unwrap_or(&Value::Null),
            &bake,
        )
        .into_iter()
        .collect();
        let pass = failures.is_empty() && det["verdict"] == "PASS";
        Ok(
            json!({"ok": true, "kind": "fixture", "fixture": name, "verdict": if pass { "PASS" } else { "FAIL" },
                "failures": failures, "determinism": {"verdict": det["verdict"], "failures": det["failures"]}}),
        )
    }

    /// deep_query's row for each logic item: its program, its rewritten hash and its libraries.
    pub(crate) fn query(&mut self, line: &Value) -> Result<Value, Value> {
        let piece = self.check(line)?;
        let items: Map<String, Value> = piece
            .items
            .iter()
            .map(|i| {
                let libs: Vec<Value> = i.libraries.iter().map(|l| json!({"name": l.label, "hash": l.hash})).collect();
                let source = line["piece"]["items"][&i.id]["params"]["source"].clone();
                let receipts = crate::provenance::receipts_of(&i.program);
                (i.id.clone(), json!({"kind": "logic@1", "program": i.program, "hash": i.hash, "libraries": libs, "source": source, "receipts": receipts}))
            })
            .collect();
        Ok(json!({"ok": true, "items": items}))
    }

    /// Checks a pack's version: each library against the one subset, its `lib:` imports and the
    /// conventions' imported memory aside, then its fixtures, each linked against this pack.
    pub(crate) fn pack_check(&mut self, line: &Value) -> Result<Value, Value> {
        let pack_v = line.get("pack").ok_or_else(|| bad("pack"))?;
        let pack = Pack::parse(pack_v).ok_or_else(|| bad("pack"))?;
        let assets = line
            .get("assets")
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();
        let piece_v = json!({"packs": [pack_v], "assets": assets});
        let refused = |refusals: Vec<Value>| json!({"ok": false, "code": "pack_refused", "pack": pack.id, "refusals": refusals});
        let mut subset = Vec::new();
        for (label, e) in &pack.libs {
            let bytes = assets
                .get(&e.asset)
                .and_then(Value::as_str)
                .and_then(|b| B64.decode(b).ok());
            let Some(bytes) = bytes.filter(|b| deep_canvas_sandbox::rewrite::hash(b) == e.asset)
            else {
                subset.push(json!({"rule": "asset", "what": format!("the pack's {label} isn't at {}", e.asset), "library": label, "asset": e.asset}));
                continue;
            };
            if self.planted.pack_check_skips_library_subset {
                continue;
            }
            let mut found: Vec<Value> = match check::check(&bytes, &Limits::default()) {
                Ok(()) => Vec::new(),
                Err(r) => r
                    .iter()
                    .filter(|r| !linkable(r))
                    .map(|r| r.to_json())
                    .collect(),
            };
            // The check validates only a program it found nothing in, and a library's own imports
            // always are something: validate it under the subset here.
            if found.is_empty() {
                if let Err(e) =
                    wasmparser::Validator::new_with_features(check::SUBSET).validate_all(&bytes)
                {
                    found.push(json!({"rule": "valid", "what": format!("{label} isn't valid under the one subset: {e}")}));
                }
            }
            subset.extend(found.into_iter().map(|mut v| {
                v["library"] = json!(label);
                v
            }));
        }
        if !subset.is_empty() {
            return Err(refused(subset));
        }
        // #416: each interface keeps its digest, ships fixtures and a planted library, and each
        // planted library fails one of its fixtures, before any library claims it.
        let mut interfaces = Vec::new();
        for iface in pack.interfaces.values() {
            let judged = self
                .judge_interface(&piece_v, iface, &pack)
                .map_err(refused)?;
            let mut entry = json!({"name": iface.name, "label": iface.label, "digest": iface.digest, "judged": judged});
            // #1255: its kind kit, each planted twin raising the rule it names.
            if !iface.twins.is_empty() {
                entry["kit"] = self.kit(&piece_v, iface, &pack).map_err(refused)?;
            }
            interfaces.push(entry);
        }
        let mut libraries = Vec::new();
        let reach: Vec<Pack> = std::iter::once(pack.clone())
            .chain(crate::first_party::parsed().iter().map(|p| {
                let mut p = p.clone();
                p.libs.retain(|label, _| !pack.libs.contains_key(label));
                p
            }))
            .collect();
        for (label, e) in &pack.libs {
            let lib = links::resolve(
                &[(label.clone(), e.asset.clone())],
                &reach,
                &|sha| stored(&piece_v, sha),
                &self.planted,
            )
            .map_err(refused)?
            .into_iter()
            .find(|l| l.label == *label)
            .ok_or_else(|| bad("pack"))?;
            let implemented = self.verify_interfaces(&piece_v, &lib).map_err(refused)?;
            let records = self.verify(&piece_v, &lib).map_err(refused)?;
            libraries.push(
                json!({"name": label, "hash": lib.hash, "pack": pack.id, "fixtures": records, "interfaces": implemented}),
            );
        }
        let programs = self.admit_programs(pack_v, &assets).map_err(refused)?;
        Ok(
            json!({"ok": true, "pack": pack.id, "installed": true, "libraries": libraries, "interfaces": interfaces, "programs": programs}),
        )
    }

    /// The claim that a library is right, decided from its fixtures: an agent's own pack binds
    /// only the agent's own claims, so its fixtures alone leave the claim INCONCLUSIVE with one ask.
    pub(crate) fn claim(&mut self, line: &Value) -> Result<Value, Value> {
        let piece_v = line.get("piece").ok_or_else(|| bad("piece"))?;
        let label = line
            .get("library")
            .and_then(Value::as_str)
            .ok_or_else(|| bad("library"))?;
        let packs = links::packs(piece_v).ok_or_else(|| bad("packs"))?;
        // An installed pack's copy first: its fixtures count for every claim.
        let entry = packs
            .iter()
            .filter_map(|p| p.libs.get(label).map(|e| (p.agent, e.asset.clone())))
            .min_by_key(|(agent, _)| *agent)
            .map(|(_, asset)| asset)
            .ok_or_else(|| bad("library"))?;
        let lib = links::resolve(
            &[(label.into(), entry)],
            &packs,
            &|sha| stored(piece_v, sha),
            &self.planted,
        )
        .map_err(|r| json!({"ok": false, "code": "link_refused", "refusals": r}))?
        .into_iter()
        .find(|l| l.label == label)
        .ok_or_else(|| bad("library"))?;
        // #416: the claim that the library implements an interface rests on that interface.
        if let Some(name) = line.get("interface") {
            let name = name.as_str().ok_or_else(|| bad("interface"))?;
            return Ok(self.claim_interface(piece_v, &packs, &lib, name));
        }
        Ok(match self.verify(piece_v, &lib) {
            Err(r) => json!({"ok": true, "verdict": "FAIL", "asks": [], "refusals": r}),
            Ok(_) if lib.agent => {
                json!({"ok": true, "verdict": "INCONCLUSIVE", "asks": [{"kind": "approval", "library": label,
                "why": format!("{label}'s only proof is fixtures the working agent wrote for its own library, in {}: they bind only its own claims until you approve the pack", lib.pack)}]})
            }
            Ok(_) => json!({"ok": true, "verdict": "PASS", "asks": []}),
        })
    }
}

/// A refusal a relocatable library carries by design: a `lib:` function import, or the
/// conventions' imported memory.
fn linkable(r: &check::Refusal) -> bool {
    match &r.import {
        Some((module, name)) => {
            module.starts_with("lib:") || (module == "env" && name == "__linear_memory")
        }
        None => false,
    }
}
