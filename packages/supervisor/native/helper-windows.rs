#![allow(non_snake_case)]

use std::env;
use std::ffi::c_void;
use std::os::windows::ffi::OsStrExt;
use std::os::windows::process::CommandExt;
use std::process::{Command, ExitCode, Stdio};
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
const SECURITY_CAPABILITIES_ATTRIBUTE: usize = 0x0002_0009;
const EXTENDED_STARTUPINFO_PRESENT: u32 = 0x0008_0000;
const STARTF_USESTDHANDLES: u32 = 0x0100;
const INFINITE: u32 = u32::MAX;
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const STD_HANDLES: [u32; 3] = [-10i32 as u32, -11i32 as u32, -12i32 as u32];
const BOX_USAGE: &str = "helper box <name> [--read <path>]... [--write <path>]... -- <program> [argument ...]";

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

#[repr(C)]
struct SecurityCapabilities {
    container: *mut c_void,
    capabilities: *mut c_void,
    count: u32,
    reserved: u32,
}

#[repr(C)]
struct StartupInfo {
    size: u32,
    reserved: *mut u16,
    desktop: *mut u16,
    title: *mut u16,
    position_and_fill: [u32; 7],
    flags: u32,
    show_window: u16,
    reserved_bytes: u16,
    reserved_more: *mut u8,
    standard: [Handle; 3],
    attributes: *mut c_void,
}

#[repr(C)]
struct ProcessInformation {
    process: Handle,
    thread: Handle,
    pid: u32,
    tid: u32,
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
    fn GetStdHandle(which: u32) -> Handle;
    fn InitializeProcThreadAttributeList(list: *mut c_void, count: u32, flags: u32, size: *mut usize) -> i32;
    fn UpdateProcThreadAttribute(list: *mut c_void, flags: u32, attribute: usize, value: *mut c_void, size: usize, previous: *mut c_void, returned: *mut usize) -> i32;
    fn CreateProcessW(application: *const u16, command: *mut u16, process: *mut c_void, thread: *mut c_void, inherit: i32, flags: u32, environment: *mut c_void, folder: *const u16, startup: *mut StartupInfo, made: *mut ProcessInformation) -> i32;
    fn WaitForSingleObject(handle: Handle, ms: u32) -> u32;
    fn GetExitCodeProcess(process: Handle, code: *mut u32) -> i32;
    fn LocalFree(memory: *mut c_void) -> *mut c_void;
}

#[link(name = "advapi32")]
extern "system" {
    fn OpenProcessToken(process: Handle, access: u32, token: *mut Handle) -> i32;
    fn GetTokenInformation(token: Handle, class: u32, info: *mut c_void, length: u32, needed: *mut u32) -> i32;
    fn GetLengthSid(sid: *mut c_void) -> u32;
    fn InitializeAcl(acl: *mut c_void, length: u32, revision: u32) -> i32;
    fn AddAccessAllowedAce(acl: *mut c_void, revision: u32, mask: u32, sid: *mut c_void) -> i32;
    fn SetSecurityInfo(handle: Handle, kind: u32, info: u32, owner: *mut c_void, group: *mut c_void, dacl: *mut c_void, sacl: *mut c_void) -> u32;
    fn ConvertSidToStringSidW(sid: *mut c_void, text: *mut *mut u16) -> i32;
}

