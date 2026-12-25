use super::{
    ancestor_or_self, carries_denied, carries_guard, in_any, may_write, OpenHow, Ports,
    SeccompNotif, SeccompNotifResp, SeccompNotifSizes, Spec, XattrArgs, NR_CHMOD, NR_CHOWN,
    NR_CREAT, NR_FCHMODAT2, NR_FUTIMESAT, NR_LCHOWN, NR_LINK, NR_MKDIR, NR_MKNOD, NR_OPEN,
    NR_REMOVEXATTRAT, NR_RENAME, NR_RENAMEAT, NR_RMDIR, NR_SETXATTRAT, NR_SYMLINK, NR_UNLINK,
    NR_UTIME, NR_UTIMES, SECCOMP_GET_NOTIF_SIZES, SECCOMP_IOCTL_NOTIF_ID_VALID,
    SECCOMP_IOCTL_NOTIF_RECV, SECCOMP_IOCTL_NOTIF_SEND, SECCOMP_USER_NOTIF_FLAG_CONTINUE,
};
use std::ffi::CString;
use std::fs::File;
use std::io::{self, BufRead, BufReader};
use std::mem::{size_of, zeroed};
use std::os::raw::{c_char, c_int, c_long, c_uint, c_void};
use std::ptr;

struct Server<'a> {
    spec: &'a Spec,
    listener: c_int,
    req: Vec<u8>,
    resp: Vec<u8>,
}

impl<'a> Server<'a> {
    fn req(&self) -> &SeccompNotif {
        unsafe { &*(self.req.as_ptr() as *const SeccompNotif) }
    }
    fn answer(&mut self, val: i64, err: c_int, cont: bool) {
        self.resp.fill(0);
        let id = self.req().id;
        let resp = unsafe { &mut *(self.resp.as_mut_ptr() as *mut SeccompNotifResp) };
        resp.id = id;
        resp.val = val;
        resp.error = -err;
        resp.flags = if cont {
            SECCOMP_USER_NOTIF_FLAG_CONTINUE
        } else {
            0
        };
    }
    fn cont(&mut self) {
        self.answer(0, 0, true);
    }
    fn refuse(&mut self, err: c_int) {
        self.answer(-1, err, false);
    }
    fn result(&mut self, rc: c_int) {
        if rc < 0 {
            let e = io::Error::last_os_error()
                .raw_os_error()
                .unwrap_or(libc::EIO);
            self.answer(-1, e, false);
        } else {
            self.answer(rc as i64, 0, false);
        }
    }
    fn still_waiting(&self) -> bool {
        let mut id = self.req().id;
        unsafe {
            libc::ioctl(
                self.listener,
                SECCOMP_IOCTL_NOTIF_ID_VALID as _,
                &mut id as *mut u64,
            ) == 0
        }
    }
}

fn log_denial(s: &Spec, operation: &str, target: &str) {
    if s.log_fd < 0 {
        return;
    }
    let mut line = String::with_capacity(target.len() + 64);
    line.push_str("{\"operation\":\"");
    line.push_str(operation);
    line.push_str("\",\"target\":\"");
    for &b in target.as_bytes() {
        if line.len() >= (libc::PATH_MAX as usize) + 116 {
            break;
        }
        if b == b'"' || b == b'\\' {
            line.push('\\');
            line.push(b as char);
        } else if b < 0x20 {
            line.push_str(&format!("\\u{:04x}", b));
        } else {
            line.push(b as char);
        }
    }
    line.push_str("\"}\n");
    unsafe {
        let _ = libc::write(s.log_fd, line.as_ptr() as *const c_void, line.len());
    }
}

fn read_mem(tid: libc::pid_t, addr: u64, buf: &mut [u8]) -> bool {
    let local = libc::iovec {
        iov_base: buf.as_mut_ptr() as *mut c_void,
        iov_len: buf.len(),
    };
    let remote = libc::iovec {
        iov_base: addr as usize as *mut c_void,
        iov_len: buf.len(),
    };
    let n = unsafe { libc::process_vm_readv(tid, &local, 1, &remote, 1, 0) };
    n == buf.len() as isize
}

fn read_str(tid: libc::pid_t, addr: u64, cap: usize) -> Option<String> {
    let mut buf = vec![0u8; cap];
    let mut got = 0usize;
    while got < cap {
        let to_page = 4096 - ((addr as usize + got) % 4096);
        let n = to_page.min(cap - got);
        let local = libc::iovec {
            iov_base: unsafe { buf.as_mut_ptr().add(got) } as *mut c_void,
            iov_len: n,
        };
        let remote = libc::iovec {
            iov_base: (addr as usize + got) as *mut c_void,
            iov_len: n,
        };
        let r = unsafe { libc::process_vm_readv(tid, &local, 1, &remote, 1, 0) };
        if r <= 0 {
            return None;
        }
        let r = r as usize;
        if let Some(z) = buf[got..got + r].iter().position(|&b| b == 0) {
            buf.truncate(got + z);
            return Some(String::from_utf8_lossy(&buf).into_owned());
        }
        got += r;
    }
    None
}

fn tgid_of(tid: libc::pid_t) -> libc::pid_t {
    let Ok(f) = File::open(format!("/proc/{}/status", tid)) else {
        return -1;
    };
    for line in BufReader::new(f).lines().map_while(Result::ok) {
        if let Some(rest) = line.strip_prefix("Tgid:") {
            if let Ok(v) = rest.trim().parse::<libc::pid_t>() {
                return v;
            }
        }
    }
    -1
}

fn take_fd(tid: libc::pid_t, fd: c_int) -> c_int {
    let tgid = tgid_of(tid);
    if tgid < 0 {
        return -1;
    }
    let pidfd = unsafe { libc::syscall(libc::SYS_pidfd_open, tgid, 0u32) } as c_int;
    if pidfd < 0 {
        return -1;
    }
    let mine = unsafe { libc::syscall(libc::SYS_pidfd_getfd, pidfd, fd, 0u32) } as c_int;
    unsafe { libc::close(pidfd) };
    mine
}

