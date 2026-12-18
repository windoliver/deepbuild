use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::UnsafeCell;
use std::ffi::c_void;
use std::ptr::null_mut;
use std::sync::atomic::{AtomicBool, Ordering};

const SLAB: usize = 1 << 16;
const SLABS: usize = 1 << 18;
const SMALLEST: usize = 16;
const CLASSES: usize = 13;
const LARGEST: usize = SMALLEST << (CLASSES - 1);
const BOOK: usize = (SLABS * size_of::<Slab>()).next_multiple_of(SLAB);
const MAPPED: usize = BOOK + (SLABS + 1) * SLAB;

const READ_AND_WRITE: i32 = 3;
#[cfg(target_vendor = "apple")]
const PRIVATE_ANONYMOUS_UNRESERVED: i32 = 0x1042;
#[cfg(not(target_vendor = "apple"))]
const PRIVATE_ANONYMOUS_UNRESERVED: i32 = 0x4022;
#[cfg(target_vendor = "apple")]
const UNUSED: i32 = 7;
#[cfg(not(target_vendor = "apple"))]
const UNUSED: i32 = 4;
#[cfg(target_vendor = "apple")]
const USED_AGAIN: i32 = 8;

extern "C" {
    fn mmap(at: *mut c_void, len: usize, access: i32, kind: i32, fd: i32, from: i64)
        -> *mut c_void;
    fn munmap(at: *mut c_void, len: usize) -> i32;
    fn madvise(at: *mut c_void, len: usize, advice: i32) -> i32;
}

#[repr(C)]
struct Slab {
    next: *mut Slab,
    prev: *mut Slab,
    free: *mut u8,
    class: usize,
    made: usize,
    used: usize,
}

impl Slab {
    fn full(&self) -> bool {
        self.free.is_null() && self.made == SLAB / size_of_class(self.class)
    }
}

fn size_of_class(class: usize) -> usize {
    SMALLEST << class
}

fn class_of(layout: &Layout) -> Option<usize> {
    let size = layout.size().max(layout.align()).max(SMALLEST);
    (size <= LARGEST).then(|| (size.next_power_of_two() / SMALLEST).trailing_zeros() as usize)
}

struct Heap {
    mapped: *mut u8,
    book: *mut Slab,
    first: *mut u8,
    taken: [u64; SLABS / 64],
    slabs: usize,
    open: [*mut Slab; CLASSES],
}

impl Heap {
    const fn new() -> Heap {
        Heap {
            mapped: null_mut(),
            book: null_mut(),
            first: null_mut(),
            taken: [0; SLABS / 64],
            slabs: 0,
            open: [null_mut(); CLASSES],
        }
    }

    fn holds(&self, at: *mut u8) -> bool {
        !self.first.is_null() && (at as usize).wrapping_sub(self.first as usize) < SLABS * SLAB
    }

    unsafe fn slab_of(&self, at: *mut u8) -> *mut Slab {
        self.book.add((at as usize - self.first as usize) / SLAB)
    }

    unsafe fn bytes_of(&self, slab: *mut Slab) -> *mut u8 {
        self.first.add(slab.offset_from(self.book) as usize * SLAB)
    }

    unsafe fn map(&mut self) -> bool {
        if self.mapped.is_null() {
            let kind = PRIVATE_ANONYMOUS_UNRESERVED;
            let mapped = mmap(null_mut(), MAPPED, READ_AND_WRITE, kind, -1, 0) as *mut u8;
            if mapped as isize == -1 {
                return false;
            }
            let slabs = mapped.add(BOOK);
            (self.mapped, self.book) = (mapped, mapped as *mut Slab);
            self.first = slabs.add(slabs.align_offset(SLAB));
        }
        true
    }

    unsafe fn slab(&mut self, class: usize) -> *mut Slab {
        let Some(word) = self.taken.iter().position(|w| *w != u64::MAX) else {
            return null_mut();
        };
        if !self.map() {
            return null_mut();
        }
        let bit = self.taken[word].trailing_ones() as usize;
        self.taken[word] |= 1 << bit;
        self.slabs += 1;
        let slab = self.book.add(word * 64 + bit);
        #[cfg(target_vendor = "apple")]
        madvise(self.bytes_of(slab).cast(), SLAB, USED_AGAIN);
        slab.write(Slab {
            next: null_mut(),
            prev: null_mut(),
            free: null_mut(),
            class,
            made: 0,
            used: 0,
        });
        self.link(slab);
        slab
    }

    unsafe fn link(&mut self, slab: *mut Slab) {
        let first = &mut self.open[(*slab).class];
        ((*slab).prev, (*slab).next) = (null_mut(), *first);
        if let Some(next) = (*first).as_mut() {
            next.prev = slab;
        }
        *first = slab;
    }

