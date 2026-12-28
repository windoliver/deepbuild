use crate::answer;

fn leak(mut bytes: Vec<u8>) -> usize {
    bytes.shrink_to_fit();
    let p = bytes.as_mut_ptr() as usize;
    std::mem::forget(bytes);
    p
}

fn taken(at: usize, len: usize) -> Vec<u8> {
    unsafe { Vec::from_raw_parts(at as *mut u8, len, len) }
}

#[no_mangle]
pub extern "C" fn deep_policy_alloc(len: usize) -> usize {
    leak(vec![0; len])
}

#[no_mangle]
pub extern "C" fn deep_policy_free(at: usize, len: usize) {
    drop(taken(at, len));
}

#[no_mangle]
pub extern "C" fn deep_policy_call(at: usize, len: usize) -> u64 {
    let text = String::from_utf8(taken(at, len)).unwrap_or_default();
    let reply = answer(&text).into_bytes();
    let n = reply.len() as u64;
    ((leak(reply) as u64) << 32) | n
}
