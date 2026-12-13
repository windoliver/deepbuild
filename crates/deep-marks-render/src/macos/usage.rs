pub(super) struct Usage {
    pub(super) wakeups: u64,
    pub(super) interrupts: u64,
    pub(super) cpu_ns: u64,
    pub(super) energy_nj: u64,
}

#[repr(C)]
struct RusageV6 {
    v4: libc::rusage_info_v4,
    ri_flags: u64,
    ri_user_ptime: u64,
    ri_system_ptime: u64,
    ri_pinstructions: u64,
    ri_pcycles: u64,
    ri_energy_nj: u64,
    ri_penergy_nj: u64,
    reserved: [u64; 14],
}

pub(super) const ENERGY_COUNTER: &str = "ri_energy_nj";

fn energy_nj() -> u64 {
    let mut info: RusageV6 = unsafe { std::mem::zeroed() };
    let status = unsafe {
        libc::proc_pid_rusage(
            libc::getpid(),
            6,
            (&raw mut info).cast::<libc::rusage_info_t>(),
        )
    };
    if status == 0 {
        info.ri_energy_nj
    } else {
        0
    }
}

pub(super) fn usage() -> Usage {
    let mut info: libc::rusage_info_v4 = unsafe { std::mem::zeroed() };
    let mut ru: libc::rusage = unsafe { std::mem::zeroed() };
    unsafe {
        libc::proc_pid_rusage(
            libc::getpid(),
            libc::RUSAGE_INFO_V4,
            (&raw mut info).cast::<libc::rusage_info_t>(),
        );
        libc::getrusage(libc::RUSAGE_SELF, &mut ru);
    }
    let ns = |t: libc::timeval| t.tv_sec as u64 * 1_000_000_000 + t.tv_usec as u64 * 1_000;
    Usage {
        wakeups: info.ri_pkg_idle_wkups,
        interrupts: info.ri_interrupt_wkups,
        cpu_ns: ns(ru.ru_utime) + ns(ru.ru_stime),
        energy_nj: energy_nj(),
    }
}
