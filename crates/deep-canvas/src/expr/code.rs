use std::sync::Arc;

use super::{
    call, decide, extrapolated, map1, map2, vec_of, Ease, Fun, Node, Op, Planted, Table, ARGS,
    MAX_DEPTH, MAX_TERMS, V,
};
use crate::ops;

type R = u32;

#[derive(Clone, Copy, Debug, PartialEq)]
enum Inst {
    Num(R, f64),
    Var(R, u32),
    Index(R, u8),
    Neg(R, R),
    Not(R, R),
    Bin(R, Op, R, R),
    BinK(R, Op, R, f64),
    KBin(R, Op, f64, R),
    If {
        dst: R,
        c: R,
        otherwise: u32,
        end: u32,
    },
    Then {
        dst: R,
        a: R,
        end: u32,
    },
    Else {
        dst: R,
        c: R,
        b: R,
    },
    Swizzle(R, R, [u8; 4], u8),
    Table(R, R, u32),
    Ease(R, R, u32),
    SumInit {
        acc: R,
        n: R,
        hi: R,
        depth: u8,
        product: bool,
        end: u32,
    },
    SumStep {
        acc: R,
        t: R,
        n: R,
        hi: R,
        depth: u8,
        product: bool,
        body: u32,
    },
    Call(R, Fun, [R; ARGS], u8),
}

#[derive(Clone, Debug, PartialEq)]
pub(super) struct Code {
    insts: Vec<Inst>,
    tables: Vec<Arc<Table>>,
    eases: Vec<Ease>,
    regs: usize,
    scalar: bool,
    looped: bool,
    planted: Option<Planted>,
}

const FEW: usize = 64;
const LANES: usize = 64;

fn with_regs<T: Copy, O>(n: usize, zero: T, f: impl FnOnce(&mut [T]) -> O) -> O {
    if n <= 8 {
        f(&mut [zero; 8][..n])
    } else if n <= FEW {
        f(&mut [zero; FEW][..n])
    } else {
        f(&mut vec![zero; n])
    }
}

pub(super) fn unary(f: Fun) -> Option<fn(f64) -> f64> {
    Some(match f {
        Fun::Abs => f64::abs,
        Fun::Floor => f64::floor,
        Fun::Ceil => f64::ceil,
        Fun::Round => f64::round,
        Fun::Fract => |x| x - x.floor(),
        Fun::Sqrt => ops::sqrt,
        Fun::Exp => ops::exp,
        Fun::Log => ops::log,
        Fun::Sin => ops::sin,
        Fun::Cos => ops::cos,
        Fun::Tan => ops::tan,
        Fun::Asin => ops::asin,
        Fun::Acos => ops::acos,
        Fun::Atan => ops::atan,
        Fun::Deg => ops::deg,
        Fun::Rad => ops::rad,
        Fun::Sinh => ops::sinh,
        Fun::Cosh => ops::cosh,
        Fun::Tanh => ops::tanh,
        Fun::Asinh => ops::asinh,
        Fun::Acosh => ops::acosh,
        Fun::Atanh => ops::atanh,
        Fun::Log2 => ops::log2,
        Fun::Log10 => ops::log10,
        Fun::Log1p => ops::log1p,
        Fun::Expm1 => ops::expm1,
        Fun::Cbrt => ops::cbrt,
        Fun::Sinc => ops::sinc,
        Fun::Erf => ops::erf,
        Fun::Erfc => ops::erfc,
        Fun::Gamma => ops::tgamma,
        Fun::Lgamma => ops::lgamma,
        Fun::Factorial => |n| super::iv::factorial(n).unwrap_or(f64::NAN),
        Fun::Sign => |x| {
            if x.is_nan() {
                f64::NAN
            } else if x > 0.0 {
                1.0
            } else if x < 0.0 {
                -1.0
            } else {
                0.0
            }
        },
        _ => return None,
    })
}

