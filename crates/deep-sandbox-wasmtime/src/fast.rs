use std::cell::UnsafeCell;
use std::rc::Rc;
use std::sync::OnceLock;
use std::time::Instant;

use deep_canvas_sandbox::rewrite::{FUEL, STACK, STACK_CAP, TRAP};
use deep_canvas_sandbox::trap::{raised, Trap};
use wasmi::{CompilationMode, Config, Engine, Instance, Module, ResumableCall, Store, TrapCode};

use crate::{Call, Faults, Outcome, Program, Tier, Val};

const SLICE: u64 = 1 << 22;
const BLOCK: usize = 4096;

pub(crate) fn engine() -> &'static Engine {
    static ENGINE: OnceLock<Engine> = OnceLock::new();
    ENGINE.get_or_init(|| {
        let mut config = Config::default();
        config
            .compilation_mode(CompilationMode::Lazy)
            .consume_fuel(true)
            .set_max_recursion_depth(1 << 16)
            .set_max_stack_height(1 << 24)
            .wasm_simd(true)
            .wasm_relaxed_simd(false)
            .wasm_tail_call(false)
            .wasm_extended_const(false)
            .wasm_multi_memory(false)
            .wasm_memory64(false)
            .wasm_custom_page_sizes(false)
            .wasm_wide_arithmetic(false);
        Engine::new(&config)
    })
}

pub(crate) fn compile(sized: &[u8], faults: Faults) -> Result<Module, String> {
    match faults.fast_tier_drops_nan_canonicalization {
        true => Module::new(engine(), uncanonicalized(sized)),
        false => Module::new(engine(), sized),
    }
    .map_err(|e| e.to_string())
}

fn leb(bytes: &[u8], at: usize) -> Option<usize> {
    let end = bytes[at..].iter().take(5).position(|b| b & 0x80 == 0)?;
    Some(at + end + 1)
}

fn uncanonicalized(bytes: &[u8]) -> Vec<u8> {
    const F32: (&[u8], u8) = (&[0x43, 0x00, 0x00, 0xc0, 0x7f], 0x5b);
    const F64: (&[u8], u8) = (&[0x44, 0, 0, 0, 0, 0, 0, 0xf8, 0x7f], 0x61);
    let mut out = bytes.to_vec();
    let mut at = 0;
    while at < out.len() {
        let found = (out[at] == 0x22)
            .then(|| leb(&out, at + 1))
            .flatten()
            .and_then(|local_end| {
                let local = &out[at + 1..local_end];
                [F32, F64].into_iter().find_map(|(constant, eq)| {
                    let mut tail = constant.to_vec();
                    for _ in 0..2 {
                        tail.push(0x20);
                        tail.extend_from_slice(local);
                    }
                    tail.extend_from_slice(&[eq, 0x1b]);
                    out[local_end..]
                        .starts_with(&tail)
                        .then_some((local_end, tail.len()))
                })
            });
        match found {
            Some((from, len)) => {
                out[from..from + len].fill(0x01);
                at = from + len;
            }
            None => at += 1,
        }
    }
    out
}

enum Done {
    Set(String, Val),
    Write(usize, Vec<u8>),
    Memory(Vec<u8>),
    Call(Call),
}

pub(crate) struct State {
    store: Store<()>,
    history: Vec<Done>,
    handed: Option<Vec<u8>>,
}

pub(crate) struct Fast {
    state: Rc<UnsafeCell<State>>,
    instance: Instance,
    program: Program,
}

fn to_wasmi(v: &Val) -> Result<wasmi::Val, String> {
    Ok(match v {
        Val::I32(x) => wasmi::Val::I32(*x),
        Val::I64(x) => wasmi::Val::I64(*x),
        Val::F32(x) => wasmi::Val::F32(wasmi::F32::from_bits(*x)),
        Val::F64(x) => wasmi::Val::F64(wasmi::F64::from_bits(*x)),
        _ => return Err("the fast tier takes numbers only".into()),
    })
}

fn of_wasmi(v: wasmi::Val) -> Option<Val> {
    Some(match v {
        wasmi::Val::I32(x) => Val::I32(x),
        wasmi::Val::I64(x) => Val::I64(x),
        wasmi::Val::F32(x) => Val::F32(x.to_bits()),
        wasmi::Val::F64(x) => Val::F64(x.to_bits()),
        _ => return None,
    })
}

fn changed(before: &[u8], now: &[u8]) -> Vec<Done> {
    if before.len() != now.len() {
        return vec![Done::Memory(now.to_vec())];
    }
    let mut out = Vec::new();
    let mut run = None;
    for at in (0..now.len()).step_by(BLOCK).chain([now.len()]) {
        let end = (at + BLOCK).min(now.len());
        let differs = at < now.len() && before[at..end] != now[at..end];
        match (differs, run) {
            (true, None) => run = Some(at),
            (false, Some(from)) => {
                out.push(Done::Write(from, now[from..at].to_vec()));
                run = None;
            }
            _ => {}
        }
    }
    out
}

