//! A piece played headless, a step at a time, with a bot's entries on its input track (#184;
//! canvas primitives: Check input: playtest, Check input: extension reads). The replica's play mode
//! (`deep-drive`'s `play`) is this: the piece's own logic items step on the track, and a bot, a
//! policy given as data or a logic item added to this copy of the piece, writes entries with the
//! writer `bot`. It answers the recorded track by hash, the values at the paths asked for at each
//! step (or, #556, at only the steps they change), the piece's first trap, the bot's, each step's
//! time, the first step whose fuel passed its class's ceiling, and the piece's full-state hash at
//! every checkpoint and at the end. A replay is the same call with the recorded track and no bot.
//! It judges nothing: the check does.

use std::collections::BTreeMap;
use std::rc::Rc;

use serde_json::{json, Map, Value};
use sha2::Digest as _;

use crate::driver::{Act, Hold};
use crate::grid_bot::{Action, Bot as GridBot, Iface};
use crate::piece::{check_in, h64, History};
use crate::world::{track_of, Entry, Given, Record, To, World, REWIND};
use crate::Planted;

mod from;
mod off;

const F: i64 = 705_600_000;

/// The ID a logic bot takes in the replica's copy of the piece.
const BOT: &str = "bot";

/// The replica's planted faults (#184's twins): its recorded track drops the run's first bot
/// entry; a logic bot's entry made only when its value changes, not its serial; (#1048) the
/// explorer and the descender walk as if the grid had no links; (#556) the piece keeps the
/// document's seed under `piece_seed: run`.
#[derive(Clone, Copy, Default)]
pub struct Plants {
    pub drops_first_bot_entry: bool,
    pub entry_on_change: bool,
    pub ignores_links: bool,
    pub keeps_document_seed: bool,
    /// #552: a lone piece's bits from the host's secure source, not hash(the run's seed, the
    /// draw's number); and the draw that hashes its step in place of its number.
    pub alone_secure: Option<fn() -> u64>,
    pub draw_hashes_step: bool,
    pub side_pos_takes_vec3: bool,
    pub writes_first_action: bool,
    pub actions_as_written: bool,
    pub orders_on_primary: bool,
    pub jumper: crate::jumper::Plants,
    pub jumper_in_piece: bool,
    pub walker: crate::walker::Plants,
    pub walker_in_piece: bool,
    pub roamer_writes_position: bool,
    pub driver: crate::driver::Plants,
    pub pilot: crate::pilot::Plants,
    pub fighter: crate::fighter::Plants,
    pub live_fallback_answers: bool,
    pub live_endpoint_unchecked: bool,
    pub policy_plays_legal: bool,
}

pub(crate) const WORLD: &str = "world";

#[derive(Default)]
pub struct Bound<'a> {
    pub course: Option<crate::driver::Course>,
    pub path: Option<crate::pilot::Path>,
    pub rides: crate::walker::Rides,
    pub worlds: Option<&'a mut dyn crate::driver::Worlds>,
}

/// A document's logic items as one piece, as the logic module checks one: its seed, its budget
/// class (`/budget/class`, when it names one), controls and items, each program by asset ID with
/// any inlined `wasm` left out; none when it has no logic item.
pub(crate) fn floor_paths(form: &Value, items: &mut Map<String, Value>) {
    let lane_paths: Vec<String> = items
        .values()
        .flat_map(|i| {
            i.pointer("/params/lanes/graph/paths")
                .and_then(Value::as_array)
        })
        .flatten()
        .filter_map(|id| id.as_str().map(str::to_string))
        .collect();
    for id in lane_paths {
        let path = form.pointer(&format!("/items/{id}"));
        if let Some(path) = path.filter(|p| p["kind"] == "path@1") {
            let params = floor_line(&path["params"]);
            items.insert(id, json!({"kind": "path@1", "params": params}));
        }
    }
}

fn floor_line(params: &Value) -> Value {
    let Some(d) = params["d"]
        .as_str()
        .filter(|_| params.get("verbs").is_none())
    else {
        return json!({"verbs": params["verbs"], "pts": params["pts"]});
    };
    let (mut verbs, mut pts) = (Vec::new(), Vec::new());
    for token in d
        .split(|c: char| c.is_whitespace() || c == ',')
        .filter(|t| !t.is_empty())
    {
        match token.parse::<f64>() {
            Ok(x) => pts.push(json!(x)),
            Err(_) => verbs.push(json!(token)),
        }
    }
    json!({"verbs": verbs, "pts": pts})
}

pub(crate) fn image_slots(piece: &mut Value) {
    let mut images = Map::new();
    for (_, item) in piece["items"].as_object_mut().into_iter().flatten() {
        if let Some(params) = item["params"].as_object_mut() {
            if let Some(Value::Object(slots)) = params.get_mut("images") {
                images.append(slots);
                params.remove("images");
            }
        }
    }
    if !images.is_empty() {
        piece["images"] = Value::Object(images);
    }
}

pub(crate) fn budget_class(doc: &Value, piece: &mut Value) {
    if let Some(class) = doc.pointer("/budget/class") {
        piece["class"] = class.clone();
    }
}

pub fn piece_of(form: &Value) -> Option<Value> {
    let items: Map<String, Value> = form
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter(|(_, i)| i.get("kind").and_then(Value::as_str) == Some("logic@1"))
        .map(|(id, i)| {
            let mut params = i.get("params").cloned().unwrap_or(json!({}));
            if let Some(p) = params.as_object_mut() {
                p.remove("wasm");
            }
            (id.clone(), json!({"kind": "logic@1", "params": params}))
        })
        .collect();
    if items.is_empty() {
        return None;
    }
    let mut items = items;
    floor_paths(form, &mut items);
    let mut piece = json!({
        "seed": deep_canvas::document::seed(form) as i64,
        "controls": form.get("controls").cloned().unwrap_or(json!({})),
        "items": items,
    });
    crate::race::parts(form, &mut piece);
    crate::roads::parts(form, &mut piece);
    let reads = world_reads(form);
    if !reads.is_empty() {
        piece["world_reads"] = json!(reads);
    }
    let lists = occurrence_reads(form);
    if !lists.is_empty() {
        piece["occurrence_reads"] = json!(lists);
    }
    budget_class(form, &mut piece);
    if let Some(sources) = form.get("sources") {
        piece["sources"] = sources.clone();
    }
    image_slots(&mut piece);
    // #192: the libraries the document's pinned packs carry, a provider's library form among
    // them, which its items' `links` reach (#190).
    if let Some(libraries) = form.get("libraries") {
        piece["packs"] = libraries.clone();
    }
    // #276: a match's seats, each with its block of a profile's read entry.
    let net = form
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten();
    if let Some(n) = net
        .filter(|(_, i)| i["kind"] == "net@1")
        .map(|(_, i)| i.pointer("/params/players"))
        .next()
    {
        piece["players"] = n.cloned().unwrap_or(json!(2));
    }
    // #860: the document's rewind, which the logic module checks against its items.
    if let Some(r) = form.get("rewind") {
        piece["rewind"] = r.clone();
    }
    // #552: the controls whose entries take a draw, from the document's net item.
    if let Some(d) = (form["items"].as_object().into_iter().flatten())
        .find(|(_, i)| i["kind"] == "net@1")
        .and_then(|(_, i)| i.pointer("/params/draw_after"))
    {
        piece["draw_after"] = d.clone();
    }
    Some(piece)
}

