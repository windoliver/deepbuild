use std::process::Command;

use deep_canvas_sandbox::rewrite::{rewrite_as, Faults, Mode, FUEL};
use deep_logic::budget::cpu_ns;
use deep_sandbox_wasmtime::{Call, Faults as EngineFaults, Runner, Val};

const RUNS: usize = 15;
const GIVEN_FUEL: i64 = 1 << 42;

struct Chain {
    name: String,
    held: &'static str,
    with: &'static str,
    levels: Vec<String>,
    x: u64,
    y: u64,
    z: u64,
}

fn chain(name: &str, held: &'static str, with: &'static str, levels: &[&str], x: u64, y: u64, z: u64) -> Chain {
    Chain { name: name.into(), held, with, levels: levels.iter().map(|s| s.to_string()).collect(), x, y, z }
}

fn f32b(v: f32) -> u64 {
    v.to_bits() as u64
}

fn f32x2(v: f32) -> u64 {
    let b = v.to_bits() as u64;
    b << 32 | b
}

fn fb(width: &str, v: f64) -> u64 {
    if width == "f32" {
        f32b(v as f32)
    } else {
        v.to_bits()
    }
}

fn vb(shape: &str, v: f64) -> u64 {
    if shape == "f32x4" {
        f32x2(v as f32)
    } else {
        v.to_bits()
    }
}

fn scalar_float() -> Vec<Chain> {
    let mut out = Vec::new();
    let binary: [(&str, f64, f64); 7] = [
        ("add", 1.0, 0.001),
        ("sub", 1000.0, 0.001),
        ("mul", 1.0, 1.000_000_1),
        ("div", 1.0, 1.000_000_1),
        ("min", 1.5, 2.5),
        ("max", 1.5, 0.5),
        ("copysign", 1.5, -2.0),
    ];
    let unary: [(&str, f64); 7] =
        [("sqrt", 2.0), ("ceil", 2.5), ("floor", 2.5), ("trunc", 2.5), ("nearest", 2.5), ("abs", -1.5), ("neg", -1.5)];
    for w in ["f32", "f64"] {
        let held: &'static str = if w == "f32" { "f32" } else { "f64" };
        for (op, x, y) in binary {
            out.push(chain(&format!("{w}.{op}"), held, held, &[&format!("local.get $y {w}.{op}")], fb(w, x), fb(w, y), 0));
        }
        for (op, x) in unary {
            out.push(chain(&format!("{w}.{op}"), held, held, &[&format!("{w}.{op}")], fb(w, x), 0, 0));
        }
    }
    out.push(chain("f32.demote_f64+f64.promote_f32", "f64", "f64", &["f32.demote_f64 f64.promote_f32"], 1.5f64.to_bits(), 0, 0));
    out
}