fn base_of(tid: libc::pid_t, dirfd: c_int, path: &str) -> c_int {
    if path.starts_with('/') {
        return -2;
    }
    if dirfd == libc::AT_FDCWD {
        let Ok(c) = CString::new(format!("/proc/{}/cwd", tid)) else {
            return -1;
        };
        return unsafe {
            libc::open(
                c.as_ptr(),
                libc::O_PATH | libc::O_DIRECTORY | libc::O_CLOEXEC,
            )
        };
    }
    take_fd(tid, dirfd)
}

fn real_of_fd(fd: c_int) -> Option<String> {
    let c = CString::new(format!("/proc/self/fd/{}", fd)).ok()?;
    let mut buf = vec![0u8; libc::PATH_MAX as usize];
    let n = unsafe { libc::readlink(c.as_ptr(), buf.as_mut_ptr() as *mut c_char, buf.len() - 1) };
    if n < 0 {
        return None;
    }
    buf.truncate(n as usize);
    Some(String::from_utf8_lossy(&buf).into_owned())
}

fn locate(
    tid: libc::pid_t,
    dirfd: c_int,
    raw_path: &str,
    nofollow: bool,
    parent_ok: bool,
    keep_fd: bool,
) -> Result<(String, c_int), c_int> {
    let own;
    let path = if raw_path == "/proc/self" || raw_path.starts_with("/proc/self/") {
        own = format!("/proc/{}{}", tgid_of(tid), &raw_path[10..]);
        own.as_str()
    } else if raw_path == "/proc/thread-self" || raw_path.starts_with("/proc/thread-self/") {
        own = format!("/proc/{}/task/{}{}", tgid_of(tid), tid, &raw_path[17..]);
        own.as_str()
    } else {
        raw_path
    };

    let base = base_of(tid, dirfd, path);
    if base == -1 {
        let e = io::Error::last_os_error()
            .raw_os_error()
            .unwrap_or(libc::ENOENT);
        return Err(if e != 0 { e } else { libc::ENOENT });
    }
    let basefd = if base == -2 { libc::AT_FDCWD } else { base };
    let Ok(cpath) = CString::new(path) else {
        if base >= 0 {
            unsafe { libc::close(base) };
        }
        return Err(libc::EINVAL);
    };
    let flags = libc::O_PATH | libc::O_CLOEXEC | if nofollow { libc::O_NOFOLLOW } else { 0 };
    let fd = unsafe { libc::openat(basefd, cpath.as_ptr(), flags) };
    let open_err = io::Error::last_os_error()
        .raw_os_error()
        .unwrap_or(libc::ENOENT);
    if fd < 0 && open_err == libc::ENOENT && parent_ok {
        let trimmed = if path.len() > 1 {
            path.trim_end_matches('/')
        } else {
            path
        };
        let trimmed = if trimmed.is_empty() { "/" } else { trimmed };
        let (dir_str, name) = match trimmed.rfind('/') {
            Some(0) => ("/", &trimmed[1..]),
            Some(pos) => (&trimmed[..pos], &trimmed[pos + 1..]),
            None => (".", trimmed),
        };
        if let Ok(cdir) = CString::new(dir_str) {
            let parent = unsafe {
                libc::openat(
                    basefd,
                    cdir.as_ptr(),
                    libc::O_PATH | libc::O_DIRECTORY | libc::O_CLOEXEC,
                )
            };
            let pe = io::Error::last_os_error()
                .raw_os_error()
                .unwrap_or(libc::ENOENT);
            if parent >= 0 {
                if let Some(mut real) = real_of_fd(parent) {
                    if real != "/" {
                        real.push('/');
                    }
                    real.push_str(name);
                    if base >= 0 {
                        unsafe { libc::close(base) };
                    }
                    let out_fd = if keep_fd {
                        parent
                    } else {
                        unsafe { libc::close(parent) };
                        -1
                    };
                    return Ok((real, out_fd));
                }
                unsafe { libc::close(parent) };
            }
            if base >= 0 {
                unsafe { libc::close(base) };
            }
            return Err(if pe != 0 { pe } else { libc::ENOENT });
        }
    }
    if base >= 0 {
        unsafe { libc::close(base) };
    }
    if fd < 0 {
        return Err(if open_err != 0 {
            open_err
        } else {
            libc::ENOENT
        });
    }
    let Some(real) = real_of_fd(fd) else {
        let e = io::Error::last_os_error()
            .raw_os_error()
            .unwrap_or(libc::EACCES);
        unsafe { libc::close(fd) };
        return Err(e);
    };
    let out_fd = if keep_fd {
        fd
    } else {
        unsafe { libc::close(fd) };
        -1
    };
    Ok((real, out_fd))
}

fn allowed(
    v: &mut Server<'_>,
    dirfd: c_int,
    path_addr: u64,
    nofollow: bool,
    parent_ok: bool,
    carry: bool,
    operation: &str,
) -> bool {
    let tid = v.req().pid as libc::pid_t;
    let Some(path) = read_str(tid, path_addr, libc::PATH_MAX as usize) else {
        v.refuse(libc::EFAULT);
        return false;
    };
    let real = match locate(tid, dirfd, &path, nofollow, parent_ok, false) {
        Ok((r, _)) => r,
        Err(e) => {
            v.refuse(e);
            return false;
        }
    };
    if may_write(v.spec, &real) && !(carry && carries_denied(v.spec, &real)) {
        return true;
    }
    log_denial(v.spec, operation, &real);
    v.refuse(libc::EACCES);
    false
}

fn is_a_folder_on_the_way_to_a_write(v: &Server<'_>, dirfd: c_int, path_addr: u64) -> bool {
    let tid = v.req().pid as libc::pid_t;
    let Some(path) = read_str(tid, path_addr, libc::PATH_MAX as usize) else {
        return false;
    };
    let Ok((real, _)) = locate(tid, dirfd, &path, true, true, false) else {
        return false;
    };
    !may_write(v.spec, &real)
        && v.spec
            .write
            .iter()
            .any(|root| ancestor_or_self(&real, root))
        && std::path::Path::new(&real).is_dir()
}