/// #182: each character reading a document's worlds declare as outputs, `<world ID>.<body
/// ID>.<read>` (grounded, sliding or crouched), which a logic item may read; the host steps the
/// worlds and records each one's values on the track.
pub const VEHICLE_READS: [&str; 5] = ["pos", "yaw", "speed", "engine_speed", "gear"];

pub const WING_READS: [&str; 3] = ["lift", "drag", "alpha"];

pub fn world_reads(form: &Value) -> Vec<String> {
    form.get("worlds")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .flat_map(|(w, doc)| {
            doc.get("outputs")
                .and_then(Value::as_object)
                .into_iter()
                .flatten()
                .filter_map(move |(_, o)| {
                    let read = o.get("read")?.as_str()?;
                    let from = o.get("from")?.as_str()?;
                    let kind = doc.pointer(&format!("/bodies/{from}/kind"));
                    let vehicle = kind == Some(&json!("vehicle"));
                    let character = kind == Some(&json!("character"));
                    let force = doc.pointer(&format!("/forces/{from}/kind"));
                    let wing = force.is_some_and(|k| k == "wing" || k.get("wing").is_some());
                    (matches!(read, "grounded" | "sliding" | "crouched" | "seated")
                        || (vehicle && VEHICLE_READS.contains(&read))
                        || (character && matches!(read, "pos" | "yaw"))
                        || (wing && WING_READS.contains(&read)))
                    .then(|| format!("{w}.{from}.{read}"))
                })
        })
        .collect()
}

pub fn occurrence_reads(form: &Value) -> Vec<String> {
    let worlds = form.get("worlds").and_then(Value::as_object);
    let lists = worlds.into_iter().flatten();
    lists.map(|(w, _)| format!("{w}.occurrences")).collect()
}

/// A refusal before any step, naming what.
pub(crate) fn refused(code: &str, what: Value) -> Value {
    json!({"ok": false, "code": code, "what": what})
}

/// #552: the `draw_after` a piece (or a document's net item) names.
fn piece_json_draw_after(piece: &Value) -> Vec<Value> {
    piece
        .get("draw_after")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default()
}

/// A u64 seed, given as a decimal string or a number.
fn seed_of(v: Option<&Value>) -> Option<u64> {
    match v? {
        Value::String(s) => s.parse().ok(),
        Value::Number(n) => n.as_u64(),
        _ => None,
    }
}

/// hash(the run's seed, the control, the step): a policy's pick.
fn pick_hash(seed: u64, control: &str, k: i64) -> u64 {
    let mut b = seed.to_le_bytes().to_vec();
    b.extend(control.as_bytes());
    b.push(0);
    b.extend(k.to_le_bytes());
    h64(&b)
}

