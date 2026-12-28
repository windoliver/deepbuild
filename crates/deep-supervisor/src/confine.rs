use crate::linux::landlock_abi;
use notify::serve_notif;
use std::ffi::{CStr, CString};
use std::io;
use std::mem::{size_of, zeroed};
use std::os::raw::{c_char, c_int, c_long, c_ulong, c_void};
use std::ptr;

mod notify;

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
