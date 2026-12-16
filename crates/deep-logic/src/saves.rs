//! Saves (canvas primitives: Logic: saves, Logic: saves across changes; #534). A step that writes
//! a slot number into its item's `request` (or `ends`) array saves that slot once it ends: every
//! item's memory as its pages that hold a nonzero byte, its globals, its arrays and the entries
//! still waiting on each control, bound to the state layout (the program hash, while no program
//! exports `layout_at`), the content and the module set. A save file is one JSON header line with
//! every binding field, so they decode without the state, then the state; it's written under a
//! temporary name and renamed once it reads back whole, and each slot keeps its newest save and
//! the one before it. The viewer opens one into fresh instances, as a seek restores a checkpoint,
//! or a declared migration moves it to the current layout as a new save while the old one stays.

use std::collections::{BTreeMap, VecDeque};
use std::fs;
use std::io::{BufRead, BufReader, Write as _};
use std::path::{Path, PathBuf};
use std::rc::Rc;
use web_time::Instant;

use sha2::Digest as _;

use deep_canvas_sandbox::rewrite::{hash, START};
use deep_sandbox_wasmtime::service::trap_json;
use deep_sandbox_wasmtime::Val;
use deep_sandbox_wasmtime::{Call, Faults, Runner};
use serde_json::{json, Value};

use crate::mirrors::{Pending, WHOLE};
use crate::piece::{memory_bytes, migration_fuel, segments, Item, Piece, MAX_MEMORY, PAGE};
use crate::world::{names, track_of, Entry, Failed, Live, Record, World};
use crate::{Planted, VERSION};

mod across;
pub mod host;
mod layout;

/// One item's carried state, as a save holds it.
struct State {
    failed: bool,
    /// Steps that had run (Logic: turn clock).
    ran: i64,
    memory: Vec<u8>,
    globals: Vec<u64>,
    arrays: Vec<u8>,
    /// A linear write's values before the last step that ran; empty when it only holds.
    prev: Vec<u8>,
    pending: BTreeMap<String, VecDeque<Entry>>,
    /// #211: its world pages, as `pages::State::encode` laid them out.
    pages: Option<Vec<u8>>,
    mirrors: Vec<Pending>,
}

/// The piece's state layout, content and module set: what a save is bound to.
fn binding(piece: &Piece) -> [String; 3] {
    let joined = |f: &dyn Fn(&crate::piece::Item) -> String| match piece.items.as_slice() {
        [one] => f(one),
        all => hash(
            all.iter()
                .map(|i| format!("{} {}\n", i.id, f(i)))
                .collect::<String>()
                .as_bytes(),
        ),
    };
    let content: String = piece
        .items
        .iter()
        .flat_map(|i| &i.assets)
        .map(|(sha, _)| format!("{sha}\n"))
        .collect();
    let mut modules = format!("logic@1\n{}\n", deep_canvas_sandbox::module::INTERFACE);
    if !piece.machine.is_empty() {
        modules.push_str(&format!("{}\n", crate::piece::MACHINE));
    }
    [
        joined(&layout::of),
        hash(content.as_bytes()),
        hash(modules.as_bytes()),
    ]
}

/// An item's state layout (Logic: saves across changes), as saves and carry records bind it.
pub(crate) fn layout_of(item: &crate::piece::Item) -> String {
    layout::of(item)
}

/// The rewritten program, which a save names but isn't bound to.
fn program(piece: &Piece) -> String {
    match piece.items.as_slice() {
        [one] => one.hash.clone(),
        all => hash(
            all.iter()
                .map(|i| format!("{} {}\n", i.id, i.hash))
                .collect::<String>()
                .as_bytes(),
        ),
    }
}

