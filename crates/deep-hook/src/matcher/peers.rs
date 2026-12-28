use std::path::Path;

#[cfg(windows)]
pub(super) fn peer_pid(_socket: &Path) -> Option<i64> {
    None
}

#[cfg(windows)]
pub fn peer_of(_fd: i32) -> Option<i64> {
    None
}

#[cfg(windows)]
pub(super) fn pgid(_pid: i64) -> Option<i64> {
    None
}

#[cfg(unix)]
pub(super) fn peer_pid(path: &Path) -> Option<i64> {
    use std::os::fd::AsRawFd;
    let stream = std::os::unix::net::UnixStream::connect(path).ok()?;
    peer_of(stream.as_raw_fd())
}

#[cfg(unix)]
pub fn peer_of(fd: i32) -> Option<i64> {
    extern "C" {
        fn getsockopt(fd: i32, level: i32, name: i32, value: *mut u8, len: *mut u32) -> i32;
    }
    let (level, name) = if cfg!(target_os = "macos") {
        (0, 2)
    } else {
        (1, 17)
    };
    let mut value = [0u8; 12];
    let mut len = value.len() as u32;
    let ok = unsafe { getsockopt(fd, level, name, value.as_mut_ptr(), &mut len) } == 0;
    let pid = i32::from_ne_bytes([value[0], value[1], value[2], value[3]]);
    (ok && pid > 0).then_some(i64::from(pid))
}

#[cfg(unix)]
pub(super) fn pgid(pid: i64) -> Option<i64> {
    extern "C" {
        fn getpgid(pid: i32) -> i32;
    }
    let group = unsafe { getpgid(i32::try_from(pid).ok()?) };
    (group > 0).then_some(i64::from(group))
}
