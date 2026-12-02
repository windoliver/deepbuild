#![allow(non_snake_case)]

use std::ffi::c_void;
use std::io::{self, ErrorKind, Read, Write};
use std::net::Shutdown;
use std::os::windows::ffi::OsStrExt;
use std::path::Path;
use std::ptr::null_mut;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

type Handle = *mut c_void;

const GENERIC_READ: u32 = 0x8000_0000;
const GENERIC_WRITE: u32 = 0x4000_0000;
const OPEN_EXISTING: u32 = 3;
const FILE_FLAG_OVERLAPPED: u32 = 0x4000_0000;
const FILE_FLAG_FIRST_PIPE_INSTANCE: u32 = 0x0008_0000;
const PIPE_ACCESS_DUPLEX: u32 = 3;
const PIPE_REJECT_REMOTE_CLIENTS: u32 = 8;
const PIPE_UNLIMITED_INSTANCES: u32 = 255;
const PIPE_BUFFER_BYTES: u32 = 65_536;
const ERROR_PIPE_BUSY: u32 = 231;
const ERROR_PIPE_CONNECTED: u32 = 535;
const ERROR_IO_PENDING: u32 = 997;
const WAIT_OBJECT_0: u32 = 0;
const WAIT_TIMEOUT: u32 = 258;
const INFINITE: u32 = u32::MAX;
const BUSY_PIPE_WAIT_MS: u32 = 50;
const NO_TIMEOUT: u64 = u64::MAX;
const TOKEN_QUERY: u32 = 0x0008;
const TOKEN_USER: u32 = 1;
const ACL_REVISION: u32 = 2;
const SECURITY_DESCRIPTOR_REVISION: u32 = 1;
const FILE_ALL_ACCESS: u32 = 0x001F_01FF;
const ACL_HEADER_BYTES: u32 = 8;
const ACE_BYTES_BEFORE_SID: u32 = 8;
const BACKSLASH: char = 92 as char;

#[repr(C)]
struct Overlapped {
    internal: usize,
    internal_high: usize,
    offset: u32,
    offset_high: u32,
    event: Handle,
}

#[repr(C)]
struct SecurityAttributes {
    length: u32,
    descriptor: *mut c_void,
    inherit: i32,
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
    fn CreateNamedPipeW(
        name: *const u16,
        open: u32,
        pipe: u32,
        instances: u32,
        out_bytes: u32,
        in_bytes: u32,
        timeout: u32,
        security: *mut SecurityAttributes,
    ) -> Handle;
    fn ConnectNamedPipe(pipe: Handle, overlapped: *mut Overlapped) -> i32;
    fn PeekNamedPipe(
        pipe: Handle,
        buffer: *mut u8,
        bytes: u32,
        read: *mut u32,
        available: *mut u32,
        left: *mut u32,
    ) -> i32;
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
    fn GetCurrentProcess() -> Handle;
}

#[link(name = "advapi32")]
extern "system" {
    fn OpenProcessToken(process: Handle, access: u32, token: *mut Handle) -> i32;
    fn GetTokenInformation(
        token: Handle,
        class: u32,
        information: *mut c_void,
        length: u32,
        needed: *mut u32,
    ) -> i32;
    fn GetLengthSid(sid: *mut c_void) -> u32;
    fn InitializeAcl(acl: *mut c_void, length: u32, revision: u32) -> i32;
    fn AddAccessAllowedAce(acl: *mut c_void, revision: u32, mask: u32, sid: *mut c_void) -> i32;
    fn InitializeSecurityDescriptor(descriptor: *mut c_void, revision: u32) -> i32;
    fn SetSecurityDescriptorDacl(
        descriptor: *mut c_void,
        present: i32,
        acl: *mut c_void,
        defaulted: i32,
    ) -> i32;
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
    format!("{BACKSLASH}{BACKSLASH}.{BACKSLASH}pipe{BACKSLASH}deepbuild-{hex}")
}

fn event() -> io::Result<Handle> {
    let made = unsafe { CreateEventW(null_mut(), 1, 0, std::ptr::null()) };
    if invalid(made) {
        return Err(io::Error::last_os_error());
    }
    Ok(made)
}