/// A save file's sha256, which names it.
fn file_hash(bytes: &[u8]) -> String {
    sha2::Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn put(out: &mut Vec<u8>, b: &[u8]) {
    out.extend((b.len() as u32).to_le_bytes());
    out.extend(b);
}

fn bits(v: Val) -> u64 {
    match v {
        Val::I32(x) => u64::from(x as u32),
        Val::I64(x) => x as u64,
        Val::F32(x) => u64::from(x),
        Val::F64(x) => x,
        _ => 0,
    }
}

fn val(ty: &str, x: u64) -> Val {
    match ty {
        "i32" => Val::I32(x as u32 as i32),
        "i64" => Val::I64(x as i64),
        "f32" => Val::F32(x as u32),
        _ => Val::F64(x),
    }
}

/// Every logic item's state in piece order (a u32 count, then each one's ID, whether it failed,
/// the steps that had run, its memory's length and the pages that hold a nonzero byte, its mutable
/// globals, its arrays, its linear writes' previous values, its waiting entries, its world pages
/// and each mirror's pending ranges), then each same-machine counter's ID and its steps seen.
fn encode(w: &mut World) -> Vec<u8> {
    let planted = w.planted;
    let mut out = (w.lives.len() as u32).to_le_bytes().to_vec();
    for (item, l) in w.piece.clone().items.iter().zip(w.lives.iter_mut()) {
        put(&mut out, item.id.as_bytes());
        out.push(u8::from(l.failed));
        out.extend(l.ran.to_le_bytes());
        let memory = l.memory().to_vec();
        out.extend((memory.len() as u32).to_le_bytes());
        let mut pages: Vec<(usize, &[u8])> = memory
            .chunks(PAGE as usize)
            .enumerate()
            .filter(|(_, p)| p.iter().any(|b| *b != 0))
            .collect();
        if planted.save_drops_a_page {
            pages.pop();
        }
        out.extend((pages.len() as u32).to_le_bytes());
        for (i, p) in pages {
            out.extend((i as u32).to_le_bytes());
            out.extend(p);
        }
        let globals = if planted.save_drops_globals {
            Vec::new()
        } else {
            l.globals()
        };
        out.extend((globals.len() as u32).to_le_bytes());
        for g in globals {
            out.extend(bits(g).to_le_bytes());
        }
        put(&mut out, &l.arrays);
        let prev: &[u8] = match planted.save_drops_linear_previous {
            true => &[],
            false => &l.prev,
        };
        put(&mut out, prev);
        let pending: BTreeMap<&String, Vec<Value>> = if planted.save_drops_input_position {
            BTreeMap::new()
        } else {
            l.pending
                .iter()
                .map(|(c, q)| (c, q.iter().map(Entry::to_json).collect()))
                .collect()
        };
        put(&mut out, json!(pending).to_string().as_bytes());
        // #211: an item with pages adds its map's entries that differ from init, their bytes
        // once each, its slots and its move queue.
        if let (Some(p), Some(st)) = (&item.pages, &l.paged) {
            put(&mut out, &st.encode(p, planted.save_drops_page_map).0);
        }
        for pending in &l.mirrors {
            let runs = pending.as_deref();
            out.extend(runs.map_or(WHOLE, |r| r.len() as u32).to_le_bytes());
            for r in runs.into_iter().flatten() {
                out.extend(r[0].to_le_bytes());
                out.extend(r[1].to_le_bytes());
            }
        }
    }
    for id in &w.piece.machine {
        put(&mut out, id.as_bytes());
        out.extend(w.seen.to_le_bytes());
    }
    out
}

/// A save's state: each logic item's by ID, then each same-machine counter's steps seen.
type Decoded = (Vec<(String, State)>, Vec<(String, u64)>);

/// The state's items by ID, or None when it doesn't decode or holds more logic items than
/// `items`, whose world pages and mirrors say what each item's state holds.
fn decode(mut b: &[u8], items: &[Item]) -> Option<Decoded> {
    fn take<'a>(b: &mut &'a [u8], n: usize) -> Option<&'a [u8]> {
        let (head, rest) = (b.get(..n)?, b.get(n..)?);
        *b = rest;
        Some(head)
    }
    fn u32_of(b: &mut &[u8]) -> Option<usize> {
        Some(u32::from_le_bytes(take(b, 4)?.try_into().ok()?) as usize)
    }
    fn sized<'a>(b: &mut &'a [u8]) -> Option<&'a [u8]> {
        let n = u32_of(b)?;
        take(b, n)
    }
    let mut out = Vec::new();
    let count = Some(u32_of(&mut b)?).filter(|n| *n <= items.len())?;
    for item in items.iter().take(count) {
        let id = String::from_utf8(sized(&mut b)?.to_vec()).ok()?;
        let failed = match take(&mut b, 1)? {
            [0] => false,
            [1] => true,
            _ => return None,
        };
        let ran = i64::from_le_bytes(take(&mut b, 8)?.try_into().ok()?);
        let mut memory = vec![0; Some(u32_of(&mut b)?).filter(|n| *n as u64 <= MAX_MEMORY)?];
        for _ in 0..u32_of(&mut b)? {
            let at = u32_of(&mut b)? * PAGE as usize;
            memory
                .get_mut(at..at + PAGE as usize)?
                .copy_from_slice(take(&mut b, PAGE as usize)?);
        }
        let globals = (0..u32_of(&mut b)?)
            .map(|_| Some(u64::from_le_bytes(take(&mut b, 8)?.try_into().ok()?)))
            .collect::<Option<_>>()?;
        let arrays = sized(&mut b)?.to_vec();
        let prev = sized(&mut b)?.to_vec();
        let waiting: BTreeMap<String, Vec<Value>> = serde_json::from_slice(sized(&mut b)?).ok()?;
        let pending = waiting
            .into_iter()
            .map(|(c, q)| Some((c, q.iter().map(Entry::parse).collect::<Option<_>>()?)))
            .collect::<Option<_>>()?;
        let pages = match item.pages {
            Some(_) => Some(sized(&mut b)?.to_vec()),
            None => None,
        };
        let mirrors = item
            .mirrors
            .iter()
            .map(|m| match u32_of(&mut b)? as u32 {
                WHOLE => Some(None),
                n => Some(Some(
                    (0..n)
                        .map(|_| Some([u32_of(&mut b)? as u32, u32_of(&mut b)? as u32]))
                        .map(|r| r.filter(|[a, z]| a <= z && *z <= m.count))
                        .collect::<Option<Vec<_>>>()?,
                )),
            })
            .collect::<Option<_>>()?;
        out.push((
            id,
            State {
                failed,
                ran,
                memory,
                globals,
                arrays,
                prev,
                pending,
                pages,
                mirrors,
            },
        ));
    }
    let mut machine = Vec::new();
    while !b.is_empty() {
        let id = String::from_utf8(sized(&mut b)?.to_vec()).ok()?;
        machine.push((id, u64::from_le_bytes(take(&mut b, 8)?.try_into().ok()?)));
    }
    Some((out, machine))
}

/// A save in the folder: its name's hash and its header.
struct Listed {
    hash: String,
    path: PathBuf,
    header: Value,
}

impl Listed {
    /// Its bytes, when they still have the hash it's named by.
    fn whole(&self) -> Option<Vec<u8>> {
        fs::read(&self.path)
            .ok()
            .filter(|b| file_hash(b) == self.hash)
    }
}

