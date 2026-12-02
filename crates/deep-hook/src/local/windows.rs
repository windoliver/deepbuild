#![allow(non_snake_case)]

use std::ffi::c_void;
use std::fs::File;
use std::io;
use std::os::windows::io::AsRawHandle;
use std::path::Path;
use std::ptr::null_mut;

type Handle = *mut c_void;

const ERROR_ACCESS_DENIED: u32 = 5;
const WAIT_TIMEOUT: u32 = 258;
const SYNCHRONIZE: u32 = 0x0010_0000;
const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
const PROCESS_BASIC_INFORMATION: u32 = 0;
const COMMAND_PROCESSOR: &str = "cmd.exe";

#[repr(C)]
#[derive(Default)]
struct BasicInformation {
    exit_status: usize,
    environment_block: usize,
    affinity: usize,
    base_priority: usize,
    pid: usize,
    parent: usize,
}

#[repr(C)]
#[derive(Default)]
struct FileTime {
    low: u32,
    high: u32,
}

#[repr(C)]
#[derive(Default)]
struct FileInformation {
    attributes: u32,
    created: FileTime,
    accessed: FileTime,
    written: FileTime,
    volume: u32,
    size_high: u32,
    size_low: u32,
    links: u32,
    index_high: u32,
    index_low: u32,
}

#[link(name = "ntdll")]
extern "system" {
    fn NtQueryInformationProcess(
        process: Handle,
        class: u32,
        information: *mut c_void,
        length: u32,
        returned: *mut u32,
    ) -> i32;
}

#[link(name = "kernel32")]
extern "system" {
    fn CloseHandle(handle: Handle) -> i32;
    fn WaitForSingleObject(handle: Handle, ms: u32) -> u32;
    fn GetLastError() -> u32;
    fn GetCurrentProcess() -> Handle;
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> Handle;
    fn GetProcessTimes(
        process: Handle,
        created: *mut FileTime,
        exited: *mut FileTime,
        kernel: *mut FileTime,
        user: *mut FileTime,
    ) -> i32;
    fn GetFileInformationByHandle(file: Handle, information: *mut FileInformation) -> i32;
    fn QueryFullProcessImageNameW(
        process: Handle,
        flags: u32,
        name: *mut u16,
        size: *mut u32,
    ) -> i32;
}

fn invalid(handle: Handle) -> bool {
    handle.is_null() || handle as isize == -1
}

fn parent_of(process: Handle) -> u32 {
    let mut me = BasicInformation::default();
    let read = unsafe {
        NtQueryInformationProcess(
            process,
            PROCESS_BASIC_INFORMATION,
            (&raw mut me).cast(),
            std::mem::size_of::<BasicInformation>() as u32,
            null_mut(),
        )
    };
    if read == 0 {
        me.parent as u32
    } else {
        0
    }
}

pub fn parent_id() -> u32 {
    parent_of(unsafe { GetCurrentProcess() })
}

pub fn caller_id() -> u32 {
    let parent = parent_id();
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, parent);
        if invalid(process) {
            return parent;
        }
        let mut image = [0u16; 1024];
        let mut length = image.len() as u32;
        let named = QueryFullProcessImageNameW(process, 0, image.as_mut_ptr(), &mut length) != 0;
        let above = parent_of(process);
        CloseHandle(process);
        let image = String::from_utf16_lossy(&image[..length as usize]);
        let ran_a_line = named
            && Path::new(&image)
                .file_name()
                .is_some_and(|file| file.eq_ignore_ascii_case(COMMAND_PROCESSOR));
        if ran_a_line && above != 0 {
            above
        } else {
            parent
        }
    }
}

pub fn started(pid: u32) -> String {
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if invalid(process) {
            return String::new();
        }
        let (mut created, mut exited, mut kernel, mut user) = (
            FileTime::default(),
            FileTime::default(),
            FileTime::default(),
            FileTime::default(),
        );
        let read = GetProcessTimes(process, &mut created, &mut exited, &mut kernel, &mut user);
        CloseHandle(process);
        if read == 0 {
            return String::new();
        }
        ((u64::from(created.high) << 32) | u64::from(created.low)).to_string()
    }
}

pub fn alive(pid: u32) -> bool {
    unsafe {
        let process = OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if invalid(process) {
            return GetLastError() == ERROR_ACCESS_DENIED;
        }
        let running = WaitForSingleObject(process, 0) == WAIT_TIMEOUT;
        CloseHandle(process);
        running
    }
}

pub struct Identity {
    pub volume: u32,
    pub index: u64,
    pub links: u32,
}

pub fn identity(file: &File) -> io::Result<Identity> {
    let mut information = FileInformation::default();
    if unsafe { GetFileInformationByHandle(file.as_raw_handle().cast(), &mut information) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(Identity {
        volume: information.volume,
        index: (u64::from(information.index_high) << 32) | u64::from(information.index_low),
        links: information.links,
    })
}
