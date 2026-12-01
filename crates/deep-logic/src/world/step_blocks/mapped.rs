use std::os::fd::AsRawFd;
use std::sync::atomic::{AtomicU64, Ordering};

pub(crate) struct File {
    file: std::fs::File,
    at: *mut u8,
    len: usize,
}

unsafe impl Send for File {}
unsafe impl Sync for File {}

static MADE: AtomicU64 = AtomicU64::new(0);

fn os_error() -> String {
    std::io::Error::last_os_error().to_string()
}

impl File {
    pub(crate) fn new(len: usize) -> Result<File, String> {
        let name = format!(
            "deep-logic-step-blocks-{}-{}",
            std::process::id(),
            MADE.fetch_add(1, Ordering::Relaxed)
        );
        let path = std::env::temp_dir().join(name);
        let file = std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .create_new(true)
            .open(&path)
            .map_err(|e| e.to_string())?;
        std::fs::remove_file(&path).map_err(|e| e.to_string())?;
        file.set_len(len as u64).map_err(|e| e.to_string())?;
        let at = unsafe {
            libc::mmap(
                std::ptr::null_mut(),
                len,
                libc::PROT_READ | libc::PROT_WRITE,
                libc::MAP_SHARED,
                file.as_raw_fd(),
                0,
            )
        };
        if at == libc::MAP_FAILED {
            return Err(os_error());
        }
        Ok(File {
            file,
            at: at.cast(),
            len,
        })
    }

    pub(crate) fn len(&self) -> usize {
        self.len
    }

    pub(crate) fn bytes(&self) -> &[u8] {
        unsafe { std::slice::from_raw_parts(self.at, self.len) }
    }

    pub(crate) fn bytes_mut(&mut self) -> &mut [u8] {
        unsafe { std::slice::from_raw_parts_mut(self.at, self.len) }
    }

    pub(crate) fn lay_over(&self, memory: &mut [u8]) -> Result<(), String> {
        if memory.len() != self.len {
            return Err(format!(
                "a block's memory holds {} bytes and the step's state {}",
                memory.len(),
                self.len
            ));
        }
        let at = unsafe {
            libc::mmap(
                memory.as_mut_ptr().cast(),
                self.len,
                libc::PROT_READ | libc::PROT_WRITE,
                libc::MAP_PRIVATE | libc::MAP_FIXED,
                self.file.as_raw_fd(),
                0,
            )
        };
        if at == libc::MAP_FAILED {
            return Err(os_error());
        }
        Ok(())
    }
}

impl Drop for File {
    fn drop(&mut self) {
        unsafe {
            libc::munmap(self.at.cast(), self.len);
        }
    }
}
