use std::collections::BTreeSet;
#[cfg(not(target_arch = "wasm32"))]
use std::sync::atomic::{AtomicUsize, Ordering};

use deep_canvas_sandbox::rewrite::{SLICE, SLICES_MOST, WRITE_AT};
use deep_sandbox_wasmtime::{Call, Runner, Val};

#[cfg(not(target_arch = "wasm32"))]
use super::Form;
use super::{first_stray, fuel_left, pages_of, written, Host, Parallel, Plants, SIZE};
use crate::budget::cpu_ns;
use crate::world::Names;

#[cfg(not(target_arch = "wasm32"))]
struct Worker {
    lent: deep_sandbox_wasmtime::Lent,
    stale: BTreeSet<u32>,
    whole: bool,
}

pub(crate) struct State {
    before: Vec<u8>,
    stale: BTreeSet<u32>,
    whole: bool,
    #[cfg(not(target_arch = "wasm32"))]
    workers: Vec<Worker>,
    #[cfg(not(target_arch = "wasm32"))]
    synced: Option<(usize, BTreeSet<u32>)>,
}

impl Default for State {
    fn default() -> State {
        State {
            before: Vec::new(),
            stale: BTreeSet::new(),
            whole: true,
            #[cfg(not(target_arch = "wasm32"))]
            workers: Vec::new(),
            #[cfg(not(target_arch = "wasm32"))]
            synced: None,
        }
    }
}

impl State {
    pub(crate) fn mark(&mut self, pages: impl IntoIterator<Item = u32>) {
        let pages: Vec<u32> = pages.into_iter().collect();
        if !self.whole {
            self.stale.extend(pages.iter().copied());
        }
        #[cfg(not(target_arch = "wasm32"))]
        {
            let (synced, current) = self.synced.take().unwrap_or_default();
            for (w, worker) in self.workers.iter_mut().enumerate() {
                if !worker.whole {
                    let fresh = |page: &u32| w >= synced || !current.contains(page);
                    worker.stale.extend(pages.iter().copied().filter(fresh));
                }
            }
        }
    }

    pub(crate) fn forget(&mut self) {
        self.whole = true;
        #[cfg(not(target_arch = "wasm32"))]
        for worker in &mut self.workers {
            worker.whole = true;
        }
    }

    fn hold(&mut self, memory: &[u8]) {
        if self.before.len() != memory.len() {
            self.before = vec![0; memory.len()];
            self.whole = true;
        }
        if std::mem::take(&mut self.whole) {
            self.before.copy_from_slice(memory);
        } else {
            for page in &self.stale {
                let from = *page as usize * SIZE;
                let to = (from + SIZE).min(memory.len());
                if from < to {
                    self.before[from..to].copy_from_slice(&memory[from..to]);
                }
            }
        }
        self.stale.clear();
    }
}

pub(crate) struct Step<'a> {
    pub parallel: &'a Parallel,
    pub names: &'a Names,
    pub k: i64,
    pub stack: i32,
    pub join_fuel: i64,
    pub host: Host,
    pub plants: Plants,
    #[cfg(not(target_arch = "wasm32"))]
    pub stepped: &'a [u32],
    #[cfg(not(target_arch = "wasm32"))]
    pub program: Option<&'a deep_sandbox_wasmtime::Program>,
}

#[derive(Debug, Default)]
pub(crate) struct Ran {
    pub blocks: Vec<i64>,
    pub order: Vec<u32>,
    pub join: i64,
    pub pages: BTreeSet<u32>,
    pub merge_ns: u64,
    pub merge_bytes: u64,
    pub sync_ns: u64,
    pub synced_pages: Vec<u64>,
}

#[derive(Debug)]
pub(crate) struct Stopped {
    pub ran: Ran,
    pub block: Option<u32>,
    pub kind: String,
    pub function: Option<u32>,
    pub offset: Option<u32>,
}

enum Stop {
    Trap(deep_canvas_sandbox::trap::Trap),
    Write(u32),
    Failed(String),
}

struct Done {
    fuel: i64,
    pages: Vec<u32>,
    stop: Option<Stop>,
    slices: Vec<u8>,
}

#[cfg(not(target_arch = "wasm32"))]
fn failed(why: String) -> Done {
    Done {
        fuel: 0,
        pages: Vec::new(),
        stop: Some(Stop::Failed(why)),
        slices: Vec::new(),
    }
}

