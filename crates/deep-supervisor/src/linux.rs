use crate::{
    format_lstart, path_under, sha256_hex, trim_dir, MemoryPressure, OpenProcess, ProcEntry,
    TokenRead,
};
use std::collections::{HashMap, HashSet};
use std::ffi::CString;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::os::raw::c_int;
use std::sync::OnceLock;

const LANDLOCK_CREATE_RULESET_VERSION: u32 = 1;

fn clk_tck() -> u64 {
    static TCK: OnceLock<u64> = OnceLock::new();
    *TCK.get_or_init(|| {
        let v = unsafe { libc::sysconf(libc::_SC_CLK_TCK) };
        if v > 0 {
            v as u64
        } else {
            100
        }
    })
}

fn page_size() -> u64 {
    static PS: OnceLock<u64> = OnceLock::new();
    *PS.get_or_init(|| {
        let v = unsafe { libc::sysconf(libc::_SC_PAGESIZE) };
        if v > 0 {
            v as u64
        } else {
            4096
        }
    })
}

fn boot_time() -> u64 {
    static BTIME: OnceLock<u64> = OnceLock::new();
    *BTIME.get_or_init(|| {
        let Ok(text) = fs::read_to_string("/proc/stat") else {
            return 0;
        };
        for line in text.lines() {
            if let Some(rest) = line.strip_prefix("btime ") {
                if let Ok(v) = rest.trim().parse::<u64>() {
                    return v;
                }
            }
        }
        0
    })
}

struct ProcStat {
    state: u8,
    ppid: i32,
    pgid: i32,
    utime: u64,
    stime: u64,
    children: u64,
    starttime: u64,
}

fn read_proc_stat(pid: i32) -> io::Result<ProcStat> {
    let mut path = format!("/proc/{}/stat", pid);
    let mut file = File::open(&path)?;
    path.clear();
    let mut buf = [0u8; 2048];
    let n = file.read(&mut buf)?;
    let slice = &buf[..n];
    let Some(close) = slice.iter().rposition(|&b| b == b')') else {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "malformed stat"));
    };
    let rest = std::str::from_utf8(&slice[close + 1..])
        .map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "utf8 stat"))?;
    let mut it = rest.split_ascii_whitespace();
    let state = it
        .next()
        .and_then(|s| s.as_bytes().first().copied())
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "missing state"))?;
    let ppid = it
        .next()
        .and_then(|s| s.parse::<i32>().ok())
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "missing ppid"))?;
    let pgid = it
        .next()
        .and_then(|s| s.parse::<i32>().ok())
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "missing pgid"))?;
    for _ in 0..8 {
        if it.next().is_none() {
            return Err(io::Error::new(io::ErrorKind::InvalidData, "short stat"));
        }
    }
    let utime = it.next().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
    let stime = it.next().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
    let children = it
        .by_ref()
        .take(2)
        .filter_map(|s| s.parse::<u64>().ok())
        .sum();
    for _ in 0..4 {
        let _ = it.next();
    }
    let starttime = it.next().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
    Ok(ProcStat {
        state,
        ppid,
        pgid,
        utime,
        stime,
        children,
        starttime,
    })
}

fn proc_pids() -> io::Result<Vec<i32>> {
    let mut pids = Vec::with_capacity(256);
    for entry in fs::read_dir("/proc")? {
        let Ok(entry) = entry else {
            continue;
        };
        let name = entry.file_name();
        let Some(s) = name.to_str() else {
            continue;
        };
        if s.bytes().all(|b| b.is_ascii_digit()) {
            if let Ok(pid) = s.parse::<i32>() {
                if pid > 0 {
                    pids.push(pid);
                }
            }
        }
    }
    Ok(pids)
}

fn start_string(starttime: u64, cache: &mut HashMap<i64, String>) -> String {
    let sec = (boot_time() + starttime / clk_tck()) as i64;
    cache
        .entry(sec)
        .or_insert_with(|| format_lstart(sec))
        .clone()
}

