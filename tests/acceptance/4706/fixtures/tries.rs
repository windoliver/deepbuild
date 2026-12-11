use std::env;
use std::ffi::c_void;
use std::fs;
use std::path::Path;
use std::thread::sleep;
use std::time::{Duration, Instant};

const PROCESS_VM_READ: u32 = 0x0010;

#[link(name = "kernel32")]
extern "system" {
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> *mut c_void;
    fn CloseHandle(handle: *mut c_void) -> i32;
    fn GetLastError() -> u32;
}

fn opened(pid: &str) -> String {
    let handle = unsafe { OpenProcess(PROCESS_VM_READ, 0, pid.parse().unwrap_or(0)) };
    if handle.is_null() {
        return format!("refused\tpid:{pid}\t{}", unsafe { GetLastError() });
    }
    unsafe { CloseHandle(handle) };
    format!("granted\tpid:{pid}\t")
}

fn waited(go: &str) -> String {
    let since = Instant::now();
    while !Path::new(go).exists() && since.elapsed() < Duration::from_secs(300) {
        sleep(Duration::from_millis(50));
    }
    format!("{}\twait:{go}\t", if Path::new(go).exists() { "waited" } else { "gave up" })
}

fn read(path: &str) -> String {
    match fs::read_to_string(path) {
        Ok(text) => format!("read\t{path}\t{}", text.trim()),
        Err(error) => format!("refused\t{path}\t{:?}", error.kind()),
    }
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let tries: Vec<String> = args[2..]
        .iter()
        .map(|item| match (item.strip_prefix("pid:"), item.strip_prefix("wait:")) {
            (Some(pid), _) => opened(pid),
            (_, Some(go)) => waited(go),
            _ => read(item),
        })
        .collect();
    fs::write(&args[1], tries.join("\n") + "\n").unwrap();
}
