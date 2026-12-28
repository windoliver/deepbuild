use std::cell::RefCell;
use std::collections::{HashMap, HashSet};
use std::ffi::{CStr, CString};
use std::io::{self, Write};
use std::mem::{size_of, zeroed};
use std::os::raw::{c_char, c_int, c_void};
use std::ptr;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Condvar, Mutex, OnceLock};
use std::thread;

use crate::{
    format_lstart, path_under, sha256_hex, spellings, MemoryPressure, OpenProcess, ProcEntry,
    TokenRead,
};

const KINFO_PROC_SIZE: usize = 648;
const P_STARTTIME_SEC_OFF: usize = 0;
const P_STAT_OFF: usize = 36;
const P_PID_OFF: usize = 40;
const P_COMM_OFF: usize = 243;
const P_COMM_LEN: usize = 17;
const E_PPID_OFF: usize = 560;
const E_PGID_OFF: usize = 564;

const PROC_PIDFDVNODEPATHINFO: c_int = 2;
const PROC_PIDFDSOCKETINFO: c_int = 3;
const SOCKINFO_TCP: c_int = 2;
const TSI_S_LISTEN: c_int = 1;

const SOCKET_FDINFO_SIZE: usize = 792;
const PSI_OFF: usize = 24;
const SOI_FAMILY_OFF: usize = PSI_OFF + 160;
const SOI_KIND_OFF: usize = PSI_OFF + 232;
const SOI_PROTO_OFF: usize = PSI_OFF + 240;
const TCP_LPORT_OFF: usize = SOI_PROTO_OFF + 4;
const TCP_STATE_OFF: usize = SOI_PROTO_OFF + 80;

const FILTER_NONE: c_int = 0;
const FILTER_GLOBAL_NAME: c_int = 2;
const NO_REPORT: c_int = 0x4000_0000;
const WINDOW_SERVER: &CStr = c"com.apple.windowserver.active";
const AUDIO_SERVER: &CStr = c"com.apple.audio.audiohald";

#[repr(C)]
struct VnodeFdInfoWithPath {
    pfi: [u8; 24],
    pvip: libc::vnode_info_path,
}

#[repr(C)]
struct MachTimebaseInfo {
    numer: u32,
    denom: u32,
}

extern "C" {
    fn sandbox_check(pid: libc::pid_t, operation: *const c_char, kind: c_int, ...) -> c_int;
    fn mach_timebase_info(info: *mut MachTimebaseInfo) -> c_int;
}

fn timebase() -> (u64, u64) {
    static BASE: OnceLock<(u64, u64)> = OnceLock::new();
    *BASE.get_or_init(|| unsafe {
        let mut info = MachTimebaseInfo { numer: 1, denom: 1 };
        mach_timebase_info(&mut info);
        (info.numer as u64, info.denom.max(1) as u64)
    })
}

fn total_mem() -> u64 {
    static MEM: OnceLock<u64> = OnceLock::new();
    *MEM.get_or_init(|| sysctl_named(c"hw.memsize").unwrap_or(0))
}

unsafe fn sysctl(mib: &mut [c_int], out: *mut c_void, len: &mut usize) -> c_int {
    libc::sysctl(
        mib.as_mut_ptr(),
        mib.len() as libc::c_uint,
        out,
        len,
        ptr::null_mut(),
        0,
    )
}

fn sysctl_named<T: Default>(name: &CStr) -> io::Result<T> {
    let mut value = T::default();
    let mut len = size_of::<T>();
    let rc = unsafe {
        libc::sysctlbyname(
            name.as_ptr(),
            &mut value as *mut T as *mut c_void,
            &mut len,
            ptr::null_mut(),
            0,
        )
    };
    if rc == 0 {
        Ok(value)
    } else {
        Err(io::Error::last_os_error())
    }
}

fn read_i32_ne(slice: &[u8], off: usize) -> i32 {
    i32::from_ne_bytes(slice[off..off + 4].try_into().unwrap())
}

fn read_i64_ne(slice: &[u8], off: usize) -> i64 {
    i64::from_ne_bytes(slice[off..off + 8].try_into().unwrap())
}

fn c_bytes_until_nul(bytes: &[u8]) -> &[u8] {
    match bytes.iter().position(|&b| b == 0) {
        Some(i) => &bytes[..i],
        None => bytes,
    }
}

fn vnode_path_bytes(vip: &libc::vnode_info_path) -> &[u8] {
    let raw = unsafe {
        std::slice::from_raw_parts(
            vip.vip_path.as_ptr() as *const u8,
            size_of::<[[c_char; 32]; 32]>(),
        )
    };
    c_bytes_until_nul(raw)
}

fn with_sysctl_kinfo<T>(
    mut mib: [c_int; 4],
    initial_bytes: usize,
    f: impl FnOnce(&[u8]) -> T,
) -> io::Result<T> {
    thread_local! {
        // cache: entries 1 per thread, bytes the largest process table sysctl has answered
        static BUF: RefCell<Vec<u8>> = RefCell::new(Vec::with_capacity(1024 * 1024));
    }
    BUF.with(|cell| {
        let mut buf = cell.borrow_mut();
        let mut cap = buf.capacity().max(initial_bytes);
        for _ in 0..5 {
            if buf.capacity() < cap {
                buf.reserve(cap);
            }
            let avail = buf.capacity();
            let mut len = avail;
            let rc = unsafe { sysctl(&mut mib, buf.as_mut_ptr() as *mut c_void, &mut len) };
            if rc == 0 {
                let slice = unsafe { std::slice::from_raw_parts(buf.as_ptr(), len) };
                return Ok(f(slice));
            }
            let err = io::Error::last_os_error();
            if err.raw_os_error() == Some(libc::ENOMEM) {
                let mut need: usize = 0;
                let rc2 = unsafe { sysctl(&mut mib, ptr::null_mut(), &mut need) };
                if rc2 == 0 && need > 0 {
                    cap = need.saturating_add(KINFO_PROC_SIZE * 64);
                } else {
                    cap = avail.saturating_mul(2);
                }
                continue;
            }
            return Err(err);
        }
        Err(io::Error::from_raw_os_error(libc::ENOMEM))
    })
}

