#![cfg_attr(target_arch = "wasm32", no_std)]

pub const FIXTURES: [&str; 4] = ["free_fall", "projectile", "bounce", "slide"];
pub const HZ: u32 = 120;
pub const UNITS_PER_M: f64 = 64_000_000.0;
pub const FALL_PER_STEP: i32 = 43_600;
pub const SLIDE_DECEL_PER_STEP: i32 = 17_440;
pub const LAUNCH_PER_STEP: i32 = 3_771_236;
pub const SLIDE_PER_STEP: i32 = 2_666_667;
pub const BOUNCE_KEEP: i32 = 9;
pub const BOUNCE_OF: i32 = 10;
pub const G: f32 = 9.81;
pub const DT: f32 = 1.0 / 120.0;
pub const LAUNCH: f32 = 7.071_068;
pub const RESTITUTION: f32 = 0.9;
pub const FRICTION: f32 = 0.4;

pub fn start_int(fixture: u32, copy: u32) -> [i32; 4] {
    let c = copy as i32;
    match fixture {
        0 => [0, 640_000_000 + c, 0, 0],
        1 => [0, 64_000_000 + c, LAUNCH_PER_STEP, LAUNCH_PER_STEP],
        2 => [0, 64_000_000 + c, 0, 0],
        _ => [c, 0, SLIDE_PER_STEP, 0],
    }
}

pub fn step_int(fixture: u32, s: &mut [i32; 4]) {
    match fixture {
        3 => {
            let slowed = s[2].wrapping_sub(SLIDE_DECEL_PER_STEP);
            s[2] = if slowed > 0 { slowed } else { 0 };
            s[0] = s[0].wrapping_add(s[2]);
        }
        _ => {
            s[3] = s[3].wrapping_sub(FALL_PER_STEP);
            s[0] = s[0].wrapping_add(s[2]);
            s[1] = s[1].wrapping_add(s[3]);
            if fixture == 2 && s[1] < 0 && s[3] < 0 {
                s[3] = (0i32.wrapping_sub(s[3]).wrapping_mul(BOUNCE_KEEP)) / BOUNCE_OF;
                s[1] = 0;
            }
        }
    }
}

pub fn start_float(fixture: u32, copy: u32) -> [f32; 4] {
    let c = copy as f32 * 1e-6;
    match fixture {
        0 => [0.0, 10.0 + c, 0.0, 0.0],
        1 => [0.0, 1.0 + c, LAUNCH, LAUNCH],
        2 => [0.0, 1.0 + c, 0.0, 0.0],
        _ => [c, 0.0, 5.0, 0.0],
    }
}

pub fn step_float(fixture: u32, s: &mut [f32; 4]) {
    match fixture {
        3 => {
            let slowed = s[2] - FRICTION * G * DT;
            s[2] = if slowed > 0.0 { slowed } else { 0.0 };
            s[0] += s[2] * DT;
        }
        _ => {
            s[3] -= G * DT;
            s[0] += s[2] * DT;
            s[1] += s[3] * DT;
            if fixture == 2 && s[1] < 0.0 && s[3] < 0.0 {
                s[3] = -s[3] * RESTITUTION;
                s[1] = 0.0;
            }
        }
    }
}

pub const FNV_START: u64 = 0xcbf2_9ce4_8422_2325;

pub fn fnv(mut h: u64, word: u32) -> u64 {
    for b in word.to_le_bytes() {
        h ^= u64::from(b);
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    h
}

pub fn hash_int(states: &[[i32; 4]]) -> u64 {
    states
        .iter()
        .flatten()
        .fold(FNV_START, |h, w| fnv(h, *w as u32))
}

pub fn hash_float(states: &[[f32; 4]]) -> u64 {
    states
        .iter()
        .flatten()
        .fold(FNV_START, |h, w| fnv(h, w.to_bits()))
}

pub fn checkpoints_int(fixture: u32, copies: u32, steps: u32, every: u32, out: &mut [u64]) -> usize {
    let mut states = [[0i32; 4]; 4096];
    let n = (copies as usize).min(states.len());
    for (c, s) in states.iter_mut().take(n).enumerate() {
        *s = start_int(fixture, c as u32);
    }
    let mut kept = 0;
    for k in 1..=steps {
        for s in states.iter_mut().take(n) {
            step_int(fixture, s);
        }
        if k % every == 0 && kept < out.len() {
            out[kept] = hash_int(&states[..n]);
            kept += 1;
        }
    }
    kept
}

#[cfg(target_arch = "wasm32")]
static mut KEPT: [u64; 64] = [0; 64];

#[cfg(target_arch = "wasm32")]
#[no_mangle]
pub extern "C" fn checkpoints(fixture: u32, copies: u32, steps: u32, every: u32) -> u32 {
    let out = unsafe { &mut *core::ptr::addr_of_mut!(KEPT) };
    checkpoints_int(fixture, copies, steps, every, out) as u32
}

#[cfg(target_arch = "wasm32")]
#[no_mangle]
pub extern "C" fn kept() -> *const u64 {
    core::ptr::addr_of!(KEPT) as *const u64
}

#[cfg(target_arch = "wasm32")]
static mut ZERO: [i32; 4] = [0; 4];

#[cfg(target_arch = "wasm32")]
#[no_mangle]
pub extern "C" fn copy_zero_after(fixture: u32, steps: u32) -> *const i32 {
    let mut s = start_int(fixture, 0);
    for _ in 0..steps {
        step_int(fixture, &mut s);
    }
    unsafe { *core::ptr::addr_of_mut!(ZERO) = s };
    core::ptr::addr_of!(ZERO) as *const i32
}

#[cfg(target_arch = "wasm32")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}
