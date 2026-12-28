//! The logic module's steps (canvas primitives: Logic `logic@1`, Logic: checkpoints and bake;
//! #531). Step k of an item runs at k times its step length: the logic module fills the read
//! region in declaration order (each read control's entries stamped since the last step, each
//! read array as earlier steps left it, then the step's seed), clears the page bitmap to the pages
//! its own writes touched, calls `step(k)` under the item's fuel and stack, and copies the write
//! region into the item's arrays. A trap freezes only its item. Checkpoints hold memory and the
//! program's globals: the first and every eighth the whole memory, the rest the pages the bitmap
//! marked since the one before. A restore loads one into a fresh instance and never runs the
//! start function or `init` again. No step starts a thread: fuel bounds it.

use std::collections::{BTreeMap, BTreeSet, VecDeque};
use std::rc::Rc;
use std::sync::atomic::{AtomicU64, Ordering};

use deep_canvas::canon::hex;
use deep_canvas_sandbox::rewrite::{self, BLOCK, GLOBAL, PAGES, START, WRITE_AT};
#[cfg(not(target_arch = "wasm32"))]
use deep_sandbox_wasmtime::Program;
use deep_sandbox_wasmtime::Val;
use deep_sandbox_wasmtime::{Call, Faults, Import, Runner};
use serde_json::{json, Map, Value};
use wasmparser::{ExternalKind, Parser, Payload, ValType};

use crate::bake::{self, Range};
pub use crate::bake::{handed, HANDED};
use crate::budget::cpu_ns;
use crate::mirrors::{self, Pending};
use crate::piece::{h64, step_seed, Item, Piece, Read, Ty, PAGE, PER_STEP};
use crate::services;
pub use crate::track::{track_of, Entry, Given, To, Track, REWIND};
use crate::Planted;
pub(crate) use rewind::{branch_opened, fits};
pub use rewind::{carry_of, Branch, Branches};