/// Slot `slot`'s saves in the folder whose header decodes, newest first.
fn listed(dir: &Path, slot: i64) -> Vec<Listed> {
    let mut out: Vec<Listed> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let path = e.path();
            let hash_of = path
                .file_name()?
                .to_str()?
                .strip_suffix(".save")?
                .to_string();
            let mut line = String::new();
            BufReader::new(fs::File::open(&path).ok()?)
                .read_line(&mut line)
                .ok()?;
            let header: Value = serde_json::from_str(&line).ok()?;
            (header["slot"] == json!(slot)).then_some(Listed {
                hash: hash_of,
                path,
                header,
            })
        })
        .collect();
    out.sort_by_key(|s| std::cmp::Reverse(s.header["seq"].as_u64()));
    out
}

/// The saves in the folder whose header line doesn't decode: cut short or damaged before any
/// slot can be read from them.
fn headless(dir: &Path) -> Vec<Value> {
    fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter_map(|path| {
            let hash_of = path
                .file_name()?
                .to_str()?
                .strip_suffix(".save")?
                .to_string();
            let mut line = String::new();
            let read = fs::File::open(&path)
                .ok()
                .and_then(|f| BufReader::new(f).read_line(&mut line).ok());
            let fine = read.is_some() && serde_json::from_str::<Value>(&line).is_ok();
            (!fine).then(|| json!({"hash": hash_of, "file": path}))
        })
        .collect()
}

/// A save a step asked for where no folder keeps the piece's saves, as in the web player (Export:
/// web player): its host numbers it in its slot and stores its bytes whole.
pub struct Held {
    pub item: String,
    pub slot: i32,
    pub step: i64,
    pub ended: bool,
    /// Each item's full-state hash when it was written.
    pub deep_hash: serde_json::Map<String, Value>,
    header: Value,
    state: Vec<u8>,
}

impl Held {
    /// Its bytes as its slot's save number `seq`, which their sha256 names.
    pub fn bytes(&self, seq: u64) -> Vec<u8> {
        file_bytes(&self.header, seq, &self.state)
    }
}

/// A save's bytes: its header with its number in its slot, a line end, then its state.
fn file_bytes(header: &Value, seq: u64, state: &[u8]) -> Vec<u8> {
    let mut header = header.clone();
    header["seq"] = json!(seq);
    let mut bytes = header.to_string().into_bytes();
    bytes.push(b'\n');
    bytes.extend(state);
    bytes
}

/// The world's state now, at step `k`, as a save of `slot`: its header, whose `seq` its store
/// sets, and its state.
fn made(w: &mut World, k: i64, slot: i32, ended: bool) -> (Value, Vec<u8>) {
    let piece = w.piece.clone();
    let len = piece.items.first().map_or(0, |i| i.step);
    let mut read: Vec<&Entry> = w
        .track
        .values()
        .flatten()
        .filter(|e| e.t <= (k - 1) * len)
        .collect();
    read.sort_by_key(|e| (e.t, e.player, e.seq));
    let track = hash(
        json!(read.iter().map(|e| e.to_json()).collect::<Vec<_>>())
            .to_string()
            .as_bytes(),
    );
    let mut input_at = serde_json::Map::new();
    let mut changed = Vec::new();
    let (mut ranges, mut layouts) = (serde_json::Map::new(), serde_json::Map::new());
    let (mut globals, mut programs) = (serde_json::Map::new(), serde_json::Map::new());
    for (item, l) in piece.items.iter().zip(w.lives.iter_mut()) {
        ranges.insert(item.id.clone(), across::ranges(&item.given));
        globals.insert(item.id.clone(), across::globals(&item.bytes));
        programs.insert(item.id.clone(), json!(item.program));
        if let Some(b) = layout::bytes(&item.given) {
            use base64::Engine as _;
            let b64 = base64::engine::general_purpose::STANDARD.encode(b);
            layouts.insert(item.id.clone(), json!(b64));
        }
        let read: serde_json::Map<String, Value> = l
            .cursor
            .iter()
            .map(|(c, n)| {
                (
                    c.clone(),
                    json!(n.saturating_sub(l.pending.get(c).map_or(0, VecDeque::len))),
                )
            })
            .collect();
        input_at.insert(item.id.clone(), Value::Object(read));
        let memory = l.memory();
        for (segment, at, bytes) in segments(&item.given) {
            if let Some(j) = bytes
                .iter()
                .zip(&memory[at as usize..])
                .position(|(a, b)| a != b)
            {
                changed.push(json!({"item": item.id, "segment": segment, "offset": at + j as u64}));
            }
        }
    }
    let [layout, content, modules] = binding(&piece);
    let mut header = json!({
        "slot": slot, "layout": layout, "content": content, "modules": modules,
        "runtime": hash(format!("{VERSION}\nwasmtime {}\n", deep_sandbox_wasmtime::WASMTIME).as_bytes()),
        "document": piece.document, "program": program(&piece), "step": k, "input_at": input_at, "track": track,
        "ended": ended, "fingerprint": fingerprint(w), "segments": changed, "ranges": ranges, "layouts": layouts,
        "globals": globals, "programs": programs, "deep_hash": w.deep_hashes(), "seq": 0,
    });
    // #860: a piece with rewind keeps its current branch, its closed branches within depth and
    // the seen values it carries, so a loaded save rewinds as the run did.
    if let Some(r) = &piece.rewind {
        header["branch"] = w.branch_saved(k, r);
    }
    // #211: each item's page map entries and page bytes the save holds beside its memory.
    if let Some(pages) = pages_held(w) {
        header["pages"] = pages;
    }
    (header, encode(w))
}

