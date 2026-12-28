use std::ffi::c_void;
use std::ptr::null_mut;

use super::{
    failed, invalid, wide, CloseHandle, GetCurrentProcess, Handle, OpenProcess,
    WaitForSingleObject, POOL_USAGE, SYNCHRONIZE,
};

const SEMAPHORE_MODIFY_STATE: u32 = 0x0002;
const PROCESS_DUP_HANDLE: u32 = 0x0040;
const DUPLICATE_CLOSE_SOURCE: u32 = 1;
const DUPLICATE_SAME_ACCESS: u32 = 2;

#[link(name = "kernel32")]
extern "system" {
    fn CreateSemaphoreW(security: *mut c_void, initial: i32, most: i32, name: *const u16)
        -> Handle;
    fn OpenSemaphoreW(access: u32, inherit: i32, name: *const u16) -> Handle;
    fn ReleaseSemaphore(semaphore: Handle, count: i32, previous: *mut i32) -> i32;
    fn DuplicateHandle(
        from: Handle,
        handle: Handle,
        to: Handle,
        made: *mut Handle,
        access: u32,
        inherit: i32,
        options: u32,
    ) -> i32;
}

pub(super) fn number<T: std::str::FromStr>(word: Option<&String>) -> Result<T, String> {
    word.and_then(|word| word.parse().ok())
        .ok_or_else(|| POOL_USAGE.to_string())
}

pub(super) fn semaphore_kept_by(name: &str, tokens: i32, pid: u32) -> Result<u8, String> {
    unsafe {
        let semaphore = CreateSemaphoreW(null_mut(), tokens, tokens, wide(name).as_ptr());
        if invalid(semaphore) {
            return Err(failed(&format!("making the job pool's semaphore {name}")));
        }
        let keeper = OpenProcess(PROCESS_DUP_HANDLE, 0, pid);
        let mut kept: Handle = null_mut();
        let shared = !invalid(keeper)
            && DuplicateHandle(
                GetCurrentProcess(),
                semaphore,
                keeper,
                &mut kept,
                0,
                0,
                DUPLICATE_SAME_ACCESS,
            ) != 0;
        let why = failed(&format!(
            "giving process {pid} the job pool's semaphore {name}"
        ));
        if !invalid(keeper) {
            CloseHandle(keeper);
        }
        CloseHandle(semaphore);
        if !shared {
            return Err(why);
        }
        println!("{}", kept as usize);
    }
    Ok(0)
}

fn opened(name: &str) -> Result<Handle, String> {
    let semaphore =
        unsafe { OpenSemaphoreW(SYNCHRONIZE | SEMAPHORE_MODIFY_STATE, 0, wide(name).as_ptr()) };
    if invalid(semaphore) {
        return Err(failed(&format!("opening the job pool's semaphore {name}")));
    }
    Ok(semaphore)
}

pub(super) fn take(name: &str, most: u32) -> Result<u8, String> {
    let semaphore = opened(name)?;
    let taken = (0..most)
        .take_while(|_| unsafe { WaitForSingleObject(semaphore, 0) } == 0)
        .count();
    unsafe { CloseHandle(semaphore) };
    println!("{taken}");
    Ok(0)
}

pub(super) fn give(name: &str, count: u32) -> Result<u8, String> {
    let semaphore = opened(name)?;
    let given = (0..count)
        .take_while(|_| unsafe { ReleaseSemaphore(semaphore, 1, null_mut()) } != 0)
        .count();
    unsafe { CloseHandle(semaphore) };
    println!("{given}");
    Ok(0)
}

pub(super) fn drop_kept(pid: u32, handle: usize) -> Result<u8, String> {
    unsafe {
        let keeper = OpenProcess(PROCESS_DUP_HANDLE, 0, pid);
        if invalid(keeper) {
            return Err(failed(&format!("opening process {pid}")));
        }
        let dropped = DuplicateHandle(
            keeper,
            handle as Handle,
            null_mut(),
            null_mut(),
            0,
            0,
            DUPLICATE_CLOSE_SOURCE,
        );
        let why = failed(&format!("closing process {pid}'s handle {handle}"));
        CloseHandle(keeper);
        if dropped == 0 {
            return Err(why);
        }
    }
    Ok(0)
}
