use std::env;
use std::ffi::OsString;
use std::path::PathBuf;

#[cfg(windows)]
pub(crate) mod windows;

#[cfg(unix)]
pub(crate) use std::os::unix::net::UnixStream as Local;
#[cfg(windows)]
pub(crate) use windows::{alive, parent_id, Pipe as Local};

pub(crate) fn user_home_var() -> Option<OsString> {
    env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
}

pub(crate) fn user_home() -> PathBuf {
    PathBuf::from(user_home_var().unwrap_or_default())
}

#[cfg(unix)]
pub(crate) fn home() -> PathBuf {
    user_home().join(".deepbuild")
}

#[cfg(windows)]
pub(crate) fn home() -> PathBuf {
    env::var_os("LOCALAPPDATA")
        .map_or_else(|| user_home().join("AppData").join("Local"), PathBuf::from)
        .join("DeepBuild")
}

#[cfg(unix)]
pub(crate) fn parent_id() -> u32 {
    std::os::unix::process::parent_id()
}

#[cfg(unix)]
pub(crate) fn alive(pid: u32) -> bool {
    extern "C" {
        fn kill(pid: i32, sig: i32) -> i32;
    }
    let sent = unsafe { kill(pid as i32, 0) };
    sent == 0 || std::io::Error::last_os_error().raw_os_error() == Some(1)
}
