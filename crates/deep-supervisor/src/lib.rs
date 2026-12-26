#[cfg(unix)]
pub mod cli;
#[cfg(target_os = "linux")]
pub mod confine;
#[cfg(target_os = "linux")]
pub mod linux;
#[cfg(target_os = "macos")]
pub mod macos;
#[cfg(target_os = "linux")]
mod secret_service;
#[cfg(windows)]
pub mod windows;

use std::io::{self, BufRead, BufWriter, Write};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProcEntry {
    pub pid: i32,
    pub ppid: i32,
    pub pgid: i32,
    pub start: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OpenProcess {
    pub pid: i32,
    pub command: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MemoryPressure {
    Normal,
    Warn,
    Critical,
}

impl MemoryPressure {
    pub fn as_str(self) -> &'static str {
        match self {
            MemoryPressure::Normal => "normal",
            MemoryPressure::Warn => "warn",
            MemoryPressure::Critical => "critical",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TokenRead {
    Present(String),
    None,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Alive {
    Alive,
    Dead,
    Unknown,
}

#[cfg(unix)]
pub fn sha256_hex(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(bytes);
    let mut out = String::with_capacity(64);
    const HEX: &[u8; 16] = b"0123456789abcdef";
    for b in digest {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0xf) as usize] as char);
    }
    out
}

#[cfg(unix)]
pub fn format_lstart(sec: i64) -> String {
    extern "C" {
        fn tzset();
    }
    use std::sync::Once;
    static TZ: Once = Once::new();
    TZ.call_once(|| unsafe {
        tzset();
    });
    const DAYS: [&str; 7] = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const MONTHS: [&str; 12] = [
        "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    #[allow(deprecated)]
    let t = sec as libc::time_t;
    let mut tm: libc::tm = unsafe { std::mem::zeroed() };
    let ptr = unsafe { libc::localtime_r(&t, &mut tm) };
    if ptr.is_null() {
        return String::new();
    }
    let wday = DAYS.get(tm.tm_wday as usize).copied().unwrap_or("Sun");
    let mon = MONTHS.get(tm.tm_mon as usize).copied().unwrap_or("Jan");
    format!(
        "{} {} {:2} {:02}:{:02}:{:02} {}",
        wday,
        mon,
        tm.tm_mday,
        tm.tm_hour,
        tm.tm_min,
        tm.tm_sec,
        tm.tm_year + 1900
    )
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
pub(crate) fn path_under(path: &[u8], dir: &[u8]) -> bool {
    if dir == b"/" {
        return path.starts_with(b"/");
    }
    if path.len() == dir.len() {
        return path == dir;
    }
    path.len() > dir.len() && path.starts_with(dir) && path[dir.len()] == b'/'
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
pub(crate) fn trim_dir(dir: &str) -> &str {
    if dir == "/" {
        "/"
    } else {
        dir.trim_end_matches('/')
    }
}

#[cfg(unix)]
pub fn process_alive(pid: i32) -> Alive {
    let rc = unsafe { libc::kill(pid as libc::pid_t, 0) };
    if rc == 0 {
        return Alive::Alive;
    }
    match io::Error::last_os_error().raw_os_error() {
        Some(libc::EPERM) => Alive::Alive,
        Some(libc::ESRCH) => Alive::Dead,
        _ => Alive::Unknown,
    }
}

#[cfg(not(unix))]
pub fn process_alive(_pid: i32) -> Alive {
    Alive::Unknown
}

pub fn table(pids: Option<&[i32]>) -> io::Result<Vec<ProcEntry>> {
    #[cfg(target_os = "macos")]
    {
        macos::table(pids)
    }
    #[cfg(target_os = "linux")]
    {
        linux::table(pids)
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        let _ = pids;
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "unsupported platform",
        ))
    }
}

pub fn start_now(pid: i32) -> io::Result<Option<String>> {
    #[cfg(target_os = "macos")]
    {
        macos::start_now(pid)
    }
    #[cfg(target_os = "linux")]
    {
        linux::start_now(pid)
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        let _ = pid;
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "unsupported platform",
        ))
    }
}

pub fn group_members(pgid: i32) -> io::Result<Vec<i32>> {
    #[cfg(target_os = "macos")]
    {
        macos::group_members(pgid)
    }
    #[cfg(target_os = "linux")]
    {
        linux::group_members(pgid)
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        let _ = pgid;
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "unsupported platform",
        ))
    }
}