fn kinfo_single_pid(pid: i32) -> io::Result<Option<[u8; KINFO_PROC_SIZE]>> {
    if pid <= 0 {
        return Ok(None);
    }
    let mut mib = [libc::CTL_KERN, libc::KERN_PROC, libc::KERN_PROC_PID, pid];
    let mut buf = [0u8; KINFO_PROC_SIZE];
    let mut len = KINFO_PROC_SIZE;
    let rc = unsafe { sysctl(&mut mib, buf.as_mut_ptr() as *mut c_void, &mut len) };
    if rc != 0 {
        let err = io::Error::last_os_error();
        if err.raw_os_error() == Some(libc::ESRCH) {
            return Ok(None);
        }
        return Err(err);
    }
    if len < KINFO_PROC_SIZE {
        return Ok(None);
    }
    Ok(Some(buf))
}

fn entry_from_kinfo(chunk: &[u8], cache: &mut HashMap<i64, String>) -> ProcEntry {
    let pid = read_i32_ne(chunk, P_PID_OFF);
    let ppid = read_i32_ne(chunk, E_PPID_OFF);
    let pgid = read_i32_ne(chunk, E_PGID_OFF);
    let sec = read_i64_ne(chunk, P_STARTTIME_SEC_OFF);
    let start = cache
        .entry(sec)
        .or_insert_with(|| format_lstart(sec))
        .clone();
    ProcEntry {
        pid,
        ppid,
        pgid,
        start,
    }
}

pub fn table(pids: Option<&[i32]>) -> io::Result<Vec<ProcEntry>> {
    let mut cache = HashMap::new();
    if let Some(wanted) = pids {
        if wanted.is_empty() {
            return Ok(Vec::new());
        }
        if wanted.len() <= 32 {
            let mut out = Vec::with_capacity(wanted.len());
            for &pid in wanted {
                if let Some(chunk) = kinfo_single_pid(pid)? {
                    let row = entry_from_kinfo(&chunk, &mut cache);
                    if row.pid == pid {
                        out.push(row);
                    }
                }
            }
            return Ok(out);
        }
    }
    let set: Option<HashSet<i32>> = pids.map(|wanted| wanted.iter().copied().collect());
    with_sysctl_kinfo(
        [libc::CTL_KERN, libc::KERN_PROC, libc::KERN_PROC_ALL, 0],
        1024 * 1024,
        |raw| {
            let count = pids.map_or(raw.len() / KINFO_PROC_SIZE, <[i32]>::len);
            let mut out = Vec::with_capacity(count);
            for chunk in raw.as_chunks::<KINFO_PROC_SIZE>().0 {
                let pid = read_i32_ne(chunk, P_PID_OFF);
                if set.as_ref().map_or(pid > 0, |set| set.contains(&pid)) {
                    out.push(entry_from_kinfo(chunk, &mut cache));
                }
            }
            out
        },
    )
}

fn pids_in(mib: [c_int; 4], initial: usize) -> io::Result<Vec<i32>> {
    with_sysctl_kinfo(mib, initial, |raw| {
        raw.as_chunks::<KINFO_PROC_SIZE>()
            .0
            .iter()
            .map(|c| read_i32_ne(c, P_PID_OFF))
            .filter(|&pid| pid > 0)
            .collect()
    })
}

pub fn start_now(pid: i32) -> io::Result<Option<String>> {
    match kinfo_single_pid(pid)? {
        Some(chunk) => {
            if read_i32_ne(&chunk, P_PID_OFF) != pid {
                return Ok(None);
            }
            Ok(Some(format_lstart(read_i64_ne(
                &chunk,
                P_STARTTIME_SEC_OFF,
            ))))
        }
        None => Ok(None),
    }
}

pub fn group_members(pgid: i32) -> io::Result<Vec<i32>> {
    with_sysctl_kinfo(
        [libc::CTL_KERN, libc::KERN_PROC, libc::KERN_PROC_PGRP, pgid],
        16 * 1024,
        |raw| {
            let mut out = Vec::new();
            for chunk in raw.as_chunks::<KINFO_PROC_SIZE>().0 {
                let pid = read_i32_ne(chunk, P_PID_OFF);
                let stat = chunk[P_STAT_OFF] as u32;
                if pid > 0 && stat != libc::SZOMB {
                    out.push(pid);
                }
            }
            out
        },
    )
}

