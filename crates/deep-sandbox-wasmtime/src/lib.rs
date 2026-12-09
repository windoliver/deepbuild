//! sandbox@1's engine in the app (#238): wasmtime =49.0.5 runs the bytes the sandbox module
//! rewrote. Before each call the runner sets the rewrite's counters (fuel, stack in use, the stack's
//! cap, the trap code); after a trap it reads the code the rewrite left, or maps the engine's own
//! trap to its kind, and names the function and the offset in the program as written, through the
//! offset map the rewrite carries.

#[cfg(not(target_arch = "wasm32"))]
mod cache;
#[cfg(not(target_arch = "wasm32"))]
mod fast;
pub mod layouts;
pub mod service;
// #172: in the web player the browser's own WebAssembly engine stands in for wasmtime, behind the
// same Runner, so the logic module steps the same rewritten bytes there.
#[cfg(target_arch = "wasm32")]
mod web;

#[cfg(not(target_arch = "wasm32"))]
use std::cell::UnsafeCell;
#[cfg(not(target_arch = "wasm32"))]
use std::rc::Rc;
#[cfg(not(target_arch = "wasm32"))]
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
#[cfg(not(target_arch = "wasm32"))]
use std::sync::{mpsc, OnceLock};
use std::sync::Arc;
use std::time::Duration;

#[cfg(not(target_arch = "wasm32"))]
use deep_canvas_sandbox::rewrite::{
    locate, offsets, Entry, FUEL, PAGES, STACK, STACK_CAP, TRAP, TRAP_FUEL, TRAP_SERVICES,
};
#[cfg(not(target_arch = "wasm32"))]
use deep_canvas_sandbox::trap::raised;
use deep_canvas_sandbox::trap::Trap;
#[cfg(not(target_arch = "wasm32"))]
pub use wasmtime::Val;
#[cfg(not(target_arch = "wasm32"))]
use wasmtime::{
    Caller, Config, Engine, Extern, Func, FuncType, Instance, InstanceAllocationStrategy, Module,
    PoolingAllocationConfig, Store, UpdateDeadline, ValType, WasmBacktrace,
};
#[cfg(target_arch = "wasm32")]
pub use web::{Runner, Val};

/// The wasmtime this engine links.
pub const WASMTIME: &str = "49.0.5";

/// The native stack each call gets, past any cap the rewrite charges against (at most 2 MiB, the
/// most wasmtime allows), so the rewrite's `stack` trap comes first. A budget's stack keeps under
/// it on every engine, so a budget means the same in the web player.
const NATIVE_STACK: usize = 2 << 20;

/// Planted wrong engines, for the kit's proof (#238).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Faults {
    /// Meters with wasmtime's own fuel instead of the rewrite's.
    pub wasmtime_fuel: bool,
    /// Reports every engine trap as `unreachable`.
    pub every_trap_unreachable: bool,
    pub engine_per_call: bool,
    pub fast_tier_drops_fuel: bool,
    pub fast_tier_drops_nan_canonicalization: bool,
    pub aot_cache_skips_digest: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Tier {
    Fast,
    Optimized,
}

/// One call into a program: an export, its arguments and its budgets.
#[derive(Clone, Debug)]
pub struct Call {
    pub export: String,
    pub args: Vec<Val>,
    pub fuel: i64,
    pub stack: i32,
    /// A wall-clock limit, for a run that might never end (a planted twin under the kit).
    pub deadline: Option<Duration>,
}

pub type Answer = Arc<dyn Fn(&[u8]) -> Option<Vec<u8>> + Send + Sync>;

#[derive(Clone)]
pub struct Import {
    pub module: String,
    pub fuel: i64,
    pub request: u32,
    pub result: u32,
    pub answer: Answer,
}

/// What a call left: its results, or the trap that stopped it.
#[derive(Clone, Debug)]
pub struct Outcome {
    pub results: Vec<Val>,
    pub trap: Option<Trap>,
}

#[cfg(not(target_arch = "wasm32"))]
pub(crate) static COMPILES: AtomicU64 = AtomicU64::new(0);