fn sha_hex(bytes: &[u8]) -> String {
    sha2::Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// The recorded track by hash: sha256 over its entries as JSON, in the track's order. The run's
/// seed is its own evidence beside it.
fn track_hash(entries: &[Value]) -> String {
    sha_hex(&serde_json::to_vec(entries).expect("entries serialize"))
}

/// The piece's full state as one hash: each of its items' deep hashes, in piece order.
pub(crate) fn full(hashes: &Map<String, Value>, ids: &[String]) -> String {
    let mut b = Vec::new();
    for id in ids {
        b.extend(id.as_bytes());
        b.push(b'=');
        b.extend(
            hashes
                .get(id)
                .and_then(Value::as_str)
                .unwrap_or("")
                .as_bytes(),
        );
        b.push(b'\n');
    }
    sha_hex(&b)
}

fn output_columns(form: &Value) -> Map<String, Value> {
    let remaps = form.get("time_remaps").and_then(Value::as_object);
    let rates: Vec<&Value> = (remaps.into_iter().flatten())
        .filter_map(|(_, r)| r.pointer("/map/logic/rate"))
        .collect();
    let mut out = Map::new();
    let items = form.get("items").and_then(Value::as_object);
    for (id, item) in items.into_iter().flatten() {
        let hz = item.pointer("/params/step_rate");
        let hz = hz.map_or(Some(60.0), Value::as_f64);
        let step = hz.and_then(|hz| deep_canvas::time::step_length(hz).ok());
        let writes = item.pointer("/params/writes").and_then(Value::as_object);
        let (Some(step), Some(writes), true) = (step, writes, item["kind"] == "logic@1") else {
            continue;
        };
        for (name, w) in writes {
            let form = format!("{id}.{name}");
            if !rates.iter().any(|r| **r == form) {
                let count = w.get("count").cloned().unwrap_or(json!(1));
                let linear = w["interpolate"] == "linear";
                let column = json!({"type": w["type"], "count": count, "every": step, "linear": linear, "steps": []});
                out.insert(form, column);
            }
        }
    }
    out
}

pub fn with_outputs_unwritten(form: &Value) -> Value {
    let mut form = form.clone();
    let columns = output_columns(&form);
    if let Some(fields) = form.as_object_mut() {
        let arrays = fields.entry("arrays").or_insert_with(|| json!({}));
        if let Some(arrays) = arrays.as_object_mut() {
            arrays.extend(columns);
        }
    }
    form
}

const TURNS_MOST: usize = 64;

pub fn worlds_to(
    w: &mut dyn crate::driver::Worlds,
    world: &mut World,
    t: i64,
    fired: &[Value],
) -> Result<(), Value> {
    let piece = world.piece.clone();
    let read = w.outputs_read();
    let (forms, arrays): (Vec<&String>, Vec<(usize, &str)>) = (read.iter())
        .filter_map(|form| {
            let (id, name) = form.rsplit_once('.')?;
            let i = piece.items.iter().position(|i| i.id == id)?;
            Some((form, (i, name)))
        })
        .unzip();
    if forms.is_empty() {
        let given = w.step_to(t, fired)?;
        return give(world, given).map(|_| ());
    }
    let mut ran = world.ahead(t, &arrays)?;
    let (mut fired, mut had_news) = (fired, false);
    for _ in 0..TURNS_MOST {
        let outputs: Vec<(String, Vec<Value>)> = (forms.iter().copied().cloned())
            .zip(ran.iter().cloned())
            .collect();
        w.write_outputs(t, &outputs)?;
        let given = w.step_to(t, std::mem::take(&mut fired))?;
        let read_at_t =
            |(_, at, v): &(String, i64, Given)| *at < t || matches!(v, Given::Record(_));
        let news = given.iter().any(read_at_t);
        let before = give(world, given)?;
        if !news && !had_news {
            return Ok(());
        }
        let again = world.ahead(t, &arrays)?;
        if again == ran {
            return Ok(());
        }
        for (name, len) in before {
            world.track.entry(name).or_default().truncate(len);
        }
        w.step_back()?;
        (ran, had_news) = (again, news);
    }
    let what =
        "the logic moves a body by what the body does in the same step, so the two never agree";
    Err(json!({"ok": false, "code": "physics_refused", "t": t, "outputs": forms, "what": what}))
}

fn give(
    world: &mut World,
    given: Vec<(String, i64, Given)>,
) -> Result<BTreeMap<String, usize>, Value> {
    let mut before = BTreeMap::new();
    for (name, t, value) in given {
        let len = world.track.get(&name).map_or(0, Vec::len);
        before.entry(name.clone()).or_insert(len);
        world.append(Entry {
            t,
            seq: len as u32,
            control: name,
            value,
            writer: WORLD.into(),
            player: 0,
            as_of: None,
            arrived: 0,
        })?;
    }
    Ok(before)
}

pub(crate) fn fired_at(rec: &Record, items: &[crate::piece::Item], k: i64) -> Vec<Value> {
    crate::piece::fires::of(rec, items)
        .into_iter()
        .filter(|f| f["step"] == json!(k))
        .collect()
}

pub(crate) fn checkpoints(
    rec: &Record,
    ids: &[String],
    worlds: Option<&BTreeMap<i64, String>>,
) -> Vec<Value> {
    let mut all = ids.to_vec();
    if worlds.is_some() {
        all.push(WORLD.into());
    }
    let mut at: BTreeMap<i64, Map<String, Value>> = BTreeMap::new();
    for id in ids {
        for (s, h) in rec.deep(id) {
            at.entry(s).or_default().insert(id.clone(), json!(h));
        }
    }
    for (s, h) in at.iter_mut().filter(|(_, h)| h.len() == ids.len()) {
        if let Some(w) = worlds.and_then(|w| w.get(s)) {
            h.insert(WORLD.into(), json!(w));
        }
    }
    at.iter()
        .filter(|(_, h)| h.len() == all.len())
        .map(|(s, h)| json!({"step": s, "hash": full(h, &all)}))
        .collect()
}

/// A step's time at or after `t`: the stamp of an entry written for `t`.
fn stamp(t: i64, step: i64) -> i64 {
    (t + step - 1).div_euclid(step) * step
}

/// A policy value's entries on a control: a number's, or a play interface action's gesture.
type Values<'a> = &'a dyn Fn(&str, &Value) -> Result<Vec<Given>, Value>;

/// The policy's entries over the span, the steps from `first` up to `end`, each with the writer
/// `bot`: its keys at their times and each pick every `every` seconds, drawn by hash(the run's
/// seed, the control, the step). A value is a number, or (#555) the name of a play interface's
/// action on that control, put as the entries that action's gesture makes (`values`).
fn policy(
    p: &Value,
    seed: u64,
    step: i64,
    (first, end): (i64, i64),
    values: Values<'_>,
) -> Result<Vec<Entry>, Value> {
    let bad = |what: &str| refused("bad_input", json!(format!("bot.policy: {what}")));
    let mut out = Vec::new();
    let mut entry = |t: i64, control: &str, value: &Value| -> Result<(), Value> {
        for value in values(control, value)? {
            out.push(Entry {
                t,
                seq: 0,
                control: control.to_string(),
                value,
                writer: "bot".into(),
                player: 1,
                as_of: None,
                arrived: 0,
            });
        }
        Ok(())
    };
    let (begin, end) = (first * step, end * step);
    for (control, keys) in p
        .get("keys")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        for k in keys
            .as_array()
            .ok_or_else(|| bad("keys are [t, value] pairs"))?
        {
            let (Some(t), Some(v)) = (
                k.get(0).and_then(Value::as_f64),
                k.get(1).filter(|v| {
                    v.is_number()
                        || v.is_string()
                        || v.get("stick").is_some()
                        || v.get("dx").is_some()
                        || v.get("release").is_some()
                }),
            ) else {
                return Err(bad("keys are [t, value] pairs"));
            };
            let t = stamp((t * F as f64).round() as i64, step);
            if (begin..end).contains(&t) {
                entry(t, control, v)?;
            }
        }
    }
    for (control, pick) in p
        .get("pick")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        let from: Vec<Value> = pick
            .get("from")
            .and_then(Value::as_array)
            .filter(|f| !f.is_empty() && f.iter().all(|v| v.is_number() || v.is_string()))
            .cloned()
            .ok_or_else(|| bad("a pick draws from a list of values"))?;
        let every = pick
            .get("every")
            .map_or(Some(0.25), Value::as_f64)
            .filter(|e| *e > 0.0)
            .ok_or_else(|| bad("every is seconds"))?;
        let every = (every * F as f64).round() as i64;
        let mut n = 0;
        loop {
            let t = stamp(n * every, step);
            if t >= end {
                break;
            }
            let k = t / step;
            if t >= begin {
                entry(
                    t,
                    control,
                    &from[(pick_hash(seed, control, k) % from.len() as u64) as usize],
                )?;
            }
            n += 1;
        }
    }
    drop(entry);
    out.sort_by(|a, b| (a.t, &a.control).cmp(&(b.t, &b.control)));
    let mut seq: BTreeMap<String, u32> = BTreeMap::new();
    for e in &mut out {
        let s = seq.entry(e.control.clone()).or_default();
        e.seq = *s;
        *s += 1;
    }
    Ok(out)
}