pub fn spent(pids: &[i32]) -> io::Result<u64> {
    #[cfg(target_os = "macos")]
    {
        macos::spent(pids)
    }
    #[cfg(target_os = "linux")]
    {
        linux::spent(pids)
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        let _ = pids;
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "unsupported platform",
        ))
    }
}

pub fn group_cpu(pgid: i32) -> io::Result<String> {
    #[cfg(target_os = "macos")]
    {
        macos::group_cpu(pgid)
    }
    #[cfg(target_os = "linux")]
    {
        linux::group_cpu(pgid)
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        let _ = pgid;
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "unsupported platform",
        ))
    }
}

pub fn token_of(pid: i32) -> TokenRead {
    #[cfg(target_os = "macos")]
    {
        macos::token_of(pid)
    }
    #[cfg(target_os = "linux")]
    {
        linux::token_of(pid)
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        let _ = pid;
        TokenRead::Unknown
    }
}

pub fn open_under(dir: &str, exclude_pid: i32) -> io::Result<Vec<OpenProcess>> {
    #[cfg(target_os = "macos")]
    {
        macos::open_under(dir, exclude_pid)
    }
    #[cfg(target_os = "linux")]
    {
        linux::open_under(dir, exclude_pid)
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        let _ = (dir, exclude_pid);
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "unsupported platform",
        ))
    }
}

pub fn memory_pressure() -> io::Result<MemoryPressure> {
    #[cfg(target_os = "macos")]
    {
        macos::memory_pressure()
    }
    #[cfg(target_os = "linux")]
    {
        linux::memory_pressure()
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "unsupported platform",
        ))
    }
}

pub fn available_mb() -> io::Result<Option<u64>> {
    #[cfg(target_os = "macos")]
    {
        macos::available_mb()
    }
    #[cfg(target_os = "linux")]
    {
        linux::available_mb()
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "unsupported platform",
        ))
    }
}

pub fn listening(port: u16) -> io::Result<Vec<i32>> {
    #[cfg(target_os = "macos")]
    {
        macos::listening(port)
    }
    #[cfg(target_os = "linux")]
    {
        linux::listening(port)
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        let _ = port;
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "unsupported platform",
        ))
    }
}

#[cfg(unix)]
pub fn mkfifo(path: &str, mode: u32) -> io::Result<()> {
    let cpath = std::ffi::CString::new(path)
        .map_err(|_| io::Error::new(io::ErrorKind::InvalidInput, "nul in fifo path"))?;
    let rc = unsafe { libc::mkfifo(cpath.as_ptr(), mode as libc::mode_t) };
    if rc == 0 {
        Ok(())
    } else {
        Err(io::Error::last_os_error())
    }
}

#[cfg(not(unix))]
pub fn mkfifo(_path: &str, _mode: u32) -> io::Result<()> {
    Err(io::Error::new(
        io::ErrorKind::Unsupported,
        "unsupported platform",
    ))
}

pub fn keychain_get(
    service: &str,
    account: Option<&str>,
    keychain_path: Option<&str>,
) -> Result<Option<Vec<u8>>, i32> {
    #[cfg(target_os = "macos")]
    {
        macos::keychain_get(service, account, keychain_path)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (service, account, keychain_path);
        Err(-1)
    }
}

pub fn keychain_set(
    service: &str,
    account: &str,
    value: &[u8],
    keychain_path: Option<&str>,
) -> Result<(), i32> {
    #[cfg(target_os = "macos")]
    {
        macos::keychain_set(service, account, value, keychain_path)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (service, account, value, keychain_path);
        Err(-1)
    }
}