/// The exports the rewrite gave a logic item's program: its mutable globals (with their types), the
/// page bitmap's words, and whether its `block` carries the block bounds checks.
#[derive(Clone, Debug, Default)]
pub struct Names {
    pub globals: Vec<(String, &'static str)>,
    pub pages: Vec<String>,
    pub blocks: usize,
    pub bounds: bool,
}

pub fn names(bytes: &[u8]) -> Names {
    let mut types = Vec::new();
    let mut out = Names::default();
    for p in Parser::new(0).parse_all(bytes) {
        match p {
            Ok(Payload::GlobalSection(s)) => {
                for g in s.into_iter().flatten() {
                    types.push(match g.ty.content_type {
                        ValType::I32 => "i32",
                        ValType::I64 => "i64",
                        ValType::F32 => "f32",
                        ValType::V128 => "v128",
                        _ => "f64",
                    });
                }
            }
            Ok(Payload::ExportSection(s)) => {
                for e in s.into_iter().flatten() {
                    if e.kind != ExternalKind::Global {
                        continue;
                    }
                    if e.name.starts_with(GLOBAL) {
                        out.globals.push((
                            e.name.to_string(),
                            types.get(e.index as usize).copied().unwrap_or("i32"),
                        ));
                    } else if e.name.starts_with(PAGES) {
                        out.pages.push(e.name.to_string());
                    } else if e.name.starts_with(BLOCK) {
                        out.blocks += 1;
                    } else if e.name == WRITE_AT {
                        out.bounds = true;
                    }
                }
            }
            _ => {}
        }
    }
    let index = |n: &str| {
        n.split('.')
            .nth(2)
            .and_then(|i| i.parse::<u32>().ok())
            .unwrap_or(0)
    };
    out.globals
        .sort_by_key(|(n, _)| (index(n), n.ends_with(rewrite::HIGH)));
    out.pages.sort_by_key(|n| index(n));
    out
}

/// One step's items and arrays: each write's 64-bit hash and each emitting item's rows.
pub type StepRow = (Map<String, Value>, Map<String, Value>);

/// #860: a stop a run made: how many branches rewinds had closed by then, its step, and each
/// item's full-state hash after it.
pub type Stop = (usize, i64, Map<String, Value>);

/// What each step and checkpoint left, as a bake reports it.
#[derive(Default)]
pub struct Record {
    pub(crate) steps: BTreeMap<i64, StepRow>,
    pub checkpoints: Map<String, Value>,
    /// Each item's changed element ranges, in step order (Logic: checkpoints and bake).
    pub(crate) ranges: BTreeMap<String, Vec<Range>>,
    /// Each item's arrays whole at each checkpoint and where its record starts, by step label.
    pub(crate) wholes: BTreeMap<String, BTreeMap<i64, Vec<u8>>>,
    pub traps: Vec<Value>,
    /// Each item's fuel at each step it ran.
    pub fuel: BTreeMap<usize, Vec<(i64, i64)>>,
    pub blocks: BTreeMap<usize, BTreeMap<i64, Vec<i64>>>,
    /// #538: each item's comparison of its arrays after each step with their values before it,
    /// as `(step, bytes compared, ms)`: a proof reading of the bake's cost, never part of a run.
    pub compares: BTreeMap<String, Vec<(i64, usize, f64)>>,
    /// When asked for: each step's services region of each item that asks services, as the step
    /// read it, in hex, by step and item (`{services}`).
    pub regions: Option<BTreeMap<i64, Map<String, Value>>>,
    /// When asked for (#184's play): each step's time by item, as `(item, ns)`, so a bot's steps
    /// are timed apart from the piece's. A reading, never part of a run.
    pub ns: Option<Vec<(usize, u64)>>,
    /// Issues the steps raised, in step order: `reading.overflow {reading, step, dropped}`.
    pub issues: Vec<Value>,
    /// #860, when asked for: each stop the run made (logic.determinism's branches).
    pub stops: Option<Vec<Stop>>,
    /// #860: each item's arrays as each rewind put them back, by the step after its stop, which
    /// the arrays from there on rebuild from (crate::bake).
    pub(crate) restarts: BTreeMap<String, BTreeMap<i64, Vec<u8>>>,
    /// #860: the steps that ran on a branch a rewind closed, whose rows hold the arrays they left.
    pub(crate) frozen: BTreeSet<i64>,
    /// #551: checkpoints record no deep hash, which costs a pass over the whole memory in the
    /// step; a reader restores the checkpoint for one (a match's copy, whose frames are timed).
    pub deferred: bool,
    /// #2662: nothing reads this record, so a step builds nothing for it.
    pub(crate) none: bool,
}

static RECORD_VALUES: AtomicU64 = AtomicU64::new(0);

/// #2662: how many step rows this process's worlds have built for a record.
pub fn record_values() -> u64 {
    RECORD_VALUES.load(Ordering::Relaxed)
}

impl Record {
    /// #2662: a record for steps nothing reads, a live view's: it keeps no row, range, whole
    /// arrays or checkpoint, and no deep hash is taken for it. It still takes traps and issues.
    pub fn none() -> Record {
        Record {
            none: true,
            deferred: true,
            ..Record::default()
        }
    }
    /// Each step's items (hash, fuel, failed, pages) and arrays, by step.
    pub fn rows(&self) -> &BTreeMap<i64, StepRow> {
        &self.steps
    }
    /// An item's checkpoints, as `(step, deep hash)`.
    pub fn deep(&self, id: &str) -> Vec<(i64, String)> {
        deep_canvas::document::elements_in(self.checkpoints.get(id))
            .filter_map(|c| {
                Some((
                    c.get("step")?.as_i64()?,
                    c.get("deep_hash")?.as_str()?.to_string(),
                ))
            })
            .collect()
    }
    /// The CPU time item `id`'s last checkpoint took.
    fn took(&mut self, id: &str, ns: u64) {
        if let Some(c) = self
            .checkpoints
            .get_mut(id)
            .and_then(Value::as_array_mut)
            .and_then(|a| a.last_mut())
        {
            c["ns"] = json!(ns);
        }
    }
    /// Each emitting item's occurrence list (`<logic ID>.occurrences`), by item ID: every row its
    /// steps emitted, in step order, each at its step and the step's time. A step run again
    /// replaces its rows, so a seek or a rollback leaves no copy of a replaced step's.
    pub fn occurrences(&self, piece: &Piece) -> Map<String, Value> {
        let mut out = Map::new();
        for item in piece.items.iter().filter(|i| !i.emits.is_empty()) {
            let name = format!("{}.occurrences", item.id);
            let mut list = Vec::new();
            for (k, (_, arrays)) in &self.steps {
                for row in deep_canvas::document::elements_in(arrays.get(&name)) {
                    let offset = row.get("offset").and_then(Value::as_i64).unwrap_or(0);
                    let mut r = json!({"step": k, "t": k * item.step + offset});
                    if let (Some(o), Some(fields)) = (r.as_object_mut(), row.as_object()) {
                        o.extend(fields.clone());
                    }
                    list.push(r);
                }
            }
            out.insert(item.id.clone(), Value::Array(list));
        }
        out
    }
    /// The occurrence lists as a run again leaves them: this record's, each step in `replaced`
    /// from `again` alone, a step a closed branch ran (#860) kept unless `again` ran it.
    pub fn occurrences_after(
        &self,
        again: &[&Record],
        replaced: std::ops::Range<i64>,
        piece: &Piece,
    ) -> Map<String, Value> {
        let mut steps = self.steps.clone();
        steps.retain(|k, _| !replaced.contains(k) || self.frozen.contains(k));
        for r in again {
            steps.extend(r.steps.iter().map(|(k, v)| (*k, v.clone())));
        }
        Record {
            steps,
            ..Record::default()
        }
        .occurrences(piece)
    }
    pub(crate) fn checkpoint(&mut self, id: &str, step: i64, deep: u64, arrays: &[u8]) {
        if self.none {
            return;
        }
        self.whole(id, step, arrays);
        let list = self
            .checkpoints
            .entry(id.to_string())
            .or_insert_with(|| json!([]));
        if let Some(a) = list.as_array_mut() {
            a.push(json!({"step": step, "deep_hash": format!("{deep:016x}")}));
        }
    }
}

pub(crate) type Page = std::sync::Arc<[u8; PAGE as usize]>;

pub(crate) enum Memory {
    Whole(Vec<u8>),
    Pages(BTreeMap<u32, Vec<u8>>),
}

pub(crate) enum Shared {
    Whole(Vec<Page>),
    Pages(BTreeMap<u32, Page>),
}

pub(crate) fn page_of(memory: &[u8], p: u32) -> Page {
    let bytes: std::sync::Arc<[u8]> = memory[p as usize * PAGE as usize..][..PAGE as usize].into();
    bytes.try_into().expect("a page holds PAGE bytes")
}

pub(crate) fn pages_of(memory: &[u8]) -> Vec<Page> {
    (0..(memory.len() as u64 / PAGE) as u32)
        .map(|p| page_of(memory, p))
        .collect()
}

pub(crate) fn flat(pages: &[Page]) -> Vec<u8> {
    let mut out = Vec::with_capacity(pages.len() * PAGE as usize);
    for p in pages {
        out.extend_from_slice(&p[..]);
    }
    out
}

/// A checkpoint as the ring keeps it.
pub(crate) struct Stored {
    pub(crate) step: i64,
    /// Steps that had run.
    ran: i64,
    globals: Vec<Val>,
    arrays: Vec<u8>,
    prev: Vec<u8>,
    cursor: BTreeMap<String, usize>,
    pending: BTreeMap<String, VecDeque<Entry>>,
    mirrors: Vec<Pending>,
    pub(crate) memory: Shared,
    /// #211: its world pages' map (whole or changes), slots and move queue.
    pub(crate) paged: Option<crate::pages::Kept>,
    pub(crate) standing: Vec<crate::pages::cells::Standing>,
    /// The CPU time taking and storing it took, in ns, as the ring reports it (#548).
    ns: u64,
}

/// One item's state as it steps.
pub(crate) struct Live {
    pub(crate) runner: Runner,
    pub(crate) names: Rc<Names>,
    pub(crate) failed: bool,
    /// The first step not yet run or passed: on a turn clock, steps nothing asked for are passed.
    pub(crate) next: i64,
    /// Steps that have run, and the last of them (−1 before step 0): checkpoints come every
    /// `checkpoint.every` steps that ran (Logic: turn clock).
    pub(crate) ran: i64,
    pub(crate) last: i64,
    pub(crate) arrays: Vec<u8>,
    /// With a linear write, the write region as it stood before the last step that ran: what a
    /// frame blends from (Logic: interpolated writes). Empty for an item that only holds.
    pub(crate) prev: Vec<u8>,
    pub(crate) cursor: BTreeMap<String, usize>,
    pub(crate) pending: BTreeMap<String, VecDeque<Entry>>,
    /// The slot its last step asked to save, and whether as ended (Logic: saves).
    pub(crate) asked: Option<(i32, bool)>,
    /// Each mirror's ranges its writer changed since this item's last step (Logic: mirror reads).
    pub(crate) mirrors: Vec<Pending>,
    /// The planted late answers: step's requests not yet answered when its checkpoint is taken.
    late: bool,
    /// The hashes of the regions the module filled before the last step: its mirrors' lists and
    /// its services' results, which logic.determinism compares.
    filled: Option<Value>,
    /// #213: the CPU time updating its mirrors before the last step took, in ns: a proof reading.
    mirror_ns: u64,
    /// #210: the ns the step took to take its reads and lay them out.
    read_ns: u64,
    /// #211: the CPU time the moves before the last step took, in ns; 0 with none.
    pages_ns: u64,
    dirty: BTreeSet<u32>,
    table: Vec<Page>,
    untabled: BTreeSet<u32>,
    /// The pages written since the last keyframe stored (crate::keyframes).
    pub(crate) kdirty: BTreeSet<u32>,
    /// #551: the pages written since the rollback ring's last match step.
    pub(crate) rdirty: BTreeSet<u32>,
    stored: Vec<Stored>,
    /// The last step a checkpoint was taken at.
    pub(crate) checked: Option<i64>,
    /// Steps between checkpoints: `checkpoint.every`, doubled each time the ring passes its budget.
    spacing: i64,
    /// Restored from a checkpoint: its steps run again steps a bake already ran.
    rerun: bool,
    /// A second instance of the program that previews run on, each on a copy of this state
    /// (Logic: preview), built at the first preview and kept across seeks.
    spare: Option<Runner>,
    /// #2662's planted `forks_share_store`: the runner this item's first fork was given. The web
    /// player's engine has no shared runner, so there it stays empty.
    #[cfg_attr(target_arch = "wasm32", allow(dead_code))]
    forked: Option<Runner>,
    /// What the last preview ran on: the step the state is at and its read region's bytes.
    previewed: Option<(i64, Vec<u8>)>,
    /// The preview's write region as the last preview left it: zero before one and after a trap.
    preview: Vec<u8>,
    /// #211: its world pages as it steps.
    pub(crate) paged: Option<crate::pages::State>,
    pub(crate) stepping: step_blocks::Stepping,
    pub(crate) standing: Vec<crate::pages::cells::Standing>,
}

/// The rows a step emitted, in list order: each its kind's index and its bytes.
type Rows = Vec<(usize, Vec<u8>)>;

enum Unfit {
    Count(String, u32),
    Offset(String, u32),
}

impl Unfit {
    fn named(self) -> Value {
        match self {
            Unfit::Count(kind, count) => json!({"occurrence": kind, "count": count}),
            Unfit::Offset(kind, offset) => json!({"occurrence": kind, "row_offset": offset}),
        }
    }
}

impl Stored {
    fn bytes(&self) -> u64 {
        let memory = match &self.memory {
            Shared::Whole(m) => m.len() * PAGE as usize,
            Shared::Pages(p) => p.len() * PAGE as usize,
        };
        let paged = self.paged.as_ref().map_or(0, crate::pages::Kept::bytes);
        (memory + self.arrays.len() + self.prev.len() + 8 * self.globals.len()) as u64 + paged
    }
}

pub(crate) fn put(table: &mut Vec<Page>, page: u32, bytes: Page) {
    if table.len() <= page as usize {
        let zero: Page = std::sync::Arc::new([0; PAGE as usize]);
        table.resize(page as usize + 1, zero);
    }
    table[page as usize] = bytes;
}

pub(crate) fn put_page(memory: &mut Vec<u8>, page: u32, bytes: &[u8]) {
    let at = page as usize * PAGE as usize;
    if memory.len() < at + PAGE as usize {
        memory.resize(at + PAGE as usize, 0);
    }
    memory[at..][..PAGE as usize].copy_from_slice(bytes);
}

impl Live {
    /// Doubles the spacing while the ring passes its budget: each checkpoint off the new spacing
    /// is dropped, its pages merged into the next one kept (the pages it wrote are as they were
    /// there, since nothing wrote them again before it), or, past the last one kept, into the
    /// pages the next checkpoint takes. The planted ring drops its oldest instead.
    fn thin(&mut self, budget: u64, drops_oldest: bool) {
        let mut dropped = false;
        while self.stored.len() > 1 && self.stored.iter().map(Stored::bytes).sum::<u64>() > budget {
            dropped = true;
            if drops_oldest {
                let oldest = self.stored.remove(0);
                let next = &mut self.stored[0];
                let later = std::mem::replace(&mut next.memory, Shared::Pages(BTreeMap::new()));
                next.memory = merge_shared(Some(oldest.memory), later);
                next.paged = merged(oldest.paged, next.paged.take());
                continue;
            }
            self.spacing *= 2;
            let mut kept: Vec<Stored> = Vec::new();
            let mut carry: Option<Shared> = None;
            let mut carry_map: Option<crate::pages::Kept> = None;
            for mut s in std::mem::take(&mut self.stored) {
                if s.ran % self.spacing != 0 {
                    carry = Some(merge_shared(carry, s.memory));
                    carry_map = merged(carry_map, s.paged);
                    continue;
                }
                if let Some(c) = carry.take() {
                    s.memory = merge_shared(Some(c), s.memory);
                }
                s.paged = merged(carry_map.take(), s.paged.take());
                kept.push(s);
            }
            self.stored = kept;
            match carry {
                Some(Shared::Whole(m)) => self.dirty.extend(0..m.len() as u32),
                Some(Shared::Pages(p)) => self.dirty.extend(p.into_keys()),
                None => {}
            }
            // A dropped checkpoint's map changes go to the next one the ring stores; later
            // changes win.
            if let (Some(c), Some(st)) = (carry_map, self.paged.as_mut()) {
                let (crate::pages::MapPart::Whole(mut all)
                | crate::pages::MapPart::Changes(mut all)) = c.map;
                all.extend(std::mem::take(&mut st.changed));
                st.changed = all;
            }
        }
        if dropped {
            self.free_pages();
        }
    }

