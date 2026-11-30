use std::collections::BTreeSet;

use deep_sandbox_wasmtime::{Call, Runner, Val};

use super::{first_stray, fuel_left, pages_of, written, Form, Host, Parallel, Plants, SIZE};
use crate::budget::cpu_ns;
use crate::world::Names;

enum Before {
    Heap(Vec<u8>),
    #[cfg(not(target_arch = "wasm32"))]
    File(super::mapped::File),
}

impl Before {
    fn bytes(&self) -> &[u8] {
        match self {
            Before::Heap(bytes) => bytes,
            #[cfg(not(target_arch = "wasm32"))]
            Before::File(file) => file.bytes(),
        }
    }

    fn bytes_mut(&mut self) -> &mut [u8] {
        match self {
            Before::Heap(bytes) => bytes,
            #[cfg(not(target_arch = "wasm32"))]
            Before::File(file) => file.bytes_mut(),
        }
    }

    fn fits(&self, form: Form, len: usize) -> bool {
        match (self, form) {
            (Before::Heap(bytes), Form::OneInstance) => bytes.len() == len,
            #[cfg(not(target_arch = "wasm32"))]
            (Before::File(file), Form::CopyOnWrite) => file.len() == len,
            _ => false,
        }
    }

    fn sized(form: Form, len: usize) -> Result<Before, String> {
        match form {
            #[cfg(not(target_arch = "wasm32"))]
            Form::CopyOnWrite => super::mapped::File::new(len).map(Before::File),
            _ => Ok(Before::Heap(vec![0; len])),
        }
    }
}

pub(crate) struct State {
    before: Before,
    stale: BTreeSet<u32>,
    whole: bool,
    #[cfg(not(target_arch = "wasm32"))]
    forks: Vec<deep_sandbox_wasmtime::Lent>,
}

impl Default for State {
    fn default() -> State {
        State {
            before: Before::Heap(Vec::new()),
            stale: BTreeSet::new(),
            whole: true,
            #[cfg(not(target_arch = "wasm32"))]
            forks: Vec::new(),
        }
    }
}

impl State {
    pub(crate) fn mark(&mut self, pages: impl IntoIterator<Item = u32>) {
        if !self.whole {
            self.stale.extend(pages);
        }
    }

    pub(crate) fn forget(&mut self) {
        self.whole = true;
    }

    fn hold(&mut self, form: Form, memory: &[u8]) -> Result<(), String> {
        if !self.before.fits(form, memory.len()) {
            self.before = Before::sized(form, memory.len())?;
            self.whole = true;
        }
        let before = self.before.bytes_mut();
        if std::mem::take(&mut self.whole) {
            before.copy_from_slice(memory);
        } else {
            for page in &self.stale {
                let from = *page as usize * SIZE;
                let to = (from + SIZE).min(memory.len());
                if from < to {
                    before[from..to].copy_from_slice(&memory[from..to]);
                }
            }
        }
        self.stale.clear();
        Ok(())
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
    pub map_ns: u64,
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
    map_ns: u64,
}

fn failed(why: String) -> Done {
    Done {
        fuel: 0,
        pages: Vec::new(),
        stop: Some(Stop::Failed(why)),
        slices: Vec::new(),
        map_ns: 0,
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
        let memory = runner.memory_mut("memory").expect("a memory");
        for s in &p.scratch {
            memory[s.range()].fill(0);
        }
    }
    for name in &step.names.pages {
        let _ = runner.set(name, Val::I64(0));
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
    let memory = runner.memory("memory").expect("a memory");
    let stop = match out {
        Ok(o) => o.trap.map(Stop::Trap),
        Err(e) => Some(Stop::Failed(e)),
    }
    .or_else(|| first_stray(&p.own(b), memory, before?, &pages).map(Stop::Write));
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
        map_ns: 0,
    }
}

fn globals_of(runner: &mut Runner, names: &Names) -> Vec<(String, Val)> {
    names
        .globals
        .iter()
        .map(|(name, _)| (name.clone(), runner.global(name).unwrap_or(Val::I32(0))))
        .collect()
}

fn one_instance(
    step: &Step<'_>,
    before: &[u8],
    runner: &mut Runner,
    order: &[u32],
) -> Vec<Option<Done>> {
    let p = step.parallel;
    let keeps = step.plants.run_without_restore;
    let globals = globals_of(runner, step.names);
    let mut done: Vec<Option<Done>> = (0..p.blocks).map(|_| None).collect();
    let mut lowest: Option<u32> = None;
    let mut spent = 0;
    for (i, b) in order.iter().copied().enumerate() {
        if lowest.is_some_and(|stopped| stopped < b) {
            continue;
        }
        let fuel = match step.plants.share_fuel_counter {
            true => (p.fuel - spent).max(0),
            false => p.fuel,
        };
        let ran = block(
            step,
            runner,
            (!keeps).then_some(before),
            b,
            fuel,
            !keeps || i == 0,
        );
        spent += ran.fuel;
        if !keeps {
            let memory = runner.memory_mut("memory").expect("a memory");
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
                let r = r.start..r.end.min(memory.len());
                memory[r.clone()].copy_from_slice(&before[r]);
            }
            for (name, value) in &globals {
                let _ = runner.set(name, *value);
            }
        }
        if ran.stop.is_some() {
            lowest = Some(b);
        }
        done[b as usize] = Some(ran);
    }
    done
}