pub fn keychain_delete(
    service: &str,
    account: &str,
    keychain_path: Option<&str>,
) -> Result<(), i32> {
    #[cfg(target_os = "macos")]
    {
        macos::keychain_delete(service, account, keychain_path)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (service, account, keychain_path);
        Err(-1)
    }
}

pub fn secret_service_get(service: &str, account: &str) -> io::Result<Option<Vec<u8>>> {
    #[cfg(target_os = "linux")]
    {
        secret_service::get(&[("service", service), ("account", account)])
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (service, account);
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "unsupported platform",
        ))
    }
}

pub fn secret_service_set(
    service: &str,
    account: &str,
    label: &str,
    value: &[u8],
) -> io::Result<()> {
    #[cfg(target_os = "linux")]
    {
        secret_service::set(&[("service", service), ("account", account)], label, value)
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (service, account, label, value);
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "unsupported platform",
        ))
    }
}

pub fn secret_service_delete(service: &str, account: &str) -> io::Result<()> {
    #[cfg(target_os = "linux")]
    {
        secret_service::delete(&[("service", service), ("account", account)])
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (service, account);
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "unsupported platform",
        ))
    }
}

pub fn credential_get(service: &str, account: &str) -> io::Result<Option<Vec<u8>>> {
    #[cfg(windows)]
    {
        windows::credential_get(service, account)
    }
    #[cfg(not(windows))]
    {
        let _ = (service, account);
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "unsupported platform",
        ))
    }
}

pub fn credential_set(service: &str, account: &str, value: &[u8]) -> io::Result<()> {
    #[cfg(windows)]
    {
        windows::credential_set(service, account, value)
    }
    #[cfg(not(windows))]
    {
        let _ = (service, account, value);
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "unsupported platform",
        ))
    }
}

pub fn credential_delete(service: &str, account: &str) -> io::Result<()> {
    #[cfg(windows)]
    {
        windows::credential_delete(service, account)
    }
    #[cfg(not(windows))]
    {
        let _ = (service, account);
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "unsupported platform",
        ))
    }
}

fn encode_hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0xf) as usize] as char);
    }
    out
}

fn decode_hex_bytes(hex: &str) -> Result<Vec<u8>, &'static str> {
    let bytes = hex.as_bytes();
    if !bytes.len().is_multiple_of(2) {
        return Err("odd hex length");
    }
    let mut out = Vec::with_capacity(bytes.len() / 2);
    let val = |b: u8| -> Result<u8, &'static str> {
        match b {
            b'0'..=b'9' => Ok(b - b'0'),
            b'a'..=b'f' => Ok(b - b'a' + 10),
            b'A'..=b'F' => Ok(b - b'A' + 10),
            _ => Err("invalid hex digit"),
        }
    };
    for pair in bytes.as_chunks::<2>().0 {
        out.push((val(pair[0])? << 4) | val(pair[1])?);
    }
    Ok(out)
}

fn decode_hex(hex: &str) -> Result<String, &'static str> {
    String::from_utf8(decode_hex_bytes(hex)?).map_err(|_| "invalid utf-8")
}

fn decode_opt_hex(tok: &str) -> Result<Option<String>, &'static str> {
    if tok == "-" {
        Ok(None)
    } else {
        decode_hex(tok).map(Some)
    }
}

fn clean_single_line(text: &str) -> String {
    text.chars()
        .map(|c| {
            if c == '\n' || c == '\r' || c == '\t' {
                ' '
            } else {
                c
            }
        })
        .collect()
}

