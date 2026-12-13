use std::collections::HashMap;
use std::fmt::Write as _;

use wast::core::{
    ExportKind, FuncKind, ModuleField, ModuleKind, NanPattern, V128Pattern, WastArgCore,
    WastRetCore,
};
use wast::parser::{self, ParseBuffer};
use wast::token::{Index, Span};
use wast::{QuoteWat, Wast, WastArg, WastDirective, WastExecute, WastInvoke, WastRet, Wat};

const SLOT: usize = 16;

struct Instance {
    head: String,
    functions: HashMap<String, u32>,
    has_memory: bool,
    memory_exported: bool,
}

struct Check {
    at: usize,
    width: usize,
    exact: Option<String>,
    nan: Option<&'static str>,
}

fn fail(at: &str, why: impl std::fmt::Display) -> ! {
    eprintln!("{at}: {why}");
    std::process::exit(1)
}

fn base64(bytes: &[u8]) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::new();
    for chunk in bytes.chunks(3) {
        let n = (u32::from(chunk[0]) << 16)
            | (u32::from(*chunk.get(1).unwrap_or(&0)) << 8)
            | u32::from(*chunk.get(2).unwrap_or(&0));
        for i in 0..4 {
            if i <= chunk.len() {
                out.push(ALPHABET[(n >> (18 - 6 * i) & 63) as usize] as char);
            } else {
                out.push('=');
            }
        }
    }
    out
}

