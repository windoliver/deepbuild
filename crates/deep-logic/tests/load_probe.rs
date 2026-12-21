use std::process::Command;

use deep_canvas_sandbox::rewrite::{rewrite_as, Faults, Mode, FUEL};
use deep_logic::budget::cpu_ns;
use deep_sandbox_wasmtime::{Call, Faults as EngineFaults, Runner, Val};

const RUNS: usize = 15;
const GIVEN_FUEL: i64 = 1 << 42;
const PAGE: usize = 65_536;
const SLOT: usize = 16;

#[derive(Clone, Copy)]
enum Layout {
    Slots,
    Bytes,
}

struct Chain {
    name: &'static str,
    layout: Layout,
    level: &'static str,
}

const fn c(name: &'static str, layout: Layout, level: &'static str) -> Chain {
    Chain { name, layout, level }
}

const CHAINS: &[Chain] = &[
    c("i32.load", Layout::Slots, "i32.load"),
    c("i64.load", Layout::Slots, "i64.load i32.wrap_i64"),
    c("f32.load", Layout::Slots, "f32.load i32.reinterpret_f32"),
    c("f64.load", Layout::Slots, "f64.load i64.reinterpret_f64 i32.wrap_i64"),
    c("i32.load16_u", Layout::Slots, "i32.load16_u"),
    c("i32.load16_s", Layout::Slots, "i32.load16_s i32.const 65535 i32.and"),
    c("i64.load16_u", Layout::Slots, "i64.load16_u i32.wrap_i64"),
    c("i64.load16_s", Layout::Slots, "i64.load16_s i32.wrap_i64 i32.const 65535 i32.and"),
    c("i64.load32_u", Layout::Slots, "i64.load32_u i32.wrap_i64"),
    c("i64.load32_s", Layout::Slots, "i64.load32_s i32.wrap_i64"),
    c("i32.load8_u", Layout::Bytes, "i32.load8_u"),
    c("i32.load8_s", Layout::Bytes, "i32.load8_s i32.const 255 i32.and"),
    c("i64.load8_u", Layout::Bytes, "i64.load8_u i32.wrap_i64"),
    c("i64.load8_s", Layout::Bytes, "i64.load8_s i32.wrap_i64 i32.const 255 i32.and"),
    c("v128.load", Layout::Slots, "v128.load i32x4.extract_lane 0"),
    c("v128.load32_zero", Layout::Slots, "v128.load32_zero i32x4.extract_lane 0"),
    c("v128.load64_zero", Layout::Slots, "v128.load64_zero i32x4.extract_lane 0"),
    c("v128.load32_splat", Layout::Slots, "v128.load32_splat i32x4.extract_lane 0"),
    c("v128.load64_splat", Layout::Slots, "v128.load64_splat i32x4.extract_lane 0"),
    c("v128.load16_splat", Layout::Slots, "v128.load16_splat i16x8.extract_lane_u 0"),
    c("v128.load8_splat", Layout::Bytes, "v128.load8_splat i8x16.extract_lane_u 0"),
    c("v128.load16x4_u", Layout::Slots, "v128.load16x4_u i32x4.extract_lane 0"),
    c("v128.load16x4_s", Layout::Slots, "v128.load16x4_s i32x4.extract_lane 0 i32.const 65535 i32.and"),
    c("v128.load32x2_u", Layout::Slots, "v128.load32x2_u i32x4.extract_lane 0"),
    c("v128.load32x2_s", Layout::Slots, "v128.load32x2_s i32x4.extract_lane 0"),
    c("v128.load8x8_u", Layout::Bytes, "v128.load8x8_u i16x8.extract_lane_u 0"),
    c("v128.load8x8_s", Layout::Bytes, "v128.load8x8_s i16x8.extract_lane_u 0 i32.const 255 i32.and"),
    c("v128.load8_lane", Layout::Bytes, "local.get $v v128.load8_lane 0 i8x16.extract_lane_u 0"),
    c("v128.load16_lane", Layout::Slots, "local.get $v v128.load16_lane 0 i16x8.extract_lane_u 0"),
    c("v128.load32_lane", Layout::Slots, "local.get $v v128.load32_lane 0 i32x4.extract_lane 0"),
    c("v128.load64_lane", Layout::Slots, "local.get $v v128.load64_lane 0 i32x4.extract_lane 0"),
    c("no load: i32x4.splat+i32x4.extract_lane", Layout::Slots, "i32x4.splat i32x4.extract_lane 0"),
    c("no load: i32.add", Layout::Slots, "i32.const 0 i32.add"),
    c(
        "i32.store>i32.load",
        Layout::Slots,
        "local.set $t i32.const 64 local.get $t i32.store i32.const 64 i32.load",
    ),
    c(
        "i32.store8>i32.load8_u",
        Layout::Slots,
        "local.set $t i32.const 64 local.get $t i32.store8 i32.const 64 i32.load8_u",
    ),
    c(
        "i32.store16>i32.load16_u",
        Layout::Slots,
        "local.set $t i32.const 64 local.get $t i32.store16 i32.const 64 i32.load16_u",
    ),
    c(
        "i64.store>i64.load",
        Layout::Slots,
        "i64.extend_i32_u local.set $w i32.const 64 local.get $w i64.store i32.const 64 i64.load i32.wrap_i64",
    ),
    c(
        "i64.store8>i64.load8_u",
        Layout::Slots,
        "i64.extend_i32_u local.set $w i32.const 64 local.get $w i64.store8 i32.const 64 i64.load8_u i32.wrap_i64",
    ),
    c(
        "i64.store16>i64.load16_u",
        Layout::Slots,
        "i64.extend_i32_u local.set $w i32.const 64 local.get $w i64.store16 i32.const 64 i64.load16_u i32.wrap_i64",
    ),
    c(
        "i64.store32>i64.load32_u",
        Layout::Slots,
        "i64.extend_i32_u local.set $w i32.const 64 local.get $w i64.store32 i32.const 64 i64.load32_u i32.wrap_i64",
    ),
    c(
        "f32.store>f32.load",
        Layout::Slots,
        "f32.reinterpret_i32 local.set $g i32.const 64 local.get $g f32.store i32.const 64 f32.load i32.reinterpret_f32",
    ),
    c(
        "f64.store>f64.load",
        Layout::Slots,
        "i64.extend_i32_u f64.reinterpret_i64 local.set $h i32.const 64 local.get $h f64.store i32.const 64 f64.load i64.reinterpret_f64 i32.wrap_i64",
    ),
    c(
        "v128.store>v128.load",
        Layout::Slots,
        "i32x4.splat local.set $v i32.const 64 local.get $v v128.store i32.const 64 v128.load i32x4.extract_lane 0",
    ),
    c(
        "v128.store32_lane>v128.load32_lane",
        Layout::Slots,
        "i32x4.splat local.set $v i32.const 64 local.get $v v128.store32_lane 0 i32.const 64 local.get $v v128.load32_lane 0 i32x4.extract_lane 0",
    ),
    c(
        "v128.store8_lane>v128.load8_lane",
        Layout::Slots,
        "i32x4.splat local.set $v i32.const 64 local.get $v v128.store8_lane 0 i32.const 64 local.get $v v128.load8_lane 0 i8x16.extract_lane_u 0",
    ),
    c(
        "v128.store64_lane>v128.load64_lane",
        Layout::Slots,
        "i32x4.splat local.set $v i32.const 64 local.get $v v128.store64_lane 0 i32.const 64 local.get $v v128.load64_lane 0 i32x4.extract_lane 0",
    ),
    c(
        "v128.store32_lane>i32.load",
        Layout::Slots,
        "i32x4.splat local.set $v i32.const 64 local.get $v v128.store32_lane 0 i32.const 64 i32.load",
    ),
    c(
        "i32.store>v128.load32_zero",
        Layout::Slots,
        "local.set $t i32.const 64 local.get $t i32.store i32.const 64 v128.load32_zero i32x4.extract_lane 0",
    ),
];