/// #2662: how many modules this process has compiled; instantiating one doesn't count.
#[cfg(not(target_arch = "wasm32"))]
pub fn compiles() -> u64 {
    COMPILES.load(Ordering::Relaxed)
}

#[cfg(not(target_arch = "wasm32"))]
static REWRITES: AtomicU64 = AtomicU64::new(0);
#[cfg(not(target_arch = "wasm32"))]
static RUNS: AtomicU64 = AtomicU64::new(0);

#[cfg(not(target_arch = "wasm32"))]
pub fn rewrites_and_runs() -> (u64, u64) {
    (
        REWRITES.load(Ordering::Relaxed),
        RUNS.load(Ordering::Relaxed),
    )
}

#[cfg(not(target_arch = "wasm32"))]
pub(crate) fn rewrote() {
    REWRITES.fetch_add(1, Ordering::Relaxed);
}

#[cfg(not(target_arch = "wasm32"))]
pub(crate) static CRANELIFT: AtomicU64 = AtomicU64::new(0);

#[cfg(not(target_arch = "wasm32"))]
pub fn cranelift_compiles() -> u64 {
    CRANELIFT.load(Ordering::Relaxed)
}

#[cfg(not(target_arch = "wasm32"))]
pub fn drop_memory_cache() {
    cache::drop_all();
}

#[cfg(not(target_arch = "wasm32"))]
const POOL_SLOTS: u32 = 64;

#[cfg(not(target_arch = "wasm32"))]
fn config(faults: Faults, pooled: bool) -> Config {
    let mut config = Config::new();
    config
        .wasm_backtrace_max_frames(std::num::NonZeroUsize::new(1))
        .cranelift_nan_canonicalization(false)
        .consume_fuel(faults.wasmtime_fuel)
        .epoch_interruption(true)
        .max_wasm_stack(NATIVE_STACK)
        .wasm_simd(false)
        .wasm_relaxed_simd(false)
        .wasm_tail_call(false)
        .wasm_multi_memory(false)
        .wasm_memory64(false)
        .wasm_extended_const(false)
        .wasm_custom_page_sizes(false)
        .wasm_wide_arithmetic(false);
    if pooled {
        let mut pool = PoolingAllocationConfig::default();
        pool.total_core_instances(POOL_SLOTS)
            .total_memories(POOL_SLOTS)
            .total_tables(4 * POOL_SLOTS)
            .max_tables_per_module(4)
            .table_elements(deep_canvas_sandbox::check::MAX_TABLE as usize)
            .max_memory_size(1 << 32)
            .linear_memory_keep_resident(1 << 32)
            .table_keep_resident(1 << 32)
            .max_unused_warm_slots(64);
        config.allocation_strategy(InstanceAllocationStrategy::Pooling(pool));
    }
    config
}

#[cfg(not(target_arch = "wasm32"))]
fn shared_engine(faults: Faults, pooled: bool) -> Result<Engine, String> {
    // fixed: four shared engines, one per fuel and pooling choice, made on first use
    static ENGINES: [OnceLock<Result<Engine, String>>; 4] = [const { OnceLock::new() }; 4];
    ENGINES[usize::from(faults.wasmtime_fuel) * 2 + usize::from(pooled)]
        .get_or_init(|| Engine::new(&config(faults, pooled)).map_err(|e| e.to_string()))
        .clone()
}

#[cfg(not(target_arch = "wasm32"))]
fn optimized(sized: &[u8], faults: Faults, pooled: bool) -> Result<(Engine, Module), String> {
    let engine = shared_engine(faults, pooled)?;
    let module = cache::module(&engine, sized, faults.aot_cache_skips_digest)?;
    Ok((engine, module))
}

#[cfg(not(target_arch = "wasm32"))]
type Spare = Arc<OnceLock<Result<(Engine, Module), String>>>;

#[cfg(not(target_arch = "wasm32"))]
#[derive(Clone)]
enum Code {
    Optimized {
        engine: Engine,
        module: Module,
        spare: Spare,
    },
    Fast(wasmi::Module),
}