    /// #211: frees each page version that neither the map nor a checkpoint the ring keeps names.
    fn free_pages(&mut self) {
        let Some(st) = &self.paged else { return };
        let mut keep: std::collections::HashSet<crate::pages::Hash> =
            st.map.values().map(|e| e.hash).collect();
        keep.extend(st.pinned.iter().copied());
        for s in &self.stored {
            keep.extend(s.paged.iter().flat_map(crate::pages::Kept::hashes));
        }
        st.store.borrow_mut().free(&keep);
    }
}

/// An earlier checkpoint's page map under a later one's (#211), with the later one's slots and queue.
fn merged(
    earlier: Option<crate::pages::Kept>,
    later: Option<crate::pages::Kept>,
) -> Option<crate::pages::Kept> {
    match (earlier, later) {
        (e, None) => e,
        (None, l) => l,
        (Some(e), Some(mut l)) => {
            l.map = crate::pages::merge(Some(e.map), l.map);
            Some(l)
        }
    }
}

/// An earlier checkpoint's memory under a later one's: the later one's pages win.
pub(crate) fn merge(earlier: Option<Memory>, later: Memory) -> Memory {
    match (earlier, later) {
        (None, l) | (Some(_), l @ Memory::Whole(_)) => l,
        (Some(Memory::Whole(mut m)), Memory::Pages(p)) => {
            for (i, b) in p {
                put_page(&mut m, i, &b);
            }
            Memory::Whole(m)
        }
        (Some(Memory::Pages(mut e)), Memory::Pages(p)) => {
            e.extend(p);
            Memory::Pages(e)
        }
    }
}

pub(crate) fn merge_shared(earlier: Option<Shared>, later: Shared) -> Shared {
    match (earlier, later) {
        (None, l) | (Some(_), l @ Shared::Whole(_)) => l,
        (Some(Shared::Whole(mut m)), Shared::Pages(p)) => {
            for (i, b) in p {
                put(&mut m, i, b);
            }
            Shared::Whole(m)
        }
        (Some(Shared::Pages(mut e)), Shared::Pages(p)) => {
            e.extend(p);
            Shared::Pages(e)
        }
    }
}

impl Live {
    fn of(runner: Runner, names: Rc<Names>, item: &Item) -> Live {
        Live {
            runner,
            names,
            failed: false,
            next: 0,
            ran: 0,
            last: -1,
            arrays: Vec::new(),
            prev: Vec::new(),
            cursor: BTreeMap::new(),
            pending: BTreeMap::new(),
            asked: None,
            mirrors: Vec::new(),
            late: false,
            filled: None,
            mirror_ns: 0,
            read_ns: 0,
            pages_ns: 0,
            dirty: BTreeSet::new(),
            table: Vec::new(),
            untabled: BTreeSet::new(),
            kdirty: BTreeSet::new(),
            rdirty: BTreeSet::new(),
            stored: Vec::new(),
            checked: None,
            spacing: item.every,
            rerun: false,
            spare: None,
            forked: None,
            previewed: None,
            preview: preview_region(item),
            paged: None,
            stepping: Default::default(),
            standing: Vec::new(),
        }
    }