fn hex_le(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn closing_paren(text: &str, open: usize) -> usize {
    let b = text.as_bytes();
    let mut depth = 0i32;
    let mut i = open;
    while i < b.len() {
        match b[i] {
            b'"' => {
                i += 1;
                while i < b.len() && b[i] != b'"' {
                    if b[i] == b'\\' {
                        i += 1;
                    }
                    i += 1;
                }
            }
            b';' if b.get(i + 1) == Some(&b';') => {
                while i < b.len() && b[i] != b'\n' {
                    i += 1;
                }
            }
            b'(' if b.get(i + 1) == Some(&b';') => {
                let mut nest = 1;
                i += 2;
                while i < b.len() && nest > 0 {
                    if b[i] == b'(' && b.get(i + 1) == Some(&b';') {
                        nest += 1;
                        i += 1;
                    } else if b[i] == b';' && b.get(i + 1) == Some(&b')') {
                        nest -= 1;
                        i += 1;
                    }
                    i += 1;
                }
                continue;
            }
            b'(' => depth += 1,
            b')' => {
                depth -= 1;
                if depth == 0 {
                    return i;
                }
            }
            _ => {}
        }
        i += 1;
    }
    fail("module", "no closing paren")
}

fn instance_of(text: &str, span: Span, fields: &[ModuleField], at: &str) -> Instance {
    let open = text[..span.offset()].rfind('(').unwrap_or_else(|| fail(at, "no module paren"));
    let close = closing_paren(text, open);
    let mut functions = HashMap::new();
    let mut ids = HashMap::new();
    let mut has_memory = false;
    let mut memory_exported = false;
    let mut next = 0u32;
    for field in fields {
        match field {
            ModuleField::Import(_) => fail(at, "a module with imports"),
            ModuleField::Func(f) => {
                if let FuncKind::Import(..) = f.kind {
                    fail(at, "a module with imports");
                }
                for name in &f.exports.names {
                    functions.insert((*name).to_string(), next);
                }
                if let Some(id) = f.id {
                    ids.insert(id.name().to_string(), next);
                }
                next += 1;
            }
            ModuleField::Memory(m) => {
                has_memory = true;
                memory_exported |= m.exports.names.contains(&"memory");
            }
            _ => {}
        }
    }
    for field in fields {
        if let ModuleField::Export(e) = field {
            match e.kind {
                ExportKind::Func => {
                    let index = match e.item {
                        Index::Num(n, _) => n,
                        Index::Id(id) => *ids.get(id.name()).unwrap_or_else(|| fail(at, "an export of an unknown function")),
                    };
                    functions.insert(e.name.to_string(), index);
                }
                ExportKind::Memory => memory_exported |= e.name == "memory",
                _ => {}
            }
        }
    }
    Instance { head: text[open..close].to_string(), functions, has_memory, memory_exported }
}

fn f32_text(bits: u32) -> String {
    let v = f32::from_bits(bits);
    let sign = if bits >> 31 == 1 { "-" } else { "" };
    if v.is_nan() {
        format!("{sign}nan:0x{:x}", bits & 0x7f_ffff)
    } else if v.is_infinite() {
        format!("{sign}inf")
    } else {
        format!("{v:?}")
    }
}

fn f64_text(bits: u64) -> String {
    let v = f64::from_bits(bits);
    let sign = if bits >> 63 == 1 { "-" } else { "" };
    if v.is_nan() {
        format!("{sign}nan:0x{:x}", bits & 0xf_ffff_ffff_ffff)
    } else if v.is_infinite() {
        format!("{sign}inf")
    } else {
        format!("{v:?}")
    }
}

fn arg_text(arg: &WastArg, at: &str) -> String {
    match arg {
        WastArg::Core(WastArgCore::I32(x)) => format!("(i32.const {x})"),
        WastArg::Core(WastArgCore::I64(x)) => format!("(i64.const {x})"),
        WastArg::Core(WastArgCore::F32(x)) => format!("(f32.const {})", f32_text(x.bits)),
        WastArg::Core(WastArgCore::F64(x)) => format!("(f64.const {})", f64_text(x.bits)),
        WastArg::Core(WastArgCore::V128(c)) => {
            let lanes: Vec<String> = c.to_le_bytes().iter().map(u8::to_string).collect();
            format!("(v128.const i8x16 {})", lanes.join(" "))
        }
        _ => fail(at, "an argument that is not a number or a v128"),
    }
}

fn float_checks<T: Copy>(lanes: &[NanPattern<T>], width: usize, base: usize, bits: impl Fn(T) -> Vec<u8>, out: &mut Vec<Check>) {
    for (i, lane) in lanes.iter().enumerate() {
        let at = base + i * width;
        out.push(match lane {
            NanPattern::CanonicalNan => Check { at, width, exact: None, nan: Some("canonical") },
            NanPattern::ArithmeticNan => Check { at, width, exact: None, nan: Some("arithmetic") },
            NanPattern::Value(v) => Check { at, width, exact: Some(hex_le(&bits(*v))), nan: None },
        });
    }
}

fn store_and_checks(ret: &WastRet, slot: usize, local: &str, at: &str, checks: &mut Vec<Check>) -> (String, String) {
    let base = slot * SLOT;
    let exact = |bytes: Vec<u8>| Check { at: base, width: bytes.len(), exact: Some(hex_le(&bytes)), nan: None };
    let WastRet::Core(core) = ret else { fail(at, "a result that is not a number or a v128") };
    let (ty, store) = match core {
        WastRetCore::I32(x) => {
            checks.push(exact(x.to_le_bytes().to_vec()));
            ("i32", "i32.store")
        }
        WastRetCore::I64(x) => {
            checks.push(exact(x.to_le_bytes().to_vec()));
            ("i64", "i64.store")
        }
        WastRetCore::F32(p) => {
            float_checks(std::slice::from_ref(p), 4, base, |v: wast::token::F32| v.bits.to_le_bytes().to_vec(), checks);
            ("f32", "f32.store")
        }
        WastRetCore::F64(p) => {
            float_checks(std::slice::from_ref(p), 8, base, |v: wast::token::F64| v.bits.to_le_bytes().to_vec(), checks);
            ("f64", "f64.store")
        }
        WastRetCore::V128(p) => {
            match p {
                V128Pattern::I8x16(l) => checks.push(exact(l.iter().flat_map(|x| x.to_le_bytes()).collect())),
                V128Pattern::I16x8(l) => checks.push(exact(l.iter().flat_map(|x| x.to_le_bytes()).collect())),
                V128Pattern::I32x4(l) => checks.push(exact(l.iter().flat_map(|x| x.to_le_bytes()).collect())),
                V128Pattern::I64x2(l) => checks.push(exact(l.iter().flat_map(|x| x.to_le_bytes()).collect())),
                V128Pattern::F32x4(l) => float_checks(l, 4, base, |v: wast::token::F32| v.bits.to_le_bytes().to_vec(), checks),
                V128Pattern::F64x2(l) => float_checks(l, 8, base, |v: wast::token::F64| v.bits.to_le_bytes().to_vec(), checks),
            }
            ("v128", "v128.store")
        }
        _ => fail(at, "a result that is not a number or a v128"),
    };
    (
        format!("(local {local} {ty})"),
        format!("({store} offset={base} (i32.const 0) (local.get {local}))"),
    )
}

fn provider(inst: &Instance, invoke: &WastInvoke, results: &[WastRet], at: &str, checks: &mut Vec<Check>) -> Vec<u8> {
    let index = *inst.functions.get(invoke.name).unwrap_or_else(|| fail(at, format!("no export {}", invoke.name)));
    let mut locals = String::new();
    let mut stores = String::new();
    let mut sets = String::new();
    for (i, ret) in results.iter().enumerate() {
        let local = format!("$r{i}");
        let (decl, store) = store_and_checks(ret, i, &local, at, checks);
        locals.push_str(&decl);
        stores.push_str(&store);
    }
    for i in (0..results.len()).rev() {
        let _ = write!(sets, "(local.set $r{i})");
    }
    let args: String = invoke.args.iter().map(|a| arg_text(a, at)).collect();
    let mut text = inst.head.clone();
    if !inst.has_memory {
        text.push_str("(memory (export \"memory\") 1 1)");
    } else if !inst.memory_exported {
        text.push_str("(export \"memory\" (memory 0))");
    }
    text.push_str("(global (export \"params_at\") i32 (i32.const 0))(global (export \"assets_at\") i32 (i32.const 0))(global (export \"out_at\") i32 (i32.const 0))");
    let _ = write!(text, "(func (export \"gen\") (param i64) (result i32) {locals} {args} (call {index}) {sets} {stores} (i32.const 0)))");
    let buf = ParseBuffer::new(&text).unwrap_or_else(|e| fail(at, e));
    let mut wat: Wat = parser::parse(&buf).unwrap_or_else(|e| fail(at, format!("{e}\n{text}")));
    let bytes = wat.encode().unwrap_or_else(|e| fail(at, e));
    memory_held_at_its_minimum(&bytes, at)
}

fn leb(bytes: &[u8], at: &mut usize) -> u64 {
    let mut n = 0u64;
    let mut shift = 0;
    loop {
        let b = bytes[*at];
        *at += 1;
        n |= u64::from(b & 0x7f) << shift;
        shift += 7;
        if b & 0x80 == 0 {
            return n;
        }
    }
}

fn put_leb(out: &mut Vec<u8>, mut n: u64) {
    loop {
        let b = (n & 0x7f) as u8;
        n >>= 7;
        if n == 0 {
            out.push(b);
            return;
        }
        out.push(b | 0x80);
    }
}

fn memory_held_at_its_minimum(bytes: &[u8], at: &str) -> Vec<u8> {
    let mut out = bytes[..8].to_vec();
    let mut i = 8;
    while i < bytes.len() {
        let id = bytes[i];
        i += 1;
        let size = leb(bytes, &mut i) as usize;
        let body = &bytes[i..i + size];
        i += size;
        if id != 5 {
            out.push(id);
            put_leb(&mut out, size as u64);
            out.extend_from_slice(body);
            continue;
        }
        let mut j = 0;
        let count = leb(body, &mut j);
        let mut section = Vec::new();
        put_leb(&mut section, count);
        for _ in 0..count {
            let flags = body[j];
            j += 1;
            if flags > 1 {
                fail(at, "a shared or 64-bit memory");
            }
            let min = leb(body, &mut j);
            if flags == 1 {
                leb(body, &mut j);
            }
            section.push(1);
            put_leb(&mut section, min);
            put_leb(&mut section, min);
        }
        out.push(5);
        put_leb(&mut out, section.len() as u64);
        out.extend_from_slice(&section);
    }
    out
}

fn json_string(s: &str) -> String {
    let mut out = String::from("\"");
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if (c as u32) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

fn main() {
    let path = std::env::args().nth(1).unwrap_or_else(|| fail("usage", "acceptance-3977-wast <file.wast>"));
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| fail(&path, e));
    let file = std::path::Path::new(&path).file_name().and_then(|f| f.to_str()).unwrap_or(&path).to_string();
    let buf = ParseBuffer::new(&text).unwrap_or_else(|e| fail(&path, e));
    let wast: Wast = parser::parse(&buf).unwrap_or_else(|e| fail(&path, e));
    let mut current: Option<Instance> = None;
    let mut named: HashMap<String, usize> = HashMap::new();
    let mut instances: Vec<Instance> = Vec::new();
    for directive in &wast.directives {
        let (line, _) = directive.span().linecol_in(&text);
        let at = format!("{file}:{}", line + 1);
        let (exec, results, trap) = match directive {
            WastDirective::Module(QuoteWat::Wat(Wat::Module(m))) => {
                let ModuleKind::Text(fields) = &m.kind else { fail(&at, "a binary module") };
                if let Some(prev) = current.take() {
                    instances.push(prev);
                }
                if let Some(id) = m.id {
                    named.insert(id.name().to_string(), instances.len());
                }
                current = Some(instance_of(&text, m.span, fields, &at));
                continue;
            }
            WastDirective::AssertMalformed { .. } | WastDirective::AssertInvalid { .. } => continue,
            WastDirective::AssertReturn { exec, results, .. } => (exec, results.as_slice(), None),
            WastDirective::AssertTrap { exec, message, .. } => (exec, &[][..], Some(*message)),
            _ => fail(&at, "a directive this converter does not run"),
        };
        let WastExecute::Invoke(invoke) = exec else { fail(&at, "an execute that is not an invoke") };
        let inst = match invoke.module {
            None => current.as_ref().unwrap_or_else(|| fail(&at, "an invoke before any module")),
            Some(id) => match named.get(id.name()) {
                Some(&i) if i == instances.len() => current.as_ref().unwrap_or_else(|| fail(&at, "no module")),
                Some(&i) => &instances[i],
                None => fail(&at, "an unknown module"),
            },
        };
        let mut checks = Vec::new();
        let bytes = provider(inst, invoke, results, &at, &mut checks);
        let checks_json: Vec<String> = checks
            .iter()
            .map(|c| match (&c.exact, c.nan) {
                (Some(hex), _) => format!("{{\"at\":{},\"width\":{},\"exact\":\"{hex}\"}}", c.at, c.width),
                (None, Some(nan)) => format!("{{\"at\":{},\"width\":{},\"nan\":\"{nan}\"}}", c.at, c.width),
                _ => unreachable!(),
            })
            .collect();
        let trap_json = trap.map_or("null".to_string(), json_string);
        println!(
            "{{\"at\":{},\"export\":{},\"program\":\"{}\",\"read\":{},\"checks\":[{}],\"trap\":{trap_json}}}",
            json_string(&at),
            json_string(invoke.name),
            base64(&bytes),
            results.len() * SLOT,
            checks_json.join(",")
        );
    }
}