/// #2662: a program compiled once. Each `runner` is a fresh instance of it in a store of its own,
/// so every runner keeps its own memory, globals, fuel and trap.
#[cfg(not(target_arch = "wasm32"))]
#[derive(Clone)]
pub struct Program {
    code: Code,
    source: Arc<[u8]>,
    sized: Arc<[u8]>,
    pages: Option<u64>,
    map: Arc<[Entry]>,
    shift: i64,
    written: bool,
    faults: Faults,
}

#[cfg(not(target_arch = "wasm32"))]
impl std::fmt::Debug for Program {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Program")
    }
}

#[cfg(not(target_arch = "wasm32"))]
impl Program {
    /// `bytes` compiled, as `Runner::sized` takes them.
    pub fn new(
        bytes: &[u8],
        pages: Option<u64>,
        faults: Faults,
        written: bool,
    ) -> Result<Program, String> {
        COMPILES.fetch_add(1, Ordering::Relaxed);
        Program::compiled(bytes, pages, faults, written, Tier::Optimized)
    }

    fn compiled(
        bytes: &[u8],
        pages: Option<u64>,
        faults: Faults,
        written: bool,
        tier: Tier,
    ) -> Result<Program, String> {
        let source: Arc<[u8]> = bytes.into();
        let (sized, shift) = match pages {
            Some(p) => {
                let (sized, shift) = deep_canvas_sandbox::rewrite::sized(bytes, p)?;
                (sized.into(), shift)
            }
            None => (source.clone(), 0),
        };
        let code = match tier {
            Tier::Fast => Code::Fast(fast::compile(&sized, faults)?),
            Tier::Optimized => {
                let (engine, module) = optimized(&sized, faults, true)
                    .or_else(|_| optimized(&sized, faults, false))?;
                Code::Optimized {
                    engine,
                    module,
                    spare: Spare::default(),
                }
            }
        };
        let map = match code {
            Code::Fast(_) => Arc::default(),
            Code::Optimized { .. } => offsets(bytes).into(),
        };
        Ok(Program {
            code,
            map,
            source,
            sized,
            pages,
            shift,
            written,
            faults,
        })
    }

    /// #1172: a pack's check makes runners of one program many times, and a fresh canvas core's
    /// first reply paid for compiling it each time; this thread's earlier compile of the same
    /// program is reused, for a logic item's program too (#3529).
    pub fn kept(
        bytes: &[u8],
        pages: Option<u64>,
        faults: Faults,
        written: bool,
    ) -> Result<Program, String> {
        Program::kept_on(bytes, pages, faults, written, Tier::Optimized)
    }

    pub(crate) fn kept_on(
        bytes: &[u8],
        pages: Option<u64>,
        faults: Faults,
        written: bool,
        tier: Tier,
    ) -> Result<Program, String> {
        let key = cache::Key {
            bytes,
            pages,
            faults,
            written,
            tier,
        };
        cache::kept(key, || {
            Program::compiled(bytes, pages, faults, written, tier)
        })
    }

    pub(crate) fn source(&self) -> Arc<[u8]> {
        self.source.clone()
    }

    pub(crate) fn size(&self) -> usize {
        let code = match &self.code {
            Code::Optimized { module, .. } => {
                let image = module.image_range();
                image.end as usize - image.start as usize
            }
            Code::Fast(_) => 4 * self.sized.len(),
        };
        let sized = match Arc::ptr_eq(&self.source, &self.sized) {
            true => 0,
            false => self.sized.len(),
        };
        code + sized + self.source.len() + self.map.len() * std::mem::size_of::<Entry>()
    }

    pub fn lent(&self) -> Result<Lent, String> {
        self.runner().map(Lent)
    }

    /// A fresh instance, in the state the module starts in.
    pub fn runner(&self) -> Result<Runner, String> {
        self.runner_importing(&[])
    }