fn block(
    step: &Step<'_>,
    runner: &mut Runner,
    before: Option<&[u8]>,
    b: u32,
    fuel: i64,
    zeroed: bool,
) -> Done {
    let p = step.parallel;
    if zeroed {
        for s in &p.scratch {
            let scratch = runner.span_mut("memory", s.range()).expect("a memory");
            scratch.fill(0);
        }
    }
    for name in &step.names.pages {
        let _ = runner.set(name, Val::I64(0));
    }
    if step.names.bounds {
        bound(runner, &p.own(b));
    }
    let call = Call {
        export: "block".into(),
        args: vec![Val::I64(step.k), Val::I32(b as i32)],
        fuel,
        stack: step.stack,
        deadline: None,
    };
    let out = runner.call(&call);
    let used = (fuel - fuel_left(runner)).clamp(0, fuel);
    let pages = written(runner, step.names);
    let stray = match runner.global(WRITE_AT) {
        Some(Val::I64(at)) => at as u32,
        _ => 0,
    };
    if step.names.bounds {
        bound(runner, std::slice::from_ref(&(0..usize::MAX)));
    }
    let memory = runner.memory("memory").expect("a memory");
    let stop = match out {
        Ok(o) => o.trap.map(|t| match t.kind.as_str() {
            "block_write" => Stop::Write(stray),
            _ => Stop::Trap(t),
        }),
        Err(e) => Some(Stop::Failed(e)),
    }
    .or_else(|| {
        let before = before.filter(|_| !step.names.bounds)?;
        first_stray(&p.own(b), memory, before, &pages).map(Stop::Write)
    });
    let slices = match stop {
        None => p
            .out
            .iter()
            .flat_map(|region| memory[p.slice(*region, b)].iter().copied())
            .collect(),
        Some(_) => Vec::new(),
    };
    Done {
        fuel: used,
        pages,
        stop,
        slices,
    }
}

fn bound(runner: &mut Runner, own: &[std::ops::Range<usize>]) {
    for r in 0..SLICES_MOST as usize {
        let (from, to) = own.get(r).map_or((0, 0), |r| (r.start, r.end));
        let _ = runner.set(&format!("{SLICE}{}", 2 * r), Val::I64(from as i64));
        let _ = runner.set(&format!("{SLICE}{}", 2 * r + 1), Val::I64(to as i64));
    }
}

fn globals_of(runner: &mut Runner, names: &Names) -> Vec<(String, Val)> {
    names
        .globals
        .iter()
        .map(|(name, _)| (name.clone(), runner.global(name).unwrap_or(Val::I32(0))))
        .collect()
}

fn blocks_in(
    step: &Step<'_>,
    before: &[u8],
    globals: &[(String, Val)],
    runner: &mut Runner,
    order: impl Iterator<Item = u32>,
    left: Option<&[u8]>,
) -> Vec<(u32, Done)> {
    let p = step.parallel;
    let keeps = step.plants.run_without_restore;
    let mut done = Vec::new();
    let mut spent = 0;
    for (i, b) in order.enumerate() {
        let fuel = match step.plants.share_fuel_counter {
            true => (p.fuel - spent).max(0),
            false => p.fuel,
        };
        let shared = left.filter(|_| b == 1);
        if let Some(left) = shared {
            lay_scratch(p, runner, left);
        }
        let ran = block(
            step,
            runner,
            (!keeps).then_some(before),
            b,
            fuel,
            shared.is_none() && (!keeps || i == 0),
        );
        spent += ran.fuel;
        if !keeps {
            restore(p, runner, before, globals, b, &ran);
        }
        done.push((b, ran));
    }
    done
}

fn drop_past_stops(order: &[u32], threads: usize, done: &mut [Option<Done>]) {
    for thread in 0..threads {
        let mut lowest = u32::MAX;
        for b in order.iter().copied().skip(thread).step_by(threads) {
            let ran = &mut done[b as usize];
            if b > lowest {
                *ran = None;
            } else if ran.as_ref().is_some_and(|d| d.stop.is_some()) {
                lowest = b;
            }
        }
    }
}

fn lay_scratch(p: &Parallel, runner: &mut Runner, left: &[u8]) {
    let mut at = 0;
    for s in &p.scratch {
        let scratch = runner.span_mut("memory", s.range()).expect("a memory");
        scratch.copy_from_slice(&left[at..at + s.bytes as usize]);
        at += s.bytes as usize;
    }
}

fn restore(
    p: &Parallel,
    runner: &mut Runner,
    before: &[u8],
    globals: &[(String, Val)],
    b: u32,
    ran: &Done,
) {
    let wrote: Vec<std::ops::Range<usize>> = match ran.stop {
        None => p.own(b),
        Some(_) => ran
            .pages
            .iter()
            .map(|page| *page as usize * SIZE..(*page as usize + 1) * SIZE)
            .chain(p.scratch.iter().map(|s| s.range()))
            .collect(),
    };
    for r in wrote {
        let r = r.start..r.end.min(before.len());
        let memory = runner.span_mut("memory", r.clone()).expect("a memory");
        memory.copy_from_slice(&before[r]);
    }
    for (name, value) in globals {
        let _ = runner.set(name, *value);
    }
}

