#![allow(non_snake_case)]

use std::env;
use std::ffi::c_void;
use std::os::windows::ffi::OsStrExt;
use std::process::{Command, ExitCode};
use std::ptr::null_mut;

type Handle = *mut c_void;

const TOKEN_QUERY: u32 = 0x0008;
const TOKEN_USER: u32 = 1;
const ACL_REVISION: u32 = 2;
const READ_CONTROL: u32 = 0x0002_0000;
const WRITE_DAC: u32 = 0x0004_0000;
const FILE_ALL_ACCESS: u32 = 0x001F_01FF;
const OPEN_EXISTING: u32 = 3;
const SE_KERNEL_OBJECT: u32 = 6;
const DACL_SECURITY_INFORMATION: u32 = 0x0000_0004;
const PROTECTED_DACL_SECURITY_INFORMATION: u32 = 0x8000_0000;
const ACL_HEADER_BYTES: u32 = 8;
const ACE_BYTES_BEFORE_SID: u32 = 8;
const JOB_OBJECT_QUERY: u32 = 0x0004;
const JOB_EXTENDED_LIMIT_INFORMATION: u32 = 9;
const JOB_BASIC_PROCESS_ID_LIST: u32 = 3;
const JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE: u32 = 0x2000;
const JOB_MEMBERS_READ_AT_ONCE: usize = 4096;
const TH32CS_SNAPPROCESS: u32 = 2;
const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
const PROGRAM_DID_NOT_START: u8 = 127;

#[repr(C)]
#[derive(Default)]
struct BasicLimits {
    per_process_user_time: i64,
    per_job_user_time: i64,
    flags: u32,
    minimum_working_set: usize,
    maximum_working_set: usize,
    active_processes: u32,
    affinity: usize,
    priority_class: u32,
    scheduling_class: u32,
}

#[repr(C)]
#[derive(Default)]
struct ExtendedLimits {
    basic: BasicLimits,
    io: [u64; 6],
    process_memory: usize,
    job_memory: usize,
    peak_process_memory: usize,
    peak_job_memory: usize,
}

#[repr(C)]
struct ProcessEntry {
    size: u32,
    usage: u32,
    pid: u32,
    default_heap: usize,
    module: u32,
    threads: u32,
    parent: u32,
    priority: i32,
    flags: u32,
    exe: [u16; 260],
}

#[repr(C)]
#[derive(Default)]
struct FileTime {
    low: u32,
    high: u32,
}

#[link(name = "kernel32")]
extern "system" {
    fn GetCurrentProcess() -> Handle;
    fn CloseHandle(handle: Handle) -> i32;
    fn GetLastError() -> u32;
    fn CreateFileW(name: *const u16, access: u32, share: u32, security: *mut c_void, disposition: u32, flags: u32, template: Handle) -> Handle;
    fn CreateJobObjectW(security: *mut c_void, name: *const u16) -> Handle;
    fn OpenJobObjectW(access: u32, inherit: i32, name: *const u16) -> Handle;
    fn SetInformationJobObject(job: Handle, class: u32, information: *mut c_void, length: u32) -> i32;
    fn QueryInformationJobObject(job: Handle, class: u32, information: *mut c_void, length: u32, returned: *mut u32) -> i32;
    fn AssignProcessToJobObject(job: Handle, process: Handle) -> i32;
    fn CreateToolhelp32Snapshot(flags: u32, pid: u32) -> Handle;
    fn Process32FirstW(snapshot: Handle, entry: *mut ProcessEntry) -> i32;
    fn Process32NextW(snapshot: Handle, entry: *mut ProcessEntry) -> i32;
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> Handle;
    fn GetProcessTimes(process: Handle, created: *mut FileTime, exited: *mut FileTime, kernel: *mut FileTime, user: *mut FileTime) -> i32;
}

#[link(name = "advapi32")]
extern "system" {
    fn OpenProcessToken(process: Handle, access: u32, token: *mut Handle) -> i32;
    fn GetTokenInformation(token: Handle, class: u32, info: *mut c_void, length: u32, needed: *mut u32) -> i32;
    fn GetLengthSid(sid: *mut c_void) -> u32;
    fn InitializeAcl(acl: *mut c_void, length: u32, revision: u32) -> i32;
    fn AddAccessAllowedAce(acl: *mut c_void, revision: u32, mask: u32, sid: *mut c_void) -> i32;
    fn SetSecurityInfo(handle: Handle, kind: u32, info: u32, owner: *mut c_void, group: *mut c_void, dacl: *mut c_void, sacl: *mut c_void) -> u32;
}

fn failed(call: &str) -> String {
    format!("{call} failed with Windows error {}", unsafe { GetLastError() })
}

fn invalid(handle: Handle) -> bool {
    handle.is_null() || handle as isize == -1
}

fn wide(text: &str) -> Vec<u16> {
    std::ffi::OsStr::new(text).encode_wide().chain(Some(0)).collect()
}

fn token_user() -> Result<Vec<u64>, String> {
    unsafe {
        let mut token: Handle = null_mut();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
            return Err(failed("OpenProcessToken"));
        }
        let mut needed = 0u32;
        GetTokenInformation(token, TOKEN_USER, null_mut(), 0, &mut needed);
        let mut user = vec![0u64; (needed as usize).div_ceil(8)];
        let read = GetTokenInformation(token, TOKEN_USER, user.as_mut_ptr().cast(), needed, &mut needed);
        let why = failed("GetTokenInformation");
        CloseHandle(token);
        if read == 0 {
            return Err(why);
        }
        Ok(user)
    }
}

