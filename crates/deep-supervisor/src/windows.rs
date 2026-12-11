#![allow(non_snake_case)]

use std::env;
use std::ffi::c_void;
use std::io;
use std::os::windows::ffi::OsStrExt;
use std::os::windows::process::CommandExt;
use std::process::{Command, Stdio};
use std::ptr::null_mut;

type Handle = *mut c_void;

const TOKEN_QUERY: u32 = 0x0008;
const TOKEN_USER: u32 = 1;
const TOKEN_GROUPS: u32 = 2;
const SE_GROUP_ENABLED: u32 = 0x4;
const RESTRICTED_CODE: &str = "S-1-5-12";
const OWNER_RIGHTS: &str = "S-1-3-4";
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
const TOKEN_ALL_ACCESS: u32 = 0x000F_01FF;
const TOKEN_INTEGRITY_LEVEL: u32 = 25;
const SE_GROUP_INTEGRITY: u32 = 0x20;
const IMPERSONATION: u32 = 2;
const PRIMARY_TOKEN: u32 = 1;
const LOW_INTEGRITY: &str = "S-1-16-4096";
const SE_FILE_OBJECT: u32 = 1;
const LABEL_SECURITY_INFORMATION: u32 = 0x10;
const NO_WRITE_UP: u32 = 1;
const NO_READ_UP: u32 = 2;
const MEDIUM_INTEGRITY: &str = "S-1-16-8192";
const INHERITED_BY_ALL_INSIDE: u8 = 3;
const SYNCHRONIZE: u32 = 0x0010_0000;
const DETACHED_PROCESS: u32 = 0x0000_0008;
const SEMAPHORE_MODIFY_STATE: u32 = 0x0002;
const PROCESS_DUP_HANDLE: u32 = 0x0040;
const DUPLICATE_CLOSE_SOURCE: u32 = 1;
const DUPLICATE_SAME_ACCESS: u32 = 2;
const TOKEN_ADJUST_DEFAULT: u32 = 0x0080;
const TOKEN_DEFAULT_DACL: u32 = 6;
const DISABLE_MAX_PRIVILEGE: u32 = 0x1;
const TH32CS_SNAPTHREAD: u32 = 4;
const PROCESS_OR_THREAD_ALL_ACCESS: u32 = 0x001F_FFFF;
const GENERIC_ALL: u32 = 0x1000_0000;
const GENERIC_WRITE: u32 = 0x4000_0000;
const GRANT_ACCESS: u32 = 1;
const DENY_ACCESS: u32 = 3;
const TRUSTEE_IS_SID: u32 = 0;
const ACCESS_DENIED_ACE_TYPE: u8 = 1;
const ACE_APPENDED: u32 = u32::MAX;
const ERROR_INVALID_PARAMETER: u32 = 87;
const ERROR_NOT_FOUND: i32 = 1168;
const CRED_TYPE_GENERIC: u32 = 1;
const CRED_PERSIST_LOCAL_MACHINE: u32 = 2;
const CREATE_NEW: u32 = 1;
const FILE_ATTRIBUTE_NORMAL: u32 = 0x80;
const MOVEFILE_REPLACE_EXISTING: u32 = 1;
const SDDL_REVISION_1: u32 = 1;
const KEEP_OUT_USAGE: &str = "helper keep-out <pid>";
const WRITE_KEPT_USAGE: &str = "helper write-kept <path> < text";
const POOL_USAGE: &str = "helper semaphore <name> <tokens> <pid> | take <name> <most> | give <name> <count> | drop <pid> <handle>";
const TIDY_USAGE: &str = "helper tidy <pid> low|box <name> [--read|--write <path>]...";
const JOB_USAGE: &str = "helper job <name> [--unread <path>]... -- <program> [argument ...]";
const LOW_USAGE: &str =
    "helper low <name> [--write <path>]... [--unread <path>]... -- <program> [argument ...]";
const BOX_USAGE: &str =
    "helper box <name> [--read <path>]... [--write <path>]... -- <program> [argument ...]";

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
struct SidAndAttributes {
    sid: *mut c_void,
    attributes: u32,
}

#[repr(C)]
struct TokenGroups {
    count: u32,
    first: SidAndAttributes,
}

#[repr(C)]
struct ProcessInformation {
    process: Handle,
    thread: Handle,
    pid: u32,
    tid: u32,
}

#[repr(C)]
struct ThreadEntry {
    size: u32,
    usage: u32,
    tid: u32,
    owner: u32,
    base_priority: i32,
    delta_priority: i32,
    flags: u32,
}

#[repr(C)]
struct Trustee {
    multiple: *mut c_void,
    operation: u32,
    form: u32,
    kind: u32,
    sid: *mut c_void,
}

#[repr(C)]
struct ExplicitAccess {
    permissions: u32,
    mode: u32,
    inheritance: u32,
    trustee: Trustee,
}

#[repr(C)]
struct SecurityAttributes {
    length: u32,
    descriptor: *mut c_void,
    inherit: i32,
}

#[repr(C)]
struct AclHeader {
    revision: u8,
    unused: u8,
    size: u16,
    count: u16,
    unused_too: u16,
}

#[repr(C)]
struct AceHeader {
    kind: u8,
    flags: u8,
    size: u16,
}

#[repr(C)]
struct Credential {
    flags: u32,
    kind: u32,
    target_name: *mut u16,
    comment: *mut u16,
    last_written: FileTime,
    blob_size: u32,
    blob: *mut u8,
    persist: u32,
    attribute_count: u32,
    attributes: *mut c_void,
    target_alias: *mut u16,
    user_name: *mut u16,
}

