use std::env;
use std::path::PathBuf;

#[cfg(windows)]
mod windows;

#[cfg(unix)]
pub use std::os::unix::net::{UnixListener as Listener, UnixStream as Local};
#[cfg(windows)]
pub use windows::{pipe_name, Listener, Pipe as Local};

pub fn user_home() -> PathBuf {
    PathBuf::from(
        env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).unwrap_or_default(),
    )
}

#[cfg(unix)]
pub fn installed_root() -> PathBuf {
    user_home().join(".deepbuild")
}

#[cfg(windows)]
pub fn installed_root() -> PathBuf {
    env::var_os("LOCALAPPDATA")
        .map_or_else(|| user_home().join("AppData").join("Local"), PathBuf::from)
        .join("DeepBuild")
}
