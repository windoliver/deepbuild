use crate::linux::landlock_abi;
use std::ffi::{CStr, CString};
use std::fs::File;
use std::io::{self, BufRead, BufReader};
use std::mem::{size_of, zeroed};
use std::os::raw::{c_char, c_int, c_long, c_uint, c_ulong, c_void};
use std::ptr;

const MAX_PATHS: usize = 256;
const MAX_PORTS: usize = 64;
const BPF_MAX: usize = 512;

#[cfg(target_arch = "aarch64")]
const ARCH_NR: u32 = 0xc000_00b7;
#[cfg(target_arch = "x86_64")]
const ARCH_NR: u32 = 0xc000_003e;

const LANDLOCK_ACCESS_FS_EXECUTE: u64 = 1 << 0;
const LANDLOCK_ACCESS_FS_WRITE_FILE: u64 = 1 << 1;
const LANDLOCK_ACCESS_FS_READ_FILE: u64 = 1 << 2;
const LANDLOCK_ACCESS_FS_READ_DIR: u64 = 1 << 3;
const LANDLOCK_ACCESS_FS_REMOVE_DIR: u64 = 1 << 4;
const LANDLOCK_ACCESS_FS_REMOVE_FILE: u64 = 1 << 5;
const LANDLOCK_ACCESS_FS_MAKE_CHAR: u64 = 1 << 6;
const LANDLOCK_ACCESS_FS_MAKE_DIR: u64 = 1 << 7;
const LANDLOCK_ACCESS_FS_MAKE_REG: u64 = 1 << 8;
const LANDLOCK_ACCESS_FS_MAKE_SOCK: u64 = 1 << 9;
const LANDLOCK_ACCESS_FS_MAKE_FIFO: u64 = 1 << 10;
const LANDLOCK_ACCESS_FS_MAKE_BLOCK: u64 = 1 << 11;
const LANDLOCK_ACCESS_FS_MAKE_SYM: u64 = 1 << 12;
const LANDLOCK_ACCESS_FS_REFER: u64 = 1 << 13;
const LANDLOCK_ACCESS_FS_TRUNCATE: u64 = 1 << 14;
const LANDLOCK_ACCESS_FS_IOCTL_DEV: u64 = 1 << 15;
const LANDLOCK_SCOPE_ABSTRACT_UNIX_SOCKET: u64 = 1 << 0;
const LANDLOCK_SCOPE_SIGNAL: u64 = 1 << 1;
const LANDLOCK_RULE_PATH_BENEATH: u32 = 1;

const LL_READ: u64 =
    LANDLOCK_ACCESS_FS_EXECUTE | LANDLOCK_ACCESS_FS_READ_FILE | LANDLOCK_ACCESS_FS_READ_DIR;
const LL_ALL_V1: u64 = LL_READ
    | LANDLOCK_ACCESS_FS_WRITE_FILE
    | LANDLOCK_ACCESS_FS_REMOVE_DIR
    | LANDLOCK_ACCESS_FS_REMOVE_FILE
    | LANDLOCK_ACCESS_FS_MAKE_CHAR
    | LANDLOCK_ACCESS_FS_MAKE_DIR
    | LANDLOCK_ACCESS_FS_MAKE_REG
    | LANDLOCK_ACCESS_FS_MAKE_SOCK
    | LANDLOCK_ACCESS_FS_MAKE_FIFO
    | LANDLOCK_ACCESS_FS_MAKE_BLOCK
    | LANDLOCK_ACCESS_FS_MAKE_SYM;

const SECCOMP_SET_MODE_FILTER: c_ulong = 1;
const SECCOMP_GET_NOTIF_SIZES: c_ulong = 3;
const SECCOMP_FILTER_FLAG_NEW_LISTENER: c_ulong = 8;
const SECCOMP_RET_KILL_PROCESS: u32 = 0x8000_0000;
const SECCOMP_RET_ERRNO: u32 = 0x0005_0000;
const SECCOMP_RET_USER_NOTIF: u32 = 0x7fc0_0000;
const SECCOMP_RET_ALLOW: u32 = 0x7fff_0000;
const SECCOMP_RET_DATA: u32 = 0x0000_ffff;
const SECCOMP_USER_NOTIF_FLAG_CONTINUE: u32 = 1;

const SECCOMP_IOCTL_NOTIF_RECV: u64 = 0xc050_2100;
const SECCOMP_IOCTL_NOTIF_SEND: u64 = 0xc018_2101;
const SECCOMP_IOCTL_NOTIF_ID_VALID: u64 = 0x4008_2102;

const BPF_LD_W_ABS: u16 = 0x20;
const BPF_JMP_JEQ_K: u16 = 0x15;
#[cfg(target_arch = "x86_64")]
const BPF_JMP_JGE_K: u16 = 0x35;
const BPF_JMP_JSET_K: u16 = 0x45;
const BPF_ALU_AND_K: u16 = 0x54;
const BPF_RET_K: u16 = 0x06;

const NR_FCHMODAT2: c_long = 452;
const NR_SETXATTRAT: c_long = 463;
const NR_REMOVEXATTRAT: c_long = 466;

#[cfg(target_arch = "x86_64")]
const NR_OPEN: c_long = libc::SYS_open;
#[cfg(not(target_arch = "x86_64"))]
const NR_OPEN: c_long = -101;

#[cfg(target_arch = "x86_64")]
const NR_CREAT: c_long = libc::SYS_creat;
#[cfg(not(target_arch = "x86_64"))]
const NR_CREAT: c_long = -102;

#[cfg(target_arch = "x86_64")]
const NR_MKDIR: c_long = libc::SYS_mkdir;
#[cfg(not(target_arch = "x86_64"))]
const NR_MKDIR: c_long = -103;

#[cfg(target_arch = "x86_64")]
const NR_RMDIR: c_long = libc::SYS_rmdir;
#[cfg(not(target_arch = "x86_64"))]
const NR_RMDIR: c_long = -104;

#[cfg(target_arch = "x86_64")]
const NR_UNLINK: c_long = libc::SYS_unlink;
#[cfg(not(target_arch = "x86_64"))]
const NR_UNLINK: c_long = -105;

#[cfg(target_arch = "x86_64")]
const NR_RENAME: c_long = libc::SYS_rename;
#[cfg(not(target_arch = "x86_64"))]
const NR_RENAME: c_long = -106;

#[cfg(target_arch = "x86_64")]
const NR_SYMLINK: c_long = libc::SYS_symlink;
#[cfg(not(target_arch = "x86_64"))]
const NR_SYMLINK: c_long = -107;

#[cfg(target_arch = "x86_64")]
const NR_LINK: c_long = libc::SYS_link;
#[cfg(not(target_arch = "x86_64"))]
const NR_LINK: c_long = -108;

#[cfg(target_arch = "x86_64")]
const NR_MKNOD: c_long = libc::SYS_mknod;
#[cfg(not(target_arch = "x86_64"))]
const NR_MKNOD: c_long = -109;

#[cfg(target_arch = "x86_64")]
const NR_CHMOD: c_long = libc::SYS_chmod;
#[cfg(not(target_arch = "x86_64"))]
const NR_CHMOD: c_long = -110;

#[cfg(target_arch = "x86_64")]
const NR_CHOWN: c_long = libc::SYS_chown;
#[cfg(not(target_arch = "x86_64"))]
const NR_CHOWN: c_long = -111;

#[cfg(target_arch = "x86_64")]
const NR_LCHOWN: c_long = libc::SYS_lchown;
#[cfg(not(target_arch = "x86_64"))]
const NR_LCHOWN: c_long = -112;

#[cfg(target_arch = "x86_64")]
const NR_UTIMES: c_long = libc::SYS_utimes;
#[cfg(not(target_arch = "x86_64"))]
const NR_UTIMES: c_long = -113;

#[cfg(target_arch = "x86_64")]
const NR_UTIME: c_long = libc::SYS_utime;
#[cfg(not(target_arch = "x86_64"))]
const NR_UTIME: c_long = -114;

#[cfg(target_arch = "x86_64")]
const NR_FUTIMESAT: c_long = libc::SYS_futimesat;
#[cfg(not(target_arch = "x86_64"))]
const NR_FUTIMESAT: c_long = -115;

#[cfg(target_arch = "x86_64")]
const NR_RENAMEAT: c_long = libc::SYS_renameat;
#[cfg(not(target_arch = "x86_64"))]
const NR_RENAMEAT: c_long = -116;

const DEV_NODES: &[&str] = &[
    "/dev/null",
    "/dev/zero",
    "/dev/full",
    "/dev/random",
    "/dev/urandom",
    "/dev/tty",
    "/dev/ptmx",
];
const DEV_DIRS: &[&str] = &["/dev/pts", "/dev/shm"];
const SYSTEM_READ: &[&str] = &[
    "/usr", "/bin", "/sbin", "/lib", "/lib32", "/lib64", "/libx32", "/etc", "/opt", "/var",
    "/snap", "/proc", "/sys", "/run",
];

#[repr(C)]
struct RulesetAttr {
    handled_access_fs: u64,
    handled_access_net: u64,
    scoped: u64,
}

