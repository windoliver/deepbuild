use deep_sandbox_wasmtime::{Call, Outcome, Runner};
use serde_json::{json, Value};

use super::run::{run, Ran, State, Step, Stopped};
use super::{fuel_left, host, written, Host, ItemOrder, Parallel, Plants};
use crate::mirrors;
use crate::piece::Item;
use crate::world::{Live, Names, Record, World};

pub(crate) struct Reads {
    pub k: i64,
    pub t: i64,
    pub inputs: Vec<Value>,
    pub call: Call,
}

pub(crate) struct Called {
    out: Result<Outcome, String>,
    left: i64,
    pages: Vec<u32>,
    blocks: Option<Result<Ran, Box<Stopped>>>,
    wall_ns: u64,
}

pub(crate) type Trapped = (String, Option<u32>, Option<u32>, Option<u32>);

#[derive(Default)]
pub(crate) struct Stepping {
    pub(crate) state: Option<State>,
    thread: usize,
    row: Option<Value>,
}

impl Stepping {
    pub(crate) fn starts(&mut self, thread: usize) {
        self.thread = thread;
        self.row = None;
    }

    pub(crate) fn mark(&mut self, pages: impl IntoIterator<Item = u32>) {
        if let Some(state) = self.state.as_mut() {
            state.mark(pages);
        }
    }

    pub(crate) fn forget(&mut self) {
        if let Some(state) = self.state.as_mut() {
            state.forget();
        }
    }

    pub(crate) fn fill(&self, row: &mut Value) {
        row["thread"] = json!(self.thread);
        if let (Some(Value::Object(more)), Some(row)) = (&self.row, row.as_object_mut()) {
            row.extend(more.clone());
        }
    }
}

struct Calling<'a> {
    parallel: Option<&'a Parallel>,
    names: &'a Names,
    k: i64,
    stack: i32,
    host: Host,
    plants: Plants,
    #[cfg(not(target_arch = "wasm32"))]
    program: Option<&'a deep_sandbox_wasmtime::Program>,
}

impl<'a> Calling<'a> {
    fn of(item: &'a Item, names: &'a Names, k: i64, host: Host, plants: Plants) -> Calling<'a> {
        Calling {
            parallel: item.parallel.as_ref(),
            names,
            k,
            stack: item.stack,
            host,
            plants,
            #[cfg(not(target_arch = "wasm32"))]
            program: item.compiled.get(),
        }
    }

    fn called(&self, call: &Call, state: &mut Option<State>, runner: &mut Runner) -> Called {
        let began = self.parallel.map(|_| web_time::Instant::now());
        let out = runner.call(call);
        let left = fuel_left(runner);
        let pages = written(runner, self.names);
        let clean = matches!(&out, Ok(o) if o.trap.is_none());
        let blocks = self.parallel.filter(|_| clean).map(|parallel| {
            let state = state.get_or_insert_with(State::default);
            state.mark(pages.iter().copied());
            let step = Step {
                parallel,
                names: self.names,
                k: self.k,
                stack: self.stack,
                join_fuel: left,
                host: self.host,
                plants: self.plants,
                #[cfg(not(target_arch = "wasm32"))]
                stepped: &pages,
                #[cfg(not(target_arch = "wasm32"))]
                program: self.program,
            };
            run(&step, state, runner)
        });
        let wall_ns = began.map_or(0, |b| (b.elapsed().as_nanos() as u64).max(1));
        Called {
            out,
            left,
            pages,
            blocks,
            wall_ns,
        }
    }
}

impl Called {
    pub(crate) fn taken(
        self,
        item: &Item,
        l: &mut Live,
        at: (usize, i64),
        rec: &mut Record,
    ) -> (i64, Vec<u32>, Option<Trapped>) {
        let (i, k) = at;
        let mut fuel = (item.fuel - self.left).clamp(0, item.fuel);
        let mut pages = self.pages;
        let mut trap = match self.out {
            Ok(o) => o
                .trap
                .map(|t| (t.kind, Some(t.function), Some(t.offset), None)),
            Err(e) => Some((format!("run_failed: {e}"), None, None, None)),
        };
        if let Some(blocks) = self.blocks {
            let (ran, stopped) = match blocks {
                Ok(ran) => (ran, None),
                Err(s) => {
                    let s = *s;
                    (s.ran, Some((s.kind, s.function, s.offset, s.block)))
                }
            };
            fuel += ran.blocks.iter().sum::<i64>() + ran.join;
            pages.extend(ran.pages.iter().copied());
            pages.sort_unstable();
            pages.dedup();
            l.stepping.row = Some(
                json!({"blocks": ran.blocks, "order": ran.order, "wall_ns": self.wall_ns,
                "merge_ns": ran.merge_ns, "merge_bytes": ran.merge_bytes, "map_ns": 0,
                "sync_ns": ran.sync_ns, "synced_pages": ran.synced_pages}),
            );
            if !rec.none {
                rec.blocks.entry(i).or_default().insert(k, ran.blocks);
            }
            trap = stopped;
        }
        l.mark(pages.iter().copied());
        if !rec.none {
            rec.fuel.entry(i).or_default().push((k, fuel));
        }
        (fuel, pages, trap)
    }
}

