use std::cell::Cell;
use std::collections::BTreeSet;
use std::ops::Range;
use std::sync::atomic::{AtomicU8, Ordering};

use deep_canvas::budget::Class;
use deep_canvas_sandbox::rewrite::FUEL;
use deep_sandbox_wasmtime::{Runner, Val};
use serde_json::{json, Value};
use wasmparser::{ExternalKind, Parser, Payload, ValType};

use super::Names;
use crate::piece::{global_at, refusal, Item, PAGE};

mod run;
mod stepping;
#[cfg(test)]
mod tests;

pub(crate) use stepping::{Called, Reads, Stepping};

pub const BLOCKS: (u64, u64) = (2, 64);
pub const OUT_MOST: usize = 8;
pub const SCRATCH_MOST: usize = 4;
pub const BLOCK_FUEL: u64 = 500_000;
pub const THREADS_MOST: u64 = 64;
const SIZE: usize = PAGE as usize;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Form {
    #[default]
    OneInstance,
    WorkerBuffers,
}

impl Form {
    pub fn name(self) -> &'static str {
        match self {
            Form::OneInstance => "one_instance",
            Form::WorkerBuffers => "worker_buffers",
        }
    }

    pub fn named(name: &str) -> Option<Form> {
        [Form::OneInstance, Form::WorkerBuffers]
            .into_iter()
            .find(|f| f.name() == name)
    }

    pub fn other(self) -> Form {
        match self {
            Form::OneInstance => Form::WorkerBuffers,
            Form::WorkerBuffers => Form::OneInstance,
        }
    }

    pub fn logic_threads(self, class: Class) -> usize {
        match (self, class) {
            (Form::WorkerBuffers, Class::WorkProduct) => 2,
            (Form::WorkerBuffers, Class::Showpiece | Class::Export) => 4,
            _ => 1,
        }
    }
}

const RECORDED: &str = env!("DEEP_LOGIC_STEP_BLOCKS_VERDICT");
static ANSWERED_AS: AtomicU8 = AtomicU8::new(0);

pub fn recorded() -> Form {
    Form::named(RECORDED).expect("the build read one of the two verdicts")
}

pub fn answer_as(verdict: Form) {
    ANSWERED_AS.store(1 + verdict as u8, Ordering::Relaxed);
}

pub fn verdict() -> Form {
    match ANSWERED_AS.load(Ordering::Relaxed) {
        1 => Form::OneInstance,
        2 => Form::WorkerBuffers,
        _ => recorded(),
    }
}

pub fn about(plants: Plants) -> Value {
    let form = match plants.form_disagrees_with_verdict {
        true => verdict().other(),
        false => verdict(),
    };
    json!({"verdict": verdict().name(), "form": form.name()})
}

