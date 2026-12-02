use std::env;
use std::fs;
use std::path::Path;
use std::thread;
use std::time::{Duration, Instant};

#[link(name = "kernel32")]
extern "system" {
    fn OpenSemaphoreW(access: u32, inherit: i32, name: *const u16) -> isize;
    fn WaitForSingleObject(handle: isize, ms: u32) -> u32;
    fn ReleaseSemaphore(handle: isize, count: i32, previous: *mut i32) -> i32;
    fn GetLastError() -> u32;
}

const SYNCHRONIZE_AND_MODIFY: u32 = 0x0010_0002;

fn quoted(text: &Option<String>) -> String {
    match text {
        None => "null".to_string(),
        Some(text) => {
            let mut out = String::from("\"");
            for c in text.chars() {
                match c {
                    '"' => out.push_str("\\\""),
                    '\\' => out.push_str("\\\\"),
                    c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
                    c => out.push(c),
                }
            }
            out.push('"');
            out
        }
    }
}

fn main() {
    let label = env::var("DH4156_LABEL").unwrap_or_else(|_| "build".to_string());
    let marks = env::var("DH4156_MARKS").expect("DH4156_MARKS names the folder a build writes its marks to");
    let leave: i32 = env::var("DH4156_LEAVE").ok().and_then(|v| v.parse().ok()).unwrap_or(0);
    let make = env::var("MAKEFLAGS").ok();
    let cargo = env::var("CARGO_MAKEFLAGS").ok();
    let flags = cargo.clone().or(make.clone()).unwrap_or_default();
    let auth = flags.split_whitespace().find_map(|w| w.strip_prefix("--jobserver-auth=")).map(String::from);
    let mut handle: isize = 0;
    let mut held: i32 = 0;
    let mut error: u32 = 0;
    if let Some(name) = auth.as_ref().filter(|a| !a.starts_with("fifo:")) {
        let wide: Vec<u16> = name.encode_utf16().chain(std::iter::once(0)).collect();
        handle = unsafe { OpenSemaphoreW(SYNCHRONIZE_AND_MODIFY, 0, wide.as_ptr()) };
        if handle == 0 {
            error = unsafe { GetLastError() };
        } else {
            while held < 4096 && unsafe { WaitForSingleObject(handle, 0) } == 0 {
                held += 1;
            }
            let back = leave.min(held);
            if back > 0 {
                unsafe { ReleaseSemaphore(handle, back, std::ptr::null_mut()) };
                held -= back;
            }
        }
    }
    let line = format!(
        "{{\"label\":{},\"makeflags\":{},\"cargo_makeflags\":{},\"auth\":{},\"opened\":{},\"error\":{},\"held\":{}}}\n",
        quoted(&Some(label.clone())), quoted(&make), quoted(&cargo), quoted(&auth), handle != 0, error, held
    );
    let part = Path::new(&marks).join(format!("{label}.held.part"));
    fs::write(&part, line).unwrap();
    fs::rename(&part, Path::new(&marks).join(format!("{label}.held.json"))).unwrap();
    let started = Instant::now();
    let go = Path::new(&marks).join("go");
    while !go.exists() && started.elapsed() < Duration::from_secs(600) {
        thread::sleep(Duration::from_millis(100));
    }
    if handle != 0 && held > 0 {
        unsafe { ReleaseSemaphore(handle, held, std::ptr::null_mut()) };
    }
    fs::write(Path::new(&marks).join(format!("{label}.ended")), "ended\n").unwrap();
}
