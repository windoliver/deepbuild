use std::io::Write;
use std::time::Instant;

use deep_canvas::expr::{Expr, Nothing, Planted, Resolve, Scope};
use deep_canvas::interval::Iv;

const CAP: usize = 512;

fn resolver() -> Box<dyn Resolve> {
    match std::env::var("DEEP_4393_PROBE_PLANT").ok().as_deref().and_then(Planted::named) {
        Some(planted) => Box::new(Scope { planted: Some(planted), ..Scope::default() }),
        None => Box::new(Nothing),
    }
}

fn bits(x: f64) -> String {
    if x.is_nan() {
        "nan".into()
    } else {
        format!("{:016x}", x.to_bits())
    }
}

struct Seeded(u64);

impl Seeded {
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        ((self.0 >> 11) as f64) / ((1u64 << 53) as f64)
    }
    fn within(&mut self, lo: f64, hi: f64) -> f64 {
        lo + (hi - lo) * self.next()
    }
}

fn by_name(expr: &Expr, values: &[f64; 3]) -> Vec<f64> {
    expr.vars
        .iter()
        .map(|name| match name.as_str() {
            "x" => values[0],
            "y" => values[1],
            _ => values[2],
        })
        .collect()
}

#[cfg(feature = "batch")]
fn batch_line(expr: &Expr, points: &[[f64; 3]]) -> String {
    let columns: Vec<Vec<f64>> = expr
        .vars
        .iter()
        .map(|name| {
            let k = match name.as_str() {
                "x" => 0,
                "y" => 1,
                _ => 2,
            };
            points.iter().map(|p| p[k]).collect()
        })
        .collect();
    let slices: Vec<&[f64]> = columns.iter().map(Vec::as_slice).collect();
    let mut out = vec![0.0; points.len()];
    expr.eval_batch(&slices, &mut out);
    out.iter().map(|v| bits(*v)).collect::<Vec<_>>().join(" ")
}

#[cfg(not(feature = "batch"))]
fn batch_line(_: &Expr, _: &[[f64; 3]]) -> String {
    "absent".into()
}

fn cases(path: &str) {
    let text = std::fs::read_to_string(path).expect("the cases file reads");
    let resolve = resolver();
    let mut out = std::io::BufWriter::new(std::io::stdout().lock());
    for (i, line) in text.lines().enumerate() {
        let mut seed = Seeded(0x4393_0000 + i as u64);
        match Expr::compile(line, resolve.as_ref(), CAP) {
            Err(refusal) => writeln!(out, "{i} refused {:?}", refusal.why).unwrap(),
            Ok(expr) => {
                let points: Vec<[f64; 3]> = (0..4)
                    .map(|_| [seed.within(-4.0, 4.0), seed.within(-4.0, 4.0), seed.within(-4.0, 4.0)])
                    .collect();
                let scalar: Vec<String> = points.iter().map(|p| bits(expr.eval_num(&by_name(&expr, p)))).collect();
                let mut bounds = Vec::new();
                for _ in 0..2 {
                    let lo = [seed.within(-4.0, 3.0), seed.within(-4.0, 3.0), seed.within(-4.0, 3.0)];
                    let wide = [seed.within(0.0, 1.0), seed.within(0.0, 1.0), seed.within(0.0, 1.0)];
                    let box_: Vec<Iv> = expr
                        .vars
                        .iter()
                        .map(|name| {
                            let k = match name.as_str() {
                                "x" => 0,
                                "y" => 1,
                                _ => 2,
                            };
                            Iv::new(lo[k], lo[k] + wide[k])
                        })
                        .collect();
                    let b = expr.bound_num(&box_);
                    bounds.push(format!("{},{}", bits(b.lo), bits(b.hi)));
                }
                writeln!(out, "{i} P {} B {} Q {}", scalar.join(" "), bounds.join(" "), batch_line(&expr, &points)).unwrap();
            }
        }
    }
}