pub fn logic_threads_table(cores: Option<usize>) -> Value {
    let table: serde_json::Map<String, Value> = deep_canvas::budget::CLASSES
        .iter()
        .map(|class| {
            let threads = cores.unwrap_or_else(|| verdict().logic_threads(*class));
            (class.name().to_string(), json!(threads))
        })
        .collect();
    json!({"logic_threads": table, "verdict": verdict().name()})
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum BlockOrder {
    #[default]
    Ascending,
    Descending,
    Shuffle(u32),
}

impl BlockOrder {
    fn of(v: Option<&Value>) -> Option<BlockOrder> {
        match v {
            None => Some(BlockOrder::Ascending),
            Some(Value::String(s)) if s == "ascending" => Some(BlockOrder::Ascending),
            Some(Value::String(s)) if s == "descending" => Some(BlockOrder::Descending),
            Some(Value::Object(o)) if o.len() == 1 => o
                .get("shuffle")
                .and_then(Value::as_u64)
                .and_then(|seed| u32::try_from(seed).ok())
                .map(BlockOrder::Shuffle),
            Some(_) => None,
        }
    }

    fn json(self) -> Value {
        match self {
            BlockOrder::Ascending => json!("ascending"),
            BlockOrder::Descending => json!("descending"),
            BlockOrder::Shuffle(seed) => json!({"shuffle": seed}),
        }
    }

    pub(crate) fn started(self, blocks: u32, k: i64) -> Vec<u32> {
        let mut order: Vec<u32> = (0..blocks).collect();
        match self {
            BlockOrder::Ascending => {}
            BlockOrder::Descending => order.reverse(),
            BlockOrder::Shuffle(seed) => {
                let mut state = (u64::from(seed) << 32) ^ k as u64 ^ 0x9E37_79B9_7F4A_7C15;
                for i in (1..order.len()).rev() {
                    state = state
                        .wrapping_mul(6_364_136_223_846_793_005)
                        .wrapping_add(1_442_695_040_888_963_407);
                    order.swap(i, ((state >> 33) % (i as u64 + 1)) as usize);
                }
            }
        }
        order
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum ItemOrder {
    #[default]
    Forward,
    Reverse,
    Concurrent,
}

impl ItemOrder {
    fn of(v: Option<&Value>) -> Option<ItemOrder> {
        match v.map(Value::as_str) {
            None | Some(Some("forward")) => Some(ItemOrder::Forward),
            Some(Some("reverse")) => Some(ItemOrder::Reverse),
            Some(Some("concurrent")) => Some(ItemOrder::Concurrent),
            Some(_) => None,
        }
    }

    fn name(self) -> &'static str {
        match self {
            ItemOrder::Forward => "forward",
            ItemOrder::Reverse => "reverse",
            ItemOrder::Concurrent => "concurrent",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Host {
    pub form: Form,
    pub threads: usize,
    pub block_order: BlockOrder,
    pub item_order: ItemOrder,
}

thread_local! {
    static HOSTED: Cell<Option<Host>> = const { Cell::new(None) };
}

pub fn host_as(host: Option<Host>) {
    HOSTED.set(host);
}

pub(crate) fn host(class: Class) -> Host {
    HOSTED.get().unwrap_or_else(|| Host::app(class))
}

impl Host {
    pub fn checks() -> Host {
        Host {
            form: Form::OneInstance,
            threads: 1,
            block_order: BlockOrder::Ascending,
            item_order: ItemOrder::Forward,
        }
    }

    pub fn app(class: Class) -> Host {
        match verdict().logic_threads(class) {
            1 => Host::checks(),
            threads => Host {
                form: verdict(),
                threads,
                ..Host::checks()
            },
        }
    }

    pub fn of(line: &Value, class: Class) -> Result<Host, &'static str> {
        let threads = match line.get("threads") {
            None => verdict().logic_threads(class),
            Some(n) => n
                .as_u64()
                .filter(|n| (1..=THREADS_MOST).contains(n))
                .ok_or("threads")? as usize,
        };
        Ok(Host {
            form: verdict(),
            threads,
            block_order: BlockOrder::of(line.get("block_order")).ok_or("block_order")?,
            item_order: ItemOrder::of(line.get("item_order")).ok_or("item_order")?,
        })
    }

    pub fn json(self) -> Value {
        json!({"verdict": verdict().name(), "form": self.form.name(), "threads": self.threads,
            "block_order": self.block_order.json(), "item_order": self.item_order.name()})
    }
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Plants {
    pub form_disagrees_with_verdict: bool,
    pub run_without_restore: bool,
    pub workers_share_scratch: bool,
    pub sync_skips_dirty_page: bool,
    pub sync_copies_whole_memory: bool,
    pub count_from_threads: bool,
    pub second_item_reads_same_step: bool,
    pub check_caps_each_block_alone: bool,
    pub share_fuel_counter: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Span {
    pub at: u32,
    pub bytes: u32,
}

impl Span {
    fn range(self) -> Range<usize> {
        self.at as usize..self.at as usize + self.bytes as usize
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Parallel {
    pub blocks: u32,
    pub out: Vec<Span>,
    pub scratch: Vec<Span>,
    pub fuel: i64,
    pub join: bool,
}

impl Parallel {
    fn slice(&self, region: Span, b: u32) -> Range<usize> {
        let at = region.at as usize + b as usize * region.bytes as usize;
        at..at + region.bytes as usize
    }

    fn own(&self, b: u32) -> Vec<Range<usize>> {
        let mut own: Vec<Range<usize>> = self
            .out
            .iter()
            .map(|region| self.slice(*region, b))
            .chain(self.scratch.iter().map(|s| s.range()))
            .collect();
        own.sort_by_key(|r| r.start);
        own
    }

    pub fn slices_bytes(&self) -> u64 {
        self.out
            .iter()
            .map(|region| u64::from(self.blocks) * u64::from(region.bytes))
            .sum()
    }

    pub fn sum(&self, budget: i64) -> i64 {
        budget + i64::from(self.blocks) * self.fuel
    }

    pub fn web(&self) -> Value {
        let spans =
            |list: &[Span]| -> Vec<Value> { list.iter().map(|s| json!([s.at, s.bytes])).collect() };
        json!({"blocks": self.blocks, "out": spans(&self.out), "scratch": spans(&self.scratch),
            "fuel": self.fuel, "join": self.join})
    }
}

pub fn critical_path(whole: i64, blocks: &[i64], threads: usize) -> i64 {
    let mut dealt = vec![0i64; threads.max(1)];
    for (b, fuel) in blocks.iter().enumerate() {
        dealt[b % threads.max(1)] += fuel;
    }
    whole - blocks.iter().sum::<i64>() + dealt.into_iter().max().unwrap_or(0)
}

type Signature = (Vec<ValType>, Vec<ValType>);

fn exported(bytes: &[u8], name: &str) -> Option<Signature> {
    let (mut types, mut functions, mut index) = (Vec::new(), Vec::new(), None);
    for payload in Parser::new(0).parse_all(bytes) {
        match payload.ok()? {
            Payload::TypeSection(s) => {
                for ty in s.into_iter_err_on_gc_types() {
                    let ty = ty.ok()?;
                    types.push((ty.params().to_vec(), ty.results().to_vec()));
                }
            }
            Payload::FunctionSection(s) => {
                for ty in s {
                    functions.push(ty.ok()?);
                }
            }
            Payload::ExportSection(s) => {
                for e in s {
                    let e = e.ok()?;
                    if e.name == name && e.kind == ExternalKind::Func {
                        index = Some(e.index as usize);
                    }
                }
            }
            _ => {}
        }
    }
    types.get(*functions.get(index?)? as usize).cloned()
}

fn spans(
    v: Option<&Value>,
    field: &str,
    size: &str,
    most: usize,
    times: u64,
    given: &[u8],
    memory: u64,
) -> Result<Vec<(Span, u64)>, Value> {
    let bad = |at: String, what: String| {
        refusal(
            "parallel",
            what,
            json!({"field": format!("parallel/{field}{at}")}),
        )
    };
    let shape = || format!("parallel.{field} is a list of at most {most} {{at, {size}}}");
    let list = match v {
        None => return Ok(Vec::new()),
        Some(Value::Array(list)) if list.len() <= most => list,
        Some(_) => return Err(bad(String::new(), shape())),
    };
    let mut out = Vec::new();
    for (i, entry) in list.iter().enumerate() {
        let at = |what: String| bad(format!("/{i}"), what);
        let o = entry
            .as_object()
            .filter(|o| o.keys().all(|k| k == "at" || k == size))
            .ok_or_else(|| at(shape()))?;
        let name = o
            .get("at")
            .and_then(Value::as_str)
            .ok_or_else(|| at(shape()))?;
        let address = global_at(given, name).ok_or_else(|| {
            at(format!(
                "parallel.{field}[{i}].at names {name}, which the program doesn't export as an immutable i32 global"
            ))
        })?;
        let bytes = o
            .get(size)
            .and_then(Value::as_u64)
            .filter(|n| *n >= 1 && *n <= memory)
            .ok_or_else(|| {
                at(format!(
                    "parallel.{field}[{i}].{size} is a count of bytes from 1"
                ))
            })?;
        let end = u64::from(address) + times * bytes;
        if end > memory {
            return Err(at(format!(
                "parallel.{field}[{i}], {} bytes at {address}, passes the end of memory at {memory}",
                times * bytes
            )));
        }
        out.push((
            Span {
                at: address,
                bytes: bytes as u32,
            },
            end,
        ));
    }
    Ok(out)
}

pub(crate) fn of(
    v: &Value,
    given: &[u8],
    memory: u64,
    budget: i64,
    plants: Plants,
) -> Result<Parallel, Value> {
    let bad = |field: &str, what: String| {
        refusal(
            "parallel",
            what,
            json!({"field": format!("parallel/{field}")}),
        )
    };
    let o = v
        .as_object()
        .ok_or_else(|| bad("", "parallel is {blocks, out, scratch, fuel}".into()))?;
    if let Some(k) = o
        .keys()
        .find(|k| !["blocks", "out", "scratch", "fuel"].contains(&k.as_str()))
    {
        return Err(bad(k, format!("parallel has no field {k}")));
    }
    let blocks = o
        .get("blocks")
        .and_then(Value::as_u64)
        .filter(|n| (BLOCKS.0..=BLOCKS.1).contains(n))
        .ok_or_else(|| {
            bad(
                "blocks",
                format!(
                    "parallel.blocks is a count from {} to {}",
                    BLOCKS.0, BLOCKS.1
                ),
            )
        })?;
    let most = crate::piece::FUEL.1;
    let fuel = match o.get("fuel") {
        None => BLOCK_FUEL,
        Some(n) => n
            .as_u64()
            .filter(|n| (1..=most).contains(n))
            .ok_or_else(|| bad("fuel", format!("parallel.fuel is at most {most}")))?,
    } as i64;
    let out = spans(
        o.get("out"),
        "out",
        "stride",
        OUT_MOST,
        blocks,
        given,
        memory,
    )?;
    let scratch = spans(
        o.get("scratch"),
        "scratch",
        "bytes",
        SCRATCH_MOST,
        1,
        given,
        memory,
    )?;
    let regions: Vec<(String, u64, u64)> = out
        .iter()
        .map(|(s, end)| ("out", s, end))
        .chain(scratch.iter().map(|(s, end)| ("scratch", s, end)))
        .enumerate()
        .map(|(i, (field, s, end))| (format!("{field} region {i}"), u64::from(s.at), *end))
        .collect();
    for (i, (name, start, end)) in regions.iter().enumerate() {
        if let Some((other, ..)) = regions[..i].iter().find(|(_, a, b)| start < b && a < end) {
            return Err(bad(
                "",
                format!("parallel's {name}, bytes {start} to {end}, overlaps its {other}"),
            ));
        }
    }
    let parallel = Parallel {
        blocks: blocks as u32,
        out: out.into_iter().map(|(s, _)| s).collect(),
        scratch: scratch.into_iter().map(|(s, _)| s).collect(),
        fuel,
        join: exported(given, "join").is_some(),
    };
    if exported(given, "block") != Some((vec![ValType::I64, ValType::I32], Vec::new())) {
        return Err(bad(
            "",
            "an item with parallel exports block(k: i64, b: i32)".into(),
        ));
    }
    if parallel.join && exported(given, "join") != Some((vec![ValType::I64], Vec::new())) {
        return Err(bad(
            "",
            "an item with parallel exports join as join(k: i64)".into(),
        ));
    }
    let sum = parallel.sum(budget);
    if sum > most as i64 && !plants.check_caps_each_block_alone {
        let mut refused = bad(
            "fuel",
            format!(
                "budget.fuel {budget} and {blocks} blocks of parallel.fuel {fuel} come to {sum} together, past {most}, the most one step may use"
            ),
        );
        refused["sum"] = json!(sum);
        refused["most"] = json!(most);
        return Err(refused);
    }
    Ok(parallel)
}

fn written(runner: &mut Runner, names: &Names) -> Vec<u32> {
    let mut pages = Vec::new();
    for (word, name) in names.pages.iter().enumerate() {
        if let Some(Val::I64(bits)) = runner.global(name) {
            for bit in 0..64 {
                if (bits as u64) >> bit & 1 == 1 {
                    pages.push(word as u32 * 64 + bit);
                }
            }
        }
    }
    pages
}

fn fuel_left(runner: &mut Runner) -> i64 {
    match runner.global(FUEL) {
        Some(Val::I64(left)) => left,
        _ => 0,
    }
}

fn first_difference(a: &[u8], b: &[u8]) -> Option<usize> {
    if a == b {
        return None;
    }
    a.iter().zip(b).position(|(x, y)| x != y)
}

fn first_stray(own: &[Range<usize>], memory: &[u8], before: &[u8], written: &[u32]) -> Option<u32> {
    for page in written {
        let from = *page as usize * SIZE;
        let to = (from + SIZE).min(memory.len());
        if from >= to || memory[from..to] == before[from..to] {
            continue;
        }
        let mut at = from;
        for r in own.iter().filter(|r| r.start < to && r.end > from) {
            let end = r.start.max(at);
            if let Some(i) = first_difference(&memory[at..end], &before[at..end]) {
                return Some((at + i) as u32);
            }
            at = r.end.min(to).max(at);
        }
        if let Some(i) = first_difference(&memory[at..to], &before[at..to]) {
            return Some((at + i) as u32);
        }
    }
    None
}

pub(crate) fn named(mut trap: Value, item: &Item, block: Option<u32>) -> Value {
    if item.parallel.is_some() {
        trap["block"] = json!(block);
    }
    trap
}

pub(crate) fn pages_of(spans: impl Iterator<Item = Range<usize>>) -> BTreeSet<u32> {
    spans
        .filter(|r| r.start < r.end)
        .flat_map(|r| (r.start / SIZE) as u32..=((r.end - 1) / SIZE) as u32)
        .collect()
}