fn one_instance(
    step: &Step<'_>,
    before: &[u8],
    runner: &mut Runner,
    order: &[u32],
) -> Vec<Option<Done>> {
    let globals = globals_of(runner, step.names);
    let mut done: Vec<Option<Done>> = (0..step.parallel.blocks).map(|_| None).collect();
    for (b, ran) in blocks_in(step, before, &globals, runner, order.iter().copied(), None) {
        done[b as usize] = Some(ran);
    }
    drop_past_stops(order, 1, &mut done);
    done
}

#[cfg(not(target_arch = "wasm32"))]
fn sync(
    step: &Step<'_>,
    runner: &mut Runner,
    stale: &mut BTreeSet<u32>,
    whole: &mut bool,
    from: (&[u8], &[(String, Val)]),
) -> u64 {
    let (before, globals) = from;
    let skipped = step
        .stepped
        .last()
        .filter(|_| step.plants.sync_skips_dirty_page && !*whole);
    let memory = runner.memory_mut("memory").expect("a memory");
    let pages = match std::mem::take(whole) || step.plants.sync_copies_whole_memory {
        true => {
            memory.copy_from_slice(before);
            before.len().div_ceil(SIZE) as u64
        }
        false => {
            let mut copied = 0;
            for page in stale.iter().filter(|page| Some(*page) != skipped) {
                let from = *page as usize * SIZE;
                let to = (from + SIZE).min(memory.len());
                if from < to {
                    memory[from..to].copy_from_slice(&before[from..to]);
                    copied += 1;
                }
            }
            copied
        }
    };
    stale.clear();
    for (name, value) in globals {
        let _ = runner.set(name, *value);
    }
    pages
}

#[cfg(not(target_arch = "wasm32"))]
type Synced = (u64, u64, Vec<(u32, Done)>);