#[cfg(not(target_arch = "wasm32"))]
fn mapped_block(
    step: &Step<'_>,
    file: &super::mapped::File,
    globals: &[(String, Val)],
    runner: &mut Runner,
    b: u32,
    scratch: Option<&[u8]>,
) -> Done {
    let p = step.parallel;
    let started = web_time::Instant::now();
    let memory = runner.memory_mut("memory").expect("a memory");
    if let Err(why) = file.lay_over(memory) {
        return failed(why);
    }
    for r in p.own(b) {
        for at in r.step_by(4096) {
            memory[at] = std::hint::black_box(memory[at]);
        }
    }
    if let Some(left) = scratch {
        let mut at = 0;
        for s in &p.scratch {
            memory[s.range()].copy_from_slice(&left[at..at + s.bytes as usize]);
            at += s.bytes as usize;
        }
    }
    for (name, value) in globals {
        let _ = runner.set(name, *value);
    }
    let map_ns = (started.elapsed().as_nanos() as u64).max(1);
    Done {
        map_ns,
        ..block(
            step,
            runner,
            Some(file.bytes()),
            b,
            p.fuel,
            scratch.is_none(),
        )
    }
}

#[cfg(not(target_arch = "wasm32"))]
type Dealt<'a> = (
    &'a mut Runner,
    deep_sandbox_wasmtime::Job<'a, Vec<(u32, Done)>>,
);

#[cfg(not(target_arch = "wasm32"))]
fn copy_on_write(
    step: &Step<'_>,
    state: &mut State,
    runner: &mut Runner,
    order: &[u32],
) -> Vec<Option<Done>> {
    let p = step.parallel;
    let globals = globals_of(runner, step.names);
    let mut done: Vec<Option<Done>> = (0..p.blocks).map(|_| None).collect();
    let Before::File(file) = &state.before else {
        return done;
    };
    let threads = step.host.threads.clamp(1, order.len().max(1));
    while state.forks.len() < threads {
        match step.program.map(|program| program.lent()) {
            Some(Ok(fork)) => state.forks.push(fork),
            Some(Err(why)) => {
                done[order[0] as usize] = Some(failed(why));
                return done;
            }
            None => {
                done[order[0] as usize] = Some(failed("the item's program isn't compiled".into()));
                return done;
            }
        }
    }
    let mut left: Option<Vec<u8>> = None;
    let mut started: Vec<u32> = order.to_vec();
    if step.plants.cow_share_scratch {
        let first = mapped_block(step, file, &globals, state.forks[0].runner(), 0, None);
        let memory = state.forks[0].runner().memory("memory").expect("a memory");
        left = Some(
            p.scratch
                .iter()
                .flat_map(|s| memory[s.range()].iter().copied())
                .collect(),
        );
        done[0] = Some(first);
        started.retain(|b| *b != 0);
    }
    let (globals, left) = (&globals, left.as_deref());
    let jobs: Vec<Dealt<'_>> = state
        .forks
        .iter_mut()
        .take(threads)
        .enumerate()
        .map(|(thread, fork)| {
            let mine: Vec<u32> = started
                .iter()
                .enumerate()
                .filter(|(i, _)| i % threads == thread)
                .map(|(_, b)| *b)
                .collect();
            let job: deep_sandbox_wasmtime::Job<'_, Vec<(u32, Done)>> =
                Box::new(move |runner: &mut Runner| {
                    mine.into_iter()
                        .map(|b| {
                            let shared = left.filter(|_| b == 1);
                            (b, mapped_block(step, file, globals, runner, b, shared))
                        })
                        .collect()
                });
            (fork.runner(), job)
        })
        .collect();
    for (b, ran) in Runner::each(jobs).into_iter().flatten() {
        done[b as usize] = Some(ran);
    }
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
    if let Err(why) = state.hold(step.host.form, runner.memory("memory").expect("a memory")) {
        return Err(stopped(ran, None, format!("run_failed: {why}")));
    }
    let done = match step.host.form {
        #[cfg(not(target_arch = "wasm32"))]
        Form::CopyOnWrite => copy_on_write(step, state, runner, &order),
        _ => one_instance(step, state.before.bytes(), runner, &order),
    };
    ran.order.retain(|b| done[*b as usize].is_some());
    ran.blocks = done
        .iter()
        .take(count as usize)
        .map(|d| d.as_ref().map_or(0, |d| d.fuel))
        .collect();
    ran.map_ns = done.iter().flatten().map(|d| d.map_ns).sum();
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
    let memory = runner.memory_mut("memory").expect("a memory");
    for (b, d) in done.iter().enumerate() {
        let Some(d) = d.as_ref().filter(|_| !step.plants.run_without_restore) else {
            continue;
        };
        let mut at = 0;
        for region in &p.out {
            let slice = p.slice(*region, b as u32);
            let bytes = slice.len();
            memory[slice].copy_from_slice(&d.slices[at..at + bytes]);
            at += bytes;
            ran.merge_bytes += bytes as u64;
        }
    }
    ran.merge_ns = (cpu_ns() - merging).max(1);
    ran.pages.extend(pages_of(p.out.iter().map(|region| {
        p.slice(*region, 0).start..p.slice(*region, count - 1).end
    })));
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
