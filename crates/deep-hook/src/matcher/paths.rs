//! How a `write:` or `read:` entry reads the paths a call writes or reads: by a file tool, a patch, the shell or an MCP
//! call's arguments (#1848), each path and each glob as written and as its links and `..` resolve.

use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf, MAIN_SEPARATOR};

use super::{command_of, git_cwd, git_rest, Call, Hit};
use crate::shell::reach::{found, spread};
use crate::shell::{glob as glob_path, lexical, one, real, same_name, Run};

fn spelled(text: &str) -> String {
    if !cfg!(windows) {
        return same_name(text);
    }
    let slashed = text.replace(MAIN_SEPARATOR, "/");
    slashed
        .strip_prefix("//?/")
        .unwrap_or(&slashed)
        .to_lowercase()
}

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
        // Each glob, exception and path is spelled out once, its links resolved, not once per
        // pair of them; a pattern's expansions and a hard link's guarded name are each read too.
        let globs: Vec<Vec<String>> = globs.iter().map(|g| self.glob_spellings(g)).collect();
        let excepted: Vec<Vec<String>> = but.iter().map(|g| self.glob_spellings(&g[1..])).collect();
        let widen = !cfg!(feature = "plant-paths-as-written");
        let dotted = self.runs.iter().any(|r| {
            matches!(
                r.program.as_str(),
                "shopt" | "setopt" | "unsetopt" | "emulate"
            ) || r.env.iter().any(|(name, _)| name == "GLOBIGNORE")
        }) || self.command.as_deref().is_some_and(|line| {
            let line = line
                .replace(['"', '\'', '\\', '_'], "")
                .to_ascii_uppercase();
            ["GLOBIGNORE", "DOTGLOB", "GLOBDOTS"]
                .iter()
                .any(|w| line.contains(w))
        });
        let any = |globs: &[Vec<String>], forms: &[String], test: &dyn Fn(&[u8], &[u8]) -> bool| {
            globs.iter().any(|g| {
                forms.iter().any(|text| {
                    g.iter().any(|p| match widen && expands(text.as_bytes()) {
                        true => test(p.as_bytes(), text.as_bytes()),
                        false => glob_path(p.as_bytes(), text.as_bytes()),
                    })
                })
            })
        };
        let named = |w: &Path| {
            let forms = self.path_spellings(w);
            (kind == "write" && widen && hard_link_of(w, &globs, self.cwd.as_deref()))
                || (any(&globs, &forms, &|p, t| may_meet(p, t, dotted))
                    && !forms
                        .iter()
                        .all(|f| any(&excepted, std::slice::from_ref(f), &each_expansion_within)))
        };
        let k = paths.iter().position(|w| match widen {
            true => variants(&w.to_string_lossy(), dotted).iter().any(|v| {
                let v = Path::new(v);
                named(v)
                    || (expands(v.as_os_str().as_encoded_bytes())
                        && self.linked_expansions(v).iter().any(|e| named(e.as_path())))
            }),
            false => named(w.as_path()),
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

    /// The expansions of a shell pattern that `linked` keeps, listed once per call however many entries read them.
    fn linked_expansions(&self, pattern: &Path) -> Vec<PathBuf> {
        let mut read = self
            .linked
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        read.entry(pattern.to_path_buf())
            .or_insert_with(|| {
                spread(pattern)
                    .into_iter()
                    .skip(1)
                    .filter(|e| linked(pattern, e))
                    .collect()
            })
            .clone()
    }

    /// A path glob as it is matched whole: as written and, when anchored, with its literal part's
    /// links resolved; one that isn't anchored matches under any folder.
    fn glob_spellings(&self, pattern: &str) -> Vec<String> {
        let pattern = match pattern.strip_prefix("~/") {
            Some(rest) => format!("{}/{rest}", self.home.display()),
            None if pattern == "~" => self.home.display().to_string(),
            None => pattern.to_string(),
        }
        .replace(MAIN_SEPARATOR, "/");
        let anchored =
            pattern.starts_with('/') || (cfg!(windows) && pattern.as_bytes().get(1) == Some(&b':'));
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
                let p = spelled(p);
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
            .map(|form| spelled(&form.to_string_lossy()))
            .collect()
    }
}

fn expands(text: &[u8]) -> bool {
    text.iter().any(|c| matches!(c, b'*' | b'?' | b'['))
}

fn variants(text: &str, dotted: bool) -> Vec<String> {
    let mut unbraced = String::new();
    let (mut depth, mut group) = (0, String::new());
    for c in text.chars() {
        match (c, depth) {
            ('{', _) => {
                depth += 1;
                group.push(c);
            }
            ('}', 1..) => {
                depth -= 1;
                group.push(c);
                if depth == 0 {
                    let alternates = group.contains(',') || group.contains("..");
                    unbraced.push_str(if alternates { "**" } else { &group });
                    group.clear();
                }
            }
            (_, 1..) => group.push(c),
            _ => unbraced.push(c),
        }
    }
    unbraced.push_str(&group);
    let parent = |seg: &str| {
        (seg.starts_with('.') || dotted)
            && expands(seg.as_bytes())
            && glob_path(seg.as_bytes(), b"..")
    };
    let mut out = vec![unbraced.clone()];
    if unbraced.split('/').any(parent) {
        let up: Vec<&str> = unbraced
            .split('/')
            .map(|seg| if parent(seg) { ".." } else { seg })
            .collect();
        out.push(
            lexical(Path::new(&up.join("/")))
                .to_string_lossy()
                .into_owned(),
        );
    }
    out
}

#[derive(Clone, Copy, PartialEq)]
enum Item {
    One(usize),
    Star(usize),
    Any,
    Folders,
}

fn items(p: &[u8]) -> Vec<Item> {
    let mut out = Vec::new();
    let mut at = 0;
    while at < p.len() {
        if p[at] == b'*' {
            let run = p[at..].iter().take_while(|c| **c == b'*').count();
            at += run;
            out.push(match (run, p.get(at)) {
                (1, _) => Item::Star(at - 1),
                (_, Some(b'/')) => Item::Folders,
                _ => Item::Any,
            });
        } else {
            out.push(Item::One(at));
            at = one(p, at, 0).1;
        }
    }
    out
}

const MOST_PATH_BYTES: usize = 4096;

fn may_meet(rule: &[u8], path: &[u8], dotted: bool) -> bool {
    if path.len() > MOST_PATH_BYTES {
        return true;
    }
    let (a, b) = (items(rule), items(path));
    let dotted = dotted || path.contains(&b'(');
    let mut dead_ends = HashSet::new();
    Meet {
        rule,
        a: &a,
        path,
        b: &b,
        dotted,
    }
    .from((0, 0, true), &mut dead_ends)
}

struct Meet<'a> {
    rule: &'a [u8],
    a: &'a [Item],
    path: &'a [u8],
    b: &'a [Item],
    dotted: bool,
}