/// #211: each item with pages' map entries and page bytes a save of the world now holds.
fn pages_held(w: &World) -> Option<Value> {
    let mut out = serde_json::Map::new();
    for (item, l) in w.piece.items.iter().zip(&w.lives) {
        if let (Some(p), Some(st)) = (&item.pages, &l.paged) {
            let (entries, bytes) = st.save_counts(p, w.planted.save_drops_page_map);
            out.insert(item.id.clone(), json!({"entries": entries, "bytes": bytes}));
        }
    }
    (!out.is_empty()).then_some(Value::Object(out))
}

/// Writes the world's state now, at step `k`, as a save of `slot`: under a temporary name, renamed
/// once it reads back whole; then the slot keeps it and its last good save before it (only it,
/// once ended).
fn write(w: &mut World, k: i64, slot: i32, ended: bool) -> Result<(String, PathBuf, bool), String> {
    let dir = w.saves_dir.clone().ok_or("no saves folder")?;
    let (header, state) = made(w, k, slot, ended);
    let keeps = w.planted.ended_keeps_earlier_save;
    store(&dir, slot, ended, &header, &state, keeps)
}

/// #553: a save a match held until its step was confirmed, written into `dir` as a step writes
/// one: `{item, slot, step, hash, file, ended, deep_hash}`. A slot whose newest save is ended takes
/// no later one.
pub fn store_held(dir: &Path, h: &Held) -> Result<Value, Value> {
    let failed = |what: String| json!({"ok": false, "code": "save_failed", "item": h.item, "slot": h.slot, "step": h.step, "what": what});
    fs::create_dir_all(dir).map_err(|e| failed(format!("{}: {e}", dir.display())))?;
    if listed(dir, h.slot.into())
        .first()
        .is_some_and(|s| s.header["ended"] == json!(true))
    {
        return Ok(Value::Null);
    }
    let (hash, file, _) =
        store(dir, h.slot, h.ended, &h.header, &h.state, false).map_err(failed)?;
    Ok(
        json!({"item": h.item, "slot": h.slot, "step": h.step, "hash": hash, "file": file,
              "ended": h.ended, "deep_hash": h.deep_hash}),
    )
}

/// A save's header and state written into `dir` under a temporary name, renamed once it reads
/// back whole; then the slot keeps it and its last good save before it (only it, once ended,
/// unless `keeps`).
fn store(
    dir: &Path,
    slot: i32,
    ended: bool,
    header: &Value,
    state: &[u8],
    keeps: bool,
) -> Result<(String, PathBuf, bool), String> {
    let ours = listed(dir, slot.into());
    let seq = ours
        .first()
        .and_then(|s| s.header["seq"].as_u64())
        .map_or(1, |n| n + 1);
    let bytes = file_bytes(header, seq, state);
    let io = |e: std::io::Error| format!("{}: {e}", dir.display());
    // Hashed, written, synced, read back and renamed on a writer thread, never the caller's.
    let (sha, path, on_main) = std::thread::scope(|s| {
        s.spawn(|| {
            let on_main = std::thread::current().name() == Some("main");
            let sha = file_hash(&bytes);
            let tmp = dir.join(format!("{sha}.tmp"));
            let mut f = fs::File::create(&tmp).map_err(io)?;
            f.write_all(&bytes)
                .and_then(|()| f.sync_all())
                .map_err(io)?;
            if fs::read(&tmp).map(|b| file_hash(&b)).map_err(io)? != sha {
                let _ = fs::remove_file(&tmp);
                return Err(format!("the save of slot {slot} didn't read back whole"));
            }
            let path = dir.join(format!("{sha}.save"));
            fs::rename(&tmp, &path).map_err(io)?;
            Ok((sha, path, on_main))
        })
        .join()
        .map_err(|_| "the save writer panicked".to_string())?
    })?;
    let good = if ended && !keeps {
        None
    } else {
        ours.iter().position(|s| s.whole().is_some())
    };
    for (_, old) in ours.iter().enumerate().filter(|(i, _)| Some(*i) != good) {
        fs::remove_file(&old.path).map_err(io)?;
    }
    Ok((sha, path, on_main))
}

/// The adapter fingerprint a save that holds same-machine state binds, or null when it holds none.
fn fingerprint(w: &World) -> Value {
    if w.piece.machine.is_empty() {
        Value::Null
    } else {
        json!(w.adapter)
    }
}

/// The saves the steps before step `k` asked for, written now that every item is at step k, or
/// held for the host where no folder keeps them. A slot whose newest save is ended opens only at
/// that end, so it takes no later save.
pub(crate) fn due(w: &mut World, k: i64, ended_at: Instant) {
    let started = Instant::now();
    asked(w, k, ended_at);
    w.saves_ns += started.elapsed().as_nanos() as u64;
}

impl World {
    /// Whether its steps' saves and records are written or held: with a saves folder, a host's
    /// store, or a profile (#276), whose records a match holds until they're confirmed.
    pub(crate) fn keeps(&self) -> bool {
        let profile = self.piece.items.iter().any(|i| i.profile.is_some());
        self.saves_dir.is_some() || self.held.is_some() || profile
    }
}

