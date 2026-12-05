use std::collections::{BTreeMap, BTreeSet};
use std::process::Command;
use std::time::Instant;

pub const LINE: f64 = 0.05;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Others {
    pub share: f64,
    pub command: Option<String>,
}

struct Client {
    pid: u32,
    command: String,
    ns: u64,
}

pub struct Mark {
    at: Instant,
    clients: Result<BTreeMap<String, Client>, String>,
}

pub fn mark() -> Mark {
    Mark {
        at: Instant::now(),
        clients: clients(),
    }
}

pub fn since(before: &Mark, every_process: bool) -> Result<Others, String> {
    read(before, every_process).map_err(|why| format!("the GPU's other users weren't read: {why}"))
}

fn read(before: &Mark, every_process: bool) -> Result<Others, String> {
    let after = mark();
    let seconds_run = after.at.duration_since(before.at).as_secs_f64();
    let before = before.clients.as_ref().map_err(Clone::clone)?;
    let after = after.clients?;
    let own = if every_process {
        BTreeSet::from([std::process::id()])
    } else {
        tree(std::process::id())?
    };
    let mut by_pid: BTreeMap<u32, (String, u64)> = BTreeMap::new();
    for (id, c) in &after {
        if own.contains(&c.pid) {
            continue;
        }
        let was = before.get(id).map_or(0, |b| b.ns);
        let ns = if c.ns >= was { c.ns - was } else { c.ns };
        let e = by_pid
            .entry(c.pid)
            .or_insert_with(|| (c.command.clone(), 0));
        e.1 += ns;
    }
    let total: u64 = by_pid.values().map(|(_, ns)| ns).sum();
    let command = by_pid
        .into_values()
        .filter(|(_, ns)| *ns > 0)
        .max_by_key(|(_, ns)| *ns)
        .map(|(command, _)| command);
    Ok(Others {
        share: if seconds_run > 0.0 {
            total as f64 / 1e9 / seconds_run
        } else {
            0.0
        },
        command,
    })
}

fn output(cmd: &str, args: &[&str]) -> Result<String, String> {
    let out = Command::new(cmd)
        .args(args)
        .env("LC_ALL", "C")
        .output()
        .map_err(|_| format!("{cmd} couldn't be run"))?;
    if !out.status.success() {
        return Err(format!("{cmd} exited {}", out.status.code().unwrap_or(-1)));
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

fn clients() -> Result<BTreeMap<String, Client>, String> {
    if !cfg!(target_os = "macos") {
        return Err("no GPU client reading on this machine".into());
    }
    let listing = output(
        "ioreg",
        &["-r", "-l", "-d", "2", "-w", "0", "-c", "IOAccelerator"],
    )?;
    let clients = parse(&listing);
    if clients.is_empty() {
        return Err("ioreg listed no GPU client".into());
    }
    Ok(clients)
}

fn parse(listing: &str) -> BTreeMap<String, Client> {
    let mut clients: BTreeMap<String, Client> = BTreeMap::new();
    let mut id: Option<String> = None;
    let mut ns = 0u64;
    for line in listing.lines() {
        if let Some(at) = line.find("+-o ") {
            id = line[at..]
                .split(", id ")
                .nth(1)
                .and_then(|s| s.split([',', '>']).next())
                .map(str::to_string);
            ns = 0;
        }
        if let Some(usage) = line.split("\"AppUsage\" = (").nth(1) {
            ns = usage
                .split("\"accumulatedGPUTime\"=")
                .skip(1)
                .filter_map(|s| {
                    s.split(|c: char| !c.is_ascii_digit())
                        .next()?
                        .parse::<u64>()
                        .ok()
                })
                .sum();
            if let Some(c) = id.as_ref().and_then(|i| clients.get_mut(i)) {
                c.ns = ns;
            }
        }
        if let Some(creator) = line.split("\"IOUserClientCreator\" = \"pid ").nth(1) {
            let mut parts = creator.trim_end_matches('"').splitn(2, ", ");
            let pid = parts.next().and_then(|p| p.parse::<u32>().ok());
            if let (Some(i), Some(pid)) = (id.clone(), pid) {
                let command = parts.next().unwrap_or("").to_string();
                clients.insert(i, Client { pid, command, ns });
            }
        }
    }
    clients
}

fn tree(root: u32) -> Result<BTreeSet<u32>, String> {
    let listing = output("ps", &["-A", "-o", "pid=,ppid="])?;
    let parents: BTreeMap<u32, u32> = listing
        .lines()
        .filter_map(|l| {
            let mut w = l.split_whitespace();
            Some((w.next()?.parse().ok()?, w.next()?.parse().ok()?))
        })
        .collect();
    if parents.is_empty() {
        return Err("ps listed no process".into());
    }
    Ok(parents
        .keys()
        .copied()
        .filter(|&pid| {
            let mut at = pid;
            for _ in 0..parents.len() {
                if at == root {
                    return true;
                }
                match parents.get(&at) {
                    Some(&p) if p != at && p != 0 => at = p,
                    _ => return false,
                }
            }
            false
        })
        .collect())
}