#[link(name = "kernel32")]
extern "system" {
    fn GetCurrentProcess() -> Handle;
    fn CloseHandle(handle: Handle) -> i32;
    fn GetLastError() -> u32;
    fn CreateFileW(
        name: *const u16,
        access: u32,
        share: u32,
        security: *mut c_void,
        disposition: u32,
        flags: u32,
        template: Handle,
    ) -> Handle;
    fn CreateJobObjectW(security: *mut c_void, name: *const u16) -> Handle;
    fn OpenJobObjectW(access: u32, inherit: i32, name: *const u16) -> Handle;
    fn SetInformationJobObject(
        job: Handle,
        class: u32,
        information: *mut c_void,
        length: u32,
    ) -> i32;
    fn QueryInformationJobObject(
        job: Handle,
        class: u32,
        information: *mut c_void,
        length: u32,
        returned: *mut u32,
    ) -> i32;
    fn AssignProcessToJobObject(job: Handle, process: Handle) -> i32;
    fn CreateToolhelp32Snapshot(flags: u32, pid: u32) -> Handle;
    fn Process32FirstW(snapshot: Handle, entry: *mut ProcessEntry) -> i32;
    fn Process32NextW(snapshot: Handle, entry: *mut ProcessEntry) -> i32;
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> Handle;
    fn GetProcessTimes(
        process: Handle,
        created: *mut FileTime,
        exited: *mut FileTime,
        kernel: *mut FileTime,
        user: *mut FileTime,
    ) -> i32;
    fn GetStdHandle(which: u32) -> Handle;
    fn InitializeProcThreadAttributeList(
        list: *mut c_void,
        count: u32,
        flags: u32,
        size: *mut usize,
    ) -> i32;
    fn UpdateProcThreadAttribute(
        list: *mut c_void,
        flags: u32,
        attribute: usize,
        value: *mut c_void,
        size: usize,
        previous: *mut c_void,
        returned: *mut usize,
    ) -> i32;
    fn CreateProcessW(
        application: *const u16,
        command: *mut u16,
        process: *mut c_void,
        thread: *mut c_void,
        inherit: i32,
        flags: u32,
        environment: *mut c_void,
        folder: *const u16,
        startup: *mut StartupInfo,
        made: *mut ProcessInformation,
    ) -> i32;
    fn WaitForSingleObject(handle: Handle, ms: u32) -> u32;
    fn GetExitCodeProcess(process: Handle, code: *mut u32) -> i32;
    fn LocalFree(memory: *mut c_void) -> *mut c_void;
    fn CreateSemaphoreW(security: *mut c_void, initial: i32, most: i32, name: *const u16)
        -> Handle;
    fn OpenSemaphoreW(access: u32, inherit: i32, name: *const u16) -> Handle;
    fn ReleaseSemaphore(semaphore: Handle, count: i32, previous: *mut i32) -> i32;
    fn DuplicateHandle(
        from: Handle,
        handle: Handle,
        to: Handle,
        made: *mut Handle,
        access: u32,
        inherit: i32,
        options: u32,
    ) -> i32;
    fn Thread32First(snapshot: Handle, entry: *mut ThreadEntry) -> i32;
    fn Thread32Next(snapshot: Handle, entry: *mut ThreadEntry) -> i32;
    fn OpenThread(access: u32, inherit: i32, tid: u32) -> Handle;
    fn WriteFile(
        file: Handle,
        bytes: *const u8,
        length: u32,
        written: *mut u32,
        overlapped: *mut c_void,
    ) -> i32;
    fn MoveFileExW(from: *const u16, to: *const u16, flags: u32) -> i32;
    fn DeleteFileW(name: *const u16) -> i32;
}

#[link(name = "advapi32")]
extern "system" {
    fn OpenProcessToken(process: Handle, access: u32, token: *mut Handle) -> i32;
    fn GetTokenInformation(
        token: Handle,
        class: u32,
        info: *mut c_void,
        length: u32,
        needed: *mut u32,
    ) -> i32;
    fn GetLengthSid(sid: *mut c_void) -> u32;
    fn InitializeAcl(acl: *mut c_void, length: u32, revision: u32) -> i32;
    fn AddAccessAllowedAce(acl: *mut c_void, revision: u32, mask: u32, sid: *mut c_void) -> i32;
    fn SetSecurityInfo(
        handle: Handle,
        kind: u32,
        info: u32,
        owner: *mut c_void,
        group: *mut c_void,
        dacl: *mut c_void,
        sacl: *mut c_void,
    ) -> u32;
    fn ConvertSidToStringSidW(sid: *mut c_void, text: *mut *mut u16) -> i32;
    fn ConvertStringSidToSidW(text: *const u16, sid: *mut *mut c_void) -> i32;
    fn DuplicateTokenEx(
        token: Handle,
        access: u32,
        security: *mut c_void,
        level: u32,
        kind: u32,
        made: *mut Handle,
    ) -> i32;
    fn SetTokenInformation(
        token: Handle,
        class: u32,
        information: *const c_void,
        length: u32,
    ) -> i32;
    fn AddMandatoryAce(
        acl: *mut c_void,
        revision: u32,
        flags: u32,
        policy: u32,
        sid: *mut c_void,
    ) -> i32;
    fn SetNamedSecurityInfoW(
        name: *const u16,
        kind: u32,
        information: u32,
        owner: *mut c_void,
        group: *mut c_void,
        dacl: *mut c_void,
        sacl: *mut c_void,
    ) -> u32;
    fn CreateRestrictedToken(
        token: Handle,
        flags: u32,
        disabled_count: u32,
        disabled: *mut SidAndAttributes,
        deleted_count: u32,
        deleted: *mut c_void,
        restricted_count: u32,
        restricted: *mut SidAndAttributes,
        made: *mut Handle,
    ) -> i32;
    fn CreateProcessAsUserW(
        token: Handle,
        application: *const u16,
        command: *mut u16,
        process: *mut c_void,
        thread: *mut c_void,
        inherit: i32,
        flags: u32,
        environment: *mut c_void,
        folder: *const u16,
        startup: *mut StartupInfo,
        made: *mut ProcessInformation,
    ) -> i32;
    fn GetSecurityInfo(
        handle: Handle,
        kind: u32,
        info: u32,
        owner: *mut *mut c_void,
        group: *mut *mut c_void,
        dacl: *mut *mut c_void,
        sacl: *mut *mut c_void,
        descriptor: *mut *mut c_void,
    ) -> u32;
    fn SetEntriesInAclW(
        count: u32,
        entries: *mut ExplicitAccess,
        old: *mut c_void,
        made: *mut *mut c_void,
    ) -> u32;
    fn ConvertStringSecurityDescriptorToSecurityDescriptorW(
        text: *const u16,
        revision: u32,
        descriptor: *mut *mut c_void,
        size: *mut u32,
    ) -> i32;
    fn GetAce(acl: *mut c_void, index: u32, ace: *mut *mut c_void) -> i32;
    fn AddAce(acl: *mut c_void, revision: u32, start: u32, aces: *mut c_void, length: u32) -> i32;
    fn EqualSid(one: *mut c_void, other: *mut c_void) -> i32;
    fn CredReadW(target: *const u16, kind: u32, flags: u32, credential: *mut *mut Credential) -> i32;
    fn CredWriteW(credential: *const Credential, flags: u32) -> i32;
    fn CredDeleteW(target: *const u16, kind: u32, flags: u32) -> i32;
    fn CredFree(buffer: *mut c_void);
}