pub fn spent(pids: &[i32]) -> io::Result<u64> {
    let (numer, denom) = timebase();
    let mut ticks = 0u128;
    for &pid in pids {
        let mut usage: libc::rusage_info_v1 = unsafe { zeroed() };
        let rc = unsafe {
            libc::proc_pid_rusage(
                pid,
                libc::RUSAGE_INFO_V1,
                &mut usage as *mut libc::rusage_info_v1 as *mut libc::rusage_info_t,
            )
        };
        if rc != 0 {
            let err = io::Error::last_os_error();
            if err.raw_os_error() == Some(libc::ESRCH) {
                continue;
            }
            return Err(err);
        }
        ticks += usage.ri_user_time as u128
            + usage.ri_system_time as u128
            + usage.ri_child_user_time as u128
            + usage.ri_child_system_time as u128;
    }
    Ok((ticks * numer as u128 / denom as u128) as u64)
}

pub fn group_cpu(pgid: i32) -> io::Result<String> {
    let pids = pids_in(
        [libc::CTL_KERN, libc::KERN_PROC, libc::KERN_PROC_PGRP, pgid],
        16 * 1024,
    )?;
    let (numer, denom) = timebase();
    let mut fields = Vec::with_capacity(pids.len());
    for pid in pids {
        let mut ti: libc::proc_taskinfo = unsafe { zeroed() };
        let rc = unsafe {
            libc::proc_pidinfo(
                pid,
                libc::PROC_PIDTASKINFO,
                0,
                &mut ti as *mut libc::proc_taskinfo as *mut c_void,
                size_of::<libc::proc_taskinfo>() as c_int,
            )
        };
        if rc == size_of::<libc::proc_taskinfo>() as c_int {
            let ticks = (ti.pti_total_user as u128).saturating_add(ti.pti_total_system as u128);
            let ns = ticks.saturating_mul(numer as u128) / (denom as u128);
            fields.push(ns.to_string());
        } else {
            let err = io::Error::last_os_error();
            let raw_err = err.raw_os_error().unwrap_or(0);
            if raw_err != libc::ESRCH && raw_err != 0 {
                return Err(err);
            }
        }
    }
    Ok(fields.join(","))
}

fn read_procargs2(pid: i32) -> Option<Vec<u8>> {
    const ARG_MAX: usize = 1 << 20;
    if pid <= 0 {
        return None;
    }
    let mut mib = [libc::CTL_KERN, libc::KERN_PROCARGS2, pid];
    let mut args = vec![0u8; size_of::<c_int>() + ARG_MAX];
    let mut len = args.len();
    let rc = unsafe { sysctl(&mut mib, args.as_mut_ptr() as *mut c_void, &mut len) };
    let whole = rc == 0 && len < args.len();
    args.truncate(len);
    whole.then_some(args)
}

pub fn token_of(pid: i32) -> TokenRead {
    let Some(buf) = read_procargs2(pid) else {
        return TokenRead::Unknown;
    };
    if buf.len() < 4 {
        return TokenRead::Unknown;
    }
    let argc = i32::from_ne_bytes(buf[0..4].try_into().unwrap());
    if argc < 0 {
        return TokenRead::Unknown;
    }
    let mut pos = 4;
    while pos < buf.len() && buf[pos] != 0 {
        pos += 1;
    }
    while pos < buf.len() && buf[pos] == 0 {
        pos += 1;
    }
    for _ in 0..argc {
        if pos >= buf.len() {
            return TokenRead::None;
        }
        while pos < buf.len() && buf[pos] != 0 {
            pos += 1;
        }
        if pos < buf.len() {
            pos += 1;
        }
    }
    while pos < buf.len() {
        let start = pos;
        while pos < buf.len() && buf[pos] != 0 {
            pos += 1;
        }
        let entry = &buf[start..pos];
        if entry.is_empty() {
            break;
        }
        if let Some(val) = entry.strip_prefix(b"DEEP_RUN_TOKEN=") {
            if !val.is_empty() {
                return TokenRead::Present(sha256_hex(val));
            }
        }
        if pos < buf.len() {
            pos += 1;
        }
    }
    TokenRead::None
}

fn list_fds(pid: i32, fds: &mut [libc::proc_fdinfo]) -> c_int {
    unsafe {
        libc::proc_pidinfo(
            pid,
            libc::PROC_PIDLISTFDS,
            0,
            fds.as_mut_ptr() as *mut c_void,
            size_of_val(fds) as c_int,
        )
    }
}

fn read_fds(pid: i32, fds: &mut Vec<libc::proc_fdinfo>) -> &[libc::proc_fdinfo] {
    let mut nbytes = list_fds(pid, fds);
    if nbytes > 0 && (nbytes as usize) >= fds.len() * size_of::<libc::proc_fdinfo>() {
        let need = unsafe { libc::proc_pidinfo(pid, libc::PROC_PIDLISTFDS, 0, ptr::null_mut(), 0) };
        if need > 0 {
            let count = (need as usize / size_of::<libc::proc_fdinfo>()) + 64;
            if count > fds.len() {
                fds.resize(count, unsafe { zeroed() });
            }
            nbytes = list_fds(pid, fds);
        }
    }
    &fds[..nbytes.max(0) as usize / size_of::<libc::proc_fdinfo>()]
}