fn integer() -> Vec<Chain> {
    let mut out = Vec::new();
    out.push(chain("i32.mul", "i32", "i32", &["local.get $y i32.mul"], 1, 0x9e37_79b9, 0));
    out.push(chain("i64.mul", "i64", "i64", &["local.get $y i64.mul"], 1, 0x9e37_79b9_7f4a_7c15, 0));
    for (t, full) in [("i32", 0x7fff_fff0u64), ("i64", 0x7fff_ffff_ffff_fff0u64)] {
        let held: &'static str = if t == "i32" { "i32" } else { "i64" };
        for op in ["div_s", "div_u"] {
            out.push(chain(&format!("{t}.{op} by 1"), held, held, &[&format!("local.get $y {t}.{op}")], full, 1, 0));
            out.push(chain(&format!("{t}.{op} by 3"), held, held, &[&format!("local.get $y {t}.{op}")], full, 3, 0));
        }
        for op in ["rem_s", "rem_u"] {
            out.push(chain(&format!("{t}.{op} full"), held, held, &[&format!("local.get $y {t}.{op}")], full - 1, full, 0));
            out.push(chain(&format!("{t}.{op} small"), held, held, &[&format!("local.get $y {t}.{op}")], 2, 3, 0));
        }
        out.push(chain(&format!("{t}.popcnt"), held, held, &[&format!("{t}.popcnt")], 0x0f0f_0f0f, 0, 0));
        out.push(chain(&format!("{t}.ctz"), held, held, &[&format!("{t}.ctz")], 0x100, 0, 0));
        out.push(chain(&format!("{t}.clz"), held, held, &[&format!("{t}.clz")], 0x100, 0, 0));
        out.push(chain(&format!("{t}.popcnt+{t}.ctz"), held, held, &[&format!("{t}.popcnt {t}.ctz")], 0x0f0f_0f0f, 0, 0));
    }
    for i in ["i32", "i64"] {
        for f in ["f32", "f64"] {
            let held: &'static str = if f == "f32" { "f32" } else { "f64" };
            for s in ["s", "u"] {
                out.push(chain(
                    &format!("{i}.trunc_sat_{f}_{s}+{f}.convert_{i}_{s}"),
                    held,
                    held,
                    &[&format!("{i}.trunc_sat_{f}_{s} {f}.convert_{i}_{s}")],
                    fb(f, 1.5),
                    0,
                    0,
                ));
                out.push(chain(
                    &format!("{i}.trunc_{f}_{s}+{f}.convert_{i}_{s}"),
                    held,
                    held,
                    &[&format!("{i}.trunc_{f}_{s} {f}.convert_{i}_{s}")],
                    fb(f, 1.5),
                    0,
                    0,
                ));
            }
        }
    }
    out.push(chain("i64.reinterpret_f64+f64.reinterpret_i64", "f64", "f64", &["i64.reinterpret_f64 f64.reinterpret_i64"], 1.5f64.to_bits(), 0, 0));
    out.push(chain("i32.reinterpret_f32+f32.reinterpret_i32", "f32", "f32", &["i32.reinterpret_f32 f32.reinterpret_i32"], f32b(1.5), 0, 0));
    out.push(chain("i64.reinterpret_f64+f64.convert_i64_u", "f64", "f64", &["i64.reinterpret_f64 f64.convert_i64_u"], 1.5f64.to_bits(), 0, 0));
    out.push(chain("i32.reinterpret_f32+f32.convert_i32_u", "f32", "f32", &["i32.reinterpret_f32 f32.convert_i32_u"], f32b(1.5), 0, 0));
    out.push(chain("f64.reinterpret_i64+i64.trunc_sat_f64_s", "i64", "i64", &["f64.reinterpret_i64 i64.trunc_sat_f64_s"], 1.5f64.to_bits(), 0, 0));
    out.push(chain("f32.reinterpret_i32+i32.trunc_sat_f32_s", "i32", "i32", &["f32.reinterpret_i32 i32.trunc_sat_f32_s"], f32b(1.5), 0, 0));
    out
}

const INT_SHAPES: [&str; 4] = ["i8x16", "i16x8", "i32x4", "i64x2"];
const Y: u64 = 0x9e37_79b9_7f4a_7c15;
const Z: u64 = 0x1234_5678_9abc_def1;

fn v(name: &str, levels: &[&str], x: u64, y: u64, z: u64) -> Chain {
    chain(name, "v128", "v128", levels, x, y, z)
}

fn binary(op: &str, x: u64, y: u64) -> Chain {
    v(op, &[&format!("local.get $y {op}")], x, y, 0)
}

fn alternating(op: &str, x: u64, y: u64, z: u64) -> Chain {
    v(&format!("{op}, operands alternating"), &[&format!("local.get $y {op}"), &format!("local.get $z {op}")], x, y, z)
}

