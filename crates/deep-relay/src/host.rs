use std::io;
use std::time::Duration;

#[cfg(unix)]
pub type Socket = i32;
#[cfg(windows)]
pub type Socket = usize;

#[cfg(unix)]
pub fn socket_of(socket: &impl std::os::fd::AsRawFd) -> Socket {
    socket.as_raw_fd()
}

#[cfg(windows)]
pub fn socket_of(socket: &impl std::os::windows::io::AsRawSocket) -> Socket {
    socket.as_raw_socket() as Socket
}

pub use queue::Ready;

#[cfg(unix)]
const EVENTS_A_WAIT: usize = 128;

#[cfg(target_vendor = "apple")]
mod queue {
    use super::*;
    use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};

    const READ: i16 = -1;
    const WRITE: i16 = -2;
    const ADD: u16 = 0x1;
    const ENABLE: u16 = 0x4;
    const DISABLE: u16 = 0x8;

    #[repr(C)]
    struct Event {
        ident: usize,
        filter: i16,
        flags: u16,
        fflags: u32,
        data: isize,
        udata: usize,
    }

    #[repr(C)]
    struct Timespec {
        secs: i64,
        nanos: i64,
    }

    extern "C" {
        fn kqueue() -> i32;
        fn kevent(
            queue: i32,
            changes: *const Event,
            change_count: i32,
            events: *mut Event,
            event_count: i32,
            timeout: *const Timespec,
        ) -> i32;
    }

    pub struct Ready {
        queue: OwnedFd,
        events: Vec<Event>,
    }

    impl Ready {
        pub fn new() -> io::Result<Ready> {
            let queue = unsafe { kqueue() };
            if queue < 0 {
                return Err(io::Error::last_os_error());
            }
            Ok(Ready {
                queue: unsafe { OwnedFd::from_raw_fd(queue) },
                events: Vec::with_capacity(EVENTS_A_WAIT),
            })
        }

        pub fn watch(
            &mut self,
            socket: Socket,
            key: u64,
            read: bool,
            write: bool,
        ) -> io::Result<()> {
            let change = |filter, on| Event {
                ident: socket as usize,
                filter,
                flags: ADD | if on { ENABLE } else { DISABLE },
                fflags: 0,
                data: 0,
                udata: key as usize,
            };
            let changes = [change(READ, read), change(WRITE, write)];
            let (queue, none) = (self.queue.as_raw_fd(), std::ptr::null_mut());
            match unsafe { kevent(queue, changes.as_ptr(), 2, none, 0, std::ptr::null()) } {
                0.. => Ok(()),
                _ => Err(io::Error::last_os_error()),
            }
        }

        pub fn wait(&mut self, wait: Option<Duration>, ready: &mut Vec<u64>) {
            let wait = wait.map(|w| Timespec {
                secs: w.as_secs() as i64,
                nanos: w.subsec_nanos() as i64,
            });
            let timeout = wait.as_ref().map_or(std::ptr::null(), |w| w as *const _);
            let (queue, into) = (self.queue.as_raw_fd(), self.events.as_mut_ptr());
            let most = EVENTS_A_WAIT as i32;
            let count = unsafe { kevent(queue, std::ptr::null(), 0, into, most, timeout) };
            unsafe { self.events.set_len(count.max(0) as usize) };
            ready.extend(self.events.iter().map(|e| e.udata as u64));
        }
    }
}

#[cfg(target_os = "linux")]
mod queue {
    use super::*;
    use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};

    const CLOSE_ON_EXEC: i32 = 0o2000000;
    const ADD: i32 = 1;
    const CHANGE: i32 = 3;
    const IN: u32 = 1;
    const OUT: u32 = 4;

    #[repr(C)]
    #[cfg_attr(target_arch = "x86_64", repr(packed))]
    struct Event {
        events: u32,
        key: u64,
    }

    extern "C" {
        fn epoll_create1(flags: i32) -> i32;
        fn epoll_ctl(queue: i32, op: i32, socket: i32, event: *mut Event) -> i32;
        fn epoll_wait(queue: i32, events: *mut Event, count: i32, timeout_ms: i32) -> i32;
    }

    pub struct Ready {
        queue: OwnedFd,
        events: Vec<Event>,
    }

    impl Ready {
        pub fn new() -> io::Result<Ready> {
            let queue = unsafe { epoll_create1(CLOSE_ON_EXEC) };
            if queue < 0 {
                return Err(io::Error::last_os_error());
            }
            Ok(Ready {
                queue: unsafe { OwnedFd::from_raw_fd(queue) },
                events: Vec::with_capacity(EVENTS_A_WAIT),
            })
        }

        pub fn watch(
            &mut self,
            socket: Socket,
            key: u64,
            read: bool,
            write: bool,
        ) -> io::Result<()> {
            let events = if read { IN } else { 0 } | if write { OUT } else { 0 };
            let queue = self.queue.as_raw_fd();
            let set = |op| unsafe { epoll_ctl(queue, op, socket, &mut Event { events, key }) };
            if set(CHANGE) == 0 || set(ADD) == 0 {
                return Ok(());
            }
            Err(io::Error::last_os_error())
        }

        pub fn wait(&mut self, wait: Option<Duration>, ready: &mut Vec<u64>) {
            let (queue, into) = (self.queue.as_raw_fd(), self.events.as_mut_ptr());
            let count = unsafe { epoll_wait(queue, into, EVENTS_A_WAIT as i32, millis(wait)) };
            unsafe { self.events.set_len(count.max(0) as usize) };
            ready.extend(self.events.iter().map(|e| e.key));
        }
    }
}