fn asked(w: &mut World, k: i64, ended_at: Instant) {
    crate::profile::due(w, k);
    if w.saves_dir.is_none() && w.held.is_none() {
        return;
    }
    crate::carry::due(w, k);
    let asked: Vec<(usize, i32, bool)> = w
        .lives
        .iter_mut()
        .enumerate()
        .filter_map(|(i, l)| l.asked.take().map(|(s, e)| (i, s, e)))
        .collect();
    for (i, slot, ended) in asked {
        if w.held.is_some() {
            let (header, state) = made(w, k, slot, ended);
            let save = Held {
                item: w.piece.items[i].id.clone(),
                slot,
                step: k,
                ended,
                deep_hash: w.deep_hashes(),
                header,
                state,
            };
            w.held.get_or_insert_with(Vec::new).push(save);
            continue;
        }
        let dir = w.saves_dir.clone().unwrap_or_default();
        if listed(&dir, slot.into())
            .first()
            .is_some_and(|s| s.header["ended"] == json!(true))
        {
            continue;
        }
        let out = match write(w, k, slot, ended) {
            Ok((hash, file, on_main)) => {
                let write_ns = ended_at.elapsed().as_nanos() as u64;
                let mut out = json!({
                    "item": w.piece.items[i].id, "slot": slot, "step": k, "hash": hash, "file": file, "ended": ended,
                    "deep_hash": w.deep_hashes(), "write_ns": write_ns, "on_ui_thread": on_main,
                });
                if let Some(pages) = pages_held(w) {
                    out["pages"] = pages;
                }
                out
            }
            Err(e) => {
                json!({"ok": false, "code": "save_failed", "item": w.piece.items[i].id, "slot": slot, "step": k, "what": e})
            }
        };
        w.saved.push(out);
    }
}

/// The saves the world wrote since the last call, or the first that failed.
pub fn written(w: &mut World) -> Result<Value, Value> {
    let saved = std::mem::take(&mut w.saved);
    match saved.iter().find(|s| s["ok"] == json!(false)) {
        Some(f) => Err(f.clone()),
        None => Ok(Value::Array(saved)),
    }
}

/// A fresh instance per item holding the saved state at step `k`, as a restore loads a
/// checkpoint: zeroed memory with the save's pages, its globals and arrays, the entries still
/// waiting, and each control's track read through step k − 1. A state that doesn't fit the
/// item's program is refused, naming the item.
fn opened(
    piece: &Rc<Piece>,
    track: &[Entry],
    planted: Planted,
    k: i64,
    states: Vec<State>,
    seen: u64,
) -> Result<World, Failed> {
    // A save's step is one a run reaches: at least 1, and its time fits a flick count.
    if k < 1 || piece.items.iter().any(|i| k.checked_mul(i.step).is_none()) {
        return Err(json!({"code": "save_refused", "differs": [{"what": "state"}]}));
    }
    let track = track_of(track);
    let mut lives = Vec::new();
    for (item, mut s) in piece.items.iter().zip(states) {
        let types = names(&item.bytes).globals;
        let globals_fit =
            s.globals.len() == types.len() || (planted.save_drops_globals && s.globals.is_empty());
        if !globals_fit {
            return Err(
                json!({"code": "save_refused", "differs": [{"what": "globals", "item": item.id, "save": s.globals.len(), "piece": types.len()}]}),
            );
        }
        if s.memory.len() as u64 != memory_bytes(&item.bytes)
            || s.arrays.len() != item.layout.size("writes") as usize
            || !(s.prev.is_empty() || s.prev.len() == s.arrays.len())
            || !(0..=k).contains(&s.ran)
        {
            return Err(
                json!({"code": "save_refused", "differs": [{"what": "state", "item": item.id}]}),
            );
        }
        if planted.open_reapplies_segments {
            for (_, at, bytes) in segments(&item.given) {
                s.memory[at as usize..][..bytes.len()].copy_from_slice(&bytes);
            }
        }
        let globals: Vec<Val> = types
            .iter()
            .zip(&s.globals)
            .map(|((_, ty), x)| val(ty, *x))
            .collect();
        let mut live: Live = World::load(&item.bytes, item, &s.memory, &globals, &planted)?;
        live.failed = s.failed;
        live.next = k;
        // As a restore: the step before the save's ran last (Logic: turn clock).
        live.ran = s.ran;
        live.last = k - 1;
        live.prev = match s.prev.is_empty() && item.writes.iter().any(|w| w.linear) {
            true => vec![0; s.arrays.len()],
            false => s.prev,
        };
        live.arrays = s.arrays;
        live.pending = s.pending;
        live.mirrors = s.mirrors;
        // #211: the world pages: init's map under the save's entries, its slots and queue.
        if let Some(p) = &item.pages {
            let store = crate::pages::new_store(p, planted.page_store);
            let st = s
                .pages
                .as_deref()
                .and_then(|b| crate::pages::State::decode(p, store, b));
            live.paged = Some(st.ok_or_else(
                || json!({"code": "save_refused", "differs": [{"what": "pages", "item": item.id}]}),
            )?);
        }
        live.cursor = track
            .iter()
            .map(|(c, list)| {
                (
                    c.clone(),
                    list.iter().filter(|e| e.t <= (k - 1) * item.step).count(),
                )
            })
            .collect();
        lives.push(live);
    }
    Ok(World::of(piece.clone(), track, lives, planted, seen))
}

