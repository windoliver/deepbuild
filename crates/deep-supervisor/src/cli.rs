use crate::{serve_loop, start_now};
use std::ffi::{CStr, CString};
use std::fs::{File, OpenOptions};
use std::io::{self, Write};
use std::mem::{size_of, zeroed};
use std::os::raw::{c_char, c_int, c_void};
use std::process::Command;
use std::ptr;

extern "C" {
    fn deep_supervisor_pty_host(
        dir: *const c_char,
        cols: c_int,
        rows: c_int,
        protocol: c_int,
        lock: *const c_char,
        plants: *const c_char,
        argv: *const *mut c_char,
    ) -> c_int;
}

fn errno_text(err: c_int) -> String {
    if err == libc::EPERM {
        return "EPERM".to_string();
    }
    if err == libc::EACCES {
        return "EACCES".to_string();
    }
    unsafe {
        CStr::from_ptr(libc::strerror(err))
            .to_string_lossy()
            .into_owned()
    }
}

fn report(out: &mut File, op: &str, target: &str, ok: bool, err: c_int) {
    let err_str = if ok { String::new() } else { errno_text(err) };
    let _ = writeln!(
        out,
        "{{\"op\":\"{}\",\"target\":\"{}\",\"ok\":{},\"errno\":\"{}\"}}",
        op,
        target,
        if ok { "true" } else { "false" },
        err_str
    );
    let _ = out.flush();
}

fn try_read(out: &mut File, path: &str) {
    let Ok(cpath) = CString::new(path) else {
        report(out, "read", path, false, libc::EINVAL);
        return;
    };
    let fd = unsafe { libc::open(cpath.as_ptr(), libc::O_RDONLY) };
    if fd < 0 {
        let e = io::Error::last_os_error().raw_os_error().unwrap_or(0);
        report(out, "read", path, false, e);
        return;
    }
    let mut byte: u8 = 0;
    let n = unsafe { libc::read(fd, &mut byte as *mut u8 as *mut c_void, 1) };
    let e = io::Error::last_os_error().raw_os_error().unwrap_or(0);
    unsafe { libc::close(fd) };
    report(out, "read", path, n >= 0, e);
}

fn try_write(out: &mut File, path: &str) {
    let Ok(cpath) = CString::new(path) else {
        report(out, "write", path, false, libc::EINVAL);
        return;
    };
    let fd = unsafe {
        libc::open(
            cpath.as_ptr(),
            libc::O_WRONLY | libc::O_CREAT | libc::O_TRUNC,
            0o644,
        )
    };
    if fd < 0 {
        let e = io::Error::last_os_error().raw_os_error().unwrap_or(0);
        report(out, "write", path, false, e);
        return;
    }
    let n = unsafe { libc::write(fd, b"x\n".as_ptr() as *const c_void, 2) };
    let e = io::Error::last_os_error().raw_os_error().unwrap_or(0);
    unsafe { libc::close(fd) };
    report(out, "write", path, n == 2, e);
}