/// #860: a policy's `rewind: {every, from: [min, max]}`: at each multiple of `every` seconds
/// after 0 within the span, the stops it goes back, drawn from min to max by hash(the run's seed,
/// rewind, the step) as a pick draws; by step, with the piece's depth.
fn rewinds_of(
    r: &Value,
    piece: &crate::piece::Piece,
    seed: u64,
    step: i64,
    steps: i64,
) -> Result<(BTreeMap<i64, u64>, u64), Value> {
    let bad = |what: &str| refused("bad_input", json!(format!("bot.policy.rewind: {what}")));
    let depth = piece
        .rewind
        .as_ref()
        .ok_or_else(|| bad("the piece declares no rewind"))?
        .depth;
    let every = r
        .get("every")
        .and_then(Value::as_f64)
        .filter(|e| *e > 0.0)
        .ok_or_else(|| bad("every is seconds"))?;
    let (min, max) = match r.get("from").and_then(Value::as_array).map(Vec::as_slice) {
        Some([a, b]) => a.as_u64().zip(b.as_u64()).filter(|(a, b)| a <= b),
        _ => None,
    }
    .ok_or_else(|| bad("from is [min, max] stops"))?;
    let every = ((every * F as f64).round() as i64).max(1);
    let mut out = BTreeMap::new();
    let mut m = 1;
    loop {
        let t = stamp(m * every, step);
        if t >= steps * step {
            break;
        }
        let k = t / step;
        out.insert(k, min + pick_hash(seed, "rewind", k) % (max - min + 1));
        // The next multiple stamped past this step.
        m = k * step / every + 1;
    }
    Ok((out, u64::from(depth)))
}

/// The values a player's gesture on a listed row's action writes (Play interface `game.play@1`):
/// on an actions control, its named action's index there with repeat 0; on a point control, a
/// press and a release of the action's button and mods at the cell or ground point (mm); on a
/// pick on rows, the key in its first set; otherwise the row's first argument, an option's index.
pub(crate) fn gesture(
    controls: &Value,
    action: &Action,
    [_, a, b]: [i32; 3],
    plants: Plants,
) -> Vec<Given> {
    let control = &controls[&action.control];
    match control.get("kind").and_then(Value::as_str) {
        Some("actions") => {
            let index = action
                .action
                .as_deref()
                .and_then(|name| {
                    let actions = control.get("actions").and_then(Value::as_object)?;
                    if plants.actions_as_written {
                        return actions.keys().position(|k| k == name);
                    }
                    deep_canvas_input::actions::numbered(control)
                        .iter()
                        .position(|(k, _)| *k == name)
                })
                .filter(|_| !plants.writes_first_action)
                .unwrap_or(0);
            vec![Given::Action {
                tag: 0,
                of: index as u32,
                values: [0, 0],
            }]
        }
        Some("point") => {
            let button = match action.button.as_deref() {
                _ if plants.orders_on_primary => "primary",
                Some(b) => b,
                None => control
                    .pointer("/buttons/0")
                    .and_then(Value::as_str)
                    .unwrap_or("primary"),
            };
            let held = |name: &str| {
                action
                    .mods
                    .iter()
                    .any(|m| m == name || (name == "meta" && m == "command"))
            };
            let mods = json!({"shift": held("shift"), "ctrl": held("ctrl"), "alt": held("alt"), "meta": held("meta")});
            let (field, at) = if action.args == "ground" {
                let y = control
                    .pointer("/on/plane/y")
                    .and_then(Value::as_f64)
                    .unwrap_or(0.0);
                (
                    "ground",
                    json!([f64::from(a) / 1000.0, y, f64::from(b) / 1000.0]),
                )
            } else {
                ("cell", json!([a, b]))
            };
            ["press", "release"]
                .iter()
                .filter_map(|phase| {
                    crate::point::Point::parse(
                        &json!({"phase": phase, "button": button, "mods": mods, field: at}),
                    )
                    .map(Given::Point)
                })
                .collect()
        }
        _ if control.get("verb").and_then(Value::as_str) == Some("pick")
            && control.get("rows").is_some() =>
        {
            vec![Given::Pick {
                set: 0,
                key: [i64::from(a), i64::from(b)],
            }]
        }
        _ => vec![Given::Number(f64::from(a))],
    }
}

/// The call's seed, and the piece with the run's seed in place of its own under `piece_seed: run`.
pub(crate) fn seeded(piece: &Value, call: &Value) -> Result<(Value, u64), Value> {
    let seed =
        seed_of(call.get("seed")).ok_or_else(|| refused("bad_input", json!("seed: a u64")))?;
    let mut piece = piece.clone();
    match call
        .get("piece_seed")
        .and_then(Value::as_str)
        .unwrap_or("own")
    {
        "own" => {}
        "run" => piece["seed"] = json!(seed as i64),
        other => {
            return Err(refused(
                "bad_input",
                json!(format!("piece_seed is own or run, not {other}")),
            ))
        }
    }
    Ok((piece, seed))
}

/// Every control a bot names that the piece doesn't declare: refused before any run.
fn undeclared(bot: &Value, declared: &dyn Fn(&str) -> bool) -> Option<String> {
    let names: Vec<String> = if let Some(p) = bot.get("policy") {
        ["keys", "pick"]
            .iter()
            .flat_map(|k| {
                p.get(*k)
                    .and_then(Value::as_object)
                    .into_iter()
                    .flatten()
                    .map(|(c, _)| c.clone())
            })
            .collect()
    } else if let Some(l) = bot.get("logic") {
        l.get("plays")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
            .filter_map(|(_, c)| c.as_str().map(str::to_string))
            .collect()
    } else {
        Vec::new()
    };
    names.into_iter().find(|c| !declared(c))
}

/// Plays `piece` (the logic module's piece: seed, class, controls, items) on `call`: `{seed,
/// piece_seed: own | run, span: seconds | {steps}, bot?: {policy} | {logic}, track?: [entry],
/// values?: [path], changes?: [path]}`; `stored` reads an asset's bytes by hash. `frame` sees the
/// world after each of the piece's steps and answers the frame it keeps there, if any. It judges
/// nothing and stops at no failure: the check reads what it recorded.
pub fn play(
    document: &Value,
    stored: &dyn Fn(&str) -> Option<Vec<u8>>,
    call: &Value,
    plants: Plants,
    frame: &mut dyn FnMut(i64, &World) -> Option<Value>,
) -> Result<Value, Value> {
    play_bound(document, stored, call, plants, frame, Bound::default())
}

