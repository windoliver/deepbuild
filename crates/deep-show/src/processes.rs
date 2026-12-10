use std::io;
use std::process::{Child, Command};

pub(crate) trait InGroup {
    fn spawn_in_group(&mut self) -> io::Result<Child>;
}

impl InGroup for Command {
    #[cfg(unix)]
    fn spawn_in_group(&mut self) -> io::Result<Child> {
        std::os::unix::process::CommandExt::process_group(self, 0).spawn()
    }

    #[cfg(windows)]
    fn spawn_in_group(&mut self) -> io::Result<Child> {
        self.spawn()
    }
}

#[cfg(unix)]
pub(crate) fn stop(child: &Child) {
    unsafe { libc::kill(-(child.id() as i32), libc::SIGKILL) };
}

#[cfg(windows)]
pub(crate) fn stop(child: &Child) {
    let system = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:/Windows".into());
    let _ = Command::new(
        std::path::Path::new(&system)
            .join("System32")
            .join("taskkill.exe"),
    )
    .args(["/T", "/F", "/PID", &child.id().to_string()])
    .output();
}

#[cfg(unix)]
pub(crate) fn alive(pid: u32) -> bool {
    unsafe { libc::kill(pid as i32, 0) == 0 }
}

#[cfg(windows)]
pub(crate) fn alive(pid: u32) -> bool {
    let process = unsafe { windows::OpenProcess(windows::SYNCHRONIZE, 0, pid) };
    if process.is_null() {
        return unsafe { windows::GetLastError() } == windows::ERROR_ACCESS_DENIED;
    }
    let running = unsafe { windows::WaitForSingleObject(process, 0) } == windows::WAIT_TIMEOUT;
    unsafe { windows::CloseHandle(process) };
    running
}

#[cfg(windows)]
pub(crate) fn started() -> String {
    let mut times = [[0u32; 2]; 4];
    let [created, exited, kernel, user] = &mut times;
    let read = unsafe {
        windows::GetProcessTimes(windows::GetCurrentProcess(), created, exited, kernel, user)
    };
    match read {
        0 => String::new(),
        _ => ((u64::from(times[0][1]) << 32) | u64::from(times[0][0])).to_string(),
    }
}

#[cfg(windows)]
mod windows {
    use std::ffi::c_void;

    pub const SYNCHRONIZE: u32 = 0x0010_0000;
    pub const ERROR_ACCESS_DENIED: u32 = 5;
    pub const WAIT_TIMEOUT: u32 = 0x102;

    #[link(name = "kernel32")]
    extern "system" {
        pub fn OpenProcess(access: u32, inherit: i32, pid: u32) -> *mut c_void;
        pub fn GetLastError() -> u32;
        pub fn WaitForSingleObject(handle: *mut c_void, ms: u32) -> u32;
        pub fn CloseHandle(handle: *mut c_void) -> i32;
        pub fn GetCurrentProcess() -> *mut c_void;
        pub fn GetProcessTimes(
            process: *mut c_void,
            created: *mut [u32; 2],
            exited: *mut [u32; 2],
            kernel: *mut [u32; 2],
            user: *mut [u32; 2],
        ) -> i32;
    }
}