    pub fn runner_importing(&self, imports: &[Import]) -> Result<Runner, String> {
        let (engine, module, spare) = match &self.code {
            Code::Fast(_) if !imports.is_empty() => {
                return Err("the fast tier binds no in-step service".into())
            }
            Code::Fast(module) => {
                return Ok(Runner {
                    backend: Backend::Fast(fast::Fast::new(self, module)?),
                })
            }
            Code::Optimized {
                engine,
                module,
                spare,
            } => (engine, module, spare),
        };
        if self.faults.engine_per_call {
            let engine = Engine::new(&config(self.faults, false)).map_err(|e| e.to_string())?;
            let module = cache::module(&engine, &self.sized, self.faults.aot_cache_skips_digest)?;
            return self.instantiate(&engine, &module, imports);
        }
        match self.instantiate(engine, module, imports) {
            Err(e) if e.contains("concurrent") || e.contains("pool") => {
                let (engine, module) = spare
                    .get_or_init(|| optimized(&self.sized, self.faults, false))
                    .as_ref()
                    .map_err(Clone::clone)?;
                self.instantiate(engine, module, imports)
            }
            made => made,
        }
    }

    fn instantiate(
        &self,
        engine: &Engine,
        module: &Module,
        imports: &[Import],
    ) -> Result<Runner, String> {
        let mut store = Store::new(engine, ());
        let expired = Arc::new(AtomicBool::new(false));
        let flag = expired.clone();
        store.epoch_deadline_callback(move |_| {
            Ok(match flag.load(Ordering::Acquire) {
                true => UpdateDeadline::Interrupt,
                false => UpdateDeadline::Continue(1),
            })
        });
        store.set_epoch_deadline(1);
        if self.faults.wasmtime_fuel {
            store.set_fuel(u64::MAX).map_err(|e| e.to_string())?;
        }
        let mut externs = Vec::new();
        for i in module.imports() {
            let import = imports
                .iter()
                .find(|b| b.module == i.module() && i.name() == "query")
                .ok_or_else(|| format!("nothing answers the import {}.{}", i.module(), i.name()))?;
            externs.push(Extern::Func(hosted(&mut store, import)));
        }
        let instance =
            Instance::new(&mut store, module, &externs).map_err(|e| format!("{e:#}"))?;
        Ok(Runner {
            backend: Backend::Optimized(Optimized {
                engine: engine.clone(),
                store: Rc::new(UnsafeCell::new(store)),
                expired,
                instance,
                map: self.map.clone(),
                shift: self.shift,
                written: self.written,
                faults: self.faults,
            }),
        })
    }
}

#[cfg(not(target_arch = "wasm32"))]
const PAGE: u64 = 65_536;

#[cfg(not(target_arch = "wasm32"))]
fn hosted(store: &mut Store<()>, import: &Import) -> Func {
    let ty = FuncType::new(store.engine(), [ValType::I32, ValType::I32], []);
    let import = import.clone();
    let fuel = import.fuel;
    Func::new(store, ty, move |mut caller: Caller<'_, ()>, args, _| {
        let global = |caller: &mut Caller<'_, ()>, name: &str| {
            caller
                .get_export(name)
                .and_then(Extern::into_global)
                .ok_or_else(|| wasmtime::Error::msg(format!("the program lacks {name}")))
        };
        let raise = |caller: &mut Caller<'_, ()>, code: i32| -> wasmtime::Result<()> {
            global(caller, TRAP)?.set(&mut *caller, Val::I32(code))?;
            Err(wasmtime::Error::msg("an in-step service stopped the call"))
        };
        let left = global(&mut caller, FUEL)?;
        let Val::I64(have) = left.get(&mut caller) else {
            return raise(&mut caller, TRAP_FUEL);
        };
        if have < fuel {
            return raise(&mut caller, TRAP_FUEL);
        }
        left.set(&mut caller, Val::I64(have - fuel))?;
        let memory = caller
            .get_export("memory")
            .and_then(Extern::into_memory)
            .ok_or_else(|| wasmtime::Error::msg("the program exports no memory"))?;
        let (Some(from), Some(to)) = (args[0].i32(), args[1].i32()) else {
            return Err(wasmtime::Trap::BadSignature.into());
        };
        let (from, to) = (from as u32 as usize, to as u32 as usize);
        let (request, result) = (import.request as usize, import.result as usize);
        let size = memory.data_size(&caller);
        if from + request > size || to + result > size {
            return Err(wasmtime::Trap::MemoryOutOfBounds.into());
        }
        let asked = memory.data(&caller)[from..from + request].to_vec();
        match (import.answer)(&asked) {
            Some(mut out) => {
                out.resize(result, 0);
                memory.data_mut(&mut caller)[to..to + result].copy_from_slice(&out);
                for page in (to as u64 / PAGE)..=((to + result.max(1) - 1) as u64 / PAGE) {
                    let word = format!("{PAGES}{}", page / 64);
                    if let Some(g) = caller.get_export(&word).and_then(Extern::into_global) {
                        if let Val::I64(w) = g.get(&mut caller) {
                            g.set(&mut caller, Val::I64(w | 1 << (page % 64)))?;
                        }
                    }
                }
                Ok(())
            }
            None => raise(&mut caller, TRAP_SERVICES),
        }
    })
}