    /// This state as a checkpoint holds it, with `memory`.
    pub(crate) fn stored(&mut self, memory: Shared) -> Stored {
        Stored {
            step: self.last + 1,
            ran: self.ran,
            globals: self.globals(),
            arrays: self.arrays.clone(),
            prev: self.prev.clone(),
            cursor: self.cursor.clone(),
            pending: self.pending.clone(),
            mirrors: self.mirrors.clone(),
            memory,
            paged: None,
            standing: self.standing.clone(),
            ns: 0,
        }
    }
    pub(crate) fn synced(&mut self, whole: bool, aliases: bool) -> &[Page] {
        let untabled = std::mem::take(&mut self.untabled);
        let m = self.runner.memory("memory").unwrap_or(&[]);
        if self.table.len() as u64 != m.len() as u64 / PAGE {
            self.table = pages_of(m);
        } else {
            if whole {
                for (p, held) in self.table.iter_mut().enumerate() {
                    let now = &m[p * PAGE as usize..][..PAGE as usize];
                    if !untabled.contains(&(p as u32)) && held[..] != *now {
                        *held = page_of(m, p as u32);
                    }
                }
            }
            for p in untabled {
                let fresh = page_of(m, p);
                let old = std::mem::replace(&mut self.table[p as usize], fresh.clone());
                if aliases {
                    for s in &mut self.stored {
                        let held = match &mut s.memory {
                            Shared::Whole(t) => t.get_mut(p as usize),
                            Shared::Pages(t) => t.get_mut(&p),
                        };
                        if let Some(h) = held.filter(|h| std::sync::Arc::ptr_eq(h, &old)) {
                            *h = fresh.clone();
                        }
                    }
                }
            }
        }
        &self.table
    }
    pub(crate) fn globals(&mut self) -> Vec<Val> {
        let names = self.names.clone();
        names
            .globals
            .iter()
            .map(|(n, _)| self.runner.global(n).unwrap_or(Val::I32(0)))
            .collect()
    }
    fn encoded(&mut self) -> Vec<u8> {
        encode_globals(&self.globals())
    }
    pub(crate) fn memory(&mut self) -> &[u8] {
        self.runner.memory("memory").unwrap_or(&[])
    }
    /// #194: whether this state equals `other`'s, the bytes `skip` holds in memory left out
    /// (logic.tuning: the copies of an item's data assets).
    pub(crate) fn same_but(&mut self, other: &mut Live, skip: std::ops::Range<usize>) -> bool {
        if self.last != other.last
            || self.arrays != other.arrays
            || self.encoded() != other.encoded()
        {
            return false;
        }
        let (m, n) = (self.memory(), other.memory());
        let cut = |x: &[u8]| skip.start.min(x.len())..skip.end.min(x.len());
        let (a, b) = (cut(m), cut(n));
        m[..a.start] == n[..b.start] && m[a.end..] == n[b.end..]
    }
    /// #550: the globals as the step and full-state hashes take them.
    pub(crate) fn encoded_globals(&mut self) -> Vec<u8> {
        self.encoded()
    }
    /// #550: the step hash of the state its last step left, without that step's rows.
    pub(crate) fn last_step_hash(&mut self) -> u64 {
        self.step_hash(&Vec::new())
    }
    /// #550: writes `bytes` into the program's memory at `at`, marking the page written.
    pub(crate) fn poke(&mut self, at: usize, bytes: &[u8]) -> Option<()> {
        self.runner.write("memory", at, bytes).ok()?;
        self.mark([(at / PAGE as usize) as u32]);
        Some(())
    }
    /// Marks `pages` written, for the checkpoint ring, the keyframes and the rollback ring.
    pub(crate) fn mark(&mut self, pages: impl IntoIterator<Item = u32> + Clone) {
        self.dirty.extend(pages.clone());
        self.untabled.extend(pages.clone());
        self.kdirty.extend(pages.clone());
        self.stepping.mark(pages.clone());
        self.rdirty.extend(pages);
    }
    /// The step hash: the program's globals, the arrays it wrote and the rows it emitted, each
    /// after its kind's index (none for a step that emitted none, so an item's hash is as before).
    fn step_hash(&mut self, rows: &Rows) -> u64 {
        let mut b = self.encoded();
        b.extend(&self.arrays);
        for (kind, row) in rows {
            b.extend((*kind as u32).to_le_bytes());
            b.extend(row);
        }
        h64(&b)
    }
    /// The full state's hash: the step after the last that ran, memory, globals and arrays.
    pub(crate) fn deep_hash(&mut self) -> u64 {
        u64::from_be_bytes(self.deep_digest()[..8].try_into().expect("8 bytes"))
    }
    pub(crate) fn deep_digest(&mut self) -> [u8; 32] {
        use sha2::Digest as _;
        let pending: usize = self.pending.values().map(VecDeque::len).sum();
        let mut h = sha2::Sha256::new();
        h.update((self.last + 1).to_le_bytes());
        h.update((pending as u32).to_le_bytes());
        h.update(self.encoded());
        h.update(&self.arrays);
        h.update(self.memory());
        // #211: an item with pages adds its map's root, its move queue and its slots.
        if let Some(p) = &self.paged {
            h.update(p.hashed());
        }
        h.finalize().into()
    }
}

fn encode_globals(globals: &[Val]) -> Vec<u8> {
    let mut out = Vec::new();
    for v in globals {
        match v {
            Val::I32(x) => {
                out.push(1);
                out.extend(x.to_le_bytes());
            }
            Val::I64(x) => {
                out.push(2);
                out.extend(x.to_le_bytes());
            }
            Val::F32(x) => {
                out.push(3);
                out.extend(x.to_le_bytes());
            }
            Val::F64(x) => {
                out.push(4);
                out.extend(x.to_le_bytes());
            }
            #[cfg(not(target_arch = "wasm32"))]
            Val::V128(x) => {
                out.push(5);
                out.extend(x.as_u128().to_le_bytes());
            }
            _ => {}
        }
    }
    out
}

/// One item's state as [`World::saved`] writes it, its memory and arrays still raw bytes, so a
/// step can carry it and the hex is written only when something reads it (#3056).
pub struct Snapshot {
    next: i64,
    failed: bool,
    pub(crate) memory: Vec<Page>,
    globals: Vec<Value>,
    arrays: Vec<u8>,
    pending: Map<String, Value>,
    /// #211: its world pages, their written versions' bytes with them.
    pages: Option<Value>,
    mirrors: Vec<Pending>,
}

impl std::fmt::Debug for Snapshot {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "Snapshot {{ next: {}, failed: {}, memory: {} bytes, arrays: {} bytes }}",
            self.next,
            self.failed,
            self.memory.len() * PAGE as usize,
            self.arrays.len()
        )
    }
}