fn overlapped() -> io::Result<Overlapped> {
    Ok(Overlapped {
        internal: 0,
        internal_high: 0,
        offset: 0,
        offset_high: 0,
        event: event()?,
    })
}

struct Ends {
    pipe: Handle,
    shut: Handle,
    read_ms: AtomicU64,
    write_ms: AtomicU64,
    nonblocking: AtomicBool,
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
}

fn millis(timeout: Option<Duration>) -> u64 {
    timeout.map_or(NO_TIMEOUT, |t| (t.as_millis() as u64).max(1))
}

impl Pipe {
    fn over(pipe: Handle) -> io::Result<Pipe> {
        let shut = match event() {
            Ok(shut) => shut,
            Err(error) => {
                unsafe { CloseHandle(pipe) };
                return Err(error);
            }
        };
        Ok(Pipe {
            ends: Arc::new(Ends {
                pipe,
                shut,
                read_ms: AtomicU64::new(NO_TIMEOUT),
                write_ms: AtomicU64::new(NO_TIMEOUT),
                nonblocking: AtomicBool::new(false),
            }),
        })
    }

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
                return Pipe::over(pipe);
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
        })
    }

    pub fn set_read_timeout(&self, timeout: Option<Duration>) -> io::Result<()> {
        self.ends.read_ms.store(millis(timeout), Ordering::SeqCst);
        Ok(())
    }

    pub fn set_write_timeout(&self, timeout: Option<Duration>) -> io::Result<()> {
        self.ends.write_ms.store(millis(timeout), Ordering::SeqCst);
        Ok(())
    }

    pub fn set_nonblocking(&self, nonblocking: bool) -> io::Result<()> {
        self.ends.nonblocking.store(nonblocking, Ordering::SeqCst);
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

    fn nothing_waits(&self) -> io::Result<bool> {
        let mut available = 0u32;
        let peeked = unsafe {
            PeekNamedPipe(
                self.ends.pipe,
                null_mut(),
                0,
                null_mut(),
                &mut available,
                null_mut(),
            )
        };
        if peeked == 0 {
            let error = io::Error::last_os_error();
            return if error.kind() == ErrorKind::BrokenPipe {
                Ok(false)
            } else {
                Err(error)
            };
        }
        Ok(available == 0)
    }

    fn read_some(&self, buffer: &mut [u8]) -> io::Result<usize> {
        if self.ends.nonblocking.load(Ordering::SeqCst) && self.nothing_waits()? {
            return Err(ErrorKind::WouldBlock.into());
        }
        let mut overlapped = overlapped()?;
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
            self.ends.read_ms.load(Ordering::SeqCst),
        )
    }

    fn write_some(&self, buffer: &[u8]) -> io::Result<usize> {
        let mut overlapped = overlapped()?;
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
            self.ends.write_ms.load(Ordering::SeqCst),
        )
    }
}

impl Read for Pipe {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        self.read_some(buffer)
    }
}

impl Read for &Pipe {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        self.read_some(buffer)
    }
}

