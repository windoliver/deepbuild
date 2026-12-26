mod collapse;
mod job;
mod posed;
mod quadric;
mod skin;

pub use collapse::{replay, sequence, Options, Sequence};
pub use job::{call, posed, Level, Levels};
pub use posed::{Bent, Measure, Posing};
pub use skin::Skinned;

pub type V3 = [f64; 3];

#[cfg(target_arch = "wasm32")]
mod wasm {
    #[no_mangle]
    pub extern "C" fn deep_skin_alloc(len: usize) -> *mut u8 {
        let mut v = Vec::<u8>::with_capacity(len);
        let p = v.as_mut_ptr();
        std::mem::forget(v);
        p
    }

    #[no_mangle]
    pub unsafe extern "C" fn deep_skin_free(ptr: *mut u8, len: usize) {
        drop(Vec::from_raw_parts(ptr, 0, len));
    }

    #[no_mangle]
    pub unsafe extern "C" fn deep_skin_call(ptr: *mut u8, len: usize) -> u64 {
        let bytes = Vec::from_raw_parts(ptr, len, len);
        let answer = serde_json::from_slice::<serde_json::Value>(&bytes)
            .map_err(|e| format!("the call isn't JSON: {e}"))
            .and_then(|call| crate::call(&call));
        let mut out = match answer {
            Ok(v) => [vec![0u8], v.to_string().into_bytes()].concat(),
            Err(why) => [vec![1u8], why.into_bytes()].concat(),
        };
        out.shrink_to_fit();
        let mut b = out.into_boxed_slice();
        let (p, n) = (b.as_mut_ptr(), b.len());
        std::mem::forget(b);
        ((p as u64) << 32) | n as u64
    }
}
