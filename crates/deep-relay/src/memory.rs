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
const MOST_SLABS_A_RUN: usize = 1 << 10;
const RUN: usize = usize::MAX;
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

enum Kind {
    Class(usize),
    Run(usize),
}

fn kind_of(layout: &Layout) -> Option<Kind> {
    let size = layout.size().max(layout.align()).max(SMALLEST);
    if layout.align() > SLAB || size > MOST_SLABS_A_RUN * SLAB {
        return None;
    }
    Some(match size <= LARGEST {
        true => Kind::Class((size.next_power_of_two() / SMALLEST).trailing_zeros() as usize),
        false => Kind::Run(size.div_ceil(SLAB)),
    })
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

    fn free_run(&self, slabs: usize) -> Option<usize> {
        let (mut start, mut n) = (0, 0);
        while n < SLABS {
            if self.taken[n / 64] == u64::MAX {
                (n, start) = ((n / 64 + 1) * 64, (n / 64 + 1) * 64);
            } else if self.taken[n / 64] & (1 << (n % 64)) != 0 {
                (n, start) = (n + 1, n + 1);
            } else if n + 1 - start == slabs {
                return Some(start);
            } else {
                n += 1;
            }
        }
        None
    }

    unsafe fn take_run(&mut self, slabs: usize) -> *mut u8 {
        let Some(first) = self.free_run(slabs) else {
            return null_mut();
        };
        if !self.map() {
            return null_mut();
        }
        for n in first..first + slabs {
            self.taken[n / 64] |= 1 << (n % 64);
        }
        self.slabs += slabs;
        let run = self.book.add(first);
        run.write(Slab {
            next: null_mut(),
            prev: null_mut(),
            free: null_mut(),
            class: RUN,
            made: slabs,
            used: 1,
        });
        let bytes = self.bytes_of(run);
        #[cfg(target_vendor = "apple")]
        madvise(bytes.cast(), slabs * SLAB, USED_AGAIN);
        bytes
    }

    unsafe fn give_run(&mut self, run: *mut Slab) {
        let (first, slabs) = (run.offset_from(self.book) as usize, (*run).made);
        for n in first..first + slabs {
            self.taken[n / 64] &= !(1 << (n % 64));
        }
        self.slabs -= slabs;
        madvise(self.bytes_of(run).cast(), slabs * SLAB, UNUSED);
    }

    unsafe fn alloc(&mut self, layout: &Layout) -> *mut u8 {
        match kind_of(layout) {
            Some(Kind::Class(class)) => self.take(class),
            Some(Kind::Run(slabs)) => self.take_run(slabs),
            None => null_mut(),
        }
    }

    unsafe fn free(&mut self, at: *mut u8) {
        let slab = self.slab_of(at);
        match (*slab).class {
            RUN => self.give_run(slab),
            _ => self.give(at),
        }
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
        let serving = SHARED.serving.load(Ordering::Relaxed);
        let slot = match serving {
            true => with(|heap| heap.alloc(&layout)),
            false => null_mut(),
        };
        if slot.is_null() {
            return System.alloc(layout);
        }
        slot
    }

    unsafe fn dealloc(&self, at: *mut u8, layout: Layout) {
        let ours = with(|heap| {
            let ours = heap.holds(at);
            if ours {
                heap.free(at);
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
    fn blocks_of_every_size_keep_their_bytes_and_every_page_goes_back_once_all_are_freed() {
        let mut heap = Box::new(Heap::new());
        let mut held: Vec<(*mut u8, usize, u8)> = Vec::new();
        let mut seed = 5869u64;
        let mut draw = |below: usize| {
            seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
            (seed >> 33) as usize % below
        };
        let (mut most, mut runs) = (0, 0);
        for turn in 0..30_000 {
            let grows = turn % 10_000 < 6_000;
            if held.is_empty() || draw(10) < if grows { 7 } else { 2 } {
                let bits = 4 + draw(16);
                let size = 1 + draw(1 << bits);
                let align = 1 << draw(13);
                let layout = Layout::from_size_align(size, align).unwrap();
                let at = unsafe { heap.alloc(&layout) };
                assert!(heap.holds(at) && (at as usize).is_multiple_of(align));
                runs += usize::from(size > LARGEST);
                unsafe { at.write_bytes(turn as u8, size) };
                held.push((at, size, turn as u8));
            } else {
                let (at, size, byte) = held.swap_remove(draw(held.len()));
                let bytes = unsafe { std::slice::from_raw_parts(at, size) };
                assert!(bytes.iter().all(|b| *b == byte), "a block lost its bytes");
                unsafe { heap.free(at) };
            }
            most = most.max(held.len());
        }
        assert!(most > 2_000 && runs > 1_000);
        for (at, _, _) in held.drain(..) {
            unsafe { heap.free(at) };
        }
        unsafe { heap.give_back() };
        assert!(heap.mapped.is_null() && heap.taken.iter().all(|w| *w == 0));
    }
}