fn check_pid_open_under(
    pid: i32,
    dirs: &[Vec<u8>],
    fds: &mut Vec<libc::proc_fdinfo>,
    path_buf: &mut [u8],
) -> bool {
    let matches_any = |p: &[u8]| dirs.iter().any(|d| path_under(p, d));

    let mut vpi: libc::proc_vnodepathinfo = unsafe { zeroed() };
    let rc = unsafe {
        libc::proc_pidinfo(
            pid,
            libc::PROC_PIDVNODEPATHINFO,
            0,
            &mut vpi as *mut libc::proc_vnodepathinfo as *mut c_void,
            size_of::<libc::proc_vnodepathinfo>() as c_int,
        )
    };
    if rc == size_of::<libc::proc_vnodepathinfo>() as c_int
        && (matches_any(vnode_path_bytes(&vpi.pvi_cdir))
            || matches_any(vnode_path_bytes(&vpi.pvi_rdir)))
    {
        return true;
    }

    let plen = unsafe {
        libc::proc_pidpath(
            pid,
            path_buf.as_mut_ptr() as *mut c_void,
            path_buf.len() as u32,
        )
    };
    if plen > 0 && matches_any(&path_buf[..plen as usize]) {
        return true;
    }

    let mut vfd: VnodeFdInfoWithPath = unsafe { zeroed() };
    for fd in read_fds(pid, fds) {
        if fd.proc_fdtype != libc::PROX_FDTYPE_VNODE as u32 {
            continue;
        }
        let got = unsafe {
            libc::proc_pidfdinfo(
                pid,
                fd.proc_fd,
                PROC_PIDFDVNODEPATHINFO,
                &mut vfd as *mut VnodeFdInfoWithPath as *mut c_void,
                size_of::<VnodeFdInfoWithPath>() as c_int,
            )
        };
        if got == size_of::<VnodeFdInfoWithPath>() as c_int
            && matches_any(vnode_path_bytes(&vfd.pvip))
        {
            return true;
        }
    }
    false
}

struct OpenJob {
    procs: Vec<(i32, [u8; P_COMM_LEN])>,
    dirs: Vec<Vec<u8>>,
    next: AtomicUsize,
    hits: Mutex<Vec<OpenProcess>>,
    generation: u64,
    remaining: usize,
}

struct OpenPool {
    state: Mutex<OpenJob>,
    start_cv: Condvar,
    done_cv: Condvar,
    workers: usize,
    call_lock: Mutex<()>,
}

impl OpenPool {
    fn new() -> Self {
        let workers = thread::available_parallelism()
            .map(|n| n.get())
            .unwrap_or(4)
            .clamp(2, 8);
        OpenPool {
            state: Mutex::new(OpenJob {
                procs: Vec::new(),
                dirs: Vec::new(),
                next: AtomicUsize::new(0),
                hits: Mutex::new(Vec::new()),
                generation: 0,
                remaining: 0,
            }),
            start_cv: Condvar::new(),
            done_cv: Condvar::new(),
            workers,
            call_lock: Mutex::new(()),
        }
    }
}

fn open_pool() -> &'static OpenPool {
    static POOL: OnceLock<OpenPool> = OnceLock::new();
    POOL.get_or_init(OpenPool::new)
}

fn spawn_open_workers(pool: &'static OpenPool) {
    static STARTED: OnceLock<()> = OnceLock::new();
    STARTED.get_or_init(|| {
        for _ in 0..pool.workers {
            thread::spawn(move || {
                let mut fds = vec![unsafe { zeroed::<libc::proc_fdinfo>() }; 256];
                let mut path_buf = vec![0u8; libc::PROC_PIDPATHINFO_MAXSIZE as usize];
                let mut seen = 0u64;
                loop {
                    let guard = pool.state.lock().unwrap();
                    let guard = pool
                        .start_cv
                        .wait_while(guard, |job| job.generation == seen)
                        .unwrap();
                    seen = guard.generation;
                    let procs_ptr = guard.procs.as_ptr();
                    let procs_len = guard.procs.len();
                    let dirs_ptr = guard.dirs.as_ptr();
                    let dirs_len = guard.dirs.len();
                    let next_ptr = &guard.next as *const AtomicUsize;
                    let hits_ptr = &guard.hits as *const Mutex<Vec<OpenProcess>>;
                    drop(guard);

                    let procs = unsafe { std::slice::from_raw_parts(procs_ptr, procs_len) };
                    let dirs = unsafe { std::slice::from_raw_parts(dirs_ptr, dirs_len) };
                    let next = unsafe { &*next_ptr };
                    let hits = unsafe { &*hits_ptr };
                    let mut local_hits = Vec::new();
                    loop {
                        let idx = next.fetch_add(1, Ordering::Relaxed);
                        if idx >= procs.len() {
                            break;
                        }
                        let (pid, ref comm) = procs[idx];
                        if check_pid_open_under(pid, dirs, &mut fds, &mut path_buf) {
                            let command =
                                String::from_utf8_lossy(c_bytes_until_nul(comm)).into_owned();
                            local_hits.push(OpenProcess { pid, command });
                        }
                    }
                    if !local_hits.is_empty() {
                        hits.lock().unwrap().extend(local_hits);
                    }

                    let mut done = pool.state.lock().unwrap();
                    done.remaining -= 1;
                    if done.remaining == 0 {
                        pool.done_cv.notify_one();
                    }
                }
            });
        }
    });
}