#[cfg(windows)]
mod queue {
    use super::*;
    use std::collections::BTreeMap;

    const IN: i16 = 0x300;
    const OUT: i16 = 0x10;
    const INVALID: i16 = 0x4;

    #[repr(C)]
    struct PollFd {
        socket: Socket,
        events: i16,
        revents: i16,
    }

    #[link(name = "ws2_32")]
    extern "system" {
        #[link_name = "WSAPoll"]
        fn poll(fds: *mut PollFd, count: std::ffi::c_uint, timeout_ms: i32) -> i32;
    }

    pub struct Ready {
        held: BTreeMap<Socket, (u64, i16)>,
    }

    impl Ready {
        pub fn new() -> io::Result<Ready> {
            let held = BTreeMap::new();
            Ok(Ready { held })
        }

        pub fn watch(
            &mut self,
            socket: Socket,
            key: u64,
            read: bool,
            write: bool,
        ) -> io::Result<()> {
            let events = if read { IN } else { 0 } | if write { OUT } else { 0 };
            self.held.insert(socket, (key, events));
            Ok(())
        }

        pub fn wait(&mut self, wait: Option<Duration>, ready: &mut Vec<u64>) {
            let fds = self.held.iter().map(|(socket, (_, events))| PollFd {
                socket: *socket,
                events: *events,
                revents: 0,
            });
            let mut fds: Vec<PollFd> = fds.collect();
            unsafe { poll(fds.as_mut_ptr(), fds.len() as _, millis(wait)) };
            for fd in fds.iter().filter(|fd| fd.revents != 0) {
                if fd.revents & INVALID != 0 {
                    self.held.remove(&fd.socket);
                } else if let Some((key, _)) = self.held.get(&fd.socket) {
                    ready.push(*key);
                }
            }
        }
    }
}

#[cfg(not(target_vendor = "apple"))]
fn millis(wait: Option<Duration>) -> i32 {
    match wait {
        None => -1,
        Some(w) if w.is_zero() => 0,
        Some(w) => w.as_millis().min(60_000) as i32 + 1,
    }
}

#[cfg(windows)]
pub fn open_files() -> Option<u64> {
    None
}

#[cfg(unix)]
pub fn open_files() -> Option<u64> {
    #[cfg(target_vendor = "apple")]
    const OPEN_FILES: i32 = 8;
    #[cfg(not(target_vendor = "apple"))]
    const OPEN_FILES: i32 = 7;

    #[repr(C)]
    struct Limit {
        now: u64,
        most: u64,
    }

    extern "C" {
        fn getrlimit(what: i32, limit: *mut Limit) -> i32;
        fn setrlimit(what: i32, limit: *const Limit) -> i32;
    }

    let mut limit = Limit { now: 0, most: 0 };
    if unsafe { getrlimit(OPEN_FILES, &mut limit) } != 0 {
        return None;
    }
    let most = limit.most.min(kernel_open_files());
    if limit.now < most {
        let raised = Limit { now: most, ..limit };
        if unsafe { setrlimit(OPEN_FILES, &raised) } == 0 {
            return Some(most);
        }
    }
    Some(limit.now.min(most))
}

#[cfg(target_vendor = "apple")]
fn kernel_open_files() -> u64 {
    use std::ffi::{c_char, c_void};

    extern "C" {
        fn sysctlbyname(
            name: *const c_char,
            old: *mut c_void,
            old_len: *mut usize,
            new: *mut c_void,
            new_len: usize,
        ) -> i32;
    }

    let mut most = 0i32;
    let mut len = size_of::<i32>();
    let (name, into) = (c"kern.maxfilesperproc".as_ptr(), (&raw mut most).cast());
    match unsafe { sysctlbyname(name, into, &mut len, std::ptr::null_mut(), 0) } {
        0 => most as u64,
        _ => u64::MAX,
    }
}

#[cfg(all(unix, not(target_vendor = "apple")))]
fn kernel_open_files() -> u64 {
    u64::MAX
}
