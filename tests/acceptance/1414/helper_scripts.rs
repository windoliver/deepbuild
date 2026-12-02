use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::Duration;

pub struct Folder(pub PathBuf);

impl Folder {
    pub fn new(name: &str) -> Folder {
        let dir = std::env::temp_dir().join(format!("deep-1414-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("the test's folder");
        Folder(dir)
    }

    pub fn helper(&self, name: &str, body: &str) -> PathBuf {
        planted_helper(&self.0, name, body)
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn planted_helper(dir: &Path, name: &str, body: &str) -> PathBuf {
    let path = dir.join(name);
    std::fs::write(&path, format!("#!/bin/sh\n{body}\n")).expect("the planted helper is written");
    let mut mode = std::fs::metadata(&path).expect("the planted helper").permissions();
    mode.set_mode(0o755);
    std::fs::set_permissions(&path, mode).expect("the planted helper runs");
    path
}

pub fn returned_within<T: Send + 'static>(
    id: &str,
    within: Duration,
    what: &str,
    f: impl FnOnce() -> T + Send + 'static,
) -> T {
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let _ = tx.send(f());
    });
    match rx.recv_timeout(within) {
        Ok(v) => v,
        Err(mpsc::RecvTimeoutError::Timeout) => {
            panic!("{id}: {what} has not returned within {within:?}: it still waits")
        }
        Err(mpsc::RecvTimeoutError::Disconnected) => {
            panic!("{id}: {what} panicked instead of returning")
        }
    }
}