fn xorshift(state: &mut u64) -> u64 {
    *state ^= *state << 13;
    *state ^= *state >> 7;
    *state ^= *state << 17;
    *state
}

fn one_cycle(n: usize) -> Vec<usize> {
    let mut next: Vec<usize> = (0..n).collect();
    let mut state = 0x9e37_79b9_7f4a_7c15u64;
    for i in (1..n).rev() {
        let j = (xorshift(&mut state) % i as u64) as usize;
        next.swap(i, j);
    }
    next
}

fn page(layout: Layout) -> Vec<u8> {
    let mut bytes = vec![0u8; PAGE];
    match layout {
        Layout::Slots => {
            for (s, n) in one_cycle(PAGE / SLOT).into_iter().enumerate() {
                bytes[s * SLOT..s * SLOT + 4].copy_from_slice(&((n * SLOT) as u32).to_le_bytes());
            }
        }
        Layout::Bytes => {
            for (s, n) in one_cycle(256).into_iter().enumerate() {
                bytes[s] = n as u8;
            }
        }
    }
    bytes
}

fn data_string(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("\\{b:02x}")).collect()
}

fn program(chain: &Chain, depth: usize) -> Vec<u8> {
    let levels = vec![chain.level; depth].join("\n      ");
    let wat = format!(
        r#"(module (memory (export "memory") 1 1)
  (data (i32.const 0) "{data}")
  (func (export "chain") (param $n i32) (param $a i32) (result i32)
    (local $x i32) (local $v v128) (local $t i32) (local $w i64) (local $g f32) (local $h f64)
    (local.set $x (local.get $a))
    (loop $l
      local.get $x
      {levels}
      local.set $x
      (br_if $l (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
    local.get $x))"#,
        data = data_string(&page(chain.layout)),
    );
    wat::parse_str(&wat).unwrap_or_else(|e| panic!("the {} chain assembles: {e}", chain.name))
}

fn runner(chain: &Chain, depth: usize) -> Result<Runner, String> {
    let rewritten =
        rewrite_as(&program(chain, depth), Faults::default(), Mode::Logic).map_err(|e| format!("rewrite: {e}"))?;
    Runner::new(&rewritten.bytes, EngineFaults::default(), true).map_err(|e| format!("instantiate: {e}"))
}

fn one_run(r: &mut Runner, iterations: i32) -> Result<(i64, u64), String> {
    let call = Call {
        export: "chain".into(),
        args: vec![Val::I32(iterations), Val::I32(0)],
        fuel: GIVEN_FUEL,
        stack: 1 << 20,
        deadline: None,
    };
    let start = cpu_ns();
    let outcome = r.call(&call).map_err(|e| format!("run: {e}"))?;
    let spent = cpu_ns() - start;
    if let Some(trap) = outcome.trap {
        return Err(format!("trap: {trap:?}"));
    }
    match r.global(FUEL) {
        Some(Val::I64(left)) => Ok((GIVEN_FUEL - left, spent)),
        other => Err(format!("fuel global: {other:?}")),
    }
}

fn load() -> f64 {
    let text = if cfg!(target_os = "macos") {
        let out = Command::new("sysctl").args(["-n", "vm.loadavg"]).output().expect("sysctl runs");
        String::from_utf8_lossy(&out.stdout).to_string()
    } else {
        std::fs::read_to_string("/proc/loadavg").expect("/proc/loadavg reads")
    };
    text.split_whitespace().find_map(|w| w.parse::<f64>().ok()).unwrap_or(-1.0)
}

fn read(chain: &Chain, depth: usize, iterations: i32) -> Result<(f64, f64, f64), String> {
    let mut alone = runner(chain, 0)?;
    let (loop_fuel, _) = one_run(&mut alone, iterations)?;
    let mut alone_best = u64::MAX;
    for _ in 0..RUNS {
        alone_best = alone_best.min(one_run(&mut alone, iterations)?.1);
    }
    let mut r = runner(chain, depth)?;
    let mut fuel = 0;
    let mut best = u64::MAX;
    for _ in 0..RUNS {
        let (f, ns) = one_run(&mut r, iterations)?;
        fuel = f;
        best = best.min(ns);
    }
    let levels = f64::from(iterations) * depth as f64;
    Ok((
        best.saturating_sub(alone_best) as f64 / levels,
        best as f64 / levels,
        (fuel - loop_fuel) as f64 / levels,
    ))
}

#[test]
fn probe() {
    let only = std::env::var("PROBE_ONLY").ok();
    println!("PROBE chains {} load {:.2}", CHAINS.len(), load());
    for chain in CHAINS.iter().filter(|c| only.as_deref().is_none_or(|o| c.name.contains(o))) {
        for (depth, iterations) in [(16usize, 400_000i32), (64, 100_000)] {
            let before = load();
            let line = match read(chain, depth, iterations) {
                Ok((ns, ns_with_loop, fuel)) => serde_json::json!({
                    "chain": chain.name, "level": chain.level, "depth": depth,
                    "ns_level": ns, "ns_level_with_loop": ns_with_loop, "fuel_level": fuel,
                    "load": [before, load()]
                }),
                Err(e) => serde_json::json!({ "chain": chain.name, "depth": depth, "error": e }),
            };
            println!("PROBE {line}");
        }
    }
    println!("PROBE done load {:.2}", load());
}
