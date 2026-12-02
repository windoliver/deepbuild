#![no_std]

mod rules;

use core::ptr::{addr_of, addr_of_mut};

#[repr(C, align(8))]
pub struct Region<const N: usize>(pub [u8; N]);

#[no_mangle]
pub static mut reads_at: Region<64> = Region([0; 64]);
#[no_mangle]
pub static mut writes_at: Region<64> = Region([0; 64]);

static mut STATE: u32 = 0;

#[no_mangle]
pub extern "C" fn init(seed: i64) {
    unsafe { *addr_of_mut!(STATE) = rules::start(seed as u32) };
}

#[no_mangle]
pub extern "C" fn step(k: i64) {
    unsafe {
        let next = rules::next(*addr_of!(STATE), k as u32);
        *addr_of_mut!(STATE) = next;
        *(addr_of_mut!(writes_at) as *mut i32) = next as i32;
    }
}

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}
