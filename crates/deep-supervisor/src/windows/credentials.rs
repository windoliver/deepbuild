use std::ffi::c_void;
use std::io;
use std::ptr::null_mut;

use super::{wide, FileTime};

const ERROR_NOT_FOUND: i32 = 1168;
const CRED_TYPE_GENERIC: u32 = 1;
const CRED_PERSIST_LOCAL_MACHINE: u32 = 2;

#[repr(C)]
struct Credential {
    flags: u32,
    kind: u32,
    target_name: *mut u16,
    comment: *mut u16,
    last_written: FileTime,
    blob_size: u32,
    blob: *mut u8,
    persist: u32,
    attribute_count: u32,
    attributes: *mut c_void,
    target_alias: *mut u16,
    user_name: *mut u16,
}

#[link(name = "advapi32")]
extern "system" {
    fn CredReadW(
        target: *const u16,
        kind: u32,
        flags: u32,
        credential: *mut *mut Credential,
    ) -> i32;
    fn CredWriteW(credential: *const Credential, flags: u32) -> i32;
    fn CredDeleteW(target: *const u16, kind: u32, flags: u32) -> i32;
    fn CredFree(buffer: *mut c_void);
}

fn credential_target(service: &str, account: &str) -> Vec<u16> {
    wide(&format!("{service}/{account}"))
}

pub fn credential_get(service: &str, account: &str) -> io::Result<Option<Vec<u8>>> {
    let target = credential_target(service, account);
    let mut credential: *mut Credential = null_mut();
    if unsafe { CredReadW(target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut credential) } == 0 {
        let error = io::Error::last_os_error();
        return match error.raw_os_error() {
            Some(ERROR_NOT_FOUND) => Ok(None),
            _ => Err(error),
        };
    }
    let value = unsafe {
        let read = &*credential;
        let value = if read.blob.is_null() {
            Vec::new()
        } else {
            std::slice::from_raw_parts(read.blob, read.blob_size as usize).to_vec()
        };
        CredFree(credential.cast());
        value
    };
    Ok(Some(value))
}

pub fn credential_set(service: &str, account: &str, value: &[u8]) -> io::Result<()> {
    let mut target = credential_target(service, account);
    let mut user = wide(account);
    let credential = Credential {
        flags: 0,
        kind: CRED_TYPE_GENERIC,
        target_name: target.as_mut_ptr(),
        comment: null_mut(),
        last_written: FileTime::default(),
        blob_size: u32::try_from(value.len()).map_err(io::Error::other)?,
        blob: value.as_ptr().cast_mut(),
        persist: CRED_PERSIST_LOCAL_MACHINE,
        attribute_count: 0,
        attributes: null_mut(),
        target_alias: null_mut(),
        user_name: user.as_mut_ptr(),
    };
    if unsafe { CredWriteW(&credential, 0) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

pub fn credential_delete(service: &str, account: &str) -> io::Result<()> {
    let target = credential_target(service, account);
    if unsafe { CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0) } == 0 {
        let error = io::Error::last_os_error();
        if error.raw_os_error() != Some(ERROR_NOT_FOUND) {
            return Err(error);
        }
    }
    Ok(())
}
