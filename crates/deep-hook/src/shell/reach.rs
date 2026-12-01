use std::fs;
use std::path::{Path, PathBuf};

use super::{
    glob, program, Ctx, Cursor, Feed, Part, Reader, Run, Stdin, Val, DEPTH, SEPARATORS, SHELLS,
};

const MOST: usize = 256;
const LISTED: usize = 4096;
const FOUND: usize = 16;

pub fn found(words: &[&str]) -> Vec<String> {
    let mut k = 0;
    while let Some(w) = words.get(k) {
        match *w {
            "-H" | "-L" | "-P" => k += 1,
            "-D" | "-O" => k += 2,
            _ if w.starts_with("-O") => k += 1,
            _ => break,
        }
    }
    let mut starts: Vec<&str> = words[k.min(words.len())..]
        .iter()
        .take_while(|w| !w.starts_with('-') && !matches!(**w, "(" | "!" | ")" | ","))
        .copied()
        .collect();
    if starts.is_empty() {
        starts.push(".");
    }
    let names: Vec<&str> = words
        .windows(2)
        .filter(|w| matches!(w[0], "-name" | "-iname"))
        .map(|w| w[1])
        .collect();
    starts
        .iter()
        .flat_map(|s| match names.is_empty() {
            true => vec![s.to_string()],
            false => names
                .iter()
                .map(|n| format!("{}/{n}", s.trim_end_matches('/')))
                .collect(),
        })
        .collect()
}

pub fn spread(path: &Path) -> Vec<PathBuf> {
    let mut out = vec![path.to_path_buf()];
    if !path.to_string_lossy().contains(['*', '?', '[']) {
        return out;
    }
    let mut at = vec![PathBuf::new()];
    let mut left = LISTED;
    for part in path.components() {
        let name = part.as_os_str().to_string_lossy();
        if name.contains(['*', '?', '[']) {
            at = at
                .iter()
                .flat_map(|dir| listed(dir, &name, &mut left))
                .take(MOST)
                .collect::<Vec<_>>();
        } else {
            at.iter_mut().for_each(|dir| dir.push(part));
        }
    }
    out.extend(at);
    out
}

fn listed(dir: &Path, pattern: &str, left: &mut usize) -> Vec<PathBuf> {
    let mut out = Vec::new();
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        if *left == 0 {
            break;
        }
        *left -= 1;
        let name = entry.file_name();
        let bytes = name.as_encoded_bytes();
        if (pattern.starts_with('.') || !bytes.starts_with(b".")) && glob(pattern.as_bytes(), bytes)
        {
            out.push(dir.join(&name));
        }
    }
    out
}

fn bound(argv: &[Val], ctx: &Ctx) -> Ctx {
    let mut ctx = ctx.clone();
    if !argv
        .first()
        .is_some_and(|a| SHELLS.contains(&program(a).0.as_str()))
    {
        return ctx;
    }
    let c = argv.iter().skip(1).position(|v| {
        v.text
            .as_deref()
            .is_some_and(|t| t.starts_with('-') && !t.starts_with("--") && t.contains('c'))
    });
    if let Some(c) = c {
        for (n, v) in argv.iter().skip(c + 3).enumerate() {
            ctx.vars.insert(n.to_string(), v.clone());
        }
    }
    ctx
}

impl Reader {
    pub(super) fn find(&mut self, words: &[Val], env: &[(String, String)], ctx: &Ctx) {
        let mut ctx = ctx.clone();
        ctx.depth += 1;
        if ctx.depth > DEPTH {
            return self.too_deep(&ctx);
        }
        let ctx = &ctx;
        let texts: Vec<&str> = words
            .iter()
            .map(|v| v.text.as_deref().unwrap_or(""))
            .collect();
        let found = found(&texts);
        let mut n = 0;
        while n < words.len() {
            if matches!(texts[n], "-exec" | "-execdir" | "-ok" | "-okdir") {
                let end = (n + 1..words.len())
                    .find(|&e| matches!(texts[e], ";" | "+"))
                    .unwrap_or(words.len());
                let argv = words[n + 1..end].to_vec();
                self.resolve(
                    argv.clone(),
                    env.to_vec(),
                    ctx,
                    Stdin::default(),
                    (Vec::new(), Vec::new()),
                );
                self.reached(&argv, &found, env, ctx);
                n = end;
            }
            n += 1;
        }
    }

    fn reached(&mut self, argv: &[Val], found: &[String], env: &[(String, String)], ctx: &Ctx) {
        let mut scratch = Reader {
            runs: Vec::new(),
            written: Vec::new(),
            nest: self.nest,
        };
        let mut deep = ctx.clone();
        deep.depth = deep.depth.max(DEPTH - 1);
        for path in found.iter().take(FOUND) {
            let named: Vec<Val> = argv
                .iter()
                .map(|v| match v.text.as_deref() {
                    Some(t) if t.contains("{}") => Val {
                        text: Some(t.replace("{}", path)),
                        ..v.clone()
                    },
                    _ => v.clone(),
                })
                .collect();
            let inner = bound(&named, &deep);
            scratch.resolve(
                named,
                env.to_vec(),
                &inner,
                Stdin::default(),
                (Vec::new(), Vec::new()),
            );
        }
        let writes: Vec<PathBuf> = scratch.runs.into_iter().flat_map(|r| r.writes).collect();
        if !writes.is_empty() {
            self.runs.push(Run {
                cwd: ctx.cwd.clone(),
                writes,
                scripted: ctx.scripted,
                ..Run::default()
            });
        }
    }

    pub(super) fn guessed(&self, value: &Val, parts: &[Part], ctx: &Ctx) -> Option<PathBuf> {
        if value.text.is_some() || !parts.iter().any(|p| matches!(p, Part::Sub(_))) {
            return None;
        }
        let mut scratch = Reader {
            runs: Vec::new(),
            written: Vec::new(),
            nest: self.nest,
        };
        let mut known = Vec::new();
        for part in parts {
            let Part::Sub(toks) = part else {
                known.push(part.clone());
                continue;
            };
            let mut inner = ctx.clone();
            inner.depth += 1;
            inner.stdin = Stdin::default();
            if inner.depth > DEPTH {
                return None;
            }
            let mut cur = Cursor { toks, i: 0 };
            let Feed::Text(text) = scratch.command(&mut cur, &mut inner, &[]) else {
                return None;
            };
            while cur.op_in(SEPARATORS) {
                cur.i += 1;
            }
            if cur.i < toks.len() || !scratch.written.is_empty() {
                return None;
            }
            known.push(Part::Lit(text.trim_end_matches('\n').to_string(), true));
        }
        scratch.value(&known, ctx).text.and_then(|t| ctx.path(&t))
    }
}