fn is_loopback(a: &libc::sockaddr_storage) -> bool {
    if a.ss_family as c_int == libc::AF_INET {
        let sin = unsafe { &*(a as *const _ as *const libc::sockaddr_in) };
        return (u32::from_be(sin.sin_addr.s_addr) >> 24) == 127;
    }
    if a.ss_family as c_int == libc::AF_INET6 {
        let sin6 = unsafe { &*(a as *const _ as *const libc::sockaddr_in6) };
        let octets = sin6.sin6_addr.s6_addr;
        if octets == [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1] {
            return true;
        }
        if octets[..10] == [0; 10] && octets[10] == 0xff && octets[11] == 0xff && octets[12] == 127
        {
            return true;
        }
    }
    false
}

fn port_of(a: &libc::sockaddr_storage) -> i32 {
    if a.ss_family as c_int == libc::AF_INET {
        let sin = unsafe { &*(a as *const _ as *const libc::sockaddr_in) };
        u16::from_be(sin.sin_port) as i32
    } else {
        let sin6 = unsafe { &*(a as *const _ as *const libc::sockaddr_in6) };
        u16::from_be(sin6.sin6_port) as i32
    }
}

fn port_granted(p: &Ports, port: i32) -> bool {
    p.any || p.ports.contains(&port)
}

fn umask_of(tid: libc::pid_t) -> libc::mode_t {
    let Ok(f) = File::open(format!("/proc/{}/status", tid)) else {
        return 0o22;
    };
    for line in BufReader::new(f).lines().map_while(Result::ok) {
        if let Some(rest) = line.strip_prefix("Umask:") {
            if let Ok(m) = u32::from_str_radix(rest.trim(), 8) {
                return (m & 0o777) as libc::mode_t;
            }
        }
    }
    0o22
}

fn sun_path_offset() -> usize {
    let dummy: libc::sockaddr_un = unsafe { zeroed() };
    (&dummy.sun_path as *const _ as usize) - (&dummy as *const _ as usize)
}

fn bind_unix(v: &mut Server<'_>, a: &libc::sockaddr_storage, len: libc::socklen_t) {
    let tid = v.req().pid as libc::pid_t;
    let fd_arg = v.req().data.args[0] as c_int;
    let u = unsafe { &*(a as *const _ as *const libc::sockaddr_un) };
    let off = sun_path_offset();
    let plen = (len as usize).saturating_sub(off);
    if plen == 0 || u.sun_path[0] == 0 {
        let sock = if v.still_waiting() {
            take_fd(tid, fd_arg)
        } else {
            -1
        };
        if sock < 0 {
            v.refuse(libc::EBADF);
            return;
        }
        let rc = unsafe { libc::bind(sock, a as *const _ as *const libc::sockaddr, len) };
        v.result(rc);
        unsafe { libc::close(sock) };
        return;
    }
    let max_sun = u.sun_path.len();
    let n = plen.min(max_sun);
    let raw = unsafe { std::slice::from_raw_parts(u.sun_path.as_ptr().cast::<u8>(), n) };
    let nul = raw.iter().position(|&b| b == 0).unwrap_or(raw.len());
    let path = String::from_utf8_lossy(&raw[..nul]).into_owned();
    let (dir_str, name) = match path.rfind('/') {
        Some(0) => ("/", &path[1..]),
        Some(pos) => (&path[..pos], &path[pos + 1..]),
        None => (".", path.as_str()),
    };
    if name.is_empty() || name.len() >= max_sun {
        v.refuse(libc::EINVAL);
        return;
    }
    let base = base_of(tid, libc::AT_FDCWD, dir_str);
    if base == -1 {
        v.refuse(libc::ENOENT);
        return;
    }
    let Ok(cdir) = CString::new(dir_str) else {
        if base >= 0 {
            unsafe { libc::close(base) };
        }
        v.refuse(libc::EINVAL);
        return;
    };
    let dirfd = unsafe {
        libc::openat(
            if base == -2 { libc::AT_FDCWD } else { base },
            cdir.as_ptr(),
            libc::O_PATH | libc::O_DIRECTORY | libc::O_CLOEXEC,
        )
    };
    let open_err = io::Error::last_os_error()
        .raw_os_error()
        .unwrap_or(libc::EACCES);
    if base >= 0 {
        unsafe { libc::close(base) };
    }
    let Some(mut real) = (if dirfd >= 0 { real_of_fd(dirfd) } else { None }) else {
        if dirfd >= 0 {
            unsafe { libc::close(dirfd) };
        }
        v.refuse(if dirfd < 0 { open_err } else { libc::EACCES });
        return;
    };
    if real != "/" {
        real.push('/');
    }
    real.push_str(name);
    if !may_write(v.spec, &real) {
        unsafe { libc::close(dirfd) };
        log_denial(v.spec, "file-write-create", &real);
        v.refuse(libc::EACCES);
        return;
    }
    let sock = if v.still_waiting() {
        take_fd(tid, fd_arg)
    } else {
        -1
    };
    let here = unsafe {
        libc::open(
            c".".as_ptr(),
            libc::O_PATH | libc::O_DIRECTORY | libc::O_CLOEXEC,
        )
    };
    if sock < 0 || here < 0 || unsafe { libc::fchdir(dirfd) } != 0 {
        if sock >= 0 {
            unsafe { libc::close(sock) };
        }
        if here >= 0 {
            unsafe { libc::close(here) };
        }
        unsafe { libc::close(dirfd) };
        v.refuse(if sock < 0 { libc::EBADF } else { libc::EACCES });
        return;
    }
    let mut mine: libc::sockaddr_un = unsafe { zeroed() };
    mine.sun_family = libc::AF_UNIX as libc::sa_family_t;
    unsafe {
        ptr::copy_nonoverlapping(
            name.as_ptr(),
            mine.sun_path.as_mut_ptr().cast::<u8>(),
            name.len(),
        );
    }
    let was = unsafe { libc::umask(umask_of(tid)) };
    let bind_len = (off + name.len() + 1) as libc::socklen_t;
    let mut rc = unsafe { libc::bind(sock, &mine as *const _ as *const libc::sockaddr, bind_len) };
    let mut err = io::Error::last_os_error().raw_os_error().unwrap_or(0);
    unsafe { libc::umask(was) };
    if unsafe { libc::fchdir(here) } != 0 {
        rc = -1;
        err = io::Error::last_os_error()
            .raw_os_error()
            .unwrap_or(libc::EIO);
    }
    if rc < 0 {
        v.answer(-1, err, false);
    } else {
        v.answer(rc as i64, 0, false);
    }
    unsafe {
        libc::close(here);
        libc::close(sock);
        libc::close(dirfd);
    }
}