fn unhex(v: &Value) -> Option<Vec<u8>> {
    let s = v.as_str()?.as_bytes();
    let digit = |c: u8| char::from(c).to_digit(16);
    (s.len() % 2 == 0).then_some(())?;
    (s.as_chunks::<2>().0.iter())
        .map(|p| Some((digit(p[0])? * 16 + digit(p[1])?) as u8))
        .collect()
}

impl Snapshot {
    pub(crate) fn json(&self, memory: &[u8]) -> Value {
        let mut v = json!({"next": self.next, "failed": self.failed, "memory": hex(memory), "globals": self.globals,
               "arrays": hex(&self.arrays), "pending": self.pending});
        if let Some(p) = &self.pages {
            v["pages"] = p.clone();
        }
        if !self.mirrors.is_empty() {
            v["mirrors"] = json!(self.mirrors);
        }
        v
    }

    fn read(v: &Value) -> Option<Snapshot> {
        let memory = unhex(&v["memory"])?;
        let mirrors = v.get("mirrors").map(|m| serde_json::from_value(m.clone()));
        Some(Snapshot {
            next: v["next"].as_i64()?,
            failed: v["failed"].as_bool()?,
            memory: (memory.len() % PAGE as usize == 0).then(|| pages_of(&memory))?,
            globals: v["globals"].as_array()?.clone(),
            arrays: unhex(&v["arrays"])?,
            pending: v["pending"].as_object().cloned().unwrap_or_default(),
            pages: v.get("pages").cloned(),
            mirrors: mirrors.transpose().ok()?.unwrap_or_default(),
        })
    }
}