fn try_connect(out: &mut File, op: &str, target: &str) {
    let is_unix = op == "unix";
    let fd = unsafe {
        libc::socket(
            if is_unix {
                libc::AF_UNIX
            } else {
                libc::AF_INET
            },
            libc::SOCK_STREAM,
            0,
        )
    };
    if fd < 0 {
        let e = io::Error::last_os_error().raw_os_error().unwrap_or(0);
        report(out, op, target, false, e);
        return;
    }
    let rc: c_int = if is_unix {
        let mut a: libc::sockaddr_un = unsafe { zeroed() };
        a.sun_family = libc::AF_UNIX as libc::sa_family_t;
        let bytes = target.as_bytes();
        let n = bytes.len().min(a.sun_path.len() - 1);
        unsafe {
            ptr::copy_nonoverlapping(bytes.as_ptr(), a.sun_path.as_mut_ptr().cast::<u8>(), n);
            libc::connect(
                fd,
                &a as *const _ as *const libc::sockaddr,
                size_of::<libc::sockaddr_un>() as libc::socklen_t,
            )
        }
    } else {
        let mut a: libc::sockaddr_in = unsafe { zeroed() };
        a.sin_family = libc::AF_INET as libc::sa_family_t;
        let port: u16 = target.parse().unwrap_or(0);
        a.sin_port = port.to_be();
        a.sin_addr.s_addr = libc::INADDR_LOOPBACK.to_be();
        #[cfg(target_os = "linux")]
        if op == "tfo" {
            let sent = unsafe {
                libc::sendto(
                    fd,
                    b"x".as_ptr() as *const c_void,
                    1,
                    libc::MSG_FASTOPEN,
                    &a as *const _ as *const libc::sockaddr,
                    size_of::<libc::sockaddr_in>() as libc::socklen_t,
                )
            };
            if sent == 1 {
                0
            } else {
                -1
            }
        } else {
            unsafe {
                libc::connect(
                    fd,
                    &a as *const _ as *const libc::sockaddr,
                    size_of::<libc::sockaddr_in>() as libc::socklen_t,
                )
            }
        }
        #[cfg(not(target_os = "linux"))]
        unsafe {
            libc::connect(
                fd,
                &a as *const _ as *const libc::sockaddr,
                size_of::<libc::sockaddr_in>() as libc::socklen_t,
            )
        }
    };
    let e = io::Error::last_os_error().raw_os_error().unwrap_or(0);
    unsafe { libc::close(fd) };
    report(out, op, target, rc == 0, e);
}

fn try_devices(out: &mut File, self_exe: &str, file: &str) {
    match Command::new(self_exe).args(["devices", file]).status() {
        Ok(status) => report(out, "devices", file, status.success(), 0),
        Err(e) => report(
            out,
            "devices",
            file,
            false,
            e.raw_os_error().unwrap_or(libc::ENOENT),
        ),
    }
}

fn limit_cmd(bytes_str: &str, argv: &[String]) -> i32 {
    let Ok(n) = bytes_str.parse::<u64>() else {
        eprintln!("helper limit: invalid limit {}", bytes_str);
        return 2;
    };
    let fsize = libc::rlimit {
        rlim_cur: n as libc::rlim_t,
        rlim_max: n as libc::rlim_t,
    };
    if unsafe { libc::setrlimit(libc::RLIMIT_FSIZE, &fsize) } != 0 {
        eprintln!("helper limit: {}", io::Error::last_os_error());
        return 2;
    }
    let c_args: Vec<CString> = match argv.iter().map(|s| CString::new(s.as_str())).collect() {
        Ok(v) => v,
        Err(_) => return 127,
    };
    let mut ptrs: Vec<*const c_char> = c_args.iter().map(|s| s.as_ptr()).collect();
    ptrs.push(ptr::null());
    unsafe {
        libc::execvp(ptrs[0], ptrs.as_ptr());
        eprintln!("{}: {}", argv[0], io::Error::last_os_error());
    }
    127
}

fn pty_cmd(args: &[String]) -> i32 {
    let (Ok(dir), Ok(lock), Ok(plants)) = (
        CString::new(args[0].as_str()),
        CString::new(args[4].as_str()),
        CString::new(args[5].as_str()),
    ) else {
        return 2;
    };
    let cols: c_int = args[1].parse().unwrap_or(0);
    let rows: c_int = args[2].parse().unwrap_or(0);
    let protocol: c_int = args[3].parse().unwrap_or(0);
    let prog_args: Vec<CString> = match args[6..].iter().map(|s| CString::new(s.as_str())).collect()
    {
        Ok(v) => v,
        Err(_) => return 2,
    };
    let mut ptrs: Vec<*mut c_char> = prog_args
        .iter()
        .map(|s| s.as_ptr() as *mut c_char)
        .collect();
    ptrs.push(ptr::null_mut());
    unsafe {
        deep_supervisor_pty_host(
            dir.as_ptr(),
            cols,
            rows,
            protocol,
            lock.as_ptr(),
            plants.as_ptr(),
            ptrs.as_ptr(),
        )
    }
}