pub(super) fn least(x: f64, y: f64) -> f64 {
    if x.is_nan() || y.is_nan() {
        f64::NAN
    } else {
        f64::min(x, y)
    }
}

pub(super) fn most(x: f64, y: f64) -> f64 {
    if x.is_nan() || y.is_nan() {
        f64::NAN
    } else {
        f64::max(x, y)
    }
}

pub(super) fn binary(f: Fun) -> Option<fn(f64, f64) -> f64> {
    Some(match f {
        Fun::Min => least,
        Fun::Max => most,
        Fun::Mod => |x, y| x - y * (x / y).floor(),
        Fun::Pow => ops::pow,
        Fun::Atan2 => super::atan2,
        Fun::Hypot => ops::hypot,
        Fun::Binom => |n, k| super::iv::binom(n, k).unwrap_or(f64::NAN),
        _ => return None,
    })
}

fn scalar_safe(n: &Node) -> bool {
    match n {
        Node::Swizzle(..) => false,
        Node::Call(f, args) => {
            !matches!(
                f,
                Fun::Vec(_)
                    | Fun::Cross
                    | Fun::Normalize
                    | Fun::Cmul
                    | Fun::Cdiv
                    | Fun::Cexp
                    | Fun::Clog
                    | Fun::Cpow
                    | Fun::Csqrt
                    | Fun::Csin
                    | Fun::Ccos
                    | Fun::Conj
                    | Fun::Noise3
                    | Fun::CellsOut(3..)
            ) && args.iter().all(scalar_safe)
        }
        Node::Num(_) | Node::Var(_) | Node::Index(_) => true,
        Node::Neg(a) | Node::Not(a) | Node::Table(_, a) | Node::Ease(_, a) => scalar_safe(a),
        Node::Bin(_, a, b) => scalar_safe(a) && scalar_safe(b),
        Node::If(c, a, b) => scalar_safe(c) && scalar_safe(a) && scalar_safe(b),
        Node::Sum { a, b, term, .. } => scalar_safe(a) && scalar_safe(b) && scalar_safe(term),
    }
}

fn pow(x: f64, y: f64) -> f64 {
    if y == y.trunc() && y.abs() <= 1024.0 {
        ops::powi(x, y as i32)
    } else {
        ops::pow(x, y)
    }
}

#[inline(always)]
fn apply(op: Op, x: f64, y: f64) -> f64 {
    match op {
        Op::Add => x + y,
        Op::Sub => x - y,
        Op::Mul => x * y,
        Op::Div => x / y,
        Op::Rem => x % y,
        Op::Pow => pow(x, y),
        Op::Eq => decide(x, y, |x, y| x == y),
        Op::Ne => decide(x, y, |x, y| x != y),
        Op::Lt => decide(x, y, |x, y| x < y),
        Op::Le => decide(x, y, |x, y| x <= y),
        Op::Gt => decide(x, y, |x, y| x > y),
        Op::Ge => decide(x, y, |x, y| x >= y),
        Op::And => decide(x, y, |x, y| x != 0.0 && y != 0.0),
        Op::Or => decide(x, y, |x, y| x != 0.0 || y != 0.0),
    }
}

fn wide_bin(op: Op, a: V, b: V) -> V {
    match op {
        Op::Add => map2(a, b, |x, y| x + y),
        Op::Sub => map2(a, b, |x, y| x - y),
        Op::Mul => map2(a, b, |x, y| x * y),
        Op::Div => map2(a, b, |x, y| x / y),
        Op::Rem => map2(a, b, |x, y| x % y),
        Op::Pow => map2(a, b, pow),
        _ => V::S(apply(op, a.num(), b.num())),
    }
}

fn swizzled(v: V, s: &[u8]) -> V {
    let (n, c) = match v {
        V::S(x) => (1, [x, 0.0, 0.0, 0.0]),
        V::V(n, c) => (n, c),
    };
    if s.iter().any(|i| *i >= n) {
        return V::S(f64::NAN);
    }
    let mut out = [0.0; 4];
    for (slot, i) in out.iter_mut().zip(s) {
        *slot = c[*i as usize];
    }
    vec_of(&out[..s.len()])
}