fn vector() -> Vec<Chain> {
    let mut out = Vec::new();
    for s in INT_SHAPES {
        out.push(binary(&format!("{s}.add"), 1, Y));
        out.push(binary(&format!("{s}.sub"), 1, Y));
        out.push(binary(&format!("{s}.eq"), 1, Y));
        out.push(binary(&format!("{s}.ne"), 1, Y));
        for c in ["lt_s", "gt_s", "le_s", "ge_s"] {
            out.push(binary(&format!("{s}.{c}"), 1, Y));
        }
        out.push(v(&format!("{s}.abs beside i16x8.add_sat_s"), &[&format!("{s}.abs local.get $y i16x8.add_sat_s")], 1, 0x0001_0001_0001_0001, 0));
        out.push(v(&format!("{s}.neg beside i16x8.add_sat_s"), &[&format!("{s}.neg local.get $y i16x8.add_sat_s")], 1, 0x0001_0001_0001_0001, 0));
        for sh in ["shl", "shr_s", "shr_u"] {
            out.push(chain(&format!("{s}.{sh}"), "v128", "i32", &[&format!("local.get $y {s}.{sh}")], Y, 1, 0));
        }
    }
    for s in ["i8x16", "i16x8", "i32x4"] {
        for c in ["lt_u", "gt_u", "le_u", "ge_u"] {
            out.push(binary(&format!("{s}.{c}"), 1, Y));
        }
        for m in ["min_s", "min_u", "max_s", "max_u"] {
            out.push(alternating(&format!("{s}.{m}"), 1, Y, Z));
        }
    }
    for s in ["i8x16", "i16x8"] {
        out.push(binary(&format!("{s}.avgr_u"), 1, Y));
        for o in ["add_sat_s", "add_sat_u", "sub_sat_s", "sub_sat_u"] {
            out.push(binary(&format!("{s}.{o}"), 0, 0x0001_0001_0001_0001));
        }
    }
    for s in ["i16x8", "i32x4", "i64x2"] {
        out.push(binary(&format!("{s}.mul"), 1, Y));
    }
    out.push(binary("i16x8.q15mulr_sat_s", 0x4000_4000_4000_4000, 0x7fff_7fff_7fff_7fff));
    out.push(binary("i32x4.dot_i16x8_s", 0x0003_0002_0003_0002, 0x0001_0001_0001_0001));
    for (to, from) in [("i8x16", "i16x8"), ("i16x8", "i32x4")] {
        for sg in ["s", "u"] {
            out.push(binary(&format!("{to}.narrow_{from}_{sg}"), 0x0001_0001_0001_0001, Y));
        }
    }
    for (to, from) in [("i16x8", "i8x16"), ("i32x4", "i16x8"), ("i64x2", "i32x4")] {
        for half in ["low", "high"] {
            for sg in ["s", "u"] {
                out.push(binary(&format!("{to}.extmul_{half}_{from}_{sg}"), 1, Y));
                out.push(v(&format!("{to}.extend_{half}_{from}_{sg}"), &[&format!("{to}.extend_{half}_{from}_{sg}")], Y, 0, 0));
            }
        }
    }
    for (to, from) in [("i16x8", "i8x16"), ("i32x4", "i16x8")] {
        for sg in ["s", "u"] {
            out.push(v(&format!("{to}.extadd_pairwise_{from}_{sg}"), &[&format!("{to}.extadd_pairwise_{from}_{sg}")], Y, 0, 0));
        }
    }
    out.push(binary("i8x16.swizzle", Y, 0x0f0e_0d0c_0b0a_0908));
    out.push(binary("i8x16.shuffle", Y, Z).renamed_level("local.get $y i8x16.shuffle 16 1 18 3 20 5 22 7 24 9 26 11 28 13 30 15"));
    for b in ["v128.and", "v128.or", "v128.xor", "v128.andnot"] {
        out.push(alternating(b, Y, Z, 0x0f0f_0f0f_0f0f_0f0f));
    }
    out.push(v("v128.not beside i16x8.add_sat_s", &["v128.not local.get $y i16x8.add_sat_s"], 1, 0x0001_0001_0001_0001, 0));
    out.push(v("v128.bitselect", &["local.get $y local.get $z v128.bitselect"], 1, Y, Z));
    out.push(v("i8x16.popcnt", &["i8x16.popcnt"], Y, 0, 0));
    for s in ["f32x4", "f64x2"] {
        let (x, y) = (vb(s, 1.0), vb(s, 0.001));
        out.push(binary(&format!("{s}.add"), x, y));
        out.push(binary(&format!("{s}.sub"), vb(s, 1000.0), y));
        out.push(binary(&format!("{s}.mul"), x, vb(s, 1.000_000_1)));
        out.push(binary(&format!("{s}.div"), x, vb(s, 1.000_000_1)));
        for m in ["min", "max", "pmin", "pmax"] {
            out.push(alternating(&format!("{s}.{m}"), vb(s, 1.5), vb(s, 2.5), vb(s, 0.5)));
        }
        for c in ["eq", "ne", "lt", "gt", "le", "ge"] {
            out.push(binary(&format!("{s}.{c}"), x, y));
        }
        for u in ["sqrt", "ceil", "floor", "trunc", "nearest"] {
            out.push(v(&format!("{s}.{u}"), &[&format!("{s}.{u}")], vb(s, 2.5), 0, 0));
        }
        out.push(v(&format!("{s}.abs beside {s}.add"), &[&format!("{s}.abs local.get $y {s}.add")], vb(s, -1.5), vb(s, 0.001), 0));
        out.push(v(&format!("{s}.neg beside {s}.add"), &[&format!("{s}.neg local.get $y {s}.add")], vb(s, -1.5), vb(s, 0.001), 0));
    }
    for sg in ["s", "u"] {
        out.push(v(&format!("i32x4.trunc_sat_f32x4_{sg}+f32x4.convert_i32x4_{sg}"), &[&format!("i32x4.trunc_sat_f32x4_{sg} f32x4.convert_i32x4_{sg}")], f32x2(1.5), 0, 0));
        out.push(v(&format!("i32x4.trunc_sat_f64x2_{sg}_zero+f64x2.convert_low_i32x4_{sg}"), &[&format!("i32x4.trunc_sat_f64x2_{sg}_zero f64x2.convert_low_i32x4_{sg}")], 1.5f64.to_bits(), 0, 0));
        out.push(v(&format!("f32x4.convert_i32x4_{sg}"), &[&format!("f32x4.convert_i32x4_{sg}")], 3, 0, 0));
        out.push(v(&format!("i32x4.trunc_sat_f32x4_{sg}"), &[&format!("i32x4.trunc_sat_f32x4_{sg}")], f32x2(1.5), 0, 0));
    }
    out.push(v("f32x4.demote_f64x2_zero+f64x2.promote_low_f32x4", &["f32x4.demote_f64x2_zero f64x2.promote_low_f32x4"], 1.5f64.to_bits(), 0, 0));
    out.extend(lane_pairs());
    out
}