impl Write for Pipe {
    fn write(&mut self, buffer: &[u8]) -> io::Result<usize> {
        self.write_some(buffer)
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

impl Write for &Pipe {
    fn write(&mut self, buffer: &[u8]) -> io::Result<usize> {
        self.write_some(buffer)
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

fn token_user() -> io::Result<Vec<u64>> {
    unsafe {
        let mut token: Handle = null_mut();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
            return Err(io::Error::last_os_error());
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
        let error = io::Error::last_os_error();
        CloseHandle(token);
        if read == 0 {
            return Err(error);
        }
        Ok(user)
    }
}

struct OnlyYou {
    _user: Vec<u64>,
    _acl: Vec<u64>,
    descriptor: Vec<u64>,
}

fn only_you() -> io::Result<OnlyYou> {
    let user = token_user()?;
    let sid = user[0] as *mut c_void;
    unsafe {
        let bytes = ACL_HEADER_BYTES + ACE_BYTES_BEFORE_SID + GetLengthSid(sid);
        let mut acl = vec![0u64; (bytes as usize).div_ceil(8)];
        let mut descriptor = vec![0u64; 8];
        if InitializeAcl(acl.as_mut_ptr().cast(), bytes, ACL_REVISION) == 0
            || AddAccessAllowedAce(acl.as_mut_ptr().cast(), ACL_REVISION, FILE_ALL_ACCESS, sid) == 0
            || InitializeSecurityDescriptor(
                descriptor.as_mut_ptr().cast(),
                SECURITY_DESCRIPTOR_REVISION,
            ) == 0
            || SetSecurityDescriptorDacl(
                descriptor.as_mut_ptr().cast(),
                1,
                acl.as_mut_ptr().cast(),
                0,
            ) == 0
        {
            return Err(io::Error::last_os_error());
        }
        Ok(OnlyYou {
            _user: user,
            _acl: acl,
            descriptor,
        })
    }
}

struct Waiting {
    pipe: Handle,
    connecting: Box<Overlapped>,
    connected: bool,
}

unsafe impl Send for Waiting {}

impl Drop for Waiting {
    fn drop(&mut self) {
        unsafe {
            if !invalid(self.pipe) {
                CancelIoEx(self.pipe, &mut *self.connecting);
                CloseHandle(self.pipe);
            }
            CloseHandle(self.connecting.event);
        }
    }
}

pub struct Listener {
    name: Vec<u16>,
    waiting: Mutex<Waiting>,
    nonblocking: AtomicBool,
}

fn instance(name: &[u16], first: bool) -> io::Result<Waiting> {
    let mut only_you = only_you()?;
    let mut security = SecurityAttributes {
        length: std::mem::size_of::<SecurityAttributes>() as u32,
        descriptor: only_you.descriptor.as_mut_ptr().cast(),
        inherit: 0,
    };
    let first_instance = if first {
        FILE_FLAG_FIRST_PIPE_INSTANCE
    } else {
        0
    };
    let pipe = unsafe {
        CreateNamedPipeW(
            name.as_ptr(),
            PIPE_ACCESS_DUPLEX | FILE_FLAG_OVERLAPPED | first_instance,
            PIPE_REJECT_REMOTE_CLIENTS,
            PIPE_UNLIMITED_INSTANCES,
            PIPE_BUFFER_BYTES,
            PIPE_BUFFER_BYTES,
            0,
            &mut security,
        )
    };
    if invalid(pipe) {
        return Err(io::Error::last_os_error());
    }
    let mut connecting = match overlapped() {
        Ok(connecting) => Box::new(connecting),
        Err(error) => {
            unsafe { CloseHandle(pipe) };
            return Err(error);
        }
    };
    let started = unsafe { ConnectNamedPipe(pipe, &mut *connecting) };
    let why = unsafe { GetLastError() };
    let connected = started != 0 || why == ERROR_PIPE_CONNECTED;
    let waiting = Waiting {
        pipe,
        connecting,
        connected,
    };
    if !connected && why != ERROR_IO_PENDING {
        return Err(io::Error::from_raw_os_error(why as i32));
    }
    Ok(waiting)
}

impl Listener {
    pub fn bind<P: AsRef<Path>>(socket: P) -> io::Result<Listener> {
        let name = wide(&pipe_name(socket.as_ref()));
        let waiting = instance(&name, true)?;
        Ok(Listener {
            name,
            waiting: Mutex::new(waiting),
            nonblocking: AtomicBool::new(false),
        })
    }

    pub fn set_nonblocking(&self, nonblocking: bool) -> io::Result<()> {
        self.nonblocking.store(nonblocking, Ordering::SeqCst);
        Ok(())
    }

    pub fn accept(&self) -> io::Result<(Pipe, ())> {
        let mut waiting = self
            .waiting
            .lock()
            .map_err(|_| io::Error::other("the listener's lock is poisoned"))?;
        if !waiting.connected {
            let ms = if self.nonblocking.load(Ordering::SeqCst) {
                0
            } else {
                INFINITE
            };
            if unsafe { WaitForSingleObject(waiting.connecting.event, ms) } != WAIT_OBJECT_0 {
                return Err(ErrorKind::WouldBlock.into());
            }
        }
        let mut taken = std::mem::replace(&mut *waiting, instance(&self.name, false)?);
        let pipe = std::mem::replace(&mut taken.pipe, null_mut());
        Pipe::over(pipe).map(|pipe| (pipe, ()))
    }
}