fn columns(n: usize) -> [Vec<f64>; 3] {
    let mut seed = Seeded(4393);
    let mut cols = [Vec::with_capacity(n), Vec::with_capacity(n), Vec::with_capacity(n)];
    for _ in 0..n {
        for c in cols.iter_mut() {
            c.push(seed.within(-2.0, 2.0));
        }
    }
    cols
}

fn fields(path: &str) -> Vec<Expr> {
    let resolve = resolver();
    std::fs::read_to_string(path)
        .expect("the fields file reads")
        .lines()
        .map(|line| Expr::compile(line, resolve.as_ref(), CAP).expect("each field compiles"))
        .collect()
}

fn scalar_values(exprs: &[Expr], cols: &[Vec<f64>; 3], out: &mut [f64]) {
    let n = cols[0].len();
    for (e, expr) in exprs.iter().enumerate() {
        for v in 0..n {
            let p = [cols[0][v], cols[1][v], cols[2][v]];
            out[e * n + v] = expr.eval_num(&by_name(expr, &p));
        }
    }
}

#[cfg(feature = "batch")]
fn batch_values(exprs: &[Expr], cols: &[Vec<f64>; 3], out: &mut [f64]) {
    let n = cols[0].len();
    for (e, expr) in exprs.iter().enumerate() {
        let slices: Vec<&[f64]> = expr
            .vars
            .iter()
            .map(|name| match name.as_str() {
                "x" => cols[0].as_slice(),
                "y" => cols[1].as_slice(),
                _ => cols[2].as_slice(),
            })
            .collect();
        expr.eval_batch(&slices, &mut out[e * n..(e + 1) * n]);
    }
}

#[cfg(not(feature = "batch"))]
fn batch_values(exprs: &[Expr], cols: &[Vec<f64>; 3], out: &mut [f64]) {
    scalar_values(exprs, cols, out)
}

fn digest(values: &[f64]) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for v in values {
        for b in bits(*v).bytes() {
            h ^= b as u64;
            h = h.wrapping_mul(0x100000001b3);
        }
    }
    format!("{h:016x}")
}

fn timed(mode: &str, path: &str, n: usize, rounds: usize) {
    let exprs = fields(path);
    let cols = columns(n);
    let mut out = vec![0.0; exprs.len() * n];
    let mut each = Vec::with_capacity(rounds);
    for _ in 0..=rounds {
        let started = Instant::now();
        match mode {
            "scalar" => scalar_values(&exprs, &cols, &mut out),
            _ => batch_values(&exprs, &cols, &mut out),
        }
        each.push(started.elapsed().as_nanos() as f64);
    }
    each.remove(0);
    each.sort_by(f64::total_cmp);
    let p50 = each[each.len() / 2];
    println!("{{\"mode\":\"{mode}\",\"vertices\":{n},\"fields\":{},\"p50_ns\":{p50},\"digest\":\"{}\",\"bytes\":{}}}", exprs.len(), digest(&out), out.len() * 8);
}

fn values(path: &str, n: usize) {
    let exprs = fields(path);
    let cols = columns(n);
    let mut out = vec![0.0; exprs.len() * n];
    batch_values(&exprs, &cols, &mut out);
    let mut stdout = std::io::BufWriter::new(std::io::stdout().lock());
    for v in &out {
        stdout.write_all(&v.to_le_bytes()).unwrap();
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.iter().map(String::as_str).collect::<Vec<_>>().as_slice() {
        ["cases", path] => cases(path),
        ["time", mode, path, n, rounds] => timed(mode, path, n.parse().unwrap(), rounds.parse().unwrap()),
        ["values", path, n] => values(path, n.parse().unwrap()),
        _ => {
            eprintln!("usage: probe cases <file> | time <scalar|batch> <fields> <n> <rounds> | values <fields> <n>");
            std::process::exit(2);
        }
    }
}