pub fn open_under(dir: &str, exclude_pid: i32) -> io::Result<Vec<OpenProcess>> {
    let dirs = spellings(dir);
    let uid = unsafe { libc::geteuid() } as c_int;
    let self_pid = std::process::id() as i32;
    let mut procs = with_sysctl_kinfo(
        [libc::CTL_KERN, libc::KERN_PROC, libc::KERN_PROC_UID, uid],
        768 * 1024,
        |raw| {
            let mut out = Vec::with_capacity(raw.len() / KINFO_PROC_SIZE);
            for chunk in raw.as_chunks::<KINFO_PROC_SIZE>().0 {
                let pid = read_i32_ne(chunk, P_PID_OFF);
                if pid <= 0 || pid == exclude_pid || pid == self_pid {
                    continue;
                }
                let mut comm = [0u8; P_COMM_LEN];
                comm.copy_from_slice(&chunk[P_COMM_OFF..P_COMM_OFF + P_COMM_LEN]);
                out.push((pid, comm));
            }
            out
        },
    )?;
    procs.sort_unstable_by_key(|(pid, _)| *pid);

    let pool = open_pool();
    spawn_open_workers(pool);
    let _serial = pool.call_lock.lock().unwrap();
    {
        let mut job = pool.state.lock().unwrap();
        job.procs = procs;
        job.dirs = dirs;
        job.next.store(0, Ordering::Relaxed);
        job.hits.lock().unwrap().clear();
        job.remaining = pool.workers;
        job.generation += 1;
        pool.start_cv.notify_all();
        let mut guard = pool.done_cv.wait_while(job, |j| j.remaining > 0).unwrap();
        let mut found = std::mem::take(&mut *guard.hits.lock().unwrap());
        guard.procs.clear();
        found.sort_unstable_by_key(|p| p.pid);
        Ok(found)
    }
}

pub fn memory_pressure() -> io::Result<MemoryPressure> {
    let level: c_int = sysctl_named(c"kern.memorystatus_vm_pressure_level")?;
    Ok(if level >= 4 {
        MemoryPressure::Critical
    } else if level >= 2 {
        MemoryPressure::Warn
    } else {
        MemoryPressure::Normal
    })
}

pub fn available_mb() -> io::Result<Option<u64>> {
    let level = match sysctl_named::<c_int>(c"kern.memorystatus_level") {
        Ok(level) if (0..=100).contains(&level) => level,
        _ => return Ok(None),
    };
    let mem = total_mem();
    if mem == 0 {
        return Ok(None);
    }
    Ok(Some(
        ((level as u128) * (mem as u128) / 100 / (1024 * 1024)) as u64,
    ))
}

pub fn listening(port: u16) -> io::Result<Vec<i32>> {
    let uid = unsafe { libc::geteuid() } as c_int;
    let pids = pids_in(
        [libc::CTL_KERN, libc::KERN_PROC, libc::KERN_PROC_UID, uid],
        768 * 1024,
    )?;
    let mut fds = vec![unsafe { zeroed::<libc::proc_fdinfo>() }; 256];
    let mut sfi = [0u8; SOCKET_FDINFO_SIZE];
    let mut found = Vec::new();
    for pid in pids {
        for fd in read_fds(pid, &mut fds) {
            if fd.proc_fdtype != libc::PROX_FDTYPE_SOCKET as u32 {
                continue;
            }
            let got = unsafe {
                libc::proc_pidfdinfo(
                    pid,
                    fd.proc_fd,
                    PROC_PIDFDSOCKETINFO,
                    sfi.as_mut_ptr() as *mut c_void,
                    SOCKET_FDINFO_SIZE as c_int,
                )
            };
            if got != SOCKET_FDINFO_SIZE as c_int {
                continue;
            }
            let family = read_i32_ne(&sfi, SOI_FAMILY_OFF);
            let kind = read_i32_ne(&sfi, SOI_KIND_OFF);
            let state = read_i32_ne(&sfi, TCP_STATE_OFF);
            let lport_raw = read_i32_ne(&sfi, TCP_LPORT_OFF);
            let lport = u16::from_be((lport_raw & 0xffff) as u16);
            if (family == libc::AF_INET || family == libc::AF_INET6)
                && kind == SOCKINFO_TCP
                && state == TSI_S_LISTEN
                && lport == port
            {
                found.push(pid);
                break;
            }
        }
    }
    found.sort_unstable();
    found.dedup();
    Ok(found)
}