#[cfg(not(target_arch = "wasm32"))]
pub struct Lent(Runner);

#[cfg(not(target_arch = "wasm32"))]
unsafe impl Send for Lent {}

#[cfg(not(target_arch = "wasm32"))]
impl Lent {
    pub fn runner(&mut self) -> &mut Runner {
        &mut self.0
    }
}

#[cfg(not(target_arch = "wasm32"))]
struct Borrowed<'a>(&'a mut Runner);

#[cfg(not(target_arch = "wasm32"))]
unsafe impl Send for Borrowed<'_> {}

#[cfg(not(target_arch = "wasm32"))]
pub type Job<'a, T> = Box<dyn FnOnce(&mut Runner) -> T + Send + 'a>;

#[cfg(not(target_arch = "wasm32"))]
impl Borrowed<'_> {
    fn run<T>(self, job: Job<'_, T>) -> T {
        job(self.0)
    }
}

/// A program instantiated once; calls run in turn on its memory and globals.
#[cfg(not(target_arch = "wasm32"))]
pub struct Runner {
    backend: Backend,
}

#[cfg(not(target_arch = "wasm32"))]
enum Backend {
    Optimized(Optimized),
    Fast(fast::Fast),
}

#[cfg(not(target_arch = "wasm32"))]
struct Optimized {
    engine: Engine,
    /// Its own store, but for the planted `shared` runner's.
    store: Rc<UnsafeCell<Store<()>>>,
    expired: Arc<AtomicBool>,
    instance: Instance,
    /// The rewrite's offset map, and whether a trap names the offset in the program as written.
    map: Arc<[Entry]>,
    /// How far a memory sized for the run moved the code (rewrite::sized), taken off an offset.
    shift: i64,
    written: bool,
    faults: Faults,
}

#[cfg(not(target_arch = "wasm32"))]
impl Runner {
    /// `written`: a trap names the offset in the program as written; else in the rewritten one.
    pub fn new(bytes: &[u8], faults: Faults, written: bool) -> Result<Runner, String> {
        Runner::sized(bytes, None, faults, written)
    }

    /// As `new`, with the program's one memory holding `pages` pages when given: the memory the
    /// role's budget gives, such as a validator's asset plus 4 MiB (#415).
    pub fn sized(
        bytes: &[u8],
        pages: Option<u64>,
        faults: Faults,
        written: bool,
    ) -> Result<Runner, String> {
        Runner::tiered(bytes, pages, faults, written, Tier::Optimized)
    }

    pub fn tiered(
        bytes: &[u8],
        pages: Option<u64>,
        faults: Faults,
        written: bool,
        tier: Tier,
    ) -> Result<Runner, String> {
        Program::kept_on(bytes, pages, faults, written, tier)?.runner()
    }

    /// #2662's planted wrong engine: a second runner on this one's store and instance, so a call
    /// on either writes the other's memory, globals and fuel.
    ///
    /// # Safety
    /// No slice `memory` or `memory_mut` gave from one of the two is held across a call on the other.
    #[doc(hidden)]
    pub unsafe fn shared(&self) -> Runner {
        let backend = match &self.backend {
            Backend::Fast(f) => Backend::Fast(f.shared()),
            Backend::Optimized(o) => Backend::Optimized(Optimized {
                engine: o.engine.clone(),
                store: o.store.clone(),
                expired: o.expired.clone(),
                instance: o.instance,
                map: o.map.clone(),
                shift: o.shift,
                written: o.written,
                faults: o.faults,
            }),
        };
        Runner { backend }
    }