pub fn table(pids: Option<&[i32]>) -> io::Result<Vec<ProcEntry>> {
    let mut cache = HashMap::new();
    let list: Vec<i32> = match pids {
        Some(wanted) => {
            if wanted.is_empty() {
                return Ok(Vec::new());
            }
            wanted.to_vec()
        }
        None => proc_pids()?,
    };
    let mut out = Vec::with_capacity(list.len());
    for pid in list {
        if pid <= 0 {
            continue;
        }
        match read_proc_stat(pid) {
            Ok(st) => out.push(ProcEntry {
                pid,
                ppid: st.ppid,
                pgid: st.pgid,
                start: start_string(st.starttime, &mut cache),
            }),
            Err(e)
                if e.kind() == io::ErrorKind::NotFound || e.raw_os_error() == Some(libc::ESRCH) => {
            }
            Err(e) if pids.is_none() => {
                if e.kind() != io::ErrorKind::PermissionDenied {
                    let _ = e;
                }
            }
            Err(e) => return Err(e),
        }
    }
    Ok(out)
}

pub fn start_now(pid: i32) -> io::Result<Option<String>> {
    if pid <= 0 {
        return Ok(None);
    }
    match read_proc_stat(pid) {
        Ok(st) => Ok(Some(format_lstart(
            (boot_time() + st.starttime / clk_tck()) as i64,
        ))),
        Err(e) if e.kind() == io::ErrorKind::NotFound || e.raw_os_error() == Some(libc::ESRCH) => {
            Ok(None)
        }
        Err(e) => Err(e),
    }
}

pub fn group_members(pgid: i32) -> io::Result<Vec<i32>> {
    let mut out = Vec::new();
    for pid in proc_pids()? {
        if let Ok(st) = read_proc_stat(pid) {
            if st.pgid == pgid && st.state != b'Z' {
                out.push(pid);
            }
        }
    }
    Ok(out)
}

pub fn spent(pids: &[i32]) -> io::Result<u64> {
    let tick_ns = 1_000_000_000u64 / clk_tck().max(1);
    let mut ticks = 0u64;
    for &pid in pids {
        match read_proc_stat(pid) {
            Ok(st) => ticks += st.utime + st.stime + st.children,
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            Err(e) if e.raw_os_error() == Some(libc::ESRCH) => {}
            Err(e) => return Err(e),
        }
    }
    Ok(ticks * tick_ns)
}

pub fn group_cpu(pgid: i32) -> io::Result<String> {
    let tick_ns = 1_000_000_000u64 / clk_tck().max(1);
    let mut fields = Vec::new();
    for pid in proc_pids()? {
        if let Ok(st) = read_proc_stat(pid) {
            if st.pgid == pgid {
                let ns = (st.utime as u128 + st.stime as u128).saturating_mul(tick_ns as u128);
                fields.push(ns.to_string());
            }
        }
    }
    Ok(fields.join(","))
}

pub fn token_of(pid: i32) -> TokenRead {
    if pid <= 0 {
        return TokenRead::Unknown;
    }
    let Ok(bytes) = fs::read(format!("/proc/{}/environ", pid)) else {
        return TokenRead::Unknown;
    };
    for entry in bytes.split(|&b| b == 0) {
        if let Some(val) = entry.strip_prefix(b"DEEP_RUN_TOKEN=") {
            if !val.is_empty() {
                return TokenRead::Present(sha256_hex(val));
            }
        }
    }
    TokenRead::None
}

fn link_matches(path: &std::path::Path, dirs: &[Vec<u8>]) -> bool {
    let Ok(target) = fs::read_link(path) else {
        return false;
    };
    let bytes = target.as_os_str().as_encoded_bytes();
    let trimmed = bytes.strip_suffix(b" (deleted)").unwrap_or(bytes);
    dirs.iter().any(|d| path_under(trimmed, d))
}

fn maps_matches(pid: i32, dirs: &[Vec<u8>]) -> bool {
    let Ok(text) = fs::read_to_string(format!("/proc/{}/maps", pid)) else {
        return false;
    };
    for line in text.lines() {
        let mut fields = line.split_ascii_whitespace();
        let Some(rest) = fields.nth(5) else {
            continue;
        };
        if !rest.starts_with('/') {
            continue;
        }
        let start = rest.as_ptr() as usize - line.as_ptr() as usize;
        let full = line[start..].trim_end();
        let bytes = full.as_bytes();
        let trimmed = bytes.strip_suffix(b" (deleted)").unwrap_or(bytes);
        if dirs.iter().any(|d| path_under(trimmed, d)) {
            return true;
        }
    }
    false
}