#[cfg(not(target_arch = "wasm32"))]
fn worker_buffers(
    step: &Step<'_>,
    state: &mut State,
    runner: &mut Runner,
    order: &[u32],
    ran: &mut Ran,
) -> Vec<Option<Done>> {
    let p = step.parallel;
    let globals = globals_of(runner, step.names);
    let memory = runner.memory("memory").expect("a memory");
    let mut done: Vec<Option<Done>> = (0..p.blocks).map(|_| None).collect();
    let threads = step.host.threads.clamp(1, order.len().max(1));
    while state.workers.len() < threads {
        let lent = match step.program.map(|program| program.lent()) {
            Some(Ok(lent)) => lent,
            Some(Err(why)) => {
                done[order[0] as usize] = Some(failed(why));
                return done;
            }
            None => {
                done[order[0] as usize] = Some(failed("the item's program isn't compiled".into()));
                return done;
            }
        };
        state.workers.push(Worker {
            lent,
            stale: BTreeSet::new(),
            whole: true,
        });
    }
    let from = (memory, globals.as_slice());
    let workers = &mut state.workers[..threads];
    if workers
        .iter_mut()
        .any(|w| w.lent.runner().memory("memory").map(<[u8]>::len) != Some(from.0.len()))
    {
        done[order[0] as usize] = Some(failed("a worker's memory isn't the item's size".into()));
        return done;
    }
    let mut started: Vec<u32> = order.to_vec();
    let mut left: Option<Vec<u8>> = None;
    let mut first = (0, 0);
    if step.plants.workers_share_scratch && started.contains(&0) && started.contains(&1) {
        let Worker { lent, stale, whole } = &mut workers[0];
        let syncing = web_time::Instant::now();
        first.0 = sync(step, lent.runner(), stale, whole, from);
        first.1 = syncing.elapsed().as_nanos() as u64;
        let worker = lent.runner();
        let zero = block(step, worker, Some(from.0), 0, p.fuel, true);
        let memory = worker.memory("memory").expect("a memory");
        left = Some(
            p.scratch
                .iter()
                .flat_map(|s| memory[s.range()].iter().copied())
                .collect(),
        );
        restore(p, worker, from.0, from.1, 0, &zero);
        done[0] = Some(zero);
        started.retain(|b| *b != 0);
    }
    let (left, next) = (left.as_deref(), AtomicUsize::new(0));
    let (started, next) = (started.as_slice(), &next);
    let jobs: Vec<(&mut Runner, deep_sandbox_wasmtime::Job<'_, Synced>)> = workers
        .iter_mut()
        .map(|Worker { lent, stale, whole }| {
            let job: deep_sandbox_wasmtime::Job<'_, Synced> =
                Box::new(move |worker: &mut Runner| {
                    let syncing = web_time::Instant::now();
                    let pages = sync(step, worker, stale, whole, from);
                    let ns = syncing.elapsed().as_nanos() as u64;
                    let free = std::iter::from_fn(|| {
                        started.get(next.fetch_add(1, Ordering::Relaxed)).copied()
                    });
                    (
                        pages,
                        ns,
                        blocks_in(step, from.0, from.1, worker, free, left),
                    )
                });
            (lent.runner(), job)
        })
        .collect();
    state.synced = Some((threads, step.stepped.iter().copied().collect()));
    for (thread, (pages, ns, ran_here)) in Runner::each(jobs).into_iter().enumerate() {
        let (pages, ns) = match thread {
            0 => (pages + first.0, ns + first.1),
            _ => (pages, ns),
        };
        ran.synced_pages.push(pages);
        ran.sync_ns += ns;
        for (b, d) in ran_here {
            done[b as usize] = Some(d);
        }
    }
    drop_past_stops(started, threads, &mut done);
    done
}

pub(crate) fn run(
    step: &Step<'_>,
    state: &mut State,
    runner: &mut Runner,
) -> Result<Ran, Box<Stopped>> {
    let p = step.parallel;
    let count = match step.plants.count_from_threads {
        true => (step.host.threads as u32).clamp(1, p.blocks),
        false => p.blocks,
    };
    let order = step.host.block_order.started(count, step.k);
    let mut ran = Ran {
        order: order.clone(),
        ..Ran::default()
    };
    let stopped = |ran: Ran, block: Option<u32>, kind: String| {
        Box::new(Stopped {
            ran,
            block,
            kind,
            function: None,
            offset: None,
        })
    };
    let done = match step.host.form {
        #[cfg(not(target_arch = "wasm32"))]
        Form::WorkerBuffers => worker_buffers(step, state, runner, &order, &mut ran),
        _ => {
            state.hold(runner.memory("memory").expect("a memory"));
            one_instance(step, &state.before, runner, &order)
        }
    };
    ran.order.retain(|b| done[*b as usize].is_some());
    ran.blocks = done
        .iter()
        .take(count as usize)
        .map(|d| d.as_ref().map_or(0, |d| d.fuel))
        .collect();
    if step.plants.run_without_restore {
        ran.pages
            .extend(done.iter().flatten().flat_map(|d| &d.pages));
        ran.pages
            .extend(pages_of(p.scratch.iter().map(|s| s.range())));
    }
    if let Some((b, stop)) = done
        .iter()
        .enumerate()
        .find_map(|(b, d)| Some((b as u32, d.as_ref()?.stop.as_ref()?)))
    {
        let mut stopped = stopped(ran, Some(b), String::new());
        match stop {
            Stop::Trap(trap) => {
                stopped.kind.clone_from(&trap.kind);
                stopped.function = Some(trap.function);
                stopped.offset = Some(trap.offset);
            }
            Stop::Write(at) => {
                stopped.kind = "block_write".into();
                stopped.offset = Some(*at);
            }
            Stop::Failed(why) => stopped.kind = format!("run_failed: {why}"),
        }
        return Err(stopped);
    }
    let merging = cpu_ns();
    for (b, d) in done.iter().enumerate() {
        let Some(d) = d.as_ref().filter(|_| !step.plants.run_without_restore) else {
            continue;
        };
        let mut at = 0;
        for region in &p.out {
            let slice = p.slice(*region, b as u32);
            let bytes = slice.len();
            let merged = runner.span_mut("memory", slice).expect("a memory");
            merged.copy_from_slice(&d.slices[at..at + bytes]);
            at += bytes;
            ran.merge_bytes += bytes as u64;
        }
    }
    ran.merge_ns = (cpu_ns() - merging).max(1);
    ran.pages.extend(pages_of(p.out.iter().map(|region| {
        p.slice(*region, 0).start..p.slice(*region, count - 1).end
    })));
    #[cfg(not(target_arch = "wasm32"))]
    if let Some((_, current)) = state.synced.as_mut() {
        current.retain(|page| !ran.pages.contains(page));
    }
    if p.join {
        for name in &step.names.pages {
            let _ = runner.set(name, Val::I64(0));
        }
        let call = Call {
            export: "join".into(),
            args: vec![Val::I64(step.k)],
            fuel: step.join_fuel.max(0),
            stack: step.stack,
            deadline: None,
        };
        let out = runner.call(&call);
        ran.join = (call.fuel - fuel_left(runner)).clamp(0, call.fuel);
        ran.pages.extend(written(runner, step.names));
        match out {
            Ok(o) => {
                if let Some(trap) = o.trap {
                    let mut stopped = stopped(ran, None, trap.kind);
                    stopped.function = Some(trap.function);
                    stopped.offset = Some(trap.offset);
                    return Err(stopped);
                }
            }
            Err(why) => return Err(stopped(ran, None, format!("run_failed: {why}"))),
        }
    }
    Ok(ran)
}
