use std::alloc::{alloc, dealloc, handle_alloc_error, Layout};

const HEAD: usize = 16;

fn layout(size: usize) -> Layout {
    Layout::from_size_align(size + HEAD, HEAD)
        .unwrap_or_else(|_| handle_alloc_error(Layout::new::<u8>()))
}

#[no_mangle]
pub extern "C" fn _Znwm(size: usize) -> *mut u8 {
    let l = layout(size);
    unsafe {
        let at = alloc(l);
        if at.is_null() {
            handle_alloc_error(l);
        }
        (at as *mut usize).write(size);
        at.add(HEAD)
    }
}

#[no_mangle]
pub unsafe extern "C" fn _ZdlPv(at: *mut u8) {
    if at.is_null() {
        return;
    }
    let base = at.sub(HEAD);
    dealloc(base, layout((base as *const usize).read()));
}