pub fn scan_cmd(markers: &[String]) -> i32 {
    let n = unsafe { libc::proc_listallpids(ptr::null_mut(), 0) };
    if n <= 0 {
        return 1;
    }
    let room = (n as usize) + 256;
    let mut pids = vec![0 as libc::pid_t; room];
    let n = unsafe {
        libc::proc_listallpids(
            pids.as_mut_ptr() as *mut c_void,
            (room * size_of::<libc::pid_t>()) as c_int,
        )
    };
    if n <= 0 {
        return 0;
    }
    let c_markers: Vec<Option<CString>> = markers
        .iter()
        .map(|m| {
            if m.starts_with("pgid:") {
                None
            } else {
                CString::new(m.as_str()).ok()
            }
        })
        .collect();
    let pgid_markers: Vec<Option<u32>> = markers
        .iter()
        .map(|m| m.strip_prefix("pgid:").and_then(|s| s.parse::<u32>().ok()))
        .collect();
    let (numer, denom) = timebase();
    let may_look_up = |pid: libc::pid_t, name: &CStr| unsafe {
        sandbox_check(
            pid,
            c"mach-lookup".as_ptr(),
            FILTER_GLOBAL_NAME | NO_REPORT,
            name.as_ptr(),
        ) == 0
    };
    let mut out = io::BufWriter::new(io::stdout().lock());

    for &pid in &pids[..n as usize] {
        if pid <= 1 {
            continue;
        }
        let mut boxed: Option<bool> = None;
        for (idx, marker) in markers.iter().enumerate() {
            let mut info: libc::proc_bsdinfo = unsafe { zeroed() };
            if let Some(pgid) = pgid_markers[idx] {
                if unsafe { libc::getpgid(pid) } != pgid as libc::pid_t {
                    continue;
                }
                let got = unsafe {
                    libc::proc_pidinfo(
                        pid,
                        libc::PROC_PIDTBSDINFO,
                        0,
                        &mut info as *mut libc::proc_bsdinfo as *mut c_void,
                        size_of::<libc::proc_bsdinfo>() as c_int,
                    )
                };
                if got != size_of::<libc::proc_bsdinfo>() as c_int || info.pbi_pgid != pgid {
                    continue;
                }
            } else {
                let is_boxed = *boxed.get_or_insert_with(|| unsafe {
                    sandbox_check(pid, ptr::null(), FILTER_NONE | NO_REPORT) != 0
                });
                let Some(ref cm) = c_markers[idx] else {
                    continue;
                };
                if !is_boxed || !may_look_up(pid, cm) || may_look_up(pid, WINDOW_SERVER) {
                    continue;
                }
                let got = unsafe {
                    libc::proc_pidinfo(
                        pid,
                        libc::PROC_PIDTBSDINFO,
                        0,
                        &mut info as *mut libc::proc_bsdinfo as *mut c_void,
                        size_of::<libc::proc_bsdinfo>() as c_int,
                    )
                };
                if got != size_of::<libc::proc_bsdinfo>() as c_int {
                    continue;
                }
            }
            let mut usage: libc::rusage_info_v0 = unsafe { zeroed() };
            let read_ok = unsafe {
                libc::proc_pid_rusage(
                    pid,
                    libc::RUSAGE_INFO_V0,
                    &mut usage as *mut libc::rusage_info_v0 as *mut libc::rusage_info_t,
                ) == 0
            };
            let bytes = if read_ok { usage.ri_phys_footprint } else { 0 };
            let cpu = if read_ok {
                let ticks =
                    (usage.ri_user_time as u128).saturating_add(usage.ri_system_time as u128);
                (ticks.saturating_mul(numer as u128) / (denom as u128)) as u64
            } else {
                0
            };
            let _ = writeln!(
                out,
                "{} {} {} {} {} {}",
                marker, pid, info.pbi_ppid, info.pbi_pgid, bytes, cpu
            );
        }
    }
    let _ = out.flush();
    0
}

fn sandbox_denied(operation: &CStr, name: Option<&CStr>) -> bool {
    let self_pid = unsafe { libc::getpid() };
    unsafe {
        match name {
            Some(n) => {
                sandbox_check(
                    self_pid,
                    operation.as_ptr(),
                    FILTER_GLOBAL_NAME | NO_REPORT,
                    n.as_ptr(),
                ) != 0
            }
            None => sandbox_check(self_pid, operation.as_ptr(), FILTER_NONE | NO_REPORT) != 0,
        }
    }
}