struct Emit {
    code: Code,
}

impl Emit {
    fn at(&self) -> u32 {
        self.code.insts.len() as u32
    }

    fn push(&mut self, i: Inst) -> usize {
        self.code.insts.push(i);
        self.code.insts.len() - 1
    }

    fn reg(&mut self, r: usize) -> R {
        self.code.regs = self.code.regs.max(r + 1);
        r as R
    }

    fn node(&mut self, n: &Node, s: usize) -> R {
        let d = self.reg(s);
        match n {
            Node::Num(x) => {
                self.push(Inst::Num(d, *x));
            }
            Node::Var(i) => {
                self.push(Inst::Var(d, *i as u32));
            }
            Node::Index(k) => {
                self.push(Inst::Index(d, *k as u8));
            }
            Node::Neg(a) => {
                let a = self.node(a, s);
                self.push(Inst::Neg(d, a));
            }
            Node::Not(a) => {
                let a = self.node(a, s);
                self.push(Inst::Not(d, a));
            }
            Node::Bin(op, a, b) => match (&**a, &**b) {
                (_, Node::Num(k)) => {
                    let a = self.node(a, s);
                    self.push(Inst::BinK(d, *op, a, *k));
                }
                (Node::Num(k), _) => {
                    let b = self.node(b, s);
                    self.push(Inst::KBin(d, *op, *k, b));
                }
                _ => {
                    let a = self.node(a, s);
                    let b = self.node(b, s + 1);
                    self.push(Inst::Bin(d, *op, a, b));
                }
            },
            Node::If(c, a, b) => {
                let c = self.node(c, s + 1);
                let at_if = self.push(Inst::If {
                    dst: d,
                    c,
                    otherwise: 0,
                    end: 0,
                });
                let a = self.node(a, s + 2);
                let at_then = self.push(Inst::Then { dst: d, a, end: 0 });
                let otherwise = self.at();
                let b = self.node(b, s + 2);
                self.push(Inst::Else { dst: d, c, b });
                let end = self.at();
                self.code.insts[at_if] = Inst::If {
                    dst: d,
                    c,
                    otherwise,
                    end,
                };
                self.code.insts[at_then] = Inst::Then { dst: d, a, end };
            }
            Node::Swizzle(a, sw) => {
                let a = self.node(a, s);
                let mut c = [0u8; 4];
                for (slot, i) in c.iter_mut().zip(sw) {
                    *slot = *i;
                }
                self.push(Inst::Swizzle(d, a, c, sw.len() as u8));
            }
            Node::Table(t, x) => {
                let x = self.node(x, s);
                self.code.tables.push(Arc::clone(t));
                let k = self.code.tables.len() as u32 - 1;
                self.push(Inst::Table(d, x, k));
            }
            Node::Ease(e, x) => {
                let x = self.node(x, s);
                self.code.eases.push(e.clone());
                let k = self.code.eases.len() as u32 - 1;
                self.push(Inst::Ease(d, x, k));
            }
            Node::Sum {
                product,
                depth,
                a,
                b,
                term,
            } => {
                self.code.looped = true;
                let n = self.node(a, s + 1);
                let hi = self.node(b, s + 2);
                let (depth, product) = (*depth as u8, *product);
                let at_init = self.push(Inst::SumInit {
                    acc: d,
                    n,
                    hi,
                    depth,
                    product,
                    end: 0,
                });
                let body = self.at();
                let t = self.node(term, s + 3);
                self.push(Inst::SumStep {
                    acc: d,
                    t,
                    n,
                    hi,
                    depth,
                    product,
                    body,
                });
                let end = self.at();
                self.code.insts[at_init] = Inst::SumInit {
                    acc: d,
                    n,
                    hi,
                    depth,
                    product,
                    end,
                };
            }
            Node::Call(f, args) => {
                let mut regs = [0; ARGS];
                for (k, (slot, a)) in regs.iter_mut().zip(args).enumerate() {
                    *slot = self.node(a, s + k);
                }
                self.push(Inst::Call(d, *f, regs, args.len() as u8));
            }
        }
        d
    }
}