pub fn serve_loop<R: BufRead, W: Write>(reader: R, writer: W) -> io::Result<()> {
    let mut out = BufWriter::with_capacity(64 * 1024, writer);
    for line in reader.lines() {
        let line = match line {
            Ok(l) => l,
            Err(e) if e.kind() == io::ErrorKind::UnexpectedEof => break,
            Err(e) => return Err(e),
        };
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let Some(cmd) = parts.next() else {
            continue;
        };
        match cmd {
            "table" => {
                let mut pids = Vec::new();
                let mut bad = false;
                for tok in parts {
                    match tok.parse::<i32>() {
                        Ok(p) => pids.push(p),
                        Err(_) => {
                            bad = true;
                            break;
                        }
                    }
                }
                if bad {
                    writeln!(out, "ERR invalid pid")?;
                } else {
                    let arg = if pids.is_empty() {
                        None
                    } else {
                        Some(pids.as_slice())
                    };
                    match table(arg) {
                        Ok(rows) => {
                            writeln!(out, "OK {}", rows.len())?;
                            for r in rows {
                                writeln!(out, "{}\t{}\t{}\t{}", r.pid, r.ppid, r.pgid, r.start)?;
                            }
                        }
                        Err(e) => writeln!(out, "ERR {}", clean_single_line(&e.to_string()))?,
                    }
                }
            }
            "start" => match parts.next().and_then(|s| s.parse::<i32>().ok()) {
                Some(pid) => match start_now(pid) {
                    Ok(Some(s)) => writeln!(out, "OK 1\n{}", s)?,
                    Ok(None) => writeln!(out, "OK 0")?,
                    Err(e) => writeln!(out, "ERR {}", clean_single_line(&e.to_string()))?,
                },
                None => writeln!(out, "ERR invalid pid")?,
            },
            "members" => match parts.next().and_then(|s| s.parse::<i32>().ok()) {
                Some(pgid) => match group_members(pgid) {
                    Ok(pids) => {
                        writeln!(out, "OK 1")?;
                        for (i, pid) in pids.iter().enumerate() {
                            if i > 0 {
                                write!(out, " ")?;
                            }
                            write!(out, "{}", pid)?;
                        }
                        writeln!(out)?;
                    }
                    Err(e) => writeln!(out, "ERR {}", clean_single_line(&e.to_string()))?,
                },
                None => writeln!(out, "ERR invalid pgid")?,
            },
            "cpu" => match parts.next().and_then(|s| s.parse::<i32>().ok()) {
                Some(pgid) => match group_cpu(pgid) {
                    Ok(s) => writeln!(out, "OK 1\n{}", s)?,
                    Err(e) => writeln!(out, "ERR {}", clean_single_line(&e.to_string()))?,
                },
                None => writeln!(out, "ERR invalid pgid")?,
            },
            "spent" => match parts
                .map(str::parse)
                .collect::<Result<Vec<i32>, _>>()
                .map_err(io::Error::other)
                .and_then(|pids| spent(&pids))
            {
                Ok(ns) => writeln!(out, "OK 1\n{}", ns)?,
                Err(e) => writeln!(out, "ERR {}", clean_single_line(&e.to_string()))?,
            },
            "token" => match parts.next().and_then(|s| s.parse::<i32>().ok()) {
                Some(pid) => match token_of(pid) {
                    TokenRead::Present(hash) => writeln!(out, "OK 1\nP {}", hash)?,
                    TokenRead::None => writeln!(out, "OK 1\nN")?,
                    TokenRead::Unknown => writeln!(out, "OK 1\nU")?,
                },
                None => writeln!(out, "ERR invalid pid")?,
            },
            "open" => {
                let exclude = parts.next().and_then(|s| s.parse::<i32>().ok());
                let dir_hex = parts.next();
                match (exclude, dir_hex) {
                    (Some(ex), Some(hex)) => match decode_hex(hex) {
                        Ok(dir) => match open_under(&dir, ex) {
                            Ok(rows) => {
                                writeln!(out, "OK {}", rows.len())?;
                                for r in rows {
                                    writeln!(out, "{}\t{}", r.pid, clean_single_line(&r.command))?;
                                }
                            }
                            Err(e) => writeln!(out, "ERR {}", clean_single_line(&e.to_string()))?,
                        },
                        Err(msg) => writeln!(out, "ERR {}", msg)?,
                    },
                    _ => writeln!(out, "ERR invalid open args")?,
                }
            }
            "pressure" => match memory_pressure() {
                Ok(level) => writeln!(out, "OK 1\n{}", level.as_str())?,
                Err(e) => writeln!(out, "ERR {}", clean_single_line(&e.to_string()))?,
            },
            "available" => match available_mb() {
                Ok(Some(mb)) => writeln!(out, "OK 1\n{}", mb)?,
                Ok(None) => writeln!(out, "OK 0")?,
                Err(e) => writeln!(out, "ERR {}", clean_single_line(&e.to_string()))?,
            },
            "listening" => match parts.next().and_then(|s| s.parse::<u16>().ok()) {
                Some(port) => match listening(port) {
                    Ok(pids) => {
                        writeln!(out, "OK 1")?;
                        for (i, pid) in pids.iter().enumerate() {
                            if i > 0 {
                                write!(out, " ")?;
                            }
                            write!(out, "{}", pid)?;
                        }
                        writeln!(out)?;
                    }
                    Err(e) => writeln!(out, "ERR {}", clean_single_line(&e.to_string()))?,
                },
                None => writeln!(out, "ERR invalid port")?,
            },
            "mkfifo" => {
                let mode = parts.next().and_then(|s| u32::from_str_radix(s, 8).ok());
                let path_hex = parts.next();
                match (mode, path_hex) {
                    (Some(m), Some(hex)) => match decode_hex(hex) {
                        Ok(path) => match mkfifo(&path, m) {
                            Ok(()) => writeln!(out, "OK 0")?,
                            Err(e) => writeln!(out, "ERR {}", clean_single_line(&e.to_string()))?,
                        },
                        Err(msg) => writeln!(out, "ERR {}", msg)?,
                    },
                    _ => writeln!(out, "ERR invalid mkfifo args")?,
                }
            }
            "kc-get" => match (parts.next(), parts.next(), parts.next()) {
                (Some(s_hex), Some(a_tok), Some(k_tok)) => {
                    match (
                        decode_hex(s_hex),
                        decode_opt_hex(a_tok),
                        decode_opt_hex(k_tok),
                    ) {
                        (Ok(svc), Ok(acct), Ok(kc)) => {
                            match keychain_get(&svc, acct.as_deref(), kc.as_deref()) {
                                Ok(Some(bytes)) => writeln!(out, "OK 1\nV {}", encode_hex(&bytes))?,
                                Ok(None) => writeln!(out, "OK 1\nN")?,
                                Err(code) => writeln!(out, "ERR {}", code)?,
                            }
                        }
                        _ => writeln!(out, "ERR invalid kc-get encoding")?,
                    }
                }
                _ => writeln!(out, "ERR invalid kc-get args")?,
            },
            "kc-set" => match (parts.next(), parts.next(), parts.next(), parts.next()) {
                (Some(s_hex), Some(a_hex), Some(v_hex), Some(k_tok)) => match (
                    decode_hex(s_hex),
                    decode_hex(a_hex),
                    decode_hex_bytes(v_hex),
                    decode_opt_hex(k_tok),
                ) {
                    (Ok(svc), Ok(acct), Ok(val), Ok(kc)) => {
                        match keychain_set(&svc, &acct, &val, kc.as_deref()) {
                            Ok(()) => writeln!(out, "OK 0")?,
                            Err(code) => writeln!(out, "ERR {}", code)?,
                        }
                    }
                    _ => writeln!(out, "ERR invalid kc-set encoding")?,
                },
                _ => writeln!(out, "ERR invalid kc-set args")?,
            },
            "kc-del" => match (parts.next(), parts.next(), parts.next()) {
                (Some(s_hex), Some(a_hex), Some(k_tok)) => {
                    match (decode_hex(s_hex), decode_hex(a_hex), decode_opt_hex(k_tok)) {
                        (Ok(svc), Ok(acct), Ok(kc)) => {
                            match keychain_delete(&svc, &acct, kc.as_deref()) {
                                Ok(()) => writeln!(out, "OK 0")?,
                                Err(code) => writeln!(out, "ERR {}", code)?,
                            }
                        }
                        _ => writeln!(out, "ERR invalid kc-del encoding")?,
                    }
                }
                _ => writeln!(out, "ERR invalid kc-del args")?,
            },
            "ss-get" => match (parts.next().map(decode_hex), parts.next().map(decode_hex)) {
                (Some(Ok(svc)), Some(Ok(acct))) => match secret_service_get(&svc, &acct) {
                    Ok(Some(bytes)) => writeln!(out, "OK 1\nV {}", encode_hex(&bytes))?,
                    Ok(None) => writeln!(out, "OK 1\nN")?,
                    Err(e) => writeln!(out, "ERR {}", clean_single_line(&e.to_string()))?,
                },
                _ => writeln!(out, "ERR invalid ss-get args")?,
            },
            "ss-set" => match (
                parts.next().map(decode_hex),
                parts.next().map(decode_hex),
                parts.next().map(decode_hex),
                parts.next().map(decode_hex_bytes),
            ) {
                (Some(Ok(svc)), Some(Ok(acct)), Some(Ok(label)), Some(Ok(val))) => {
                    match secret_service_set(&svc, &acct, &label, &val) {
                        Ok(()) => writeln!(out, "OK 0")?,
                        Err(e) => writeln!(out, "ERR {}", clean_single_line(&e.to_string()))?,
                    }
                }
                _ => writeln!(out, "ERR invalid ss-set args")?,
            },
            "ss-del" => match (parts.next().map(decode_hex), parts.next().map(decode_hex)) {
                (Some(Ok(svc)), Some(Ok(acct))) => match secret_service_delete(&svc, &acct) {
                    Ok(()) => writeln!(out, "OK 0")?,
                    Err(e) => writeln!(out, "ERR {}", clean_single_line(&e.to_string()))?,
                },
                _ => writeln!(out, "ERR invalid ss-del args")?,
            },
            "cm-get" => match (parts.next().map(decode_hex), parts.next().map(decode_hex)) {
                (Some(Ok(svc)), Some(Ok(acct))) => match credential_get(&svc, &acct) {
                    Ok(Some(bytes)) => writeln!(out, "OK 1\nV {}", encode_hex(&bytes))?,
                    Ok(None) => writeln!(out, "OK 1\nN")?,
                    Err(e) => writeln!(out, "ERR {}", clean_single_line(&e.to_string()))?,
                },
                _ => writeln!(out, "ERR invalid cm-get args")?,
            },
            "cm-set" => match (
                parts.next().map(decode_hex),
                parts.next().map(decode_hex),
                parts.next().map(decode_hex_bytes),
            ) {
                (Some(Ok(svc)), Some(Ok(acct)), Some(Ok(val))) => {
                    match credential_set(&svc, &acct, &val) {
                        Ok(()) => writeln!(out, "OK 0")?,
                        Err(e) => writeln!(out, "ERR {}", clean_single_line(&e.to_string()))?,
                    }
                }
                _ => writeln!(out, "ERR invalid cm-set args")?,
            },
            "cm-del" => match (parts.next().map(decode_hex), parts.next().map(decode_hex)) {
                (Some(Ok(svc)), Some(Ok(acct))) => match credential_delete(&svc, &acct) {
                    Ok(()) => writeln!(out, "OK 0")?,
                    Err(e) => writeln!(out, "ERR {}", clean_single_line(&e.to_string()))?,
                },
                _ => writeln!(out, "ERR invalid cm-del args")?,
            },
            _ => writeln!(out, "ERR unknown command")?,
        }
        out.flush()?;
    }
    Ok(())
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::process::{Command, Stdio};

    #[test]
    fn liveness_distinguishes_eperm_and_esrch() {
        assert_eq!(process_alive(1), Alive::Alive);
        let mut child = Command::new("/usr/bin/true").spawn().unwrap();
        let gone = child.id() as i32;
        let _ = child.wait();
        assert_eq!(process_alive(gone), Alive::Dead);
    }

    #[test]
    fn table_and_start_include_self() {
        let me = std::process::id() as i32;
        let all = table(None).unwrap();
        let entry = all.iter().find(|p| p.pid == me).expect("self in table");
        assert!(!entry.start.is_empty());
        let one = table(Some(&[me])).unwrap();
        assert_eq!(one.len(), 1);
        assert_eq!(one[0], *entry);
        assert_eq!(
            start_now(me).unwrap().as_deref(),
            Some(entry.start.as_str())
        );
    }

    #[test]
    fn group_reads_observe_own_group() {
        let pgid = unsafe { libc::getpgrp() };
        let members = group_members(pgid).unwrap();
        assert!(members.contains(&(std::process::id() as i32)));
        let cpu = group_cpu(pgid).unwrap();
        assert!(cpu.chars().any(|c| c.is_ascii_digit()));
    }

    #[test]
    fn spent_keeps_what_an_ended_child_used() {
        let me = std::process::id() as i32;
        let before = spent(&[me]).unwrap();
        let burn = "i=0; while [ $i -lt 100000 ]; do i=$((i+1)); done; times";
        let ran = std::process::Command::new("/bin/sh")
            .args(["-c", burn])
            .output()
            .unwrap();
        assert!(ran.status.success());
        let after = spent(&[me, 999_999_999]).unwrap();
        assert!(after - before > 20_000_000, "{} ns", after - before);
    }

    #[test]
    fn token_read_unknown_for_unreadable_and_present_for_self_env() {
        if unsafe { libc::geteuid() } != 0 {
            assert_eq!(token_of(1), TokenRead::Unknown);
        }
        assert_eq!(token_of(999_999_999), TokenRead::Unknown);
        let me = std::process::id() as i32;
        match token_of(me) {
            TokenRead::None | TokenRead::Present(_) => {}
            TokenRead::Unknown => panic!("self token should be readable"),
        }
    }

    #[test]
    fn open_under_detects_child_cwd_and_open_file() {
        let dir = std::env::temp_dir().join(format!("deep-sup-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let real = std::fs::canonicalize(&dir).unwrap();
        let real_str = real.to_str().unwrap();

        let mut child = Command::new("/bin/sleep")
            .arg("30")
            .current_dir(&real)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let cpid = child.id() as i32;
        let found = open_under(real_str, std::process::id() as i32).unwrap();
        let _ = child.kill();
        let _ = child.wait();
        let _ = std::fs::remove_dir_all(&dir);
        assert!(
            found.iter().any(|p| p.pid == cpid),
            "expected child pid {cpid} in {found:?}"
        );
    }

    #[test]
    fn memory_reads_succeed() {
        let _ = memory_pressure().unwrap();
        let mb = available_mb().unwrap();
        assert!(mb.is_some());
    }

    #[test]
    fn listening_finds_bound_port() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let pids = listening(port).unwrap();
        drop(listener);
        assert!(
            pids.contains(&(std::process::id() as i32)),
            "expected self pid in listeners for port {port}, got {pids:?}"
        );
    }

    #[test]
    fn mkfifo_creates_named_pipe() {
        use std::os::unix::fs::FileTypeExt;
        let path = std::env::temp_dir().join(format!("deep-sup-fifo-{}", std::process::id()));
        let _ = std::fs::remove_file(&path);
        mkfifo(path.to_str().unwrap(), 0o600).unwrap();
        let meta = std::fs::symlink_metadata(&path).unwrap();
        let _ = std::fs::remove_file(&path);
        assert!(meta.file_type().is_fifo());
    }
}
