//! #544: a document's logic items, baked on an input track over the transport's span, and each
//! one's occurrence list written into the form its readers read, as `occurrences` holds a baked
//! list (`<logic ID>.occurrences`): Spawn, `start_on`, mark-set rows and drivers read a logic
//! item's rows as they read any list, from the bake, so a seek reads what playing does. #535: the
//! bake's arrays go into the form's `arrays`, which the core's column view reads.

mod plants;

use std::rc::Rc;

use deep_canvas::document::Issue;
use deep_logic::piece::Piece;
use deep_logic::world::{track_of, Entry, Record, World};
use serde_json::{json, Map, Value};

use crate::hub::Hub;

pub(crate) type Played = (Rc<Piece>, World, Vec<Entry>);

pub(crate) fn pack_program(revision: &crate::query::Revision, id: &str) -> Value {
    let hash = &revision.drawn["items"][id]["params"]["program"];
    let made = revision
        .expansions
        .iter()
        .find(|e| e.derived.contains_key(id));
    let Some(manifest) = made.and_then(|e| crate::packs::manifest_of(&e.pack)) else {
        return Value::Null;
    };
    let programs = manifest["programs"].as_object().into_iter().flatten();
    programs
        .filter(|(_, p)| &p["asset"] == hash)
        .map(|(name, _)| json!({"name": format!("{}.{name}", manifest["name"].as_str().unwrap_or_default()), "hash": hash}))
        .next()
        .unwrap_or(Value::Null)
}

/// #548's planted deep_query: its region map lays the reads out by name, not in declaration order.
pub(crate) const MAP_READS_BY_NAME: &str = "region_map_reads_by_name";

/// The logic items' lists in `form`'s `occurrences`, by name.
fn logic_lists(form: &mut Value) -> Vec<&mut Value> {
    let logic: Vec<String> = form
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter(|(_, i)| i.get("kind").and_then(Value::as_str) == Some("logic@1"))
        .map(|(id, _)| format!("{id}.occurrences"))
        .collect();
    match form.get_mut("occurrences").and_then(Value::as_object_mut) {
        Some(lists) => lists
            .iter_mut()
            .filter(|(k, _)| logic.contains(k))
            .map(|(_, v)| v)
            .collect(),
        None => Vec::new(),
    }
}

/// The planted start_on (`start_on_at_first_frame`): each logic row before a session's first
/// frame moved to it, as if a run started when a frame first read the occurrence.
pub(crate) fn from_first_frame(form: &mut Value, first: i64) {
    for list in logic_lists(form) {
        for row in list.as_array_mut().into_iter().flatten() {
            if row["t"].as_i64().is_some_and(|t| t < first) {
                row["t"] = json!(first);
            }
        }
    }
}

const TURNS_MOST: usize = 64;

fn logic_steps(form: &Value, piece: &Piece) -> usize {
    let span = deep_canvas_media::doc::time(form, form.pointer("/transport/span"))
        .unwrap_or(0)
        .max(0);
    let steps = piece
        .items
        .iter()
        .map(|i| (span + i.step - 1) / i.step.max(1));
    steps.max().unwrap_or(0) as usize
}

