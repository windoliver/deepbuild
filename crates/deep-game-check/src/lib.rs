use deep_physics_rapier as _;
use serde_json::{json, Value};

pub fn shading(call: &Value) -> Value {
    let empty = json!({});
    let report = deep_canvas_loop::report(
        call.get("lowered").unwrap_or(&empty),
        call.get("input").unwrap_or(&empty),
    );
    json!({"results": report.results, "blocked": report.blocked})
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    fn leak(mut bytes: Vec<u8>) -> u64 {
        bytes.shrink_to_fit();
        let n = bytes.len();
        let p = bytes.as_mut_ptr();
        std::mem::forget(bytes);
        (p as u64) << 32 | n as u64
    }

    #[no_mangle]
    pub extern "C" fn deep_game_alloc(len: usize) -> *mut u8 {
        let mut v = vec![0u8; len];
        let p = v.as_mut_ptr();
        std::mem::forget(v);
        p
    }

    #[no_mangle]
    pub unsafe extern "C" fn deep_game_free(ptr: *mut u8, len: usize) {
        drop(Vec::from_raw_parts(ptr, len, len));
    }

    #[no_mangle]
    pub unsafe extern "C" fn deep_game_shading(ptr: *mut u8, len: usize) -> u64 {
        let bytes = Vec::from_raw_parts(ptr, len, len);
        let answer = match serde_json::from_slice::<serde_json::Value>(&bytes) {
            Ok(call) => crate::shading(&call),
            Err(e) => serde_json::json!({"error": format!("the call isn't JSON: {e}")}),
        };
        leak(answer.to_string().into_bytes())
    }
}
