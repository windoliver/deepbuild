use std::env;
use std::ffi::OsString;

#[cfg(windows)]
pub(crate) mod windows;

pub(crate) use deep_local_socket::{installed_root as home, user_home, Local};
#[cfg(windows)]
pub(crate) use windows::{alive, caller_id, parent_id};

pub(crate) fn user_home_var() -> Option<OsString> {
    env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
}

#[cfg(unix)]
pub(crate) fn parent_id() -> u32 {
    std::os::unix::process::parent_id()
}

#[cfg(unix)]
pub(crate) use parent_id as caller_id;

#[cfg(unix)]
pub(crate) fn alive(pid: u32) -> bool {
    extern "C" {
        fn kill(pid: i32, sig: i32) -> i32;
    }
    let sent = unsafe { kill(pid as i32, 0) };
    sent == 0 || std::io::Error::last_os_error().raw_os_error() == Some(1)
}