#[link(name = "userenv")]
extern "system" {
    fn DeriveAppContainerSidFromAppContainerName(name: *const u16, sid: *mut *mut c_void) -> i32;
    fn CreateAppContainerProfile(
        name: *const u16,
        shown: *const u16,
        description: *const u16,
        capabilities: *mut c_void,
        count: u32,
        sid: *mut *mut c_void,
    ) -> i32;
    fn DeleteAppContainerProfile(name: *const u16) -> i32;
    fn GetAppContainerFolderPath(sid: *const u16, path: *mut *mut u16) -> i32;
}

#[link(name = "ole32")]
extern "system" {
    fn CoTaskMemFree(memory: *mut c_void);
}

fn failed(call: &str) -> String {
    format!("{call} failed with Windows error {}", unsafe {
        GetLastError()
    })
}

fn invalid(handle: Handle) -> bool {
    handle.is_null() || handle as isize == -1
}

fn wide(text: &str) -> Vec<u16> {
    std::ffi::OsStr::new(text)
        .encode_wide()
        .chain(Some(0))
        .collect()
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
        let read = GetTokenInformation(
            token,
            TOKEN_USER,
            user.as_mut_ptr().cast(),
            needed,
            &mut needed,
        );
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
        let pipe = CreateFileW(
            wide(name).as_ptr(),
            READ_CONTROL | WRITE_DAC,
            0,
            null_mut(),
            OPEN_EXISTING,
            0,
            null_mut(),
        );
        if invalid(pipe) {
            return Err(failed(&format!("opening {name} to limit it to you")));
        }
        let status = SetSecurityInfo(
            pipe,
            SE_KERNEL_OBJECT,
            DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
            null_mut(),
            null_mut(),
            acl.as_mut_ptr().cast(),
            null_mut(),
        );
        CloseHandle(pipe);
        if status != 0 {
            return Err(format!(
                "limiting {name} to you failed with Windows error {status}"
            ));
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
        if SetInformationJobObject(
            job,
            JOB_EXTENDED_LIMIT_INFORMATION,
            (&raw mut limits).cast(),
            std::mem::size_of::<ExtendedLimits>() as u32,
        ) == 0
        {
            return Err(failed(&format!(
                "having {name} end its processes with this one"
            )));
        }
        if AssignProcessToJobObject(job, GetCurrentProcess()) == 0 {
            return Err(failed(&format!("joining the job object {name}")));
        }
    }
    Ok(())
}

fn kept_from_restricted(path: &str) -> Result<(), String> {
    for change in [
        ["/deny", &format!("*{RESTRICTED_CODE}:(F)")],
        ["/grant", &format!("*{OWNER_RIGHTS}:(F)")],
    ] {
        let done = Command::new("icacls")
            .arg(path)
            .args(change)
            .arg("/Q")
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
        if !done.is_ok_and(|status| status.success()) {
            return Err(format!(
                "icacls could not keep a run as you from reading {path}"
            ));
        }
    }
    Ok(())
}

fn restricted_to_your_own() -> Result<Handle, String> {
    let user = token_user()?;
    unsafe {
        let mut own: Handle = null_mut();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_ALL_ACCESS, &mut own) == 0 {
            return Err(failed("OpenProcessToken"));
        }
        let mut needed = 0u32;
        GetTokenInformation(own, TOKEN_GROUPS, null_mut(), 0, &mut needed);
        let mut groups = vec![0u64; (needed as usize).div_ceil(8)];
        if GetTokenInformation(
            own,
            TOKEN_GROUPS,
            groups.as_mut_ptr().cast(),
            needed,
            &mut needed,
        ) == 0
        {
            let why = failed("GetTokenInformation");
            CloseHandle(own);
            return Err(why);
        }
        let listed = &*groups.as_ptr().cast::<TokenGroups>();
        let enabled = std::slice::from_raw_parts(&raw const listed.first, listed.count as usize)
            .iter()
            .filter(|group| {
                group.attributes & SE_GROUP_ENABLED != 0
                    && group.attributes & SE_GROUP_INTEGRITY == 0
            });
        let mut sids: Vec<SidAndAttributes> = std::iter::once(user[0] as *mut c_void)
            .chain(enabled.map(|group| group.sid))
            .chain(Some(sid_of(RESTRICTED_CODE)?))
            .map(|sid| SidAndAttributes { sid, attributes: 0 })
            .collect();
        let mut token: Handle = null_mut();
        let made = CreateRestrictedToken(
            own,
            DISABLE_MAX_PRIVILEGE,
            0,
            null_mut(),
            0,
            null_mut(),
            sids.len() as u32,
            sids.as_mut_ptr(),
            &mut token,
        );
        let why = failed("CreateRestrictedToken");
        CloseHandle(own);
        if made == 0 {
            return Err(why);
        }
        if let Err(why) = makes_objects_restricted_can_open(token) {
            CloseHandle(token);
            return Err(why);
        }
        Ok(token)
    }
}