impl Code {
    pub(super) fn of(root: &Node, planted: Option<Planted>) -> Code {
        let mut e = Emit {
            code: Code {
                insts: Vec::new(),
                tables: Vec::new(),
                eases: Vec::new(),
                regs: 0,
                scalar: scalar_safe(root),
                looped: false,
                planted,
            },
        };
        e.node(root, 0);
        e.code
    }

    pub(super) fn eval(&self, vars: &[V]) -> V {
        if self.scalar && vars.len() <= FEW && vars.iter().all(|v| matches!(v, V::S(_))) {
            let mut few = [0.0; FEW];
            for (slot, v) in few.iter_mut().zip(vars) {
                *slot = v.num();
            }
            return V::S(self.eval_num(&few[..vars.len()]));
        }
        with_regs(self.regs, V::S(0.0), |r| {
            self.run_wide(vars, r);
            r[0]
        })
    }

    pub(super) fn eval_num(&self, vars: &[f64]) -> f64 {
        if self.scalar {
            return with_regs(self.regs, 0.0, |r| {
                self.run_scalar(vars, r);
                r[0]
            });
        }
        let wide = |v: &[V]| self.eval(v).num();
        if vars.len() <= 8 {
            let mut few = [V::S(0.0); 8];
            for (slot, x) in few.iter_mut().zip(vars) {
                *slot = V::S(*x);
            }
            return wide(&few[..vars.len()]);
        }
        wide(&vars.iter().map(|x| V::S(*x)).collect::<Vec<_>>())
    }

    fn table(&self, k: u32, v: f64) -> f64 {
        let t = &self.tables[k as usize];
        if self.planted == Some(Planted::TableExtrapolates) {
            extrapolated(t, v)
        } else {
            t.at(v)
        }
    }

    fn run_scalar(&self, vars: &[f64], r: &mut [f64]) {
        let mut idx = [0.0; MAX_DEPTH];
        let insts = &self.insts[..];
        let mut pc = 0;
        while let Some(inst) = insts.get(pc) {
            pc += 1;
            match *inst {
                Inst::Num(d, x) => r[d as usize] = x,
                Inst::Var(d, i) => {
                    r[d as usize] = vars.get(i as usize).copied().unwrap_or(f64::NAN);
                }
                Inst::Index(d, k) => r[d as usize] = idx[k as usize],
                Inst::Neg(d, a) => r[d as usize] = -r[a as usize],
                Inst::Not(d, a) => r[d as usize] = decide(r[a as usize], 0.0, |v, _| v == 0.0),
                Inst::Bin(d, op, a, b) => r[d as usize] = apply(op, r[a as usize], r[b as usize]),
                Inst::BinK(d, op, a, k) => r[d as usize] = apply(op, r[a as usize], k),
                Inst::KBin(d, op, k, b) => r[d as usize] = apply(op, k, r[b as usize]),
                Inst::If {
                    dst,
                    c,
                    otherwise,
                    end,
                } => {
                    let c = r[c as usize];
                    if c.is_nan() {
                        r[dst as usize] = f64::NAN;
                        pc = end as usize;
                    } else if c == 0.0 {
                        pc = otherwise as usize;
                    }
                }
                Inst::Then { dst, a, end } => {
                    r[dst as usize] = r[a as usize];
                    pc = end as usize;
                }
                Inst::Else { dst, b, .. } => r[dst as usize] = r[b as usize],
                Inst::Swizzle(d, ..) => r[d as usize] = f64::NAN,
                Inst::Table(d, x, k) => r[d as usize] = self.table(k, r[x as usize]),
                Inst::Ease(d, x, k) => r[d as usize] = self.eases[k as usize].at(r[x as usize]),
                Inst::SumInit {
                    acc,
                    n,
                    hi,
                    depth,
                    product,
                    end,
                } => {
                    let (lo, top) = (r[n as usize].ceil(), r[hi as usize].floor());
                    r[acc as usize] = if product { 1.0 } else { 0.0 };
                    r[n as usize] = 0.0;
                    r[hi as usize] = top;
                    if lo <= top {
                        idx[depth as usize] = lo;
                    } else {
                        pc = end as usize;
                    }
                }
                Inst::SumStep {
                    acc,
                    t,
                    n,
                    hi,
                    depth,
                    product,
                    body,
                } => {
                    let t = r[t as usize];
                    let x = r[acc as usize];
                    r[acc as usize] = if product { x * t } else { x + t };
                    r[n as usize] += 1.0;
                    let k = idx[depth as usize] + 1.0;
                    if k <= r[hi as usize] && r[n as usize] < MAX_TERMS {
                        idx[depth as usize] = k;
                        pc = body as usize;
                    }
                }
                Inst::Call(d, f, a, n) => {
                    r[d as usize] = scalar_call(f, &a[..n as usize], r);
                }
            }
        }
    }

