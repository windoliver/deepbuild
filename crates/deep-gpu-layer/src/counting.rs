use std::alloc::{GlobalAlloc, Layout, System};

const PAGED_FROM: usize = 4 << 20;

struct Allocator;

fn note() {
    #[cfg(feature = "test-meter")]
    deep_gpu::alloc::note();
}

fn paged(layout: Layout) -> bool {
    cfg!(unix) && layout.size() >= PAGED_FROM && layout.align() <= 4096
}

#[cfg(unix)]
unsafe fn map(size: usize) -> *mut u8 {
    let flags = libc::MAP_PRIVATE | libc::MAP_ANON;
    let prot = libc::PROT_READ | libc::PROT_WRITE;
    let p = unsafe { libc::mmap(std::ptr::null_mut(), size, prot, flags, -1, 0) };
    if p == libc::MAP_FAILED {
        std::ptr::null_mut()
    } else {
        p.cast()
    }
}

#[cfg(unix)]
unsafe fn unmap(ptr: *mut u8, size: usize) {
    unsafe { libc::munmap(ptr.cast(), size) };
}

#[cfg(not(unix))]
unsafe fn map(_: usize) -> *mut u8 {
    std::ptr::null_mut()
}

#[cfg(not(unix))]
unsafe fn unmap(_: *mut u8, _: usize) {}

// SAFETY: a block of a mebibyte or more is pages mapped for it alone and unmapped when freed, so
// macOS keeps none of it resident once freed; every other block passes to the system allocator.
unsafe impl GlobalAlloc for Allocator {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        note();
        if paged(layout) {
            unsafe { map(layout.size()) }
        } else {
            unsafe { System.alloc(layout) }
        }
    }

    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        note();
        if paged(layout) {
            unsafe { map(layout.size()) }
        } else {
            unsafe { System.alloc_zeroed(layout) }
        }
    }

    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, size: usize) -> *mut u8 {
        let grown = unsafe { Layout::from_size_align_unchecked(size, layout.align()) };
        if !paged(layout) && !paged(grown) {
            note();
            return unsafe { System.realloc(ptr, layout, size) };
        }
        let moved = unsafe { self.alloc(grown) };
        if !moved.is_null() {
            unsafe {
                std::ptr::copy_nonoverlapping(ptr, moved, layout.size().min(size));
                self.dealloc(ptr, layout);
            }
        }
        moved
    }

    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        if paged(layout) {
            unsafe { unmap(ptr, layout.size()) }
        } else {
            unsafe { System.dealloc(ptr, layout) }
        }
    }
}

#[global_allocator]
static ALLOCATOR: Allocator = Allocator;