impl Hub<'_> {
    /// Mark set columns that read a column source, resolved and narrowed by the core's column
    /// view at `t`, as [`deep_play::logic::column_view`] resolves them.
    pub(crate) fn column_view(&self, form: &mut Value, t: i64) -> Vec<Issue> {
        deep_play::logic::column_view(&self.startup.sealed, form, t)
    }

    /// The document check's view of `form`'s readers ([`Hub::column_view`]), and #538's fit
    /// check over its copy tables, its time written to `timing` when the call asked for it.
    pub(crate) fn checked_view(
        &mut self,
        doc: &str,
        form: &mut Value,
        t: i64,
        timing: Option<&mut Map<String, Value>>,
    ) -> Vec<Issue> {
        self.keep_first_positions(doc, form);
        let mut issues = self.column_view(form, t);
        // #1928: an offset as wide as its face, and the sets a dissolve left for a hole, where
        // the build holds scene3d.
        let (sealed, planted) = (
            &self.startup.sealed,
            self.scenario.module_planted.as_deref(),
        );
        if sealed.modules.iter().any(|m| m.name == "scene3d") {
            let (outlines, fills) = (&sealed.outlines, &sealed.fills);
            issues.extend(deep_canvas_scene3d::faces::raised(
                form, outlines, fills, planted,
            ));
        }
        let pictures = deep_images::Store::split(&self.scenario.evidence);
        issues.extend(deep_canvas_marks::nine_patch::check(
            form.get("items").and_then(Value::as_object),
            |sha| {
                let hash = deep_images::hash_of(sha)?;
                deep_images::shared().size(&pictures, &hash).ok()
            },
        ));
        let (unfit, ms) = copy_fit(form);
        issues.extend(unfit);
        // #297: entry texts' widest, with a seat's number, in every locale alike.
        if let Some(map) = form.as_object() {
            let skip = planted == Some(deep_canvas_marks::entries::FIT_SKIPS_ENTRIES);
            let ty = deep_canvas_marks::scene::Type::default();
            deep_canvas_marks::entries::fit_issues(map, &ty, skip, &mut issues);
        }
        if let Some(timing) = timing {
            timing.insert("copy_fit_ms".into(), json!(ms));
        }
        issues
    }

    /// #538's planted lookup (`copy_keeps_first_position`): each copy table keeps every key's
    /// position in the order the document's first revision stored it, and a later revision's key
    /// reads the entry now at that position. Without the plant, nothing changes.
    pub(crate) fn keep_first_positions(&mut self, doc: &str, form: &mut Value) {
        if self.scenario.module_planted.as_deref()
            != Some(deep_canvas_marks::copy::KEEPS_FIRST_POSITION)
        {
            return;
        }
        let Some(copy) = form
            .pointer_mut("/data/copy")
            .and_then(Value::as_object_mut)
        else {
            return;
        };
        for (locale, tables) in copy.iter_mut() {
            for (name, t) in tables.as_object_mut().into_iter().flatten() {
                let Some(t) = t.as_object_mut() else { continue };
                let now: Vec<String> = t
                    .keys()
                    .filter(|k| k.parse::<i32>().is_ok())
                    .cloned()
                    .collect();
                let first = self
                    .first_orders
                    .entry(format!("{doc}/{locale}/{name}"))
                    .or_insert_with(|| now.clone())
                    .clone();
                let entries: Vec<Value> = now.iter().map(|k| t[k].clone()).collect();
                for (pos, k) in first.iter().enumerate() {
                    if let (Some(e), true) = (entries.get(pos), t.contains_key(k)) {
                        t.insert(k.clone(), e.clone());
                    }
                }
            }
        }
    }

    /// The arrays and lists `form`'s readers read: its logic items' (below), then its spectra's
    /// bands from the bakes kept at check (#503).
    pub(crate) fn inline_occurrences(
        &self,
        form: &mut Value,
        track: &[Value],
    ) -> Result<(), Box<Issue>> {
        let logic = self.inline_logic(form, track);
        self.inline_spectra(form);
        // #466: the lists a text's reveal emits, baked like any occurrence list.
        self.inline_reveals(form);
        self.inline_plants(form);
        logic
    }

    /// Each logic item of `form` stepped on `track` over the transport's span, its program read
    /// from the evidence store, after `form`'s worlds (shared with the web player, #172).
    fn inline_logic(&self, form: &mut Value, track: &[Value]) -> Result<(), Box<Issue>> {
        let unattended = track.is_empty() && form.get("track").is_none();
        let toured = (unattended && crate::physics::derives_inputs(form))
            .then(|| crate::tour::entries(form));
        let track = toured.as_deref().unwrap_or(track);
        self.plant_colliders(form, track)?;
        let rows = self.bake_until_rows_settle(form, track)?;
        let piece = self.logic_piece(form, track)?;
        let drops = self.scenario.module_planted.as_deref() == Some("hand_over_drops_last_range");
        // #182: the values the items' world reads take, as entries beside the track's.
        let mut track = track.to_vec();
        if let Some(p) = &piece {
            let read = self.world_reads(form, &track, p)?;
            track.extend(read);
        }
        track.extend(rows);
        let planted = self.scenario.logic_planted.unwrap_or_default();
        let compares = deep_play::logic::inline_logic(form, piece, &track, drops, planted)?;
        self.compares.borrow_mut().extend(compares);
        Ok(())
    }

    pub(crate) fn bake_until_rows_settle(
        &self,
        form: &mut Value,
        track: &[Value],
    ) -> Result<Vec<Value>, Box<Issue>> {
        let (mut rows, mut reads) = (Vec::new(), Vec::new());
        let mut most = TURNS_MOST;
        let mut turn = 0;
        while turn < most {
            turn += 1;
            let fires = deep_play::fires::any(form);
            if fires {
                if let Some(p) = self.logic_piece(form, track)? {
                    let planted = self.scenario.logic_planted.unwrap_or_default();
                    let with_rows = [track, &rows[..], &reads[..]].concat();
                    deep_play::fires::inline(form, p, &with_rows, planted)?;
                }
            }
            let planted = self.scenario.logic_planted.unwrap_or_default();
            let piece = |f: &Value| self.logic_piece(f, track);
            let with_rows = [track, &rows[..], &reads[..]].concat();
            deep_play::slowed::bake_rates(form, &with_rows, piece, planted)?;
            self.inline_worlds(form, track)?;
            let mut seen = Vec::new();
            if let Some(p) = (fires || deep_play::slowed::any(form))
                .then(|| self.logic_piece(form, track))
                .transpose()?
                .flatten()
            {
                seen = self.world_reads(form, track, &p)?;
                if !seen.is_empty() {
                    most = most.max(logic_steps(form, &p) + 2);
                }
            }
            let read = deep_logic::track::rows_read_by_logic(form);
            let settled = read == rows && seen == reads;
            (rows, reads) = (read, seen);
            if settled {
                break;
            }
        }
        Ok(rows)
    }

    /// `form`'s logic items as one piece, checked by the logic module, each program read from the
    /// evidence store, with the services this build binds (#213); none without a logic item.
    pub(crate) fn logic_piece(
        &self,
        form: &Value,
        track: &[Value],
    ) -> Result<Option<Piece>, Box<Issue>> {
        self.logic_piece_with(form, track, &Default::default())
    }

    /// As `logic_piece`, checked with `planted`'s twins (#551).
    pub(crate) fn logic_piece_with(
        &self,
        form: &Value,
        track: &[Value],
        planted: &deep_logic::Planted,
    ) -> Result<Option<Piece>, Box<Issue>> {
        let root = &self.scenario.evidence;
        let late = self.planted(crate::hub::Planted::Physics(
            crate::physics::Planted::CastAnswersLate,
        ));
        let planted = &deep_logic::Planted {
            query_sync_reads_live: self.planted(crate::hub::Planted::Physics(
                crate::physics::Planted::QuerySyncReadsLive,
            )),
            ..*planted
        };
        let shade = (self.scenario.module_planted.as_deref())
            .filter(|p| deep_canvas_scene3d::shade::PLANTED.contains(p));
        deep_play::logic::logic_piece_with(
            &self.startup.sealed,
            form,
            track,
            &|sha| {
                crate::evidence::read(root, sha)
                    .or_else(|| deep_logic::first_party::asset(sha).map(<[u8]>::to_vec))
            },
            late,
            planted,
            shade,
        )
    }

    /// #182: the entries each world reading `piece`'s items read takes, the scene's worlds baked
    /// on the core input track `core` (physics.rs: `logic_readings`); none when no item reads one.
    pub(crate) fn world_reads(
        &self,
        form: &Value,
        core: &[Value],
        piece: &Piece,
    ) -> Result<Vec<Value>, Box<Issue>> {
        let mut names: Vec<String> = piece
            .items
            .iter()
            .flat_map(|i| i.layout.entries.iter())
            .filter(|e| {
                matches!(
                    e.read,
                    deep_logic::piece::Read::World | deep_logic::piece::Read::Number
                )
            })
            .map(|e| e.name.clone())
            .collect();
        if names.is_empty() {
            return Ok(Vec::new());
        }
        names.sort();
        names.dedup();
        self.logic_readings(form, core, &names)
    }

    /// #194: logic.tuning on `form`'s piece, baked on `entries` for `steps` steps: each catalog's
    /// record read from beside its bytes (`catalogs/<sha256>.json`), and each moved copy kept in the
    /// evidence store by its hash, so the piece checks again with it in the catalog's place.
    pub(crate) fn tuning_check(
        &self,
        form: &Value,
        track: &[Value],
        piece: &Rc<Piece>,
        entries: &[Entry],
        steps: i64,
    ) -> Value {
        let root = &self.scenario.evidence;
        let record = |sha: &str| {
            let text = std::fs::read_to_string(root.join("catalogs").join(format!("{sha}.json")));
            Some((
                sha.to_string(),
                serde_json::from_str::<Value>(&text.ok()?).ok()?,
            ))
        };
        let assets = piece.items.iter().flat_map(|i| i.assets.iter());
        let records: Map<String, Value> = assets.filter_map(|(sha, _)| record(sha)).collect();
        let rebake = |sha: &str, moved: &[u8]| -> Result<Rc<Piece>, Value> {
            let moved_sha = crate::evidence::put(root, moved)
                .map_err(|_| json!({"code": "evidence_unwritable", "path": "evidence"}))?;
            let mut f = form.clone();
            for i in f["items"]
                .as_object_mut()
                .into_iter()
                .flat_map(|m| m.values_mut())
            {
                for a in i
                    .pointer_mut("/params/assets")
                    .and_then(Value::as_array_mut)
                    .into_iter()
                    .flatten()
                {
                    if a == sha {
                        *a = json!(moved_sha);
                    }
                }
            }
            match self.logic_piece(&f, track) {
                Ok(Some(p)) => Ok(Rc::new(p)),
                Ok(None) => Err(json!({"code": "no_logic"})),
                Err(i) => Err(json!({"code": i.code, "issues": [i.to_json()]})),
            }
        };
        let found =
            deep_logic::module::tuning::run(piece, entries, steps, Some(&records), None, &rebake);
        let verdict = match (found.failures.is_empty(), found.blocked.is_empty()) {
            (false, _) => "FAIL",
            (true, false) => "BLOCKED",
            (true, true) => "PASS",
        };
        json!({"kind": "logic.tuning", "verdict": verdict, "failures": found.failures, "rows": found.rows, "blocked": found.blocked})
    }

    pub(crate) fn logic_world(
        &self,
        form: &Value,
        track: &[Value],
        rec: &mut Record,
    ) -> Result<Option<Played>, Value> {
        let piece = match self.logic_piece(form, track) {
            Ok(Some(p)) => Rc::new(p),
            Ok(None) => return Ok(None),
            Err(i) => return Err(json!({"code": i.code, "issues": [i.to_json()]})),
        };
        let Some(mut entries) = track
            .iter()
            .filter(|e| e.get("present").is_none())
            .map(Entry::parse)
            .collect::<Option<Vec<_>>>()
        else {
            return Err(
                json!({"code": "bad_input", "what": "track: each entry is {t, control, value}"}),
            );
        };
        let read = self
            .world_reads(form, track, &piece)
            .map_err(|i| json!({"code": i.code, "issues": [i.to_json()]}))?;
        entries.extend(read.iter().filter_map(Entry::parse));
        let rows = deep_logic::track::rows_read_by_logic(form);
        entries.extend(rows.iter().filter_map(Entry::parse));
        let track = track_of(&entries);
        let world = World::new(piece.clone(), track, false, Default::default(), rec, None)?;
        Ok(Some((piece, world, entries)))
    }

    /// #548: deep_query's logic read of `form`: each of `items` baked on `track` over the span
    /// (and to the last step asked): its region map with its layout digest, each asked step's
    /// arrays as that step left them and the fuel it used, its trap, null when none, and the
    /// hash of the bytes it runs.
    pub(crate) fn logic_read(
        &self,
        form: &Value,
        items: &[String],
        steps: &[i64],
        track: &[Value],
    ) -> Value {
        let mut rec = Record::default();
        let (piece, mut world, entries) = match self.logic_world(form, track, &mut rec) {
            Ok(Some(played)) => played,
            Ok(None) => return json!({"code": "no_logic"}),
            Err(e) => return e,
        };
        let span = deep_canvas_media::doc::time(form, form.pointer("/transport/span"))
            .unwrap_or(0)
            .max(0);
        let count = piece
            .items
            .iter()
            .map(|i| (span + i.step - 1) / i.step.max(1))
            .chain(steps.iter().map(|k| k + 1))
            .max()
            .unwrap_or(0);
        world.run(count, &mut rec, &mut |_, _| {});
        // The planted map lays the reads out by name (#548's region_map_reads_by_name).
        let planted = self.scenario.module_planted.as_deref() == Some(MAP_READS_BY_NAME);
        let by_name = planted
            .then(|| {
                let p = deep_logic::Planted {
                    map_reads_by_name: true,
                    ..Default::default()
                };
                deep_logic::piece::region_maps(&piece_json(form)?, &p).ok()
            })
            .flatten();
        let mut out = Map::new();
        for id in items {
            let Some(i) = piece.items.iter().position(|x| &x.id == id) else {
                return json!({"code": "ref_unresolved", "item": id});
            };
            let region_map = match &by_name {
                Some(maps) => maps
                    .iter()
                    .find(|(m, _, _)| m == id)
                    .map_or(Value::Null, |(_, l, _)| l.to_json()),
                None => piece.items[i].layout.to_json(),
            };
            let prefix = format!("{id}.");
            let fuel = rec.fuel.get(&i);
            let read: Vec<Value> = steps
                .iter()
                .map(|k| {
                    let arrays: Map<String, Value> = rec
                        .arrays_at(&piece, *k)
                        .into_iter()
                        .filter(|(n, _)| n.starts_with(&prefix))
                        .collect();
                    let f = fuel
                        .and_then(|f| f.iter().find(|(s, _)| s == k))
                        .map(|(_, f)| *f);
                    json!({"step": k, "arrays": arrays, "fuel": f})
                })
                .collect();
            let trap = rec
                .traps
                .iter()
                .find(|t| t["item"] == json!(id))
                .cloned()
                .unwrap_or(Value::Null);
            // #1164: `hash`, the SHA-256 of the bytes the engine runs (sandbox@1's rewrite); #194:
            // `bake_key`, which covers its data assets' hashes too.
            let key = deep_logic::bake_key(&piece, i, &entries);
            let source = form["items"][id]["params"]["source"].clone();
            let receipts = deep_logic::provenance::receipts_of(&piece.items[i].program);
            out.insert(id.clone(), json!({"region_map": region_map, "steps": read, "trap": trap, "hash": piece.items[i].hash, "bake_key": key, "source": source, "receipts": receipts}));
        }
        json!({"logic": out})
    }
}