#[repr(C, packed)]
struct LandlockPathBeneathAttr {
    allowed_access: u64,
    parent_fd: i32,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct SockFilter {
    code: u16,
    jt: u8,
    jf: u8,
    k: u32,
}

#[repr(C)]
struct SockFprog {
    len: u16,
    filter: *const SockFilter,
}

#[repr(C)]
struct SeccompNotifSizes {
    seccomp_notif: u16,
    seccomp_notif_resp: u16,
    seccomp_data: u16,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct SeccompData {
    nr: c_int,
    arch: u32,
    instruction_pointer: u64,
    args: [u64; 6],
}

#[repr(C)]
struct SeccompNotif {
    id: u64,
    pid: u32,
    flags: u32,
    data: SeccompData,
}

#[repr(C)]
struct SeccompNotifResp {
    id: u64,
    val: i64,
    error: i32,
    flags: u32,
}

#[repr(C)]
struct OpenHow {
    flags: u64,
    mode: u64,
    resolve: u64,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct XattrArgs {
    value: u64,
    size: u32,
    flags: u32,
}

#[derive(Default)]
struct Ports {
    ports: Vec<i32>,
    any: bool,
}

struct Spec {
    read: Vec<String>,
    write: Vec<String>,
    sockets: Vec<String>,
    guards: Vec<String>,
    excepts: Vec<(usize, String)>,
    denies: Vec<String>,
    deny_excepts: Vec<(usize, String)>,
    connect: Ports,
    listen: Ports,
    as_you: bool,
    plant_writes: bool,
    log_fd: c_int,
}

impl Default for Spec {
    fn default() -> Self {
        Self {
            read: Vec::new(),
            write: Vec::new(),
            sockets: Vec::new(),
            guards: Vec::new(),
            excepts: Vec::new(),
            denies: Vec::new(),
            deny_excepts: Vec::new(),
            connect: Ports::default(),
            listen: Ports::default(),
            as_you: false,
            plant_writes: false,
            log_fd: -1,
        }
    }
}

fn push_path(vec: &mut Vec<String>, path: String) -> Result<(), ()> {
    if vec.len() >= MAX_PATHS {
        eprintln!("deep sandbox: more than {} paths in one grant", MAX_PATHS);
        return Err(());
    }
    vec.push(path);
    Ok(())
}

fn realpath_c(path: &str) -> Option<String> {
    let c = CString::new(path).ok()?;
    let mut buf = vec![0u8; libc::PATH_MAX as usize];
    let p = unsafe { libc::realpath(c.as_ptr(), buf.as_mut_ptr() as *mut c_char) };
    if p.is_null() {
        return None;
    }
    let s = unsafe { CStr::from_ptr(p) }.to_string_lossy().into_owned();
    Some(s)
}

fn real_path(path: &str) -> Option<String> {
    if let Some(r) = realpath_c(path) {
        return Some(r);
    }
    let mut copy = path.to_string();
    let mut rest = String::new();
    loop {
        let slash = copy.rfind('/')?;
        let tail = format!("/{}{}", &copy[slash + 1..], rest);
        rest = tail;
        if slash == 0 {
            return Some(rest);
        }
        copy.truncate(slash);
        if let Some(mut resolved) = realpath_c(&copy) {
            if resolved == "/" {
                resolved.clear();
            }
            resolved.push_str(&rest);
            return Some(resolved);
        }
    }
}

fn under(path: &str, root: &str) -> bool {
    if root == "/" {
        return true;
    }
    path == root || (path.starts_with(root) && path.as_bytes().get(root.len()) == Some(&b'/'))
}

fn ancestor_or_self(path: &str, root: &str) -> bool {
    under(root, path)
}

fn in_any(paths: &[String], path: &str) -> bool {
    paths.iter().any(|r| under(path, r))
}

fn guarded(s: &Spec, path: &str) -> bool {
    for (g, root) in s.guards.iter().enumerate() {
        if !under(path, root) {
            continue;
        }
        let excepted = s.excepts.iter().any(|(gi, ep)| *gi == g && under(path, ep));
        if !excepted {
            return true;
        }
    }
    false
}

fn carries_guard(s: &Spec, path: &str) -> bool {
    s.guards.iter().any(|g| ancestor_or_self(path, g))
}

fn agent_file(path: &str) -> bool {
    let bytes = path.as_bytes();
    let mut i = 0;
    while let Some(rel) = bytes[i..].iter().position(|&b| b == b'/') {
        let start = i + rel + 1;
        let end = bytes[start..]
            .iter()
            .position(|&b| b == b'/')
            .map(|p| start + p)
            .unwrap_or(bytes.len());
        let seg = &bytes[start..end];
        if seg == b".claude" || seg == b".codex" {
            return true;
        }
        if end == bytes.len() && (seg == b".mcp.json" || seg == b".claude.json") {
            return true;
        }
        i = start;
    }
    false
}

fn fnmatch_str(pattern: &str, text: &str, flags: c_int) -> bool {
    let Ok(cp) = CString::new(pattern) else {
        return false;
    };
    let Ok(ct) = CString::new(text) else {
        return false;
    };
    unsafe { libc::fnmatch(cp.as_ptr(), ct.as_ptr(), flags) == 0 }
}

fn denied(s: &Spec, path: &str) -> bool {
    for (i, pat) in s.denies.iter().enumerate() {
        if !fnmatch_str(pat, path, 0) {
            continue;
        }
        let excepted = s
            .deny_excepts
            .iter()
            .any(|(di, ep)| *di == i && fnmatch_str(ep, path, 0));
        if !excepted {
            return true;
        }
    }
    false
}

fn carries_denied(s: &Spec, path: &str) -> bool {
    for glob in &s.denies {
        let bytes = glob.as_bytes();
        if bytes.len() <= 1 {
            continue;
        }
        let mut idx = 1;
        while idx < bytes.len() {
            if bytes[idx] == b'/' {
                let prefix = &glob[..idx];
                if fnmatch_str(prefix, path, libc::FNM_PATHNAME) {
                    return true;
                }
            }
            idx += 1;
        }
    }
    false
}

fn may_write(s: &Spec, path: &str) -> bool {
    if under(path, "/dev") || under(path, "/proc") {
        return true;
    }
    if guarded(s, path) || agent_file(path) || denied(s, path) {
        return false;
    }
    s.as_you || s.plant_writes || in_any(&s.write, path)
}

fn parse_spec(argv: &[String]) -> Option<(Spec, usize)> {
    let mut s = Spec::default();
    let mut i = 2;
    while i < argv.len() {
        let flag = argv[i].as_str();
        if flag == "--" {
            i += 1;
            break;
        }
        if flag == "--as-you" {
            s.as_you = true;
            i += 1;
            continue;
        }
        if flag == "--plant-writes" {
            s.plant_writes = true;
            i += 1;
            continue;
        }
        if i + 1 >= argv.len() {
            eprintln!("deep sandbox: {} needs a value", flag);
            return None;
        }
        i += 1;
        let value = argv[i].as_str();
        match flag {
            "--log-fd" => s.log_fd = value.parse().unwrap_or(-1),
            "--connect" | "--listen" => {
                let target = if flag == "--connect" {
                    &mut s.connect
                } else {
                    &mut s.listen
                };
                if value == "any" {
                    target.any = true;
                } else if target.ports.len() < MAX_PORTS {
                    target.ports.push(value.parse().unwrap_or(0));
                }
            }
            "--deny" => {
                push_path(&mut s.denies, value.to_string()).ok()?;
            }
            "--deny-except" => {
                if !s.denies.is_empty() {
                    if s.deny_excepts.len() >= MAX_PATHS {
                        eprintln!("deep sandbox: more than {} paths in one grant", MAX_PATHS);
                        return None;
                    }
                    s.deny_excepts.push((s.denies.len() - 1, value.to_string()));
                }
            }
            "--except" => {
                if !s.guards.is_empty() {
                    if let Some(real) = real_path(value) {
                        if s.excepts.len() >= MAX_PATHS {
                            eprintln!("deep sandbox: more than {} paths in one grant", MAX_PATHS);
                            return None;
                        }
                        s.excepts.push((s.guards.len() - 1, real));
                    }
                }
            }
            "--read" | "--write" | "--socket" | "--guard" => {
                let target = match flag {
                    "--read" => &mut s.read,
                    "--write" => &mut s.write,
                    "--socket" => &mut s.sockets,
                    _ => &mut s.guards,
                };
                if let Some(real) = real_path(value) {
                    push_path(target, real).ok()?;
                }
            }
            _ => {
                eprintln!("deep sandbox: unknown flag {}", flag);
                return None;
            }
        }
        i += 1;
    }
    if i >= argv.len() {
        eprintln!("deep sandbox: no program after --");
        return None;
    }
    Some((s, i))
}

fn add_rule(ruleset: c_int, path: &str, mut access: u64) -> c_int {
    let Ok(cpath) = CString::new(path) else {
        return 0;
    };
    let fd = unsafe { libc::open(cpath.as_ptr(), libc::O_PATH | libc::O_CLOEXEC) };
    if fd < 0 {
        return 0;
    }
    let mut st: libc::stat = unsafe { zeroed() };
    let rc = unsafe { libc::fstat(fd, &mut st) };
    let ft = st.st_mode & libc::S_IFMT;
    if rc != 0
        || !(ft == libc::S_IFREG
            || ft == libc::S_IFDIR
            || ft == libc::S_IFCHR
            || ft == libc::S_IFBLK)
    {
        unsafe { libc::close(fd) };
        return 0;
    }
    if ft != libc::S_IFDIR {
        access &= LANDLOCK_ACCESS_FS_EXECUTE
            | LANDLOCK_ACCESS_FS_READ_FILE
            | LANDLOCK_ACCESS_FS_WRITE_FILE
            | LANDLOCK_ACCESS_FS_TRUNCATE
            | LANDLOCK_ACCESS_FS_IOCTL_DEV;
    }
    let attr = LandlockPathBeneathAttr {
        allowed_access: access,
        parent_fd: fd,
    };
    let add_rc = unsafe {
        libc::syscall(
            libc::SYS_landlock_add_rule,
            ruleset,
            LANDLOCK_RULE_PATH_BENEATH,
            &attr as *const LandlockPathBeneathAttr,
            0u32,
        )
    } as c_int;
    unsafe { libc::close(fd) };
    add_rc
}

fn ruleset_of(s: &Spec, cwd: &str, abi: i32) -> c_int {
    let mut all = LL_ALL_V1;
    if abi >= 2 {
        all |= LANDLOCK_ACCESS_FS_REFER;
    }
    if abi >= 3 {
        all |= LANDLOCK_ACCESS_FS_TRUNCATE;
    }
    if abi >= 5 {
        all |= LANDLOCK_ACCESS_FS_IOCTL_DEV;
    }
    let mut attr = RulesetAttr {
        handled_access_fs: all,
        handled_access_net: 0,
        scoped: 0,
    };
    if abi >= 6 {
        attr.scoped = LANDLOCK_SCOPE_ABSTRACT_UNIX_SOCKET | LANDLOCK_SCOPE_SIGNAL;
    }
    let attr_size = if abi >= 6 {
        size_of::<RulesetAttr>()
    } else {
        2 * size_of::<u64>()
    };
    let ruleset = unsafe {
        libc::syscall(
            libc::SYS_landlock_create_ruleset,
            &attr as *const RulesetAttr,
            attr_size,
            0u32,
        )
    } as c_int;
    if ruleset < 0 {
        eprintln!(
            "deep sandbox: landlock_create_ruleset: {}",
            io::Error::last_os_error()
        );
        return -1;
    }
    let mut rc = 0;
    if s.as_you {
        rc |= add_rule(ruleset, "/", all);
    } else {
        for &p in SYSTEM_READ {
            rc |= add_rule(ruleset, p, LL_READ);
        }
        rc |= add_rule(ruleset, cwd, LL_READ);
        for p in &s.read {
            rc |= add_rule(ruleset, p, LL_READ);
        }
        for p in &s.write {
            rc |= add_rule(ruleset, p, all);
        }
        if s.plant_writes {
            rc |= add_rule(ruleset, "/", all & !LL_READ);
        }
    }
    let dev_access = LANDLOCK_ACCESS_FS_READ_FILE
        | LANDLOCK_ACCESS_FS_WRITE_FILE
        | if abi >= 5 {
            LANDLOCK_ACCESS_FS_IOCTL_DEV
        } else {
            0
        };
    for &p in DEV_NODES {
        rc |= add_rule(ruleset, p, dev_access);
    }
    for &p in DEV_DIRS {
        rc |= add_rule(ruleset, p, all);
    }
    if rc != 0 {
        eprintln!(
            "deep sandbox: landlock_add_rule: {}",
            io::Error::last_os_error()
        );
        unsafe { libc::close(ruleset) };
        return -1;
    }
    ruleset
}

fn restrict_self(ruleset: c_int) -> bool {
    if unsafe { libc::prctl(libc::PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) } != 0 {
        eprintln!("deep sandbox: no_new_privs: {}", io::Error::last_os_error());
        return false;
    }
    if unsafe { libc::syscall(libc::SYS_landlock_restrict_self, ruleset, 0u32) } != 0 {
        eprintln!(
            "deep sandbox: landlock_restrict_self: {}",
            io::Error::last_os_error()
        );
        return false;
    }
    true
}

struct BpfBuilder {
    prog: Vec<SockFilter>,
}

impl BpfBuilder {
    fn new() -> Self {
        Self {
            prog: Vec::with_capacity(BPF_MAX),
        }
    }
    fn emit(&mut self, code: u16, jt: u8, jf: u8, k: u32) {
        if self.prog.len() >= BPF_MAX {
            eprintln!("deep sandbox: seccomp program too long");
            unsafe { libc::_exit(126) };
        }
        self.prog.push(SockFilter { code, jt, jf, k });
    }
    fn ld_nr(&mut self) {
        self.emit(BPF_LD_W_ABS, 0, 0, 0);
    }
    fn ld_arg(&mut self, idx: u32) {
        self.emit(BPF_LD_W_ABS, 0, 0, 16 + idx * 8);
    }
    fn jeq(&mut self, k: u32, jt: u8, jf: u8) {
        self.emit(BPF_JMP_JEQ_K, jt, jf, k);
    }
    #[cfg(target_arch = "x86_64")]
    fn jge(&mut self, k: u32, jt: u8, jf: u8) {
        self.emit(BPF_JMP_JGE_K, jt, jf, k);
    }
    fn jset(&mut self, k: u32, jt: u8, jf: u8) {
        self.emit(BPF_JMP_JSET_K, jt, jf, k);
    }
    fn and(&mut self, k: u32) {
        self.emit(BPF_ALU_AND_K, 0, 0, k);
    }
    fn ret(&mut self, v: u32) {
        self.emit(BPF_RET_K, 0, 0, v);
    }
    fn rule(&mut self, nr: c_long, verdict: u32) {
        if nr < 0 {
            return;
        }
        self.jeq(nr as u32, 0, 1);
        self.ret(verdict);
    }
    fn open_rule(&mut self, nr: c_long, flags_arg: u32) {
        if nr < 0 {
            return;
        }
        let open_writes = (libc::O_WRONLY
            | libc::O_RDWR
            | libc::O_CREAT
            | libc::O_TRUNC
            | (libc::O_TMPFILE & !libc::O_DIRECTORY)) as u32;
        self.jeq(nr as u32, 0, 4);
        self.ld_arg(flags_arg);
        self.jset(open_writes, 0, 1);
        self.ret(SECCOMP_RET_USER_NOTIF);
        self.ret(SECCOMP_RET_ALLOW);
        self.ld_nr();
    }
}

fn seccomp_errno(e: c_int) -> u32 {
    SECCOMP_RET_ERRNO | ((e as u32) & SECCOMP_RET_DATA)
}

fn build_filter() -> Vec<SockFilter> {
    let mut b = BpfBuilder::new();
    b.emit(BPF_LD_W_ABS, 0, 0, 4);
    b.jeq(ARCH_NR, 1, 0);
    b.ret(SECCOMP_RET_KILL_PROCESS);
    b.ld_nr();
    #[cfg(target_arch = "x86_64")]
    {
        b.jge(0x8000_0000, 2, 0);
        b.jge(0x4000_0000, 0, 1);
        b.ret(SECCOMP_RET_KILL_PROCESS);
    }
    b.jeq(libc::SYS_socket as u32, 0, 14);
    b.ld_arg(0);
    b.jeq(libc::AF_UNIX as u32, 0, 1);
    b.ret(SECCOMP_RET_ALLOW);
    b.jeq(libc::AF_NETLINK as u32, 0, 3);
    b.ld_arg(2);
    b.jeq(libc::NETLINK_ROUTE as u32, 0, 6);
    b.ret(SECCOMP_RET_ALLOW);
    b.jeq(libc::AF_INET as u32, 1, 0);
    b.jeq(libc::AF_INET6 as u32, 0, 3);
    b.ld_arg(1);
    b.and(0xff);
    b.jeq(libc::SOCK_STREAM as u32, 1, 0);
    b.ret(seccomp_errno(libc::EACCES));
    b.ret(SECCOMP_RET_ALLOW);
    b.ld_nr();

    b.jeq(libc::SYS_socketpair as u32, 0, 4);
    b.ld_arg(0);
    b.jeq(libc::AF_UNIX as u32, 0, 1);
    b.ret(SECCOMP_RET_ALLOW);
    b.ret(seccomp_errno(libc::EACCES));
    b.ld_nr();

    for &(nr, flag_arg) in &[
        (libc::SYS_sendto, 3u32),
        (libc::SYS_sendmsg, 2u32),
        (libc::SYS_sendmmsg, 3u32),
    ] {
        b.jeq(nr as u32, 0, 4);
        b.ld_arg(flag_arg);
        b.jset(libc::MSG_FASTOPEN as u32, 0, 1);
        b.ret(seccomp_errno(libc::EOPNOTSUPP));
        b.ret(SECCOMP_RET_ALLOW);
        b.ld_nr();
    }

    b.open_rule(libc::SYS_openat, 2);
    b.open_rule(NR_OPEN, 1);
    b.rule(NR_CREAT, SECCOMP_RET_USER_NOTIF);
    b.rule(libc::SYS_openat2, SECCOMP_RET_USER_NOTIF);

    let notified: [c_long; 38] = [
        libc::SYS_connect,
        libc::SYS_bind,
        libc::SYS_listen,
        libc::SYS_mkdirat,
        NR_MKDIR,
        libc::SYS_unlinkat,
        NR_UNLINK,
        NR_RMDIR,
        NR_RENAMEAT,
        libc::SYS_renameat2,
        NR_RENAME,
        libc::SYS_symlinkat,
        NR_SYMLINK,
        libc::SYS_linkat,
        NR_LINK,
        libc::SYS_mknodat,
        NR_MKNOD,
        libc::SYS_truncate,
        libc::SYS_fchmodat,
        NR_FCHMODAT2,
        NR_CHMOD,
        libc::SYS_fchmod,
        libc::SYS_fchownat,
        NR_CHOWN,
        NR_LCHOWN,
        libc::SYS_fchown,
        libc::SYS_utimensat,
        NR_UTIMES,
        NR_UTIME,
        NR_FUTIMESAT,
        libc::SYS_setxattr,
        libc::SYS_lsetxattr,
        libc::SYS_fsetxattr,
        libc::SYS_removexattr,
        libc::SYS_lremovexattr,
        libc::SYS_fremovexattr,
        NR_SETXATTRAT,
        NR_REMOVEXATTRAT,
    ];
    for nr in notified {
        b.rule(nr, SECCOMP_RET_USER_NOTIF);
    }

    let refused: [c_long; 9] = [
        libc::SYS_ptrace,
        libc::SYS_process_vm_readv,
        libc::SYS_process_vm_writev,
        libc::SYS_pidfd_getfd,
        libc::SYS_io_uring_setup,
        libc::SYS_io_uring_enter,
        libc::SYS_io_uring_register,
        libc::SYS_kexec_load,
        libc::SYS_open_by_handle_at,
    ];
    for nr in refused {
        b.rule(nr, seccomp_errno(libc::EPERM));
    }

    b.ret(SECCOMP_RET_ALLOW);
    b.prog
}

struct Server<'a> {
    spec: &'a Spec,
    listener: c_int,
    req: Vec<u8>,
    resp: Vec<u8>,
}

impl<'a> Server<'a> {
    fn req(&self) -> &SeccompNotif {
        unsafe { &*(self.req.as_ptr() as *const SeccompNotif) }
    }
    fn answer(&mut self, val: i64, err: c_int, cont: bool) {
        self.resp.fill(0);
        let id = self.req().id;
        let resp = unsafe { &mut *(self.resp.as_mut_ptr() as *mut SeccompNotifResp) };
        resp.id = id;
        resp.val = val;
        resp.error = -err;
        resp.flags = if cont {
            SECCOMP_USER_NOTIF_FLAG_CONTINUE
        } else {
            0
        };
    }
    fn cont(&mut self) {
        self.answer(0, 0, true);
    }
    fn refuse(&mut self, err: c_int) {
        self.answer(-1, err, false);
    }
    fn result(&mut self, rc: c_int) {
        if rc < 0 {
            let e = io::Error::last_os_error()
                .raw_os_error()
                .unwrap_or(libc::EIO);
            self.answer(-1, e, false);
        } else {
            self.answer(rc as i64, 0, false);
        }
    }
    fn still_waiting(&self) -> bool {
        let mut id = self.req().id;
        unsafe {
            libc::ioctl(
                self.listener,
                SECCOMP_IOCTL_NOTIF_ID_VALID as _,
                &mut id as *mut u64,
            ) == 0
        }
    }
}

fn log_denial(s: &Spec, operation: &str, target: &str) {
    if s.log_fd < 0 {
        return;
    }
    let mut line = String::with_capacity(target.len() + 64);
    line.push_str("{\"operation\":\"");
    line.push_str(operation);
    line.push_str("\",\"target\":\"");
    for &b in target.as_bytes() {
        if line.len() >= (libc::PATH_MAX as usize) + 116 {
            break;
        }
        if b == b'"' || b == b'\\' {
            line.push('\\');
            line.push(b as char);
        } else if b < 0x20 {
            line.push_str(&format!("\\u{:04x}", b));
        } else {
            line.push(b as char);
        }
    }
    line.push_str("\"}\n");
    unsafe {
        let _ = libc::write(s.log_fd, line.as_ptr() as *const c_void, line.len());
    }
}

fn read_mem(tid: libc::pid_t, addr: u64, buf: &mut [u8]) -> bool {
    let local = libc::iovec {
        iov_base: buf.as_mut_ptr() as *mut c_void,
        iov_len: buf.len(),
    };
    let remote = libc::iovec {
        iov_base: addr as usize as *mut c_void,
        iov_len: buf.len(),
    };
    let n = unsafe { libc::process_vm_readv(tid, &local, 1, &remote, 1, 0) };
    n == buf.len() as isize
}

fn read_str(tid: libc::pid_t, addr: u64, cap: usize) -> Option<String> {
    let mut buf = vec![0u8; cap];
    let mut got = 0usize;
    while got < cap {
        let to_page = 4096 - ((addr as usize + got) % 4096);
        let n = to_page.min(cap - got);
        let local = libc::iovec {
            iov_base: unsafe { buf.as_mut_ptr().add(got) } as *mut c_void,
            iov_len: n,
        };
        let remote = libc::iovec {
            iov_base: (addr as usize + got) as *mut c_void,
            iov_len: n,
        };
        let r = unsafe { libc::process_vm_readv(tid, &local, 1, &remote, 1, 0) };
        if r <= 0 {
            return None;
        }
        let r = r as usize;
        if let Some(z) = buf[got..got + r].iter().position(|&b| b == 0) {
            buf.truncate(got + z);
            return Some(String::from_utf8_lossy(&buf).into_owned());
        }
        got += r;
    }
    None
}

fn tgid_of(tid: libc::pid_t) -> libc::pid_t {
    let Ok(f) = File::open(format!("/proc/{}/status", tid)) else {
        return -1;
    };
    for line in BufReader::new(f).lines().map_while(Result::ok) {
        if let Some(rest) = line.strip_prefix("Tgid:") {
            if let Ok(v) = rest.trim().parse::<libc::pid_t>() {
                return v;
            }
        }
    }
    -1
}

fn take_fd(tid: libc::pid_t, fd: c_int) -> c_int {
    let tgid = tgid_of(tid);
    if tgid < 0 {
        return -1;
    }
    let pidfd = unsafe { libc::syscall(libc::SYS_pidfd_open, tgid, 0u32) } as c_int;
    if pidfd < 0 {
        return -1;
    }
    let mine = unsafe { libc::syscall(libc::SYS_pidfd_getfd, pidfd, fd, 0u32) } as c_int;
    unsafe { libc::close(pidfd) };
    mine
}

fn base_of(tid: libc::pid_t, dirfd: c_int, path: &str) -> c_int {
    if path.starts_with('/') {
        return -2;
    }
    if dirfd == libc::AT_FDCWD {
        let Ok(c) = CString::new(format!("/proc/{}/cwd", tid)) else {
            return -1;
        };
        return unsafe {
            libc::open(
                c.as_ptr(),
                libc::O_PATH | libc::O_DIRECTORY | libc::O_CLOEXEC,
            )
        };
    }
    take_fd(tid, dirfd)
}

fn real_of_fd(fd: c_int) -> Option<String> {
    let c = CString::new(format!("/proc/self/fd/{}", fd)).ok()?;
    let mut buf = vec![0u8; libc::PATH_MAX as usize];
    let n = unsafe { libc::readlink(c.as_ptr(), buf.as_mut_ptr() as *mut c_char, buf.len() - 1) };
    if n < 0 {
        return None;
    }
    buf.truncate(n as usize);
    Some(String::from_utf8_lossy(&buf).into_owned())
}

fn locate(
    tid: libc::pid_t,
    dirfd: c_int,
    raw_path: &str,
    nofollow: bool,
    parent_ok: bool,
    keep_fd: bool,
) -> Result<(String, c_int), c_int> {
    let own;
    let path = if raw_path == "/proc/self" || raw_path.starts_with("/proc/self/") {
        own = format!("/proc/{}{}", tgid_of(tid), &raw_path[10..]);
        own.as_str()
    } else if raw_path == "/proc/thread-self" || raw_path.starts_with("/proc/thread-self/") {
        own = format!("/proc/{}/task/{}{}", tgid_of(tid), tid, &raw_path[17..]);
        own.as_str()
    } else {
        raw_path
    };

    let base = base_of(tid, dirfd, path);
    if base == -1 {
        let e = io::Error::last_os_error()
            .raw_os_error()
            .unwrap_or(libc::ENOENT);
        return Err(if e != 0 { e } else { libc::ENOENT });
    }
    let basefd = if base == -2 { libc::AT_FDCWD } else { base };
    let Ok(cpath) = CString::new(path) else {
        if base >= 0 {
            unsafe { libc::close(base) };
        }
        return Err(libc::EINVAL);
    };
    let flags = libc::O_PATH | libc::O_CLOEXEC | if nofollow { libc::O_NOFOLLOW } else { 0 };
    let fd = unsafe { libc::openat(basefd, cpath.as_ptr(), flags) };
    let open_err = io::Error::last_os_error()
        .raw_os_error()
        .unwrap_or(libc::ENOENT);
    if fd < 0 && open_err == libc::ENOENT && parent_ok {
        let trimmed = if path.len() > 1 {
            path.trim_end_matches('/')
        } else {
            path
        };
        let trimmed = if trimmed.is_empty() { "/" } else { trimmed };
        let (dir_str, name) = match trimmed.rfind('/') {
            Some(0) => ("/", &trimmed[1..]),
            Some(pos) => (&trimmed[..pos], &trimmed[pos + 1..]),
            None => (".", trimmed),
        };
        if let Ok(cdir) = CString::new(dir_str) {
            let parent = unsafe {
                libc::openat(
                    basefd,
                    cdir.as_ptr(),
                    libc::O_PATH | libc::O_DIRECTORY | libc::O_CLOEXEC,
                )
            };
            let pe = io::Error::last_os_error()
                .raw_os_error()
                .unwrap_or(libc::ENOENT);
            if parent >= 0 {
                if let Some(mut real) = real_of_fd(parent) {
                    if real != "/" {
                        real.push('/');
                    }
                    real.push_str(name);
                    if base >= 0 {
                        unsafe { libc::close(base) };
                    }
                    let out_fd = if keep_fd {
                        parent
                    } else {
                        unsafe { libc::close(parent) };
                        -1
                    };
                    return Ok((real, out_fd));
                }
                unsafe { libc::close(parent) };
            }
            if base >= 0 {
                unsafe { libc::close(base) };
            }
            return Err(if pe != 0 { pe } else { libc::ENOENT });
        }
    }
    if base >= 0 {
        unsafe { libc::close(base) };
    }
    if fd < 0 {
        return Err(if open_err != 0 {
            open_err
        } else {
            libc::ENOENT
        });
    }
    let Some(real) = real_of_fd(fd) else {
        let e = io::Error::last_os_error()
            .raw_os_error()
            .unwrap_or(libc::EACCES);
        unsafe { libc::close(fd) };
        return Err(e);
    };
    let out_fd = if keep_fd {
        fd
    } else {
        unsafe { libc::close(fd) };
        -1
    };
    Ok((real, out_fd))
}

fn allowed(
    v: &mut Server<'_>,
    dirfd: c_int,
    path_addr: u64,
    nofollow: bool,
    parent_ok: bool,
    carry: bool,
    operation: &str,
) -> bool {
    let tid = v.req().pid as libc::pid_t;
    let Some(path) = read_str(tid, path_addr, libc::PATH_MAX as usize) else {
        v.refuse(libc::EFAULT);
        return false;
    };
    let real = match locate(tid, dirfd, &path, nofollow, parent_ok, false) {
        Ok((r, _)) => r,
        Err(e) => {
            v.refuse(e);
            return false;
        }
    };
    if may_write(v.spec, &real) && !(carry && carries_denied(v.spec, &real)) {
        return true;
    }
    log_denial(v.spec, operation, &real);
    v.refuse(libc::EACCES);
    false
}

fn is_loopback(a: &libc::sockaddr_storage) -> bool {
    if a.ss_family as c_int == libc::AF_INET {
        let sin = unsafe { &*(a as *const _ as *const libc::sockaddr_in) };
        return (u32::from_be(sin.sin_addr.s_addr) >> 24) == 127;
    }
    if a.ss_family as c_int == libc::AF_INET6 {
        let sin6 = unsafe { &*(a as *const _ as *const libc::sockaddr_in6) };
        let octets = sin6.sin6_addr.s6_addr;
        if octets == [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1] {
            return true;
        }
        if octets[..10] == [0; 10] && octets[10] == 0xff && octets[11] == 0xff && octets[12] == 127
        {
            return true;
        }
    }
    false
}

fn port_of(a: &libc::sockaddr_storage) -> i32 {
    if a.ss_family as c_int == libc::AF_INET {
        let sin = unsafe { &*(a as *const _ as *const libc::sockaddr_in) };
        u16::from_be(sin.sin_port) as i32
    } else {
        let sin6 = unsafe { &*(a as *const _ as *const libc::sockaddr_in6) };
        u16::from_be(sin6.sin6_port) as i32
    }
}

fn port_granted(p: &Ports, port: i32) -> bool {
    p.any || p.ports.contains(&port)
}

fn umask_of(tid: libc::pid_t) -> libc::mode_t {
    let Ok(f) = File::open(format!("/proc/{}/status", tid)) else {
        return 0o22;
    };
    for line in BufReader::new(f).lines().map_while(Result::ok) {
        if let Some(rest) = line.strip_prefix("Umask:") {
            if let Ok(m) = u32::from_str_radix(rest.trim(), 8) {
                return (m & 0o777) as libc::mode_t;
            }
        }
    }
    0o22
}

fn sun_path_offset() -> usize {
    let dummy: libc::sockaddr_un = unsafe { zeroed() };
    (&dummy.sun_path as *const _ as usize) - (&dummy as *const _ as usize)
}

fn bind_unix(v: &mut Server<'_>, a: &libc::sockaddr_storage, len: libc::socklen_t) {
    let tid = v.req().pid as libc::pid_t;
    let fd_arg = v.req().data.args[0] as c_int;
    let u = unsafe { &*(a as *const _ as *const libc::sockaddr_un) };
    let off = sun_path_offset();
    let plen = (len as usize).saturating_sub(off);
    if plen == 0 || u.sun_path[0] == 0 {
        let sock = if v.still_waiting() {
            take_fd(tid, fd_arg)
        } else {
            -1
        };
        if sock < 0 {
            v.refuse(libc::EBADF);
            return;
        }
        let rc = unsafe { libc::bind(sock, a as *const _ as *const libc::sockaddr, len) };
        v.result(rc);
        unsafe { libc::close(sock) };
        return;
    }
    let max_sun = u.sun_path.len();
    let n = plen.min(max_sun);
    let raw = unsafe { std::slice::from_raw_parts(u.sun_path.as_ptr() as *const u8, n) };
    let nul = raw.iter().position(|&b| b == 0).unwrap_or(raw.len());
    let path = String::from_utf8_lossy(&raw[..nul]).into_owned();
    let (dir_str, name) = match path.rfind('/') {
        Some(0) => ("/", &path[1..]),
        Some(pos) => (&path[..pos], &path[pos + 1..]),
        None => (".", path.as_str()),
    };
    if name.is_empty() || name.len() >= max_sun {
        v.refuse(libc::EINVAL);
        return;
    }
    let base = base_of(tid, libc::AT_FDCWD, dir_str);
    if base == -1 {
        v.refuse(libc::ENOENT);
        return;
    }
    let Ok(cdir) = CString::new(dir_str) else {
        if base >= 0 {
            unsafe { libc::close(base) };
        }
        v.refuse(libc::EINVAL);
        return;
    };
    let dirfd = unsafe {
        libc::openat(
            if base == -2 { libc::AT_FDCWD } else { base },
            cdir.as_ptr(),
            libc::O_PATH | libc::O_DIRECTORY | libc::O_CLOEXEC,
        )
    };
    let open_err = io::Error::last_os_error()
        .raw_os_error()
        .unwrap_or(libc::EACCES);
    if base >= 0 {
        unsafe { libc::close(base) };
    }
    let Some(mut real) = (if dirfd >= 0 { real_of_fd(dirfd) } else { None }) else {
        if dirfd >= 0 {
            unsafe { libc::close(dirfd) };
        }
        v.refuse(if dirfd < 0 { open_err } else { libc::EACCES });
        return;
    };
    if real != "/" {
        real.push('/');
    }
    real.push_str(name);
    if !may_write(v.spec, &real) {
        unsafe { libc::close(dirfd) };
        log_denial(v.spec, "file-write-create", &real);
        v.refuse(libc::EACCES);
        return;
    }
    let sock = if v.still_waiting() {
        take_fd(tid, fd_arg)
    } else {
        -1
    };
    let here = unsafe {
        libc::open(
            c".".as_ptr(),
            libc::O_PATH | libc::O_DIRECTORY | libc::O_CLOEXEC,
        )
    };
    if sock < 0 || here < 0 || unsafe { libc::fchdir(dirfd) } != 0 {
        if sock >= 0 {
            unsafe { libc::close(sock) };
        }
        if here >= 0 {
            unsafe { libc::close(here) };
        }
        unsafe { libc::close(dirfd) };
        v.refuse(if sock < 0 { libc::EBADF } else { libc::EACCES });
        return;
    }
    let mut mine: libc::sockaddr_un = unsafe { zeroed() };
    mine.sun_family = libc::AF_UNIX as libc::sa_family_t;
    unsafe {
        ptr::copy_nonoverlapping(
            name.as_ptr(),
            mine.sun_path.as_mut_ptr() as *mut u8,
            name.len(),
        );
    }
    let was = unsafe { libc::umask(umask_of(tid)) };
    let bind_len = (off + name.len() + 1) as libc::socklen_t;
    let mut rc = unsafe { libc::bind(sock, &mine as *const _ as *const libc::sockaddr, bind_len) };
    let mut err = io::Error::last_os_error().raw_os_error().unwrap_or(0);
    unsafe { libc::umask(was) };
    if unsafe { libc::fchdir(here) } != 0 {
        rc = -1;
        err = io::Error::last_os_error()
            .raw_os_error()
            .unwrap_or(libc::EIO);
    }
    if rc < 0 {
        v.answer(-1, err, false);
    } else {
        v.answer(rc as i64, 0, false);
    }
    unsafe {
        libc::close(here);
        libc::close(sock);
        libc::close(dirfd);
    }
}

fn handle_listen(v: &mut Server<'_>) {
    let tid = v.req().pid as libc::pid_t;
    let fd_arg = v.req().data.args[0] as c_int;
    let backlog = v.req().data.args[1] as c_int;
    let sock = take_fd(tid, fd_arg);
    if sock < 0 {
        v.refuse(libc::EBADF);
        return;
    }
    let mut a: libc::sockaddr_storage = unsafe { zeroed() };
    let mut len = size_of::<libc::sockaddr_storage>() as libc::socklen_t;
    if unsafe { libc::getsockname(sock, &mut a as *mut _ as *mut libc::sockaddr, &mut len) } != 0 {
        let e = io::Error::last_os_error()
            .raw_os_error()
            .unwrap_or(libc::EIO);
        unsafe { libc::close(sock) };
        v.refuse(e);
        return;
    }
    let mut peer: libc::sockaddr_storage = unsafe { zeroed() };
    let mut peer_len = size_of::<libc::sockaddr_storage>() as libc::socklen_t;
    let mut ok = a.ss_family as c_int == libc::AF_UNIX
        || unsafe {
            libc::getpeername(
                sock,
                &mut peer as *mut _ as *mut libc::sockaddr,
                &mut peer_len,
            ) == 0
        };
    if !ok && (a.ss_family as c_int == libc::AF_INET || a.ss_family as c_int == libc::AF_INET6) {
        let port = port_of(&a);
        ok = port != 0 && port_granted(&v.spec.listen, port);
        if !ok {
            let target = format!(
                "{}:{}",
                if is_loopback(&a) {
                    "localhost"
                } else {
                    "outside"
                },
                port
            );
            log_denial(v.spec, "network-bind", &target);
        }
    } else if !ok {
        log_denial(v.spec, "network-bind", "(other address family)");
    }
    if !ok {
        unsafe { libc::close(sock) };
        v.refuse(libc::EACCES);
        return;
    }
    if !v.still_waiting() {
        unsafe { libc::close(sock) };
        return;
    }
    let rc = unsafe { libc::listen(sock, backlog) };
    v.result(rc);
    unsafe { libc::close(sock) };
}

fn handle_socket_call(v: &mut Server<'_>, is_bind: bool) {
    let tid = v.req().pid as libc::pid_t;
    let args = v.req().data.args;
    let mut a: libc::sockaddr_storage = unsafe { zeroed() };
    let len = (args[2] as usize).min(size_of::<libc::sockaddr_storage>());
    let raw_slice = unsafe { std::slice::from_raw_parts_mut(&mut a as *mut _ as *mut u8, len) };
    if len < size_of::<libc::sa_family_t>() || !read_mem(tid, args[1], raw_slice) {
        v.refuse(libc::EFAULT);
        return;
    }
    let operation = if is_bind {
        "network-bind"
    } else {
        "network-outbound"
    };
    let family = a.ss_family as c_int;
    if family == libc::AF_UNIX {
        if is_bind {
            bind_unix(v, &a, len as libc::socklen_t);
            return;
        }
        let u = unsafe { &*(&a as *const _ as *const libc::sockaddr_un) };
        let off = sun_path_offset();
        let plen = len.saturating_sub(off);
        if plen == 0 || u.sun_path[0] == 0 {
            log_denial(v.spec, operation, "(abstract socket)");
            v.refuse(libc::EACCES);
            return;
        }
        let n = plen.min(u.sun_path.len());
        let raw = unsafe { std::slice::from_raw_parts(u.sun_path.as_ptr() as *const u8, n) };
        let nul = raw.iter().position(|&b| b == 0).unwrap_or(raw.len());
        let path = String::from_utf8_lossy(&raw[..nul]).into_owned();
        let (real, pathfd) = match locate(tid, libc::AT_FDCWD, &path, false, false, true) {
            Ok(pair) => pair,
            Err(e) => {
                v.refuse(if e == libc::ENOENT {
                    libc::ENOENT
                } else {
                    libc::EACCES
                });
                return;
            }
        };
        if !in_any(&v.spec.sockets, &real) {
            unsafe { libc::close(pathfd) };
            log_denial(v.spec, operation, &real);
            v.refuse(libc::EACCES);
            return;
        }
        let sock = if v.still_waiting() {
            take_fd(tid, args[0] as c_int)
        } else {
            -1
        };
        if sock < 0 {
            unsafe { libc::close(pathfd) };
            v.refuse(libc::EBADF);
            return;
        }
        let mut mine: libc::sockaddr_un = unsafe { zeroed() };
        mine.sun_family = libc::AF_UNIX as libc::sa_family_t;
        let via = format!("/proc/self/fd/{}", pathfd);
        unsafe {
            ptr::copy_nonoverlapping(
                via.as_ptr(),
                mine.sun_path.as_mut_ptr() as *mut u8,
                via.len().min(mine.sun_path.len() - 1),
            );
        }
        let rc = unsafe {
            libc::connect(
                sock,
                &mine as *const _ as *const libc::sockaddr,
                size_of::<libc::sockaddr_un>() as libc::socklen_t,
            )
        };
        v.result(rc);
        unsafe {
            libc::close(sock);
            libc::close(pathfd);
        }
        return;
    }
    if family == libc::AF_INET || family == libc::AF_INET6 {
        let port = port_of(&a);
        let target = format!(
            "{}:{}",
            if is_loopback(&a) {
                "localhost"
            } else {
                "outside"
            },
            port
        );
        let ok = if is_bind {
            port != 0 && port_granted(&v.spec.listen, port)
        } else {
            is_loopback(&a) && port_granted(&v.spec.connect, port)
        };
        if !ok {
            log_denial(v.spec, operation, &target);
            v.refuse(libc::EACCES);
            return;
        }
        let sock = if v.still_waiting() {
            take_fd(tid, args[0] as c_int)
        } else {
            -1
        };
        if sock < 0 {
            v.refuse(libc::EBADF);
            return;
        }
        let rc = unsafe {
            if is_bind {
                libc::bind(
                    sock,
                    &a as *const _ as *const libc::sockaddr,
                    len as libc::socklen_t,
                )
            } else {
                libc::connect(
                    sock,
                    &a as *const _ as *const libc::sockaddr,
                    len as libc::socklen_t,
                )
            }
        };
        v.result(rc);
        unsafe { libc::close(sock) };
        return;
    }
    if family == libc::AF_NETLINK {
        let sock = if v.still_waiting() {
            take_fd(tid, args[0] as c_int)
        } else {
            -1
        };
        if sock < 0 {
            v.refuse(libc::EBADF);
            return;
        }
        let rc = unsafe {
            if is_bind {
                libc::bind(
                    sock,
                    &a as *const _ as *const libc::sockaddr,
                    len as libc::socklen_t,
                )
            } else {
                libc::connect(
                    sock,
                    &a as *const _ as *const libc::sockaddr,
                    len as libc::socklen_t,
                )
            }
        };
        v.result(rc);
        unsafe { libc::close(sock) };
        return;
    }
    log_denial(v.spec, operation, "(other address family)");
    v.refuse(libc::EACCES);
}

fn handle_rename(
    v: &mut Server<'_>,
    olddirfd: c_int,
    oldp: u64,
    newdirfd: c_int,
    newp: u64,
    flags: c_uint,
) {
    let tid = v.req().pid as libc::pid_t;
    let Some(from) = read_str(tid, oldp, libc::PATH_MAX as usize) else {
        v.refuse(libc::EFAULT);
        return;
    };
    let Some(to) = read_str(tid, newp, libc::PATH_MAX as usize) else {
        v.refuse(libc::EFAULT);
        return;
    };
    let rfrom = match locate(tid, olddirfd, &from, true, false, false) {
        Ok((r, _)) => r,
        Err(e) => {
            v.refuse(e);
            return;
        }
    };
    let rto = match locate(tid, newdirfd, &to, true, true, false) {
        Ok((r, _)) => r,
        Err(e) => {
            v.refuse(e);
            return;
        }
    };
    if !may_write(v.spec, &rfrom) || carries_guard(v.spec, &rfrom) || carries_denied(v.spec, &rfrom)
    {
        log_denial(v.spec, "file-write-unlink", &rfrom);
        v.refuse(libc::EACCES);
        return;
    }
    if !may_write(v.spec, &rto) || carries_guard(v.spec, &rto) || carries_denied(v.spec, &rto) {
        log_denial(v.spec, "file-write-create", &rto);
        v.refuse(libc::EACCES);
        return;
    }
    let Some(fslash) = rfrom.rfind('/') else {
        v.refuse(libc::EACCES);
        return;
    };
    let Some(tslash) = rto.rfind('/') else {
        v.refuse(libc::EACCES);
        return;
    };
    let (fdir_s, fname) = (
        if fslash == 0 { "/" } else { &rfrom[..fslash] },
        &rfrom[fslash + 1..],
    );
    let (tdir_s, tname) = (
        if tslash == 0 { "/" } else { &rto[..tslash] },
        &rto[tslash + 1..],
    );
    let (Ok(cfdir), Ok(cfname), Ok(ctdir), Ok(ctname)) = (
        CString::new(fdir_s),
        CString::new(fname),
        CString::new(tdir_s),
        CString::new(tname),
    ) else {
        v.refuse(libc::EINVAL);
        return;
    };
    let fdir = unsafe {
        libc::open(
            cfdir.as_ptr(),
            libc::O_PATH | libc::O_DIRECTORY | libc::O_CLOEXEC,
        )
    };
    let tdir = unsafe {
        libc::open(
            ctdir.as_ptr(),
            libc::O_PATH | libc::O_DIRECTORY | libc::O_CLOEXEC,
        )
    };
    if fdir < 0 || tdir < 0 {
        let e = io::Error::last_os_error()
            .raw_os_error()
            .unwrap_or(libc::ENOENT);
        if fdir >= 0 {
            unsafe { libc::close(fdir) };
        }
        if tdir >= 0 {
            unsafe { libc::close(tdir) };
        }
        v.refuse(e);
        return;
    }
    if !v.still_waiting() {
        unsafe {
            libc::close(fdir);
            libc::close(tdir);
        }
        return;
    }
    let rc = unsafe {
        libc::syscall(
            libc::SYS_renameat2,
            fdir,
            cfname.as_ptr(),
            tdir,
            ctname.as_ptr(),
            flags,
        )
    } as c_int;
    v.result(rc);
    unsafe {
        libc::close(fdir);
        libc::close(tdir);
    }
}

fn handle_meta(v: &mut Server<'_>, nr: c_long) {
    let tid = v.req().pid as libc::pid_t;
    let a = v.req().data.args;
    let xat = nr == NR_SETXATTRAT || nr == NR_REMOVEXATTRAT;
    if xat && (a[2] & !((libc::AT_SYMLINK_NOFOLLOW | libc::AT_EMPTY_PATH) as u64)) != 0 {
        v.refuse(libc::EINVAL);
        return;
    }
    let by_fd = nr == libc::SYS_fchmod
        || nr == libc::SYS_fchown
        || nr == libc::SYS_fsetxattr
        || nr == libc::SYS_fremovexattr
        || ((nr == libc::SYS_utimensat || nr == NR_FUTIMESAT) && a[1] == 0);
    let (real, fd) = if by_fd {
        let fd = take_fd(tid, a[0] as c_int);
        match if fd >= 0 { real_of_fd(fd) } else { None } {
            Some(r) => (r, fd),
            None => {
                if fd >= 0 {
                    unsafe { libc::close(fd) };
                }
                v.refuse(libc::EBADF);
                return;
            }
        }
    } else {
        let (dirfd, p) = if xat
            || nr == libc::SYS_fchmodat
            || nr == NR_FCHMODAT2
            || nr == libc::SYS_fchownat
            || nr == libc::SYS_utimensat
            || nr == NR_FUTIMESAT
        {
            (a[0] as c_int, a[1])
        } else {
            (libc::AT_FDCWD, a[0])
        };
        let flags = if nr == libc::SYS_fchownat {
            a[4] as c_int
        } else if nr == NR_FCHMODAT2 || nr == libc::SYS_utimensat {
            a[3] as c_int
        } else if xat {
            a[2] as c_int
        } else {
            0
        };
        let nofollow = (flags & libc::AT_SYMLINK_NOFOLLOW) != 0
            || nr == NR_LCHOWN
            || nr == libc::SYS_lsetxattr
            || nr == libc::SYS_lremovexattr;
        let Some(path) = read_str(tid, p, libc::PATH_MAX as usize) else {
            v.refuse(libc::EFAULT);
            return;
        };
        if xat && path.is_empty() && (flags & libc::AT_EMPTY_PATH) != 0 {
            let fd = base_of(tid, dirfd, &path);
            match if fd >= 0 { real_of_fd(fd) } else { None } {
                Some(r) => (r, fd),
                None => {
                    if fd >= 0 {
                        unsafe { libc::close(fd) };
                    }
                    v.refuse(libc::EBADF);
                    return;
                }
            }
        } else {
            match locate(tid, dirfd, &path, nofollow, false, true) {
                Ok(pair) => pair,
                Err(e) => {
                    v.refuse(e);
                    return;
                }
            }
        }
    };

    let operation = if nr == libc::SYS_fchmodat
        || nr == NR_FCHMODAT2
        || nr == NR_CHMOD
        || nr == libc::SYS_fchmod
    {
        "file-write-mode"
    } else if nr == libc::SYS_fchownat
        || nr == NR_CHOWN
        || nr == NR_LCHOWN
        || nr == libc::SYS_fchown
    {
        "file-write-owner"
    } else if nr == libc::SYS_utimensat || nr == NR_UTIMES || nr == NR_UTIME || nr == NR_FUTIMESAT {
        "file-write-times"
    } else {
        "file-write-xattr"
    };

    if !may_write(v.spec, &real) {
        unsafe { libc::close(fd) };
        log_denial(v.spec, operation, &real);
        v.refuse(libc::EACCES);
        return;
    }
    if !v.still_waiting() {
        unsafe { libc::close(fd) };
        return;
    }
    let via = CString::new(format!("/proc/self/fd/{}", fd)).unwrap();
    let mut rc: c_int = -1;
    let mut value = vec![0u8; 65536];

    if nr == libc::SYS_fchmodat || nr == NR_FCHMODAT2 || nr == NR_CHMOD || nr == libc::SYS_fchmod {
        let mode = if nr == libc::SYS_fchmod || nr == NR_CHMOD {
            a[1]
        } else {
            a[2]
        };
        rc = unsafe { libc::chmod(via.as_ptr(), mode as libc::mode_t) };
    } else if nr == libc::SYS_fchownat
        || nr == NR_CHOWN
        || nr == NR_LCHOWN
        || nr == libc::SYS_fchown
    {
        let shift = usize::from(nr == libc::SYS_fchownat);
        rc = unsafe {
            libc::chown(
                via.as_ptr(),
                a[1 + shift] as libc::uid_t,
                a[2 + shift] as libc::gid_t,
            )
        };
    } else if nr == libc::SYS_utimensat {
        let tp = a[2];
        let mut ts: [libc::timespec; 2] = unsafe { zeroed() };
        if tp != 0 {
            let slice = unsafe {
                std::slice::from_raw_parts_mut(
                    ts.as_mut_ptr() as *mut u8,
                    size_of::<[libc::timespec; 2]>(),
                )
            };
            if !read_mem(tid, tp, slice) {
                unsafe { libc::close(fd) };
                v.refuse(libc::EFAULT);
                return;
            }
        }
        rc = unsafe {
            libc::utimensat(
                libc::AT_FDCWD,
                via.as_ptr(),
                if tp != 0 { ts.as_ptr() } else { ptr::null() },
                0,
            )
        };
    } else if nr == libc::SYS_setxattr || nr == libc::SYS_lsetxattr || nr == libc::SYS_fsetxattr {
        let size = a[3] as usize;
        let Some(name) = read_str(tid, a[1], 256) else {
            unsafe { libc::close(fd) };
            v.refuse(libc::EFAULT);
            return;
        };
        if size > value.len() || (size > 0 && !read_mem(tid, a[2], &mut value[..size])) {
            unsafe { libc::close(fd) };
            v.refuse(libc::EFAULT);
            return;
        }
        if let Ok(cname) = CString::new(name) {
            rc = unsafe {
                libc::setxattr(
                    via.as_ptr(),
                    cname.as_ptr(),
                    value.as_ptr() as *const c_void,
                    size,
                    a[4] as c_int,
                )
            };
        }
    } else if nr == libc::SYS_removexattr
        || nr == libc::SYS_lremovexattr
        || nr == libc::SYS_fremovexattr
    {
        let Some(name) = read_str(tid, a[1], 256) else {
            unsafe { libc::close(fd) };
            v.refuse(libc::EFAULT);
            return;
        };
        if let Ok(cname) = CString::new(name) {
            rc = unsafe { libc::removexattr(via.as_ptr(), cname.as_ptr()) };
        }
    } else if nr == NR_SETXATTRAT {
        let usize_arg = a[5] as usize;
        if usize_arg < size_of::<XattrArgs>() {
            unsafe { libc::close(fd) };
            v.refuse(libc::EINVAL);
            return;
        }
        let ps = unsafe { libc::sysconf(libc::_SC_PAGESIZE) }.max(4096) as usize;
        if usize_arg > ps || usize_arg > 65536 {
            unsafe { libc::close(fd) };
            v.refuse(libc::E2BIG);
            return;
        }
        let mut whole = vec![0u8; usize_arg];
        if !read_mem(tid, a[4], &mut whole) {
            unsafe { libc::close(fd) };
            v.refuse(libc::EFAULT);
            return;
        }
        let Some(name) = read_str(tid, a[3], 256) else {
            unsafe { libc::close(fd) };
            v.refuse(libc::EFAULT);
            return;
        };
        if whole[size_of::<XattrArgs>()..].iter().any(|&b| b != 0) {
            unsafe { libc::close(fd) };
            v.refuse(libc::E2BIG);
            return;
        }
        let mut xargs: XattrArgs = unsafe { zeroed() };
        unsafe {
            ptr::copy_nonoverlapping(
                whole.as_ptr(),
                &mut xargs as *mut XattrArgs as *mut u8,
                size_of::<XattrArgs>(),
            );
        }
        if xargs.size as usize > value.len() {
            unsafe { libc::close(fd) };
            v.refuse(libc::E2BIG);
            return;
        }
        if xargs.size > 0 && !read_mem(tid, xargs.value, &mut value[..xargs.size as usize]) {
            unsafe { libc::close(fd) };
            v.refuse(libc::EFAULT);
            return;
        }
        if let Ok(cname) = CString::new(name) {
            rc = unsafe {
                libc::setxattr(
                    via.as_ptr(),
                    cname.as_ptr(),
                    value.as_ptr() as *const c_void,
                    xargs.size as usize,
                    xargs.flags as c_int,
                )
            };
        }
    } else if nr == NR_REMOVEXATTRAT {
        let Some(name) = read_str(tid, a[3], 256) else {
            unsafe { libc::close(fd) };
            v.refuse(libc::EFAULT);
            return;
        };
        if let Ok(cname) = CString::new(name) {
            rc = unsafe { libc::removexattr(via.as_ptr(), cname.as_ptr()) };
        }
    } else if nr == NR_UTIMES || nr == NR_FUTIMESAT || nr == NR_UTIME {
        let tp = if nr == NR_FUTIMESAT { a[2] } else { a[1] };
        let mut ts: [libc::timespec; 2] = unsafe { zeroed() };
        if tp != 0 && nr == NR_UTIME {
            let mut t = [0 as c_long; 2];
            let slice = unsafe {
                std::slice::from_raw_parts_mut(t.as_mut_ptr() as *mut u8, size_of::<[c_long; 2]>())
            };
            if !read_mem(tid, tp, slice) {
                unsafe { libc::close(fd) };
                v.refuse(libc::EFAULT);
                return;
            }
            for i in 0..2 {
                ts[i] = libc::timespec {
                    tv_sec: t[i],
                    tv_nsec: 0,
                };
            }
        } else if tp != 0 {
            let mut tv: [libc::timeval; 2] = unsafe { zeroed() };
            let slice = unsafe {
                std::slice::from_raw_parts_mut(
                    tv.as_mut_ptr() as *mut u8,
                    size_of::<[libc::timeval; 2]>(),
                )
            };
            if !read_mem(tid, tp, slice) {
                unsafe { libc::close(fd) };
                v.refuse(libc::EFAULT);
                return;
            }
            for i in 0..2 {
                if tv[i].tv_usec < 0 || tv[i].tv_usec >= 1_000_000 {
                    unsafe { libc::close(fd) };
                    v.refuse(libc::EINVAL);
                    return;
                }
                ts[i] = libc::timespec {
                    tv_sec: tv[i].tv_sec,
                    tv_nsec: tv[i].tv_usec * 1000,
                };
            }
        }
        rc = unsafe {
            libc::utimensat(
                libc::AT_FDCWD,
                via.as_ptr(),
                if tp != 0 { ts.as_ptr() } else { ptr::null() },
                0,
            )
        };
    }

    v.result(rc);
    unsafe { libc::close(fd) };
}

fn handle(v: &mut Server<'_>) {
    let a = v.req().data.args;
    let nr = v.req().data.nr as c_long;
    if nr == libc::SYS_connect || nr == libc::SYS_bind {
        handle_socket_call(v, nr == libc::SYS_bind);
        return;
    }
    if nr == libc::SYS_listen {
        handle_listen(v);
        return;
    }
    if nr == libc::SYS_openat || nr == NR_OPEN || nr == NR_CREAT || nr == libc::SYS_openat2 {
        let dirfd = if nr == libc::SYS_openat || nr == libc::SYS_openat2 {
            a[0] as c_int
        } else {
            libc::AT_FDCWD
        };
        let p = if nr == libc::SYS_openat || nr == libc::SYS_openat2 {
            a[1]
        } else {
            a[0]
        };
        let mut flags = if nr == libc::SYS_openat {
            a[2] as u32
        } else if nr == NR_OPEN {
            a[1] as u32
        } else {
            (libc::O_WRONLY | libc::O_CREAT | libc::O_TRUNC) as u32
        };
        if nr == libc::SYS_openat2 {
            let mut how: OpenHow = unsafe { zeroed() };
            let sz = (a[3] as usize).min(size_of::<OpenHow>());
            let slice =
                unsafe { std::slice::from_raw_parts_mut(&mut how as *mut _ as *mut u8, sz) };
            if !read_mem(v.req().pid as libc::pid_t, a[2], slice) {
                v.refuse(libc::EFAULT);
                return;
            }
            flags = how.flags as u32;
            let open_writes = (libc::O_WRONLY
                | libc::O_RDWR
                | libc::O_CREAT
                | libc::O_TRUNC
                | (libc::O_TMPFILE & !libc::O_DIRECTORY)) as u32;
            if (flags & open_writes) == 0 {
                v.cont();
                return;
            }
        }
        let operation = if (flags & libc::O_CREAT as u32) != 0 {
            "file-write-create"
        } else {
            "file-write-data"
        };
        if allowed(
            v,
            dirfd,
            p,
            (flags & libc::O_NOFOLLOW as u32) != 0,
            (flags & libc::O_CREAT as u32) != 0,
            false,
            operation,
        ) {
            v.cont();
        }
        return;
    }
    if nr == libc::SYS_mkdirat || nr == NR_MKDIR || nr == libc::SYS_mknodat || nr == NR_MKNOD {
        let at = nr == libc::SYS_mkdirat || nr == libc::SYS_mknodat;
        if allowed(
            v,
            if at { a[0] as c_int } else { libc::AT_FDCWD },
            if at { a[1] } else { a[0] },
            true,
            true,
            false,
            "file-write-create",
        ) {
            v.cont();
        }
        return;
    }
    if nr == libc::SYS_symlinkat || nr == NR_SYMLINK {
        let at = nr == libc::SYS_symlinkat;
        if allowed(
            v,
            if at { a[1] as c_int } else { libc::AT_FDCWD },
            if at { a[2] } else { a[1] },
            true,
            true,
            true,
            "file-write-create",
        ) {
            v.cont();
        }
        return;
    }
    if nr == libc::SYS_linkat || nr == NR_LINK {
        let at = nr == libc::SYS_linkat;
        if allowed(
            v,
            if at { a[2] as c_int } else { libc::AT_FDCWD },
            if at { a[3] } else { a[1] },
            true,
            true,
            false,
            "file-write-create",
        ) {
            v.cont();
        }
        return;
    }
    if nr == libc::SYS_unlinkat || nr == NR_UNLINK || nr == NR_RMDIR {
        let at = nr == libc::SYS_unlinkat;
        if allowed(
            v,
            if at { a[0] as c_int } else { libc::AT_FDCWD },
            if at { a[1] } else { a[0] },
            true,
            false,
            false,
            "file-write-unlink",
        ) {
            v.cont();
        }
        return;
    }
    if nr == libc::SYS_truncate {
        if allowed(
            v,
            libc::AT_FDCWD,
            a[0],
            false,
            false,
            false,
            "file-write-data",
        ) {
            v.cont();
        }
        return;
    }
    if nr == libc::SYS_renameat2 {
        handle_rename(v, a[0] as c_int, a[1], a[2] as c_int, a[3], a[4] as c_uint);
        return;
    }
    if nr == NR_RENAMEAT {
        handle_rename(v, a[0] as c_int, a[1], a[2] as c_int, a[3], 0);
        return;
    }
    if nr == NR_RENAME {
        handle_rename(v, libc::AT_FDCWD, a[0], libc::AT_FDCWD, a[1], 0);
        return;
    }
    handle_meta(v, nr);
}

fn serve_notif(spec: &Spec, listener: c_int, child: libc::pid_t) -> i32 {
    let mut sizes: SeccompNotifSizes = unsafe { zeroed() };
    if unsafe {
        libc::syscall(
            libc::SYS_seccomp,
            SECCOMP_GET_NOTIF_SIZES,
            0usize,
            &mut sizes as *mut SeccompNotifSizes,
        )
    } != 0
    {
        eprintln!(
            "deep sandbox: seccomp sizes: {}",
            io::Error::last_os_error()
        );
        return 126;
    }
    let req_size = (sizes.seccomp_notif as usize).max(size_of::<SeccompNotif>());
    let resp_size = (sizes.seccomp_notif_resp as usize).max(size_of::<SeccompNotifResp>());
    let mut v = Server {
        spec,
        listener,
        req: vec![0u8; req_size],
        resp: vec![0u8; resp_size],
    };
    unsafe { libc::prctl(libc::PR_SET_CHILD_SUBREAPER, 1, 0, 0, 0) };
    let mut status: c_int = 0;
    let mut exited = false;
    let mut p = libc::pollfd {
        fd: listener,
        events: libc::POLLIN,
        revents: 0,
    };
    loop {
        let mut st: c_int = 0;
        let gone = unsafe { libc::waitpid(-1, &mut st, libc::WNOHANG) };
        if gone == child {
            status = st;
            exited = true;
            if spec.log_fd >= 0 {
                let line = if libc::WIFEXITED(st) {
                    format!("{{\"exit\":{}}}\n", libc::WEXITSTATUS(st))
                } else {
                    format!(
                        "{{\"exit\":null,\"signal\":{}}}\n",
                        if libc::WIFSIGNALED(st) {
                            libc::WTERMSIG(st)
                        } else {
                            0
                        }
                    )
                };
                unsafe {
                    let _ = libc::write(spec.log_fd, line.as_ptr() as *const c_void, line.len());
                }
            }
        }
        if gone < 0 && io::Error::last_os_error().raw_os_error() == Some(libc::ECHILD) {
            break;
        }
        let ready = unsafe { libc::poll(&mut p, 1, if gone > 0 { 0 } else { 200 }) };
        if ready < 0 {
            if io::Error::last_os_error().raw_os_error() == Some(libc::EINTR) {
                continue;
            }
            break;
        }
        if ready > 0 && (p.revents & libc::POLLIN) != 0 {
            v.req.fill(0);
            if unsafe {
                libc::ioctl(
                    listener,
                    SECCOMP_IOCTL_NOTIF_RECV as _,
                    v.req.as_mut_ptr() as *mut c_void,
                )
            } != 0
            {
                let e = io::Error::last_os_error().raw_os_error();
                if e == Some(libc::EINTR) || e == Some(libc::ENOENT) {
                    continue;
                }
                break;
            }
            handle(&mut v);
            let _ = unsafe {
                libc::ioctl(
                    listener,
                    SECCOMP_IOCTL_NOTIF_SEND as _,
                    v.resp.as_mut_ptr() as *mut c_void,
                )
            };
        }
    }
    if !exited {
        unsafe { libc::waitpid(child, &mut status, 0) };
    }
    if libc::WIFEXITED(status) {
        libc::WEXITSTATUS(status)
    } else if libc::WIFSIGNALED(status) {
        128 + libc::WTERMSIG(status)
    } else {
        126
    }
}

fn send_fd(sock: c_int, fd: c_int) -> bool {
    let mut byte: u8 = 0;
    let mut io = libc::iovec {
        iov_base: &mut byte as *mut u8 as *mut c_void,
        iov_len: 1,
    };
    let cmsg_space = unsafe { libc::CMSG_SPACE(size_of::<c_int>() as u32) } as usize;
    let mut ctl = vec![0u8; cmsg_space];
    let mut msg: libc::msghdr = unsafe { zeroed() };
    msg.msg_iov = &mut io;
    msg.msg_iovlen = 1 as _;
    msg.msg_control = ctl.as_mut_ptr() as *mut c_void;
    msg.msg_controllen = cmsg_space as _;
    unsafe {
        let c = libc::CMSG_FIRSTHDR(&msg);
        (*c).cmsg_level = libc::SOL_SOCKET;
        (*c).cmsg_type = libc::SCM_RIGHTS;
        (*c).cmsg_len = libc::CMSG_LEN(size_of::<c_int>() as u32) as _;
        ptr::copy_nonoverlapping(
            &fd as *const c_int as *const u8,
            libc::CMSG_DATA(c),
            size_of::<c_int>(),
        );
        libc::sendmsg(sock, &msg, 0) == 1
    }
}

fn recv_fd(sock: c_int) -> c_int {
    let mut byte: u8 = 0;
    let mut io = libc::iovec {
        iov_base: &mut byte as *mut u8 as *mut c_void,
        iov_len: 1,
    };
    let cmsg_space = unsafe { libc::CMSG_SPACE(size_of::<c_int>() as u32) } as usize;
    let mut ctl = vec![0u8; cmsg_space];
    let mut msg: libc::msghdr = unsafe { zeroed() };
    msg.msg_iov = &mut io;
    msg.msg_iovlen = 1 as _;
    msg.msg_control = ctl.as_mut_ptr() as *mut c_void;
    msg.msg_controllen = cmsg_space as _;
    if unsafe { libc::recvmsg(sock, &mut msg, 0) } != 1 {
        return -1;
    }
    unsafe {
        let c = libc::CMSG_FIRSTHDR(&msg);
        if c.is_null() || (*c).cmsg_type != libc::SCM_RIGHTS {
            return -1;
        }
        let mut fd: c_int = -1;
        ptr::copy_nonoverlapping(
            libc::CMSG_DATA(c),
            &mut fd as *mut c_int as *mut u8,
            size_of::<c_int>(),
        );
        fd
    }
}

fn spec_argv() -> Option<Vec<String>> {
    let raw = std::env::var("DEEP_CONFINE").ok();
    let Some(raw) = raw else {
        eprintln!("deep sandbox: DEEP_CONFINE names no grant and program");
        return None;
    };
    std::env::remove_var("DEEP_CONFINE");
    let mut argv = vec!["helper".to_string(), "confine".to_string()];
    argv.extend(raw.split('\x1f').map(|s| s.to_string()));
    Some(argv)
}

pub fn confine_cmd() -> i32 {
    let Some(argv) = spec_argv() else {
        return 126;
    };
    let Some((mut spec, at)) = parse_spec(&argv) else {
        return 126;
    };
    let abi = landlock_abi();
    if abi < 4 {
        eprintln!(
            "deep sandbox: this kernel's Landlock ABI is {}; the Linux sandbox needs 4 or later (Linux 6.7)",
            abi
        );
        return 126;
    }
    if spec.log_fd >= 0 && unsafe { libc::fcntl(spec.log_fd, libc::F_GETFD) } < 0 {
        spec.log_fd = -1;
    }
    let cwd = match std::env::current_dir() {
        Ok(p) => p.to_string_lossy().into_owned(),
        Err(e) => {
            eprintln!("deep sandbox: getcwd: {}", e);
            return 126;
        }
    };
    let ruleset = ruleset_of(&spec, &cwd, abi);
    if ruleset < 0 {
        return 126;
    }
    let mut pair = [0 as c_int; 2];
    if unsafe {
        libc::socketpair(
            libc::AF_UNIX,
            libc::SOCK_STREAM | libc::SOCK_CLOEXEC,
            0,
            pair.as_mut_ptr(),
        )
    } != 0
    {
        eprintln!("deep sandbox: socketpair: {}", io::Error::last_os_error());
        return 126;
    }
    if !restrict_self(ruleset) {
        return 126;
    }
    let c_prog: Vec<CString> = match argv[at..]
        .iter()
        .map(|s| CString::new(s.as_str()))
        .collect()
    {
        Ok(v) => v,
        Err(_) => return 126,
    };
    let mut ptrs: Vec<*const c_char> = c_prog.iter().map(|s| s.as_ptr()).collect();
    ptrs.push(ptr::null());
    let filter_insns = build_filter();
    let filter = SockFprog {
        len: filter_insns.len() as u16,
        filter: filter_insns.as_ptr(),
    };

    let child = unsafe { libc::fork() };
    if child < 0 {
        eprintln!("deep sandbox: fork: {}", io::Error::last_os_error());
        return 126;
    }
    if child == 0 {
        unsafe {
            libc::close(pair[0]);
            if spec.log_fd >= 0 {
                libc::close(spec.log_fd);
            }
            if !restrict_self(ruleset) {
                libc::_exit(126);
            }
            libc::close(ruleset);
            let listener = libc::syscall(
                libc::SYS_seccomp,
                SECCOMP_SET_MODE_FILTER,
                SECCOMP_FILTER_FLAG_NEW_LISTENER,
                &filter as *const SockFprog,
            ) as c_int;
            if listener < 0 {
                eprintln!("deep sandbox: seccomp: {}", io::Error::last_os_error());
                libc::_exit(126);
            }
            if !send_fd(pair[1], listener) {
                eprintln!("deep sandbox: listener: {}", io::Error::last_os_error());
                libc::_exit(126);
            }
            libc::close(listener);
            libc::close(pair[1]);
            libc::execvp(ptrs[0], ptrs.as_ptr());
            let err = io::Error::last_os_error();
            eprintln!("deep sandbox: {}: {}", argv[at], err);
            libc::_exit(127);
        }
    }
    unsafe {
        libc::close(pair[1]);
        libc::close(ruleset);
    }
    let listener = recv_fd(pair[0]);
    unsafe { libc::close(pair[0]) };
    if listener < 0 {
        let mut status: c_int = 0;
        unsafe { libc::waitpid(child, &mut status, 0) };
        return if libc::WIFEXITED(status) {
            libc::WEXITSTATUS(status)
        } else {
            126
        };
    }
    unsafe {
        libc::signal(libc::SIGINT, libc::SIG_IGN);
        libc::signal(libc::SIGTERM, libc::SIG_IGN);
        libc::signal(libc::SIGHUP, libc::SIG_IGN);
        libc::signal(libc::SIGPIPE, libc::SIG_IGN);
    }
    serve_notif(&spec, listener, child)
}
