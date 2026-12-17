use base64::{engine::general_purpose::STANDARD, Engine as _};
use deep_canvas_sandbox::check::operator;
use deep_canvas_sandbox::rewrite::{rewrite_as, Faults, Mode, FUEL};
use deep_logic::budget::{meter, metered, METERING};
use deep_sandbox_wasmtime::{Call, Faults as EngineFaults, Runner, Val};
use serde_json::Value;

const ID: &str = "#5364.f78194e1";
const GIVEN_FUEL: i64 = 1 << 40;
const PIECES: [&str; 2] = ["benchmark", "one-iteration twin"];
const ADR_0095_OPERATIONS: [&str; 14] =
    ["add", "sub", "mul", "div", "sqrt", "min", "max", "ceil", "floor", "trunc", "nearest", "abs", "neg", "copysign"];

fn program_of(piece: &Value, name: &str) -> Vec<u8> {
    let encoded = piece["assets"]
        .as_object()
        .and_then(|assets| assets.values().next())
        .and_then(Value::as_str)
        .unwrap_or_else(|| panic!("{ID}: the {name}'s piece holds its program in assets: {piece}"));
    STANDARD
        .decode(encoded)
        .unwrap_or_else(|e| panic!("{ID}: the {name}'s program is base64: {e}"))
}

fn charged_by_adr_0094_or_0095(proposal: &str, name: &str) -> bool {
    proposal.contains("simd")
        || name == "f32.demote_f64"
        || name == "f64.promote_f32"
        || ["f32.", "f64."]
            .iter()
            .any(|width| ADR_0095_OPERATIONS.iter().any(|op| name == format!("{width}{op}")))
}

fn instructions_adr_0094_or_0095_charge(bytes: &[u8]) -> Vec<String> {
    let mut found = Vec::new();
    for payload in wasmparser::Parser::new(0).parse_all(bytes) {
        if let Ok(wasmparser::Payload::CodeSectionEntry(body)) = payload {
            let mut ops = body.get_operators_reader().expect("a function's operators");
            while !ops.eof() {
                let (proposal, name) = operator(&ops.read().expect("an operator"));
                if charged_by_adr_0094_or_0095(proposal, &name) {
                    found.push(name);
                }
            }
        }
    }
    found
}

fn fuel_of_one_step(bytes: &[u8], faults: Faults, units: &str, name: &str) -> i64 {
    let rewritten = rewrite_as(bytes, faults, Mode::Logic)
        .unwrap_or_else(|e| panic!("{ID}: the {name} rewrites as a logic item with {units}: {e}"));
    let mut runner = Runner::new(&rewritten.bytes, EngineFaults::default(), true)
        .unwrap_or_else(|e| panic!("{ID}: wasmtime instantiates the rewritten {name}: {e}"));
    let outcome = runner
        .call(&Call { export: "step".into(), args: vec![Val::I64(0)], fuel: GIVEN_FUEL, stack: 1 << 20, deadline: None })
        .unwrap_or_else(|e| panic!("{ID}: the {name} runs a step: {e}"));
    assert!(outcome.trap.is_none(), "{ID}: the {name} runs a step with {units} without a trap: {:?}", outcome.trap);
    match runner.global(FUEL) {
        Some(Val::I64(left)) => GIVEN_FUEL - left,
        other => panic!("{ID}: the rewritten {name} holds its fuel in {FUEL}: {other:?}"),
    }
}

fn record_readings() -> Vec<Value> {
    let record: Value = serde_json::from_str(METERING).expect("metering.json is JSON");
    match record.get("readings") {
        Some(Value::Array(readings)) => readings.clone(),
        _ => vec![record],
    }
}

#[test]
fn criterion_f78194e1_the_metering_benchmark_holds_no_instruction_adr_0094_or_0095_charges_and_spends_the_same_fuel_under_their_units_and_at_one_unit() {
    let unit_choices = [
        ("the units the checkout gives", Faults::default()),
        ("every scalar float instruction at 1 unit", Faults { scalar_float_one_unit: true, ..Faults::default() }),
        ("every vector float lane instruction at 2 units", Faults { vector_float_two_units: true, ..Faults::default() }),
        (
            "both",
            Faults { scalar_float_one_unit: true, vector_float_two_units: true, ..Faults::default() },
        ),
    ];
    let mut wrong = Vec::new();
    for (piece, name) in meter().iter().zip(PIECES) {
        let bytes = program_of(piece, name);
        let charged = instructions_adr_0094_or_0095_charge(&bytes);
        if !charged.is_empty() {
            wrong.push(format!("the {name} holds instructions ADR 0094 or 0095 charge: {}", charged.join(", ")));
        }
        let fuels: Vec<(&str, i64)> = unit_choices.iter().map(|(said, faults)| (*said, fuel_of_one_step(&bytes, *faults, said, name))).collect();
        println!("{ID}: the {name}'s fuel a step: {fuels:?}");
        if fuels.iter().any(|(_, fuel)| *fuel != fuels[0].1) {
            wrong.push(format!("the {name}'s fuel a step changes with the units: {fuels:?}"));
        }
    }
    assert!(wrong.is_empty(), "{ID}: the metering benchmark's fuel is the same whatever units ADR 0094 and 0095 give:\n  {}", wrong.join("\n  "));
}

#[test]
fn criterion_f78194e1_every_reading_of_the_metering_record_holds_the_fuel_the_metering_benchmark_and_its_twin_spend_now() {
    let (_, fuel) = metered();
    let wrong: Vec<String> = record_readings()
        .iter()
        .filter(|r| r["fuel"]["bench"].as_i64() != Some(fuel[0]) || r["fuel"]["twin"].as_i64() != Some(fuel[1]))
        .map(|r| format!("{}'s reading holds fuel {}", r["fingerprint"]["model"], r["fuel"]))
        .collect();
    assert!(
        wrong.is_empty(),
        "{ID}: the record is the metering benchmark's reading, so it holds the fuel a step of the benchmark ({}) and of its twin ({}) spend now:\n  {}",
        fuel[0],
        fuel[1],
        wrong.join("\n  ")
    );
}
