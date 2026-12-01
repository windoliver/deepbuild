use super::{long, paths};
use crate::shell::Run;

pub(crate) fn written(run: &Run) -> Vec<String> {
    let words = run.words();
    let plain = |skip_values: &[&str]| -> Vec<String> {
        let mut out = Vec::new();
        let mut k = 0;
        while k < words.len() {
            let w = words[k];
            if skip_values.contains(&w) {
                k += 2;
                continue;
            }
            if !w.starts_with('-') || w == "-" {
                out.push(w.to_string());
            }
            k += 1;
        }
        out
    };
    let p = match run.program.as_str() {
        "gln" => "ln",
        "gcp" => "cp",
        "gmv" => "mv",
        other => other,
    };
    match p {
        "link" => plain(&[]),
        "tee" | "rm" | "unlink" | "truncate" | "touch" | "sponge" | "mkdir" | "rmdir" | "chmod"
        | "chown" | "shred" => plain(&["-s", "--size", "-m", "--mode", "-r", "--reference"]),
        "sed" | "gsed" | "perl"
            if words.iter().any(|w| {
                w.starts_with("-i")
                    || w.starts_with("--in-place")
                    || (p != "sed" && w.starts_with("-pi"))
                    || w.starts_with("-I")
            }) =>
        {
            plain(&["-e", "-f", "--expression", "--file", "-l"])
        }
        "cp" | "mv" | "install" | "ln" | "rsync" | "ditto" => {
            let all = plain(&[
                "-t",
                "--target-directory",
                "-m",
                "--mode",
                "-o",
                "-g",
                "-S",
                "--suffix",
            ]);
            let target = words
                .iter()
                .position(|w| *w == "-t" || *w == "--target-directory")
                .and_then(|k| words.get(k + 1))
                .map(|t| t.to_string());
            let mut out: Vec<String> = Vec::new();
            let mut sources = all.len().saturating_sub(1);
            if let Some(t) = target {
                out.push(t);
                sources = all.len();
            } else if let Some(last) = all.last() {
                out.push(last.clone());
            }
            let has = |c: char, name: &str| {
                let mut value = false;
                words.iter().take_while(|w| **w != "--").any(|w| {
                    let after_value = std::mem::replace(
                        &mut value,
                        matches!(*w, "-S" | "-t" | "--suffix" | "--target-directory"),
                    );
                    let cluster = w.strip_prefix('-').filter(|w| !w.starts_with('-'));
                    !after_value
                        && (long(w, name)
                            || cluster.is_some_and(|w| {
                                w.chars().take_while(|l| !"St".contains(*l)).any(|l| l == c)
                            }))
                })
            };
            let links = match p {
                "ln" => !has('s', "--symbolic"),
                "cp" => has('l', "--link"),
                _ => false,
            };
            if p == "mv" || links {
                out.extend(all.iter().take(sources).cloned());
            }
            out
        }
        "git" | "find" => paths::reached(run),
        "sqlite3" | "sqlite" | "litecli" | "sqlite-utils" | "duckdb" => {
            plain(&["-cmd", "-init", "-separator", "-newline", "-nullvalue"])
                .into_iter()
                .take(1)
                .collect()
        }
        "dd" => words
            .iter()
            .filter_map(|w| w.strip_prefix("of=").map(str::to_string))
            .collect(),
        "curl" | "wget" => {
            let mut out = Vec::new();
            for (k, w) in words.iter().enumerate() {
                if matches!(*w, "-o" | "--output" | "-O" | "--output-document") {
                    if let Some(f) = words.get(k + 1) {
                        if !(p == "curl" && *w == "-O") {
                            out.push(f.to_string());
                        }
                    }
                }
            }
            out
        }
        _ => Vec::new(),
    }
}