fn kind(t: TrapCode) -> &'static str {
    match t {
        TrapCode::IntegerDivisionByZero => "divide",
        TrapCode::IntegerOverflow => "overflow",
        TrapCode::BadConversionToInteger => "conversion",
        TrapCode::MemoryOutOfBounds => "bounds",
        TrapCode::BadSignature | TrapCode::IndirectCallToNull | TrapCode::TableOutOfBounds => {
            "call"
        }
        TrapCode::StackOverflow => "stack",
        TrapCode::OutOfFuel => "fuel",
        _ => "unreachable",
    }
}

impl Fast {
    pub(crate) fn new(program: &Program, module: &Module) -> Result<Fast, String> {
        let mut store = Store::new(engine(), ());
        store.set_fuel(SLICE).map_err(|e| e.to_string())?;
        let instance = Instance::new(&mut store, module, &[]).map_err(|e| e.to_string())?;
        Ok(Fast {
            state: Rc::new(UnsafeCell::new(State {
                store,
                history: Vec::new(),
                handed: None,
            })),
            instance,
            program: program.clone(),
        })
    }

    fn st(&mut self) -> &mut State {
        unsafe { &mut *self.state.get() }
    }

    pub(crate) fn shared(&self) -> Fast {
        Fast {
            state: self.state.clone(),
            instance: self.instance,
            program: self.program.clone(),
        }
    }

    pub(crate) fn alone(&self) -> bool {
        Rc::strong_count(&self.state) == 1
    }

    fn put(&mut self, name: &str, v: &Val) -> Result<(), String> {
        let v = to_wasmi(v)?;
        let instance = self.instance;
        let st = self.st();
        let g = instance
            .get_global(&st.store, name)
            .ok_or_else(|| format!("the rewritten program lacks {name}"))?;
        g.set(&mut st.store, v).map_err(|e| e.to_string())
    }

    pub(crate) fn set(&mut self, name: &str, v: Val) -> Result<(), String> {
        self.put(name, &v)?;
        self.st().history.push(Done::Set(name.into(), v));
        Ok(())
    }

    pub(crate) fn global(&mut self, name: &str) -> Option<Val> {
        let instance = self.instance;
        let st = self.st();
        of_wasmi(instance.get_global(&st.store, name)?.get(&st.store))
    }

    pub(crate) fn exports(&mut self, name: &str) -> bool {
        let instance = self.instance;
        instance.get_func(&self.st().store, name).is_some()
    }

    pub(crate) fn memory(&mut self, name: &str) -> Option<&[u8]> {
        let instance = self.instance;
        let st = self.st();
        let m = instance.get_memory(&st.store, name)?;
        Some(m.data(&st.store))
    }

    pub(crate) fn memory_mut(&mut self, name: &str) -> Option<&mut [u8]> {
        if self.st().handed.is_none() {
            let before = self
                .memory("memory")
                .map(<[u8]>::to_vec)
                .unwrap_or_default();
            self.st().handed = Some(before);
        }
        let instance = self.instance;
        let st = self.st();
        let m = instance.get_memory(&st.store, name)?;
        Some(m.data_mut(&mut st.store))
    }

    pub(crate) fn write(&mut self, name: &str, at: usize, bytes: &[u8]) -> Result<(), String> {
        let instance = self.instance;
        let st = self.st();
        let m = instance
            .get_memory(&st.store, name)
            .ok_or_else(|| format!("the program exports no memory {name}"))?;
        m.write(&mut st.store, at, bytes)
            .map_err(|e| e.to_string())?;
        st.history.push(Done::Write(at, bytes.to_vec()));
        Ok(())
    }

