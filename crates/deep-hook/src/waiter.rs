use std::fs;
use std::io::{self, BufReader, Read, Write};

use std::process::ExitCode;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use deep_contracts::{parse, Value};

use crate::lines::{read_line, read_now, Got};
use crate::{address, agent_pid, alive, args_of, hub_plant, member, quoted, Local, SEND_BUDGET};

const WAITER_LOOK: Duration = Duration::from_millis(500);
const WAITER_REFUSED: Duration = Duration::from_secs(5);

enum Waited {
    Answer(String),
    Done,
    Away,
    Refused,
}

#[cfg(target_os = "macos")]
fn readable_or_exited(reader: &BufReader<Local>, agent: Option<u32>) -> Option<bool> {
    use std::os::raw::{c_int, c_void};
    use std::os::unix::io::AsRawFd;
    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Kevent {
        ident: usize,
        filter: i16,
        flags: u16,
        fflags: u32,
        data: isize,
        udata: *mut c_void,
    }
    extern "C" {
        fn kqueue() -> c_int;
        fn kevent(
            kq: c_int,
            changes: *const Kevent,
            nchanges: c_int,
            events: *mut Kevent,
            nevents: c_int,
            timeout: *const c_void,
        ) -> c_int;
        fn close(fd: c_int) -> c_int;
    }
    const EVFILT_READ: i16 = -1;
    const EVFILT_PROC: i16 = -5;
    const EV_ADD: u16 = 0x0001;
    const NOTE_EXIT: u32 = 0x8000_0000;
    const ESRCH: i32 = 3;
    const EINTR: i32 = 4;
    if reader.buffer().contains(&b'\n') {
        return Some(false);
    }
    let blank = Kevent {
        ident: 0,
        filter: 0,
        flags: 0,
        fflags: 0,
        data: 0,
        udata: std::ptr::null_mut(),
    };
    let kq = unsafe { kqueue() };
    if kq < 0 {
        return None;
    }
    let add = |change: Kevent| unsafe { kevent(kq, &change, 1, std::ptr::null_mut(), 0, std::ptr::null()) } == 0;
    let fd = reader.get_ref().as_raw_fd();
    let woke = if !add(Kevent {
        ident: fd as usize,
        filter: EVFILT_READ,
        flags: EV_ADD,
        ..blank
    }) {
        None
    } else if agent.is_some_and(|pid| {
        !add(Kevent {
            ident: pid as usize,
            filter: EVFILT_PROC,
            flags: EV_ADD,
            fflags: NOTE_EXIT,
            ..blank
        })
    }) {
        (io::Error::last_os_error().raw_os_error() == Some(ESRCH)).then_some(true)
    } else {
        let mut events = [blank; 2];
        loop {
            let n = unsafe {
                kevent(
                    kq,
                    std::ptr::null(),
                    0,
                    events.as_mut_ptr(),
                    2,
                    std::ptr::null(),
                )
            };
            if n > 0 {
                break Some(!events[..n as usize].iter().any(|e| e.filter == EVFILT_READ));
            }
            if n < 0 && io::Error::last_os_error().raw_os_error() != Some(EINTR) {
                break None;
            }
        }
    };
    unsafe { close(kq) };
    woke
}

#[cfg(not(target_os = "macos"))]
fn readable_or_exited(_reader: &BufReader<Local>, _agent: Option<u32>) -> Option<bool> {
    None
}

fn wait_once(session: &str, request: &str, gone: &dyn Fn() -> bool, agent: Option<u32>) -> Waited {
    let Ok(stream) = Local::connect(address()) else {
        return Waited::Away;
    };
    let mut reader = BufReader::new(stream);
    let soon = || Some(Instant::now() + SEND_BUDGET);
    if !matches!(read_line(&mut reader, soon()), Got::Line(_)) {
        return Waited::Away;
    }
    let hello = format!(
        "{{\"v\":1,\"hello\":\"waiter\",\"session\":{}}}\n",
        quoted(session)
    );
    if reader.get_mut().write_all(hello.as_bytes()).is_err() {
        return Waited::Away;
    }
    match read_line(&mut reader, soon()) {
        Got::Line(text) => match parse(text.trim_end()) {
            Ok(reply) if member(&reply, "error").is_some() => return refused(&reply),
            Ok(_) => {}
            Err(_) => return Waited::Away,
        },
        Got::Timeout => return Waited::Refused,
        Got::Closed => return Waited::Away,
    }
    if reader.get_mut().write_all(request.as_bytes()).is_err() {
        return Waited::Away;
    }
    loop {
        let got = match readable_or_exited(&reader, agent) {
            Some(true) => return Waited::Done,
            Some(false) => read_now(&mut reader),
            None => read_line(&mut reader, Some(Instant::now() + WAITER_LOOK)),
        };
        match got {
            Got::Timeout if gone() => return Waited::Done,
            Got::Timeout => {}
            Got::Closed => return Waited::Away,
            Got::Line(text) => {
                let Ok(reply) = parse(text.trim_end()) else {
                    return Waited::Away;
                };
                return match member(&reply, "result") {
                    Some(result) => match member(result, "text") {
                        Some(Value::String(answer)) => Waited::Answer(answer.clone()),
                        _ => Waited::Done,
                    },
                    None if member(&reply, "error").is_some() => refused(&reply),
                    None => Waited::Away,
                };
            }
        }
    }
}

fn refused(reply: &Value) -> Waited {
    let error = member(reply, "error");
    match error.and_then(|error| member(error, "retryable")) {
        Some(Value::Bool(true)) => Waited::Away,
        _ => Waited::Refused,
    }
}

pub(crate) fn waiter() -> ExitCode {
    let since = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let mut input = String::new();
    let _ = io::stdin().read_to_string(&mut input);
    let payload = parse(&input).ok();
    let field = |key: &str| match payload.as_ref().and_then(|p| member(p, key)) {
        Some(Value::String(text)) => text.clone(),
        _ => String::new(),
    };
    let session = field("session_id");
    if session.is_empty() {
        return ExitCode::SUCCESS;
    }
    let kept = if hub_plant().as_deref() == Some("waiter-keeps-transcript") {
        fs::read(field("transcript_path")).unwrap_or_default()
    } else {
        Vec::new()
    };
    let request = format!(
        "{{\"v\":1,\"id\":1,\"method\":\"session.wait\",\"params\":{{\"session\":{},\"cwd\":{},\"since\":{since}}}}}\n",
        quoted(&session),
        quoted(&field("cwd"))
    );
    let agent = agent_pid();
    if args_of(agent)
        .iter()
        .skip(1)
        .any(|arg| arg == "-p" || arg == "--print")
    {
        return ExitCode::SUCCESS;
    }
    let watched = hub_plant().as_deref() != Some("waiter-outlives-session");
    let gone = || watched && (agent_pid() != agent || !alive(agent));
    loop {
        std::hint::black_box(&kept);
        if gone() {
            return ExitCode::SUCCESS;
        }
        match wait_once(&session, &request, &gone, watched.then_some(agent)) {
            Waited::Answer(text) => {
                eprintln!("{text}");
                return ExitCode::from(2);
            }
            Waited::Done => return ExitCode::SUCCESS,
            Waited::Away => std::thread::sleep(WAITER_LOOK),
            Waited::Refused => std::thread::sleep(WAITER_REFUSED),
        }
    }
}