    fn alone(&self) -> bool {
        match &self.backend {
            Backend::Fast(f) => f.alone(),
            Backend::Optimized(o) => Rc::strong_count(&o.store) == 1,
        }
    }

    pub fn each<'a, T: Send>(jobs: Vec<(&'a mut Runner, Job<'a, T>)>) -> Vec<T> {
        if jobs.len() < 2 || jobs.iter().any(|(r, _)| !r.alone()) {
            return jobs.into_iter().map(|(r, job)| job(r)).collect();
        }
        std::thread::scope(|scope| {
            let running: Vec<_> = jobs
                .into_iter()
                .map(|(r, job)| {
                    let lent = Borrowed(r);
                    scope.spawn(move || lent.run(job))
                })
                .collect();
            running
                .into_iter()
                .map(|thread| match thread.join() {
                    Ok(done) => done,
                    Err(panic) => std::panic::resume_unwind(panic),
                })
                .collect()
        })
    }

    /// Sets an exported mutable global.
    pub fn set(&mut self, name: &str, v: Val) -> Result<(), String> {
        match &mut self.backend {
            Backend::Fast(f) => f.set(name, v),
            Backend::Optimized(o) => o.set(name, v),
        }
    }

    /// A global's value, by its export name.
    pub fn global(&mut self, name: &str) -> Option<Val> {
        match &mut self.backend {
            Backend::Fast(f) => f.global(name),
            Backend::Optimized(o) => o.global(name),
        }
    }

    /// Whether the program exports a function of this name.
    pub fn exports(&mut self, name: &str) -> bool {
        match &mut self.backend {
            Backend::Fast(f) => f.exports(name),
            Backend::Optimized(o) => o.instance.get_func(st(&mut o.store), name).is_some(),
        }
    }

    /// The exported memory's bytes.
    pub fn memory(&mut self, name: &str) -> Option<&[u8]> {
        match &mut self.backend {
            Backend::Fast(f) => f.memory(name),
            Backend::Optimized(o) => {
                let m = o.instance.get_memory(st(&mut o.store), name)?;
                Some(m.data(&*st(&mut o.store)))
            }
        }
    }

    /// The exported memory's bytes, to write in place.
    pub fn memory_mut(&mut self, name: &str) -> Option<&mut [u8]> {
        match &mut self.backend {
            Backend::Fast(f) => f.memory_mut(name),
            Backend::Optimized(o) => {
                let m = o.instance.get_memory(st(&mut o.store), name)?;
                Some(m.data_mut(st(&mut o.store)))
            }
        }
    }

    /// Writes bytes into the exported memory at `at`.
    pub fn write(&mut self, name: &str, at: usize, bytes: &[u8]) -> Result<(), String> {
        match &mut self.backend {
            Backend::Fast(f) => f.write(name, at, bytes),
            Backend::Optimized(o) => {
                let m = o
                    .instance
                    .get_memory(st(&mut o.store), name)
                    .ok_or_else(|| format!("the program exports no memory {name}"))?;
                m.write(st(&mut o.store), at, bytes)
                    .map_err(|e| e.to_string())
            }
        }
    }

    pub fn call(&mut self, call: &Call) -> Result<Outcome, String> {
        RUNS.fetch_add(1, Ordering::Relaxed);
        match &mut self.backend {
            Backend::Fast(f) => f.call(call),
            Backend::Optimized(o) => o.call(call),
        }
    }
}

#[cfg(not(target_arch = "wasm32"))]
impl Optimized {
    fn set(&mut self, name: &str, v: Val) -> Result<(), String> {
        let g = self
            .instance
            .get_global(st(&mut self.store), name)
            .ok_or_else(|| format!("the rewritten program lacks {name}"))?;
        g.set(st(&mut self.store), v).map_err(|e| e.to_string())
    }

    fn global(&mut self, name: &str) -> Option<Val> {
        let g = self.instance.get_global(st(&mut self.store), name)?;
        Some(g.get(st(&mut self.store)))
    }