fn default_dacl(token: Handle) -> Result<Vec<u64>, String> {
    unsafe {
        let mut needed = 0u32;
        GetTokenInformation(token, TOKEN_DEFAULT_DACL, null_mut(), 0, &mut needed);
        let mut current = vec![0u64; (needed as usize).div_ceil(8).max(1)];
        if GetTokenInformation(
            token,
            TOKEN_DEFAULT_DACL,
            current.as_mut_ptr().cast(),
            needed,
            &mut needed,
        ) == 0
        {
            return Err(failed("GetTokenInformation"));
        }
        Ok(current)
    }
}

fn set_default_dacl(token: Handle, dacl: *mut c_void) -> Result<(), String> {
    if unsafe {
        SetTokenInformation(
            token,
            TOKEN_DEFAULT_DACL,
            (&raw const dacl).cast(),
            std::mem::size_of::<*mut c_void>() as u32,
        )
    } == 0
    {
        return Err(failed("SetTokenInformation"));
    }
    Ok(())
}

fn makes_objects_restricted_can_open(token: Handle) -> Result<(), String> {
    let current = default_dacl(token)?;
    let old = current[0] as *mut c_void;
    if old.is_null() {
        return Ok(());
    }
    let restricted = sid_of(RESTRICTED_CODE)?;
    unsafe {
        let header = &*old.cast::<AclHeader>();
        let revision = u32::from(header.revision);
        let mut kept = vec![0u64; usize::from(header.size).div_ceil(8)];
        if InitializeAcl(kept.as_mut_ptr().cast(), u32::from(header.size), revision) == 0 {
            return Err(failed("InitializeAcl"));
        }
        for index in 0..u32::from(header.count) {
            let mut ace: *mut c_void = null_mut();
            if GetAce(old, index, &mut ace) == 0 {
                return Err(failed("GetAce"));
            }
            let head = &*ace.cast::<AceHeader>();
            let denies_restricted = head.kind == ACCESS_DENIED_ACE_TYPE
                && EqualSid(
                    ace.cast::<u8>().add(ACE_BYTES_BEFORE_SID as usize).cast(),
                    restricted,
                ) != 0;
            if !denies_restricted
                && AddAce(
                    kept.as_mut_ptr().cast(),
                    revision,
                    ACE_APPENDED,
                    ace,
                    u32::from(head.size),
                ) == 0
            {
                return Err(failed("AddAce"));
            }
        }
        set_default_dacl(token, kept.as_mut_ptr().cast())
    }
}

fn restricted_kept_out(old: *mut c_void, everything: u32) -> Result<*mut c_void, String> {
    let entry = |mode: u32, sid: *mut c_void| ExplicitAccess {
        permissions: everything,
        mode,
        inheritance: 0,
        trustee: Trustee {
            multiple: null_mut(),
            operation: 0,
            form: TRUSTEE_IS_SID,
            kind: 0,
            sid,
        },
    };
    let mut entries = [
        entry(DENY_ACCESS, sid_of(RESTRICTED_CODE)?),
        entry(GRANT_ACCESS, sid_of(OWNER_RIGHTS)?),
    ];
    let mut made: *mut c_void = null_mut();
    let status =
        unsafe { SetEntriesInAclW(entries.len() as u32, entries.as_mut_ptr(), old, &mut made) };
    if status != 0 {
        return Err(format!(
            "SetEntriesInAclW failed with Windows error {status}"
        ));
    }
    Ok(made)
}

fn restricted_kept_out_of(object: Handle, what: &str) -> Result<(), String> {
    unsafe {
        let mut dacl: *mut c_void = null_mut();
        let mut descriptor: *mut c_void = null_mut();
        let read = GetSecurityInfo(
            object,
            SE_KERNEL_OBJECT,
            DACL_SECURITY_INFORMATION,
            null_mut(),
            null_mut(),
            &mut dacl,
            null_mut(),
            &mut descriptor,
        );
        if read != 0 {
            return Err(format!(
                "reading who may open {what} failed with Windows error {read}"
            ));
        }
        let kept = restricted_kept_out(dacl, PROCESS_OR_THREAD_ALL_ACCESS);
        LocalFree(descriptor);
        let kept = kept?;
        let set = SetSecurityInfo(
            object,
            SE_KERNEL_OBJECT,
            DACL_SECURITY_INFORMATION,
            null_mut(),
            null_mut(),
            kept,
            null_mut(),
        );
        LocalFree(kept);
        if set != 0 {
            return Err(format!(
                "keeping a run as you out of {what} failed with Windows error {set}"
            ));
        }
    }
    Ok(())
}

fn objects_it_makes_keep_restricted_out(process: Handle, pid: u32) -> Result<(), String> {
    unsafe {
        let mut token: Handle = null_mut();
        if OpenProcessToken(process, TOKEN_QUERY | TOKEN_ADJUST_DEFAULT, &mut token) == 0 {
            return Err(failed(&format!("opening process {pid}'s token")));
        }
        let kept = default_dacl(token)
            .and_then(|current| restricted_kept_out(current[0] as *mut c_void, GENERIC_ALL));
        let set = kept.and_then(|kept| {
            let set = set_default_dacl(token, kept);
            LocalFree(kept);
            set
        });
        CloseHandle(token);
        set
    }
}

fn threads_of(pid: u32) -> Result<Vec<u32>, String> {
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0);
        if invalid(snapshot) {
            return Err(failed("CreateToolhelp32Snapshot"));
        }
        let mut entry: ThreadEntry = std::mem::zeroed();
        entry.size = std::mem::size_of::<ThreadEntry>() as u32;
        let mut threads = Vec::new();
        let mut more = Thread32First(snapshot, &mut entry);
        while more != 0 {
            if entry.owner == pid {
                threads.push(entry.tid);
            }
            more = Thread32Next(snapshot, &mut entry);
        }
        CloseHandle(snapshot);
        Ok(threads)
    }
}

