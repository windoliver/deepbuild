//! How a `write:` or `read:` entry reads the paths a call writes or reads: by a file tool, a patch, the shell or an MCP
//! call's arguments (#1848), each path and each glob as written and as its links and `..` resolve.

use std::collections::HashSet;
use std::fs;
use std::os::unix::fs::MetadataExt;
use std::path::Path;

use super::{command_of, git_cwd, git_rest, Call, Hit};
use crate::shell::{glob as glob_path, lexical, one, reach::found, real, same_name, Run};

impl Call {
    /// A hit when a path this call writes (`kind` is `write`) or reads matches one of `rest`'s globs and none of its
    /// `!` exceptions, naming the path and how the call names it.
    pub(super) fn names_path(&self, kind: &str, rest: &str) -> Option<Hit> {
        let (but, globs): (Vec<&str>, Vec<&str>) =
            rest.split_whitespace().partition(|g| g.starts_with('!'));
        let (paths, by, verb) = if kind == "write" {
            (&self.writes, &self.by.0, "writes")
        } else {
            (&self.reads, &self.by.1, "reads")
        };
        if paths.is_empty() {
            return None;
        }
        // Each glob and each path is spelled out once, its links resolved, not once per pair
        // of them; the exceptions only once some glob matches.
        let globs: Vec<Vec<String>> = globs.iter().map(|g| self.glob_spellings(g)).collect();
        let mut excepted: Option<Vec<Vec<String>>> = None;
        let widen = !cfg!(feature = "plant-paths-as-written");
        let any = |globs: &[Vec<String>], forms: &[String], test: fn(&[u8], &[u8]) -> bool| {
            globs.iter().any(|g| {
                forms.iter().any(|text| {
                    g.iter().any(|p| match widen && expands(text.as_bytes()) {
                        true => test(p.as_bytes(), text.as_bytes()),
                        false => glob_path(p.as_bytes(), text.as_bytes()),
                    })
                })
            })
        };
        let k = paths.iter().position(|w| {
            let forms = self.path_spellings(w);
            (any(&globs, &forms, may_meet) || (widen && hard_link_of(w, &globs)))
                && !any(
                    excepted.get_or_insert_with(|| {
                        but.iter().map(|g| self.glob_spellings(&g[1..])).collect()
                    }),
                    &forms,
                    each_expansion_within,
                )
        })?;
        // A redirection isn't one of its run's words, so the call's own line names it.
        let ran = match (by[k], &self.command, self.args.get(k)) {
            (Some((_, true)), Some(line), _) => format!(" It runs: {line}"),
            (Some((r, _)), _, _) => format!(" It runs: {}", command_of(&self.runs[r])),
            // An MCP call's path leads its lists: the argument that names it, as it names it (#1848).
            (None, _, Some((arg, value))) => format!(" Its argument {arg} names it: {value}"),
            _ => String::new(),
        };
        Some(Hit {
            detail: Some(format!("It {verb} {}.{ran}", real(&paths[k]).display())),
        })
    }

    /// A path glob as it is matched whole: as written and, when anchored, with its literal part's
    /// links resolved; one that isn't anchored matches under any folder.
    fn glob_spellings(&self, pattern: &str) -> Vec<String> {
        let pattern = match pattern.strip_prefix("~/") {
            Some(rest) => format!("{}/{rest}", self.home.display()),
            None if pattern == "~" => self.home.display().to_string(),
            None => pattern.to_string(),
        };
        let anchored = pattern.starts_with('/');
        let mut patterns = vec![pattern.clone()];
        // The file a config path links to is guarded as the config is: the glob's literal part, resolved.
        if anchored {
            let cut = pattern.find(['*', '?', '[']).unwrap_or(pattern.len());
            let (literal, tail) = pattern.split_at(cut);
            let resolved = real(Path::new(literal.trim_end_matches('/')));
            let joined = if literal.ends_with('/') {
                format!("{}/{tail}", resolved.display())
            } else {
                format!("{}{tail}", resolved.display())
            };
            patterns.push(joined);
        }
        // The planted twin matches the path only as written, against each glob only as written.
        if cfg!(feature = "plant-paths-as-written") {
            patterns.truncate(1);
        }
        patterns
            .iter()
            .map(|p| {
                let p = same_name(p);
                if anchored {
                    p
                } else {
                    format!("*/{p}")
                }
            })
            .collect()
    }

    /// A path as a glob is matched against it: as written and as its links resolve.
    fn path_spellings(&self, written: &Path) -> Vec<String> {
        // The planted twin matches the path only as written.
        let forms = if cfg!(feature = "plant-paths-as-written") {
            vec![lexical(written)]
        } else {
            vec![lexical(written), real(written)]
        };
        forms
            .iter()
            .map(|form| same_name(&form.to_string_lossy()))
            .collect()
    }
}

