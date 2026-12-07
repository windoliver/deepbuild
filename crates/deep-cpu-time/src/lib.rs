#[cfg(unix)]
mod clocks {
    #[cfg(target_os = "macos")]
    pub const THREAD: i32 = 16;
    #[cfg(target_os = "macos")]
    pub const PROCESS: i32 = 12;
    #[cfg(not(target_os = "macos"))]
    pub const THREAD: i32 = 3;
    #[cfg(not(target_os = "macos"))]
    pub const PROCESS: i32 = 2;

    #[repr(C)]
    struct Timespec {
        tv_sec: i64,
        tv_nsec: i64,
    }

    extern "C" {
        fn clock_gettime(clock: i32, tp: *mut Timespec) -> i32;
    }

    pub fn ns(clock: i32) -> u64 {
        let mut t = Timespec {
            tv_sec: 0,
            tv_nsec: 0,
        };
        unsafe { clock_gettime(clock, &mut t) };
        t.tv_sec as u64 * 1_000_000_000 + t.tv_nsec as u64
    }
}

#[cfg(unix)]
pub fn thread_ns() -> u64 {
    clocks::ns(clocks::THREAD)
}

#[cfg(unix)]
pub fn process_ns() -> u64 {
    clocks::ns(clocks::PROCESS)
}

#[cfg(target_os = "macos")]
pub fn thread_instructions() -> Option<u64> {
    use std::ffi::c_void;
    use std::sync::OnceLock;
    type SelfCounts = unsafe extern "C" fn(i32, *mut c_void, usize) -> i32;
    extern "C" {
        fn dlsym(handle: *mut c_void, symbol: *const std::ffi::c_char) -> *mut c_void;
    }
    const RTLD_DEFAULT: isize = -2;
    const THSC_CPI: i32 = 1;
    static CALL: OnceLock<Option<SelfCounts>> = OnceLock::new();
    let call = (*CALL.get_or_init(|| {
        let found = unsafe { dlsym(RTLD_DEFAULT as *mut c_void, c"thread_selfcounts".as_ptr()) };
        (!found.is_null()).then(|| unsafe { std::mem::transmute::<*mut c_void, SelfCounts>(found) })
    }))?;
    let mut counts = [0u64; 2];
    let failed = unsafe {
        call(
            THSC_CPI,
            counts.as_mut_ptr().cast(),
            std::mem::size_of_val(&counts),
        )
    };
    (failed == 0 && counts[0] > 0).then_some(counts[0])
}

#[cfg(not(target_os = "macos"))]
pub fn thread_instructions() -> Option<u64> {
    None
}

#[cfg(windows)]
mod cycles {
    use std::ffi::c_void;
    use std::sync::OnceLock;
    use std::time::{Duration, Instant};

    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentThread() -> *mut c_void;
        fn GetCurrentProcess() -> *mut c_void;
        fn QueryThreadCycleTime(thread: *mut c_void, cycles: *mut u64) -> i32;
        fn QueryProcessCycleTime(process: *mut c_void, cycles: *mut u64) -> i32;
    }

    pub fn thread() -> u64 {
        let mut cycles = 0;
        unsafe { QueryThreadCycleTime(GetCurrentThread(), &mut cycles) };
        cycles
    }

    pub fn process() -> u64 {
        let mut cycles = 0;
        unsafe { QueryProcessCycleTime(GetCurrentProcess(), &mut cycles) };
        cycles
    }

    pub fn ns(count: fn() -> u64) -> u64 {
        static PER_NS: OnceLock<f64> = OnceLock::new();
        let per_ns = *PER_NS.get_or_init(per_ns);
        (count() as f64 / per_ns) as u64
    }

    fn per_ns() -> f64 {
        (0..3)
            .map(|_| {
                let (cycles, at) = (thread(), Instant::now());
                while at.elapsed() < Duration::from_millis(1) {
                    std::hint::black_box(());
                }
                (thread() - cycles) as f64 / at.elapsed().as_nanos() as f64
            })
            .fold(f64::MIN_POSITIVE, f64::max)
    }
}

#[cfg(windows)]
pub fn thread_ns() -> u64 {
    cycles::ns(cycles::thread)
}

#[cfg(windows)]
pub fn process_ns() -> u64 {
    cycles::ns(cycles::process)
}