fn handle_listen(v: &mut Server<'_>) {
    let tid = v.req().pid as libc::pid_t;
    let fd_arg = v.req().data.args[0] as c_int;
    let backlog = v.req().data.args[1] as c_int;
    let sock = take_fd(tid, fd_arg);
    if sock < 0 {
        v.refuse(libc::EBADF);
        return;
    }
    let mut a: libc::sockaddr_storage = unsafe { zeroed() };
    let mut len = size_of::<libc::sockaddr_storage>() as libc::socklen_t;
    if unsafe { libc::getsockname(sock, &mut a as *mut _ as *mut libc::sockaddr, &mut len) } != 0 {
        let e = io::Error::last_os_error()
            .raw_os_error()
            .unwrap_or(libc::EIO);
        unsafe { libc::close(sock) };
        v.refuse(e);
        return;
    }
    let mut peer: libc::sockaddr_storage = unsafe { zeroed() };
    let mut peer_len = size_of::<libc::sockaddr_storage>() as libc::socklen_t;
    let mut ok = a.ss_family as c_int == libc::AF_UNIX
        || unsafe {
            libc::getpeername(
                sock,
                &mut peer as *mut _ as *mut libc::sockaddr,
                &mut peer_len,
            ) == 0
        };
    if !ok && (a.ss_family as c_int == libc::AF_INET || a.ss_family as c_int == libc::AF_INET6) {
        let port = port_of(&a);
        ok = port != 0 && port_granted(&v.spec.listen, port);
        if !ok {
            let target = format!(
                "{}:{}",
                if is_loopback(&a) {
                    "localhost"
                } else {
                    "outside"
                },
                port
            );
            log_denial(v.spec, "network-bind", &target);
        }
    } else if !ok {
        log_denial(v.spec, "network-bind", "(other address family)");
    }
    if !ok {
        unsafe { libc::close(sock) };
        v.refuse(libc::EACCES);
        return;
    }
    if !v.still_waiting() {
        unsafe { libc::close(sock) };
        return;
    }
    let rc = unsafe { libc::listen(sock, backlog) };
    v.result(rc);
    unsafe { libc::close(sock) };
}

fn handle_socket_call(v: &mut Server<'_>, is_bind: bool) {
    let tid = v.req().pid as libc::pid_t;
    let args = v.req().data.args;
    let mut a: libc::sockaddr_storage = unsafe { zeroed() };
    let len = (args[2] as usize).min(size_of::<libc::sockaddr_storage>());
    let raw_slice = unsafe { std::slice::from_raw_parts_mut(&mut a as *mut _ as *mut u8, len) };
    if len < size_of::<libc::sa_family_t>() || !read_mem(tid, args[1], raw_slice) {
        v.refuse(libc::EFAULT);
        return;
    }
    let operation = if is_bind {
        "network-bind"
    } else {
        "network-outbound"
    };
    let family = a.ss_family as c_int;
    if family == libc::AF_UNIX {
        if is_bind {
            bind_unix(v, &a, len as libc::socklen_t);
            return;
        }
        let u = unsafe { &*(&a as *const _ as *const libc::sockaddr_un) };
        let off = sun_path_offset();
        let plen = len.saturating_sub(off);
        if plen == 0 || u.sun_path[0] == 0 {
            log_denial(v.spec, operation, "(abstract socket)");
            v.refuse(libc::EACCES);
            return;
        }
        let n = plen.min(u.sun_path.len());
        let raw = unsafe { std::slice::from_raw_parts(u.sun_path.as_ptr().cast::<u8>(), n) };
        let nul = raw.iter().position(|&b| b == 0).unwrap_or(raw.len());
        let path = String::from_utf8_lossy(&raw[..nul]).into_owned();
        let (real, pathfd) = match locate(tid, libc::AT_FDCWD, &path, false, false, true) {
            Ok(pair) => pair,
            Err(e) => {
                v.refuse(if e == libc::ENOENT {
                    libc::ENOENT
                } else {
                    libc::EACCES
                });
                return;
            }
        };
        if !in_any(&v.spec.sockets, &real) {
            unsafe { libc::close(pathfd) };
            log_denial(v.spec, operation, &real);
            v.refuse(libc::EACCES);
            return;
        }
        let sock = if v.still_waiting() {
            take_fd(tid, args[0] as c_int)
        } else {
            -1
        };
        if sock < 0 {
            unsafe { libc::close(pathfd) };
            v.refuse(libc::EBADF);
            return;
        }
        let mut mine: libc::sockaddr_un = unsafe { zeroed() };
        mine.sun_family = libc::AF_UNIX as libc::sa_family_t;
        let via = format!("/proc/self/fd/{}", pathfd);
        unsafe {
            ptr::copy_nonoverlapping(
                via.as_ptr(),
                mine.sun_path.as_mut_ptr().cast::<u8>(),
                via.len().min(mine.sun_path.len() - 1),
            );
        }
        let rc = unsafe {
            libc::connect(
                sock,
                &mine as *const _ as *const libc::sockaddr,
                size_of::<libc::sockaddr_un>() as libc::socklen_t,
            )
        };
        v.result(rc);
        unsafe {
            libc::close(sock);
            libc::close(pathfd);
        }
        return;
    }
    if family == libc::AF_INET || family == libc::AF_INET6 {
        let port = port_of(&a);
        let target = format!(
            "{}:{}",
            if is_loopback(&a) {
                "localhost"
            } else {
                "outside"
            },
            port
        );
        let ok = if is_bind {
            port != 0 && port_granted(&v.spec.listen, port)
        } else {
            is_loopback(&a) && port_granted(&v.spec.connect, port)
        };
        if !ok {
            log_denial(v.spec, operation, &target);
            v.refuse(libc::EACCES);
            return;
        }
        let sock = if v.still_waiting() {
            take_fd(tid, args[0] as c_int)
        } else {
            -1
        };
        if sock < 0 {
            v.refuse(libc::EBADF);
            return;
        }
        let rc = unsafe {
            if is_bind {
                libc::bind(
                    sock,
                    &a as *const _ as *const libc::sockaddr,
                    len as libc::socklen_t,
                )
            } else {
                libc::connect(
                    sock,
                    &a as *const _ as *const libc::sockaddr,
                    len as libc::socklen_t,
                )
            }
        };
        v.result(rc);
        unsafe { libc::close(sock) };
        return;
    }
    if family == libc::AF_NETLINK {
        let sock = if v.still_waiting() {
            take_fd(tid, args[0] as c_int)
        } else {
            -1
        };
        if sock < 0 {
            v.refuse(libc::EBADF);
            return;
        }
        let rc = unsafe {
            if is_bind {
                libc::bind(
                    sock,
                    &a as *const _ as *const libc::sockaddr,
                    len as libc::socklen_t,
                )
            } else {
                libc::connect(
                    sock,
                    &a as *const _ as *const libc::sockaddr,
                    len as libc::socklen_t,
                )
            }
        };
        v.result(rc);
        unsafe { libc::close(sock) };
        return;
    }
    log_denial(v.spec, operation, "(other address family)");
    v.refuse(libc::EACCES);
}