/// Opens slot `slot`'s newest save that reads back whole, straight or through a declared
/// migration, then plays the track on to step `steps` − 1, on `adapter`, giving `frames`.
#[allow(clippy::too_many_arguments)]
pub fn open(
    piece: Rc<Piece>,
    dir: &Path,
    slot: i64,
    track: &[Entry],
    steps: i64,
    planted: Planted,
    adapter: &str,
    frames: Option<&Value>,
) -> Result<Value, Value> {
    let started = Instant::now();
    let all = listed(dir, slot);
    let mut damaged = headless(dir);
    // Each newer save that reads back whole but opens to another full-state hash than it recorded.
    let mut refused = Vec::new();
    let mut chosen = None;
    for s in &all {
        let Some(bytes) = s.whole() else {
            damaged.push(json!({"hash": s.hash, "file": s.path}));
            continue;
        };
        let mut rec = Record::default();
        let file = Some((dir, s.path.as_path()));
        match whole(
            &piece, file, &s.hash, &s.header, &bytes, &damaged, track, planted, adapter, &mut rec,
        ) {
            Ok((w, via)) => {
                chosen = Some((w, via, rec));
                break;
            }
            Err(e) if e["code"] == "state_differs" => {
                refused.push(json!({"hash": s.hash, "file": s.path, "differs": e["differs"]}));
            }
            Err(e) => return Err(e),
        }
    }
    let open_ns = started.elapsed().as_nanos() as u64;
    let Some((mut w, mut via, mut rec)) = chosen else {
        return Err(
            json!({"ok": false, "code": "no_save", "slot": slot, "damaged": damaged, "refused": refused}),
        );
    };
    let migration = via.as_object_mut().and_then(|v| v.remove("migration"));
    let k = via["step"].as_i64().unwrap_or(0);
    // The closed branches the save holds, before the run plays on.
    let closed = w.branches.closed_json();
    let deep = w.deep_hashes();
    let at_open: crate::frames::RegionsBeforeAndAfterStep = w
        .lives
        .iter()
        .zip(&w.published)
        .map(|(l, a)| (l.prev.clone(), a.clone()))
        .collect();
    w.run(steps, &mut rec, &mut |_, _| {});
    let saves = written(&mut w)?;
    let frames = crate::frames(&piece, frames, &rec, Some((k, &at_open)), &planted)?;
    Ok(json!({
        "ok": true, "opened": via, "damaged": damaged, "refused": refused, "open_ns": open_ns, "migration": migration, "deep_hash": deep, "steps": rec.steps_json(&piece, None),
        "checkpoints": rec.checkpoints, "traps": crate::libraries_in(&piece, rec.traps), "saves": saves, "frames": frames,
        "closed": closed,
    }))
}

/// A save's bytes, named by `hash`, opened by the viewer where no folder keeps the piece's saves,
/// as in the web player (Export: web player): the world at the save's step, its opened state
/// `rec`'s first checkpoint, and how it opened. A save that doesn't hash to its name is refused
/// as damaged, and one whose layout, content or module set differs is refused, naming what
/// differs.
pub fn open_held(
    piece: &Rc<Piece>,
    hash: &str,
    bytes: &[u8],
    track: &[Entry],
    adapter: &str,
    rec: &mut Record,
) -> Result<(World, Value), Value> {
    let header = bytes
        .split(|b| *b == b'\n')
        .next()
        .and_then(|line| serde_json::from_slice::<Value>(line).ok())
        .filter(|_| file_hash(bytes) == hash);
    let Some(header) = header else {
        return Err(json!({"ok": false, "code": "save_damaged", "damaged": [{"hash": hash}]}));
    };
    whole(
        piece,
        None,
        hash,
        &header,
        bytes,
        &[],
        track,
        Planted::default(),
        adapter,
        rec,
    )
}