impl Hub<'_> {
    /// #1040's planted page (`page_keys_logic_by_step_hash`): each logic item of `form` keyed by
    /// its step hash at `t` alone (its globals, the arrays it wrote and the rows it emitted, never
    /// its memory), replayed on the form's track as the `logic` call replays it.
    pub(crate) fn logic_step_rows(
        &self,
        form: &Value,
        t: i64,
    ) -> Vec<deep_canvas::schedule::CarriedState> {
        let track = form["track"].as_array().cloned().unwrap_or_default();
        let Ok(Some(piece)) = self.logic_piece(form, &track) else {
            return Vec::new();
        };
        let piece = Rc::new(piece);
        let entries: Vec<Entry> = track.iter().filter_map(Entry::parse).collect();
        let mut rec = Record::default();
        let world = World::new(
            piece.clone(),
            track_of(&entries),
            false,
            Default::default(),
            &mut rec,
            None,
        );
        let Ok(mut world) = world else {
            return Vec::new();
        };
        let k = t / piece.items.first().map_or(1, |i| i.step.max(1));
        world.run(k, &mut rec, &mut |_, _| {});
        let rows = rec.rows();
        let hash = |id: &str| {
            let row = rows.get(&(k - 1)).and_then(|r| r.0.get(id));
            row.and_then(|r| r.get("hash"))
                .map_or(String::new(), Value::to_string)
        };
        (piece.items.iter())
            .map(|i| deep_canvas::schedule::CarriedState {
                module: "logic".into(),
                kind: "step".into(),
                key: i.id.clone(),
                hash: hash(&i.id),
            })
            .collect()
    }
}