impl World {
    /// Every item's whole state as raw data: what [`World::saved`] writes, before its bytes are hex.
    pub fn snapshot(&mut self) -> Vec<Snapshot> {
        let piece = self.piece.clone();
        self.lives
            .iter_mut()
            .zip(&piece.items)
            .map(|(l, item)| Snapshot {
                next: l.next,
                failed: l.failed,
                memory: l.synced(false, false).to_vec(),
                globals: l
                    .globals()
                    .iter()
                    .map(|v| match v {
                        Val::I32(x) => json!(["i32", x]),
                        Val::I64(x) => json!(["i64", x]),
                        Val::F32(x) => json!(["f32", x]),
                        Val::F64(x) => json!(["f64", x]),
                        _ => Value::Null,
                    })
                    .collect(),
                arrays: l.arrays.clone(),
                pending: l
                    .pending
                    .iter()
                    .map(|(k, q)| (k.clone(), q.iter().map(Entry::to_json).collect()))
                    .collect(),
                pages: match (&item.pages, &l.paged) {
                    (Some(p), Some(st)) => Some(st.json(p)),
                    _ => None,
                },
                mirrors: l.mirrors.clone(),
            })
            .collect()
    }

    /// `items` as the plain data [`World::saved`] gives.
    pub fn saved_of(items: &[Snapshot]) -> Value {
        Value::Array(items.iter().map(|s| s.json(&flat(&s.memory))).collect())
    }
}

/// The logic items of a piece, stepping on one input track.
pub struct World {
    pub piece: Rc<Piece>,
    pub(crate) track: Track,
    pub(crate) lives: Vec<Live>,
    /// Each item's arrays as its last step left them.
    pub(crate) published: Vec<Vec<u8>>,
    store: bool,
    pub(crate) planted: Planted,
    /// The folder the piece's saves are kept in, and what each save written leaves (Logic: saves).
    pub saves_dir: Option<std::path::PathBuf>,
    /// With no folder, the saves its steps asked for, held for the host's store (Export: web player).
    pub held: Option<Vec<crate::saves::Held>>,
    /// #189: the time the saves machinery took since it was last read (a live frame's `saves_ns`).
    pub saves_ns: u64,
    pub saved: Vec<Value>,
    /// The steps the piece's same-machine counters have seen, and the adapter this run is on.
    pub(crate) seen: u64,
    pub adapter: String,
    /// A session's keyframes every 10 s of play, spilled to the cache (crate::keyframes).
    pub cache: Option<crate::keyframes::Cache>,
    /// #860: what the track's rewinds left: the current branch's stops and the closed branches.
    pub branches: Branches,
    /// #552: the match whose draws its `net.draws` reads derive, and a planted derivation.
    pub draw: crate::draws::Book,
    pub(crate) replays_clock: bool,
}

pub type Failed = Value;

mod count;
mod net;
mod rewind;
pub mod rollback;
pub mod seats;
pub mod step_blocks;
#[cfg(test)]
mod tests;
mod world_impl;

impl World {
    /// The planted logic module this world runs as.
    pub fn planted(&self) -> Planted {
        self.planted
    }

    #[cfg(not(target_arch = "wasm32"))]
    pub(crate) fn compiles_reply() -> Value {
        json!({"ok": true, "compiles": deep_sandbox_wasmtime::compiles()})
    }

    #[cfg(target_arch = "wasm32")]
    pub(crate) fn compiles_reply() -> Value {
        json!({"ok": false, "code": "bad_input"})
    }

    /// #277's planted catch-up: every item's clock moves on to the first step at or after `t`,
    /// running none of the steps before it.
    pub fn skip(&mut self, t: i64) {
        for (i, item) in self.piece.items.iter().enumerate() {
            let k = t.div_euclid(item.step) + i64::from(t.rem_euclid(item.step) != 0);
            let l = &mut self.lives[i];
            l.next = l.next.max(k);
        }
    }
}