fn keep_out(pid: &str) -> Result<u8, String> {
    let pid: u32 = pid.parse().map_err(|_| KEEP_OUT_USAGE.to_string())?;
    unsafe {
        let process = OpenProcess(
            PROCESS_QUERY_LIMITED_INFORMATION | READ_CONTROL | WRITE_DAC,
            0,
            pid,
        );
        if invalid(process) {
            return Err(failed(&format!("opening process {pid}")));
        }
        let kept = objects_it_makes_keep_restricted_out(process, pid)
            .and_then(|()| restricted_kept_out_of(process, &format!("process {pid}")));
        CloseHandle(process);
        kept?;
        for tid in threads_of(pid)? {
            let thread = OpenThread(READ_CONTROL | WRITE_DAC, 0, tid);
            if invalid(thread) {
                if GetLastError() == ERROR_INVALID_PARAMETER {
                    continue;
                }
                return Err(failed(&format!("opening thread {tid} of process {pid}")));
            }
            let kept = restricted_kept_out_of(thread, &format!("thread {tid} of process {pid}"));
            CloseHandle(thread);
            kept?;
        }
    }
    Ok(0)
}

fn spelled_sid(sid: *mut c_void) -> Result<String, String> {
    unsafe {
        let mut text: *mut u16 = null_mut();
        if ConvertSidToStringSidW(sid, &mut text) == 0 {
            return Err(failed("ConvertSidToStringSidW"));
        }
        let length = (0..).take_while(|&at| *text.add(at) != 0).count();
        let spelled = String::from_utf16_lossy(std::slice::from_raw_parts(text, length));
        LocalFree(text.cast());
        Ok(spelled)
    }
}

fn write_kept(path: &str) -> Result<u8, String> {
    let mut text = Vec::new();
    std::io::Read::read_to_end(&mut std::io::stdin(), &mut text)
        .map_err(|error| format!("reading what to write to {path}: {error}"))?;
    let you = spelled_sid(token_user()?[0] as *mut c_void)?;
    let rule = format!(
        "D:P(D;;FA;;;{RESTRICTED_CODE})(A;;FA;;;{OWNER_RIGHTS})(A;;FA;;;{you})(A;;FA;;;SY)"
    );
    let scratch = format!("{path}.{}", std::process::id());
    unsafe {
        let mut descriptor: *mut c_void = null_mut();
        if ConvertStringSecurityDescriptorToSecurityDescriptorW(
            wide(&rule).as_ptr(),
            SDDL_REVISION_1,
            &mut descriptor,
            null_mut(),
        ) == 0
        {
            return Err(failed(
                "ConvertStringSecurityDescriptorToSecurityDescriptorW",
            ));
        }
        let mut security = SecurityAttributes {
            length: std::mem::size_of::<SecurityAttributes>() as u32,
            descriptor,
            inherit: 0,
        };
        let file = CreateFileW(
            wide(&scratch).as_ptr(),
            GENERIC_WRITE,
            0,
            (&raw mut security).cast(),
            CREATE_NEW,
            FILE_ATTRIBUTE_NORMAL,
            null_mut(),
        );
        let why = failed(&format!("making {scratch}, which no run as you reads"));
        LocalFree(descriptor);
        if invalid(file) {
            return Err(why);
        }
        let mut written = 0u32;
        let wrote = WriteFile(
            file,
            text.as_ptr(),
            text.len() as u32,
            &mut written,
            null_mut(),
        ) != 0
            && written as usize == text.len();
        let why = failed(&format!("writing {scratch}"));
        CloseHandle(file);
        if !wrote {
            DeleteFileW(wide(&scratch).as_ptr());
            return Err(why);
        }
        if MoveFileExW(
            wide(&scratch).as_ptr(),
            wide(path).as_ptr(),
            MOVEFILE_REPLACE_EXISTING,
        ) == 0
        {
            let why = failed(&format!("putting {scratch} in place as {path}"));
            DeleteFileW(wide(&scratch).as_ptr());
            return Err(why);
        }
    }
    Ok(0)
}

fn run_in_job(name: &str, words: &[String]) -> Result<u8, String> {
    let cut = words
        .iter()
        .position(|word| word == "--")
        .ok_or(JOB_USAGE)?;
    let (unread, argv) = (&words[..cut], &words[cut + 1..]);
    let Some((program, arguments)) = argv.split_first() else {
        return Err(JOB_USAGE.to_string());
    };
    if unread.len() % 2 != 0 || unread.chunks(2).any(|pair| pair[0] != "--unread") {
        return Err(JOB_USAGE.to_string());
    }
    for pair in unread.chunks(2) {
        kept_from_restricted(&pair[1])?;
    }
    join_job(name)?;
    if !unread.is_empty() {
        return start_with(
            restricted_to_your_own()?,
            argv,
            "as you, kept from the files its unread list names",
        );
    }
    match Command::new(program)
        .args(arguments)
        .creation_flags(CREATE_NO_WINDOW)
        .status()
    {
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
        let written = if c == '"' {
            backslashes * 2 + 1
        } else {
            backslashes
        };
        quoted.extend(std::iter::repeat_n('\\', written));
        backslashes = 0;
        quoted.push(c);
    }
    quoted.extend(std::iter::repeat_n('\\', backslashes * 2));
    quoted.push('"');
    quoted
}

fn container_of(name: &str) -> Result<(*mut c_void, String), String> {
    let mut sid: *mut c_void = null_mut();
    let named = wide(name);
    unsafe {
        if CreateAppContainerProfile(
            named.as_ptr(),
            named.as_ptr(),
            named.as_ptr(),
            null_mut(),
            0,
            &mut sid,
        ) != 0
        {
            let derived = DeriveAppContainerSidFromAppContainerName(named.as_ptr(), &mut sid);
            if derived != 0 || sid.is_null() {
                return Err(format!(
                    "no AppContainer could be made or found as {name}: {derived:#x}"
                ));
            }
        }
    }
    Ok((sid, spelled_sid(sid)?))
}

fn containers_folder_is_under(spelled: &str) -> Option<std::path::PathBuf> {
    unsafe {
        let mut text: *mut u16 = null_mut();
        if GetAppContainerFolderPath(wide(spelled).as_ptr(), &mut text) != 0 || text.is_null() {
            return None;
        }
        let length = (0..).take_while(|&at| *text.add(at) != 0).count();
        let folder = String::from_utf16_lossy(std::slice::from_raw_parts(text, length));
        CoTaskMemFree(text.cast());
        std::path::Path::new(&folder)
            .ancestors()
            .nth(3)
            .map(std::path::Path::to_path_buf)
    }
}