    fn run_wide(&self, vars: &[V], r: &mut [V]) {
        let mut idx = [0.0; MAX_DEPTH];
        let insts = &self.insts[..];
        let mut pc = 0;
        while let Some(inst) = insts.get(pc) {
            pc += 1;
            match *inst {
                Inst::Num(d, x) => r[d as usize] = V::S(x),
                Inst::Var(d, i) => {
                    r[d as usize] = vars.get(i as usize).copied().unwrap_or(V::S(f64::NAN));
                }
                Inst::Index(d, k) => r[d as usize] = V::S(idx[k as usize]),
                Inst::Neg(d, a) => r[d as usize] = map1(r[a as usize], |x| -x),
                Inst::Not(d, a) => {
                    r[d as usize] = V::S(decide(r[a as usize].num(), 0.0, |v, _| v == 0.0));
                }
                Inst::Bin(d, op, a, b) => {
                    r[d as usize] = wide_bin(op, r[a as usize], r[b as usize])
                }
                Inst::BinK(d, op, a, k) => r[d as usize] = wide_bin(op, r[a as usize], V::S(k)),
                Inst::KBin(d, op, k, b) => r[d as usize] = wide_bin(op, V::S(k), r[b as usize]),
                Inst::If {
                    dst,
                    c,
                    otherwise,
                    end,
                } => {
                    let c = r[c as usize].num();
                    if c.is_nan() {
                        r[dst as usize] = V::S(f64::NAN);
                        pc = end as usize;
                    } else if c == 0.0 {
                        pc = otherwise as usize;
                    }
                }
                Inst::Then { dst, a, end } => {
                    r[dst as usize] = r[a as usize];
                    pc = end as usize;
                }
                Inst::Else { dst, b, .. } => r[dst as usize] = r[b as usize],
                Inst::Swizzle(d, a, s, n) => {
                    r[d as usize] = swizzled(r[a as usize], &s[..n as usize]);
                }
                Inst::Table(d, x, k) => r[d as usize] = map1(r[x as usize], |v| self.table(k, v)),
                Inst::Ease(d, x, k) => {
                    let e = &self.eases[k as usize];
                    r[d as usize] = map1(r[x as usize], |v| e.at(v));
                }
                Inst::SumInit {
                    acc,
                    n,
                    hi,
                    depth,
                    product,
                    end,
                } => {
                    let (lo, top) = (r[n as usize].num().ceil(), r[hi as usize].num().floor());
                    r[acc as usize] = V::S(if product { 1.0 } else { 0.0 });
                    r[n as usize] = V::S(0.0);
                    r[hi as usize] = V::S(top);
                    if lo <= top {
                        idx[depth as usize] = lo;
                    } else {
                        pc = end as usize;
                    }
                }
                Inst::SumStep {
                    acc,
                    t,
                    n,
                    hi,
                    depth,
                    product,
                    body,
                } => {
                    let (x, t) = (r[acc as usize], r[t as usize]);
                    r[acc as usize] = if product {
                        map2(x, t, |x, y| x * y)
                    } else {
                        map2(x, t, |x, y| x + y)
                    };
                    let count = r[n as usize].num() + 1.0;
                    r[n as usize] = V::S(count);
                    let k = idx[depth as usize] + 1.0;
                    if k <= r[hi as usize].num() && count < MAX_TERMS {
                        idx[depth as usize] = k;
                        pc = body as usize;
                    }
                }
                Inst::Call(d, f, a, n) => {
                    let mut v = [V::S(0.0); ARGS];
                    for (slot, k) in v.iter_mut().zip(&a[..n as usize]) {
                        *slot = r[*k as usize];
                    }
                    r[d as usize] = call(f, &v[..n as usize]);
                }
            }
        }
    }