/// #1164: the logic twins a scenario's `planted` may name, alone or as a list applied together.
const PLANTED: [&str; 6] = [
    "occurrences_drop_offset",
    "restore_zeroes_move_count",
    "check_compares_step_hashes",
    // #1250: the planted piece that reads the wall clock, in the live play and its clip's replica.
    "logic_reads_wall_clock",
    // #1834: a logic module that writes each fire one of its steps late.
    "fire_one_step_late",
    "provenance_passes_sourceless",
];

/// A scenario's `planted` as logic twins: `Some(None)` when it names none, `None` (bad input)
/// for a list holding any other name.
pub(crate) fn planted(v: Option<&Value>) -> Option<Option<deep_logic::Planted>> {
    let mut p = deep_logic::Planted::default();
    match v {
        Some(Value::String(n)) if PLANTED.contains(&n.as_str()) => Some(p.and(n)),
        Some(Value::Array(names)) => {
            for n in names {
                p = p.and(n.as_str().filter(|n| PLANTED.contains(n))?)?;
            }
            Some(Some(p))
        }
        _ => Some(None),
    }
}

pub(crate) use deep_play::logic::piece_json;

/// #538: keyed copy's fit check over `form` (Text `text@1`: keyed copy), in the default type,
/// and the CPU time it took in ms.
pub(crate) fn copy_fit(form: &Value) -> (Vec<Issue>, f64) {
    let started = std::time::Instant::now();
    let mut out = Vec::new();
    if let Some(doc) = form.as_object() {
        deep_canvas_marks::copy::fit_issues(
            doc,
            &deep_canvas_marks::scene::Type::default(),
            &mut out,
        );
    }
    (out, started.elapsed().as_secs_f64() * 1000.0)
}

