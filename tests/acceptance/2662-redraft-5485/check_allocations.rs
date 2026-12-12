#[path = "../2662/common.rs"]
mod common;

use deep_canvas_sandbox::check::{check, check_role, Limits, Refusal};
use deep_canvas_sandbox::rewrite::{hash, rewrite_as, Faults, Mode};
use serde_json::json;
use wasm_encoder::{
    BlockType, CodeSection, ConstExpr, EntityType, ExportKind, ExportSection, Function,
    FunctionSection, GlobalSection, GlobalType, ImportSection, Instruction as I, MemArg,
    MemorySection, MemoryType, Module, TypeSection,
    ValType::{F64, I32, I64},
};
use wasmparser::{Operator, Parser, Payload, Validator, WasmFeatures};

#[global_allocator]
static ALLOCATOR: common::Counting = common::Counting;

const ID: &str = "#2662.5dd46ae5";
const FUNCTIONS: u32 = 2_000;

#[derive(Clone, Copy, PartialEq)]
enum Case {
    Original,
    GrowingMemory,
    Import,
    Mismatch,
    Underflow,
    Vector,
    Relaxed,
}

fn worker(f: u32, case: Case) -> Function {
    let mut body = Function::new([(1, I32), (1, I64), (1, F64)]);
    match (f, case) {
        (1000, Case::Mismatch) => {
            body.instruction(&I::F64Const(1.5f64.into()))
                .instruction(&I::LocalSet(0));
        }
        (1500, Case::Vector | Case::Relaxed) => {
            body.instruction(&I::V128Const(7));
            if case == Case::Relaxed {
                body.instruction(&I::I32x4RelaxedTruncF32x4S);
            }
            body.instruction(&I::Drop);
        }
        (1999, Case::Underflow) => {
            body.instruction(&I::Drop);
        }
        _ => {}
    }
    body.instruction(&I::Block(BlockType::Result(I32)));
    for n in 0..40 {
        body.instruction(&I::LocalGet(0))
            .instruction(&I::I32Const((f * 131 + n * 7919) as i32))
            .instruction(&I::I32Add)
            .instruction(&I::LocalGet(1))
            .instruction(&I::I32Xor)
            .instruction(&I::LocalSet(2));
    }
    body.instruction(&I::Loop(BlockType::Empty))
        .instruction(&I::LocalGet(2))
        .instruction(&I::I32Const(1))
        .instruction(&I::I32ShrU)
        .instruction(&I::LocalTee(2))
        .instruction(&I::BrIf(0))
        .instruction(&I::End)
        .instruction(&I::I64Const(f.into()))
        .instruction(&I::LocalSet(3))
        .instruction(&I::F64Const(0.5f64.into()))
        .instruction(&I::LocalSet(4));
    let depth = if f == 1998 { 64 } else { 2 + f % 7 };
    for i in 0..depth {
        body.instruction(&I::I32Const(i as i32));
    }
    for _ in 1..depth {
        body.instruction(&I::I32Add);
    }
    body.instruction(&I::End).instruction(&I::End);
    body
}

fn program(case: Case) -> Vec<u8> {
    let mut module = Module::new();
    let mut types = TypeSection::new();
    types.ty().function([I64], []);
    types.ty().function([I32, I32], [I32]);
    module.section(&types);
    let constant = GlobalType {
        val_type: I32,
        mutable: false,
        shared: false,
    };
    if case == Case::Import {
        module.section(ImportSection::new().import("env", "g", EntityType::Global(constant)));
    }
    let mut functions = FunctionSection::new();
    let mut code = CodeSection::new();
    functions.function(0).function(0);
    code.function(Function::new([]).instruction(&I::End));
    code.function(
        Function::new([])
            .instruction(&I::I32Const(1024))
            .instruction(&I::I32Const(3))
            .instruction(&I::I32Const(4))
            .instruction(&I::Call(2))
            .instruction(&I::I32Store(MemArg {
                offset: 0,
                align: 2,
                memory_index: 0,
            }))
            .instruction(&I::End),
    );
    for f in 2..FUNCTIONS {
        functions.function(1);
        code.function(&worker(f, case));
    }
    module.section(&functions);
    module.section(MemorySection::new().memory(MemoryType {
        minimum: 1,
        maximum: Some(if case == Case::GrowingMemory { 2 } else { 1 }),
        memory64: false,
        shared: false,
        page_size_log2: None,
    }));
    module.section(
        GlobalSection::new()
            .global(constant, &ConstExpr::i32_const(0))
            .global(constant, &ConstExpr::i32_const(1024)),
    );
    let reads = u32::from(case == Case::Import);
    module.section(
        ExportSection::new()
            .export("memory", ExportKind::Memory, 0)
            .export("init", ExportKind::Func, 0)
            .export("step", ExportKind::Func, 1)
            .export("reads_at", ExportKind::Global, reads)
            .export("writes_at", ExportKind::Global, reads + 1),
    );
    module.section(&code);
    module.finish()
}