    pub(crate) fn call(&mut self, call: &Call) -> Result<Outcome, String> {
        if let Some(before) = self.st().handed.take() {
            let changes = self
                .memory("memory")
                .map(|now| changed(&before, now))
                .unwrap_or_default();
            self.st().history.extend(changes);
        }
        self.st().history.push(Done::Call(call.clone()));
        let fuel = match self.program.faults.fast_tier_drops_fuel {
            true => i64::MAX,
            false => call.fuel,
        };
        self.put(FUEL, &Val::I64(fuel))?;
        self.put(STACK, &Val::I32(0))?;
        self.put(STACK_CAP, &Val::I32(call.stack))?;
        self.put(TRAP, &Val::I32(0))?;
        let args = call
            .args
            .iter()
            .map(to_wasmi)
            .collect::<Result<Vec<_>, _>>()?;
        let instance = self.instance;
        let started = Instant::now();
        let st = self.st();
        let f = instance
            .get_func(&st.store, &call.export)
            .ok_or_else(|| format!("the program exports no function {}", call.export))?;
        let n = f.ty(&st.store).results().len();
        let mut results = vec![wasmi::Val::I32(0); n];
        st.store.set_fuel(SLICE).map_err(|e| e.to_string())?;
        let mut ran = f.call_resumable(&mut st.store, &args, &mut results);
        let failed = loop {
            match ran {
                Ok(ResumableCall::Finished) => break None,
                Ok(ResumableCall::OutOfFuel(more)) => {
                    if call.deadline.is_some_and(|d| started.elapsed() > d) {
                        return Err(format!(
                            "the call ran past its {} s limit without ending",
                            call.deadline.unwrap_or_default().as_secs()
                        ));
                    }
                    st.store
                        .set_fuel(more.required_fuel().max(SLICE))
                        .map_err(|e| e.to_string())?;
                    ran = more.resume(&mut st.store, &mut results);
                }
                Ok(ResumableCall::HostTrap(_)) => {
                    return Err("the call failed without a trap: a host trap".into())
                }
                Err(e) => break Some(e),
            }
        };
        let Some(e) = failed else {
            return Ok(Outcome {
                results: results.into_iter().filter_map(of_wasmi).collect(),
                trap: None,
            });
        };
        let code = match self.global(TRAP) {
            Some(Val::I32(c)) => c,
            _ => 0,
        };
        let kind = match (raised(code), e.as_trap_code()) {
            (Some(k), _) => k,
            (None, None) => return Err(format!("the call failed without a trap: {e}")),
            (None, Some(_)) if self.program.faults.every_trap_unreachable => "unreachable",
            (None, Some(t)) => kind(t),
        };
        let (function, offset) = self.located()?;
        Ok(Outcome {
            results: Vec::new(),
            trap: Some(Trap {
                kind: kind.into(),
                function,
                offset,
            }),
        })
    }

    fn located(&mut self) -> Result<(u32, u32), String> {
        let faults = Faults {
            fast_tier_drops_fuel: false,
            fast_tier_drops_nan_canonicalization: false,
            ..self.program.faults
        };
        let mut again = Program::kept_on(
            &self.program.source,
            self.program.pages,
            faults,
            self.program.written,
            Tier::Optimized,
        )?
        .runner()?;
        let history = std::mem::take(&mut self.st().history);
        let mut trap = None;
        for done in &history {
            trap = None;
            match done {
                Done::Set(name, v) => again.set(name, *v)?,
                Done::Write(at, bytes) => again.write("memory", *at, bytes)?,
                Done::Memory(whole) => again.write("memory", 0, whole)?,
                Done::Call(call) => trap = again.call(call)?.trap,
            }
        }
        self.st().history = history;
        trap.map(|t| (t.function, t.offset)).ok_or_else(|| {
            "the trap has no frame: the optimized tier ran the call without it".into()
        })
    }
}

#[cfg(test)]
mod tests {
    use super::compile;
    use crate::{Call, Faults, Runner, Tier};

    const TRAPS_ON_TWO_WRITES: &str = r#"(module (memory (export "memory") 1 1)
      (global $calls (mut i32) (i32.const 0))
      (func (export "step")
        (global.set $calls (i32.add (global.get $calls) (i32.const 1)))
        (if (i32.and (i32.eq (i32.load (i32.const 0)) (i32.const 7))
              (i32.and (i32.eq (i32.load (i32.const 8192)) (i32.const 9))
                       (i32.eq (global.get $calls) (i32.const 3))))
          (then unreachable))))"#;

    fn trap_after_two_handed_writes(tier: Tier) -> (u32, u32) {
        let wasm = wat::parse_str(TRAPS_ON_TWO_WRITES).unwrap();
        let rewritten = deep_canvas_sandbox::rewrite::rewrite(&wasm, Default::default()).unwrap();
        let mut runner =
            Runner::tiered(&rewritten.bytes, None, Faults::default(), true, tier).unwrap();
        let step = Call {
            export: "step".into(),
            args: Vec::new(),
            fuel: 1_000_000,
            stack: 1 << 16,
            deadline: None,
        };
        runner.memory_mut("memory").unwrap()[0..4].copy_from_slice(&7i32.to_le_bytes());
        assert!(runner.call(&step).unwrap().trap.is_none());
        runner.memory_mut("memory").unwrap()[8192..8196].copy_from_slice(&9i32.to_le_bytes());
        assert!(runner.call(&step).unwrap().trap.is_none());
        let trap = runner
            .call(&step)
            .unwrap()
            .trap
            .expect("the third call traps");
        (trap.function, trap.offset)
    }

    #[test]
    fn the_fast_tier_locates_a_trap_that_needs_every_write_into_handed_memory() {
        assert_eq!(
            trap_after_two_handed_writes(Tier::Fast),
            trap_after_two_handed_writes(Tier::Optimized)
        );
    }

    const EXACT_FUNCTION_IMPORT: &[u8] = &[
        0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x04, 0x01, 0x60, 0x00, 0x00, 0x02,
        0x07, 0x01, 0x01, b'm', 0x01, b'f', 0x20, 0x00,
    ];

    #[test]
    fn the_fast_tier_refuses_an_exact_function_import_with_an_error() {
        let refused = compile(EXACT_FUNCTION_IMPORT, Faults::default())
            .expect_err("an exact function import is outside the subset wasmi runs");
        assert!(refused.contains("custom-descriptors"), "{refused}");
    }
}