pub(crate) use deep_play::logic::raised_at;

static SUMS_IN_FINISH_ORDER: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

pub(crate) fn started(mut args: Vec<String>) -> Vec<String> {
    use deep_canvas::schedule::fixed_blocks::SUMS_IN_FINISH_ORDER as NAME;
    let mut at = 1;
    while at + 1 < args.len() {
        let (flag, value) = (args[at].as_str(), args[at + 1].as_str());
        if flag == "--verdict" {
            let Some(verdict) = deep_logic::world::step_blocks::Form::named(value) else {
                println!("{}", crate::bad_input());
                std::process::exit(2);
            };
            deep_logic::world::step_blocks::answer_as(verdict);
        } else if flag == "--metering" {
            let read = std::fs::read_to_string(value).map_err(|e| e.to_string());
            if read
                .and_then(|t| deep_logic::budget::record_from(&t))
                .is_err()
            {
                println!("{}", crate::bad_input());
                std::process::exit(2);
            }
        } else if flag == "--planted" && value == NAME {
            SUMS_IN_FINISH_ORDER.store(true, std::sync::atomic::Ordering::Relaxed);
        } else {
            at += 2;
            continue;
        }
        args.drain(at..at + 2);
    }
    args
}

pub(crate) fn planted_module(given: Option<String>) -> Option<String> {
    let planted = SUMS_IN_FINISH_ORDER.load(std::sync::atomic::Ordering::Relaxed);
    given.or_else(|| {
        planted.then(|| deep_canvas::schedule::fixed_blocks::SUMS_IN_FINISH_ORDER.to_string())
    })
}