/// The planted replay's change: the first value of the item's first array, an i32 plus one, an
/// f64 (or a vector's first component) to the next f64 above it, a bool flipped.
fn changed(item: &Item, arrays: &mut [u8]) {
    let Some(w) = item.writes.first() else { return };
    let at = item.write(&w.name).expect("a write entry").offset as usize;
    match w.ty {
        Ty::Bool => arrays[at] ^= 1,
        Ty::I32 => {
            let v = i32::from_le_bytes(arrays[at..at + 4].try_into().expect("4 bytes"));
            arrays[at..at + 4].copy_from_slice(&v.wrapping_add(1).to_le_bytes());
        }
        _ => {
            let v = f64::from_le_bytes(arrays[at..at + 8].try_into().expect("8 bytes"));
            arrays[at..at + 8].copy_from_slice(&v.next_up().to_le_bytes());
        }
    }
}

/// #1250's planted piece that reads the wall clock: the first value of the item's first array
/// with the wall clock's nanoseconds modulo 2^30 added, an i32 wrapping and a bool flipped by the
/// count's parity, so a replica of the same track never ends where the play did.
fn walled(item: &Item, arrays: &mut [u8]) {
    let Some(w) = item.writes.first() else { return };
    let at = item.write(&w.name).expect("a write entry").offset as usize;
    let ns = web_time::SystemTime::now()
        .duration_since(web_time::UNIX_EPOCH)
        .map_or(0, |d| d.subsec_nanos() as u64 + d.as_secs() * 1_000_000_000)
        % (1 << 30);
    match w.ty {
        Ty::Bool => arrays[at] ^= (ns & 1) as u8,
        Ty::I32 => {
            let v = i32::from_le_bytes(arrays[at..at + 4].try_into().expect("4 bytes"));
            arrays[at..at + 4].copy_from_slice(&v.wrapping_add(ns as i32).to_le_bytes());
        }
        _ => {
            let v = f64::from_le_bytes(arrays[at..at + 8].try_into().expect("8 bytes"));
            arrays[at..at + 8].copy_from_slice(&(v + ns as f64).to_le_bytes());
        }
    }
}

/// The rows a step wrote to the item's emit region, each kind's in declaration order and sorted by
/// (a, b) with ties in the order the program wrote them; or the first kind whose count passes its
/// `max_per_step`, and the count.
fn emitted(item: &Item, memory: &[u8], planted: &Planted) -> Result<Rows, Unfit> {
    let mut rows = Vec::new();
    let mut at = item.emits_at as usize;
    for (j, e) in item.emits.iter().enumerate() {
        let count = u32::from_le_bytes(memory[at..at + 4].try_into().expect("4 bytes"));
        if count > e.max && !planted.occurrences_keep_cap {
            return Err(Unfit::Count(e.kind.clone(), count));
        }
        let size = e.row() as usize;
        let mut kind: Vec<Vec<u8>> = (0..count.min(e.max) as usize)
            .map(|r| memory[at + 4 + r * size..][..size].to_vec())
            .collect();
        for row in &mut kind {
            let late = e.offset_of(row).filter(|o| i64::from(*o) >= item.step);
            if planted.occurrences_drop_offset && e.offset {
                row[8..12].fill(0);
            } else if let (Some(_), true) = (late, planted.occurrence_offset_clamped) {
                row[8..12].copy_from_slice(&((item.step - 1) as u32).to_le_bytes());
            } else if let Some(offset) = late {
                return Err(Unfit::Offset(e.kind.clone(), offset));
            }
        }
        let pair = |r: &Vec<u8>| {
            (
                u32::from_le_bytes(r[..4].try_into().expect("4 bytes")),
                u32::from_le_bytes(r[4..8].try_into().expect("4 bytes")),
            )
        };
        if planted.occurrences_sort_ties_by_payload {
            let payload = |r: &Vec<u8>| {
                e.value(r)["fields"]
                    .as_object()
                    .map(|o| o.values().filter_map(Value::as_f64).collect::<Vec<_>>())
                    .unwrap_or_default()
            };
            kind.sort_by(|x, y| {
                pair(x).cmp(&pair(y)).then(
                    payload(x)
                        .partial_cmp(&payload(y))
                        .unwrap_or(std::cmp::Ordering::Equal),
                )
            });
        } else {
            kind.sort_by_key(pair);
        }
        rows.extend(kind.into_iter().map(|r| (j, r)));
        at += e.size() as usize;
    }
    Ok(rows)
}

/// What step k of an item left, in the record: its hash, fuel, whether it has failed, the pages it
/// marked, its arrays (a failed item's as its last good step left them) and, for an item that
/// emits, the rows a clean step emitted as `<logic ID>.occurrences` (a failed step emits none).
#[allow(clippy::too_many_arguments)]
fn report(
    rec: &mut Record,
    item: &Item,
    k: i64,
    l: &Live,
    hash: Option<u64>,
    fuel: i64,
    pages: Vec<u32>,
    rows: &Rows,
) {
    if rec.none {
        return;
    }
    RECORD_VALUES.fetch_add(1, Ordering::Relaxed);
    // #860: a step a closed branch ran, run again on the current one, takes its row anew.
    if rec.frozen.remove(&k) {
        rec.steps.remove(&k);
    }
    let (items, arrays) = rec.steps.entry(k).or_default();
    let mut row = json!({"hash": hash.map(|h| format!("{h:016x}")), "fuel": fuel, "failed": l.failed, "pages": pages,
                         "mirror_ns": l.mirror_ns, "service_ns": 0, "query_ns": services::query_ns(item), "read_ns": l.read_ns, "pages_ns": l.pages_ns});
    if let Some(f) = &l.filled {
        row["filled"] = f.clone();
    }
    if let Some(h) = services::world_hashes(item) {
        row["world_hashes"] = h;
    }
    l.stepping.fill(&mut row);
    items.insert(item.id.clone(), row);
    // Each write's hash: runs compare these; the bake's values are its ranges (crate::bake).
    for w in &item.writes {
        let e = item.write(&w.name).expect("a write entry");
        let bytes = &l.arrays[e.offset as usize..(e.offset + e.size) as usize];
        arrays.insert(
            format!("{}.{}", item.id, w.name),
            json!(format!("{:016x}", h64(bytes))),
        );
    }
    if !item.emits.is_empty() && hash.is_some() {
        let list = rows.iter().map(|(j, r)| item.emits[*j].value(r)).collect();
        arrays.insert(format!("{}.occurrences", item.id), Value::Array(list));
    }
}