impl Meet<'_> {
    fn path_item_can_be(&self, at: usize, c: u8, first: bool) -> bool {
        let leads = at == 0 || self.path[at - 1] == b'/';
        let literal = !matches!(self.path[at], b'*' | b'?' | b'[');
        literal || (c != b'/' && !(first && leads && c == b'.' && !self.dotted))
    }

    fn rule_can_be(&self, i: usize, c: u8) -> bool {
        matches!(self.a[i], Item::One(at) if one(self.rule, at, c).0)
    }

    fn from(
        &self,
        (i, j, fresh): (usize, usize, bool),
        dead_ends: &mut HashSet<(usize, usize, bool)>,
    ) -> bool {
        let (a, b) = (self.a, self.b);
        if i == a.len() && j == b.len() {
            return true;
        }
        if dead_ends.contains(&(i, j, fresh)) {
            return false;
        }
        let found = match (a.get(i), b.get(j)) {
            (Some(Item::Star(_) | Item::Any | Item::Folders), _) => {
                self.from((i + 1, j, fresh), dead_ends)
                    || (j < b.len() && self.from((i, j + 1, true), dead_ends))
            }
            (_, Some(Item::Folders)) => {
                self.from((i, j + 2, true), dead_ends)
                    || self.from((i, j + 1, true), dead_ends)
                    || (i < a.len() && self.from((i + 1, j, true), dead_ends))
            }
            (_, Some(Item::Any)) => {
                self.from((i, j + 1, true), dead_ends)
                    || (i < a.len() && self.from((i + 1, j, true), dead_ends))
            }
            (_, Some(Item::Star(at))) => {
                self.from((i, j + 1, true), dead_ends)
                    || (i < a.len()
                        && (0..=u8::MAX).any(|c| {
                            self.rule_can_be(i, c) && self.path_item_can_be(*at, c, fresh)
                        })
                        && self.from((i + 1, j, false), dead_ends))
            }
            (Some(Item::One(_)), Some(Item::One(at))) => {
                (0..=u8::MAX).any(|c| {
                    self.rule_can_be(i, c)
                        && one(self.path, *at, c).0
                        && self.path_item_can_be(*at, c, true)
                }) && self.from((i + 1, j + 1, true), dead_ends)
            }
            _ => false,
        };
        if !found {
            dead_ends.insert((i, j, fresh));
        }
        found
    }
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