fn only_this_user() -> Result<Vec<u64>, String> {
    let user = token_user()?;
    let sid = user[0] as *mut c_void;
    unsafe {
        let bytes = ACL_HEADER_BYTES + ACE_BYTES_BEFORE_SID + GetLengthSid(sid);
        let mut acl = vec![0u64; (bytes as usize).div_ceil(8)];
        if InitializeAcl(acl.as_mut_ptr().cast(), bytes, ACL_REVISION) == 0 {
            return Err(failed("InitializeAcl"));
        }
        if AddAccessAllowedAce(acl.as_mut_ptr().cast(), ACL_REVISION, FILE_ALL_ACCESS, sid) == 0 {
            return Err(failed("AddAccessAllowedAce"));
        }
        Ok(acl)
    }
}

fn own_pipe(name: &str) -> Result<u8, String> {
    let mut acl = only_this_user()?;
    unsafe {
        let pipe = CreateFileW(wide(name).as_ptr(), READ_CONTROL | WRITE_DAC, 0, null_mut(), OPEN_EXISTING, 0, null_mut());
        if invalid(pipe) {
            return Err(failed(&format!("opening {name} to limit it to you")));
        }
        let status = SetSecurityInfo(pipe, SE_KERNEL_OBJECT, DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION, null_mut(), null_mut(), acl.as_mut_ptr().cast(), null_mut());
        CloseHandle(pipe);
        if status != 0 {
            return Err(format!("limiting {name} to you failed with Windows error {status}"));
        }
    }
    Ok(0)
}

fn run_in_job(name: &str, argv: &[String]) -> Result<u8, String> {
    let Some((program, arguments)) = argv.split_first() else {
        return Err("helper job <name> -- <program> [argument ...]".to_string());
    };
    unsafe {
        let job = CreateJobObjectW(null_mut(), wide(name).as_ptr());
        if invalid(job) {
            return Err(failed(&format!("making the job object {name}")));
        }
        let mut limits = ExtendedLimits::default();
        limits.basic.flags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        if SetInformationJobObject(job, JOB_EXTENDED_LIMIT_INFORMATION, (&raw mut limits).cast(), std::mem::size_of::<ExtendedLimits>() as u32) == 0 {
            return Err(failed(&format!("having {name} end its processes with this one")));
        }
        if AssignProcessToJobObject(job, GetCurrentProcess()) == 0 {
            return Err(failed(&format!("joining the job object {name}")));
        }
    }
    match Command::new(program).args(arguments).status() {
        Ok(status) => Ok(status.code().unwrap_or(1).clamp(0, 255) as u8),
        Err(error) => {
            eprintln!("{program} did not start: {error}");
            Ok(PROGRAM_DID_NOT_START)
        }
    }
}

fn members(name: &str) -> Vec<usize> {
    unsafe {
        let job = OpenJobObjectW(JOB_OBJECT_QUERY, 0, wide(name).as_ptr());
        if invalid(job) {
            return Vec::new();
        }
        let mut list = vec![0usize; 1 + JOB_MEMBERS_READ_AT_ONCE];
        let read = QueryInformationJobObject(job, JOB_BASIC_PROCESS_ID_LIST, list.as_mut_ptr().cast(), (list.len() * std::mem::size_of::<usize>()) as u32, null_mut());
        CloseHandle(job);
        if read == 0 {
            return Vec::new();
        }
        let listed = (list[0] >> 32).min(JOB_MEMBERS_READ_AT_ONCE);
        list[1..=listed].to_vec()
    }
}

fn scan(names: &[String]) -> Result<u8, String> {
    for name in names {
        for pid in members(name) {
            println!("{name} {pid} 0 0 0 0");
        }
    }
    Ok(0)
}

fn started(pid: u32) -> Option<u64> {
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if invalid(process) {
            return None;
        }
        let (mut created, mut exited, mut kernel, mut user) = (FileTime::default(), FileTime::default(), FileTime::default(), FileTime::default());
        let read = GetProcessTimes(process, &mut created, &mut exited, &mut kernel, &mut user);
        CloseHandle(process);
        (read != 0).then(|| (u64::from(created.high) << 32) | u64::from(created.low))
    }
}

fn processes(only: &[String]) -> Result<u8, String> {
    let only: Vec<u32> = only.iter().filter_map(|pid| pid.parse().ok()).collect();
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if invalid(snapshot) {
            return Err(failed("CreateToolhelp32Snapshot"));
        }
        let mut entry: ProcessEntry = std::mem::zeroed();
        entry.size = std::mem::size_of::<ProcessEntry>() as u32;
        let mut more = Process32FirstW(snapshot, &mut entry);
        while more != 0 {
            if only.is_empty() || only.contains(&entry.pid) {
                if let Some(start) = started(entry.pid) {
                    println!("{} {} 0 {start}", entry.pid, entry.parent);
                }
            }
            more = Process32NextW(snapshot, &mut entry);
        }
        CloseHandle(snapshot);
    }
    Ok(0)
}

fn main() -> ExitCode {
    let args: Vec<String> = env::args().collect();
    let done = match (args.get(1).map(String::as_str), args.get(2)) {
        (Some("own-pipe"), Some(name)) => own_pipe(name),
        (Some("job"), Some(name)) if args.get(3).map(String::as_str) == Some("--") => run_in_job(name, &args[4..]),
        (Some("scan"), _) => scan(&args[2..]),
        (Some("procs"), _) => processes(&args[2..]),
        _ => Err("usage: helper own-pipe <pipe> | job <name> -- <program> [argument ...] | scan [name ...] | procs [pid ...]".to_string()),
    };
    match done {
        Ok(code) => ExitCode::from(code),
        Err(why) => {
            eprintln!("{why}");
            ExitCode::FAILURE
        }
    }
}