#[link(name = "userenv")]
extern "system" {
    fn DeriveAppContainerSidFromAppContainerName(name: *const u16, sid: *mut *mut c_void) -> i32;
    fn CreateAppContainerProfile(name: *const u16, shown: *const u16, description: *const u16, capabilities: *mut c_void, count: u32, sid: *mut *mut c_void) -> i32;
    fn DeleteAppContainerProfile(name: *const u16) -> i32;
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

fn join_job(name: &str) -> Result<(), String> {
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
    Ok(())
}

fn run_in_job(name: &str, argv: &[String]) -> Result<u8, String> {
    let Some((program, arguments)) = argv.split_first() else {
        return Err("helper job <name> -- <program> [argument ...]".to_string());
    };
    join_job(name)?;
    match Command::new(program).args(arguments).creation_flags(CREATE_NO_WINDOW).status() {
        Ok(status) => Ok(status.code().unwrap_or(1).clamp(0, 255) as u8),
        Err(error) => {
            eprintln!("{program} did not start: {error}");
            Ok(PROGRAM_DID_NOT_START)
        }
    }
}

fn as_one_argument(argument: &str) -> String {
    if !argument.is_empty() && !argument.contains([' ', '\t', '"']) {
        return argument.to_string();
    }
    let mut quoted = String::from('"');
    let mut backslashes = 0usize;
    for c in argument.chars() {
        if c == '\\' {
            backslashes += 1;
            continue;
        }
        let written = if c == '"' { backslashes * 2 + 1 } else { backslashes };
        quoted.extend(std::iter::repeat_n('\\', written));
        backslashes = 0;
        quoted.push(c);
    }
    quoted.extend(std::iter::repeat_n('\\', backslashes * 2));
    quoted.push('"');
    quoted
}

fn container_of(name: &str) -> Result<(*mut c_void, String), String> {
    unsafe {
        let mut sid: *mut c_void = null_mut();
        let named = wide(name);
        if CreateAppContainerProfile(named.as_ptr(), named.as_ptr(), named.as_ptr(), null_mut(), 0, &mut sid) != 0 {
            let derived = DeriveAppContainerSidFromAppContainerName(named.as_ptr(), &mut sid);
            if derived != 0 || sid.is_null() {
                return Err(format!("no AppContainer could be made or found as {name}: {derived:#x}"));
            }
        }
        let mut text: *mut u16 = null_mut();
        if ConvertSidToStringSidW(sid, &mut text) == 0 {
            return Err(failed("ConvertSidToStringSidW"));
        }
        let length = (0..).take_while(|&at| *text.add(at) != 0).count();
        let spelled = String::from_utf16_lossy(std::slice::from_raw_parts(text, length));
        LocalFree(text.cast());
        Ok((sid, spelled))
    }
}

fn access(path: &str, container: &str, rights: Option<&str>) -> Result<(), String> {
    let inherited = if std::path::Path::new(path).is_dir() { "(OI)(CI)" } else { "" };
    let change = match rights {
        Some(rights) => ["/grant".to_string(), format!("*{container}:{inherited}({rights})")],
        None => ["/remove".to_string(), format!("*{container}")],
    };
    let done = Command::new("icacls").arg(path).args(&change).arg("/Q").creation_flags(CREATE_NO_WINDOW).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
    match done {
        Ok(status) if status.success() => Ok(()),
        _ => Err(format!("icacls could not {} the run's AppContainer on {path}", if rights.is_some() { "grant" } else { "remove" })),
    }
}

fn start_contained(container: *mut c_void, argv: &[String]) -> Result<u8, String> {
    let mut command = wide(&argv.iter().map(|argument| as_one_argument(argument)).collect::<Vec<_>>().join(" "));
    unsafe {
        let mut size = 0usize;
        InitializeProcThreadAttributeList(null_mut(), 1, 0, &mut size);
        let mut attributes = vec![0u64; size.div_ceil(8)];
        if InitializeProcThreadAttributeList(attributes.as_mut_ptr().cast(), 1, 0, &mut size) == 0 {
            return Err(failed("InitializeProcThreadAttributeList"));
        }
        let mut capabilities = SecurityCapabilities { container, capabilities: null_mut(), count: 0, reserved: 0 };
        if UpdateProcThreadAttribute(attributes.as_mut_ptr().cast(), 0, SECURITY_CAPABILITIES_ATTRIBUTE, (&raw mut capabilities).cast(), std::mem::size_of::<SecurityCapabilities>(), null_mut(), null_mut()) == 0 {
            return Err(failed("UpdateProcThreadAttribute"));
        }
        let mut startup: StartupInfo = std::mem::zeroed();
        startup.size = std::mem::size_of::<StartupInfo>() as u32;
        startup.flags = STARTF_USESTDHANDLES;
        startup.standard = STD_HANDLES.map(|which| GetStdHandle(which));
        startup.attributes = attributes.as_mut_ptr().cast();
        let mut made: ProcessInformation = std::mem::zeroed();
        if CreateProcessW(std::ptr::null(), command.as_mut_ptr(), null_mut(), null_mut(), 1, EXTENDED_STARTUPINFO_PRESENT | CREATE_NO_WINDOW, null_mut(), std::ptr::null(), &mut startup, &mut made) == 0 {
            eprintln!("{}", failed(&format!("starting {} in the run's AppContainer", argv[0])));
            return Ok(PROGRAM_DID_NOT_START);
        }
        WaitForSingleObject(made.process, INFINITE);
        let mut code = 1u32;
        GetExitCodeProcess(made.process, &mut code);
        CloseHandle(made.thread);
        CloseHandle(made.process);
        Ok(code.min(255) as u8)
    }
}

fn run_contained(name: &str, words: &[String]) -> Result<u8, String> {
    let cut = words.iter().position(|word| word == "--").ok_or(BOX_USAGE)?;
    let (grants, argv) = (&words[..cut], &words[cut + 1..]);
    if argv.is_empty() || grants.len() % 2 != 0 {
        return Err(BOX_USAGE.to_string());
    }
    join_job(name)?;
    let (container, spelled) = container_of(name)?;
    let held: Vec<(&str, &str)> = grants.chunks(2).map(|pair| (pair[1].as_str(), if pair[0] == "--write" { "M" } else { "RX" })).collect();
    for (path, rights) in &held {
        access(path, &spelled, Some(rights))?;
    }
    let ended = start_contained(container, argv);
    for (path, _) in &held {
        access(path, &spelled, None)?;
    }
    unsafe { DeleteAppContainerProfile(wide(name).as_ptr()) };
    ended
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
        (Some("box"), Some(name)) => run_contained(name, &args[3..]),
        (Some("scan"), _) => scan(&args[2..]),
        (Some("procs"), _) => processes(&args[2..]),
        _ => Err(format!("usage: helper own-pipe <pipe> | job <name> -- <program> [argument ...] | {BOX_USAGE} | scan [name ...] | procs [pid ...]")),
    };
    match done {
        Ok(code) => ExitCode::from(code),
        Err(why) => {
            eprintln!("{why}");
            ExitCode::FAILURE
        }
    }
}
