#![allow(dead_code)]

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use deep_sandbox_wasmtime::service::Sandbox;
use deep_sandbox_wasmtime::{compiles, rewrites_and_runs};
use serde_json::{json, Value};
use wasm_encoder::{
    CodeSection, ConstExpr, ExportKind, ExportSection, Function, FunctionSection, GlobalSection, GlobalType,
    Instruction as I, MemorySection, MemoryType, Module, TypeSection, ValType,
};
use wasmparser::{Operator, Parser, Payload};

pub const BROWSER_MOST_TARGETS: u64 = 65_520;
pub const BRANCH_TABLE_FUNCTION: u32 = 2;

pub struct Fixture {
    pub bytes: Vec<u8>,
    pub branch_table_offset: u64,
}

pub fn logic_program_with_one_branch_table(targets: u32) -> Fixture {
    let mut module = Module::new();
    let mut types = TypeSection::new();
    types.ty().function([ValType::I64], []);
    module.section(&types);
    let mut functions = FunctionSection::new();
    functions.function(0).function(0).function(0);
    module.section(&functions);
    let mut memories = MemorySection::new();
    memories.memory(MemoryType { minimum: 1, maximum: Some(1), memory64: false, shared: false, page_size_log2: None });
    module.section(&memories);
    let mut globals = GlobalSection::new();
    let constant = GlobalType { val_type: ValType::I32, mutable: false, shared: false };
    globals.global(constant, &ConstExpr::i32_const(0)).global(constant, &ConstExpr::i32_const(4096));
    module.section(&globals);
    let mut exports = ExportSection::new();
    exports
        .export("memory", ExportKind::Memory, 0)
        .export("init", ExportKind::Func, 0)
        .export("step", ExportKind::Func, BRANCH_TABLE_FUNCTION)
        .export("reads_at", ExportKind::Global, 0)
        .export("writes_at", ExportKind::Global, 1);
    module.section(&exports);
    let mut code = CodeSection::new();
    let mut init = Function::new([]);
    init.instruction(&I::End);
    code.function(&init);
    let mut idle = Function::new([]);
    idle.instruction(&I::I32Const(4096))
        .instruction(&I::I32Const(1))
        .instruction(&I::I32Store(wasm_encoder::MemArg { offset: 0, align: 2, memory_index: 0 }))
        .instruction(&I::End);
    code.function(&idle);
    let mut step = Function::new([]);
    step.instruction(&I::Block(wasm_encoder::BlockType::Empty))
        .instruction(&I::LocalGet(0))
        .instruction(&I::I32WrapI64)
        .instruction(&I::BrTable(vec![0u32; targets as usize].into(), 0))
        .instruction(&I::End)
        .instruction(&I::End);
    code.function(&step);
    module.section(&code);
    let bytes = module.finish();
    let branch_table_offset = branch_table_offset_in(&bytes, BRANCH_TABLE_FUNCTION);
    Fixture { bytes, branch_table_offset }
}

fn branch_table_offset_in(bytes: &[u8], function: u32) -> u64 {
    let mut index = 0u32;
    for payload in Parser::new(0).parse_all(bytes) {
        if let Payload::CodeSectionEntry(body) = payload.expect("the fixture parses") {
            if index == function {
                let mut ops = body.get_operators_reader().expect("the body's operators read");
                while !ops.eof() {
                    let (op, offset) = ops.read_with_offset().expect("an operator reads");
                    if matches!(op, Operator::BrTable { .. }) {
                        return offset;
                    }
                }
            }
            index += 1;
        }
    }
    panic!("function {function} holds no br_table");
}

pub fn the_branch_table_refusal(fixture: &Fixture, actual: u64) -> Value {
    json!({
        "rule": "limit",
        "function": BRANCH_TABLE_FUNCTION,
        "offset": fixture.branch_table_offset,
        "max": BROWSER_MOST_TARGETS,
        "actual": actual,
    })
}

pub fn named_fields(refusal: &Value) -> Value {
    json!({
        "rule": refusal.get("rule").cloned().unwrap_or(Value::Null),
        "function": refusal.get("function").cloned().unwrap_or(Value::Null),
        "offset": refusal.get("offset").cloned().unwrap_or(Value::Null),
        "max": refusal.pointer("/limit/max").cloned().unwrap_or(Value::Null),
        "actual": refusal.pointer("/limit/actual").cloned().unwrap_or(Value::Null),
    })
}

pub fn run_through_the_service(bytes: &[u8]) -> Value {
    Sandbox::default().handle(&json!({"call": "run", "role": "logic", "program": B64.encode(bytes)}))
}

pub struct Served {
    pub reply: Value,
    pub compiles: u64,
    pub rewrites: u64,
}

pub fn serve_counting(service: impl FnOnce(&[u8]) -> Value, bytes: &[u8]) -> Served {
    let compiled = compiles();
    let (rewritten, _) = rewrites_and_runs();
    let reply = service(bytes);
    Served { reply, compiles: compiles() - compiled, rewrites: rewrites_and_runs().0 - rewritten }
}

pub fn refused_at_check_before_rewrite_or_compile(served: &Served, fixture: &Fixture, actual: u64) -> Result<(), String> {
    if served.reply.get("code") != Some(&json!("subset_refused")) {
        return Err(format!("the service answered {} instead of a refusal at check", served.reply));
    }
    let named: Vec<Value> =
        served.reply["refusals"].as_array().map(|r| r.iter().map(named_fields).collect()).unwrap_or_default();
    let want = vec![the_branch_table_refusal(fixture, actual)];
    if named != want {
        return Err(format!("the refusals named {named:?}, not {want:?}"));
    }
    if served.rewrites != 0 {
        return Err(format!("the program reached the rewrite {} time(s)", served.rewrites));
    }
    if served.compiles != 0 {
        return Err(format!("the engine compiled the program {} time(s)", served.compiles));
    }
    Ok(())
}
