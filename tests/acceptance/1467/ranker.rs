use std::hint::black_box;
use std::io::{self, BufRead, BufWriter, Write};
use std::time::Instant;

use deep_app::commands::{rank, Entry};

#[cfg(merge_base)]
mod merge_base {
    use deep_app::commands::Entry;
    include!(env!("DEEP1467_MERGE_BASE_RANK"));
}

type Rank = for<'a> fn(&str, &'a [Entry], &[String]) -> Vec<&'a Entry>;

fn ranker(side: &str) -> Result<Rank, String> {
    match side {
        "branch" => Ok(rank as Rank),
        #[cfg(merge_base)]
        "base" => Ok(merge_base::rank as Rank),
        other => Err(format!("this ranker was built without the side {other}")),
    }
}

fn quoted(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 2);
    out.push('"');
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

fn refusal(why: &str) -> String {
    format!("{{\"error\":{}}}", quoted(why))
}

fn main() {
    let mut entries: Vec<Entry> = Vec::new();
    let mut recent: Vec<String> = Vec::new();
    let mut out = BufWriter::new(io::stdout().lock());
    for line in io::stdin().lock().lines() {
        let line = line.expect("the ranker's input is text");
        let mut parts = line.splitn(3, '\t');
        let reply = match (parts.next(), parts.next(), parts.next()) {
            (Some("entry"), Some(name), None) => {
                let action = format!("action-{}", entries.len());
                entries.push(Entry::Command {
                    name: name.to_owned(),
                    action,
                });
                continue;
            }
            (Some("recent"), Some(name), None) => {
                recent.push(name.to_owned());
                continue;
            }
            (Some("rank"), Some(side), Some(query)) => match ranker(side) {
                Ok(ranks) => {
                    let names: Vec<String> = ranks(query, &entries, &recent)
                        .iter()
                        .map(|entry| quoted(entry.name()))
                        .collect();
                    format!(
                        "{{\"query\":{},\"names\":[{}]}}",
                        quoted(query),
                        names.join(",")
                    )
                }
                Err(why) => refusal(&why),
            },
            (Some("time"), Some(side), Some(query)) => match ranker(side) {
                Ok(ranks) => {
                    let started = Instant::now();
                    let found = black_box(ranks(black_box(query), &entries, &recent));
                    let ns = started.elapsed().as_nanos();
                    let first = found
                        .first()
                        .map(|entry| quoted(entry.name()))
                        .unwrap_or_else(|| "null".to_owned());
                    format!(
                        "{{\"query\":{},\"ns\":{ns},\"hits\":{},\"first\":{first}}}",
                        quoted(query),
                        found.len()
                    )
                }
                Err(why) => refusal(&why),
            },
            _ => refusal(&format!("the ranker reads no line {line:?}")),
        };
        writeln!(out, "{reply}").expect("the ranker's output is open");
    }
    out.flush().expect("the ranker's output is open");
}