/// An item's arrays by `<item ID>.<name>`, each value as its type reads.
pub fn arrays_json(item: &Item, bytes: &[u8]) -> Map<String, Value> {
    item.writes
        .iter()
        .map(|w| {
            let e = item.write(&w.name).expect("a write entry");
            let values: Vec<Value> = bytes[e.offset as usize..(e.offset + e.size) as usize]
                .chunks(w.ty.size() as usize)
                .map(|b| w.ty.value(b))
                .collect();
            (format!("{}.{}", item.id, w.name), Value::Array(values))
        })
        .collect()
}

/// A trap's source line, through the item's sidecar: the instruction's offset in the program as
/// given. The planted mapper takes the offset of its copy in the rewritten function, from that
/// function's start, as if the fuel rewrite had moved nothing inside it.
fn source(item: &Item, planted: &Planted, function: u32, offset: u32) -> Option<String> {
    let lines = item.lines.as_ref()?;
    if !planted.mapper_ignores_shift {
        return lines.at(offset);
    }
    let copy = rewrite::offsets(&item.bytes)
        .iter()
        .find(|e| e.written == offset)?
        .copy;
    let start = |b: &[u8]| bodies(b).get(function as usize).copied();
    lines.at(start(&item.given)? + (copy - start(&item.bytes)?))
}

/// Where each function body starts in a module.
fn bodies(bytes: &[u8]) -> Vec<u32> {
    Parser::new(0)
        .parse_all(bytes)
        .filter_map(|p| match p {
            Ok(Payload::CodeSectionEntry(b)) => Some(b.range().start as u32),
            _ => None,
        })
        .collect()
}

/// What a frame draws from, per item: its last step that ran, its write region before that step
/// (empty without a linear write) and after it.
pub type Shown = (i64, Vec<u8>, Vec<u8>);

/// How many elements of linear writes a frame at `t` blends from what each item `shown`: its last
/// step that ran and whether it keeps no write region from before it (#548's `blends`).
pub fn blends(piece: &Piece, shown: impl Iterator<Item = (i64, bool)>, t: i64) -> usize {
    piece
        .items
        .iter()
        .zip(shown)
        .filter(|(item, (last, no_prev))| {
            !no_prev && *last > 0 && (t - last * item.step).clamp(0, item.step) < item.step
        })
        .map(|(item, _)| {
            item.writes
                .iter()
                .filter(|w| w.linear)
                .map(|w| w.count as usize)
                .sum::<usize>()
        })
        .sum()
}

/// An item's preview write region, zero: empty without a preview.
fn preview_region(item: &Item) -> Vec<u8> {
    let p = item.preview.as_ref();
    vec![0; p.map_or(0, |p| (p.size() - (p.writes_at - p.at)) as usize)]
}

/// Each array, by `<item>.<write>`, as each item's write region lays it out.
pub fn arrays_of<'a>(
    piece: &Piece,
    regions: impl Iterator<Item = &'a [u8]>,
) -> Vec<(String, Vec<u8>)> {
    let mut out = Vec::new();
    for (item, region) in piece.items.iter().zip(regions) {
        for w in &item.writes {
            let e = item.write(&w.name).expect("a write entry");
            out.push((
                format!("{}.{}", item.id, w.name),
                region[e.offset as usize..(e.offset + e.size) as usize].to_vec(),
            ));
        }
    }
    out
}

/// Each item's arrays as a frame at `t` (flicks) draws them from what it `shown`, by
/// `<item>.<write>` (Logic: interpolated writes): a held write as its last step stored it; a
/// linear write from the value before that step toward it by α = (t − that step's time) ÷ the
/// step length, so it reads one step late. #2035: an element whose `cut` that step left true shows
/// that step's value with no blend. Nothing else reads this: steps, hashes and checks read the
/// stored. The planted blend draws toward the next step, as a physics output blends; the planted
/// evaluator `cut_ignored` blends across a cut.
pub fn drawn<'a>(
    piece: &Piece,
    shown: impl Iterator<Item = (i64, &'a [u8], &'a [u8])>,
    t: i64,
    planted: &Planted,
) -> Map<String, Value> {
    let mut out = Map::new();
    for (item, (last, prev, arrays)) in piece.items.iter().zip(shown) {
        let since = if planted.linear_blends_forward {
            t.rem_euclid(item.step)
        } else {
            (t - last * item.step).clamp(0, item.step)
        };
        for w in &item.writes {
            let e = item.write(&w.name).expect("a write entry");
            let size = w.ty.size() as usize;
            let at = e.offset as usize;
            let cut = w.cut.as_deref().filter(|_| !planted.cut_ignored);
            let cut = cut.and_then(|c| item.write(c)).map(|c| c.offset as usize);
            let jumps = |n: usize| cut.is_some_and(|c| arrays[c + 4 * n..][..4] != [0; 4]);
            let values: Vec<Value> = (0..w.count as usize)
                .map(|n| {
                    let to = &arrays[at + n * size..][..size];
                    if !w.linear || prev.is_empty() || last <= 0 || since >= item.step || jumps(n) {
                        return w.ty.value(to);
                    }
                    let from = &prev[at + n * size..][..size];
                    w.ty.blend(from, to, since as f64 / item.step as f64)
                })
                .collect();
            out.insert(format!("{}.{}", item.id, w.name), Value::Array(values));
        }
    }
    out
}

#[cfg(test)]
#[rustfmt::skip]
#[path = "../../../tests/acceptance/4471/merge_grow.rs"]
mod acceptance_4471_merge_grow;