trait Rename {
    fn renamed_level(self, level: &str) -> Chain;
}

impl Rename for Chain {
    fn renamed_level(mut self, level: &str) -> Chain {
        self.levels = vec![level.into()];
        self
    }
}

fn lane_pairs() -> Vec<Chain> {
    let mut out = Vec::new();
    let mut leaves: Vec<String> = vec![
        "i8x16.extract_lane_s 0".into(),
        "i8x16.extract_lane_u 0".into(),
        "i16x8.extract_lane_s 0".into(),
        "i16x8.extract_lane_u 0".into(),
        "i32x4.extract_lane 0".into(),
        "v128.any_true".into(),
    ];
    for s in INT_SHAPES {
        leaves.push(format!("{s}.all_true"));
        leaves.push(format!("{s}.bitmask"));
    }
    let typed: [(&str, &str, &str); 3] =
        [("i64x2.extract_lane 0", "$u", "i64x2"), ("f32x4.extract_lane 0", "$g", "f32x4"), ("f64x2.extract_lane 0", "$h", "f64x2")];
    for leave in &leaves {
        for back in ["i8x16", "i16x8", "i32x4"] {
            out.push(v(&format!("{leave}+{back}.splat"), &[&format!("{leave} {back}.splat")], Y, Z, 0));
            out.push(v(
                &format!("{leave}+{back}.replace_lane"),
                &[&format!("{leave} local.set $t local.get $y local.get $t {back}.replace_lane 0")],
                Y,
                Z,
                0,
            ));
        }
    }
    for (leave, local, shape) in typed {
        out.push(v(&format!("{leave}+{shape}.splat"), &[&format!("{leave} {shape}.splat")], Y, Z, 0));
        out.push(v(
            &format!("{leave}+{shape}.replace_lane"),
            &[&format!("{leave} local.set {local} local.get $y local.get {local} {shape}.replace_lane 0")],
            Y,
            Z,
            0,
        ));
    }
    for (shape, with, y) in [
        ("i8x16", "i32", 7u64),
        ("i16x8", "i32", 7),
        ("i32x4", "i32", 7),
        ("i64x2", "i64", 7),
        ("f32x4", "f32", f32b(1.5)),
        ("f64x2", "f64", 1.5f64.to_bits()),
    ] {
        out.push(chain(&format!("{shape}.replace_lane through its vector"), "v128", with, &[&format!("local.get $y {shape}.replace_lane 1")], Y, y, 0));
    }
    out
}