fn access(path: &str, container: &str, rights: Option<&str>) -> Result<(), String> {
    let inherited = if std::path::Path::new(path).is_dir() {
        "(OI)(CI)"
    } else {
        ""
    };
    let change = match rights {
        Some(rights) => [
            "/grant".to_string(),
            format!("*{container}:{inherited}({rights})"),
        ],
        None => ["/remove".to_string(), format!("*{container}")],
    };
    let done = Command::new("icacls")
        .arg(path)
        .args(&change)
        .arg("/Q")
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
    match done {
        Ok(status) if status.success() => Ok(()),
        _ => Err(format!(
            "icacls could not {} the run's AppContainer on {path}",
            if rights.is_some() { "grant" } else { "remove" }
        )),
    }
}

fn start_contained(container: *mut c_void, argv: &[String]) -> Result<u8, String> {
    let mut command = wide(
        &argv
            .iter()
            .map(|argument| as_one_argument(argument))
            .collect::<Vec<_>>()
            .join(" "),
    );
    unsafe {
        let mut size = 0usize;
        InitializeProcThreadAttributeList(null_mut(), 1, 0, &mut size);
        let mut attributes = vec![0u64; size.div_ceil(8)];
        if InitializeProcThreadAttributeList(attributes.as_mut_ptr().cast(), 1, 0, &mut size) == 0 {
            return Err(failed("InitializeProcThreadAttributeList"));
        }
        let mut capabilities = SecurityCapabilities {
            container,
            capabilities: null_mut(),
            count: 0,
            reserved: 0,
        };
        if UpdateProcThreadAttribute(
            attributes.as_mut_ptr().cast(),
            0,
            SECURITY_CAPABILITIES_ATTRIBUTE,
            (&raw mut capabilities).cast(),
            std::mem::size_of::<SecurityCapabilities>(),
            null_mut(),
            null_mut(),
        ) == 0
        {
            return Err(failed("UpdateProcThreadAttribute"));
        }
        let mut startup: StartupInfo = std::mem::zeroed();
        startup.size = std::mem::size_of::<StartupInfo>() as u32;
        startup.flags = STARTF_USESTDHANDLES;
        startup.standard = STD_HANDLES.map(|which| GetStdHandle(which));
        startup.attributes = attributes.as_mut_ptr().cast();
        let mut made: ProcessInformation = std::mem::zeroed();
        if CreateProcessW(
            std::ptr::null(),
            command.as_mut_ptr(),
            null_mut(),
            null_mut(),
            1,
            EXTENDED_STARTUPINFO_PRESENT | CREATE_NO_WINDOW,
            null_mut(),
            std::ptr::null(),
            &mut startup,
            &mut made,
        ) == 0
        {
            eprintln!(
                "{}",
                failed(&format!("starting {} in the run's AppContainer", argv[0]))
            );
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
    let cut = words
        .iter()
        .position(|word| word == "--")
        .ok_or(BOX_USAGE)?;
    let (grants, argv) = (&words[..cut], &words[cut + 1..]);
    if argv.is_empty() || grants.len() % 2 != 0 {
        return Err(BOX_USAGE.to_string());
    }
    takes_back_after_this_process("box", name, grants);
    join_job(name)?;
    let (container, spelled) = container_of(name)?;
    if let Some(local) = containers_folder_is_under(&spelled) {
        env::set_var("LOCALAPPDATA", local);
    }
    let held: Vec<(&str, &str)> = grants
        .chunks(2)
        .map(|pair| {
            (
                pair[1].as_str(),
                if pair[0] == "--write" { "M" } else { "RX" },
            )
        })
        .collect();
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

fn sid_of(spelled: &str) -> Result<*mut c_void, String> {
    let mut sid: *mut c_void = null_mut();
    if unsafe { ConvertStringSidToSidW(wide(spelled).as_ptr(), &mut sid) } == 0 {
        return Err(failed(&format!("reading the SID {spelled}")));
    }
    Ok(sid)
}

fn labelled(path: &str, label: Option<(*mut c_void, u32)>) -> Result<(), String> {
    unsafe {
        let bytes =
            ACL_HEADER_BYTES + ACE_BYTES_BEFORE_SID + label.map_or(0, |(sid, _)| GetLengthSid(sid));
        let mut acl = vec![0u64; (bytes as usize).div_ceil(8)];
        if InitializeAcl(acl.as_mut_ptr().cast(), bytes, ACL_REVISION) == 0 {
            return Err(failed("InitializeAcl"));
        }
        let inherited = if std::path::Path::new(path).is_dir() {
            u32::from(INHERITED_BY_ALL_INSIDE)
        } else {
            0
        };
        if let Some((sid, policy)) = label {
            if AddMandatoryAce(
                acl.as_mut_ptr().cast(),
                ACL_REVISION,
                inherited,
                policy,
                sid,
            ) == 0
            {
                return Err(failed("AddMandatoryAce"));
            }
        }
        let set = SetNamedSecurityInfoW(
            wide(path).as_ptr(),
            SE_FILE_OBJECT,
            LABEL_SECURITY_INFORMATION,
            null_mut(),
            null_mut(),
            null_mut(),
            acl.as_mut_ptr().cast(),
        );
        if set != 0 {
            let how = match label {
                Some((_, policy)) if policy & NO_READ_UP != 0 => {
                    "keeping a run at low integrity from reading"
                }
                Some(_) => "opening",
                None => "closing",
            };
            return Err(format!(
                "{how} {path} for a run at low integrity failed with Windows error {set}"
            ));
        }
    }
    Ok(())
}

fn token_at(low: *mut c_void) -> Result<Handle, String> {
    unsafe {
        let mut own: Handle = null_mut();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_ALL_ACCESS, &mut own) == 0 {
            return Err(failed("OpenProcessToken"));
        }
        let mut token: Handle = null_mut();
        let made = DuplicateTokenEx(
            own,
            TOKEN_ALL_ACCESS,
            null_mut(),
            IMPERSONATION,
            PRIMARY_TOKEN,
            &mut token,
        );
        let why = failed("DuplicateTokenEx");
        CloseHandle(own);
        if made == 0 {
            return Err(why);
        }
        let label = SidAndAttributes {
            sid: low,
            attributes: SE_GROUP_INTEGRITY,
        };
        if SetTokenInformation(
            token,
            TOKEN_INTEGRITY_LEVEL,
            (&raw const label).cast(),
            std::mem::size_of::<SidAndAttributes>() as u32 + GetLengthSid(low),
        ) == 0
        {
            return Err(failed("SetTokenInformation"));
        }
        Ok(token)
    }
}

fn start_with(token: Handle, argv: &[String], how: &str) -> Result<u8, String> {
    let mut command = wide(
        &argv
            .iter()
            .map(|argument| as_one_argument(argument))
            .collect::<Vec<_>>()
            .join(" "),
    );
    unsafe {
        let mut startup: StartupInfo = std::mem::zeroed();
        startup.size =
            (std::mem::size_of::<StartupInfo>() - std::mem::size_of::<*mut c_void>()) as u32;
        startup.flags = STARTF_USESTDHANDLES;
        startup.standard = STD_HANDLES.map(|which| GetStdHandle(which));
        let mut made: ProcessInformation = std::mem::zeroed();
        let started = CreateProcessAsUserW(
            token,
            std::ptr::null(),
            command.as_mut_ptr(),
            null_mut(),
            null_mut(),
            1,
            CREATE_NO_WINDOW,
            null_mut(),
            std::ptr::null(),
            &mut startup,
            &mut made,
        );
        let why = failed(&format!("starting {} {how}", argv[0]));
        CloseHandle(token);
        if started == 0 {
            eprintln!("{why}");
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

fn run_at_low(name: &str, words: &[String]) -> Result<u8, String> {
    let cut = words
        .iter()
        .position(|word| word == "--")
        .ok_or(LOW_USAGE)?;
    let (grants, argv) = (&words[..cut], &words[cut + 1..]);
    if argv.is_empty()
        || grants.len() % 2 != 0
        || grants
            .chunks(2)
            .any(|pair| pair[0] != "--write" && pair[0] != "--unread")
    {
        return Err(LOW_USAGE.to_string());
    }
    let (unread, writes): (Vec<&[String]>, Vec<&[String]>) =
        grants.chunks(2).partition(|pair| pair[0] == "--unread");
    let medium = sid_of(MEDIUM_INTEGRITY)?;
    for pair in &unread {
        labelled(&pair[1], Some((medium, NO_WRITE_UP | NO_READ_UP)))?;
    }
    let writes = writes.concat();
    takes_back_after_this_process("low", name, &writes);
    join_job(name)?;
    let low = sid_of(LOW_INTEGRITY)?;
    for pair in writes.chunks(2) {
        labelled(&pair[1], Some((low, NO_WRITE_UP)))?;
    }
    let ended = start_with(token_at(low)?, argv, "at low integrity");
    for pair in writes.chunks(2) {
        labelled(&pair[1], None)?;
    }
    ended
}

fn takes_back_after_this_process(how: &str, name: &str, grants: &[String]) {
    let Ok(this_program) = env::current_exe() else {
        return;
    };
    let folder = this_program
        .parent()
        .map(std::path::Path::to_path_buf)
        .unwrap_or_else(env::temp_dir);
    let _ = Command::new(this_program)
        .current_dir(folder)
        .args(["tidy", &std::process::id().to_string(), how, name])
        .args(grants)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(DETACHED_PROCESS)
        .spawn();
}

fn tidy(pid: &str, how: &str, name: &str, grants: &[String]) -> Result<u8, String> {
    let pid: u32 = pid.parse().map_err(|_| TIDY_USAGE.to_string())?;
    unsafe {
        let process = OpenProcess(SYNCHRONIZE, 0, pid);
        if !process.is_null() {
            WaitForSingleObject(process, INFINITE);
            CloseHandle(process);
        }
    }
    if how == "low" {
        for pair in grants.chunks(2) {
            let _ = labelled(&pair[1], None);
        }
        return Ok(0);
    }
    let (_, spelled) = container_of(name)?;
    for pair in grants.chunks(2) {
        let _ = access(&pair[1], &spelled, None);
    }
    unsafe { DeleteAppContainerProfile(wide(name).as_ptr()) };
    Ok(0)
}

fn members(name: &str) -> Vec<usize> {
    unsafe {
        let job = OpenJobObjectW(JOB_OBJECT_QUERY, 0, wide(name).as_ptr());
        if invalid(job) {
            return Vec::new();
        }
        let mut list = vec![0usize; 1 + JOB_MEMBERS_READ_AT_ONCE];
        let read = QueryInformationJobObject(
            job,
            JOB_BASIC_PROCESS_ID_LIST,
            list.as_mut_ptr().cast(),
            (list.len() * std::mem::size_of::<usize>()) as u32,
            null_mut(),
        );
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
        let (mut created, mut exited, mut kernel, mut user) = (
            FileTime::default(),
            FileTime::default(),
            FileTime::default(),
            FileTime::default(),
        );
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

fn number<T: std::str::FromStr>(word: Option<&String>) -> Result<T, String> {
    word.and_then(|word| word.parse().ok())
        .ok_or_else(|| POOL_USAGE.to_string())
}

fn semaphore_kept_by(name: &str, tokens: i32, pid: u32) -> Result<u8, String> {
    unsafe {
        let semaphore = CreateSemaphoreW(null_mut(), tokens, tokens, wide(name).as_ptr());
        if invalid(semaphore) {
            return Err(failed(&format!("making the job pool's semaphore {name}")));
        }
        let keeper = OpenProcess(PROCESS_DUP_HANDLE, 0, pid);
        let mut kept: Handle = null_mut();
        let shared = !invalid(keeper)
            && DuplicateHandle(
                GetCurrentProcess(),
                semaphore,
                keeper,
                &mut kept,
                0,
                0,
                DUPLICATE_SAME_ACCESS,
            ) != 0;
        let why = failed(&format!(
            "giving process {pid} the job pool's semaphore {name}"
        ));
        if !invalid(keeper) {
            CloseHandle(keeper);
        }
        CloseHandle(semaphore);
        if !shared {
            return Err(why);
        }
        println!("{}", kept as usize);
    }
    Ok(0)
}

fn opened(name: &str) -> Result<Handle, String> {
    let semaphore =
        unsafe { OpenSemaphoreW(SYNCHRONIZE | SEMAPHORE_MODIFY_STATE, 0, wide(name).as_ptr()) };
    if invalid(semaphore) {
        return Err(failed(&format!("opening the job pool's semaphore {name}")));
    }
    Ok(semaphore)
}

fn take(name: &str, most: u32) -> Result<u8, String> {
    let semaphore = opened(name)?;
    let taken = (0..most)
        .take_while(|_| unsafe { WaitForSingleObject(semaphore, 0) } == 0)
        .count();
    unsafe { CloseHandle(semaphore) };
    println!("{taken}");
    Ok(0)
}

fn give(name: &str, count: u32) -> Result<u8, String> {
    let semaphore = opened(name)?;
    let given = (0..count)
        .take_while(|_| unsafe { ReleaseSemaphore(semaphore, 1, null_mut()) } != 0)
        .count();
    unsafe { CloseHandle(semaphore) };
    println!("{given}");
    Ok(0)
}

fn drop_kept(pid: u32, handle: usize) -> Result<u8, String> {
    unsafe {
        let keeper = OpenProcess(PROCESS_DUP_HANDLE, 0, pid);
        if invalid(keeper) {
            return Err(failed(&format!("opening process {pid}")));
        }
        let dropped = DuplicateHandle(
            keeper,
            handle as Handle,
            null_mut(),
            null_mut(),
            0,
            0,
            DUPLICATE_CLOSE_SOURCE,
        );
        let why = failed(&format!("closing process {pid}'s handle {handle}"));
        CloseHandle(keeper);
        if dropped == 0 {
            return Err(why);
        }
    }
    Ok(0)
}

fn credential_target(service: &str, account: &str) -> Vec<u16> {
    wide(&format!("{service}/{account}"))
}

pub fn credential_get(service: &str, account: &str) -> io::Result<Option<Vec<u8>>> {
    let target = credential_target(service, account);
    let mut credential: *mut Credential = null_mut();
    if unsafe { CredReadW(target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut credential) } == 0 {
        let error = io::Error::last_os_error();
        return match error.raw_os_error() {
            Some(ERROR_NOT_FOUND) => Ok(None),
            _ => Err(error),
        };
    }
    let value = unsafe {
        let read = &*credential;
        let value = if read.blob.is_null() {
            Vec::new()
        } else {
            std::slice::from_raw_parts(read.blob, read.blob_size as usize).to_vec()
        };
        CredFree(credential.cast());
        value
    };
    Ok(Some(value))
}

pub fn credential_set(service: &str, account: &str, value: &[u8]) -> io::Result<()> {
    let mut target = credential_target(service, account);
    let mut user = wide(account);
    let credential = Credential {
        flags: 0,
        kind: CRED_TYPE_GENERIC,
        target_name: target.as_mut_ptr(),
        comment: null_mut(),
        last_written: FileTime::default(),
        blob_size: u32::try_from(value.len()).map_err(io::Error::other)?,
        blob: value.as_ptr().cast_mut(),
        persist: CRED_PERSIST_LOCAL_MACHINE,
        attribute_count: 0,
        attributes: null_mut(),
        target_alias: null_mut(),
        user_name: user.as_mut_ptr(),
    };
    if unsafe { CredWriteW(&credential, 0) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

pub fn credential_delete(service: &str, account: &str) -> io::Result<()> {
    let target = credential_target(service, account);
    if unsafe { CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0) } == 0 {
        let error = io::Error::last_os_error();
        if error.raw_os_error() != Some(ERROR_NOT_FOUND) {
            return Err(error);
        }
    }
    Ok(())
}

pub fn run() -> i32 {
    let args: Vec<String> = env::args().collect();
    let done = match (args.get(1).map(String::as_str), args.get(2)) {
        (Some("serve"), _) => crate::serve_loop(io::stdin().lock(), io::stdout().lock())
            .map(|()| 0)
            .map_err(|error| error.to_string()),
        (Some("own-pipe"), Some(name)) => own_pipe(name),
        (Some("keep-out"), Some(pid)) => keep_out(pid),
        (Some("write-kept"), Some(path)) => write_kept(path),
        (Some("job"), Some(name)) => run_in_job(name, &args[3..]),
        (Some("box"), Some(name)) => run_contained(name, &args[3..]),
        (Some("low"), Some(name)) => run_at_low(name, &args[3..]),
        (Some("tidy"), Some(pid)) if args.len() >= 5 => tidy(pid, &args[3], &args[4], &args[5..]),
        (Some("scan"), _) => scan(&args[2..]),
        (Some("procs"), _) => processes(&args[2..]),
        (Some("semaphore"), Some(name)) => number(args.get(3)).and_then(|tokens| number(args.get(4)).and_then(|pid| semaphore_kept_by(name, tokens, pid))),
        (Some("take"), Some(name)) => number(args.get(3)).and_then(|most| take(name, most)),
        (Some("give"), Some(name)) => number(args.get(3)).and_then(|count| give(name, count)),
        (Some("drop"), pid) => number(pid).and_then(|pid| number(args.get(3)).and_then(|handle| drop_kept(pid, handle))),
        _ => Err(format!("usage: helper own-pipe <pipe> | {KEEP_OUT_USAGE} | {WRITE_KEPT_USAGE} | {JOB_USAGE} | {BOX_USAGE} | {LOW_USAGE} | scan [name ...] | procs [pid ...] | {POOL_USAGE} | serve")),
    };
    match done {
        Ok(code) => i32::from(code),
        Err(why) => {
            eprintln!("{why}");
            1
        }
    }
}