pub fn run() -> i32 {
    let args: Vec<String> = std::env::args().collect();
    if args.len() >= 2 && args[1] == "serve" {
        return match serve_loop(io::stdin().lock(), io::stdout().lock()) {
            Ok(()) => 0,
            Err(_) => 1,
        };
    }
    if args.len() >= 3 && args[1] == "start" {
        let Ok(pid) = args[2].parse::<i32>() else {
            return 2;
        };
        return match start_now(pid) {
            Ok(Some(s)) => {
                println!("{}", s);
                0
            }
            Ok(None) => 0,
            Err(_) => 1,
        };
    }
    if args.len() >= 4 && args[1] == "mkfifo" {
        let Ok(mode) = u32::from_str_radix(&args[2], 8) else {
            return 2;
        };
        return match crate::mkfifo(&args[3], mode) {
            Ok(()) => 0,
            Err(e) => {
                eprintln!("helper mkfifo: {}", e);
                1
            }
        };
    }
    if args.len() >= 2 && args[1] == "scan" {
        #[cfg(target_os = "macos")]
        return crate::macos::scan_cmd(&args[2..]);
        #[cfg(target_os = "linux")]
        return crate::linux::scan_cmd(&args[2..]);
    }
    if args.len() >= 4 && args[1] == "limit" {
        return limit_cmd(&args[2], &args[3..]);
    }
    #[cfg(target_os = "macos")]
    if args.len() == 2 && args[1] == "watch" {
        return crate::macos::watch_cmd();
    }
    #[cfg(target_os = "macos")]
    if args.len() >= 3 && args[1] == "leash" {
        return crate::macos::leash_cmd(&args[2..]);
    }
    #[cfg(target_os = "linux")]
    if args.len() >= 2 && args[1] == "landlock" {
        println!("{}", crate::linux::landlock_abi());
        return 0;
    }
    #[cfg(target_os = "linux")]
    if args.len() >= 2 && args[1] == "confine" {
        return crate::confine::confine_cmd();
    }
    if args.len() >= 9 && args[1] == "pty" {
        return pty_cmd(&args[2..]);
    }
    if args.len() < 3 {
        eprintln!("usage: helper serve | start <pid> | scan <marker>... | limit <bytes> <program> [<arg>...] | probe <file> <op> <arg>... | devices <file> | pty <dir> <cols> <rows> <protocol> <lock> <plants> <program> [<arg>...]");
        return 2;
    }
    let devices = cfg!(any(target_os = "macos", target_os = "linux")) && args[1] == "devices";
    if args[1] != "probe" && !devices {
        return 2;
    }
    let mut out = match OpenOptions::new().create(true).append(true).open(&args[2]) {
        Ok(f) => f,
        Err(e) => {
            eprintln!("{}: {}", args[2], e);
            return 2;
        }
    };
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    if devices {
        for (name, denied) in crate::os::devices() {
            let sandbox = if denied { "deny" } else { "allow" };
            let _ = writeln!(out, "{{\"device\":\"{name}\",\"sandbox\":\"{sandbox}\"}}");
        }
        return 0;
    }
    let mut i = 3;
    while i + 1 < args.len() {
        let op = args[i].as_str();
        let arg = args[i + 1].as_str();
        match op {
            "read" => try_read(&mut out, arg),
            "write" => try_write(&mut out, arg),
            "tcp" | "unix" => try_connect(&mut out, op, arg),
            #[cfg(target_os = "linux")]
            "tfo" => try_connect(&mut out, op, arg),
            "devices" => try_devices(&mut out, &args[0], arg),
            _ => {
                eprintln!("helper: unknown op {}", op);
                return 2;
            }
        }
        i += 2;
    }
    0
}