fn from_bits(ty: &str, param: &str) -> String {
    match ty {
        "f32" => format!("(f32.reinterpret_i32 (i32.wrap_i64 (local.get {param})))"),
        "f64" => format!("(f64.reinterpret_i64 (local.get {param}))"),
        "i32" => format!("(i32.wrap_i64 (local.get {param}))"),
        "i64" => format!("(local.get {param})"),
        _ => format!("(i64x2.splat (local.get {param}))"),
    }
}

fn back_to_bits(ty: &str) -> &'static str {
    match ty {
        "f32" => "(i64.extend_i32_u (i32.reinterpret_f32 (local.get $x)))",
        "f64" => "(i64.reinterpret_f64 (local.get $x))",
        "i32" => "(i64.extend_i32_u (local.get $x))",
        "i64" => "(local.get $x)",
        _ => "(i64x2.extract_lane 0 (local.get $x))",
    }
}

fn program(c: &Chain, depth: usize) -> Vec<u8> {
    let levels: Vec<&str> = (0..depth).map(|i| c.levels[i % c.levels.len()].as_str()).collect();
    let wat = format!(
        r#"(module (memory (export "memory") 1 1)
  (func (export "chain") (param $n i32) (param $a i64) (param $b i64) (param $c i64) (result i64)
    (local $x {held}) (local $y {with}) (local $z {with}) (local $t i32) (local $u i64) (local $g f32) (local $h f64)
    (local.set $x {x})
    (local.set $y {y})
    (local.set $z {z})
    (loop $l
      local.get $x
      {levels}
      local.set $x
      (br_if $l (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
    {back}))"#,
        held = c.held,
        with = c.with,
        x = from_bits(c.held, "$a"),
        y = from_bits(c.with, "$b"),
        z = from_bits(c.with, "$c"),
        levels = levels.join("\n      "),
        back = back_to_bits(c.held),
    );
    wat::parse_str(&wat).unwrap_or_else(|e| panic!("the {} chain assembles: {e}", c.name))
}

fn runner(c: &Chain, depth: usize) -> Result<Runner, String> {
    let rewritten = rewrite_as(&program(c, depth), Faults::default(), Mode::Logic).map_err(|e| format!("rewrite: {e}"))?;
    Runner::new(&rewritten.bytes, EngineFaults::default(), true).map_err(|e| format!("instantiate: {e}"))
}

fn one_run(r: &mut Runner, c: &Chain, iterations: i32) -> Result<(i64, u64), String> {
    let call = Call {
        export: "chain".into(),
        args: vec![Val::I32(iterations), Val::I64(c.x as i64), Val::I64(c.y as i64), Val::I64(c.z as i64)],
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

fn read(c: &Chain, depth: usize, iterations: i32) -> Result<(f64, f64), String> {
    let mut alone = runner(c, 0)?;
    let (loop_fuel, _) = one_run(&mut alone, c, iterations)?;
    let mut alone_best = u64::MAX;
    for _ in 0..RUNS {
        alone_best = alone_best.min(one_run(&mut alone, c, iterations)?.1);
    }
    let mut r = runner(c, depth)?;
    let mut fuel = 0;
    let mut best = u64::MAX;
    for _ in 0..RUNS {
        let (f, ns) = one_run(&mut r, c, iterations)?;
        fuel = f;
        best = best.min(ns);
    }
    let levels = f64::from(iterations) * depth as f64;
    Ok(((best.saturating_sub(alone_best)) as f64 / levels, (fuel - loop_fuel) as f64 / levels))
}

#[test]
fn probe() {
    let only = std::env::var("PROBE_ONLY").ok();
    let chains: Vec<Chain> = scalar_float().into_iter().chain(integer()).chain(vector()).collect();
    println!("PROBE chains {} load {:.2}", chains.len(), load());
    for c in chains.iter().filter(|c| only.as_deref().is_none_or(|o| c.name.contains(o))) {
        for (depth, iterations) in [(16usize, 400_000i32), (64, 100_000)] {
            let before = load();
            let line = match read(c, depth, iterations) {
                Ok((ns, fuel)) => serde_json::json!({
                    "chain": c.name, "level": c.levels.join(" | "), "depth": depth,
                    "ns_level": ns, "fuel_level": fuel, "load": [before, load()]
                }),
                Err(e) => serde_json::json!({ "chain": c.name, "depth": depth, "error": e }),
            };
            println!("PROBE {line}");
        }
    }
    println!("PROBE done load {:.2}", load());
}