impl World {
    fn steps_after(&mut self, i: usize, rec: &mut Record) {
        if self.planted.services_after_checkpoint {
            self.lives[i].late = !self.piece.items[i].services.is_empty();
        } else {
            self.serve(i, rec);
        }
    }

    fn steps_in_turn(
        &mut self,
        i: usize,
        snapshot: &[Vec<u8>],
        rec: &mut Record,
        held: &mut mirrors::Held,
    ) {
        let piece = self.piece.clone();
        let (host, plants) = (host(piece.class), self.planted.step_blocks);
        let started = rec.ns.is_some().then(std::time::Instant::now);
        if let Some(reads) = self.step_reads(i, 0, snapshot, rec) {
            let Live {
                runner,
                names,
                stepping,
                ..
            } = &mut self.lives[i];
            let calling = Calling::of(&piece.items[i], names, reads.k, host, plants);
            let called = calling.called(&reads.call, &mut stepping.state, runner);
            self.step_writes(i, reads, called, rec, held);
        }
        if let (Some(ns), Some(s)) = (rec.ns.as_mut(), started) {
            ns.push((i, s.elapsed().as_nanos() as u64));
        }
        self.steps_after(i, rec);
    }

    #[cfg(not(target_arch = "wasm32"))]
    fn steps_at_once(
        &mut self,
        group: &[usize],
        snapshot: &[Vec<u8>],
        rec: &mut Record,
        held: &mut mirrors::Held,
    ) {
        let piece = self.piece.clone();
        let (host, plants) = (host(piece.class), self.planted.step_blocks);
        let threads = host.threads.max(1);
        let reads: Vec<(usize, Option<Reads>)> = group
            .iter()
            .enumerate()
            .map(|(at, i)| (*i, self.step_reads(*i, at % threads, snapshot, rec)))
            .collect();
        let mut called: Vec<Option<Called>> = Vec::new();
        for wave in reads.chunks(threads) {
            let mut free: Vec<Option<&mut Live>> = self.lives.iter_mut().map(Some).collect();
            let jobs: Vec<(&mut Runner, deep_sandbox_wasmtime::Job<'_, Called>)> = wave
                .iter()
                .filter_map(|(i, reads)| Some((*i, reads.as_ref()?)))
                .map(|(i, reads)| {
                    let Live {
                        runner,
                        names,
                        stepping,
                        ..
                    } = free[i].take().expect("an item steps once at one time");
                    let calling = Calling::of(&piece.items[i], names, reads.k, host, plants);
                    let (call, state) = (&reads.call, &mut stepping.state);
                    let job: deep_sandbox_wasmtime::Job<'_, Called> =
                        Box::new(move |runner: &mut Runner| calling.called(call, state, runner));
                    (runner, job)
                })
                .collect();
            let mut ran = Runner::each(jobs).into_iter();
            called.extend(
                wave.iter()
                    .map(|(_, reads)| reads.as_ref().and_then(|_| ran.next())),
            );
        }
        for ((i, reads), called) in reads.into_iter().zip(called) {
            if let (Some(reads), Some(called)) = (reads, called) {
                self.step_writes(i, reads, called, rec, held);
            }
            self.steps_after(i, rec);
        }
    }

    pub(in crate::world) fn step_group(
        &mut self,
        group: &[usize],
        snapshot: &mut [Vec<u8>],
        rec: &mut Record,
        held: &mut mirrors::Held,
    ) {
        let order = host(self.piece.class).item_order;
        #[cfg(not(target_arch = "wasm32"))]
        if order == ItemOrder::Concurrent {
            return self.steps_at_once(group, snapshot, rec, held);
        }
        let mut turns = group.to_vec();
        if order == ItemOrder::Reverse {
            turns.reverse();
        }
        for i in turns {
            self.steps_in_turn(i, snapshot, rec, held);
            if self.planted.step_blocks.second_item_reads_same_step {
                snapshot[i].clone_from(&self.lives[i].arrays);
            }
        }
    }
}