pub fn play_bound(
    document: &Value,
    stored: &dyn Fn(&str) -> Option<Vec<u8>>,
    call: &Value,
    plants: Plants,
    frame: &mut dyn FnMut(i64, &World) -> Option<Value>,
    mut bound: Bound,
) -> Result<Value, Value> {
    let (mut piece, seed) = seeded(document, call)?;
    if plants.keeps_document_seed {
        piece["seed"] = document["seed"].clone();
    }
    let controls = piece.get("controls").cloned().unwrap_or(json!({}));
    let bot = call.get("bot").filter(|b| !b.is_null());
    if let Some(c) = bot.and_then(|b| undeclared(b, &|c| controls.get(c).is_some())) {
        return Err(
            json!({"ok": false, "code": "control_undeclared", "control": c,
                          "what": format!("the bot names the control {c}, which the piece doesn't declare")}),
        );
    }
    let logic = bot
        .and_then(|b| b.get("logic"))
        .filter(|_| bot.and_then(crate::trained::policy_of).is_none());
    if piece.pointer(&format!("/items/{BOT}")).is_some() && logic.is_some() {
        return Err(refused(
            "bad_input",
            json!(format!(
                "the piece has an item {BOT}, the ID a logic bot takes"
            )),
        ));
    }
    let stand_in = crate::pictures::stand_in(
        call,
        stored,
        plants.live_endpoint_unchecked,
        plants.live_fallback_answers,
    )?;
    let mut live = Vec::new();
    // A logic bot: one more item on this copy of the piece, at 60 Hz, its plays as arrays of a
    // value and a serial.
    let plays: Vec<(String, String)> = logic
        .and_then(|l| l.get("plays"))
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter_map(|(n, c)| Some((n.clone(), c.as_str()?.to_string())))
        .collect();
    if let Some(l) = logic {
        let writes: Map<String, Value> = plays
            .iter()
            .map(|(n, _)| (n.clone(), json!({"type": "f64", "count": 2})))
            .collect();
        let mut params = json!({"program": l.get("program").cloned().unwrap_or(Value::Null),
                                "reads": l.get("reads").cloned().unwrap_or(json!([])),
                                "writes": writes, "step_rate": 60});
        if let Some(b) = l.get("budget") {
            params["budget"] = b.clone();
        }
        piece["items"][BOT] = json!({"kind": "logic@1", "params": params});
    }
    // #832: the catalog without a row, in the catalog's place under its own hash.
    let off = off::of(call, stored, &mut piece)?;
    let swapped = |sha: &str| match &off {
        Some(o) if o.sha256 == sha => Some(o.bytes.clone()),
        _ => stored(sha),
    };
    let checked = |piece: &Value| {
        check_in(
            piece,
            &Planted::default(),
            &mut History::new(),
            &swapped,
            &[],
        )
        .map(Rc::new)
        .map_err(|r| r.0)
    };
    // #1047: the save the run starts from, once logic.layout has checked it against the piece.
    let from = from::of(call, &piece, &checked, &swapped)?;
    let piece = checked(&piece)?;
    // #555: the play interface, checked against the piece before any step, and a first-party bot
    // that plays it.
    let iface = call
        .get("play")
        .filter(|p| !p.is_null())
        .map(|p| Iface::of(p, &piece, plants.side_pos_takes_vec3))
        .transpose()?;
    let legal_in_place = json!({"legal": {"pick": "seeded", "every": 1}});
    let mut walker = bot
        .map(|b| match crate::trained::policy_of(b) {
            Some(_) if plants.policy_plays_legal => &legal_in_place,
            _ => b,
        })
        .map(|b| GridBot::of(b, iface.as_ref(), seed))
        .transpose()?
        .flatten();
    if let Some(w) = walker.as_mut() {
        w.ignores_links = plants.ignores_links;
    }
    let mut trained = bot
        .filter(|_| !plants.policy_plays_legal)
        .map(|b| {
            crate::trained::Trained::of(
                b,
                call.get("play").filter(|p| !p.is_null()),
                &piece,
                &swapped,
                seed,
                &call
                    .get("seeds")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .filter_map(Value::as_u64)
                    .collect::<Vec<_>>(),
            )
        })
        .transpose()?
        .flatten();
    let mut jumper = bot
        .map(|b| {
            crate::jumper::Jumper::of(
                b,
                iface.as_ref(),
                call.get("play"),
                &piece,
                seed,
                plants.jumper,
            )
        })
        .transpose()?
        .flatten();
    let mut space_walker = bot
        .map(|b| {
            crate::walker::Walker::of(
                b,
                iface.as_ref(),
                call.get("play"),
                &piece,
                seed,
                (&bound.rides, plants.walker),
            )
        })
        .transpose()?
        .flatten();
    let mut fighter = bot
        .map(|b| {
            crate::fighter::Fighter::of(
                b,
                iface.as_ref(),
                call.get("play"),
                &piece,
                seed,
                plants.fighter,
            )
        })
        .transpose()?
        .flatten();
    let mut roamer = bot
        .map(|b| {
            crate::roamer::Roamer::of(
                b,
                iface.as_ref(),
                call.get("play"),
                &piece,
                seed,
                call.get("roam"),
                plants.roamer_writes_position,
            )
        })
        .transpose()?
        .flatten();
    let mut driver = bot
        .map(|b| {
            crate::driver::Driver::of(
                b,
                iface.as_ref(),
                call.get("play"),
                &piece,
                seed,
                bound.course.as_ref(),
                plants.driver,
            )
        })
        .transpose()?
        .flatten();
    let mut pilot = bot
        .map(|b| {
            crate::pilot::Pilot::of(
                b,
                iface.as_ref(),
                call.get("play"),
                &piece,
                seed,
                bound.path.as_ref(),
                plants.pilot,
            )
        })
        .transpose()?
        .flatten();
    // #1048: a model bot's replies so far (the call's `rows`), each a row it chose after a step,
    // `[step, action, a, b]`, the run's first step 0; one the piece doesn't list at that step
    // sends no entry.
    let chosen: BTreeMap<i64, [i32; 3]> = bot
        .filter(|b| b.get("model").is_some())
        .and_then(|_| call.get("rows"))
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|r| {
            let n: Vec<i64> = r.as_array()?.iter().filter_map(Value::as_i64).collect();
            (n.len() == 4).then(|| (n[0], [n[1] as i32, n[2] as i32, n[3] as i32]))
        })
        .collect();
    if bot.is_some_and(|b| b.get("model").is_some()) && iface.is_none() {
        return Err(refused(
            "bad_input",
            json!("a model bot plays a play interface's listed rows, and the play gives none"),
        ));
    }
    let bot_i = piece
        .items
        .iter()
        .position(|i| i.id == BOT && logic.is_some());
    let own: Vec<usize> = (0..piece.items.len())
        .filter(|i| Some(*i) != bot_i)
        .collect();
    let own_ids: Vec<String> = own.iter().map(|i| piece.items[*i].id.clone()).collect();
    let step = own.first().map_or(F / 60, |i| piece.items[*i].step);
    if own.iter().any(|i| piece.items[*i].step != step) {
        return Err(refused(
            "bad_input",
            json!("a play needs the piece's items at one step rate"),
        ));
    }
    let steps = match call.get("span") {
        None => 120 * F / step,
        Some(Value::Number(s)) => {
            ((s.as_f64().unwrap_or(0.0) * F as f64).round() as i64 + step - 1) / step
        }
        Some(s) => s
            .get("steps")
            .and_then(Value::as_i64)
            .ok_or_else(|| refused("bad_input", json!("span: seconds or {steps}")))?,
    };
    // #1047: the run's first step, the save's when it starts from one, and the step it runs until.
    let first = from.as_ref().map_or(0, |f| f.step);
    let until = first + steps;
    // The paths asked for: `<item>.<array>` of the piece's own items, each step's (`values`) or
    // (#556) only the steps it changes at (`changes`), so a grid a check reads per floor isn't
    // copied at every step.
    let paths_of = |field: &str| -> Result<Vec<(String, usize, String)>, Value> {
        let mut paths = Vec::new();
        for p in call
            .get(field)
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            let p = p
                .as_str()
                .ok_or_else(|| refused("bad_input", json!(format!("{field}: array paths"))))?;
            let (id, name) = p
                .split_once('.')
                .ok_or_else(|| refused("ref_unresolved", json!(p)))?;
            let i = own
                .iter()
                .copied()
                .find(|i| piece.items[*i].id == id)
                .ok_or_else(|| refused("ref_unresolved", json!(p)))?;
            if !piece.items[i].writes.iter().any(|w| w.name == name) {
                return Err(refused("ref_unresolved", json!(p)));
            }
            paths.push((p.to_string(), i, name.to_string()));
        }
        Ok(paths)
    };
    let paths = paths_of("values")?;
    let watched = paths_of("changes")?;
    let mut entries: Vec<Entry> = match call.get("track") {
        None | Some(Value::Null) => Vec::new(),
        Some(t) => t
            .as_array()
            .and_then(|a| a.iter().map(Entry::parse).collect::<Option<_>>())
            .ok_or_else(|| refused("bad_input", json!("track: entries")))?,
    };
    if let Some(from) = bot
        .filter(|b| b.get("roamer").is_some())
        .and_then(|_| call.pointer("/roam/from"))
        .and_then(Value::as_i64)
    {
        entries.retain(|e| e.t <= from * step);
    }
    if let Some(p) = bot.and_then(|b| b.get("policy")) {
        // A number is the control's value; a name, an action the play interface declares on
        // that control, as its gesture's entries.
        let values = |control: &str, v: &Value| -> Result<Vec<Given>, Value> {
            if v.get("stick").is_some() || v.get("dx").is_some() || v.get("release").is_some() {
                return Given::action(v).map(|given| vec![given]).ok_or_else(|| {
                    refused(
                        "bad_input",
                        json!(format!("bot.policy: {v} on {control} isn't a stick, look or release entry's value, {{stick: left | right, x, y}}, {{dx, dy}} or {{release: index}}")),
                    )
                });
            }
            let Some(name) = v.as_str() else {
                return Ok(vec![Given::Number(v.as_f64().unwrap_or(0.0))]);
            };
            // #1048: on a text control a string is a commit of that string, not an action's name.
            if controls
                .pointer(&format!("/{control}/kind"))
                .and_then(Value::as_str)
                == Some("text")
            {
                return Ok(vec![Given::Text(name.to_string())]);
            }
            let action = iface
                .as_ref()
                .and_then(|i| i.actions.iter().find(|a| a.name == name && a.control == control))
                .ok_or_else(|| {
                    json!({"ok": false, "code": "action_undeclared", "action": name,
                           "what": format!("the policy puts the action {name} on {control}, which the play interface doesn't declare there")})
                })?;
            Ok(gesture(&controls, action, [0, 0, 0], plants))
        };
        entries.extend(policy(p, seed, step, (first, until), &values)?);
    }
    let rewinds = bot
        .and_then(|b| b.pointer("/policy/rewind"))
        .map(|r| rewinds_of(r, &piece, seed, step, until))
        .transpose()?;
    let mut rec = Record {
        ns: Some(Vec::new()),
        ..Default::default()
    };
    let mut world = match &from {
        None => World::new(
            piece.clone(),
            track_of(&entries),
            false,
            Planted::default(),
            &mut rec,
            None,
        )?,
        Some(f) => f.world(&piece, bot_i, &entries, &crate::adapter(call), &mut rec)?,
    };
    if plants.draw_hashes_step {
        world.draw.wrong = crate::draws::Wrong::HashesStep;
    }
    let draw_after: Vec<String> = (piece_json_draw_after(document).into_iter())
        .filter_map(|c| c.as_str().map(str::to_string))
        .collect();
    let mut alone_bits = |n: u64| match plants.alone_secure {
        Some(secure) => secure(),
        None => crate::draws::alone_bits(seed, n),
    };
    let mut values: Vec<Vec<Value>> = vec![Vec::new(); paths.len()];
    // Each watched array's `{step, value}` at step 0 and at each step it differs from the last.
    let mut changes: Vec<(Vec<Value>, Option<Value>)> = vec![(Vec::new(), None); watched.len()];
    let mut fuel: Vec<Vec<i64>> = vec![Vec::new(); own.len()];
    let mut step_times = Vec::new();
    let mut legs: Vec<(i64, Value)> = Vec::new();
    let mut frames = Vec::new();
    // Each play's serial and value as the bot's last step left them: 0 before its first.
    let mut serials = vec![0.0; plays.len()];
    let mut last: Vec<Option<f64>> = vec![None; plays.len()];
    let mut bot_ran = bot_i.map_or(-1, |b| world.lives[b].last);
    // #1048: a soak's readings, every `soak.every` steps of the run: the piece's own logic
    // memories' size.
    let every = call
        .pointer("/soak/every")
        .and_then(Value::as_i64)
        .filter(|e| *e > 0);
    let mut memory = Vec::new();
    let mut fired: Vec<Value> = Vec::new();
    let mut world_hashes: BTreeMap<i64, String> = BTreeMap::new();
    for k in first..until {
        if let Some(w) = bound.worlds.as_mut() {
            worlds_to(&mut **w, &mut world, k * step, &std::mem::take(&mut fired))?;
            world_hashes.insert(k, w.hash());
        }
        world.run_through(k * step, &mut rec);
        if bound.worlds.is_some() {
            fired = fired_at(&rec, &piece.items, k);
        }
        // A bot step that ran: each play whose serial differs from the step before puts its value
        // on the control as one entry, stamped at the bot's next step.
        if let Some(b) = bot_i.filter(|b| world.lives[*b].last > bot_ran) {
            bot_ran = world.lives[b].last;
            let next = (bot_ran + 1) * piece.items[b].step;
            for (j, (name, control)) in plays.iter().enumerate() {
                let Some(a) = world.array(b, name) else {
                    continue;
                };
                let (Some(v), Some(s)) = (
                    a.first().and_then(Value::as_f64),
                    a.get(1).and_then(Value::as_f64),
                ) else {
                    continue;
                };
                let fresh = if plants.entry_on_change {
                    s != 0.0 && last[j] != Some(v)
                } else {
                    s != serials[j]
                };
                serials[j] = s;
                if fresh {
                    last[j] = Some(v);
                    let seq = world.track.get(control).map_or(0, Vec::len) as u32;
                    let e = Entry {
                        t: next,
                        seq,
                        control: control.clone(),
                        value: Given::Number(v),
                        writer: "bot".into(),
                        player: 1,
                        as_of: None,
                        arrived: 0,
                    };
                    world.append(e)?;
                }
            }
        }
        // A first-party bot's row, or a model bot's listed reply, as the entries a player's
        // gesture on its action's control makes, stamped at the next step; none past the span's
        // last step.
        if let Some(iface) = iface.as_ref() {
            if let Some(j) = jumper.as_mut().filter(|_| k + 1 < until) {
                let emit = |w: &mut World,
                            k: i64,
                            acts: &[(usize, Option<[i32; 2]>)]|
                 -> Result<(), Value> {
                    for &(a, stick) in acts {
                        let action = &iface.actions[a];
                        let values = match stick {
                            None => gesture(&controls, action, [a as i32, 0, 0], plants),
                            Some(values) => {
                                let of = u32::from(action.action.as_deref() == Some("right"));
                                vec![Given::Action { tag: 1, of, values }]
                            }
                        };
                        for value in values {
                            let seq = w.track.get(&action.control).map_or(0, Vec::len) as u32;
                            w.append(Entry {
                                t: (k + 1) * step,
                                seq,
                                control: action.control.clone(),
                                value,
                                writer: "bot".into(),
                                player: 1,
                                as_of: None,
                                arrived: 0,
                            })?;
                        }
                    }
                    Ok(())
                };
                let copier = crate::jumper::Copier { step, emit: &emit };
                let acts = j.act(k, &mut world, iface, &copier);
                emit(&mut world, k, &acts)?;
            }
            let mut acts = Vec::new();
            if let Some(w) = space_walker.as_mut().filter(|_| k + 1 < until) {
                acts.extend(w.act(k, &world, iface));
                let leg = w.leg();
                if legs.last().is_none_or(|(_, l)| *l != leg) {
                    legs.push((k, leg));
                }
            }
            if let Some(f) = fighter.as_mut().filter(|_| k + 1 < until) {
                acts.extend(f.act(k, &world, iface));
            }
            if let Some(r) = roamer.as_mut().filter(|_| k + 1 < until) {
                acts.extend(r.act(k, &mut world, iface));
            }
            let mut held = Vec::new();
            if let Some(w) = space_walker.as_mut() {
                held.append(&mut w.held);
            }
            if let Some(d) = driver.as_mut().filter(|_| k + 1 < until) {
                held.extend(d.act(&world, iface));
            }
            if let Some(p) = pilot.as_mut().filter(|_| k + 1 < until) {
                held.extend(p.act(&world, iface));
            }
            for act in held {
                match act {
                    Act::Stick(a, given) => acts.push((a, Some(*given))),
                    Act::Hold(a, Hold::Press) => acts.push((a, None)),
                    Act::Hold(a, Hold::Release) => {
                        let pressed =
                            gesture(&controls, &iface.actions[a], [a as i32, 0, 0], plants);
                        acts.extend(pressed.into_iter().map(|g| match g {
                            Given::Action { tag: 0, of, values } => {
                                (a, Some(Given::Action { tag: 3, of, values }))
                            }
                            other => (a, Some(other)),
                        }));
                    }
                }
            }
            for (a, given) in acts {
                let action = &iface.actions[a];
                let values = match given {
                    None => gesture(&controls, action, [a as i32, 0, 0], plants),
                    Some(value) => vec![value],
                };
                for value in values {
                    let seq = world.track.get(&action.control).map_or(0, Vec::len) as u32;
                    world.append(Entry {
                        t: (k + 1) * step,
                        seq,
                        control: action.control.clone(),
                        value,
                        writer: "bot".into(),
                        player: 1,
                        as_of: None,
                        arrived: 0,
                    })?;
                }
            }
            let row = match (walker.as_mut(), trained.as_mut()) {
                (Some(b), _) => b.act(k, &world, iface),
                (None, Some(t)) => t.act(k, &world, iface),
                (None, None) => chosen
                    .get(&(k - first))
                    .copied()
                    .filter(|r| iface.listed(&world).contains(r)),
            };
            if k + 1 < until {
                if let Some(row) = row {
                    for value in gesture(&controls, &iface.actions[row[0] as usize], row, plants) {
                        let control = iface.actions[row[0] as usize].control.clone();
                        let seq = world.track.get(&control).map_or(0, Vec::len) as u32;
                        world.append(Entry {
                            t: (k + 1) * step,
                            seq,
                            control,
                            value,
                            writer: "bot".into(),
                            player: 1,
                            as_of: None,
                            arrived: 0,
                        })?;
                    }
                }
            }
        }
        // #860: the policy's rewind drawn at this step, when that many stops lie behind the
        // current one within the depth, stamped at the next step.
        if let Some((draws, depth)) = rewinds.as_ref().filter(|_| k + 1 < until) {
            let behind = world.branches.stops.len().saturating_sub(1) as u64;
            if let Some(&n) = draws
                .get(&k)
                .filter(|n| (1..=behind.min(*depth)).contains(*n))
            {
                world.append(Entry {
                    t: (k + 1) * step,
                    seq: world.track.get(REWIND).map_or(0, Vec::len) as u32,
                    control: REWIND.into(),
                    value: Given::Rewind(To::Stop(n as u32)),
                    writer: "bot".into(),
                    player: 1,
                    as_of: None,
                    arrived: 0,
                })?;
            }
        }
        if let Some(answers) = stand_in.as_ref().filter(|_| k + 1 < until) {
            live.extend(answers.answer(&mut world, k + 1)?);
        }
        // #552: a piece played alone writes its own bits for each drawn step at the next step.
        if k + 1 < until {
            crate::draws::alone(&mut world, &draw_after, (k, step), &mut alone_bits)?;
        }
        let ns: u64 = rec
            .ns
            .as_mut()
            .map(std::mem::take)
            .unwrap_or_default()
            .into_iter()
            .filter(|(i, _)| Some(*i) != bot_i)
            .map(|(_, t)| t)
            .sum();
        step_times.push(ns);
        // Each step's record goes once read: a play keeps no bake.
        rec.steps.clear();
        rec.wholes.clear();
        rec.ranges.clear();
        for (j, i) in own.iter().enumerate() {
            let f = rec
                .fuel
                .get(i)
                .and_then(|f| f.iter().find(|(s, _)| *s == k))
                .map_or(0, |(_, f)| *f);
            fuel[j].push(f);
        }
        if let (true, Some(j), Some(f)) = (
            plants.jumper_in_piece,
            jumper.as_mut(),
            fuel.first_mut().and_then(|f| f.last_mut()),
        ) {
            *f += std::mem::take(&mut j.work) as i64;
        }
        if let (true, Some(w), Some(f)) = (
            plants.walker_in_piece,
            space_walker.as_mut(),
            fuel.first_mut().and_then(|f| f.last_mut()),
        ) {
            *f += std::mem::take(&mut w.work) as i64;
        }
        rec.fuel.clear();
        if let Some(c) = jumper.as_ref().and_then(|j| j.kept.as_ref()?.take()) {
            world.lives = c.lives;
            world.published = c.published;
        }
        for ((_, i, name), v) in paths.iter().zip(&mut values) {
            v.push(world.array(*i, name).map_or(Value::Null, Value::Array));
        }
        for ((_, i, name), (at, last)) in watched.iter().zip(&mut changes) {
            let now = world.array(*i, name).map_or(Value::Null, Value::Array);
            if last.as_ref() != Some(&now) {
                at.push(json!({"step": k, "value": now}));
                *last = Some(now);
            }
        }
        if let Some(f) = frame(k, &world) {
            frames.push(f);
        }
        // The sandbox lets no memory grow, so a memory's size is read as a save keeps it: its
        // 64 KiB pages that hold a nonzero byte.
        if every.is_some_and(|e| (k + 1 - first) % e == 0 || k + 1 == until) {
            let bytes: usize = own
                .iter()
                .map(|i| {
                    let m = world.lives[*i].memory();
                    m.chunks(1 << 16)
                        .filter(|p| p.iter().any(|b| *b != 0))
                        .count()
                        << 16
                })
                .sum();
            memory.push(json!({"step": k, "bytes": bytes}));
        }
    }
    let is_bot = |t: &&Value| bot_i.is_some_and(|b| t["item"] == json!(piece.items[b].id));
    let bot_trap = rec
        .traps
        .iter()
        .find(is_bot)
        .cloned()
        .unwrap_or(Value::Null);
    let trap = rec
        .traps
        .iter()
        .find(|t| !is_bot(t))
        .cloned()
        .unwrap_or(Value::Null);
    let mut ids = own_ids.clone();
    let mut ends = world.deep_hashes();
    if let Some(w) = bound.worlds.as_ref() {
        ids.push(WORLD.into());
        ends.insert(WORLD.into(), json!(w.hash()));
    }
    let end = full(&ends, &ids);
    let checkpoints = checkpoints(
        &rec,
        &own_ids,
        bound.worlds.is_some().then_some(&world_hashes),
    );
    let mut track: Vec<Value> = world
        .entries()
        .iter()
        .filter(|e| e.writer != WORLD)
        .map(Entry::to_json)
        .collect();
    if plants.drops_first_bot_entry {
        if let Some(i) = track.iter().position(|e| e["writer"] == "bot") {
            track.remove(i);
        }
    }
    let values: Map<String, Value> = paths
        .into_iter()
        .zip(values)
        .map(|((p, _, _), v)| (p, Value::Array(v)))
        .collect();
    let changes: Map<String, Value> = watched
        .into_iter()
        .zip(changes)
        .map(|((p, _, _), (at, _))| (p, Value::Array(at)))
        .collect();
    let fuel: Map<String, Value> = own_ids
        .iter()
        .cloned()
        .zip(fuel.into_iter().map(|f| json!(f)))
        .collect();
    let ceilings: Map<String, Value> = own
        .iter()
        .map(|i| {
            (
                piece.items[*i].id.clone(),
                json!(crate::budget::held(piece.class, &piece.items[*i], "app")),
            )
        })
        .collect();
    let nodes = roamer.map(|r| json!({"nodes": r.nodes}));
    let copies = jumper.map(|j| j.copies());
    let legs: Vec<Value> = legs
        .into_iter()
        .map(|(k, mut leg)| {
            if let Some(o) = leg.as_object_mut() {
                o.insert("step".into(), json!(k));
            }
            leg
        })
        .collect();
    let mut reply = json!({
        "ok": true,
        "roamer": nodes,
        "steps": steps,
        "step": step,
        "track": track_hash(&track),
        "entries": track,
        "values": values,
        "changes": changes,
        "trap": trap,
        "bot_trap": bot_trap,
        "step_times": step_times,
        "fuel": fuel,
        "ceilings": ceilings,
        "checkpoints": checkpoints,
        "final": end,
        "frames": frames,
        "memory": memory,
        "off": off.map(|o| o.answer),
        "live": stand_in.map(|_| live),
    });
    if let Some(c) = copies {
        reply["copies"] = c;
    }
    if !legs.is_empty() {
        reply["legs"] = json!(legs);
    }
    Ok(reply)
}