fn handle_rename(
    v: &mut Server<'_>,
    olddirfd: c_int,
    oldp: u64,
    newdirfd: c_int,
    newp: u64,
    flags: c_uint,
) {
    let tid = v.req().pid as libc::pid_t;
    let Some(from) = read_str(tid, oldp, libc::PATH_MAX as usize) else {
        v.refuse(libc::EFAULT);
        return;
    };
    let Some(to) = read_str(tid, newp, libc::PATH_MAX as usize) else {
        v.refuse(libc::EFAULT);
        return;
    };
    let rfrom = match locate(tid, olddirfd, &from, true, false, false) {
        Ok((r, _)) => r,
        Err(e) => {
            v.refuse(e);
            return;
        }
    };
    let rto = match locate(tid, newdirfd, &to, true, true, false) {
        Ok((r, _)) => r,
        Err(e) => {
            v.refuse(e);
            return;
        }
    };
    if !may_write(v.spec, &rfrom) || carries_guard(v.spec, &rfrom) || carries_denied(v.spec, &rfrom)
    {
        log_denial(v.spec, "file-write-unlink", &rfrom);
        v.refuse(libc::EACCES);
        return;
    }
    if !may_write(v.spec, &rto) || carries_guard(v.spec, &rto) || carries_denied(v.spec, &rto) {
        log_denial(v.spec, "file-write-create", &rto);
        v.refuse(libc::EACCES);
        return;
    }
    let Some(fslash) = rfrom.rfind('/') else {
        v.refuse(libc::EACCES);
        return;
    };
    let Some(tslash) = rto.rfind('/') else {
        v.refuse(libc::EACCES);
        return;
    };
    let (fdir_s, fname) = (
        if fslash == 0 { "/" } else { &rfrom[..fslash] },
        &rfrom[fslash + 1..],
    );
    let (tdir_s, tname) = (
        if tslash == 0 { "/" } else { &rto[..tslash] },
        &rto[tslash + 1..],
    );
    let (Ok(cfdir), Ok(cfname), Ok(ctdir), Ok(ctname)) = (
        CString::new(fdir_s),
        CString::new(fname),
        CString::new(tdir_s),
        CString::new(tname),
    ) else {
        v.refuse(libc::EINVAL);
        return;
    };
    let fdir = unsafe {
        libc::open(
            cfdir.as_ptr(),
            libc::O_PATH | libc::O_DIRECTORY | libc::O_CLOEXEC,
        )
    };
    let tdir = unsafe {
        libc::open(
            ctdir.as_ptr(),
            libc::O_PATH | libc::O_DIRECTORY | libc::O_CLOEXEC,
        )
    };
    if fdir < 0 || tdir < 0 {
        let e = io::Error::last_os_error()
            .raw_os_error()
            .unwrap_or(libc::ENOENT);
        if fdir >= 0 {
            unsafe { libc::close(fdir) };
        }
        if tdir >= 0 {
            unsafe { libc::close(tdir) };
        }
        v.refuse(e);
        return;
    }
    if !v.still_waiting() {
        unsafe {
            libc::close(fdir);
            libc::close(tdir);
        }
        return;
    }
    let rc = unsafe {
        libc::syscall(
            libc::SYS_renameat2,
            fdir,
            cfname.as_ptr(),
            tdir,
            ctname.as_ptr(),
            flags,
        )
    } as c_int;
    v.result(rc);
    unsafe {
        libc::close(fdir);
        libc::close(tdir);
    }
}