    fn call(&mut self, call: &Call) -> Result<Outcome, String> {
        if self.faults.wasmtime_fuel {
            // wasmtime's own fuel in place of the rewrite's, which is set past any budget.
            st(&mut self.store)
                .set_fuel(call.fuel.max(0) as u64)
                .map_err(|e| e.to_string())?;
            self.set(FUEL, Val::I64(i64::MAX))?;
        } else {
            self.set(FUEL, Val::I64(call.fuel))?;
        }
        self.set(STACK, Val::I32(0))?;
        self.set(STACK_CAP, Val::I32(call.stack))?;
        self.set(TRAP, Val::I32(0))?;
        let f = self
            .instance
            .get_func(st(&mut self.store), &call.export)
            .ok_or_else(|| format!("the program exports no function {}", call.export))?;
        let n = f.ty(&*st(&mut self.store)).results().len();
        let mut results = vec![Val::I32(0); n];
        self.expired.store(false, Ordering::Release);
        st(&mut self.store).set_epoch_deadline(1);
        // The watchdog and its channel, only for a call with a deadline (#2662).
        let watchdog = call.deadline.map(|limit| {
            let (done, wait) = mpsc::channel::<()>();
            let engine = self.engine.clone();
            let expired = self.expired.clone();
            let thread = std::thread::spawn(move || {
                if wait.recv_timeout(limit).is_err() {
                    expired.store(true, Ordering::Release);
                    engine.increment_epoch();
                }
            });
            (done, thread)
        });
        let ran = f.call(st(&mut self.store), &call.args, &mut results);
        if let Some((done, thread)) = watchdog {
            let _ = done.send(());
            drop(thread.join());
        }
        let e = match ran {
            Ok(()) => {
                return Ok(Outcome {
                    results,
                    trap: None,
                })
            }
            Err(e) => e,
        };
        let code = match self.global(TRAP) {
            Some(Val::I32(c)) => c,
            _ => 0,
        };
        let engine = e.downcast_ref::<wasmtime::Trap>().copied();
        if engine == Some(wasmtime::Trap::Interrupt) {
            return Err(format!(
                "the call ran past its {} s limit without ending",
                call.deadline.unwrap_or_default().as_secs()
            ));
        }
        let by_rewrite = raised(code).is_some();
        let kind = match (raised(code), engine) {
            (Some(k), _) => k,
            (None, None) => return Err(format!("the call failed without a trap: {e}")),
            (None, Some(_)) if self.faults.every_trap_unreachable => "unreachable",
            (None, Some(t)) => kind(t),
        };
        let frame = e.downcast_ref::<WasmBacktrace>().and_then(|b| {
            b.frames()
                .first()
                .map(|f| (f.func_index(), f.module_offset()))
        });
        let (function, offset) = match frame {
            Some((f, Some(o))) => (
                f,
                locate(
                    &self.map,
                    (o as i64 - self.shift) as u32,
                    self.written,
                    by_rewrite,
                ),
            ),
            _ => return Err(format!("the trap {kind} has no frame: {e}")),
        };
        Ok(Outcome {
            results: Vec::new(),
            trap: Some(Trap {
                kind: kind.into(),
                function,
                offset,
            }),
        })
    }
}

/// A runner's store. Each runner's is its own, so its `&mut` is the only way in; the planted
/// `shared` runner's safety rule covers the one case with two.
#[cfg(not(target_arch = "wasm32"))]
fn st(store: &mut Rc<UnsafeCell<Store<()>>>) -> &mut Store<()> {
    // SAFETY: the `&mut` to the one handle a runner has, and `Runner::shared`'s rule for two.
    unsafe { &mut *store.get() }
}

/// The kind of an engine's own trap.
#[cfg(not(target_arch = "wasm32"))]
fn kind(t: wasmtime::Trap) -> &'static str {
    use wasmtime::Trap::*;
    match t {
        IntegerDivisionByZero => "divide",
        IntegerOverflow => "overflow",
        BadConversionToInteger => "conversion",
        MemoryOutOfBounds | HeapMisaligned => "bounds",
        BadSignature | IndirectCallToNull | TableOutOfBounds => "call",
        StackOverflow => "stack",
        OutOfFuel => "fuel",
        _ => "unreachable",
    }
}