    pub(super) fn eval_batch(&self, vars: &[&[f64]], out: &mut [f64]) {
        if !self.scalar || self.looped {
            let mut v = vec![0.0; vars.len()];
            for (i, o) in out.iter_mut().enumerate() {
                for (slot, col) in v.iter_mut().zip(vars) {
                    *slot = col.get(i).copied().unwrap_or(f64::NAN);
                }
                *o = self.eval_num(&v);
            }
            return;
        }
        let mut r = vec![0.0; self.regs.max(1) * LANES];
        let mut start = 0;
        while start < out.len() {
            let m = (out.len() - start).min(LANES);
            self.run_lanes(vars, start, m, &mut r);
            out[start..start + m].copy_from_slice(&r[..m]);
            start += m;
        }
    }

    fn run_lanes(&self, vars: &[&[f64]], start: usize, m: usize, r: &mut [f64]) {
        let at = |k: R| k as usize * LANES;
        for inst in &self.insts {
            match *inst {
                Inst::Num(d, x) => r[at(d)..at(d) + m].fill(x),
                Inst::Var(d, i) => {
                    let o = &mut r[at(d)..at(d) + m];
                    match vars.get(i as usize).and_then(|c| c.get(start..start + m)) {
                        Some(col) => o.copy_from_slice(col),
                        None => {
                            for (k, slot) in o.iter_mut().enumerate() {
                                *slot = vars
                                    .get(i as usize)
                                    .and_then(|c| c.get(start + k))
                                    .copied()
                                    .unwrap_or(f64::NAN);
                            }
                        }
                    }
                }
                Inst::Index(d, _) | Inst::Swizzle(d, ..) => r[at(d)..at(d) + m].fill(f64::NAN),
                Inst::Neg(d, a) => lanes1(r, d, a, m, |x| -x),
                Inst::Not(d, a) => lanes1(r, d, a, m, |x| decide(x, 0.0, |v, _| v == 0.0)),
                Inst::Bin(d, op, a, b) => match op {
                    Op::Add => lanes2(r, d, a, b, m, |x, y| x + y),
                    Op::Sub => lanes2(r, d, a, b, m, |x, y| x - y),
                    Op::Mul => lanes2(r, d, a, b, m, |x, y| x * y),
                    Op::Div => lanes2(r, d, a, b, m, |x, y| x / y),
                    _ => lanes2(r, d, a, b, m, |x, y| apply(op, x, y)),
                },
                Inst::BinK(d, op, a, k) => match op {
                    Op::Add => lanes1(r, d, a, m, |x| x + k),
                    Op::Sub => lanes1(r, d, a, m, |x| x - k),
                    Op::Mul => lanes1(r, d, a, m, |x| x * k),
                    Op::Div => lanes1(r, d, a, m, |x| x / k),
                    _ => lanes1(r, d, a, m, |x| apply(op, x, k)),
                },
                Inst::KBin(d, op, k, b) => match op {
                    Op::Add => lanes1(r, d, b, m, |y| k + y),
                    Op::Sub => lanes1(r, d, b, m, |y| k - y),
                    Op::Mul => lanes1(r, d, b, m, |y| k * y),
                    Op::Div => lanes1(r, d, b, m, |y| k / y),
                    _ => lanes1(r, d, b, m, |y| apply(op, k, y)),
                },
                Inst::If { .. } => {}
                Inst::Then { dst, a, .. } => lanes1(r, dst, a, m, |x| x),
                Inst::Else { dst, c, b } => {
                    let (cs, bs) = (block(r, c), block(r, b));
                    let o = &mut r[at(dst)..at(dst) + LANES];
                    for k in 0..m {
                        let c = cs[k];
                        o[k] = if c.is_nan() {
                            f64::NAN
                        } else if c == 0.0 {
                            bs[k]
                        } else {
                            o[k]
                        };
                    }
                }
                Inst::Table(d, x, k) => lanes1(r, d, x, m, |v| self.table(k, v)),
                Inst::Ease(d, x, k) => {
                    let e = &self.eases[k as usize];
                    lanes1(r, d, x, m, |v| e.at(v));
                }
                Inst::SumInit { .. } | Inst::SumStep { .. } => {}
                Inst::Call(d, Fun::Clamp, a, 3) => {
                    lanes2(r, d, a[0], a[1], m, most);
                    lanes2(r, d, d, a[2], m, least);
                }
                Inst::Call(d, f, a, n) => match (unary(f), binary(f), n) {
                    (Some(g), _, 1) => lanes1(r, d, a[0], m, g),
                    (_, Some(g), 2) => lanes2(r, d, a[0], a[1], m, g),
                    _ => {
                        let args: Vec<[f64; LANES]> =
                            a[..n as usize].iter().map(|k| block(r, *k)).collect();
                        let o = &mut r[at(d)..at(d) + LANES];
                        let mut v = [V::S(0.0); ARGS];
                        for (k, slot) in o.iter_mut().enumerate().take(m) {
                            for (s, col) in v.iter_mut().zip(&args) {
                                *s = V::S(col[k]);
                            }
                            *slot = call(f, &v[..n as usize]).num();
                        }
                    }
                },
            }
        }
    }
}