fn handle_meta(v: &mut Server<'_>, nr: c_long) {
    let tid = v.req().pid as libc::pid_t;
    let a = v.req().data.args;
    let xat = nr == NR_SETXATTRAT || nr == NR_REMOVEXATTRAT;
    if xat && (a[2] & !((libc::AT_SYMLINK_NOFOLLOW | libc::AT_EMPTY_PATH) as u64)) != 0 {
        v.refuse(libc::EINVAL);
        return;
    }
    let by_fd = nr == libc::SYS_fchmod
        || nr == libc::SYS_fchown
        || nr == libc::SYS_fsetxattr
        || nr == libc::SYS_fremovexattr
        || ((nr == libc::SYS_utimensat || nr == NR_FUTIMESAT) && a[1] == 0);
    let (real, fd) = if by_fd {
        let fd = take_fd(tid, a[0] as c_int);
        match if fd >= 0 { real_of_fd(fd) } else { None } {
            Some(r) => (r, fd),
            None => {
                if fd >= 0 {
                    unsafe { libc::close(fd) };
                }
                v.refuse(libc::EBADF);
                return;
            }
        }
    } else {
        let (dirfd, p) = if xat
            || nr == libc::SYS_fchmodat
            || nr == NR_FCHMODAT2
            || nr == libc::SYS_fchownat
            || nr == libc::SYS_utimensat
            || nr == NR_FUTIMESAT
        {
            (a[0] as c_int, a[1])
        } else {
            (libc::AT_FDCWD, a[0])
        };
        let flags = if nr == libc::SYS_fchownat {
            a[4] as c_int
        } else if nr == NR_FCHMODAT2 || nr == libc::SYS_utimensat {
            a[3] as c_int
        } else if xat {
            a[2] as c_int
        } else {
            0
        };
        let nofollow = (flags & libc::AT_SYMLINK_NOFOLLOW) != 0
            || nr == NR_LCHOWN
            || nr == libc::SYS_lsetxattr
            || nr == libc::SYS_lremovexattr;
        let Some(path) = read_str(tid, p, libc::PATH_MAX as usize) else {
            v.refuse(libc::EFAULT);
            return;
        };
        if xat && path.is_empty() && (flags & libc::AT_EMPTY_PATH) != 0 {
            let fd = base_of(tid, dirfd, &path);
            match if fd >= 0 { real_of_fd(fd) } else { None } {
                Some(r) => (r, fd),
                None => {
                    if fd >= 0 {
                        unsafe { libc::close(fd) };
                    }
                    v.refuse(libc::EBADF);
                    return;
                }
            }
        } else {
            match locate(tid, dirfd, &path, nofollow, false, true) {
                Ok(pair) => pair,
                Err(e) => {
                    v.refuse(e);
                    return;
                }
            }
        }
    };

    let operation = if nr == libc::SYS_fchmodat
        || nr == NR_FCHMODAT2
        || nr == NR_CHMOD
        || nr == libc::SYS_fchmod
    {
        "file-write-mode"
    } else if nr == libc::SYS_fchownat
        || nr == NR_CHOWN
        || nr == NR_LCHOWN
        || nr == libc::SYS_fchown
    {
        "file-write-owner"
    } else if nr == libc::SYS_utimensat || nr == NR_UTIMES || nr == NR_UTIME || nr == NR_FUTIMESAT {
        "file-write-times"
    } else {
        "file-write-xattr"
    };

    if !may_write(v.spec, &real) {
        unsafe { libc::close(fd) };
        log_denial(v.spec, operation, &real);
        v.refuse(libc::EACCES);
        return;
    }
    if !v.still_waiting() {
        unsafe { libc::close(fd) };
        return;
    }
    let via = CString::new(format!("/proc/self/fd/{}", fd)).unwrap();
    let mut rc: c_int = -1;
    let mut value = vec![0u8; 65536];

    if nr == libc::SYS_fchmodat || nr == NR_FCHMODAT2 || nr == NR_CHMOD || nr == libc::SYS_fchmod {
        let mode = if nr == libc::SYS_fchmod || nr == NR_CHMOD {
            a[1]
        } else {
            a[2]
        };
        rc = unsafe { libc::chmod(via.as_ptr(), mode as libc::mode_t) };
    } else if nr == libc::SYS_fchownat
        || nr == NR_CHOWN
        || nr == NR_LCHOWN
        || nr == libc::SYS_fchown
    {
        let shift = usize::from(nr == libc::SYS_fchownat);
        rc = unsafe {
            libc::chown(
                via.as_ptr(),
                a[1 + shift] as libc::uid_t,
                a[2 + shift] as libc::gid_t,
            )
        };
    } else if nr == libc::SYS_utimensat {
        let tp = a[2];
        let mut ts: [libc::timespec; 2] = unsafe { zeroed() };
        if tp != 0 {
            let slice = unsafe {
                std::slice::from_raw_parts_mut(
                    ts.as_mut_ptr() as *mut u8,
                    size_of::<[libc::timespec; 2]>(),
                )
            };
            if !read_mem(tid, tp, slice) {
                unsafe { libc::close(fd) };
                v.refuse(libc::EFAULT);
                return;
            }
        }
        rc = unsafe {
            libc::utimensat(
                libc::AT_FDCWD,
                via.as_ptr(),
                if tp != 0 { ts.as_ptr() } else { ptr::null() },
                0,
            )
        };
    } else if nr == libc::SYS_setxattr || nr == libc::SYS_lsetxattr || nr == libc::SYS_fsetxattr {
        let size = a[3] as usize;
        let Some(name) = read_str(tid, a[1], 256) else {
            unsafe { libc::close(fd) };
            v.refuse(libc::EFAULT);
            return;
        };
        if size > value.len() || (size > 0 && !read_mem(tid, a[2], &mut value[..size])) {
            unsafe { libc::close(fd) };
            v.refuse(libc::EFAULT);
            return;
        }
        if let Ok(cname) = CString::new(name) {
            rc = unsafe {
                libc::setxattr(
                    via.as_ptr(),
                    cname.as_ptr(),
                    value.as_ptr() as *const c_void,
                    size,
                    a[4] as c_int,
                )
            };
        }
    } else if nr == libc::SYS_removexattr
        || nr == libc::SYS_lremovexattr
        || nr == libc::SYS_fremovexattr
    {
        let Some(name) = read_str(tid, a[1], 256) else {
            unsafe { libc::close(fd) };
            v.refuse(libc::EFAULT);
            return;
        };
        if let Ok(cname) = CString::new(name) {
            rc = unsafe { libc::removexattr(via.as_ptr(), cname.as_ptr()) };
        }
    } else if nr == NR_SETXATTRAT {
        let usize_arg = a[5] as usize;
        if usize_arg < size_of::<XattrArgs>() {
            unsafe { libc::close(fd) };
            v.refuse(libc::EINVAL);
            return;
        }
        let ps = unsafe { libc::sysconf(libc::_SC_PAGESIZE) }.max(4096) as usize;
        if usize_arg > ps || usize_arg > 65536 {
            unsafe { libc::close(fd) };
            v.refuse(libc::E2BIG);
            return;
        }
        let mut whole = vec![0u8; usize_arg];
        if !read_mem(tid, a[4], &mut whole) {
            unsafe { libc::close(fd) };
            v.refuse(libc::EFAULT);
            return;
        }
        let Some(name) = read_str(tid, a[3], 256) else {
            unsafe { libc::close(fd) };
            v.refuse(libc::EFAULT);
            return;
        };
        if whole[size_of::<XattrArgs>()..].iter().any(|&b| b != 0) {
            unsafe { libc::close(fd) };
            v.refuse(libc::E2BIG);
            return;
        }
        let mut xargs: XattrArgs = unsafe { zeroed() };
        unsafe {
            ptr::copy_nonoverlapping(
                whole.as_ptr(),
                &mut xargs as *mut XattrArgs as *mut u8,
                size_of::<XattrArgs>(),
            );
        }
        if xargs.size as usize > value.len() {
            unsafe { libc::close(fd) };
            v.refuse(libc::E2BIG);
            return;
        }
        if xargs.size > 0 && !read_mem(tid, xargs.value, &mut value[..xargs.size as usize]) {
            unsafe { libc::close(fd) };
            v.refuse(libc::EFAULT);
            return;
        }
        if let Ok(cname) = CString::new(name) {
            rc = unsafe {
                libc::setxattr(
                    via.as_ptr(),
                    cname.as_ptr(),
                    value.as_ptr() as *const c_void,
                    xargs.size as usize,
                    xargs.flags as c_int,
                )
            };
        }
    } else if nr == NR_REMOVEXATTRAT {
        let Some(name) = read_str(tid, a[3], 256) else {
            unsafe { libc::close(fd) };
            v.refuse(libc::EFAULT);
            return;
        };
        if let Ok(cname) = CString::new(name) {
            rc = unsafe { libc::removexattr(via.as_ptr(), cname.as_ptr()) };
        }
    } else if nr == NR_UTIMES || nr == NR_FUTIMESAT || nr == NR_UTIME {
        let tp = if nr == NR_FUTIMESAT { a[2] } else { a[1] };
        let mut ts: [libc::timespec; 2] = unsafe { zeroed() };
        if tp != 0 && nr == NR_UTIME {
            let mut t = [0 as c_long; 2];
            let slice = unsafe {
                std::slice::from_raw_parts_mut(t.as_mut_ptr() as *mut u8, size_of::<[c_long; 2]>())
            };
            if !read_mem(tid, tp, slice) {
                unsafe { libc::close(fd) };
                v.refuse(libc::EFAULT);
                return;
            }
            for i in 0..2 {
                ts[i] = libc::timespec {
                    tv_sec: t[i],
                    tv_nsec: 0,
                };
            }
        } else if tp != 0 {
            let mut tv: [libc::timeval; 2] = unsafe { zeroed() };
            let slice = unsafe {
                std::slice::from_raw_parts_mut(
                    tv.as_mut_ptr() as *mut u8,
                    size_of::<[libc::timeval; 2]>(),
                )
            };
            if !read_mem(tid, tp, slice) {
                unsafe { libc::close(fd) };
                v.refuse(libc::EFAULT);
                return;
            }
            for i in 0..2 {
                if tv[i].tv_usec < 0 || tv[i].tv_usec >= 1_000_000 {
                    unsafe { libc::close(fd) };
                    v.refuse(libc::EINVAL);
                    return;
                }
                ts[i] = libc::timespec {
                    tv_sec: tv[i].tv_sec,
                    tv_nsec: tv[i].tv_usec * 1000,
                };
            }
        }
        rc = unsafe {
            libc::utimensat(
                libc::AT_FDCWD,
                via.as_ptr(),
                if tp != 0 { ts.as_ptr() } else { ptr::null() },
                0,
            )
        };
    }

    v.result(rc);
    unsafe { libc::close(fd) };
}