fn expands(text: &[u8]) -> bool {
    text.iter().any(|c| matches!(c, b'*' | b'?' | b'['))
}

type Item = (usize, bool);

fn items(p: &[u8]) -> Vec<Item> {
    let mut out = Vec::new();
    let mut at = 0;
    while at < p.len() {
        out.push((at, p[at] == b'*'));
        at = if p[at] == b'*' {
            at + 1
        } else {
            one(p, at, 0).1
        };
    }
    out
}

fn may_meet(rule: &[u8], path: &[u8]) -> bool {
    let (a, b) = (items(rule), items(path));
    let mut dead_ends = HashSet::new();
    may_meet_from(rule, &a, path, &b, (0, 0, true), &mut dead_ends)
}

fn may_meet_from(
    rule: &[u8],
    a: &[Item],
    path: &[u8],
    b: &[Item],
    (i, j, fresh): (usize, usize, bool),
    dead_ends: &mut HashSet<(usize, usize, bool)>,
) -> bool {
    if i == a.len() && j == b.len() {
        return true;
    }
    if dead_ends.contains(&(i, j, fresh)) {
        return false;
    }
    let leads = |j: usize| b[j].0 == 0 || path[b[j].0 - 1] == b'/';
    let path_item_can_be = |j: usize, c: u8, first: bool| {
        let literal = !matches!(path[b[j].0], b'*' | b'?' | b'[');
        literal || (c != b'/' && !(first && leads(j) && c == b'.'))
    };
    let found = if i < a.len() && a[i].1 {
        may_meet_from(rule, a, path, b, (i + 1, j, fresh), dead_ends)
            || (j < b.len() && may_meet_from(rule, a, path, b, (i, j + 1, true), dead_ends))
    } else if j < b.len() && b[j].1 {
        may_meet_from(rule, a, path, b, (i, j + 1, true), dead_ends)
            || (i < a.len()
                && (0..=u8::MAX).any(|c| one(rule, a[i].0, c).0 && path_item_can_be(j, c, fresh))
                && may_meet_from(rule, a, path, b, (i + 1, j, false), dead_ends))
    } else {
        i < a.len()
            && j < b.len()
            && (0..=u8::MAX).any(|c| {
                one(rule, a[i].0, c).0 && one(path, b[j].0, c).0 && path_item_can_be(j, c, true)
            })
            && may_meet_from(rule, a, path, b, (i + 1, j + 1, true), dead_ends)
    };
    if !found {
        dead_ends.insert((i, j, fresh));
    }
    found
}

fn each_expansion_within(exception: &[u8], path: &[u8]) -> bool {
    let fixed = |p: &[u8]| {
        p.iter()
            .position(|c| matches!(c, b'*' | b'?' | b'[' | b'\\'))
    };
    match (exception.split_last(), fixed(path)) {
        (Some((b'*', literal)), Some(cut)) if fixed(literal).is_none() => {
            path[..cut].starts_with(literal)
        }
        _ => false,
    }
}

fn hard_link_of(written: &Path, globs: &[Vec<String>]) -> bool {
    let Ok(meta) = fs::metadata(written) else {
        return false;
    };
    if !meta.is_file() || meta.nlink() < 2 {
        return false;
    }
    let same =
        |p: &Path| fs::metadata(p).is_ok_and(|m| (m.dev(), m.ino()) == (meta.dev(), meta.ino()));
    globs
        .iter()
        .flatten()
        .filter(|g| g.starts_with('/'))
        .any(|g| {
            if !expands(g.as_bytes()) {
                return same(Path::new(g));
            }
            let cut = g.find(['*', '?', '[']).unwrap_or(g.len());
            let folder = &g[..g[..cut].rfind('/').unwrap_or(0).max(1)];
            fs::read_dir(folder)
                .into_iter()
                .flatten()
                .flatten()
                .take(MOST_NAMES_READ)
                .map(|e| e.path())
                .any(|e| {
                    glob_path(g.as_bytes(), same_name(&e.to_string_lossy()).as_bytes()) && same(&e)
                })
        })
}

const MOST_NAMES_READ: usize = 4096;

pub(super) fn reached(run: &Run) -> Vec<String> {
    let words = run.words();
    if run.program == "find" {
        return match words.contains(&"-delete") {
            true => found(&words),
            false => Vec::new(),
        };
    }
    let rest = git_rest(run);
    if rest.first().map(String::as_str) != Some("mv") {
        return Vec::new();
    }
    let at = git_cwd(run);
    rest[1..]
        .iter()
        .filter(|w| !w.starts_with('-'))
        .map(|w| match &at {
            Some(c) => c.join(w).to_string_lossy().into_owned(),
            None => w.clone(),
        })
        .collect()
}