fn bodies(bytes: &[u8]) -> impl Iterator<Item = wasmparser::FunctionBody<'_>> {
    Parser::new(0)
        .parse_all(bytes)
        .filter_map(|payload| match payload.unwrap() {
            Payload::CodeSectionEntry(body) => Some(body),
            _ => None,
        })
}

fn allocations(bytes: &[u8]) -> u64 {
    common::heap(|| {
        check(bytes, &Limits::default()).unwrap();
        rewrite_as(bytes, Faults::default(), Mode::Logic).unwrap();
    })
    .1
}

#[test]
fn ac4_saves_2000_allocations_on_1_mb_and_keeps_refusals_and_rewrites() {
    let base = common::fixture("check-1mb.json");
    let bytes = program(Case::Original);
    assert_eq!(
        json!({"bytes": bytes.len(), "sha256": hash(&bytes)}),
        base["program"],
        "INCONCLUSIVE: {ID} different program"
    );
    assert!((1_000_000..1_150_000).contains(&bytes.len()));
    assert_eq!(bodies(&bytes).count(), FUNCTIONS as usize);
    check_role(&bytes, "logic").unwrap();
    check(&bytes, &Limits::default()).unwrap();
    let rewritten = rewrite_as(&bytes, Faults::default(), Mode::Logic).unwrap();
    assert_eq!(
        hash(&rewritten.bytes),
        base["answers"]["admitted"]["rewrite"]["sha256"]
    );

    let count = allocations(&bytes);
    assert_eq!(count, allocations(&bytes), "{ID} repeat allocation count");
    let then = base["allocations"].as_u64().unwrap();
    eprintln!(
        "{ID} {} bytes, {FUNCTIONS} functions, {count} allocations vs {then} on {}",
        bytes.len(),
        base["base"]
    );
    assert!(
        count + 2_000 <= then,
        "{ID} {count} allocations, expected at most {}",
        then - 2_000
    );

    for (name, case) in [
        ("memory_grows", Case::GrowingMemory),
        ("import", Case::Import),
        ("mismatch_in_function_1000", Case::Mismatch),
        ("underflow_in_function_1999", Case::Underflow),
    ] {
        let bytes = program(case);
        let refusals = check(&bytes, &Limits::default()).unwrap_err();
        let answers: Vec<_> = refusals.iter().map(Refusal::to_json).collect();
        let rewrite = match rewrite_as(&bytes, Faults::default(), Mode::Logic) {
            Ok(output) => json!({"sha256": hash(&output.bytes)}),
            Err(reason) => json!({"refused": reason}),
        };
        assert_eq!(
            json!({"check": answers, "rewrite": rewrite}),
            base["answers"][name],
            "{ID} {name}"
        );
    }
}

#[test]
fn ac4_function_1500_keeps_v128_const_and_refuses_relaxed_simd() {
    let vector = program(Case::Vector);
    check(&vector, &Limits::default()).expect("v128.const is admitted");
    let output = rewrite_as(&vector, Faults::default(), Mode::Logic).unwrap();
    Validator::new_with_features(WasmFeatures::WASM2)
        .validate_all(&output.bytes)
        .unwrap();
    let body = bodies(&output.bytes).nth(1500).unwrap();
    assert!(
        body.get_operators_reader()
            .unwrap()
            .into_iter()
            .any(|op| matches!(op.unwrap(), Operator::V128Const { value } if value.i128() == 7)),
        "{ID} missing v128.const in rewritten function 1500"
    );

    let relaxed = program(Case::Relaxed);
    let refused = check(&relaxed, &Limits::default()).unwrap_err();
    assert_eq!(refused.len(), 1);
    let refusal = refused[0].to_json();
    assert_eq!(refusal["rule"], "sandbox.relaxed_simd");
    assert_eq!(refusal["instruction"], "i32x4.relaxed_trunc_f32x4_s");
    assert_eq!(refusal["function"], 1500);
    assert_eq!(refusal["offset"], 0xc427c);
    let reason = rewrite_as(&relaxed, Faults::default(), Mode::Logic).unwrap_err();
    assert!(reason.contains("0xc427c"), "{ID} {reason}");
}