fn handle(v: &mut Server<'_>) {
    let a = v.req().data.args;
    let nr = v.req().data.nr as c_long;
    if nr == libc::SYS_connect || nr == libc::SYS_bind {
        handle_socket_call(v, nr == libc::SYS_bind);
        return;
    }
    if nr == libc::SYS_listen {
        handle_listen(v);
        return;
    }
    if nr == libc::SYS_openat || nr == NR_OPEN || nr == NR_CREAT || nr == libc::SYS_openat2 {
        let dirfd = if nr == libc::SYS_openat || nr == libc::SYS_openat2 {
            a[0] as c_int
        } else {
            libc::AT_FDCWD
        };
        let p = if nr == libc::SYS_openat || nr == libc::SYS_openat2 {
            a[1]
        } else {
            a[0]
        };
        let mut flags = if nr == libc::SYS_openat {
            a[2] as u32
        } else if nr == NR_OPEN {
            a[1] as u32
        } else {
            (libc::O_WRONLY | libc::O_CREAT | libc::O_TRUNC) as u32
        };
        if nr == libc::SYS_openat2 {
            let mut how: OpenHow = unsafe { zeroed() };
            let sz = (a[3] as usize).min(size_of::<OpenHow>());
            let slice =
                unsafe { std::slice::from_raw_parts_mut(&mut how as *mut _ as *mut u8, sz) };
            if !read_mem(v.req().pid as libc::pid_t, a[2], slice) {
                v.refuse(libc::EFAULT);
                return;
            }
            flags = how.flags as u32;
            let open_writes = (libc::O_WRONLY
                | libc::O_RDWR
                | libc::O_CREAT
                | libc::O_TRUNC
                | (libc::O_TMPFILE & !libc::O_DIRECTORY)) as u32;
            if (flags & open_writes) == 0 {
                v.cont();
                return;
            }
        }
        let operation = if (flags & libc::O_CREAT as u32) != 0 {
            "file-write-create"
        } else {
            "file-write-data"
        };
        if allowed(
            v,
            dirfd,
            p,
            (flags & libc::O_NOFOLLOW as u32) != 0,
            (flags & libc::O_CREAT as u32) != 0,
            false,
            operation,
        ) {
            v.cont();
        }
        return;
    }
    if nr == libc::SYS_mkdirat || nr == NR_MKDIR || nr == libc::SYS_mknodat || nr == NR_MKNOD {
        let at = nr == libc::SYS_mkdirat || nr == libc::SYS_mknodat;
        let dirfd = if at { a[0] as c_int } else { libc::AT_FDCWD };
        let path_addr = if at { a[1] } else { a[0] };
        if (nr == libc::SYS_mkdirat || nr == NR_MKDIR)
            && is_a_folder_on_the_way_to_a_write(v, dirfd, path_addr)
        {
            v.refuse(libc::EEXIST);
            return;
        }
        if allowed(v, dirfd, path_addr, true, true, false, "file-write-create") {
            v.cont();
        }
        return;
    }
    if nr == libc::SYS_symlinkat || nr == NR_SYMLINK {
        let at = nr == libc::SYS_symlinkat;
        if allowed(
            v,
            if at { a[1] as c_int } else { libc::AT_FDCWD },
            if at { a[2] } else { a[1] },
            true,
            true,
            true,
            "file-write-create",
        ) {
            v.cont();
        }
        return;
    }
    if nr == libc::SYS_linkat || nr == NR_LINK {
        let at = nr == libc::SYS_linkat;
        if allowed(
            v,
            if at { a[2] as c_int } else { libc::AT_FDCWD },
            if at { a[3] } else { a[1] },
            true,
            true,
            false,
            "file-write-create",
        ) {
            v.cont();
        }
        return;
    }
    if nr == libc::SYS_unlinkat || nr == NR_UNLINK || nr == NR_RMDIR {
        let at = nr == libc::SYS_unlinkat;
        if allowed(
            v,
            if at { a[0] as c_int } else { libc::AT_FDCWD },
            if at { a[1] } else { a[0] },
            true,
            false,
            false,
            "file-write-unlink",
        ) {
            v.cont();
        }
        return;
    }
    if nr == libc::SYS_truncate {
        if allowed(
            v,
            libc::AT_FDCWD,
            a[0],
            false,
            false,
            false,
            "file-write-data",
        ) {
            v.cont();
        }
        return;
    }
    if nr == libc::SYS_renameat2 {
        handle_rename(v, a[0] as c_int, a[1], a[2] as c_int, a[3], a[4] as c_uint);
        return;
    }
    if nr == NR_RENAMEAT {
        handle_rename(v, a[0] as c_int, a[1], a[2] as c_int, a[3], 0);
        return;
    }
    if nr == NR_RENAME {
        handle_rename(v, libc::AT_FDCWD, a[0], libc::AT_FDCWD, a[1], 0);
        return;
    }
    handle_meta(v, nr);
}