fn scalar_call(f: Fun, a: &[R], r: &[f64]) -> f64 {
    let at = |k: usize| r[a[k] as usize];
    match (f, a.len(), unary(f), binary(f)) {
        (Fun::Clamp, 3, ..) => least(most(at(0), at(1)), at(2)),
        (_, 1, Some(g), _) => g(at(0)),
        (_, 2, _, Some(g)) => g(at(0), at(1)),
        _ => {
            let mut v = [V::S(0.0); ARGS];
            for (slot, k) in v.iter_mut().zip(a) {
                *slot = V::S(r[*k as usize]);
            }
            call(f, &v[..a.len()]).num()
        }
    }
}

fn block(r: &[f64], k: R) -> [f64; LANES] {
    let mut out = [0.0; LANES];
    out.copy_from_slice(&r[k as usize * LANES..(k as usize + 1) * LANES]);
    out
}

fn lanes1(r: &mut [f64], d: R, a: R, m: usize, f: impl Fn(f64) -> f64) {
    let x = block(r, a);
    let o = &mut r[d as usize * LANES..(d as usize + 1) * LANES];
    for (slot, x) in o.iter_mut().zip(&x).take(m) {
        *slot = f(*x);
    }
}

fn lanes2(r: &mut [f64], d: R, a: R, b: R, m: usize, f: impl Fn(f64, f64) -> f64) {
    let (x, y) = (block(r, a), block(r, b));
    let o = &mut r[d as usize * LANES..(d as usize + 1) * LANES];
    for ((slot, x), y) in o.iter_mut().zip(&x).zip(&y).take(m) {
        *slot = f(*x, *y);
    }
}