#[cfg(unix)]
fn identity(path: &Path) -> Option<(u64, u64, u64)> {
    use std::os::unix::fs::MetadataExt;
    let meta = fs::metadata(path).ok().filter(fs::Metadata::is_file)?;
    Some((meta.dev(), meta.ino(), meta.nlink()))
}

#[cfg(windows)]
fn identity(path: &Path) -> Option<(u64, u64, u64)> {
    use std::os::windows::io::AsRawHandle;
    #[repr(C)]
    #[derive(Default)]
    struct Information {
        attributes: u32,
        times: [u32; 6],
        volume: u32,
        size_high: u32,
        size_low: u32,
        links: u32,
        index_high: u32,
        index_low: u32,
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetFileInformationByHandle(
            file: *mut std::ffi::c_void,
            information: *mut Information,
        ) -> i32;
    }
    let file = fs::File::open(path).ok()?;
    if !file.metadata().ok()?.is_file() {
        return None;
    }
    let mut read = Information::default();
    if unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut read) } == 0 {
        return None;
    }
    let index = (u64::from(read.index_high) << 32) | u64::from(read.index_low);
    Some((u64::from(read.volume), index, u64::from(read.links)))
}

/// Whether an expansion of a shell pattern may be named otherwise than the pattern's own forms say: a hard link, or a
/// link at or past the first name the pattern expands. Any other expansion is spelled, and resolves, as the pattern
/// does with one of the names it stands for, which `may_meet` reads already, so it isn't read again (#2316).
fn linked(pattern: &Path, expansion: &Path) -> bool {
    if identity(expansion).is_some_and(|(_, _, links)| links > 1) {
        return true;
    }
    let mut at = PathBuf::new();
    let mut expanded = false;
    pattern
        .components()
        .zip(expansion.components())
        .any(|(p, e)| {
            at.push(e);
            expanded |= expands(p.as_os_str().as_encoded_bytes());
            expanded && fs::symlink_metadata(&at).map_or(true, |m| m.file_type().is_symlink())
        })
}

fn hard_link_of(written: &Path, globs: &[Vec<String>], cwd: Option<&Path>) -> bool {
    let Some((volume, index, links)) = identity(written) else {
        return false;
    };
    if links < 2 {
        return false;
    }
    let same = |p: &Path| identity(p).is_some_and(|(v, i, _)| (v, i) == (volume, index));
    globs.iter().flatten().any(|g| {
        let Some(g) = g.strip_prefix("*/").map_or(Some(g.clone()), |rest| {
            (!expands(rest.as_bytes()))
                .then(|| cwd.map(|c| c.join(rest).to_string_lossy().into_owned()))
                .flatten()
        }) else {
            return false;
        };
        if !g.starts_with('/') && !Path::new(&g).is_absolute() {
            return false;
        }
        if !expands(g.as_bytes()) {
            return same(Path::new(&g));
        }
        let cut = g.find(['*', '?', '[']).unwrap_or(g.len());
        let folder = &g[..g[..cut].rfind('/').unwrap_or(0).max(1)];
        let mut names = fs::read_dir(folder).into_iter().flatten().flatten();
        let read: Vec<_> = names
            .by_ref()
            .take(MOST_NAMES_READ)
            .map(|e| e.path())
            .collect();
        names.next().is_some()
            || read.iter().any(|e| {
                glob_path(g.as_bytes(), same_name(&e.to_string_lossy()).as_bytes()) && same(e)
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
