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

#[cfg(target_os = "linux")]
use linux as os;
#[cfg(target_os = "macos")]
use macos as os;
use std::io::{self, BufRead, BufWriter, Write};

pub use os::{
    available_mb, group_cpu, group_members, listening, memory_pressure, open_under, spent,
    start_now, table, token_of,
};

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

#[cfg(any(target_os = "macos", target_os = "linux"))]
pub(crate) fn spellings(dir: &str) -> Vec<Vec<u8>> {
    let trimmed = trim_dir(dir);
    let mut dirs = vec![trimmed.as_bytes().to_vec()];
    if let Ok(canon) = std::fs::canonicalize(trimmed) {
        if let Some(s) = canon.to_str() {
            let ct = trim_dir(s).as_bytes().to_vec();
            if ct != dirs[0] {
                dirs.push(ct);
            }
        }
    }
    dirs
}

fn unsupported<T>() -> io::Result<T> {
    Err(io::Error::new(
        io::ErrorKind::Unsupported,
        "unsupported platform",
    ))
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
mod os {
    use super::*;

    pub fn table(_: Option<&[i32]>) -> io::Result<Vec<ProcEntry>> {
        unsupported()
    }
    pub fn start_now(_: i32) -> io::Result<Option<String>> {
        unsupported()
    }
    pub fn group_members(_: i32) -> io::Result<Vec<i32>> {
        unsupported()
    }
    pub fn group_cpu(_: i32) -> io::Result<String> {
        unsupported()
    }
    pub fn spent(_: &[i32]) -> io::Result<u64> {
        unsupported()
    }
    pub fn token_of(_: i32) -> TokenRead {
        TokenRead::Unknown
    }
    pub fn open_under(_: &str, _: i32) -> io::Result<Vec<OpenProcess>> {
        unsupported()
    }
    pub fn memory_pressure() -> io::Result<MemoryPressure> {
        unsupported()
    }
    pub fn available_mb() -> io::Result<Option<u64>> {
        unsupported()
    }
    pub fn listening(_: u16) -> io::Result<Vec<i32>> {
        unsupported()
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
        unsupported()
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
        unsupported()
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
        unsupported()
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
        unsupported()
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
        unsupported()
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
        unsupported()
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

type Answer = Result<(usize, String), String>;

fn failed(e: io::Error) -> String {
    clean_single_line(&e.to_string())
}

fn single(text: impl std::fmt::Display) -> Answer {
    Ok((1, format!("{text}\n")))
}

fn spaced(pids: Vec<i32>) -> Answer {
    let pids: Vec<String> = pids.iter().map(i32::to_string).collect();
    single(pids.join(" "))
}

fn kept(value: Option<Vec<u8>>) -> Answer {
    single(value.map_or("N".to_string(), |v| format!("V {}", encode_hex(&v))))
}

fn done(result: Result<(), String>) -> Answer {
    result.map(|()| (0, String::new()))
}

fn number<T: std::str::FromStr>(token: Option<&str>, what: &str) -> Result<T, String> {
    token
        .and_then(|s| s.parse().ok())
        .ok_or_else(|| format!("invalid {what}"))
}

fn pids_in(parts: std::str::SplitWhitespace<'_>) -> Result<Vec<i32>, String> {
    parts.map(|token| number(Some(token), "pid")).collect()
}

fn answer(cmd: &str, mut parts: std::str::SplitWhitespace<'_>) -> Answer {
    use std::fmt::Write as _;
    let args = || format!("invalid {cmd} args");
    let encoding = || format!("invalid {cmd} encoding");
    let text_in = |hex: Option<&str>| hex.and_then(|h| decode_hex(h).ok()).ok_or_else(args);
    let bytes_in = |hex: Option<&str>| hex.and_then(|h| decode_hex_bytes(h).ok()).ok_or_else(args);
    match cmd {
        "table" => {
            let pids = pids_in(parts)?;
            let rows = table((!pids.is_empty()).then_some(pids.as_slice())).map_err(failed)?;
            let mut text = String::new();
            for r in &rows {
                let _ = writeln!(text, "{}\t{}\t{}\t{}", r.pid, r.ppid, r.pgid, r.start);
            }
            Ok((rows.len(), text))
        }
        "members" => spaced(group_members(number(parts.next(), "pgid")?).map_err(failed)?),
        "cpu" => single(group_cpu(number(parts.next(), "pgid")?).map_err(failed)?),
        "spent" => single(spent(&pids_in(parts)?).map_err(failed)?),
        "token" => single(match token_of(number(parts.next(), "pid")?) {
            TokenRead::Present(hash) => format!("P {hash}"),
            TokenRead::None => "N".to_string(),
            TokenRead::Unknown => "U".to_string(),
        }),
        "open" => {
            let exclude = parts.next().and_then(|s| s.parse::<i32>().ok());
            let (Some(exclude), Some(dir)) = (exclude, parts.next()) else {
                return Err(args());
            };
            let rows = open_under(&decode_hex(dir)?, exclude).map_err(failed)?;
            let mut text = String::new();
            for r in &rows {
                let _ = writeln!(text, "{}\t{}", r.pid, clean_single_line(&r.command));
            }
            Ok((rows.len(), text))
        }
        "pressure" => single(memory_pressure().map_err(failed)?.as_str()),
        "available" => match available_mb().map_err(failed)? {
            Some(mb) => single(mb),
            None => done(Ok(())),
        },
        "listening" => spaced(listening(number(parts.next(), "port")?).map_err(failed)?),
        "kc-get" => {
            let (Some(s), Some(a), Some(k)) = (parts.next(), parts.next(), parts.next()) else {
                return Err(args());
            };
            let (Ok(svc), Ok(acct), Ok(kc)) = (decode_hex(s), decode_opt_hex(a), decode_opt_hex(k))
            else {
                return Err(encoding());
            };
            let read = keychain_get(&svc, acct.as_deref(), kc.as_deref());
            kept(read.map_err(|code| code.to_string())?)
        }
        "kc-set" => {
            let (Some(s), Some(a), Some(v), Some(k)) =
                (parts.next(), parts.next(), parts.next(), parts.next())
            else {
                return Err(args());
            };
            let (Ok(svc), Ok(acct), Ok(val), Ok(kc)) = (
                decode_hex(s),
                decode_hex(a),
                decode_hex_bytes(v),
                decode_opt_hex(k),
            ) else {
                return Err(encoding());
            };
            done(keychain_set(&svc, &acct, &val, kc.as_deref()).map_err(|code| code.to_string()))
        }
        "kc-del" => {
            let (Some(s), Some(a), Some(k)) = (parts.next(), parts.next(), parts.next()) else {
                return Err(args());
            };
            let (Ok(svc), Ok(acct), Ok(kc)) = (decode_hex(s), decode_hex(a), decode_opt_hex(k))
            else {
                return Err(encoding());
            };
            done(keychain_delete(&svc, &acct, kc.as_deref()).map_err(|code| code.to_string()))
        }
        "ss-get" | "cm-get" => {
            let (svc, acct) = (text_in(parts.next())?, text_in(parts.next())?);
            let read = if cmd == "ss-get" {
                secret_service_get(&svc, &acct)
            } else {
                credential_get(&svc, &acct)
            };
            kept(read.map_err(failed)?)
        }
        "ss-set" => {
            let (svc, acct) = (text_in(parts.next())?, text_in(parts.next())?);
            let (label, val) = (text_in(parts.next())?, bytes_in(parts.next())?);
            done(secret_service_set(&svc, &acct, &label, &val).map_err(failed))
        }
        "cm-set" => {
            let (svc, acct) = (text_in(parts.next())?, text_in(parts.next())?);
            let val = bytes_in(parts.next())?;
            done(credential_set(&svc, &acct, &val).map_err(failed))
        }
        "ss-del" | "cm-del" => {
            let (svc, acct) = (text_in(parts.next())?, text_in(parts.next())?);
            let deleted = if cmd == "ss-del" {
                secret_service_delete(&svc, &acct)
            } else {
                credential_delete(&svc, &acct)
            };
            done(deleted.map_err(failed))
        }
        _ => Err("unknown command".to_string()),
    }
}

pub fn serve_loop<R: BufRead, W: Write>(reader: R, writer: W) -> io::Result<()> {
    let mut out = BufWriter::with_capacity(64 * 1024, writer);
    for line in reader.lines() {
        let line = match line {
            Ok(l) => l,
            Err(e) if e.kind() == io::ErrorKind::UnexpectedEof => break,
            Err(e) => return Err(e),
        };
        let mut parts = line.split_whitespace();
        let Some(cmd) = parts.next() else {
            continue;
        };
        match answer(cmd, parts) {
            Ok((lines, text)) => write!(out, "OK {lines}\n{text}")?,
            Err(why) => writeln!(out, "ERR {why}")?,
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