fn fd_matches(pid: i32, dirs: &[Vec<u8>]) -> bool {
    let Ok(entries) = fs::read_dir(format!("/proc/{}/fd", pid)) else {
        return false;
    };
    for entry in entries.flatten() {
        if link_matches(&entry.path(), dirs) {
            return true;
        }
    }
    false
}

pub fn open_under(dir: &str, exclude_pid: i32) -> io::Result<Vec<OpenProcess>> {
    let trimmed = trim_dir(dir);
    let mut dirs = vec![trimmed.as_bytes().to_vec()];
    if let Ok(canon) = fs::canonicalize(trimmed) {
        if let Some(s) = canon.to_str() {
            let ct = trim_dir(s).as_bytes().to_vec();
            if ct != dirs[0] {
                dirs.push(ct);
            }
        }
    }
    let self_pid = std::process::id() as i32;
    let mut found = Vec::new();
    for pid in proc_pids()? {
        if pid == exclude_pid || pid == self_pid {
            continue;
        }
        let cwd = format!("/proc/{}/cwd", pid);
        let exe = format!("/proc/{}/exe", pid);
        let matched = link_matches(std::path::Path::new(&cwd), &dirs)
            || link_matches(std::path::Path::new(&exe), &dirs)
            || fd_matches(pid, &dirs)
            || maps_matches(pid, &dirs);
        if matched {
            let command = fs::read_to_string(format!("/proc/{}/comm", pid))
                .unwrap_or_default()
                .trim()
                .to_string();
            found.push(OpenProcess { pid, command });
        }
    }
    found.sort_unstable_by_key(|p| p.pid);
    Ok(found)
}

pub fn memory_pressure() -> io::Result<MemoryPressure> {
    let text = fs::read_to_string("/proc/pressure/memory")?;
    let parse_avg10 = |kind: &str| -> f64 {
        for line in text.lines() {
            if let Some(rest) = line.strip_prefix(kind) {
                for tok in rest.split_ascii_whitespace() {
                    if let Some(v) = tok.strip_prefix("avg10=") {
                        if let Ok(n) = v.parse::<f64>() {
                            return n;
                        }
                    }
                }
            }
        }
        0.0
    };
    let full = parse_avg10("full ");
    let some = parse_avg10("some ");
    Ok(if full >= 10.0 {
        MemoryPressure::Critical
    } else if some >= 10.0 {
        MemoryPressure::Warn
    } else {
        MemoryPressure::Normal
    })
}

pub fn available_mb() -> io::Result<Option<u64>> {
    let text = fs::read_to_string("/proc/meminfo")?;
    for line in text.lines() {
        if let Some(rest) = line.strip_prefix("MemAvailable:") {
            if let Some(num) = rest.split_ascii_whitespace().next() {
                if let Ok(kb) = num.parse::<u64>() {
                    if kb > 0 {
                        return Ok(Some(kb / 1024));
                    }
                }
            }
        }
    }
    Ok(None)
}

fn listen_inodes(path: &str, port: u16, out: &mut HashSet<String>) {
    let Ok(text) = fs::read_to_string(path) else {
        return;
    };
    for line in text.lines().skip(1) {
        let cols: Vec<&str> = line.split_ascii_whitespace().collect();
        if cols.len() < 10 || cols[3] != "0A" {
            continue;
        }
        let Some((_, hex_port)) = cols[1].rsplit_once(':') else {
            continue;
        };
        if u16::from_str_radix(hex_port, 16).ok() == Some(port) {
            out.insert(format!("socket:[{}]", cols[9]));
        }
    }
}

