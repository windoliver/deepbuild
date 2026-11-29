#![allow(non_snake_case)]

use std::ffi::c_void;
use std::fs::File;
use std::io::{self, ErrorKind, Read, Write};
use std::net::Shutdown;
use std::os::windows::ffi::OsStrExt;
use std::os::windows::io::AsRawHandle;
use std::path::Path;
use std::ptr::null_mut;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;

type Handle = *mut c_void;

const GENERIC_READ: u32 = 0x8000_0000;
const GENERIC_WRITE: u32 = 0x4000_0000;
const OPEN_EXISTING: u32 = 3;
const FILE_FLAG_OVERLAPPED: u32 = 0x4000_0000;
const ERROR_ACCESS_DENIED: u32 = 5;
const ERROR_PIPE_BUSY: u32 = 231;
const ERROR_IO_PENDING: u32 = 997;
const WAIT_OBJECT_0: u32 = 0;
const WAIT_TIMEOUT: u32 = 258;
const INFINITE: u32 = u32::MAX;
const TH32CS_SNAPPROCESS: u32 = 2;
const SYNCHRONIZE: u32 = 0x0010_0000;
const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
const BUSY_PIPE_WAIT_MS: u32 = 50;
const NO_TIMEOUT: u64 = u64::MAX;

#[repr(C)]
struct Overlapped {
    internal: usize,
    internal_high: usize,
    offset: u32,
    offset_high: u32,
    event: Handle,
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

#[link(name = "kernel32")]
extern "system" {
    fn CreateFileW(
        name: *const u16,
        access: u32,
        share: u32,
        security: *mut c_void,
        disposition: u32,
        flags: u32,
        template: Handle,
    ) -> Handle;
    fn CloseHandle(handle: Handle) -> i32;
    fn ReadFile(
        file: Handle,
        buffer: *mut u8,
        bytes: u32,
        read: *mut u32,
        overlapped: *mut Overlapped,
    ) -> i32;
    fn WriteFile(
        file: Handle,
        buffer: *const u8,
        bytes: u32,
        written: *mut u32,
        overlapped: *mut Overlapped,
    ) -> i32;
    fn GetOverlappedResult(
        file: Handle,
        overlapped: *mut Overlapped,
        transferred: *mut u32,
        wait: i32,
    ) -> i32;
    fn CancelIoEx(file: Handle, overlapped: *mut Overlapped) -> i32;
    fn CreateEventW(security: *mut c_void, manual: i32, initial: i32, name: *const u16) -> Handle;
    fn SetEvent(event: Handle) -> i32;
    fn WaitForMultipleObjects(count: u32, handles: *const Handle, all: i32, ms: u32) -> u32;
    fn WaitForSingleObject(handle: Handle, ms: u32) -> u32;
    fn WaitNamedPipeW(name: *const u16, ms: u32) -> i32;
    fn GetLastError() -> u32;
    fn GetCurrentProcessId() -> u32;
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
    fn GetFileInformationByHandle(file: Handle, information: *mut FileInformation) -> i32;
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

pub fn pipe_name(socket: &Path) -> String {
    let whole = std::path::absolute(socket).unwrap_or_else(|_| socket.to_path_buf());
    let digest = ring::digest::digest(
        &ring::digest::SHA256,
        whole.to_string_lossy().to_lowercase().as_bytes(),
    );
    let hex: String = digest
        .as_ref()
        .iter()
        .take(16)
        .map(|byte| format!("{byte:02x}"))
        .collect();
    format!(r"\\.\pipe\deepbuild-{hex}")
}

struct Ends {
    pipe: Handle,
    shut: Handle,
}

unsafe impl Send for Ends {}
unsafe impl Sync for Ends {}

impl Drop for Ends {
    fn drop(&mut self) {
        unsafe {
            CloseHandle(self.pipe);
            CloseHandle(self.shut);
        }
    }
}

pub struct Pipe {
    ends: Arc<Ends>,
    read_ms: AtomicU64,
    write_ms: AtomicU64,
}

fn millis(timeout: Option<Duration>) -> u64 {
    timeout.map_or(NO_TIMEOUT, |t| (t.as_millis() as u64).max(1))
}

impl Pipe {
    pub fn connect<P: AsRef<Path>>(socket: P) -> io::Result<Pipe> {
        let name = wide(&pipe_name(socket.as_ref()));
        loop {
            let pipe = unsafe {
                CreateFileW(
                    name.as_ptr(),
                    GENERIC_READ | GENERIC_WRITE,
                    0,
                    null_mut(),
                    OPEN_EXISTING,
                    FILE_FLAG_OVERLAPPED,
                    null_mut(),
                )
            };
            if !invalid(pipe) {
                let shut = unsafe { CreateEventW(null_mut(), 1, 0, std::ptr::null()) };
                if invalid(shut) {
                    let error = io::Error::last_os_error();
                    unsafe { CloseHandle(pipe) };
                    return Err(error);
                }
                return Ok(Pipe {
                    ends: Arc::new(Ends { pipe, shut }),
                    read_ms: AtomicU64::new(NO_TIMEOUT),
                    write_ms: AtomicU64::new(NO_TIMEOUT),
                });
            }
            let error = io::Error::last_os_error();
            if error.raw_os_error() != Some(ERROR_PIPE_BUSY as i32)
                || unsafe { WaitNamedPipeW(name.as_ptr(), BUSY_PIPE_WAIT_MS) } == 0
            {
                return Err(error);
            }
        }
    }

    pub fn try_clone(&self) -> io::Result<Pipe> {
        Ok(Pipe {
            ends: Arc::clone(&self.ends),
            read_ms: AtomicU64::new(self.read_ms.load(Ordering::SeqCst)),
            write_ms: AtomicU64::new(self.write_ms.load(Ordering::SeqCst)),
        })
    }

    pub fn set_read_timeout(&self, timeout: Option<Duration>) -> io::Result<()> {
        self.read_ms.store(millis(timeout), Ordering::SeqCst);
        Ok(())
    }

    pub fn set_write_timeout(&self, timeout: Option<Duration>) -> io::Result<()> {
        self.write_ms.store(millis(timeout), Ordering::SeqCst);
        Ok(())
    }

    pub fn shutdown(&self, _how: Shutdown) -> io::Result<()> {
        unsafe { SetEvent(self.ends.shut) };
        Ok(())
    }

    fn finish(&self, started: i32, overlapped: &mut Overlapped, timeout: u64) -> io::Result<usize> {
        let mut moved = 0u32;
        unsafe {
            if started == 0 && GetLastError() != ERROR_IO_PENDING {
                let error = io::Error::last_os_error();
                CloseHandle(overlapped.event);
                return if error.kind() == ErrorKind::BrokenPipe {
                    Ok(0)
                } else {
                    Err(error)
                };
            }
            let waits = [overlapped.event, self.ends.shut];
            let ms = if timeout == NO_TIMEOUT {
                INFINITE
            } else {
                timeout.min(u64::from(INFINITE - 1)) as u32
            };
            let woke = WaitForMultipleObjects(2, waits.as_ptr(), 0, ms);
            if woke != WAIT_OBJECT_0 {
                CancelIoEx(self.ends.pipe, overlapped);
            }
            let done = GetOverlappedResult(self.ends.pipe, overlapped, &mut moved, 1);
            let error = io::Error::last_os_error();
            CloseHandle(overlapped.event);
            if woke == WAIT_TIMEOUT && (done == 0 || moved == 0) {
                return Err(io::Error::new(
                    ErrorKind::TimedOut,
                    "the pipe's deadline passed",
                ));
            }
            if woke != WAIT_OBJECT_0 && woke != WAIT_TIMEOUT {
                return Ok(0);
            }
            if done == 0 {
                return if error.kind() == ErrorKind::BrokenPipe {
                    Ok(0)
                } else {
                    Err(error)
                };
            }
        }
        Ok(moved as usize)
    }

    fn overlapped() -> io::Result<Overlapped> {
        let event = unsafe { CreateEventW(null_mut(), 1, 0, std::ptr::null()) };
        if invalid(event) {
            return Err(io::Error::last_os_error());
        }
        Ok(Overlapped {
            internal: 0,
            internal_high: 0,
            offset: 0,
            offset_high: 0,
            event,
        })
    }
}

impl Read for Pipe {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        let mut overlapped = Pipe::overlapped()?;
        let bytes = buffer.len().min(u32::MAX as usize) as u32;
        let started = unsafe {
            ReadFile(
                self.ends.pipe,
                buffer.as_mut_ptr(),
                bytes,
                null_mut(),
                &mut overlapped,
            )
        };
        self.finish(
            started,
            &mut overlapped,
            self.read_ms.load(Ordering::SeqCst),
        )
    }
}

impl Write for Pipe {
    fn write(&mut self, buffer: &[u8]) -> io::Result<usize> {
        let mut overlapped = Pipe::overlapped()?;
        let bytes = buffer.len().min(u32::MAX as usize) as u32;
        let started = unsafe {
            WriteFile(
                self.ends.pipe,
                buffer.as_ptr(),
                bytes,
                null_mut(),
                &mut overlapped,
            )
        };
        self.finish(
            started,
            &mut overlapped,
            self.write_ms.load(Ordering::SeqCst),
        )
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

pub fn parent_id() -> u32 {
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if invalid(snapshot) {
            return 0;
        }
        let me = GetCurrentProcessId();
        let mut entry: ProcessEntry = std::mem::zeroed();
        entry.size = std::mem::size_of::<ProcessEntry>() as u32;
        let mut parent = 0;
        let mut more = Process32FirstW(snapshot, &mut entry);
        while more != 0 {
            if entry.pid == me {
                parent = entry.parent;
                break;
            }
            more = Process32NextW(snapshot, &mut entry);
        }
        CloseHandle(snapshot);
        parent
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