/// The whole save `hash` with header `h` opened at its step into fresh instances, straight or,
/// with a folder, through a declared migration, on `adapter`: the world, with the opened state as
/// `rec`'s first checkpoint, and how it opened. Its later saves go to its folder `dir` (the
/// save's own file beside it), or are held for the host without one.
#[allow(clippy::too_many_arguments)]
fn whole(
    piece: &Rc<Piece>,
    dir: Option<(&Path, &Path)>,
    hash: &str,
    h: &Value,
    bytes: &[u8],
    damaged: &[Value],
    track: &[Entry],
    planted: Planted,
    adapter: &str,
    rec: &mut Record,
) -> Result<(World, Value), Value> {
    let k = h["step"].as_i64().unwrap_or(0);
    let ended = h["ended"] == json!(true);
    // #860: a save of a piece with rewind reads its own current branch up to the save, then the
    // given track's entries after it.
    let len = piece.items.first().map_or(1, |i| i.step);
    let branch = match h.get("branch").filter(|_| piece.rewind.is_some()) {
        None => None,
        Some(b) => Some(crate::world::branch_opened(b).ok_or_else(|| {
            json!({"ok": false, "code": "save_refused", "save": hash, "differs": [{"what": "branch"}]})
        })?),
    };
    let mut on: Vec<Entry> = track.to_vec();
    if let Some((_, read)) = &branch {
        on = read.clone();
        on.extend(track.iter().filter(|e| e.t > (k - 1) * len).cloned());
    }
    for e in on.iter().filter(|e| e.control == crate::world::REWIND) {
        crate::world::fits(piece, e)?;
    }
    let track = &on[..];
    let ours = binding(piece);
    let differs: Vec<Value> = ["layout", "content", "modules"]
        .iter()
        .zip(&ours)
        .filter(|(f, v)| h[**f].as_str() != Some(v.as_str()))
        .map(|(f, v)| json!({"what": f, "save": h[*f], "piece": v}))
        .collect();
    // Same-machine state opens only on the adapter that wrote it; no migration moves it.
    let other = h["fingerprint"].as_str().filter(|f| *f != adapter);
    let refused = |code: &str, mut extra: Value| {
        let mut out = json!({"ok": false, "code": code, "save": hash, "damaged": damaged});
        if let (Some(o), Some(e)) = (out.as_object_mut(), extra.as_object_mut()) {
            o.append(e);
        }
        out
    };
    let fits = |e: Value| {
        if e["code"] == "save_refused" {
            refused("save_refused", e)
        } else {
            e
        }
    };
    let state = bytes
        .iter()
        .position(|b| *b == b'\n')
        .and_then(|n| decode(&bytes[n + 1..], &piece.items));
    let mut via = match dir {
        Some((_, file)) => json!({"hash": hash, "file": file, "step": k, "via": "straight"}),
        None => json!({"hash": hash, "step": k, "via": "straight"}),
    };
    if let Some(f) = other {
        let mut differs = differs;
        differs.push(json!({"what": "fingerprint", "save": f, "piece": adapter}));
        return Err(refused("save_refused", json!({"differs": differs})));
    }
    // Each counter's steps seen; they all count the same steps.
    let seen = |m: &[(String, u64)]| m.first().map_or(0, |(_, n)| *n);
    let mut w = if differs.is_empty() {
        let state = state.filter(|(s, m)| {
            s.iter()
                .map(|(id, _)| id)
                .eq(piece.items.iter().map(|i| &i.id))
                && m.iter().map(|(id, _)| id).eq(piece.machine.iter())
        });
        let Some((state, machine)) = state else {
            return Err(refused(
                "save_refused",
                json!({"differs": [{"what": "state"}]}),
            ));
        };
        let mut states: Vec<State> = state.into_iter().map(|(_, s)| s).collect();
        // The program's mutable globals match the save's in count and type, or it's refused.
        let globals: Vec<Value> = piece
            .items
            .iter()
            .zip(&states)
            .filter(|_| !planted.save_drops_globals)
            .filter_map(|(item, s)| across::globals_differ(item, h, s.globals.len()))
            .collect();
        if !globals.is_empty() {
            return Err(refused("save_refused", json!({"differs": globals})));
        }
        // Under a changed program with the same layout, its segments follow the save's pages.
        if h["program"].as_str() != Some(program(piece).as_str()) {
            let differs: Vec<Value> = piece
                .items
                .iter()
                .zip(states.iter_mut())
                .filter_map(|(item, s)| {
                    across::onto(item, h, &mut s.memory, planted.open_writes_new_segments).err()
                })
                .flatten()
                .collect();
            if !differs.is_empty() {
                return Err(refused("save_refused", json!({"differs": differs})));
            }
        }
        opened(piece, track, planted, k, states, seen(&machine)).map_err(fits)?
    } else {
        let from = [&h["layout"], &h["content"], &h["modules"]];
        let migration = piece
            .items
            .iter()
            .flat_map(|i| i.saves.iter().flat_map(|s| &s.migrate))
            .find(|m| m.from.iter().zip(from).all(|(a, b)| b.as_str() == Some(a)));
        // A migration leaves its new save in the piece's folder, so it runs only where one keeps them.
        let (Some(m), Some((dir, _))) = (migration, dir) else {
            // Under a changed program, bytes the game left inside a data segment are refused too.
            let mut differs = differs;
            if differs.iter().any(|d| d["what"] == "layout") {
                differs.extend(h["segments"].as_array().into_iter().flatten().map(|s| json!({"what": "segment", "item": s["item"], "segment": s["segment"], "offset": s["offset"]})));
                // When both layouts carry a field table, every field that differs, with its class.
                if let (Some(d), [item]) = (
                    differs.iter_mut().find(|d| d["what"] == "layout"),
                    piece.items.as_slice(),
                ) {
                    use base64::Engine as _;
                    let theirs = h["layouts"][&item.id]
                        .as_str()
                        .and_then(|b| base64::engine::general_purpose::STANDARD.decode(b).ok());
                    if let (Some(old), Some(new)) = (theirs, layout::bytes(&item.given)) {
                        let mut fields = layout::field_changes(&old, &new);
                        if planted.refusal_names_first_field {
                            fields.truncate(1);
                        }
                        if !fields.is_empty() {
                            d["fields"] = json!(fields);
                        }
                    }
                }
            }
            return Err(refused("save_refused", json!({"differs": differs})));
        };
        let failed = |what: &str, trap: Value| {
            refused(
                "migration_failed",
                json!({"by": m.by, "what": what, "trap": trap}),
            )
        };
        let (machine, logic) = state.map_or((Vec::new(), Vec::new()), |(s, m)| (m, s));
        let ([(_, old)], [item]) = (logic.as_slice(), piece.items.as_slice()) else {
            return Err(failed(
                "a migration moves one logic item's saved state, and this one doesn't decode",
                Value::Null,
            ));
        };
        let (new, run) =
            migrate(m, old, item, planted).map_err(|(what, trap)| failed(&what, trap))?;
        let mut w = opened(piece, track, planted, k, vec![new], seen(&machine)).map_err(fits)?;
        w.saves_dir = Some(dir.to_path_buf());
        w.adapter = adapter.to_string();
        let slot = h["slot"].as_i64().unwrap_or(0) as i32;
        let (new, file, _) = write(&mut w, k, slot, ended)
            .map_err(|e| refused("save_failed", json!({"what": e})))?;
        via = json!({"hash": new, "file": file, "step": k, "via": "migration", "from": hash, "migration": run});
        w
    };
    match dir {
        Some((dir, _)) => w.saves_dir = Some(dir.to_path_buf()),
        None => w.held = Some(Vec::new()),
    }
    w.adapter = adapter.to_string();
    if let Some((b, _)) = branch {
        w.branches = b;
    }
    // A save opened under the program that wrote it opens at the full-state hashes it recorded.
    // #534's and #211's planted saves and opens are wrong programs from before that check, so
    // they skip it.
    let unchecked = planted.save_drops_globals
        || planted.save_drops_input_position
        || planted.open_reapplies_segments
        || planted.save_drops_page_map;
    // Each item's full-state hash, taken once: checked, then the opened checkpoint's.
    let deep = w.deep_hashes();
    if via["via"] == "straight"
        && !unchecked
        && h["program"].as_str() == Some(program(piece).as_str())
    {
        let theirs = h["deep_hash"].as_object().cloned().unwrap_or_default();
        let differs: Vec<Value> = deep
            .clone()
            .into_iter()
            .filter(|(id, mine)| theirs.get(id).is_some_and(|t| t != mine))
            .map(|(id, mine)| {
                let module = if piece.machine.contains(&id) { crate::piece::MACHINE } else { "logic" };
                json!({"what": "state", "module": module, "item": id, "save": theirs[&id], "piece": mine})
            })
            .collect();
        if !differs.is_empty() {
            return Err(
                json!({"ok": false, "code": "state_differs", "save": hash, "differs": differs}),
            );
        }
    }
    let of = |id: &str| {
        deep.get(id)
            .and_then(Value::as_str)
            .and_then(|h| u64::from_str_radix(h, 16).ok())
            .unwrap_or_default()
    };
    for (item, l) in piece.items.iter().zip(w.lives.iter_mut()) {
        rec.checkpoint(&item.id, k, of(&item.id), &l.arrays);
        l.checked = Some(k);
    }
    for m in &piece.machine {
        rec.checkpoint(m, k, of(m), &[]);
    }
    Ok((w, via))
}