pub fn devices() -> [(&'static str, bool); 4] {
    [
        ("camera", sandbox_denied(c"device-camera", None)),
        ("microphone", sandbox_denied(c"device-microphone", None)),
        (
            "audio-output",
            sandbox_denied(c"mach-lookup", Some(AUDIO_SERVER)),
        ),
        (
            "screen-capture",
            sandbox_denied(c"mach-lookup", Some(WINDOW_SERVER)),
        ),
    ]
}

#[derive(Clone, Copy)]
struct Pending {
    pid: libc::pid_t,
    root: libc::pid_t,
    until_ms: i64,
}

fn now_ms() -> i64 {
    let mut tv: libc::timeval = unsafe { zeroed() };
    unsafe { libc::gettimeofday(&mut tv, ptr::null_mut()) };
    (tv.tv_sec as i64) * 1000 + (tv.tv_usec as i64) / 1000
}

fn watch_attach(kq: c_int, pid: libc::pid_t, root: libc::pid_t) -> c_int {
    let ev = libc::kevent {
        ident: pid as usize,
        filter: libc::EVFILT_PROC,
        flags: libc::EV_ADD | libc::EV_CLEAR,
        fflags: libc::NOTE_EXIT | libc::NOTE_EXITSTATUS | libc::NOTE_FORK,
        data: 0,
        udata: root as isize as *mut c_void,
    };
    unsafe { libc::kevent(kq, &ev, 1, ptr::null_mut(), 0, ptr::null()) }
}

fn watch_children(kq: c_int, pid: libc::pid_t, root: libc::pid_t, pending: &mut Vec<Pending>) {
    let mut kids = [0 as libc::pid_t; 1024];
    let n = unsafe {
        libc::proc_listchildpids(
            pid,
            kids.as_mut_ptr() as *mut c_void,
            size_of::<[libc::pid_t; 1024]>() as c_int,
        )
    };
    let count = (n.max(0) as usize).min(kids.len());
    for &kid in &kids[..count] {
        if kid > 1 {
            watch_follow(kq, kid, root, pending);
        }
    }
}

fn watch_follow(kq: c_int, pid: libc::pid_t, root: libc::pid_t, pending: &mut Vec<Pending>) {
    if watch_attach(kq, pid, root) == 0 {
        watch_children(kq, pid, root, pending);
    } else if io::Error::last_os_error().raw_os_error() == Some(libc::ESRCH) && pending.len() < 256
    {
        pending.push(Pending {
            pid,
            root,
            until_ms: now_ms() + 200,
        });
    }
}

pub fn watch_cmd() -> i32 {
    let kq = unsafe { libc::kqueue() };
    if kq < 0 {
        return 1;
    }
    let stdin_ev = libc::kevent {
        ident: 0,
        filter: libc::EVFILT_READ,
        flags: libc::EV_ADD,
        fflags: 0,
        data: 0,
        udata: ptr::null_mut(),
    };
    if unsafe { libc::kevent(kq, &stdin_ev, 1, ptr::null_mut(), 0, ptr::null()) } != 0 {
        return 1;
    }
    let mut pending: Vec<Pending> = Vec::new();
    let mut line = [0u8; 4096];
    let mut have: usize = 0;
    let mut got = [unsafe { zeroed::<libc::kevent>() }; 64];
    let tick = libc::timespec {
        tv_sec: 0,
        tv_nsec: 1_000_000,
    };
    let mut stdout = io::stdout();

    loop {
        let timeout = if pending.is_empty() {
            ptr::null()
        } else {
            &tick as *const libc::timespec
        };
        let n = unsafe { libc::kevent(kq, ptr::null(), 0, got.as_mut_ptr(), 64, timeout) };
        if n < 0 {
            if io::Error::last_os_error().raw_os_error() == Some(libc::EINTR) {
                continue;
            }
            return 1;
        }
        let n = n as usize;
        for ev in &got[..n] {
            if ev.filter != libc::EVFILT_PROC {
                continue;
            }
            let pid = ev.ident as libc::pid_t;
            let root = ev.udata as isize as libc::pid_t;
            if (ev.fflags & libc::NOTE_FORK) != 0 {
                watch_children(kq, pid, root, &mut pending);
            }
            if (ev.fflags & libc::NOTE_EXIT) != 0 {
                let _ = writeln!(stdout, "exit {} {} {}", root, pid, ev.data as c_int);
                let _ = stdout.flush();
            }
        }
        let mut i = 0;
        while i < pending.len() {
            let p = pending[i];
            if watch_attach(kq, p.pid, p.root) == 0 {
                pending.swap_remove(i);
                watch_children(kq, p.pid, p.root, &mut pending);
                continue;
            }
            let err = io::Error::last_os_error().raw_os_error();
            if err != Some(libc::ESRCH) || now_ms() >= p.until_ms {
                pending.swap_remove(i);
                continue;
            }
            i += 1;
        }
        for ev in &got[..n] {
            if ev.filter != libc::EVFILT_READ {
                continue;
            }
            let space = line.len().saturating_sub(have).saturating_sub(1);
            let r = unsafe { libc::read(0, line[have..].as_mut_ptr() as *mut c_void, space) };
            if r <= 0 {
                return 0;
            }
            have += r as usize;
            while let Some(nl) = line[..have].iter().position(|&b| b == b'\n') {
                let text = String::from_utf8_lossy(&line[..nl]).into_owned();
                if text.starts_with("sync ") {
                    let _ = writeln!(stdout, "{}", text);
                    let _ = stdout.flush();
                } else if let Ok(pid) = text.trim().parse::<i32>() {
                    if pid > 1 {
                        watch_follow(kq, pid, pid, &mut pending);
                    }
                }
                let used = nl + 1;
                line.copy_within(used..have, 0);
                have -= used;
            }
        }
    }
}

#[link(name = "Security", kind = "framework")]
extern "C" {
    fn SecKeychainOpen(path_name: *const c_char, keychain: *mut *mut c_void) -> i32;
    fn SecKeychainFindGenericPassword(
        keychain_or_array: *const c_void,
        service_name_length: u32,
        service_name: *const c_char,
        account_name_length: u32,
        account_name: *const c_char,
        password_length: *mut u32,
        password_data: *mut *mut c_void,
        item_ref: *mut *mut c_void,
    ) -> i32;
    fn SecKeychainAddGenericPassword(
        keychain: *mut c_void,
        service_name_length: u32,
        service_name: *const c_char,
        account_name_length: u32,
        account_name: *const c_char,
        password_length: u32,
        password_data: *const c_void,
        item_ref: *mut *mut c_void,
    ) -> i32;
    fn SecKeychainItemModifyAttributesAndData(
        item_ref: *mut c_void,
        attr_list: *const c_void,
        length: u32,
        data: *const c_void,
    ) -> i32;
    fn SecKeychainItemDelete(item_ref: *mut c_void) -> i32;
    fn SecKeychainItemFreeContent(attr_list: *mut c_void, data: *mut c_void) -> i32;
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    fn CFRelease(cf: *const c_void);
}

const ERR_SEC_ITEM_NOT_FOUND: i32 = -25300;
const ERR_SEC_DUPLICATE_ITEM: i32 = -25299;

struct KeychainHandle(*mut c_void);

impl Drop for KeychainHandle {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe { CFRelease(self.0) };
        }
    }
}

fn open_keychain(path: Option<&str>) -> Result<KeychainHandle, i32> {
    let Some(p) = path else {
        return Ok(KeychainHandle(ptr::null_mut()));
    };
    let Ok(cp) = CString::new(p) else {
        return Err(-50);
    };
    let mut kc: *mut c_void = ptr::null_mut();
    let status = unsafe { SecKeychainOpen(cp.as_ptr(), &mut kc) };
    if status != 0 {
        return Err(status);
    }
    Ok(KeychainHandle(kc))
}

fn find_item(kc: &KeychainHandle, service: &str, account: &str) -> Result<KeychainHandle, i32> {
    let mut item = KeychainHandle(ptr::null_mut());
    let status = unsafe {
        SecKeychainFindGenericPassword(
            kc.0,
            service.len() as u32,
            service.as_ptr() as *const c_char,
            account.len() as u32,
            account.as_ptr() as *const c_char,
            ptr::null_mut(),
            ptr::null_mut(),
            &mut item.0,
        )
    };
    if status == 0 {
        Ok(item)
    } else {
        Err(status)
    }
}