pub fn listening(port: u16) -> io::Result<Vec<i32>> {
    let mut targets = HashSet::new();
    listen_inodes("/proc/net/tcp", port, &mut targets);
    listen_inodes("/proc/net/tcp6", port, &mut targets);
    if targets.is_empty() {
        return Ok(Vec::new());
    }
    let mut pids = Vec::new();
    for pid in proc_pids()? {
        let Ok(entries) = fs::read_dir(format!("/proc/{}/fd", pid)) else {
            continue;
        };
        for entry in entries.flatten() {
            if let Ok(link) = fs::read_link(entry.path()) {
                if let Some(s) = link.to_str() {
                    if targets.contains(s) {
                        pids.push(pid);
                        break;
                    }
                }
            }
        }
    }
    pids.sort_unstable();
    pids.dedup();
    Ok(pids)
}

pub fn landlock_abi() -> i32 {
    let abi = unsafe {
        libc::syscall(
            libc::SYS_landlock_create_ruleset,
            std::ptr::null::<libc::c_void>(),
            0usize,
            LANDLOCK_CREATE_RULESET_VERSION,
        )
    };
    if abi < 0 {
        0
    } else {
        abi as i32
    }
}

pub fn scan_cmd(markers: &[String]) -> i32 {
    let Ok(pids) = proc_pids() else {
        return 1;
    };
    let self_pid = std::process::id() as i32;
    let tick_ns = 1_000_000_000u64 / clk_tck().max(1);
    let ps = page_size();
    let mut out = io::BufWriter::new(io::stdout().lock());

    for pid in pids {
        if pid <= 1 || pid == self_pid {
            continue;
        }
        for marker in markers {
            let group_pgid = marker
                .strip_prefix("pgid:")
                .and_then(|s| s.parse::<i32>().ok());
            if group_pgid.is_none() {
                let marker_path = format!("/proc/{}/root/run/deep/{}", pid, marker);
                let Ok(cpath) = CString::new(marker_path) else {
                    continue;
                };
                if unsafe { libc::access(cpath.as_ptr(), libc::F_OK) } != 0 {
                    continue;
                }
            }
            let Ok(st) = read_proc_stat(pid) else {
                continue;
            };
            if let Some(want) = group_pgid {
                if st.pgid != want {
                    continue;
                }
            }
            let pages: u64 = fs::read_to_string(format!("/proc/{}/statm", pid))
                .ok()
                .and_then(|s| {
                    s.split_ascii_whitespace()
                        .nth(1)
                        .and_then(|v| v.parse().ok())
                })
                .unwrap_or(0);
            let cpu = (st.utime as u128 + st.stime as u128).saturating_mul(tick_ns as u128) as u64;
            let bytes = pages.saturating_mul(ps);
            let _ = writeln!(
                out,
                "{} {} {} {} {} {}",
                marker, pid, st.ppid, st.pgid, bytes, cpu
            );
        }
    }
    let _ = out.flush();
    0
}

fn opens_device(node: &std::ffi::CStr) -> bool {
    let fd = unsafe {
        libc::open(
            node.as_ptr(),
            libc::O_RDONLY | libc::O_NONBLOCK | libc::O_CLOEXEC,
        )
    };
    if fd < 0 {
        return false;
    }
    unsafe { libc::close(fd) };
    true
}

pub fn devices_cmd(file: &str) -> i32 {
    let mut out = match OpenOptions::new().create(true).append(true).open(file) {
        Ok(f) => f,
        Err(e) => {
            eprintln!("{}: {}", file, e);
            return 2;
        }
    };
    let items: [(&str, &std::ffi::CStr); 4] = [
        ("camera", c"/dev/video0"),
        ("microphone", c"/dev/snd/controlC0"),
        ("audio-output", c"/dev/snd/controlC0"),
        ("screen-capture", c"/dev/dri/card0"),
    ];
    for (name, node) in items {
        let _ = writeln!(
            out,
            "{{\"device\":\"{}\",\"sandbox\":\"{}\"}}",
            name,
            if opens_device(node) { "allow" } else { "deny" }
        );
    }
    let _ = out.flush();
    0
}

pub fn c_errno_string(err: c_int) -> String {
    if err == libc::EPERM {
        return "EPERM".to_string();
    }
    if err == libc::EACCES {
        return "EACCES".to_string();
    }
    unsafe {
        std::ffi::CStr::from_ptr(libc::strerror(err))
            .to_string_lossy()
            .into_owned()
    }
}