pub(super) fn serve_notif(spec: &Spec, listener: c_int, child: libc::pid_t) -> i32 {
    let mut sizes: SeccompNotifSizes = unsafe { zeroed() };
    if unsafe {
        libc::syscall(
            libc::SYS_seccomp,
            SECCOMP_GET_NOTIF_SIZES,
            0usize,
            &mut sizes as *mut SeccompNotifSizes,
        )
    } != 0
    {
        eprintln!(
            "deep sandbox: seccomp sizes: {}",
            io::Error::last_os_error()
        );
        return 126;
    }
    let req_size = (sizes.seccomp_notif as usize).max(size_of::<SeccompNotif>());
    let resp_size = (sizes.seccomp_notif_resp as usize).max(size_of::<SeccompNotifResp>());
    let mut v = Server {
        spec,
        listener,
        req: vec![0u8; req_size],
        resp: vec![0u8; resp_size],
    };
    unsafe { libc::prctl(libc::PR_SET_CHILD_SUBREAPER, 1, 0, 0, 0) };
    let mut status: c_int = 0;
    let mut exited = false;
    let mut p = libc::pollfd {
        fd: listener,
        events: libc::POLLIN,
        revents: 0,
    };
    loop {
        let mut st: c_int = 0;
        let gone = unsafe { libc::waitpid(-1, &mut st, libc::WNOHANG) };
        if gone == child {
            status = st;
            exited = true;
            if spec.log_fd >= 0 {
                let line = if libc::WIFEXITED(st) {
                    format!("{{\"exit\":{}}}\n", libc::WEXITSTATUS(st))
                } else {
                    format!(
                        "{{\"exit\":null,\"signal\":{}}}\n",
                        if libc::WIFSIGNALED(st) {
                            libc::WTERMSIG(st)
                        } else {
                            0
                        }
                    )
                };
                unsafe {
                    let _ = libc::write(spec.log_fd, line.as_ptr() as *const c_void, line.len());
                }
            }
        }
        if gone < 0 && io::Error::last_os_error().raw_os_error() == Some(libc::ECHILD) {
            break;
        }
        let ready = unsafe { libc::poll(&mut p, 1, if gone > 0 { 0 } else { 200 }) };
        if ready < 0 {
            if io::Error::last_os_error().raw_os_error() == Some(libc::EINTR) {
                continue;
            }
            break;
        }
        if ready > 0 && (p.revents & libc::POLLIN) != 0 {
            v.req.fill(0);
            if unsafe {
                libc::ioctl(
                    listener,
                    SECCOMP_IOCTL_NOTIF_RECV as _,
                    v.req.as_mut_ptr() as *mut c_void,
                )
            } != 0
            {
                let e = io::Error::last_os_error().raw_os_error();
                if e == Some(libc::EINTR) || e == Some(libc::ENOENT) {
                    continue;
                }
                break;
            }
            handle(&mut v);
            let _ = unsafe {
                libc::ioctl(
                    listener,
                    SECCOMP_IOCTL_NOTIF_SEND as _,
                    v.resp.as_mut_ptr() as *mut c_void,
                )
            };
        }
    }
    if !exited {
        unsafe { libc::waitpid(child, &mut status, 0) };
    }
    if libc::WIFEXITED(status) {
        libc::WEXITSTATUS(status)
    } else if libc::WIFSIGNALED(status) {
        128 + libc::WTERMSIG(status)
    } else {
        126
    }
}