/// Runs a migration once under its budget: the old state block at `old_at`, the remap table at
/// `remap_at`, and `migrate()`, whose block at `new_at` becomes the new memory and globals.
/// A block is a u32 memory length, the memory, a u32 global count and 8 bytes a global.
fn migrate(
    m: &crate::piece::Migration,
    old: &State,
    item: &crate::piece::Item,
    planted: Planted,
) -> Result<(State, Value), (String, Value)> {
    let fail = |e: String| (e, Value::Null);
    let mut block = (old.memory.len() as u32).to_le_bytes().to_vec();
    block.extend(&old.memory);
    block.extend((old.globals.len() as u32).to_le_bytes());
    for g in &old.globals {
        block.extend(g.to_le_bytes());
    }
    let mut r = Runner::new(&m.bytes, Faults::default(), true).map_err(fail)?;
    let at = |r: &mut Runner, g: &str| match r.global(g) {
        Some(Val::I32(a)) => a as u32 as usize,
        _ => 0,
    };
    let (old_at, remap_at, new_at) = (
        at(&mut r, "old_at"),
        at(&mut r, "remap_at"),
        at(&mut r, "new_at"),
    );
    let started = Instant::now();
    r.write("memory", old_at, &block).map_err(fail)?;
    if let Some(table) = &m.remap {
        r.write("memory", remap_at, table).map_err(fail)?;
    }
    let size = memory_bytes(&item.bytes) as usize;
    let allowed = old.memory.len() as u64 + size as u64 + 4 * 1024 * 1024;
    if memory_bytes(&m.bytes) > allowed {
        return Err(fail(format!("the migration {} declares {} bytes of memory; its budget is the new memory plus the old plus 4 MiB, {allowed}", m.by, memory_bytes(&m.bytes))));
    }
    let fuel = if planted.migration_runs_under_step_budget {
        item.fuel
    } else {
        migration_fuel((old.memory.len() + size) as u64)
    };
    let mut used = 0;
    let starts = r.exports(START);
    for export in [START, "migrate"]
        .into_iter()
        .filter(|e| *e != START || starts)
    {
        let out = r
            .call(&Call {
                export: export.into(),
                args: vec![],
                fuel,
                stack: 262_144,
                deadline: None,
            })
            .map_err(fail)?;
        if let Some(Val::I64(left)) = r.global(deep_canvas_sandbox::rewrite::FUEL) {
            used += (fuel - left).clamp(0, fuel);
        }
        if out.trap.is_some() {
            return Err((
                format!("the migration {} trapped", m.by),
                trap_json(&out.trap),
            ));
        }
    }
    let memory = r.memory("memory").unwrap_or(&[]);
    let globals = names(&item.bytes).globals.len();
    let read = |at: usize, n: usize| memory.get(at..at + n);
    let n = read(new_at, 4).map_or(0, |b| {
        u32::from_le_bytes(b.try_into().expect("4 bytes")) as usize
    });
    let g_at = new_at + 4 + n;
    let g = read(g_at, 4).map_or(0, |b| {
        u32::from_le_bytes(b.try_into().expect("4 bytes")) as usize
    });
    let (Some(new_memory), Some(new_globals)) = (
        read(new_at + 4, n).filter(|_| n == size),
        read(g_at + 4, 8 * g).filter(|_| g == globals),
    ) else {
        return Err(fail(format!("the migration's new state holds {n} bytes of memory and {g} globals; the program has {size} and {globals}")));
    };
    let state = State {
        failed: old.failed,
        ran: old.ran,
        memory: new_memory.to_vec(),
        globals: new_globals
            .chunks(8)
            .map(|c| u64::from_le_bytes(c.try_into().expect("8 bytes")))
            .collect(),
        arrays: old.arrays.clone(),
        prev: old.prev.clone(),
        pending: old.pending.clone(),
        // #211: a migration moves memory; the world pages and mirrors carry as they were.
        pages: old.pages.clone(),
        mirrors: old.mirrors.clone(),
    };
    let budget = json!({"fuel": fuel, "memory": allowed, "stack": 262_144});
    let run = json!({"by": m.by, "fuel": used, "ns": started.elapsed().as_nanos() as u64, "budget": budget});
    Ok((state, run))
}
