use std::path::{Path, PathBuf};

use deep_contracts::{jcs, Value};

use crate::matcher::{written, Call};
use crate::shell::Run;

const READERS: &[&str] = &[
    "echo", "printf", "cd", "pwd", "true", "false", "ls", "cat", "head", "tail", "wc", "grep",
    "rg", "sleep", "date", "test", "which", "diff", "stat", "basename", "dirname",
];
const WRITERS: &[&str] = &[
    "tee", "rm", "unlink", "truncate", "touch", "sponge", "mkdir", "rmdir", "chmod", "chown",
    "shred", "sed", "gsed", "cp", "mv", "install", "ln", "ditto", "dd",
];
const MOST_PATHS: usize = 256;
const LONGEST_PATH: usize = 4096;

fn read_whole(run: &Run) -> bool {
    run.unread.is_none()
        && !run.scripted
        && !run.glob
        && run.held.is_empty()
        && run.fetched.is_none()
        && run.args.iter().all(|a| a.text.is_some() && !a.glob)
        && READERS.iter().chain(WRITERS).any(|p| run.is(p))
}

fn writes(run: &Run) -> Option<Vec<PathBuf>> {
    let mut out = run.writes.clone();
    for path in written(run) {
        out.push(run.cwd.as_deref().unwrap_or(Path::new("")).join(path));
    }
    out.iter().all(|p| p.is_absolute()).then_some(out)
}

pub fn field(event: &str, call: Option<&Call>) -> String {
    let Some(call) = call.filter(|c| event == "PreToolUse" && c.command.is_some()) else {
        return String::new();
    };
    let quote = |p: &PathBuf| {
        let text = p.to_str().filter(|t| t.len() <= LONGEST_PATH)?;
        Some(jcs(&Value::String(text.to_string())))
    };
    let known = call
        .runs
        .iter()
        .map(|run| writes(run).filter(|_| read_whole(run)))
        .collect::<Option<Vec<_>>>()
        .map(|all| all.concat())
        .filter(|paths| paths.len() <= MOST_PATHS)
        .and_then(|paths| paths.iter().map(quote).collect::<Option<Vec<_>>>());
    match known {
        Some(paths) if paths.is_empty() => String::new(),
        Some(paths) => format!(
            ",\"reach\":{{\"writes\":[{}],\"known\":true}}",
            paths.join(",")
        ),
        None => ",\"reach\":{\"writes\":[],\"known\":false}".to_string(),
    }
}
