#[inline(never)]
pub fn start(seed: u32) -> u32 {
    seed | 1
}

#[inline(never)]
pub fn next(state: u32, k: u32) -> u32 {
    let mut x = state ^ k.wrapping_mul(0x9e37_79b9);
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    x
}