    unsafe fn unlink(&mut self, slab: *mut Slab) {
        let Slab { next, prev, .. } = *slab;
        match prev.as_mut() {
            Some(prev) => prev.next = next,
            None => self.open[(*slab).class] = next,
        }
        if let Some(next) = next.as_mut() {
            next.prev = prev;
        }
    }

    unsafe fn release(&mut self, slab: *mut Slab) {
        self.unlink(slab);
        let n = slab.offset_from(self.book) as usize;
        self.taken[n / 64] &= !(1 << (n % 64));
        self.slabs -= 1;
        madvise(self.bytes_of(slab).cast(), SLAB, UNUSED);
    }

    unsafe fn take(&mut self, class: usize) -> *mut u8 {
        let mut slab = self.open[class];
        if slab.is_null() {
            slab = self.slab(class);
        }
        let Some(open) = slab.as_mut() else {
            return null_mut();
        };
        let mut slot = open.free;
        if slot.is_null() {
            slot = self.bytes_of(slab).add(open.made * size_of_class(class));
            open.made += 1;
        } else {
            open.free = *(slot as *mut *mut u8);
        }
        open.used += 1;
        if open.full() {
            self.unlink(slab);
        }
        slot
    }

    unsafe fn give(&mut self, slot: *mut u8) {
        let slab = self.slab_of(slot);
        if (*slab).full() {
            self.link(slab);
        }
        *(slot as *mut *mut u8) = (*slab).free;
        (*slab).free = slot;
        (*slab).used -= 1;
        let alone = (*slab).next.is_null() && (*slab).prev.is_null();
        if (*slab).used == 0 && !alone {
            self.release(slab);
        }
    }

    unsafe fn give_back(&mut self) {
        for class in 0..CLASSES {
            let mut slab = self.open[class];
            while let Some(open) = slab.as_ref() {
                let next = open.next;
                if open.used == 0 {
                    self.release(slab);
                }
                slab = next;
            }
        }
        if !self.mapped.is_null() && self.slabs == 0 {
            munmap(self.mapped.cast(), MAPPED);
            (self.mapped, self.book, self.first) = (null_mut(), null_mut(), null_mut());
        }
    }
}

struct Shared {
    busy: AtomicBool,
    serving: AtomicBool,
    heap: UnsafeCell<Heap>,
}

unsafe impl Sync for Shared {}

static SHARED: Shared = Shared {
    busy: AtomicBool::new(false),
    serving: AtomicBool::new(false),
    heap: UnsafeCell::new(Heap::new()),
};

fn with<T>(act: impl FnOnce(&mut Heap) -> T) -> T {
    while SHARED.busy.swap(true, Ordering::Acquire) {
        std::hint::spin_loop();
    }
    let got = act(unsafe { &mut *SHARED.heap.get() });
    SHARED.busy.store(false, Ordering::Release);
    got
}

pub struct Pages;

unsafe impl GlobalAlloc for Pages {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let class = class_of(&layout).filter(|_| SHARED.serving.load(Ordering::Relaxed));
        let slot = class.map_or(null_mut(), |class| with(|heap| heap.take(class)));
        if slot.is_null() {
            return System.alloc(layout);
        }
        slot
    }

    unsafe fn dealloc(&self, at: *mut u8, layout: Layout) {
        let ours = with(|heap| {
            let ours = heap.holds(at);
            if ours {
                heap.give(at);
            }
            ours
        });
        if !ours {
            System.dealloc(at, layout);
        }
    }
}

pub fn serving() {
    SHARED.serving.store(true, Ordering::Relaxed);
}

pub fn give_back() {
    with(|heap| unsafe { heap.give_back() });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_keep_their_bytes_and_every_page_goes_back_once_all_are_freed() {
        let mut heap = Box::new(Heap::new());
        let mut held: Vec<(*mut u8, usize, u8)> = Vec::new();
        let mut seed = 5869u64;
        let mut draw = |below: usize| {
            seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
            (seed >> 33) as usize % below
        };
        let mut most = 0;
        for turn in 0..60_000 {
            let grows = turn % 20_000 < 12_000;
            if held.is_empty() || draw(10) < if grows { 7 } else { 2 } {
                let class = draw(CLASSES);
                let (at, size) = (unsafe { heap.take(class) }, size_of_class(class));
                assert_eq!(at as usize % size, 0);
                unsafe { at.write_bytes(turn as u8, size) };
                held.push((at, size, turn as u8));
            } else {
                let (at, size, byte) = held.swap_remove(draw(held.len()));
                let bytes = unsafe { std::slice::from_raw_parts(at, size) };
                assert!(bytes.iter().all(|b| *b == byte), "a block lost its bytes");
                unsafe { heap.give(at) };
            }
            most = most.max(held.len());
        }
        assert!(most > 4_000);
        for (at, _, _) in held.drain(..) {
            unsafe { heap.give(at) };
        }
        unsafe { heap.give_back() };
        assert!(heap.mapped.is_null() && heap.taken.iter().all(|w| *w == 0));
    }
}