pub fn keychain_get(
    service: &str,
    account: Option<&str>,
    keychain_path: Option<&str>,
) -> Result<Option<Vec<u8>>, i32> {
    let kc = open_keychain(keychain_path)?;
    let (acct_len, acct_ptr) = match account {
        Some(a) => (a.len() as u32, a.as_ptr() as *const c_char),
        None => (0, ptr::null()),
    };
    let mut pw_len: u32 = 0;
    let mut pw_data: *mut c_void = ptr::null_mut();
    let status = unsafe {
        SecKeychainFindGenericPassword(
            kc.0,
            service.len() as u32,
            service.as_ptr() as *const c_char,
            acct_len,
            acct_ptr,
            &mut pw_len,
            &mut pw_data,
            ptr::null_mut(),
        )
    };
    if status == ERR_SEC_ITEM_NOT_FOUND {
        return Ok(None);
    }
    if status != 0 {
        return Err(status);
    }
    let out = if pw_data.is_null() || pw_len == 0 {
        Vec::new()
    } else {
        unsafe { std::slice::from_raw_parts(pw_data as *const u8, pw_len as usize) }.to_vec()
    };
    if !pw_data.is_null() {
        unsafe { SecKeychainItemFreeContent(ptr::null_mut(), pw_data) };
    }
    Ok(Some(out))
}

pub fn keychain_set(
    service: &str,
    account: &str,
    value: &[u8],
    keychain_path: Option<&str>,
) -> Result<(), i32> {
    let kc = open_keychain(keychain_path)?;
    let status = unsafe {
        SecKeychainAddGenericPassword(
            kc.0,
            service.len() as u32,
            service.as_ptr() as *const c_char,
            account.len() as u32,
            account.as_ptr() as *const c_char,
            value.len() as u32,
            value.as_ptr() as *const c_void,
            ptr::null_mut(),
        )
    };
    if status == 0 {
        return Ok(());
    }
    if status != ERR_SEC_DUPLICATE_ITEM {
        return Err(status);
    }
    let item = find_item(&kc, service, account)?;
    let mod_status = unsafe {
        SecKeychainItemModifyAttributesAndData(
            item.0,
            ptr::null(),
            value.len() as u32,
            value.as_ptr() as *const c_void,
        )
    };
    if mod_status == 0 {
        Ok(())
    } else {
        Err(mod_status)
    }
}

pub fn keychain_delete(
    service: &str,
    account: &str,
    keychain_path: Option<&str>,
) -> Result<(), i32> {
    let kc = open_keychain(keychain_path)?;
    let item = match find_item(&kc, service, account) {
        Err(ERR_SEC_ITEM_NOT_FOUND) => return Ok(()),
        found => found?,
    };
    let del_status = unsafe { SecKeychainItemDelete(item.0) };
    if del_status == 0 || del_status == ERR_SEC_ITEM_NOT_FOUND {
        Ok(())
    } else {
        Err(del_status)
    }
}

pub fn leash_cmd(argv: &[String]) -> i32 {
    if argv.is_empty() {
        return 2;
    }
    let owner = unsafe { libc::getppid() };
    let program = unsafe { libc::getpid() };
    let watcher = unsafe { libc::fork() };
    if watcher < 0 {
        eprintln!("helper leash: {}", io::Error::last_os_error());
        return 2;
    }
    if watcher == 0 {
        unsafe {
            for fd in 0..256 {
                libc::close(fd);
            }
            let q = libc::kqueue();
            let exit_of = |pid: libc::pid_t| libc::kevent {
                ident: pid as usize,
                filter: libc::EVFILT_PROC,
                flags: libc::EV_ADD,
                fflags: libc::NOTE_EXIT,
                data: 0,
                udata: ptr::null_mut(),
            };
            if q < 0
                || owner <= 1
                || libc::kevent(q, &exit_of(owner), 1, ptr::null_mut(), 0, ptr::null()) != 0
            {
                libc::kill(program, libc::SIGTERM);
                libc::_exit(0);
            }
            if libc::kevent(q, &exit_of(program), 1, ptr::null_mut(), 0, ptr::null()) != 0 {
                libc::_exit(0);
            }
            let mut got: libc::kevent = zeroed();
            let mut n;
            loop {
                n = libc::kevent(q, ptr::null(), 0, &mut got, 1, ptr::null());
                if n < 0 && io::Error::last_os_error().raw_os_error() == Some(libc::EINTR) {
                    continue;
                }
                break;
            }
            if n == 1 && (got.ident as libc::pid_t) == owner {
                libc::kill(program, libc::SIGTERM);
            }
            libc::_exit(0);
        }
    }
    let c_args: Vec<CString> = match argv.iter().map(|s| CString::new(s.as_str())).collect() {
        Ok(v) => v,
        Err(_) => return 127,
    };
    let mut ptrs: Vec<*const c_char> = c_args.iter().map(|s| s.as_ptr()).collect();
    ptrs.push(ptr::null());
    unsafe {
        libc::execvp(ptrs[0], ptrs.as_ptr());
        let err = CStr::from_ptr(libc::strerror(
            io::Error::last_os_error().raw_os_error().unwrap_or(0),
        ))
        .to_string_lossy();
        eprintln!("{}: {}", argv[0], err);
    }
    127
}
