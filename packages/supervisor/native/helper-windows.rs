#![allow(non_snake_case)]

use std::env;
use std::ffi::c_void;
use std::os::windows::ffi::OsStrExt;
use std::process::ExitCode;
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

#[link(name = "kernel32")]
extern "system" {
    fn GetCurrentProcess() -> Handle;
    fn CloseHandle(handle: Handle) -> i32;
    fn GetLastError() -> u32;
    fn CreateFileW(name: *const u16, access: u32, share: u32, security: *mut c_void, disposition: u32, flags: u32, template: Handle) -> Handle;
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

fn own_pipe(name: &str) -> Result<(), String> {
    let mut acl = only_this_user()?;
    unsafe {
        let pipe = CreateFileW(wide(name).as_ptr(), READ_CONTROL | WRITE_DAC, 0, null_mut(), OPEN_EXISTING, 0, null_mut());
        if pipe as isize == -1 {
            return Err(failed(&format!("opening {name} to limit it to you")));
        }
        let status = SetSecurityInfo(pipe, SE_KERNEL_OBJECT, DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION, null_mut(), null_mut(), acl.as_mut_ptr().cast(), null_mut());
        CloseHandle(pipe);
        if status != 0 {
            return Err(format!("limiting {name} to you failed with Windows error {status}"));
        }
    }
    Ok(())
}

fn main() -> ExitCode {
    let args: Vec<String> = env::args().collect();
    let done = match (args.get(1).map(String::as_str), args.get(2)) {
        (Some("own-pipe"), Some(name)) => own_pipe(name),
        _ => Err("usage: helper own-pipe <pipe>".to_string()),
    };
    match done {
        Ok(()) => ExitCode::SUCCESS,
        Err(why) => {
            eprintln!("{why}");
            ExitCode::FAILURE
        }
    }
}
